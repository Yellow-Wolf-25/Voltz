#!/usr/bin/env npx tsx
/**
 * Voltz Autonomous Trading & Voltz Shield Delta-Hedge Agent Bot
 *
 * Demonstrates programmatic Ed25519 wallet authentication (`voltz-login:<wallet>:<expiryMs>`),
 * Smart Liquidity Router polling (`GET /api/v2/router/quote`), Risk/Oracle health gating
 * (`GET /api/v2/risk/overview`), and safe 1-Click Voltz Shield execution.
 *
 * Usage:
 *   DRY_RUN=true npx tsx scripts/voltz-agent-bot.ts --once
 *   BACKEND_URL=http://localhost:4000 DRY_RUN=false npx tsx scripts/voltz-agent-bot.ts
 */

import { Keypair } from "@solana/web3.js";
import nacl from "tweetnacl";

const BACKEND_URL = (process.env.BACKEND_URL || "http://localhost:4000").replace(/\/$/, "");
const DRY_RUN = process.env.DRY_RUN !== "false"; // Safe default: true
const SERIES_ID = process.env.SERIES_ID || "SOL-5M";
const PERP_MARKET_ID = (process.env.PERP_MARKET_ID || "SOL-PERP") as
  | "SOL-PERP"
  | "ETH-PERP"
  | "BTC-PERP";
const MARGIN_USD = Number(process.env.MARGIN_USD || 25);
const INTERVAL_MS = Math.max(3000, Number(process.env.INTERVAL_MS || 15_000));
const RUN_ONCE = process.argv.includes("--once");

interface RiskOverview {
  ok: boolean;
  paused: boolean;
  solvencyRatioPct: number;
  vaultConservationDriftUsd: number;
  oracles: Array<{
    asset: string;
    spotPrice: number;
    twap5Price: number;
    stale: boolean;
    divergent: boolean;
  }>;
}

interface RouterQuote {
  ok: boolean;
  seriesId: string;
  side: "YES" | "NO";
  marginUsd: number;
  bestVenue: string;
  priceImprovementBps: number;
  splitSummary: string;
  sparkProgramId: string;
  sparkProgramDeployedOnDevnet: boolean;
}

function loadAgentKeypair(): Keypair {
  const raw = process.env.AGENT_SECRET_JSON;
  if (raw && raw.trim().startsWith("[")) {
    const arr = Uint8Array.from(JSON.parse(raw));
    return arr.length === 32 ? Keypair.fromSeed(arr) : Keypair.fromSecretKey(arr);
  }
  return Keypair.generate();
}

async function authenticateAgent(kp: Keypair): Promise<{ token: string; wallet: string }> {
  const wallet = kp.publicKey.toBase58();
  const expiryMs = Date.now() + 3600_000;
  const message = `voltz-login:${wallet}:${expiryMs}`;
  const sigBytes = nacl.sign.detached(new TextEncoder().encode(message), kp.secretKey);
  const signatureBase64 = Buffer.from(sigBytes).toString("base64");

  const res = await fetch(`${BACKEND_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ wallet, expiryMs, signatureBase64 }),
  });
  const json = (await res.json()) as { ok: boolean; token?: string; error?: string };
  if (!res.ok || !json.ok || !json.token) {
    throw new Error(`Ed25519 login failed: ${json.error || res.statusText}`);
  }
  return { token: json.token, wallet };
}

async function runAgentTick(token: string, wallet: string): Promise<void> {
  const ts = new Date().toISOString();

  // 1. Poll Risk & Oracle Health Gate
  const riskRes = await fetch(`${BACKEND_URL}/api/v2/risk/overview`);
  const risk = (await riskRes.json()) as RiskOverview;
  if (!risk.ok || risk.paused) {
    console.log(`[${ts}] SKIP: Protocol paused or risk endpoint unavailable`);
    return;
  }
  const unhealthyOracle = risk.oracles.find((o) => o.stale || o.divergent);
  if (unhealthyOracle) {
    console.log(`[${ts}] SKIP: Oracle unhealthy for ${unhealthyOracle.asset}`);
    return;
  }
  if (risk.solvencyRatioPct < 100 || risk.vaultConservationDriftUsd > 1.0) {
    console.log(
      `[${ts}] SKIP: Risk guard triggered (solvency=${risk.solvencyRatioPct}%, drift=$${risk.vaultConservationDriftUsd})`
    );
    return;
  }

  // 2. Poll Smart Liquidity Router (Voltz CLOB vs Voltz Dynamic pm-AMM vs Spark Devnet pm-AMM)
  const quoteRes = await fetch(
    `${BACKEND_URL}/api/v2/router/quote?seriesId=${encodeURIComponent(
      SERIES_ID
    )}&side=YES&marginUsd=${MARGIN_USD}`
  );
  const quote = (await quoteRes.json()) as RouterQuote;
  if (!quote.ok) {
    console.log(`[${ts}] SKIP: Router quote unavailable for ${SERIES_ID}`);
    return;
  }

  console.log(
    `[${ts}] SIGNAL | Wallet=${wallet.slice(0, 6)}.. | ${SERIES_ID} Best=${quote.bestVenue} (+${quote.priceImprovementBps} bps vs CPMM) | Split="${quote.splitSummary}" | Solvency=${risk.solvencyRatioPct}%`
  );

  // 3. Construct Atomic 1-Click Voltz Shield Payload (LONG Perp + NO short-window shield)
  const shieldPayload = {
    perpMarketId: PERP_MARKET_ID,
    perpSide: "LONG",
    perpMarginUsd: MARGIN_USD,
    perpLeverage: 3,
    shieldSeriesId: SERIES_ID,
    shieldMarginUsd: Math.max(5, Math.round(MARGIN_USD * 0.25)),
  };

  if (DRY_RUN) {
    console.log(
      `[${ts}] DRY_RUN=true | Would POST /api/v2/shield/open:`,
      JSON.stringify(shieldPayload)
    );
    return;
  }

  const execRes = await fetch(`${BACKEND_URL}/api/v2/shield/open`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(shieldPayload),
  });
  const execJson = (await execRes.json()) as Record<string, unknown>;
  console.log(`[${ts}] EXECUTED /api/v2/shield/open (HTTP ${execRes.status}):`, execJson);
}

async function main() {
  const kp = loadAgentKeypair();
  console.log("============================================================");
  console.log(`  Voltz Autonomous Agent Bot`);
  console.log(`  Backend  : ${BACKEND_URL}`);
  console.log(`  Wallet   : ${kp.publicKey.toBase58()}`);
  console.log(`  Mode     : ${DRY_RUN ? "DRY_RUN (safe simulation)" : "LIVE EXECUTION"}`);
  console.log("============================================================");

  const { token, wallet } = await authenticateAgent(kp);
  console.log(`[AUTH] Ed25519 signature verified — HMAC bearer token issued.`);

  await runAgentTick(token, wallet);
  if (RUN_ONCE) return;

  setInterval(() => {
    void runAgentTick(token, wallet).catch((err) => {
      console.error("[AGENT ERROR]", (err as Error).message);
    });
  }, INTERVAL_MS);
}

main().catch((err) => {
  console.error("[FATAL]", (err as Error).message);
  process.exit(1);
});
