import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Request, Response, NextFunction } from "express";
import { PublicKey } from "@solana/web3.js";
import nacl from "tweetnacl";

export interface AuthSessionPayload {
  wallet: string;
  kind: "owner" | "delegate";
  delegate?: string;
  iat: number;
  exp: number;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthSessionPayload;
    }
  }
}

function loadOrCreateAuthSecret(dataDir: string): string {
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.trim().length >= 16) {
    return process.env.AUTH_SECRET.trim();
  }
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    const secretFile = path.join(dataDir, "auth-secret.key");
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, "utf8").trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString("hex");
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString("hex");
  }
}

const DATA_DIR = path.resolve(__dirname, "../../.data");
const AUTH_SECRET = loadOrCreateAuthSecret(DATA_DIR);

export function logSecurityEvent(event: string, details: Record<string, unknown>): void {
  console.warn(
    JSON.stringify({
      ts: new Date().toISOString(),
      category: "VOLTZ_SECURITY",
      event,
      ...details,
    })
  );
}

export function isValidSolanaPubkey(addr: unknown): addr is string {
  if (typeof addr !== "string" || addr.length < 32 || addr.length > 44) return false;
  try {
    const pk = new PublicKey(addr);
    return pk.toBytes().length === 32;
  } catch {
    return false;
  }
}

export function buildLoginMessage(wallet: string, expiryMs: number): string {
  return `voltz-login:${wallet}:${expiryMs}`;
}

export function verifySolanaLoginSignature(params: {
  wallet: string;
  expiryMs: number;
  signatureBase64: string;
}): { ok: boolean; error?: string } {
  const { wallet, expiryMs, signatureBase64 } = params;
  if (!isValidSolanaPubkey(wallet)) {
    return { ok: false, error: "Invalid Solana public key" };
  }
  const now = Date.now();
  if (!Number.isFinite(expiryMs) || expiryMs <= now) {
    return { ok: false, error: "Login signature challenge expired" };
  }
  if (expiryMs > now + 31 * 86_400_000) {
    return { ok: false, error: "Login expiry window exceeds maximum (30d)" };
  }
  if (typeof signatureBase64 !== "string" || signatureBase64.length < 40 || signatureBase64.length > 200) {
    return { ok: false, error: "Invalid signature encoding" };
  }

  try {
    const pubkeyBytes = new PublicKey(wallet).toBytes();
    const sigBytes = Uint8Array.from(Buffer.from(signatureBase64, "base64"));
    if (sigBytes.length !== 64) {
      return { ok: false, error: "Ed25519 signature must be 64 bytes" };
    }
    const msgBytes = new TextEncoder().encode(buildLoginMessage(wallet, expiryMs));
    const valid = nacl.sign.detached.verify(msgBytes, sigBytes, pubkeyBytes);
    if (!valid) {
      return { ok: false, error: "Ed25519 signature verification failed" };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "Malformed signature payload" };
  }
}

export function issueSessionToken(params: {
  wallet: string;
  kind?: "owner" | "delegate";
  delegate?: string;
  ttlMs?: number;
}): string {
  const now = Date.now();
  const payload: AuthSessionPayload = {
    wallet: params.wallet,
    kind: params.kind ?? "owner",
    delegate: params.delegate,
    iat: now,
    exp: now + (params.ttlMs ?? 7 * 86_400_000),
  };
  const bodyB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const mac = crypto.createHmac("sha256", AUTH_SECRET).update(bodyB64).digest("base64url");
  return `${bodyB64}.${mac}`;
}

export function verifySessionToken(rawToken?: string | null): AuthSessionPayload | null {
  if (!rawToken || typeof rawToken !== "string") return null;
  const trimmed = rawToken.replace(/^Bearer\s+/i, "").trim();
  const dot = trimmed.indexOf(".");
  if (dot <= 0) return null;
  const bodyB64 = trimmed.slice(0, dot);
  const sigB64 = trimmed.slice(dot + 1);
  const expectedMac = crypto.createHmac("sha256", AUTH_SECRET).update(bodyB64).digest("base64url");

  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedMac);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(bodyB64, "base64url").toString("utf8")) as AuthSessionPayload;
    if (!parsed || !isValidSolanaPubkey(parsed.wallet)) return null;
    if (!Number.isFinite(parsed.exp) || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  const session = verifySessionToken(header);
  if (!session) {
    logSecurityEvent("AUTH_REJECTED", {
      ip: req.ip,
      path: req.path,
    });
    res.status(401).json({
      ok: false,
      error: "Authentication required: please sign in with your Solana or Gmail wallet.",
    });
    return;
  }
  req.auth = session;
  if (req.body && typeof req.body === "object") {
    req.body.wallet = session.wallet;
  }
  next();
}

export class SlidingWindowLimiter {
  private hits = new Map<string, number[]>();
  private readonly maxHits: number;
  private readonly windowMs: number;

  constructor(maxHits: number, windowMs: number) {
    this.maxHits = maxHits;
    this.windowMs = windowMs;
  }

  public check(key: string, now = Date.now()): boolean {
    const cutoff = now - this.windowMs;
    const prev = this.hits.get(key) || [];
    const active = prev.filter((t) => t > cutoff);
    if (active.length >= this.maxHits) {
      this.hits.set(key, active);
      return false;
    }
    active.push(now);
    this.hits.set(key, active);
    if (this.hits.size > 10_000) {
      for (const [k, arr] of this.hits.entries()) {
        if (arr.every((t) => t <= cutoff)) this.hits.delete(k);
      }
    }
    return true;
  }
}

export function createIpRateLimitMiddleware(maxPerMin = 90) {
  const limiter = new SlidingWindowLimiter(maxPerMin, 60_000);
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    if (!limiter.check(ip)) {
      logSecurityEvent("IP_RATE_LIMIT", { ip, path: req.path });
      res.status(429).json({ ok: false, error: "Too many requests — rate limit exceeded." });
      return;
    }
    next();
  };
}

export function assertFinitePositive(val: unknown, name: string, min = 0, max = 100_000): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < min || num > max) {
    throw new Error(`Invalid ${name}: must be between ${min} and ${max}`);
  }
  return num;
}

export function sanitizeOptionalEmail(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  const clean = val.trim().slice(0, 96);
  return clean.length > 0 ? clean : undefined;
}
