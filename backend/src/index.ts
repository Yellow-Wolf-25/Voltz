import path from "node:path";
import http from "node:http";
import express, { Request, Response } from "express";
import cors from "cors";
import dotenv from "dotenv";
import { WebSocketServer, WebSocket } from "ws";
import { PythOracleService } from "./pyth";
import { SolanaBridge } from "./solanaBridge";
import { AccountMode, HttpStatusError, PersistedSnapshot, VoltEngine } from "./engine";
import { NeonStateStore } from "./db";
import { createV2FeaturesRouter } from "./routes/v2Features";
import {
  createIpRateLimitMiddleware,
  issueSessionToken,
  logSecurityEvent,
  requireAuth,
  sanitizeOptionalEmail,
  verifyPrivyAccessToken,
  verifySolanaLoginSignature,
} from "./auth";

dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config();

const PORT = Number(process.env.PORT || 4000);
const IS_PROD = process.env.NODE_ENV === "production";
const CORS_ORIGIN = process.env.CORS_ORIGIN || (IS_PROD ? "" : "*");

function handleRouteError(res: Response, err: unknown): void {
  if (err instanceof HttpStatusError) {
    res.status(err.statusCode).json({ ok: false, error: err.message });
    return;
  }
  res.status(400).json({ ok: false, error: (err as Error).message || "Bad request" });
}

