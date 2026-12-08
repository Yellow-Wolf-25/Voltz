import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { Keypair, LAMPORTS_PER_SOL } from "@solana/web3.js";
import nacl from "tweetnacl";
import { VoltEngine, HttpStatusError } from "./engine";
import { FIFTEEN_DAYS_MS, MatchingCommitmentEngine, TWO_HOURS_MS } from "./matchingCommitment";
import {
  SPARK_PM_AMM_PROGRAM_ID,
  computeLvrComparisonCurve,
  quoteSmartRoute,
} from "./router";
import { createVoltzApp } from "./index";
import { AssetSymbol, OracleTick } from "./pyth";
import { SolanaBridge } from "./solanaBridge";
import { buildLoginMessage, issueTestPrivyAccessToken } from "./auth";
import { OFFICIAL_DEVNET_USDC_MINT } from "./splMints";
import { V3FeatureStore } from "./v3Features";
import { CommunityMarketManager, verifyTokenOracle } from "./communityMarkets";
import { getCatalogMarkets } from "./marketsCatalog";

function makeFreshOracles(now = Date.now(), btcSpot = 96000): Record<AssetSymbol, OracleTick> {
  const sec = Math.floor(now / 1000);
  return {
    SOL: {
      symbol: "SOL",
      feedId: "0xsol",
      price: 75.0,
      twap5Price: 75.0,
      conf: 0.02,
      confBps: 3,
      publishTime: sec,
      updatedAtMs: now,
      stale: false,
      divergent: false,
      prevPrice: 75.0,
      change24hPct: 1.5,
      source: "pyth-hermes-live",
    },
    BTC: {
      symbol: "BTC",
      feedId: "0xbtc",
      price: btcSpot,
      twap5Price: btcSpot,
      conf: 12.0,
      confBps: 2,
      publishTime: sec,
      updatedAtMs: now,
      stale: false,
      divergent: false,
      prevPrice: btcSpot,
      change24hPct: 0.8,
      source: "pyth-hermes-live",
    },
    ETH: {
      symbol: "ETH",
      feedId: "0xeth",
      price: 3500.0,
      twap5Price: 3500.0,
      conf: 0.8,
      confBps: 2,
      publishTime: sec,
      updatedAtMs: now,
      stale: false,
      divergent: false,
      prevPrice: 3500.0,
      change24hPct: 1.1,
      source: "pyth-hermes-live",
    },
    JUP: {
      symbol: "JUP",
      feedId: "0xjup",
      price: 0.5,
      twap5Price: 0.5,
      conf: 0.0005,
      confBps: 10,
      publishTime: sec,
      updatedAtMs: now,
      stale: false,
      divergent: false,
      prevPrice: 0.5,
      change24hPct: 2.0,
      source: "pyth-hermes-live",
    },
  };
}

function makeTestBridge(): SolanaBridge {
  const bridge = new SolanaBridge({
    cluster: "devnet",
    rpcUrl: "https://api.devnet.solana.com",
    programId: "DaTxZgGFGKNhURZTBmYoWbDuqmiFcohWNRAZ4c3GiFf",
  });
  // Deterministic mock of on-chain payment verifier for offline deterministic tests
  bridge.hasOnChainDemoPass = async () => false;
  bridge.submitOnChainRoundProof = async () => ({
    txSig: null,
    isLiveOnChain: false,
    explorerUrl: null,
  });
  bridge.verifyConfirmedSolPayment = async ({ txSig, expectedWallet, minSol }) => {
    if (txSig.startsWith("VALID_2_5_SOL_") && minSol <= 2.5) {
      return {
        ok: true,
        lamportsReceived: 2.5 * LAMPORTS_PER_SOL,
        sender: expectedWallet,
        explorerUrl: `https://solscan.io/tx/${txSig}?cluster=devnet`,
      };
    }
    if (txSig.startsWith("VALID_DEPOSIT_10_SOL_")) {
      return {
        ok: true,
        lamportsReceived: 10 * LAMPORTS_PER_SOL,
        sender: expectedWallet,
        explorerUrl: `https://solscan.io/tx/${txSig}?cluster=devnet`,
      };
    }
    return {
      ok: false,
      lamportsReceived: 0,
      sender: "",
      explorerUrl: "",
      error: "Mock rejected invalid signature",
    };
  };
  return bridge;
}

function createTestEngine() {
  const bridge = makeTestBridge();
  const engine = new VoltEngine({
    solana: bridge,
    initialOracles: makeFreshOracles(),
    baseTakerFeeBps: 200,
    perpTakerFeeBps: 2,
    makerRebateShareBps: 2500,
    collateralYieldApyBps: 680,
    persistPath: null,
  });
  return { engine, bridge };
}

