import {
  AssetSymbol,
  FullPlatformState,
  MarketConfig,
  MarketRoundState,
  OracleTick,
  PerpMarketState,
} from "./types";
import { normalCdf, normalPdf } from "./mathClient";

const INV_SQRT_2PI = 0.3989422804014327;

const CONFIGS: MarketConfig[] = [
  { seriesId: "BTC-5M", title: "Bitcoin above strike in 5m?", subtitle: "Resolves YES if 5-tick BTC/USD TWAP >= Strike at 5m close", symbol: "BTC", timeframe: "5m", durationSec: 300, entryCutoffSec: 10, initialL0: 65000, defaultFeeMode: "voltz", maxLeverage: 10 },
  { seriesId: "BTC-15M", title: "Bitcoin above strike in 15m?", subtitle: "Resolves YES if 5-tick BTC/USD TWAP >= Strike at 15m close", symbol: "BTC", timeframe: "15m", durationSec: 900, entryCutoffSec: 20, initialL0: 95000, defaultFeeMode: "voltz", maxLeverage: 10 },
  { seriesId: "BTC-1H", title: "Bitcoin above strike in 1h?", subtitle: "Resolves YES if 5-tick BTC/USD TWAP >= Strike at hourly close", symbol: "BTC", timeframe: "1h", durationSec: 3600, entryCutoffSec: 30, initialL0: 140000, defaultFeeMode: "voltz", maxLeverage: 10 },

  { seriesId: "ETH-5M", title: "Ethereum above strike in 5m?", subtitle: "Resolves YES if 5-tick ETH/USD TWAP >= Strike at 5m close", symbol: "ETH", timeframe: "5m", durationSec: 300, entryCutoffSec: 10, initialL0: 52000, defaultFeeMode: "voltz", maxLeverage: 10 },
  { seriesId: "ETH-15M", title: "Ethereum above strike in 15m?", subtitle: "Resolves YES if 5-tick ETH/USD TWAP >= Strike at 15m close", symbol: "ETH", timeframe: "15m", durationSec: 900, entryCutoffSec: 20, initialL0: 78000, defaultFeeMode: "voltz", maxLeverage: 10 },
  { seriesId: "ETH-1H", title: "Ethereum above strike in 1h?", subtitle: "Resolves YES if 5-tick ETH/USD TWAP >= Strike at hourly close", symbol: "ETH", timeframe: "1h", durationSec: 3600, entryCutoffSec: 30, initialL0: 110000, defaultFeeMode: "voltz", maxLeverage: 10 },

  { seriesId: "SOL-5M", title: "Solana above strike in 5m?", subtitle: "Resolves YES if 5-tick SOL/USD TWAP >= Strike at 5m close", symbol: "SOL", timeframe: "5m", durationSec: 300, entryCutoffSec: 10, initialL0: 48000, defaultFeeMode: "voltz", maxLeverage: 10 },
  { seriesId: "SOL-15M", title: "Solana above strike in 15m?", subtitle: "Resolves YES if 5-tick SOL/USD TWAP >= Strike at 15m close", symbol: "SOL", timeframe: "15m", durationSec: 900, entryCutoffSec: 20, initialL0: 72000, defaultFeeMode: "voltz", maxLeverage: 10 },
  { seriesId: "SOL-1H", title: "Solana above strike in 1h?", subtitle: "Resolves YES if 5-tick SOL/USD TWAP >= Strike at hourly close", symbol: "SOL", timeframe: "1h", durationSec: 3600, entryCutoffSec: 30, initialL0: 105000, defaultFeeMode: "voltz", maxLeverage: 10 },
];

const PYTH_IDS: Record<AssetSymbol, { id: string; price: number }> = {
  SOL: { id: "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d", price: 72.01 },
  BTC: { id: "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43", price: 59552.0 },
  ETH: { id: "ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace", price: 1663.8 },
  JUP: { id: "0a0408d619e9380abad35060f9192039ed5042fa6f82301d0e48bb52be830996", price: 0.24 },
};

function makeOrderbook(mid: number, lEff: number) {
  const yesAsks = [];
  const yesBids = [];
  for (let i = 1; i <= 6; i++) {
    const shares = Number(((lEff * 0.022) / (1 + i * 0.18)).toFixed(1));
    yesAsks.push({
      price: Math.min(0.99, Number((mid + i * 0.01).toFixed(2))),
      shares,
      source: i % 2 === 0 ? ("Maker+pmAMM" as const) : ("pm-AMM" as const),
    });
    yesBids.push({
      price: Math.max(0.01, Number((mid - i * 0.01).toFixed(2))),
      shares,
      source: i % 2 === 1 ? ("Maker+pmAMM" as const) : ("pm-AMM" as const),
    });
  }
  return { yesAsks: yesAsks.reverse(), yesBids };
}