export function createVoltzApp(engine: VoltEngine, solana: SolanaBridge, onMutate?: () => void) {
  const app = express();
  app.disable("x-powered-by");

  // Hardened security headers (`P3`)
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  app.use(
    cors({
      origin:
        CORS_ORIGIN === "*"
          ? true
          : CORS_ORIGIN
          ? CORS_ORIGIN.split(",").map((s) => s.trim())
          : false,
    })
  );
  app.use(express.json({ limit: "20kb" }));
  app.use(createIpRateLimitMiddleware(120));

  app.get("/health", (_req, res) => {
    res.json({
      ok: true,
      service: "voltz-engine",
      paused: engine.isPaused(),
      uptimeSec: Math.round(process.uptime()),
      solana: solana.getTelemetry(),
    });
  });

  app.get("/api/state", (req, res) => {
    const wallet = typeof req.query.wallet === "string" ? req.query.wallet : undefined;
    res.json(engine.getFullState(wallet));
  });

  // Ed25519 Wallet Signature Login (`P0-1`)
  app.post("/api/auth/login", (req: Request, res: Response) => {
    try {
      const { wallet, expiryMs, signatureBase64, emailOrSocial } = req.body || {};
      const verify = verifySolanaLoginSignature({
        wallet: String(wallet || ""),
        expiryMs: Number(expiryMs),
        signatureBase64: String(signatureBase64 || ""),
      });
      if (!verify.ok) {
        logSecurityEvent("LOGIN_SIGNATURE_INVALID", {
          ip: req.ip,
          wallet: String(wallet || "").slice(0, 48),
          reason: verify.error,
        });
        res.status(401).json({ ok: false, error: verify.error || "Invalid wallet signature" });
        return;
      }

      const account = engine.getOrCreateAuthenticatedWallet(
        String(wallet),
        sanitizeOptionalEmail(emailOrSocial)
      );
      const token = issueSessionToken({ wallet: account.wallet, kind: "owner" });
      onMutate?.();
      res.json({
        ok: true,
        token,
        account,
        solana: solana.getTelemetry(),
      });
    } catch (e) {
      handleRouteError(res, e);
    }
  });

  // Privy Verified Cross-Device Session Login (ES256 JWKS verification -> canonical wallet)
  app.post("/api/auth/privy", async (req: Request, res: Response) => {
    try {
      const { accessToken, solanaWallet, emailOrSocial } = req.body || {};
      const verify = await verifyPrivyAccessToken({
        accessToken: String(accessToken || ""),
      });
      if (!verify.ok || !verify.privyDid) {
        logSecurityEvent("PRIVY_AUTH_INVALID", {
          ip: req.ip,
          reason: verify.error,
        });
        res.status(401).json({ ok: false, error: verify.error || "Invalid Privy access token" });
        return;
      }

      const account = engine.resolveOrBindPrivyWallet({
        privyDid: verify.privyDid,
        preferredSolanaWallet: typeof solanaWallet === "string" ? solanaWallet : undefined,
        emailOrSocial: sanitizeOptionalEmail(emailOrSocial),
      });
      const token = issueSessionToken({ wallet: account.wallet, kind: "owner" });
      onMutate?.();
      res.json({
        ok: true,
        token,
        wallet: account.wallet,
        account,
        solana: solana.getTelemetry(),
      });
    } catch (e) {
      handleRouteError(res, e);
    }
  });

  // Switch between `DEVNET_LIVE` (Real Devnet custody) and `DEMO` (2.5 Devnet SOL counterpart mode)
  app.post("/api/mode/switch", requireAuth, (req: Request, res: Response) => {
    try {
      const mode = req.body.mode as AccountMode;
      const account = engine.switchAccountMode(req.auth!.wallet, mode);
      onMutate?.();
      res.json({ ok: true, account });
    } catch (e) {
      handleRouteError(res, e);
    }
  });

  // Unlock `DEMO` Mode after 2.5 Devnet SOL payment on Solana Devnet
  app.post("/api/mode/unlock-demo", requireAuth, async (req: Request, res: Response) => {
    try {
      const { txSig, emailOrSocial } = req.body || {};
      const result = await engine.unlockDemoModeWithSol({
        wallet: req.auth!.wallet,
        txSig: txSig ? String(txSig) : undefined,
        emailOrSocial: sanitizeOptionalEmail(emailOrSocial),
      });
      onMutate?.();
      res.json({ ok: true, ...result });
    } catch (e) {
      handleRouteError(res, e);
    }
  });

  // Public list of supported Solana Devnet SPL mints (Official USDC + Voltz vUSDC / NVDAx / TSLAx / AAPLx)
  app.get("/api/collateral/spl-mints", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      cluster: solana.cluster,
      mints: solana.getSupportedSplTokens(),
    });
  });

  // Devnet Test SPL Token Faucet (mints real Devnet vUSDC / NVDAx / TSLAx / AAPLx to user's sub-account ATA)
  const splMintCooldownByWallet = new Map<string, number>();
  app.post("/api/collateral/mint-devnet-spl", requireAuth, async (req: Request, res: Response) => {
    try {
      const wallet = req.auth!.wallet;
      const lastMs = splMintCooldownByWallet.get(wallet) ?? 0;
      if (Date.now() - lastMs < 30_000) {
        throw new HttpStatusError(429, "Please wait 30 seconds between Devnet SPL test mints");
      }
      const rawSymbol = String(req.body?.symbol || "vUSDC").trim();
      const allowed = ["vUSDC", "NVDAx", "TSLAx", "AAPLx"] as const;
      if (!(allowed as readonly string[]).includes(rawSymbol)) {
        throw new HttpStatusError(400, "Supported Devnet test mints: vUSDC, NVDAx, TSLAx, AAPLx");
      }
      const symbol = rawSymbol as (typeof allowed)[number];
      const maxAmt = symbol === "vUSDC" ? 100 : 2;
      const reqAmt = Math.max(0.1, Math.min(maxAmt, Number(req.body?.uiAmount || (symbol === "vUSDC" ? 100 : 1))));

      splMintCooldownByWallet.set(wallet, Date.now());
      let minted;
      try {
        minted = await solana.mintTestSplToSubAccount({
          wallet,
          symbol,
          uiAmount: reqAmt,
        });
      } catch (err) {
        splMintCooldownByWallet.delete(wallet);
        throw new HttpStatusError(503, (err as Error).message);
      }

      let synced = null;
      try {
        synced = await engine.syncSubAccountDeposit({ wallet });
      } catch {
        // User can click Sync manually if RPC lags briefly
      }
      onMutate?.();
      res.json({ ok: true, minted, synced });
    } catch (e) {
      handleRouteError(res, e);
    }
  });

  // Real Devnet Mode: Deterministic seed-derived deposit sub-account per user
  app.get("/api/collateral/subaccount", requireAuth, async (req: Request, res: Response) => {
    try {
      const info = await engine.getDepositSubAccountInfo(req.auth!.wallet);
      res.json({ ok: true, ...info });
    } catch (e) {
      handleRouteError(res, e);
    }
  });

  // Real Devnet Mode: Sync real on-chain SOL balance delta from user's personal seed-derived sub-account
  app.post("/api/collateral/sync", requireAuth, async (req: Request, res: Response) => {
    try {
      const { emailOrSocial } = req.body || {};
      const result = await engine.syncSubAccountDeposit({
        wallet: req.auth!.wallet,
        emailOrSocial: sanitizeOptionalEmail(emailOrSocial),
      });
      onMutate?.();
      res.json({ ok: true, ...result });
    } catch (e) {
      handleRouteError(res, e);
    }
  });

  // Unlock `DEMO` Mode via 2.5 Devnet SOL detected on user's seed-derived sub-account
  app.post("/api/mode/unlock-demo/sync", requireAuth, async (req: Request, res: Response) => {
    try {
      const { emailOrSocial } = req.body || {};
      const result = await engine.syncSubAccountDemoUnlock({
        wallet: req.auth!.wallet,
        emailOrSocial: sanitizeOptionalEmail(emailOrSocial),
      });
      onMutate?.();
      res.json({ ok: true, ...result });
    } catch (e) {
      handleRouteError(res, e);
    }
  });

  // Real Devnet Mode: Verify on-chain SOL deposit and credit USD collateral
  app.post("/api/collateral/deposit", requireAuth, async (req: Request, res: Response) => {
    try {
      const { txSig, emailOrSocial } = req.body || {};
      const result = await engine.depositRealDevnetSol({
        wallet: req.auth!.wallet,
        txSig: String(txSig || ""),
        emailOrSocial: sanitizeOptionalEmail(emailOrSocial),
      });
      onMutate?.();
      res.json({ ok: true, ...result });
    } catch (e) {
      handleRouteError(res, e);
    }
  });

  // Real Devnet Mode: Withdraw unlocked balance back to user's Solana Devnet wallet
  app.post("/api/collateral/withdraw", requireAuth, async (req: Request, res: Response) => {
    try {
      const { amountUsd } = req.body || {};
      const result = await engine.withdrawRealDevnetSol({
        wallet: req.auth!.wallet,
        amountUsd: Number(amountUsd),
        auth: req.auth,
      });
      onMutate?.();
      res.json({ ok: true, ...result });
    } catch (e) {
      handleRouteError(res, e);
    }
  });

  // Prediction Market Trade (5m / 15m / 1h + 1x-10x Voltz Boost + FIFO CLOB + pm-AMM)
  app.post("/api/trade", requireAuth, (req: Request, res: Response) => {
    try {
      const {
        emailOrSocial,
        seriesId,
        side,
        amountUsd,
        marginUsd,
        leverage,
        orderType,
        limitPrice,
        autoRoll,
        clientTxSig,
      } = req.body || {};

      const result = engine.executeTrade({
        wallet: req.auth!.wallet,
        emailOrSocial: sanitizeOptionalEmail(emailOrSocial),
        seriesId: String(seriesId || "").slice(0, 24),
        side: side === "NO" ? "NO" : "YES",
        marginUsd: Number(marginUsd ?? amountUsd),
        leverage: Number(leverage ?? 1),
        orderType: orderType === "LIMIT" ? "LIMIT" : "MARKET",
        limitPrice: limitPrice !== undefined ? Number(limitPrice) : undefined,
        autoRoll: Boolean(autoRoll),
        clientTxSig: clientTxSig ? String(clientTxSig).slice(0, 110) : undefined,
        auth: req.auth,
      });
      onMutate?.();
      res.json({ ok: true, ...result });
    } catch (e) {
      handleRouteError(res, e);
    }
  });

  // Hardened Early Cash-Out (`P0-4`)
  app.post("/api/prediction/close", requireAuth, (req: Request, res: Response) => {
    try {
      const { positionId } = req.body || {};
      const result = engine.closePredictionPositionEarly(
        req.auth!.wallet,
        String(positionId || ""),
        req.auth
      );
      onMutate?.();
      res.json({ ok: true, ...result });
    } catch (e) {
      handleRouteError(res, e);
    }
  });

  // Open Perpetual Position (SOL-PERP / ETH-PERP / BTC-PERP up to 50x)
  app.post("/api/perp/open", requireAuth, (req: Request, res: Response) => {
    try {
      const { emailOrSocial, marketId, side, marginUsd, leverage, tpPrice, slPrice } =
        req.body || {};
      const result = engine.openPerpPosition({
        wallet: req.auth!.wallet,
        emailOrSocial: sanitizeOptionalEmail(emailOrSocial),
        marketId,
        side: side === "SHORT" ? "SHORT" : "LONG",
        marginUsd: Number(marginUsd),
        leverage: Number(leverage ?? 10),
        tpPrice: tpPrice !== undefined && tpPrice !== null && tpPrice !== "" ? Number(tpPrice) : null,
        slPrice: slPrice !== undefined && slPrice !== null && slPrice !== "" ? Number(slPrice) : null,
        auth: req.auth,
      });
      onMutate?.();
      res.json({ ok: true, ...result });
    } catch (e) {
      handleRouteError(res, e);
    }
  });

  // Close Perpetual Position
  app.post("/api/perp/close", requireAuth, (req: Request, res: Response) => {
    try {
      const { perpPositionId } = req.body || {};
      const result = engine.closePerpPosition(
        req.auth!.wallet,
        String(perpPositionId || ""),
        req.auth
      );
      onMutate?.();
      res.json({ ok: true, ...result });
    } catch (e) {
      handleRouteError(res, e);
    }
  });

  // Authorize 1-Click Session Key Delegate (`P0-3`)
  app.post("/api/session/authorize", requireAuth, (req: Request, res: Response) => {
    try {
      const { delegate, maxSpendUsd, durationHours } = req.body || {};
      const account = engine.authorizeSession({
        wallet: req.auth!.wallet,
        delegate: String(delegate || ""),
        maxSpendUsd: Number(maxSpendUsd || 500),
        durationHours: Number(durationHours || 24),
        auth: req.auth,
      });
      const delegateToken = issueSessionToken({
        wallet: account.wallet,
        kind: "delegate",
        delegate: account.sessionDelegate!,
        ttlMs: Math.max(60_000, account.sessionValidUntilMs - Date.now()),
      });
      onMutate?.();
      res.json({ ok: true, account, delegateToken });
    } catch (e) {
      handleRouteError(res, e);
    }
  });

  // Demo Mode Faucet (24h cooldown, $5k cap, requires 2.5 SOL Demo unlock)
  app.post("/api/faucet", requireAuth, (req: Request, res: Response) => {
    try {
      const { amountUsd, emailOrSocial } = req.body || {};
      const account = engine.faucetTopUp(
        req.auth!.wallet,
        Number(amountUsd || 1000),
        sanitizeOptionalEmail(emailOrSocial)
      );
      onMutate?.();
      res.json({ ok: true, account });
    } catch (e) {
      handleRouteError(res, e);
    }
  });

  // Validated Invite Code (`P1-10`)
  app.post("/api/referral", requireAuth, (req: Request, res: Response) => {
    try {
      const { code } = req.body || {};
      const account = engine.applyReferral(req.auth!.wallet, String(code || ""));
      onMutate?.();
      res.json({ ok: true, account });
    } catch (e) {
      handleRouteError(res, e);
    }
  });

  // Share-Based LP Vault Deposit & Withdraw (`P1-8`)
  app.post("/api/lp/deposit", requireAuth, (req: Request, res: Response) => {
    try {
      const { amountUsd } = req.body || {};
      const result = engine.depositLp(req.auth!.wallet, Number(amountUsd));
      onMutate?.();
      res.json({ ok: true, ...result });
    } catch (e) {
      handleRouteError(res, e);
    }
  });

  app.post("/api/lp/withdraw", requireAuth, (req: Request, res: Response) => {
    try {
      const { amountUsd } = req.body || {};
      const result = engine.withdrawLp(req.auth!.wallet, Number(amountUsd));
      onMutate?.();
      res.json({ ok: true, ...result });
    } catch (e) {
      handleRouteError(res, e);
    }
  });

  // v2 Features: IPO/Macro/Equities/Catalyst Catalog, Dispute/Refund, 2h Match Verifier, Voltz Shield
  app.use("/api/v2", createV2FeaturesRouter(engine, onMutate));

  // Admin Emergency Kill Switch (`P3`)
  app.post("/api/admin/pause", (req: Request, res: Response) => {
    const adminToken = process.env.ADMIN_TOKEN;
    const provided = String(req.headers["x-admin-token"] || "");
    if (!adminToken || adminToken.length < 12 || provided !== adminToken) {
      logSecurityEvent("ADMIN_AUTH_FAILED", { ip: req.ip });
      res.status(401).json({ ok: false, error: "Invalid admin token" });
      return;
    }
    const paused = Boolean(req.body?.paused ?? true);
    engine.setAdminPause(paused);
    onMutate?.();
    res.json({ ok: true, paused });
  });

  return app;
}