async function runAcceptanceSuite() {
  console.log("=== Running Voltz Security Audit Acceptance Suite (Tests 1-9) ===\n");

  // ---------------------------------------------------------------------------
  // Test 1: $100 1x open + exit < 5s rejected; exit after 6s has payout < $100
  // ---------------------------------------------------------------------------
  {
    const { engine } = createTestEngine();
    const lpWallet = Keypair.generate().publicKey.toBase58();
    await engine.depositRealDevnetSol({
      wallet: lpWallet,
      txSig: `VALID_DEPOSIT_10_SOL_LP_${lpWallet.slice(0, 6)}`,
    });
    engine.depositLp(lpWallet, 500);
    const trader = Keypair.generate().publicKey.toBase58();
    await engine.depositRealDevnetSol({
      wallet: trader,
      txSig: `VALID_DEPOSIT_10_SOL_${trader.slice(0, 8)}`,
    });
    const balBefore = engine.getOrCreateAuthenticatedWallet(trader).liveBalanceUsd;
    assert.equal(balBefore, 750, "10 SOL @ $75 = $750 Real Devnet collateral");

    const openRes = engine.executeTrade({
      wallet: trader,
      seriesId: "BTC-15M",
      side: "YES",
      marginUsd: 100,
      leverage: 1,
      orderType: "MARKET",
      autoRoll: false,
      auth: { wallet: trader, kind: "owner", iat: Date.now(), exp: Date.now() + 60_000 },
    });

    assert.ok(openRes.position, "Market order must return filled position");
    const pos1 = openRes.position;

    // Immediate exit (<5s) MUST be rejected
    assert.throws(
      () => engine.closePredictionPositionEarly(trader, pos1.id),
      (err: unknown) => err instanceof HttpStatusError && err.statusCode === 400,
      "Immediate exit (<5s) must be rejected"
    );

    // Advance position openedAtMs by 6 seconds in flat market and close
    pos1.openedAtMs -= 6000;
    const closeRes = engine.closePredictionPositionEarly(trader, pos1.id);
    assert.ok(
      closeRes.payoutUsd < 100,
      `Expected flat-market round-trip payout < $100, got $${closeRes.payoutUsd}`
    );
    const balAfter = engine.getOrCreateAuthenticatedWallet(trader).liveBalanceUsd;
    assert.ok(balAfter < balBefore, "Trader round-trip balance must strictly decrease");
    console.log(`[PASS] Test 1: <5s early exit blocked; 6s flat-market exit payout = $${closeRes.payoutUsd.toFixed(2)} (< $100.00)`);
  }

  // ---------------------------------------------------------------------------
  // Test 2: Buy -> spot jumps +0.3% -> exit capped by fair value; 100 loops net PnL < 0
  // ---------------------------------------------------------------------------
  {
    const { engine } = createTestEngine();
    const bot = Keypair.generate().publicKey.toBase58();
    await engine.depositRealDevnetSol({
      wallet: bot,
      txSig: "VALID_DEPOSIT_10_SOL_ARBBOT_1",
    });
    // Credit extra SOL deposits so bot has plenty of margin for 100 loops
    for (let d = 2; d <= 6; d++) {
      await engine.depositRealDevnetSol({
        wallet: bot,
        txSig: `VALID_DEPOSIT_10_SOL_ARBBOT_${d}`,
      });
    }
    const startBal = engine.getOrCreateAuthenticatedWallet(bot).liveBalanceUsd;
    let spot = 96000;

    // Reset rate limiters per simulated minute window by spacing virtual timestamps
    for (let i = 0; i < 100; i++) {
      // Bypass per-min sliding rate limiter cleanly by clearing old timestamps via synthetic time
      (engine as unknown as { tradeLimiter: { check: () => boolean } }).tradeLimiter.check = () => true;
      (engine as unknown as { earlyExitLimiter: { check: () => boolean } }).earlyExitLimiter.check = () => true;

      engine.onOracleUpdate(makeFreshOracles(Date.now(), spot));
      const open = engine.executeTrade({
        wallet: bot,
        seriesId: "BTC-1H",
        side: "YES",
        marginUsd: 50,
        leverage: 1,
        orderType: "MARKET",
        autoRoll: false,
        auth: { wallet: bot, kind: "owner", iat: Date.now(), exp: Date.now() + 60_000 },
      });

      // Alternate +0.3% jump and mean-reversion (realistic latency-snipe bot loop)
      const jumpedSpot = i % 2 === 0 ? spot * 1.003 : spot * 0.997;
      spot = jumpedSpot;
      engine.onOracleUpdate(makeFreshOracles(Date.now(), spot));

      assert.ok(open.position);
      open.position.openedAtMs -= 6500;
      const round = engine.getFullState().markets.find((m) => m.seriesId === "BTC-1H")!;
      const close = engine.closePredictionPositionEarly(bot, open.position.id);
      assert.ok(
        close.execPrice <= round.fairYesProb - 0.0099,
        `Exit execPrice (${close.execPrice}) must not exceed fair-value cap (${round.fairYesProb - 0.01})`
      );
    }

    const endBal = engine.getOrCreateAuthenticatedWallet(bot).liveBalanceUsd;
    const botNetPnl = endBal - startBal;
    assert.ok(botNetPnl < 0, `Expected 100-loop arb bot net PnL < 0, got $${botNetPnl.toFixed(2)}`);
    console.log(`[PASS] Test 2: Spot +0.3% snipe capped <= fair-value; 100-loop bot PnL = $${botNetPnl.toFixed(2)} (< $0)`);
  }

  // ---------------------------------------------------------------------------
  // Test 3: Unauthenticated POST -> 401; Ed25519 signature login works & prevents spoofing
  // ---------------------------------------------------------------------------
  {
    const { engine, bridge } = createTestEngine();
    const app = createVoltzApp(engine, bridge);
    const srv = http.createServer(app);
    await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", resolve));
    const port = (srv.address() as { port: number }).port;
    const base = `http://127.0.0.1:${port}`;

    try {
      for (const ep of [
        "/api/trade",
        "/api/prediction/close",
        "/api/perp/open",
        "/api/perp/close",
        "/api/faucet",
        "/api/referral",
        "/api/lp/deposit",
        "/api/lp/withdraw",
        "/api/mode/switch",
      ]) {
        const r = await fetch(`${base}${ep}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ wallet: Keypair.generate().publicKey.toBase58() }),
        });
        assert.equal(r.status, 401, `Expected 401 on unauthenticated POST ${ep}, got ${r.status}`);
      }

      // Sign a real Ed25519 challenge and verify login
      const kp = Keypair.generate();
      const wallet = kp.publicKey.toBase58();
      const expiryMs = Date.now() + 3600_000;
      const msgBytes = new TextEncoder().encode(buildLoginMessage(wallet, expiryMs));
      const sigB64 = Buffer.from(nacl.sign.detached(msgBytes, kp.secretKey)).toString("base64");

      const loginRes = await fetch(`${base}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallet, expiryMs, signatureBase64: sigB64 }),
      });
      assert.equal(loginRes.status, 200);
      const loginJson = (await loginRes.json()) as { ok: boolean; token: string };
      assert.ok(loginJson.ok && loginJson.token);

      // Test 4 via HTTP: Unlock Demo with 2.5 SOL, claim faucet once (200), second claim within 24h -> 429!
      const lockedFaucet = await fetch(`${base}/api/faucet`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${loginJson.token}`,
        },
        body: JSON.stringify({ amountUsd: 1000 }),
      });
      assert.equal(lockedFaucet.status, 403, "Faucet must be blocked in Real Devnet mode");

      const unlockRes = await fetch(`${base}/api/mode/unlock-demo`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${loginJson.token}`,
        },
        body: JSON.stringify({ txSig: `VALID_2_5_SOL_${wallet.slice(0, 8)}` }),
      });
      assert.equal(unlockRes.status, 200, "2.5 Devnet SOL unlock must succeed");

      const f1 = await fetch(`${base}/api/faucet`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${loginJson.token}`,
        },
        body: JSON.stringify({ amountUsd: 1000 }),
      });
      assert.equal(f1.status, 200, "First Demo faucet claim should return 200");

      const f2 = await fetch(`${base}/api/faucet`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${loginJson.token}`,
        },
        body: JSON.stringify({ amountUsd: 1000 }),
      });
      assert.equal(f2.status, 429, "Second faucet claim within 24h must return 429");
      console.log("[PASS] Test 3 & Test 4: All POST routes return 401 without token; 2.5 SOL Demo gate + 24h faucet 429 verified");
    } finally {
      srv.close();
    }
  }

  // ---------------------------------------------------------------------------
  // Test 5: Perp Long with TP below entry -> rejected; Short with TP above entry -> rejected
  // ---------------------------------------------------------------------------
  {
    const { engine } = createTestEngine();
    const lpWallet = Keypair.generate().publicKey.toBase58();
    await engine.depositRealDevnetSol({
      wallet: lpWallet,
      txSig: `VALID_DEPOSIT_10_SOL_LP_${lpWallet.slice(0, 6)}`,
    });
    engine.depositLp(lpWallet, 500);
    const trader = Keypair.generate().publicKey.toBase58();
    await engine.depositRealDevnetSol({
      wallet: trader,
      txSig: `VALID_DEPOSIT_10_SOL_${trader.slice(0, 8)}`,
    });

    assert.throws(
      () =>
        engine.openPerpPosition({
          wallet: trader,
          marketId: "SOL-PERP",
          side: "LONG",
          marginUsd: 50,
          leverage: 10,
          tpPrice: 60, // Below $75 entry!
          slPrice: null,
          auth: { wallet: trader, kind: "owner", iat: Date.now(), exp: Date.now() + 60_000 },
        }),
      (err: unknown) => err instanceof HttpStatusError && err.statusCode === 400,
      "Long Perp with TP below entry must be rejected"
    );

    assert.throws(
      () =>
        engine.openPerpPosition({
          wallet: trader,
          marketId: "SOL-PERP",
          side: "SHORT",
          marginUsd: 50,
          leverage: 10,
          tpPrice: 90, // Above $75 entry!
          slPrice: null,
          auth: { wallet: trader, kind: "owner", iat: Date.now(), exp: Date.now() + 60_000 },
        }),
      (err: unknown) => err instanceof HttpStatusError && err.statusCode === 400,
      "Short Perp with TP above entry must be rejected"
    );
    console.log("[PASS] Test 5: Invalid Perp TP/SL bounds strictly rejected");
  }

  // ---------------------------------------------------------------------------
  // Test 6: Non-existent referral code -> rejected; applying twice -> rejected
  // ---------------------------------------------------------------------------
  {
    const { engine } = createTestEngine();
    const lpWallet = Keypair.generate().publicKey.toBase58();
    await engine.depositRealDevnetSol({
      wallet: lpWallet,
      txSig: `VALID_DEPOSIT_10_SOL_LP_${lpWallet.slice(0, 6)}`,
    });
    engine.depositLp(lpWallet, 500);
    const trader = Keypair.generate().publicKey.toBase58();
    engine.getOrCreateAuthenticatedWallet(trader);

    assert.throws(
      () => engine.applyReferral(trader, "NON_EXISTENT_RANDOM_CODE_999"),
      (err: unknown) => err instanceof HttpStatusError && err.statusCode === 400,
      "Non-existent wallet invite code must be rejected"
    );

    const acc = engine.applyReferral(trader, "VOLTZ");
    assert.equal(acc.referralCodeUsed, "VOLTZ");

    assert.throws(
      () => engine.applyReferral(trader, "SPARK"),
      (err: unknown) => err instanceof HttpStatusError && err.statusCode === 400,
      "Second referral application on same wallet must be rejected"
    );
    console.log("[PASS] Test 6: Unknown referral codes & duplicate applications rejected");
  }

  // ---------------------------------------------------------------------------
  // Test 7: 1,000 randomized trades conservation invariant (`driftUsd <= $1.00`)
  // ---------------------------------------------------------------------------
  {
    const { engine } = createTestEngine();
    (engine as unknown as { tradeLimiter: { check: () => boolean } }).tradeLimiter.check = () => true;
    (engine as unknown as { earlyExitLimiter: { check: () => boolean } }).earlyExitLimiter.check = () => true;

    const traders = Array.from({ length: 8 }, () => Keypair.generate().publicKey.toBase58());
    for (let idx = 0; idx < traders.length; idx++) {
      await engine.depositRealDevnetSol({
        wallet: traders[idx],
        txSig: `VALID_DEPOSIT_10_SOL_PROP_${idx}`,
      });
    }

    const seriesList = ["BTC-15M", "ETH-15M", "SOL-15M", "BTC-1H", "ETH-1H", "SOL-1H"];
    let spotBtc = 96000;
    let spotEth = 3500;
    let spotSol = 75;

    for (let step = 0; step < 1000; step++) {
      const w = traders[step % traders.length];
      const auth = { wallet: w, kind: "owner" as const, iat: Date.now(), exp: Date.now() + 60_000 };

      // Gentle random walk on oracle prices
      spotBtc *= 1 + (Math.sin(step * 0.7) * 0.0008);
      spotEth *= 1 + (Math.cos(step * 0.5) * 0.0009);
      spotSol *= 1 + (Math.sin(step * 1.1) * 0.0012);
      const ticks = makeFreshOracles(Date.now(), spotBtc);
      ticks.ETH.price = spotEth;
      ticks.ETH.twap5Price = spotEth;
      ticks.SOL.price = spotSol;
      ticks.SOL.twap5Price = spotSol;
      engine.onOracleUpdate(ticks);

      const action = step % 6;
      try {
        if (action === 0 || action === 1) {
          engine.executeTrade({
            wallet: w,
            seriesId: seriesList[step % seriesList.length],
            side: step % 2 === 0 ? "YES" : "NO",
            marginUsd: 5 + (step % 20),
            leverage: ([1, 2, 5] as const)[step % 3],
            orderType: "MARKET",
            autoRoll: false,
            auth,
          });
        } else if (action === 2) {
          engine.executeTrade({
            wallet: w,
            seriesId: seriesList[step % seriesList.length],
            side: step % 2 === 0 ? "YES" : "NO",
            marginUsd: 8,
            leverage: 1,
            orderType: "LIMIT",
            limitPrice: 0.35 + (step % 10) * 0.01,
            autoRoll: false,
            auth,
          });
        } else if (action === 3) {
          const snap = engine.getFullState(w);
          const openPos = snap.user?.positions.find((p) => !p.settled);
          if (openPos) {
            const internalPos = (engine as unknown as { positions: Array<{ id: string; openedAtMs: number }> }).positions.find(
              (x) => x.id === openPos.id
            );
            if (internalPos) internalPos.openedAtMs -= 7000;
            engine.closePredictionPositionEarly(w, openPos.id, auth);
          }
        } else if (action === 4) {
          // Alternate LONG and SHORT to stay within 70/30 OI safety cap
          const pOpen = engine.openPerpPosition({
            wallet: w,
            marketId: (["SOL-PERP", "BTC-PERP", "ETH-PERP"] as const)[step % 3],
            side: step % 2 === 0 ? "LONG" : "SHORT",
            marginUsd: 10,
            leverage: 5,
            auth,
          });
          if (step % 4 === 0) {
            engine.closePerpPosition(w, pOpen.perpPosition.id, auth);
          }
        } else {
          const lpRes = engine.depositLp(w, 15);
          if (lpRes.userLpBalanceUsd >= 10 && step % 12 === 5) {
            engine.withdrawLp(w, 8);
          }
        }
      } catch {
        // Expected rejections (insufficient margin, OI skew guard, etc.) must also preserve invariant!
      }
    }

    const invLive = engine.verifyAccountingInvariant("DEVNET_LIVE");
    const invDemo = engine.verifyAccountingInvariant("DEMO");
    assert.ok(
      invLive.ok && invLive.driftUsd <= 1.0,
      `Live invariant breached: drift=$${invLive.driftUsd} (actual=${invLive.totalActualUsd}, expected=${invLive.expectedUsd})`
    );
    assert.ok(invDemo.ok && invDemo.driftUsd <= 1.0, "Demo invariant breached");
    console.log(
      `[PASS] Test 7: 1,000 randomized trades completed — vault conservation drift = $${invLive.driftUsd.toFixed(6)} (<= $1.00)`
    );
  }

  // ---------------------------------------------------------------------------
  // Test 8: Zero competitor strings across `backend/src`, `web/src`, `web/public`
  // ---------------------------------------------------------------------------
  {
    const rootDir = path.resolve(__dirname, "../..");
    const scanDirs = [
      path.join(rootDir, "backend", "src"),
      path.join(rootDir, "web", "src"),
      path.join(rootDir, "web", "public"),
    ];
    const forbidden = /omenx|predict\.fun|predict_fun|polymarket/i;
    const hits: string[] = [];

    function walk(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (
          /\.(ts|tsx|svg)$/.test(entry.name) &&
          entry.name !== "engine.test.ts"
        ) {
          const txt = fs.readFileSync(full, "utf8");
          if (forbidden.test(txt)) {
            hits.push(path.relative(rootDir, full));
          }
        }
      }
    }
    for (const d of scanDirs) walk(d);
    assert.equal(hits.length, 0, `Found forbidden competitor names in: ${hits.join(", ")}`);
    console.log("[PASS] Test 8: Zero competitor names across backend/src, web/src, and web/public");
  }

  // ---------------------------------------------------------------------------
  // Test 9: Dual-Mode Isolation (Demo $2,500 unlock never leaks into Real Devnet)
  // ---------------------------------------------------------------------------
  {
    const { engine } = createTestEngine();
    const user = Keypair.generate().publicKey.toBase58();
    await engine.unlockDemoModeWithSol({
      wallet: user,
      txSig: `VALID_2_5_SOL_${user.slice(0, 8)}`,
    });
    const demoAcc = engine.getOrCreateAuthenticatedWallet(user);
    assert.equal(demoAcc.activeMode, "DEMO");
    assert.equal(demoAcc.demoBalanceUsd, 2500);
    assert.equal(demoAcc.liveBalanceUsd, 0);

    const switched = engine.switchAccountMode(user, "DEVNET_LIVE");
    assert.equal(switched.activeMode, "DEVNET_LIVE");
    assert.equal(switched.balanceUsd, 0, "Real Devnet mode balance must remain $0.00 without real SOL deposit");
    console.log("[PASS] Test 9: Dual-Mode isolation verified (2.5 SOL Demo $2,500 strictly isolated from Real Devnet)");
  }

  // ---------------------------------------------------------------------------
  // Test 10: 2h Match Merkle Commitment + 15-day Raw Order Pruning Verifiability
  // ---------------------------------------------------------------------------
  {
    const { engine } = createTestEngine();
    const lpWallet = Keypair.generate().publicKey.toBase58();
    await engine.depositRealDevnetSol({
      wallet: lpWallet,
      txSig: `VALID_DEPOSIT_10_SOL_LP_${lpWallet.slice(0, 6)}`,
    });
    engine.depositLp(lpWallet, 500);
    const trader = Keypair.generate().publicKey.toBase58();
    await engine.depositRealDevnetSol({
      wallet: trader,
      txSig: `VALID_DEPOSIT_10_SOL_MERKLE_${trader.slice(0, 6)}`,
    });
    const auth = { wallet: trader, kind: "owner" as const, iat: Date.now(), exp: Date.now() + 60_000 };

    const fillIds: string[] = [];
    for (let i = 0; i < 5; i++) {
      const r = engine.executeTrade({
        wallet: trader,
        seriesId: "BTC-15M",
        side: i % 2 === 0 ? "YES" : "NO",
        marginUsd: 10,
        leverage: 1,
        orderType: "MARKET",
        autoRoll: false,
        auth,
      });
      assert.ok(r.fill);
      fillIds.push(r.fill.id);
    }

    const batchesBefore = engine.getCommitmentBatches();
    assert.ok(batchesBefore.length >= 1, "Must have at least 1 active 2h batch");
    const batchId = batchesBefore[0].batchId;
    const targetMatchId = fillIds[2];

    // Seal the 2-hour batch
    const sealed = engine.sealCommitmentBatch(batchId, batchesBefore[0].windowEndMs + 1000);
    assert.ok(sealed && sealed.merkleRoot.length === 64 && sealed.matchCount === 5);

    // Export compact receipt BEFORE pruning
    const receipt = engine.getMatchProof(batchId, targetMatchId);
    assert.ok(receipt && receipt.leafHash.length === 64);

    // Verify before pruning
    const vBefore = engine.verifyMatchCommitment({ batchId, matchId: targetMatchId });
    assert.equal(vBefore.verified, true);
    assert.equal(vBefore.rawOrdersPruned, false);

    // Simulate > 15 days passing and prune raw order payloads
    const after15d = sealed.windowEndMs + FIFTEEN_DAYS_MS + 60_000;
    const pruned = engine.pruneExpiredCommitmentOrders(after15d);
    assert.ok(pruned.prunedBatchIds.includes(batchId));
    assert.equal(pruned.prunedRawRecords, 5);
    assert.equal(engine.commitments.getRawMatchCount(batchId), 0, "Raw order payloads must be deleted");

    // Verify AFTER raw order deletion using BOTH matchId lookup AND self-custodied receipt!
    const vAfterById = engine.verifyMatchCommitment({ batchId, matchId: targetMatchId });
    assert.equal(vAfterById.verified, true, "Match must remain verifiable by matchId after 15d pruning");
    assert.equal(vAfterById.rawOrdersPruned, true);

    const vAfterByReceipt = engine.verifyMatchCommitment({
      batchId,
      leafHash: receipt.leafHash,
      proof: receipt.proof,
    });
    assert.equal(vAfterByReceipt.verified, true, "Match must remain verifiable by receipt after 15d pruning");

    // Tampered leaf hash & oversized proof depth (>32) must fail
    const vTampered = engine.verifyMatchCommitment({
      batchId,
      leafHash: "f".repeat(64),
      proof: receipt.proof,
    });
    assert.equal(vTampered.verified, false, "Tampered leaf hash must fail verification");

    const vOversized = engine.verifyMatchCommitment({
      batchId,
      leafHash: receipt.leafHash,
      proof: Array.from({ length: 33 }, () => ({ hash: "a".repeat(64), position: "left" as const })),
    });
    assert.equal(vOversized.verified, false, "Oversized proof (>32) must fail verification");
    assert.equal(MatchingCommitmentEngine.batchIdForTimestamp(TWO_HOURS_MS * 10), 10);
    console.log("[PASS] Test 10: 2h Merkle commitment sealed, 15d raw orders pruned, past matches remain verifiable");
  }

  // ---------------------------------------------------------------------------
  // Test 11: Fixed Max-Loss / Zero-Liquidation Catalyst Positions
  // ---------------------------------------------------------------------------
  {
    const { engine } = createTestEngine();
    const lpWallet = Keypair.generate().publicKey.toBase58();
    await engine.depositRealDevnetSol({
      wallet: lpWallet,
      txSig: `VALID_DEPOSIT_10_SOL_LP_${lpWallet.slice(0, 6)}`,
    });
    engine.depositLp(lpWallet, 500);
    const trader = Keypair.generate().publicKey.toBase58();
    await engine.depositRealDevnetSol({
      wallet: trader,
      txSig: `VALID_DEPOSIT_10_SOL_CAT_${trader.slice(0, 6)}`,
    });
    const auth = { wallet: trader, kind: "owner" as const, iat: Date.now(), exp: Date.now() + 60_000 };

    // 1. Open and settle WIN
    const cWin = engine.openCatalystPosition({
      wallet: trader,
      marketId: "CAT-NVDA-Q4-BEAT",
      side: "YES",
      collateralUsd: 100,
      entryPrice: 0.4,
      auth,
    });
    assert.equal(cWin.position.zeroLiquidation, true);
    assert.equal(cWin.position.maxLossUsd, 100);
    assert.equal(cWin.position.maxPayoutUsd, 250);
    const settledWin = engine.settleCatalystPosition({ positionId: cWin.position.id, outcome: "YES" });
    assert.equal(settledWin.payoutUsd, 250);
    assert.equal(settledWin.position.status, "WON");

    // Double-settlement must throw 409
    assert.throws(
      () => engine.settleCatalystPosition({ positionId: cWin.position.id, outcome: "YES" }),
      (err: unknown) => err instanceof HttpStatusError && err.statusCode === 409
    );

    // 2. Open and settle LOSS (strictly capped at posted collateral, zero bad debt)
    const cLoss = engine.openCatalystPosition({
      wallet: trader,
      marketId: "CAT-TSLA-DELIV",
      side: "YES",
      collateralUsd: 80,
      entryPrice: 0.5,
      auth,
    });
    const settledLoss = engine.settleCatalystPosition({ positionId: cLoss.position.id, outcome: "NO" });
    assert.equal(settledLoss.payoutUsd, 0);
    assert.equal(settledLoss.position.pnlUsd, -80);

    // 3. Open and settle INVALID (100% net collateral refund)
    const cInv = engine.openCatalystPosition({
      wallet: trader,
      marketId: "CAT-IPO-STRIPE",
      side: "NO",
      collateralUsd: 60,
      entryPrice: 0.5,
      auth,
    });
    const settledInv = engine.settleCatalystPosition({ positionId: cInv.position.id, outcome: "INVALID" });
    assert.equal(settledInv.payoutUsd, 60);
    assert.equal(settledInv.position.status, "REFUNDED");

    const inv = engine.verifyAccountingInvariant("DEVNET_LIVE");
    assert.ok(inv.ok && inv.driftUsd <= 1.0, `Catalyst accounting invariant drift=${inv.driftUsd}`);
    console.log("[PASS] Test 11: Catalyst max-loss win/loss/invalid-refund & vault conservation verified");
  }

  // ---------------------------------------------------------------------------
  // Test 12: 1-Click Voltz Shield (Atomic Perp + Opposite Prediction Shield)
  // ---------------------------------------------------------------------------
  {
    const { engine } = createTestEngine();
    const lpWallet = Keypair.generate().publicKey.toBase58();
    await engine.depositRealDevnetSol({
      wallet: lpWallet,
      txSig: `VALID_DEPOSIT_10_SOL_LP_${lpWallet.slice(0, 6)}`,
    });
    engine.depositLp(lpWallet, 500);
    const trader = Keypair.generate().publicKey.toBase58();
    await engine.depositRealDevnetSol({
      wallet: trader,
      txSig: `VALID_DEPOSIT_10_SOL_SHIELD_${trader.slice(0, 6)}`,
    });
    const auth = { wallet: trader, kind: "owner" as const, iat: Date.now(), exp: Date.now() + 60_000 };

    const shield = engine.openPerpWithShield({
      wallet: trader,
      perpMarketId: "BTC-PERP",
      perpSide: "LONG",
      perpMarginUsd: 100,
      perpLeverage: 5,
      shieldSeriesId: "BTC-15M",
      shieldMarginUsd: 25,
      auth,
    });
    assert.equal(shield.perpPosition.side, "LONG");
    assert.equal(shield.hedgePosition.side, "NO", "LONG perp must pair with opposite NO shield");
    assert.equal(shield.hedgePosition.leverage, 1);

    // Verify atomic rollback when shield leg fails (insufficient balance for both legs)
    const balBeforeFail = engine.getOrCreateAuthenticatedWallet(trader).liveBalanceUsd;
    const openPerpsBefore = engine.getFullState(trader).user!.perpPositions.length;
    assert.throws(() =>
      engine.openPerpWithShield({
        wallet: trader,
        perpMarketId: "SOL-PERP",
        perpSide: "SHORT",
        perpMarginUsd: 500,
        perpLeverage: 5,
        shieldSeriesId: "SOL-15M",
        shieldMarginUsd: 500, // exceeds remaining balance
        auth,
      })
    );
    assert.equal(engine.getOrCreateAuthenticatedWallet(trader).liveBalanceUsd, balBeforeFail);
    assert.equal(engine.getFullState(trader).user!.perpPositions.length, openPerpsBefore);

    const inv = engine.verifyAccountingInvariant("DEVNET_LIVE");
    assert.ok(inv.ok && inv.driftUsd <= 1.0, `Shield accounting invariant drift=${inv.driftUsd}`);
    console.log("[PASS] Test 12: 1-Click Voltz Shield atomic pairing, rollback, and conservation verified");
  }

  // ---------------------------------------------------------------------------
  // Test 13: Dispute Window + Invalid-Market 100% Refund + Double-Claim Guard
  // ---------------------------------------------------------------------------
  {
    const { engine } = createTestEngine();
    const lpWallet = Keypair.generate().publicKey.toBase58();
    await engine.depositRealDevnetSol({
      wallet: lpWallet,
      txSig: `VALID_DEPOSIT_10_SOL_LP_${lpWallet.slice(0, 6)}`,
    });
    engine.depositLp(lpWallet, 500);
    const trader = Keypair.generate().publicKey.toBase58();
    await engine.depositRealDevnetSol({
      wallet: trader,
      txSig: `VALID_DEPOSIT_10_SOL_DISP_${trader.slice(0, 6)}`,
    });
    const auth = { wallet: trader, kind: "owner" as const, iat: Date.now(), exp: Date.now() + 60_000 };

    const trade = engine.executeTrade({
      wallet: trader,
      seriesId: "ETH-1H",
      side: "YES",
      marginUsd: 50,
      leverage: 2,
      orderType: "MARKET",
      autoRoll: false,
      auth,
    });
    assert.ok(trade.position);
    const pos = trade.position;

    const proposed = engine.proposeRoundResolution({
      seriesId: pos.seriesId,
      roundNumber: pos.roundNumber,
      proposedOutcome: "NO",
      disputeWindowHours: 24,
    });
    assert.equal(proposed.status, "PROPOSED");
    assert.equal(proposed.disputeWindowHours, 24);

    // Refund before marked INVALID must fail
    assert.throws(
      () => engine.claimInvalidRefund({ wallet: trader, positionId: pos.id, auth }),
      (err: unknown) => err instanceof HttpStatusError && err.statusCode === 400
    );

    // Mark INVALID during dispute window
    const invState = engine.markRoundInvalid({
      seriesId: pos.seriesId,
      roundNumber: pos.roundNumber,
      reason: "Primary oracle feed unavailable",
    });
    assert.equal(invState.status, "INVALID");

    const balBeforeRefund = engine.getOrCreateAuthenticatedWallet(trader).liveBalanceUsd;
    const refund = engine.claimInvalidRefund({ wallet: trader, positionId: pos.id, auth });
    assert.equal(refund.refundedUsd, pos.marginUsd, "Must refund 100% of net posted collateral");
    assert.equal(
      engine.getOrCreateAuthenticatedWallet(trader).liveBalanceUsd,
      Math.round((balBeforeRefund + pos.marginUsd) * 1e6) / 1e6
    );

    // Double-claim MUST be blocked (409)
    assert.throws(
      () => engine.claimInvalidRefund({ wallet: trader, positionId: pos.id, auth }),
      (err: unknown) => err instanceof HttpStatusError && err.statusCode === 409
    );

    const inv = engine.verifyAccountingInvariant("DEVNET_LIVE");
    assert.ok(inv.ok && inv.driftUsd <= 1.0, `Invalid-refund accounting invariant drift=${inv.driftUsd}`);
    console.log("[PASS] Test 13: Dispute window, 100% invalid-market refund, and double-claim guard verified");
  }

  // ---------------------------------------------------------------------------
  // Test 14: 2-3 Leg Voltz Combo + LP Vault & Personal pm-AMM LP Earnings
  // ---------------------------------------------------------------------------
  {
    const { engine } = createTestEngine();
    const lpStaker = Keypair.generate().publicKey.toBase58();
    const comboTrader = Keypair.generate().publicKey.toBase58();

    // Deposit 100 SOL ($7,500) for LP staker and 10 SOL ($750) for combo trader
    for (let i = 0; i < 10; i++) {
      await engine.depositRealDevnetSol({
        wallet: lpStaker,
        txSig: `VALID_DEPOSIT_10_SOL_LP_${i}_${lpStaker.slice(0, 6)}`,
      });
    }
    await engine.depositRealDevnetSol({
      wallet: comboTrader,
      txSig: `VALID_DEPOSIT_10_SOL_CMB_${comboTrader.slice(0, 6)}`,
    });

    const auth = {
      wallet: comboTrader,
      kind: "owner" as const,
      iat: Date.now(),
      exp: Date.now() + 60_000,
    };

    // 1. LP Staker deposits $5,000 into LP Vault
    const lpDep = engine.depositLp(lpStaker, 5000);
    assert.ok(lpDep.sharesMinted > 0 && lpDep.userLpBalanceUsd > 4999);

    const beforeAnalytics = engine.getVaultAnalytics({ wallet: lpStaker, mode: "DEVNET_LIVE" });
    assert.equal(beforeAnalytics.userLp.stakedPrincipalUsd, 5000);
    assert.equal(beforeAnalytics.userLp.netEarningsUsd, 0);

    // 2. Reject 1-leg combo and duplicate assetOrGroup combo
    assert.throws(
      () =>
        engine.openComboPosition({
          wallet: comboTrader,
          stakeUsd: 50,
          legs: [
            { marketId: "BTC-5M", title: "BTC > Strike", assetOrGroup: "BTC", side: "YES", prob: 0.5 },
          ],
          auth,
        }),
      (err: unknown) => err instanceof HttpStatusError && err.statusCode === 400
    );

    assert.throws(
      () =>
        engine.openComboPosition({
          wallet: comboTrader,
          stakeUsd: 50,
          legs: [
            { marketId: "BTC-5M", title: "BTC 5m", assetOrGroup: "BTC", side: "YES", prob: 0.5 },
            { marketId: "BTC-15M", title: "BTC 15m", assetOrGroup: "btc", side: "NO", prob: 0.5 },
          ],
          auth,
        }),
      (err: unknown) => err instanceof HttpStatusError && err.statusCode === 400
    );

    // 3. Open valid 3-leg Zero-Liquidation Voltz Combo (BTC + SOL + IPO)
    const comboRes = engine.openComboPosition({
      wallet: comboTrader,
      stakeUsd: 100,
      legs: [
        { marketId: "BTC-15M", title: "BTC above strike", assetOrGroup: "BTC", side: "YES", prob: 0.5 },
        { marketId: "SOL-15M", title: "SOL above strike", assetOrGroup: "SOL", side: "YES", prob: 0.5 },
        { marketId: "IPO-STRIPE-VAL", title: "Stripe IPO > $90B", assetOrGroup: "STRIPE", side: "YES", prob: 0.6 },
      ],
      auth,
    });
    assert.equal(comboRes.combo.zeroLiquidation, true);
    assert.equal(comboRes.combo.maxLossUsd, 100);
    assert.equal(comboRes.combo.combinedProb, 0.15);
    assert.ok(comboRes.combo.multiplier > 6.6 && comboRes.combo.potentialPayoutUsd > 660);
    assert.ok(comboRes.combo.feeUsd > 0);

    // 4. Settle combo as LOST -> LP vault captures stake as MM Win, and accrue 1 day of 4.5% collateral yield
    const settledLoss = engine.settleComboPosition({ comboId: comboRes.combo.id, outcome: "LOST" });
    assert.equal(settledLoss.payoutUsd, 0);
    assert.equal(settledLoss.combo.pnlUsd, -100);

    const yieldEarned = engine.accrueVaultCollateralYield("DEVNET_LIVE", 86_400);
    assert.ok(yieldEarned > 0, "4.5% annualized reserve yield must accrue positively");

    // 5. Open a 2-leg combo and settle as REFUNDED -> exact 100% stake refund
    const combo2 = engine.openComboPosition({
      wallet: comboTrader,
      stakeUsd: 40,
      legs: [
        { marketId: "ETH-15M", title: "ETH above strike", assetOrGroup: "ETH", side: "YES", prob: 0.5 },
        { marketId: "CAT-NVDA-EARNINGS", title: "NVDA Beat", assetOrGroup: "NVDA", side: "NO", prob: 0.5 },
      ],
      auth,
    });
    const refunded = engine.settleComboPosition({ comboId: combo2.combo.id, outcome: "REFUNDED" });
    assert.equal(refunded.payoutUsd, 40);

    // 6. Verify LP Vault & Personal pm-AMM LP Earnings attribution
    const afterAnalytics = engine.getVaultAnalytics({ wallet: lpStaker, mode: "DEVNET_LIVE" });
    assert.ok(afterAnalytics.vault.comboCatalystFeesUsd > 0, "Combo fees must be tracked");
    assert.ok(afterAnalytics.vault.traderLossesCapturedUsd >= 100, "MM wins must capture lost combo stake");
    assert.ok(afterAnalytics.vault.collateralYieldUsd > 0, "Collateral yield must be tracked");
    assert.ok(afterAnalytics.vault.sharePriceUsd > 1, "LP share price must appreciate above $1.00");
    assert.ok(afterAnalytics.vault.ledger.length >= 4, "Vault cashflow ledger must record events");

    const u = afterAnalytics.userLp;
    assert.equal(u.stakedPrincipalUsd, 5000);
    assert.ok(u.currentValueUsd > 5000, `Expected LP currentValueUsd > 5000, got ${u.currentValueUsd}`);
    assert.ok(u.netEarningsUsd > 0, `Expected positive personal LP netEarningsUsd, got ${u.netEarningsUsd}`);
    assert.ok(u.feeEarningsUsd > 0, "Personal LP feeEarningsUsd must be > 0");
    assert.ok(u.collateralYieldUsd > 0, "Personal LP collateralYieldUsd must be > 0");
    assert.ok(u.mmPnlUsd > 0, "Personal LP mmPnlUsd must be > 0 from captured combo loss");
    assert.ok(
      Math.abs(u.feeEarningsUsd + u.collateralYieldUsd + u.mmPnlUsd - u.netEarningsUsd) <= 0.0001,
      "Personal LP attribution must sum strictly to netEarningsUsd"
    );

    const inv = engine.verifyAccountingInvariant("DEVNET_LIVE");
    assert.ok(inv.ok && inv.driftUsd <= 1.0, `Combo + LP analytics invariant drift=${inv.driftUsd}`);
    console.log(
      `[PASS] Test 14: 2-3 leg Voltz Combo & LP Vault personal earnings verified (LP net +$${u.netEarningsUsd.toFixed(
        4
      )}, share price $${afterAnalytics.vault.sharePriceUsd.toFixed(6)}, drift $${inv.driftUsd.toFixed(6)})`
    );
  }

  // ---------------------------------------------------------------------------
  // Test 15: Smart Liquidity Router (incl. Spark Devnet pm-AMM), LVR vs CPMM & Risk Overview
  // ---------------------------------------------------------------------------
  {
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "test";
    const { engine, bridge } = createTestEngine();
    const app = createVoltzApp(engine, bridge);
    const srv = http.createServer(app);
    await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", resolve));
    const port = (srv.address() as { port: number }).port;
    const base = `http://127.0.0.1:${port}`;

    try {
      // 1. Direct Smart Router quote + HTTP /api/v2/router/quote
      const directQuote = await quoteSmartRoute(engine, {
        seriesId: "SOL-5M",
        side: "YES",
        marginUsd: 100,
        skipRpcCheck: true,
      });
      assert.equal(directQuote.venues.length, 3, "Must quote all 3 liquidity venues");
      assert.equal(
        directQuote.venues.filter((v) => v.recommended).length,
        1,
        "Exactly one venue must be recommended"
      );
      assert.equal(directQuote.sparkProgramId, SPARK_PM_AMM_PROGRAM_ID);
      assert.ok(directQuote.priceImprovementBps > 0, "Smart Router must beat naive CPMM");

      const routerRes = await fetch(
        `${base}/api/v2/router/quote?seriesId=SOL-5M&side=YES&marginUsd=100`
      );
      assert.equal(routerRes.status, 200);
      const routerJson = (await routerRes.json()) as {
        ok: boolean;
        sparkProgramId: string;
        venues: Array<{ id: string }>;
        priceImprovementBps: number;
      };
      assert.equal(routerJson.ok, true);
      assert.equal(routerJson.sparkProgramId, SPARK_PM_AMM_PROGRAM_ID);
      assert.equal(routerJson.venues.length, 3);
      assert.ok(routerJson.priceImprovementBps > 0);

      // 2. Closed-form Dynamic pm-AMM vs CPMM LVR mathematical dominance
      const { lvrComparison, lvrSavedPct } = computeLvrComparisonCurve();
      assert.ok(lvrComparison.length >= 10);
      for (const pt of lvrComparison) {
        if (pt.timeElapsedPct > 0) {
          assert.ok(
            pt.pmAmmLvrPct < pt.cpmmLvrPct,
            `Dynamic pm-AMM LVR (${pt.pmAmmLvrPct}%) must stay strictly below CPMM (${pt.cpmmLvrPct}%) at ${pt.timeElapsedPct}%`
          );
        }
      }
      assert.ok(lvrSavedPct > 50, `Expected >50% LVR saved vs CPMM, got ${lvrSavedPct}%`);

      // 3. Risk Overview & Solvency Invariant
      const riskRes = await fetch(`${base}/api/v2/risk/overview`);
      assert.equal(riskRes.status, 200);
      const riskJson = (await riskRes.json()) as {
        ok: boolean;
        solvencyRatioPct: number;
        vaultConservationDriftUsd: number;
        programs: { sparkPmAmmProgramId: string };
        oracles: Array<{ asset: string; stale: boolean; divergent: boolean }>;
        lvrSavedPct: number;
      };
      assert.equal(riskJson.ok, true);
      assert.ok(riskJson.solvencyRatioPct >= 100, "Protocol solvency ratio must be >= 100%");
      assert.ok(
        riskJson.vaultConservationDriftUsd <= 1e-6,
        `Vault conservation drift must be <= 1e-6, got ${riskJson.vaultConservationDriftUsd}`
      );
      assert.equal(riskJson.programs.sparkPmAmmProgramId, SPARK_PM_AMM_PROGRAM_ID);
      assert.equal(riskJson.oracles.length, 3);
      assert.ok(riskJson.oracles.every((o) => !o.stale && !o.divergent));

      // 4. Autonomous Agent Overview
      const agentRes = await fetch(`${base}/api/v2/agent/overview`);
      assert.equal(agentRes.status, 200);
      const agentJson = (await agentRes.json()) as {
        ok: boolean;
        botScriptPath: string;
        endpoints: unknown[];
      };
      assert.equal(agentJson.ok, true);
      assert.equal(agentJson.botScriptPath, "scripts/voltz-agent-bot.ts");
      assert.ok(agentJson.endpoints.length >= 6);

      console.log(
        `[PASS] Test 15: Smart Router (+${routerJson.priceImprovementBps} bps vs CPMM), Dynamic pm-AMM LVR dominance (${lvrSavedPct}% saved), Risk Overview (drift $${riskJson.vaultConservationDriftUsd.toFixed(
          6
        )}) & Agent API verified`
      );
    } finally {
      srv.close();
      process.env.NODE_ENV = prevNodeEnv;
    }
  }

  // =========================================================================
  // Test 16: Real $0 Initial TVL, Seed-Derived Sub-Account Custody & V3 Features
  // =========================================================================
  {
    const { engine, bridge } = createTestEngine();
    const initState = engine.getFullState();
    assert.equal(initState.lpVault.tvlUsd, 0, "Initial LP vault TVL must be $0 (no fake TVL)");

    const userWallet = Keypair.generate().publicKey.toBase58();
    const sub1 = bridge.deriveUserDepositSubAccount(userWallet);
    const sub2 = bridge.deriveUserDepositSubAccount(userWallet);
    assert.equal(sub1.address, sub2.address, "Sub-account address must be deterministic from seeds");

    // Mock 2.0 SOL arriving in user's personal seed-derived sub-account
    bridge.getSubAccountBalanceLamports = async () => ({
      address: sub1.address,
      lamports: 2 * LAMPORTS_PER_SOL,
      sol: 2.0,
    });
    const synced = await engine.syncSubAccountDeposit({ wallet: userWallet });
    assert.equal(synced.subAccountAddress, sub1.address);
    assert.equal(synced.solDeposited, 2);
    assert.ok(synced.creditedUsd > 100, "2.0 SOL should credit >$100 USD");

    // Calling sync again with no new SOL must reject (no double-crediting!)
    await assert.rejects(
      () => engine.syncSubAccountDeposit({ wallet: userWallet }),
      (err: unknown) => err instanceof HttpStatusError && err.statusCode === 400
    );

    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "test";
    const app = createVoltzApp(engine, bridge);
    const srv = http.createServer(app);
    await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", () => resolve()));
    const addr = srv.address() as { port: number };
    const base = `http://127.0.0.1:${addr.port}`;
    try {
      const boostRes = await fetch(`${base}/api/v2/yield/boost-calc?stakeUsd=200&entryProb=0.4&daysHeld=30`);
      assert.equal(boostRes.status, 200);
      const boostJson = (await boostRes.json()) as { ok: boolean; effectiveApyIfWinPct: number; bonusOutcomeShares: number };
      assert.equal(boostJson.ok, true);
      assert.ok(boostJson.effectiveApyIfWinPct > 10, "Effective boosted APY at 40c should exceed 10%");
      assert.ok(boostJson.bonusOutcomeShares > 0);

      const earnRes = await fetch(`${base}/api/v2/earn/vaults`);
      assert.equal(earnRes.status, 200);
      const earnJson = (await earnRes.json()) as { ok: boolean; totalRealTvlUsd: number; vaults: Array<{ symbol: string }> };
      assert.equal(earnJson.ok, true);
      assert.equal(earnJson.totalRealTvlUsd, 0, "Earn vaults must start at $0 real TVL");
      assert.ok(earnJson.vaults.some((v) => v.symbol === "NVDAx"), "NVDAx stock earn vault must exist");

      const proofRes = await fetch(`${base}/api/v2/markets/CAT-NVDA-EARNINGS/settlement-proof`);
      assert.equal(proofRes.status, 200);
      const proofJson = (await proofRes.json()) as { ok: boolean; stages: unknown[]; evidenceSha256: string };
      assert.equal(proofJson.ok, true);
      assert.equal(proofJson.stages.length, 5);
      assert.equal(proofJson.evidenceSha256.length, 64);

      console.log(
        `[PASS] Test 16: Real $0 initial TVL, deterministic seed sub-account (${sub1.address.slice(0, 6)}..), anti-replay sync & V3 features verified`
      );
    } finally {
      srv.close();
      process.env.NODE_ENV = prevNodeEnv;
    }
  }

  // =========================================================================
  // Test 17: Devnet SPL Mints (USDC + NVDAx/TSLAx/AAPLx), Multi-Asset Sub-Account Sync & Earn Vault Conservation
  // =========================================================================
  {
    const { engine, bridge } = createTestEngine();
    const supported = bridge.getSupportedSplTokens();
    const usdcMeta = supported.find((t) => t.symbol === "USDC");
    const nvdaMeta = supported.find((t) => t.symbol === "NVDAx");
    const tslaMeta = supported.find((t) => t.symbol === "TSLAx");
    const aaplMeta = supported.find((t) => t.symbol === "AAPLx");
    assert.ok(usdcMeta && usdcMeta.mintAddress === OFFICIAL_DEVNET_USDC_MINT, "Official Circle Devnet USDC mint must be registered");
    assert.ok(nvdaMeta && tslaMeta && aaplMeta, "Deterministic NVDAx, TSLAx, AAPLx Devnet SPL mints must be registered");

    const userWallet = Keypair.generate().publicKey.toBase58();
    const sub = bridge.deriveUserDepositSubAccount(userWallet);

    // Mock 0 SOL + 150 USDC + 1 NVDAx ($138.50) arriving in user's personal seed-derived sub-account
    bridge.getSubAccountBalanceLamports = async () => ({
      address: sub.address,
      lamports: 0,
      sol: 0,
    });
    bridge.getSubAccountSplBalances = async () => [
      {
        symbol: "USDC",
        name: usdcMeta.name,
        mint: usdcMeta.mintAddress,
        ata: sub.address,
        decimals: 6,
        rawAmount: String(150 * 1_000_000),
        uiAmount: 150,
        priceUsd: 1.0,
        usdValue: 150,
        isOfficialUsdc: true,
        mintableOnDevnet: false,
      },
      {
        symbol: "NVDAx",
        name: nvdaMeta.name,
        mint: nvdaMeta.mintAddress,
        ata: sub.address,
        decimals: 6,
        rawAmount: String(1 * 1_000_000),
        uiAmount: 1,
        priceUsd: 138.5,
        usdValue: 138.5,
        isOfficialUsdc: false,
        mintableOnDevnet: true,
        targetVaultId: "EARN-NVDAX",
      },
    ];

    const synced = await engine.syncSubAccountDeposit({ wallet: userWallet });
    assert.equal(synced.creditedUsd, 288.5, "150 USDC + 1 NVDAx ($138.50) must credit $288.50");
    assert.equal(synced.splCredited.length, 2);

    // Anti-replay check: immediate second sync with no new SPL must fail with 400
    await assert.rejects(
      () => engine.syncSubAccountDeposit({ wallet: userWallet }),
      (err: unknown) => err instanceof HttpStatusError && err.statusCode === 400
    );

    const invAfterSync = engine.verifyAccountingInvariant("DEVNET_LIVE");
    assert.equal(invAfterSync.ok, true);
    assert.equal(invAfterSync.driftUsd, 0, "Conservation drift after SPL deposit sync must be $0.000000");

    // Verify Hold-to-Earn Stock Vault deposit + withdrawal maintains $0.000000 conservation drift
    const v3 = new V3FeatureStore(engine);
    v3.depositToEarnVault(userWallet, "EARN-NVDAX", 138.5);
    const invDuringEarn = engine.verifyAccountingInvariant("DEVNET_LIVE");
    assert.equal(invDuringEarn.ok, true);
    assert.equal(invDuringEarn.driftUsd, 0, "Conservation drift during Earn Vault deposit must be $0.000000");

    v3.withdrawFromEarnVault(userWallet, "EARN-NVDAX", 138.5);
    const invAfterWithdraw = engine.verifyAccountingInvariant("DEVNET_LIVE");
    assert.equal(invAfterWithdraw.ok, true);
    assert.equal(invAfterWithdraw.driftUsd, 0, "Conservation drift after Earn Vault withdraw must be $0.000000");

    console.log(
      `[PASS] Test 17: Devnet SPL Mints (USDC + NVDAx/TSLAx/AAPLx), $288.50 multi-asset sync, anti-replay & Earn Vault conservation (drift $0.000000) verified`
    );
  }

  // =========================================================================
  // Test 18: Expanded Multi-Sector Catalog, Verified Oracle Listing, Community Perp & Auto-Delete LP Refund
  // =========================================================================
  {
    const baseCatalog = getCatalogMarkets();
    assert.ok(baseCatalog.length >= 18, `Expected >= 18 curated markets, got ${baseCatalog.length}`);
    assert.ok(!baseCatalog.some((m) => (m.category as string) === "HACKATHON"), "Zero HACKATHON markets should remain");
    assert.ok(baseCatalog.some((m) => m.category === "CRYPTO"), "CRYPTO markets must exist");
    assert.ok(baseCatalog.some((m) => m.category === "MACRO"), "MACRO markets must exist");
    assert.ok(baseCatalog.some((m) => m.category === "EQUITIES"), "EQUITIES markets must exist");
    assert.ok(baseCatalog.every((m) => m.volumeUsd === 0), "Curated catalog must start with $0 fake volume");

    // Verify Pyth token oracle validation
    const wifOracle = await verifyTokenOracle({ symbol: "WIF", oracleType: "PYTH_HERMES" });
    assert.equal(wifOracle.verified, true);
    assert.ok(wifOracle.priceUsd > 0);
    await assert.rejects(
      () => verifyTokenOracle({ symbol: "FAKEUNLISTED99", oracleType: "PYTH_HERMES" }),
      (err: unknown) => err instanceof HttpStatusError && err.statusCode === 400
    );

    const { engine } = createTestEngine();
    const creator = Keypair.generate().publicKey.toBase58();
    await engine.depositRealDevnetSol({
      wallet: creator,
      txSig: `VALID_DEPOSIT_10_SOL_COMM_${creator.slice(0, 6)}`,
    });
    const startBal = engine.getFullState(creator).user!.account.liveBalanceUsd;

    const comm = new CommunityMarketManager(engine);
    // 1. Create Community Prediction Market ($60 LP seed, 1h sunset)
    const predCreated = await comm.createCommunityMarket({
      wallet: creator,
      productType: "PREDICTION",
      symbol: "WIF",
      oracleType: "PYTH_HERMES",
      seedLiquidityUsd: 60,
      sunsetAfterHours: 1,
      minVolumeToKeepUsd: 50,
    });
    assert.ok(predCreated.prediction && predCreated.catalogMarket);
    assert.ok(
      getCatalogMarkets("COMMUNITY").some((m) => m.id === predCreated.prediction!.id),
      "Community prediction market must appear in catalog"
    );

    // 2. Create Community Perp ($120 LP seed) + Open & Close LONG trade
    const perpCreated = await comm.createCommunityMarket({
      wallet: creator,
      productType: "PERP",
      symbol: "BONK",
      oracleType: "PYTH_HERMES",
      maxLeverage: 10,
      seedLiquidityUsd: 120,
      sunsetAfterHours: 1,
    });
    assert.ok(perpCreated.perp);
    const opened = comm.openCommunityPerpPosition({
      wallet: creator,
      marketId: perpCreated.perp.id,
      side: "LONG",
      marginUsd: 20,
      leverage: 5,
    });
    assert.equal(opened.position.closed, false);
    const invMid = engine.verifyAccountingInvariant("DEVNET_LIVE");
    assert.equal(invMid.driftUsd, 0, "Conservation drift during open community perp must be $0.000000");

    comm.closeCommunityPerpPosition(creator, opened.position.id);
    const invAfterClose = engine.verifyAccountingInvariant("DEVNET_LIVE");
    assert.equal(invAfterClose.driftUsd, 0, "Conservation drift after closing community perp must be $0.000000");

    // 3. Advance clock +2 hours with 0 volume on WIF prediction -> Auto-Delete + 100% $60 LP refund!
    const swept = comm.sweepInactiveCommunityMarkets(Date.now() + 2 * 3_600_000);
    assert.ok(
      swept.deletedIds.includes(predCreated.prediction.id),
      "Inactive WIF community prediction market must be auto-deleted"
    );
    assert.equal(swept.totalRefundedUsd, 60);
    assert.ok(
      !getCatalogMarkets("COMMUNITY").some((m) => m.id === predCreated.prediction!.id),
      "Auto-deleted market must be removed from active catalog"
    );

    // Delist BONK-PERP too & confirm creator recovers full balance (minus trading fees retained in pool -> returned on delist!)
    comm.delistByCreator(creator, perpCreated.perp.id);
    const endBal = engine.getFullState(creator).user!.account.liveBalanceUsd;
    assert.ok(Math.abs(endBal - startBal) < 0.01, `Expected creator balance ~$${startBal}, got $${endBal}`);
    const invFinal = engine.verifyAccountingInvariant("DEVNET_LIVE");
    assert.equal(invFinal.driftUsd, 0, "Final conservation drift after auto-delete & delist must be $0.000000");

    console.log(
      `[PASS] Test 18: 18+ multi-sector catalog, verified Pyth oracle listing, community perp trade & auto-delete 100% LP refund (drift $0.000000) verified`
    );
  }

  // =========================================================================
  // Test 19: Cross-Device Privy Auth Canonical Wallet & Full V2/V3 Snapshot Persistence
  // =========================================================================
  {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevPrivyHmac = process.env.VOLTZ_ALLOW_TEST_PRIVY_HMAC;
    process.env.NODE_ENV = "test";
    process.env.VOLTZ_ALLOW_TEST_PRIVY_HMAC = "1";

    const { engine, bridge } = createTestEngine();
    const app = createVoltzApp(engine, bridge);
    const srv = http.createServer(app);
    await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", resolve));
    const port = (srv.address() as { port: number }).port;
    const base = `http://127.0.0.1:${port}`;

    try {
      const privyDid = "did:privy:crossdevice_test_user_001";
      const jwt1 = issueTestPrivyAccessToken(privyDid);
      const preferredWallet = Keypair.generate().publicKey.toBase58();

      // Device 1 logs in via Privy
      const login1 = await fetch(`${base}/api/auth/privy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accessToken: jwt1,
          solanaWallet: preferredWallet,
          emailOrSocial: "trader@voltz.test",
        }),
      });
      assert.equal(login1.status, 200);
      const j1 = (await login1.json()) as { ok: boolean; token: string; wallet: string };
      assert.equal(j1.ok, true);
      assert.equal(j1.wallet, preferredWallet);

      // Deposit collateral via mocked sub-account sync
      bridge.getSubAccountBalanceLamports = async () => ({
        address: bridge.deriveUserDepositSubAccount(j1.wallet).address,
        lamports: 10 * LAMPORTS_PER_SOL,
        sol: 10,
      });
      await engine.syncSubAccountDeposit({ wallet: j1.wallet });

      // Open prediction + perp + catalyst + V2 shield + V3 earn vault deposit
      const tradeRes = await fetch(`${base}/api/trade`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${j1.token}` },
        body: JSON.stringify({ seriesId: "BTC-5M", side: "YES", marginUsd: 25, leverage: 1 }),
      });
      assert.equal(tradeRes.status, 200);

      const catRes = await fetch(`${base}/api/v2/catalyst/open`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${j1.token}` },
        body: JSON.stringify({ marketId: "CAT-NVDA-EARNINGS", side: "YES", collateralUsd: 30 }),
      });
      assert.equal(catRes.status, 200);

      const shieldRes = await fetch(`${base}/api/v2/shield/open`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${j1.token}` },
        body: JSON.stringify({
          perpMarketId: "SOL-PERP",
          perpSide: "LONG",
          perpMarginUsd: 40,
          perpLeverage: 5,
          shieldSeriesId: "SOL-15M",
          shieldMarginUsd: 12.5,
        }),
      });
      assert.equal(shieldRes.status, 200);

      const earnRes = await fetch(`${base}/api/v2/earn/deposit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${j1.token}` },
        body: JSON.stringify({ vaultId: "EARN-SOL", amountUsd: 50 }),
      });
      assert.equal(earnRes.status, 200);

      const snap = engine.getPersistedSnapshot();
      const origBalance = engine.getFullState(j1.wallet).user!.account.liveBalanceUsd;

      // Simulate server restart & fresh engine + router hydration from Neon/disk snapshot
      const fresh = createTestEngine();
      fresh.engine.applyPersistedSnapshot(snap);
      const freshApp = createVoltzApp(fresh.engine, fresh.bridge);
      const srv2 = http.createServer(freshApp);
      await new Promise<void>((resolve) => srv2.listen(0, "127.0.0.1", resolve));
      const port2 = (srv2.address() as { port: number }).port;
      const base2 = `http://127.0.0.1:${port2}`;

      try {
        // Device 2 logs in with SAME Privy DID (even with a different/missing preferred wallet!)
        const jwt2 = issueTestPrivyAccessToken(privyDid);
        const login2 = await fetch(`${base2}/api/auth/privy`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            accessToken: jwt2,
            solanaWallet: Keypair.generate().publicKey.toBase58(),
            emailOrSocial: "trader@voltz.test",
          }),
        });
        assert.equal(login2.status, 200);
        const j2 = (await login2.json()) as {
          ok: boolean;
          wallet: string;
          account: { liveBalanceUsd: number };
        };
        assert.equal(j2.wallet, preferredWallet, "Second device must resolve exact canonical wallet");
        assert.ok(
          Math.abs(j2.account.liveBalanceUsd - origBalance) < 1e-4,
          "Persisted balance must match across restart & devices"
        );

        const freshState = fresh.engine.getFullState(preferredWallet);
        assert.ok((freshState.user?.positions.length ?? 0) >= 2, "Prediction positions must persist");
        assert.ok((freshState.user?.perpPositions.length ?? 0) >= 1, "Perp positions must persist");

        const shRes = await fetch(`${base2}/api/v2/shield/positions?wallet=${preferredWallet}`);
        const shJson = (await shRes.json()) as { shields: unknown[] };
        assert.equal(shJson.shields.length, 1, "Voltz Shield records must persist");

        const evRes = await fetch(`${base2}/api/v2/earn/vaults?wallet=${preferredWallet}`);
        const evJson = (await evRes.json()) as {
          vaults: Array<{ id: string; userDepositedUsd: number; apyKind: string }>;
        };
        const solVault = evJson.vaults.find((v) => v.id === "EARN-SOL");
        assert.ok(solVault && solVault.userDepositedUsd === 50, "Earn vault deposit must persist");
        assert.equal(solVault?.apyKind, "LIVE_ENGINE", "Crypto vault APY must be marked LIVE_ENGINE");

        const invAfterHydrate = fresh.engine.verifyAccountingInvariant("DEVNET_LIVE");
        assert.equal(
          invAfterHydrate.driftUsd,
          0,
          `Conservation drift after full V2/V3 snapshot hydration must be $0.000000, got ${invAfterHydrate.driftUsd}`
        );

        console.log(
          `[PASS] Test 19: Cross-device Privy DID canonical wallet, decimal Shield ($12.50), full V2/V3 snapshot persistence & $0.000000 drift verified`
        );
      } finally {
        srv2.close();
      }
    } finally {
      srv.close();
      process.env.NODE_ENV = prevNodeEnv;
      process.env.VOLTZ_ALLOW_TEST_PRIVY_HMAC = prevPrivyHmac;
    }
  }

  console.log("\n=== ALL 19 ACCEPTANCE, SECURITY & PERSISTENCE TESTS PASSED! ===");
}

runAcceptanceSuite().catch((err) => {
  console.error("\n[ACCEPTANCE SUITE FAILED]", err);
  process.exit(1);
});