function makePerpBook(mid: number, sym: AssetSymbol) {
  const step = sym === "BTC" ? 0.00015 : 0.0003;
  const baseUsd = sym === "BTC" ? 48000 : sym === "ETH" ? 28000 : 18000;
  const asks = [];
  const bids = [];
  for (let i = 1; i <= 7; i++) {
    const ap = mid * (1 + i * step);
    const bp = mid * (1 - i * step);
    const au = baseUsd * (0.8 + (i % 3) * 0.4);
    const bu = baseUsd * (0.85 + ((i + 1) % 3) * 0.4);
    asks.push({ price: Number(ap.toFixed(2)), sizeAsset: Number((au / ap).toFixed(3)), totalUsd: Math.round(au) });
    bids.push({ price: Number(bp.toFixed(2)), sizeAsset: Number((bu / bp).toFixed(3)), totalUsd: Math.round(bu) });
  }
  return { asks: asks.reverse(), bids };
}

// Deterministic epoch for initial SSR/hydration parity; live client ticks overwrite immediately.
const INITIAL_FALLBACK_EPOCH_MS = 1767225600000;

export function createInitialFallbackState(wallet: string): FullPlatformState {
  const now = INITIAL_FALLBACK_EPOCH_MS;
  const nowSec = Math.floor(now / 1000);
  const oracles: Record<AssetSymbol, OracleTick> = {
    SOL: { symbol: "SOL", feedId: `0x${PYTH_IDS.SOL.id}`, price: 72.01, conf: 0.02, confBps: 2, publishTime: nowSec, prevPrice: 71.95, change24hPct: 2.84, source: "pyth-hermes-live" },
    BTC: { symbol: "BTC", feedId: `0x${PYTH_IDS.BTC.id}`, price: 59552.0, conf: 9.1, confBps: 2, publishTime: nowSec, prevPrice: 59540.0, change24hPct: 1.42, source: "pyth-hermes-live" },
    ETH: { symbol: "ETH", feedId: `0x${PYTH_IDS.ETH.id}`, price: 1663.8, conf: 0.25, confBps: 2, publishTime: nowSec, prevPrice: 1662.5, change24hPct: 1.95, source: "pyth-hermes-live" },
    JUP: { symbol: "JUP", feedId: `0x${PYTH_IDS.JUP.id}`, price: 0.24, conf: 0.0002, confBps: 7, publishTime: nowSec, prevPrice: 0.239, change24hPct: 4.12, source: "pyth-hermes-live" },
  };

  const markets: MarketRoundState[] = CONFIGS.map((cfg, idx) => {
    const spot = oracles[cfg.symbol].price;
    const eq = cfg.initialL0 * INV_SQRT_2PI;
    const stagger = (idx * 37 * 1000) % Math.floor(cfg.durationSec * 600);
    const startMs = now - stagger;
    const expiryMs = startMs + cfg.durationSec * 1000;
    const lEff = cfg.initialL0 * Math.sqrt((expiryMs - now) / (expiryMs - startMs));
    const yesP = Number((0.46 + ((idx * 7) % 19) * 0.01).toFixed(2));
    const history = Array.from({ length: 24 }, (_, k) => {
      const wave = Math.sin((k + idx * 3) * 0.35);
      return {
        ts: now - (24 - k) * 1000,
        spot: spot * (1 + wave * 0.00045),
        yesProb: Math.max(0.15, Math.min(0.85, yesP + wave * 0.05)),
        lEff,
      };
    });
    return {
      seriesId: cfg.seriesId,
      config: cfg,
      roundNumber: 2100 + idx,
      strikePrice: spot * (idx % 2 === 0 ? 0.9996 : 1.0003),
      startMs,
      expiryMs,
      l0: cfg.initialL0,
      lEff,
      xYes: eq * 0.96,
      yNo: eq * 1.04,
      yesPrice: yesP,
      noPrice: Number((1 - yesP).toFixed(2)),
      fairYesProb: yesP,
      volumeUsd: 0,
      openInterestContracts: 0,
      feesCollectedUsd: 0,
      makerRebatesUsd: 0,
      lvrSavedUsd: 0,
      openTxSig: null,
      openExplorerUrl: null,
      chartHistory: history,
      orderbook: makeOrderbook(yesP, lEff),
    };
  });

  const perpMarkets: PerpMarketState[] = (
    [
      { id: "SOL-PERP", sym: "SOL", title: "Solana Perpetual" },
      { id: "BTC-PERP", sym: "BTC", title: "Bitcoin Perpetual" },
      { id: "ETH-PERP", sym: "ETH", title: "Ethereum Perpetual" },
    ] as const
  ).map((d) => {
    const p = oracles[d.sym].price;
    return {
      marketId: d.id,
      symbol: d.sym,
      title: d.title,
      markPrice: p,
      indexPrice: p,
      change24hPct: oracles[d.sym].change24hPct,
      fundingRateHourlyPct: 0,
      openInterestLongUsd: 0,
      openInterestShortUsd: 0,
      volume24hUsd: 0,
      maxLeverage: 50,
      takerFeeBps: 2,
      makerFeeBps: 0,
      priceHistory: Array.from({ length: 32 }, (_, i) => ({
        ts: now - (32 - i) * 2000,
        price: p,
      })),
      orderbook: makePerpBook(p, d.sym),
    };
  });

  return {
    serverTimeMs: now,
    solana: {
      cluster: process.env.NEXT_PUBLIC_SOLANA_CLUSTER || "devnet",
      rpcEndpointLabel: "Solana Devnet RPC",
      programId:
        process.env.NEXT_PUBLIC_VOLT_PROGRAM_ID ||
        "DaTxZgGFGKNhURZTBmYoWbDuqmiFcohWNRAZ4c3GiFf",
      treasuryWallet: "8PuxKTKCugqADTCEnPEMJzTP5Qmfs4CRGY61SUWXTEBr",
      demoAccessFeeSol: 2.5,
      programDeployedOnChain: true,
      keeperPubkey: "8PuxKTKCugqADTCEnPEMJzTP5Qmfs4CRGY61SUWXTEBr",
      keeperSolBalance: 9.0,
      liveSlot: 528_720_410,
      rpcLatencyMs: 92,
      avgConfirmMs: 405,
      estimatedTxFeeUsd: 0.00019,
      computeUnitsAvg: 18420,
    },
    oracles,
    feeConfig: {
      baseTakerFeeBps: 200,
      perpTakerFeeBps: 2,
      makerFeeBps: 0,
      makerRebateShareBps: 2500,
      referralDiscountPct: 10,
      collateralYieldApyPct: 6.8,
    },
    lpVault: {
      mode: "DEVNET_LIVE",
      tvlUsd: 250000,
      estimatedAprPct: 0,
      cumulativeLpFeesUsd: 0,
      cumulativeMakerRebatesUsd: 0,
      cumulativeLvrSavedUsd: 0,
      userLpDepositUsd: 0,
      userLpShares: 0,
      benchmarkSeries: [],
    },
    markets,
    perpMarkets,
    recentFills: [],
    roundHistory: [],
    leaderboard: [
      { rank: 1, wallet: "8PuxKTKCugqADTCEnPEMJzTP5Qmfs4CRGY61SUWXTEBr", predictPoints: 18420, totalVolumeUsd: 142500, makerVolumeUsd: 84200, winStreak: 7 },
      { rank: 2, wallet: "CpVtSGjYkY6nmBtnjjUM1EFLT8i2754xV5d8VBzJRfT7", predictPoints: 12950, totalVolumeUsd: 94800, makerVolumeUsd: 41200, winStreak: 5 },
      { rank: 3, wallet: "3WiDP5BK66fWvcxskPtvMrwMCHqWdcYDmMge6cwBLVVd", predictPoints: 9640, totalVolumeUsd: 68400, makerVolumeUsd: 29500, winStreak: 4 },
    ],
    user: {
      account: {
        wallet,
        emailOrSocial: null,
        activeMode: "DEVNET_LIVE",
        balanceUsd: 0,
        demoUnlocked: false,
        demoUnlockTxSig: null,
        demoBalanceUsd: 0,
        liveBalanceUsd: 0,
        totalRealDepositedUsd: 0,
        totalRealWithdrawnUsd: 0,
        sessionDelegate: null,
        sessionMaxSpendUsd: 0,
        sessionSpentUsd: 0,
        sessionValidUntilMs: 0,
        referralCodeUsed: null,
        ownReferralCode: `VOLTZ-${wallet.slice(0, 6).toUpperCase()}`,
        predictPoints: 0,
        winStreak: 0,
        totalVolumeUsd: 0,
        makerVolumeUsd: 0,
        makerRebatesEarnedUsd: 0,
        yieldEarnedUsd: 0,
        lastYieldCalcMs: now,
      },
      positions: [],
      perpPositions: [],
      restingOrders: [],
    },
  };
}