async function bootstrap() {
  const pyth = new PythOracleService(
    process.env.PYTH_HERMES_URL || "https://hermes.pyth.network",
    process.env.PYTH_API_KEY
  );
  const solana = new SolanaBridge({
    cluster: process.env.SOLANA_CLUSTER || "devnet",
    rpcUrl: process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com",
    orbitflareUrl: process.env.ORBITFLARE_RPC_URL,
    programId:
      process.env.VOLT_PROGRAM_ID ||
      process.env.ZEROWICK_PROGRAM_ID ||
      "DaTxZgGFGKNhURZTBmYoWbDuqmiFcohWNRAZ4c3GiFf",
    keeperSecret: process.env.KEEPER_PRIVATE_KEY || process.env.DEPLOYER_PRIVATE_KEY,
  });

  await Promise.all([pyth.start(1200), solana.start()]);

  const databaseUrl = process.env.DATABASE_URL?.trim();
  let neonStore: NeonStateStore | null = null;
  let initialNeonSnap: PersistedSnapshot | null = null;
  if (databaseUrl) {
    neonStore = new NeonStateStore(databaseUrl);
    try {
      initialNeonSnap = await neonStore.loadSnapshot<PersistedSnapshot>();
      console.log(
        initialNeonSnap
          ? "[DB] Loaded persisted state from Neon PostgreSQL"
          : "[DB] Connected to Neon PostgreSQL (fresh state)"
      );
    } catch (err) {
      console.error("[DB] Neon load failed, falling back to local disk:", (err as Error).message);
      neonStore = null;
    }
  }

  const engine = new VoltEngine({
    solana,
    initialOracles: pyth.getSnapshot(),
    baseTakerFeeBps: Number(process.env.BASE_TAKER_FEE_BPS || 200),
    perpTakerFeeBps: Number(process.env.PERP_TAKER_FEE_BPS || 2),
    makerRebateShareBps: Number(process.env.MAKER_REBATE_SHARE_BPS || 2500),
    collateralYieldApyBps: Number(process.env.COLLATERAL_YIELD_APY_BPS || 680),
    neonStore,
  });
  if (initialNeonSnap) {
    engine.applyPersistedSnapshot(initialNeonSnap);
  }

  pyth.onUpdate((ticks) => {
    engine.onOracleUpdate(ticks);
  });

  let lastBroadcastMs = 0;
  const clientWallets = new Map<WebSocket, string | undefined>();
  const ipConnCounts = new Map<string, number>();

  function broadcastSnapshot(force = false) {
    const now = Date.now();
    if (!force && now - lastBroadcastMs < 850) return;
    lastBroadcastMs = now;
    if (clientWallets.size === 0) return;

    // Serialize public snapshot ONCE per tick to prevent O(N) CPU DoS (`P2-2`)
    const sharedPublic = engine.getFullState(undefined);
    const sharedJson = JSON.stringify({ type: "STATE_SNAPSHOT", data: sharedPublic });

    for (const [ws, wallet] of clientWallets.entries()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      if (!wallet) {
        ws.send(sharedJson);
      } else {
        const userSnap = engine.getFullState(wallet);
        ws.send(JSON.stringify({ type: "STATE_SNAPSHOT", data: userSnap }));
      }
    }
  }

  const app = createVoltzApp(engine, solana, () => {
    engine.flushPersistedStateSync();
    broadcastSnapshot(true);
  });
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 2048 });

  wss.on("connection", (ws, req) => {
    const ip = req.socket.remoteAddress || "unknown";
    const curIpCount = ipConnCounts.get(ip) || 0;
    if (clientWallets.size >= 200 || curIpCount >= 8) {
      ws.close(1008, "Connection limit exceeded");
      return;
    }
    ipConnCounts.set(ip, curIpCount + 1);

    const url = new URL(req.url || "/ws", `http://${req.headers.host || "localhost"}`);
    const wallet = url.searchParams.get("wallet")?.slice(0, 48) || undefined;
    clientWallets.set(ws, wallet);

    ws.send(JSON.stringify({ type: "STATE_SNAPSHOT", data: engine.getFullState(wallet) }));

    ws.on("message", (raw) => {
      if (raw.toString().length > 1024) return;
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "SET_WALLET" && typeof msg.wallet === "string" && msg.wallet.length <= 48) {
          clientWallets.set(ws, msg.wallet);
          ws.send(JSON.stringify({ type: "STATE_SNAPSHOT", data: engine.getFullState(msg.wallet) }));
        }
      } catch {
        // ignore malformed frames
      }
    });

    ws.on("close", () => {
      clientWallets.delete(ws);
      const c = ipConnCounts.get(ip) || 1;
      if (c <= 1) ipConnCounts.delete(ip);
      else ipConnCounts.set(ip, c - 1);
    });
  });

  engine.startLifecycleLoop(() => broadcastSnapshot(false));

  const shutdown = () => {
    engine.stop();
    pyth.stop();
    solana.stop();
    void neonStore?.close().finally(() => {
      server.close(() => process.exit(0));
    });
    if (!neonStore) {
      server.close(() => process.exit(0));
    }
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`\n============================================================`);
    console.log(`  Voltz Hardened Engine Live on http://0.0.0.0:${PORT}`);
    console.log(`  WebSocket Stream : ws://0.0.0.0:${PORT}/ws`);
    console.log(`  Solana Program   : ${solana.programId.toBase58()} (${solana.cluster})`);
    console.log(`  Vault Escrow PDA : ${solana.vaultEscrowPda.toBase58()}`);
    console.log(`============================================================\n`);
  });
}

if (require.main === module) {
  bootstrap().catch((err) => {
    console.error("Fatal startup error:", err);
    process.exit(1);
  });
}
