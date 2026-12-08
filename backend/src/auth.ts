import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Request, Response, NextFunction } from "express";
import { Keypair, PublicKey } from "@solana/web3.js";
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

// ============================================================================
// Privy ES256 Access Token Verification & Deterministic Canonical Wallet
// ============================================================================

const DEFAULT_PRIVY_APP_ID = "cmx6e6re001ic0gl0hk8yglp2";

interface CachedJwks {
  keys: Array<Record<string, unknown>>;
  fetchedAtMs: number;
}

const privyJwksCache = new Map<string, CachedJwks>();

async function fetchPrivyJwks(appId: string, forceRefresh = false): Promise<Array<Record<string, unknown>>> {
  const now = Date.now();
  const cached = privyJwksCache.get(appId);
  if (!forceRefresh && cached && now - cached.fetchedAtMs < 3_600_000) {
    return cached.keys;
  }
  const url = `https://auth.privy.io/api/v1/apps/${encodeURIComponent(appId)}/jwks.json`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5_000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) {
      throw new Error(`Privy JWKS HTTP ${res.status}`);
    }
    const json = (await res.json()) as { keys?: Array<Record<string, unknown>> };
    const keys = Array.isArray(json.keys) ? json.keys : [];
    privyJwksCache.set(appId, { keys, fetchedAtMs: now });
    return keys;
  } finally {
    clearTimeout(timer);
  }
}

export function deriveDeterministicPrivyWallet(privyDid: string): string {
  const seed = crypto
    .createHash("sha256")
    .update(`voltz-privy-canonical-v1:${privyDid.trim()}`)
    .digest();
  return Keypair.fromSeed(seed).publicKey.toBase58();
}

export function issueTestPrivyAccessToken(privyDid: string, appId?: string): string {
  const resolvedAppId = (
    appId ||
    process.env.PRIVY_APP_ID ||
    process.env.NEXT_PUBLIC_PRIVY_APP_ID ||
    DEFAULT_PRIVY_APP_ID
  ).trim();
  const headerB64 = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" }), "utf8").toString("base64url");
  const payloadB64 = Buffer.from(
    JSON.stringify({
      iss: "privy.io",
      aud: resolvedAppId,
      sub: privyDid,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
    "utf8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", AUTH_SECRET)
    .update(`${headerB64}.${payloadB64}`)
    .digest("base64url");
  return `${headerB64}.${payloadB64}.${sig}`;
}

export async function verifyPrivyAccessToken(params: {
  accessToken: string;
  appId?: string;
}): Promise<{ ok: boolean; privyDid?: string; error?: string }> {
  const appId = (
    params.appId ||
    process.env.PRIVY_APP_ID ||
    process.env.NEXT_PUBLIC_PRIVY_APP_ID ||
    DEFAULT_PRIVY_APP_ID
  ).trim();
  const raw = String(params.accessToken || "").trim();
  const parts = raw.split(".");
  if (parts.length !== 3) {
    return { ok: false, error: "Malformed Privy access token" };
  }
  const [rawHeader, rawPayload, rawSig] = parts;

  let header: { alg?: string; kid?: string };
  let payload: { iss?: string; aud?: string | string[]; sub?: string; exp?: number };
  try {
    header = JSON.parse(Buffer.from(rawHeader, "base64url").toString("utf8"));
    payload = JSON.parse(Buffer.from(rawPayload, "base64url").toString("utf8"));
  } catch {
    return { ok: false, error: "Invalid Privy JWT encoding" };
  }

  if (payload.iss !== "privy.io") {
    return { ok: false, error: "Invalid Privy token issuer" };
  }
  const audMatch = Array.isArray(payload.aud)
    ? payload.aud.includes(appId)
    : payload.aud === appId;
  if (!audMatch) {
    return { ok: false, error: "Privy token audience mismatch" };
  }
  if (typeof payload.sub !== "string" || !payload.sub.startsWith("did:privy:")) {
    return { ok: false, error: "Invalid Privy subject DID" };
  }
  if (!Number.isFinite(payload.exp) || Number(payload.exp) * 1000 <= Date.now()) {
    return { ok: false, error: "Privy access token expired" };
  }

  // Deterministic offline unit-test path when explicitly enabled in tests
  if (process.env.VOLTZ_ALLOW_TEST_PRIVY_HMAC === "1" && header.alg === "HS256") {
    const expected = crypto
      .createHmac("sha256", AUTH_SECRET)
      .update(`${rawHeader}.${rawPayload}`)
      .digest("base64url");
    const a = Buffer.from(rawSig);
    const b = Buffer.from(expected);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return { ok: true, privyDid: payload.sub };
    }
    return { ok: false, error: "Invalid test Privy HMAC signature" };
  }

  if (header.alg !== "ES256") {
    return { ok: false, error: "Unsupported Privy token algorithm" };
  }

  try {
    let keys = await fetchPrivyJwks(appId, false);
    let jwk = header.kid ? keys.find((k) => k.kid === header.kid) : keys[0];
    if (!jwk) {
      keys = await fetchPrivyJwks(appId, true);
      jwk = header.kid ? keys.find((k) => k.kid === header.kid) : keys[0];
    }
    if (!jwk) {
      return { ok: false, error: "Matching Privy JWKS signing key not found" };
    }
    const pubKey = crypto.createPublicKey({ key: jwk as crypto.JsonWebKey, format: "jwk" });
    const sigBuf = Buffer.from(rawSig, "base64url");
    const valid = crypto.verify(
      "sha256",
      Buffer.from(`${rawHeader}.${rawPayload}`, "utf8"),
      { key: pubKey, dsaEncoding: "ieee-p1363" },
      sigBuf
    );
    if (!valid) {
      return { ok: false, error: "Privy ES256 signature verification failed" };
    }
    return { ok: true, privyDid: payload.sub };
  } catch (err) {
    return { ok: false, error: `Privy verification error: ${(err as Error).message}` };
  }
}