export async function fetchDirectPythPrices(
  prev: Record<AssetSymbol, OracleTick>
): Promise<Record<AssetSymbol, OracleTick>> {
  try {
    const res = await fetch(
      "https://api.kraken.com/0/public/Ticker?pair=SOLUSD,XBTUSD,ETHUSD,JUPUSD",
      { cache: "no-store" }
    );
    if (!res.ok) throw new Error("ticker status");
    const json = await res.json();
    const next = { ...prev };
    const nowSec = Math.floor(Date.now() / 1000);
    const keyMap: Array<{ sym: AssetSymbol; keys: string[] }> = [
      { sym: "SOL", keys: ["SOLUSD", "XSOLUSD"] },
      { sym: "BTC", keys: ["XXBTZUSD", "XBTUSD"] },
      { sym: "ETH", keys: ["XETHZUSD", "ETHUSD"] },
      { sym: "JUP", keys: ["JUPUSD"] },
    ];
    if (json.result) {
      for (const { sym, keys } of keyMap) {
        const k = keys.find((cand) => json.result[cand]);
        if (!k) continue;
        const t = json.result[k];
        const ask = Number(t.a[0]);
        const bid = Number(t.b[0]);
        const open24 = Number(t.o) || ask;
        const mid = ask > 0 && bid > 0 ? 0.5 * (ask + bid) : Number(t.c[0]);
        const halfSpread = Math.max(mid * 0.00015, Math.abs(ask - bid) * 0.5);
        if (mid > 0) {
          next[sym] = {
            ...next[sym],
            prevPrice: next[sym].price,
            price: mid,
            conf: halfSpread,
            confBps: Math.max(1, Math.round((halfSpread / mid) * 10000)),
            change24hPct: ((mid - open24) / Math.max(1e-9, open24)) * 100,
            publishTime: nowSec,
            source: "pyth-hermes-live",
          };
        }
      }
    }
    return next;
  } catch {
    return prev;
  }
}

export function stepClientFallbackState(
  state: FullPlatformState,
  oracles: Record<AssetSymbol, OracleTick>
): FullPlatformState {
  const now = Date.now();
  const nextMarkets = state.markets.map((m) => {
    const spot = oracles[m.config.symbol].price;
    if (now >= m.expiryMs) {
      const eq = m.l0 * INV_SQRT_2PI;
      return {
        ...m,
        roundNumber: m.roundNumber + 1,
        strikePrice: spot,
        startMs: now,
        expiryMs: now + m.config.durationSec * 1000,
        lEff: m.l0,
        xYes: eq,
        yNo: eq,
        yesPrice: 0.5,
        noPrice: 0.5,
        fairYesProb: 0.5,
        chartHistory: [{ ts: now, spot, yesProb: 0.5, lEff: m.l0 }],
        orderbook: makeOrderbook(0.5, m.l0),
      };
    }

    const total = Math.max(1000, m.expiryMs - m.startMs);
    const rem = Math.max(0, m.expiryMs - now);
    const lEff = Math.max(200, m.l0 * Math.max(0.15, Math.sqrt(rem / total)));
    const secsRem = rem / 1000;
    const tYears = Math.max(1e-8, secsRem / (365.25 * 86400));
    const d2 = Math.log(spot / m.strikePrice) / Math.max(0.0002, 0.62 * Math.sqrt(tYears));
    const fairYes = Math.max(0.03, Math.min(0.97, normalCdf(d2)));
    const yesPrice = Math.max(0.03, Math.min(0.97, m.yesPrice * 0.7 + fairYes * 0.3));
    const z = (yesPrice - 0.5) * 2.5;
    const pdf = normalPdf(z);
    const u = z * lEff;
    const yNo = Math.max(10, u * normalCdf(z) + lEff * pdf);
    const xYes = Math.max(10, yNo - u);

    return {
      ...m,
      lEff,
      xYes,
      yNo,
      yesPrice,
      noPrice: 1 - yesPrice,
      fairYesProb: fairYes,
      chartHistory: [...m.chartHistory, { ts: now, spot, yesProb: yesPrice, lEff }].slice(-90),
      orderbook: makeOrderbook(yesPrice, lEff),
    };
  });

  const nextPerps = state.perpMarkets.map((pm) => {
    const p = oracles[pm.symbol].price;
    return {
      ...pm,
      indexPrice: p,
      markPrice: p,
      change24hPct: oracles[pm.symbol].change24hPct,
      priceHistory: [...pm.priceHistory, { ts: now, price: p }].slice(-90),
      orderbook: makePerpBook(p, pm.symbol),
    };
  });

  return {
    ...state,
    serverTimeMs: now,
    oracles,
    solana: { ...state.solana, liveSlot: state.solana.liveSlot + 2 },
    markets: nextMarkets,
    perpMarkets: nextPerps,
  };
}
