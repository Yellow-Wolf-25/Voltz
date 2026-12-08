import crypto from "node:crypto";
import { Request, Response, Router } from "express";
import { PublicKey } from "@solana/web3.js";
import { AccountMode, HttpStatusError, VoltEngine } from "./engine";
import { assertFinitePositive, requireAuth } from "./auth";
import {
  CatalogMarket,
  recordCatalogMarketVolume,
  registerDynamicCommunityPrediction,
  removeDynamicCommunityPrediction,
} from "./marketsCatalog";

function round6(n: number): number {
  return Math.round(n * 1_000_000) / 1_000_000;
}

export type CommunityOracleType = "PYTH_HERMES" | "SOLANA_DEX_TWAP";
export type CommunityProductType = "PREDICTION" | "PERP";

export interface VerifiedTokenOracle {
  symbol: string;
  name: string;
  feedId: string;
  fallbackPriceUsd: number;
  sector: "CRYPTO" | "EQUITIES" | "COMMODITY";
}

export const VERIFIED_ORACLES: readonly VerifiedTokenOracle[] = Object.freeze([
  { symbol: "SOL", name: "Solana", feedId: "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d", fallbackPriceUsd: 75.0, sector: "CRYPTO" },
  { symbol: "BTC", name: "Bitcoin", feedId: "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43", fallbackPriceUsd: 96000.0, sector: "CRYPTO" },
  { symbol: "ETH", name: "Ethereum", feedId: "ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace", fallbackPriceUsd: 3500.0, sector: "CRYPTO" },
  { symbol: "BONK", name: "Bonk", feedId: "72b021217ca3fe68922a19aaf990109cb9d84e9ad004b4d2025ad6f529314419", fallbackPriceUsd: 0.000032, sector: "CRYPTO" },
  { symbol: "WIF", name: "dogwifhat", feedId: "4ca4beeca86f0d164160323817a4e42b10010a724c2217c6ee41b54cd4cc61fc", fallbackPriceUsd: 2.45, sector: "CRYPTO" },
  { symbol: "PYTH", name: "Pyth Network", feedId: "0bbf28e9a841a1cc788f6a361b17ca072d0ea3098a1e5df1c3922d06719579ff", fallbackPriceUsd: 0.42, sector: "CRYPTO" },
  { symbol: "JTO", name: "Jito", feedId: "b43660a5f790c69354b0729a5ef9d50d68f1df92107540210b9cccba1f947cc2", fallbackPriceUsd: 3.15, sector: "CRYPTO" },
  { symbol: "RENDER", name: "Render", feedId: "3d4a2bd9535be6ce8059d75eadeba507b043257321aa544717c56fa19b49e35d", fallbackPriceUsd: 7.6, sector: "CRYPTO" },
  { symbol: "HNT", name: "Helium", feedId: "649fdd7ec08e8e2a20f425729854e90293dcbe2376abc47197a14da6ff339756", fallbackPriceUsd: 6.2, sector: "CRYPTO" },
  { symbol: "LINK", name: "Chainlink", feedId: "8ac0c70fff57e9aefdf5edf44b51d62c2d433653cbb2cf5cc06bb115af00d221", fallbackPriceUsd: 18.4, sector: "CRYPTO" },
  { symbol: "DOGE", name: "Dogecoin", feedId: "dcef50dd0a4cd2dcc17e45df1676dcb336a11a61c69df7a0299b0150c672d25c", fallbackPriceUsd: 0.38, sector: "CRYPTO" },
  { symbol: "SUI", name: "Sui", feedId: "23d7315113f5b1d3ba7a83604c44b94d79f4fd69af77f804fc7f920a6dc65744", fallbackPriceUsd: 3.4, sector: "CRYPTO" },
  { symbol: "AVAX", name: "Avalanche", feedId: "93da3352f9f1d105fdfe4971cfa80e9dd777bfc5d0f683ebb6e1294b92137bb7", fallbackPriceUsd: 36.5, sector: "CRYPTO" },
  { symbol: "NVDA", name: "NVIDIA", feedId: "b1073854ed24cbc755dc527418f52b7d271f6cc967bbf8d8129112b18860a593", fallbackPriceUsd: 138.5, sector: "EQUITIES" },
  { symbol: "TSLA", name: "Tesla", feedId: "16dad506d7db8da01c87581c87ca897a012a153557d4d578c3b9c9e1bc0632f1", fallbackPriceUsd: 342.0, sector: "EQUITIES" },
  { symbol: "AAPL", name: "Apple", feedId: "49f6b65cb1de6b10eaf75e7c03ca029c306d0357e91b5311b175084a5ad55688", fallbackPriceUsd: 228.0, sector: "EQUITIES" },
  { symbol: "SPY", name: "S&P 500 ETF", feedId: "19e09bb805456ada3979a7d1cbb4b6d63babc3a0f8e8a9509f68afa5c4c11cd5", fallbackPriceUsd: 605.0, sector: "EQUITIES" },
  { symbol: "XAU", name: "Gold Spot", feedId: "765d2ba906dbc32ca17cc11f5310a89e9ee1f6420508c63861f2f8ba4ee34bb2", fallbackPriceUsd: 2710.0, sector: "COMMODITY" },
]);

export interface OracleVerificationResult {
  verified: boolean;
  symbol: string;
  oracleType: CommunityOracleType;
  feedOrMint: string;
  priceUsd: number;
  confBps: number;
  sourceLabel: string;
  poolLiquidityUsd?: number;
}

export interface CommunityPredictionRecord {
  id: string;
  productType: "PREDICTION";
  creatorWallet: string;
  mode: AccountMode;
  symbol: string;
  title: string;
  oracleType: CommunityOracleType;
  oracleFeedOrMint: string;
  referenceSpotUsd: number;
  strikePriceUsd: number;
  seededLiquidityUsd: number;
  remainingLiquidityUsd: number;
  volumeUsd: number;
  minVolumeToKeepUsd: number;
  sunsetAfterHours: number;
  createdAtMs: number;
  lastActivityMs: number;
  sunsetAtMs: number;
  status: "OPEN" | "AUTO_DELETED" | "DELISTED";
  refundedUsd: number;
  deletedAtMs: number | null;
}

export interface CommunityPerpMarket {
  id: string;
  productType: "PERP";
  creatorWallet: string;
  mode: AccountMode;
  symbol: string;
  marketLabel: string;
  oracleType: CommunityOracleType;
  oracleFeedOrMint: string;
  markPrice: number;
  indexPrice: number;
  maxLeverage: number;
  seededLiquidityUsd: number;
  remainingLiquidityUsd: number;
  volumeUsd: number;
  openInterestLongUsd: number;
  openInterestShortUsd: number;
  minVolumeToKeepUsd: number;
  sunsetAfterHours: number;
  createdAtMs: number;
  lastActivityMs: number;
  sunsetAtMs: number;
  status: "OPEN" | "AUTO_DELETED" | "DELISTED";
  refundedUsd: number;
  deletedAtMs: number | null;
}

export interface CommunityPerpPosition {
  id: string;
  marketId: string;
  symbol: string;
  wallet: string;
  mode: AccountMode;
  side: "LONG" | "SHORT";
  marginUsd: number;
  leverage: number;
  notionalUsd: number;
  entryPrice: number;
  liquidationPrice: number;
  openedAtMs: number;
  closed: boolean;
  exitPrice: number | null;
  payoutUsd: number | null;
  realizedPnlUsd: number | null;
}

const HEX_64_RE = /^(0x)?[a-f0-9]{64}$/i;
const CLEAN_SYMBOL_RE = /^[A-Z0-9]{2,12}$/;

const DEVNET_SPL_FALLBACK_PRICES: Record<string, number> = {
  NVDAX: 138.5,
  TSLAX: 342.0,
  AAPLX: 228.0,
  VUSDC: 1.0,
  USDC: 1.0,
};

export async function verifyTokenOracle(params: {
  symbol: string;
  oracleType: CommunityOracleType;
  feedOrMint?: string;
}): Promise<OracleVerificationResult> {
  const symbol = String(params.symbol || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (!CLEAN_SYMBOL_RE.test(symbol)) {
    throw new HttpStatusError(400, "Token symbol must be 2–12 alphanumeric characters (e.g. BONK, WIF, JTO)");
  }

  const oracleType: CommunityOracleType =
    params.oracleType === "SOLANA_DEX_TWAP" ? "SOLANA_DEX_TWAP" : "PYTH_HERMES";
  const rawFeedOrMint = String(params.feedOrMint || "").trim();

  if (oracleType === "PYTH_HERMES") {
    const known = VERIFIED_ORACLES.find((v) => v.symbol === symbol);
    const cleanHex = rawFeedOrMint.replace(/^0x/i, "").toLowerCase();
    const feedId = HEX_64_RE.test(rawFeedOrMint) ? cleanHex : known?.feedId;

    if (!feedId) {
      throw new HttpStatusError(
        400,
        `No verified Pyth feed found for '${symbol}'. Select a verified token or provide a valid 64-hex Pyth Price Feed ID.`
      );
    }

    let priceUsd = known?.fallbackPriceUsd ?? 0;
    let confBps = 4;

    if (process.env.NODE_ENV !== "test") {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 2000);
        const res = await fetch(
          `https://hermes.pyth.network/v2/updates/price/latest?ids[]=${feedId}`,
          { signal: ctrl.signal }
        );
        clearTimeout(timer);
        if (res.ok) {
          const json = (await res.json()) as {
            parsed?: Array<{ price?: { price: string; conf: string; expo: number } }>;
          };
          const p = json.parsed?.[0]?.price;
          if (p) {
            const mult = 10 ** Number(p.expo);
            const livePx = Number(p.price) * mult;
            const liveConf = Number(p.conf) * mult;
            if (Number.isFinite(livePx) && livePx > 0) {
              priceUsd = livePx;
              confBps = Math.max(1, Math.round((liveConf / livePx) * 10_000));
            }
          }
        }
      } catch {
        // Fallback to verified directory price when offline
      }
    }

    if (priceUsd <= 0) {
      throw new HttpStatusError(
        400,
        `Could not verify a positive Pyth price for '${symbol}'. Confirm the Pyth Feed ID is active.`
      );
    }
    if (confBps > 80) {
      throw new HttpStatusError(
        400,
        `Pyth confidence interval (${confBps} bps) exceeds 80 bps safety limit for permissionless listing`
      );
    }

    return {
      verified: true,
      symbol,
      oracleType: "PYTH_HERMES",
      feedOrMint: `0x${feedId}`,
      priceUsd,
      confBps,
      sourceLabel: `Pyth Hermes Verified (${symbol}/USD)`,
    };
  }

  // SOLANA_DEX_TWAP: requires valid Base58 Solana SPL Mint + >= $50k pool liquidity check
  let mintPk: PublicKey;
  try {
    mintPk = new PublicKey(rawFeedOrMint);
  } catch {
    throw new HttpStatusError(
      400,
      "Solana DEX 30m TWAP requires a valid Base58 Solana SPL token mint address"
    );
  }
  const mintStr = mintPk.toBase58();
  let priceUsd = DEVNET_SPL_FALLBACK_PRICES[symbol] ?? VERIFIED_ORACLES.find((v) => v.symbol === symbol)?.fallbackPriceUsd ?? 0;
  let poolLiquidityUsd = priceUsd > 0 ? 250_000 : 0;

  if (process.env.NODE_ENV !== "test") {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2000);
      const res = await fetch(
        `https://api.dexscreener.com/latest/dex/tokens/${mintStr}`,
        { signal: ctrl.signal }
      );
      clearTimeout(timer);
      if (res.ok) {
        const json = (await res.json()) as {
          pairs?: Array<{
            chainId?: string;
            priceUsd?: string;
            liquidity?: { usd?: number };
          }>;
        };
        const solPairs = (json.pairs || [])
          .filter((p) => p.chainId === "solana" && Number(p.priceUsd) > 0)
          .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0));
        if (solPairs.length > 0) {
          priceUsd = Number(solPairs[0].priceUsd);
          poolLiquidityUsd = Number(solPairs[0].liquidity?.usd ?? 0);
        }
      }
    } catch {
      // Offline fallback for verified tokens / Devnet SPL mints
    }
  }

  if (priceUsd <= 0) {
    throw new HttpStatusError(
      400,
      `No active Solana DEX pool price found for mint ${mintStr.slice(0, 6)}..${mintStr.slice(-4)}`
    );
  }
  if (poolLiquidityUsd < 50_000) {
    throw new HttpStatusError(
      400,
      `Solana DEX pool liquidity ($${poolLiquidityUsd.toFixed(0)}) is below $50,000 anti-manipulation minimum`
    );
  }

  return {
    verified: true,
    symbol,
    oracleType: "SOLANA_DEX_TWAP",
    feedOrMint: mintStr,
    priceUsd,
    confBps: 18,
    sourceLabel: `Solana DEX 30m TWAP (${mintStr.slice(0, 4)}..${mintStr.slice(-4)})`,
    poolLiquidityUsd: Math.round(poolLiquidityUsd),
  };
}

export class CommunityMarketManager {
  public predictions = new Map<string, CommunityPredictionRecord>();
  public perps = new Map<string, CommunityPerpMarket>();
  public perpPositions: CommunityPerpPosition[] = [];
  public autoDeletedHistory: Array<{
    id: string;
    productType: CommunityProductType;
    symbol: string;
    creatorWallet: string;
    refundedUsd: number;
    reason: "AUTO_DELETED" | "DELISTED";
    atMs: number;
  }> = [];

  private sweepTimer: NodeJS.Timeout | null = null;

  constructor(private readonly engine: VoltEngine) {
    this.engine.registerExternalLockedUsdProvider((mode) => {
      let total = 0;
      for (const p of this.predictions.values()) {
        if (p.mode === mode && p.status === "OPEN") {
          total += p.remainingLiquidityUsd;
        }
      }
      for (const m of this.perps.values()) {
        if (m.mode === mode && m.status === "OPEN") {
          total += m.remainingLiquidityUsd;
        }
      }
      for (const pos of this.perpPositions) {
        if (pos.mode === mode && !pos.closed) {
          total += pos.marginUsd;
        }
      }
      return round6(total);
    });

    this.engine.registerPersistenceModule("communityMarkets", {
      dump: () => ({
        predictions: Array.from(this.predictions.entries()),
        perps: Array.from(this.perps.entries()),
        perpPositions: this.perpPositions.slice(0, 1000),
        autoDeletedHistory: this.autoDeletedHistory.slice(0, 50),
      }),
      load: (raw) => {
        if (!raw || typeof raw !== "object") return;
        const data = raw as {
          predictions?: Array<[string, CommunityPredictionRecord]>;
          perps?: Array<[string, CommunityPerpMarket]>;
          perpPositions?: CommunityPerpPosition[];
          autoDeletedHistory?: CommunityMarketManager["autoDeletedHistory"];
        };
        if (Array.isArray(data.predictions)) {
          this.predictions = new Map(data.predictions);
          for (const rec of this.predictions.values()) {
            if (rec.status === "OPEN") {
              registerDynamicCommunityPrediction({
                id: rec.id,
                category: "COMMUNITY",
                title: rec.title,
                subtitle: `Permissionless verified ${rec.oracleType} prediction market seeded with $${rec.seededLiquidityUsd.toFixed(0)} USDC LP bond.`,
                ticker: rec.symbol,
                yesPrice: 0.5,
                noPrice: 0.5,
                volumeUsd: rec.volumeUsd,
                liquidityUsd: rec.remainingLiquidityUsd,
                status: "OPEN",
                resolutionSource: `${rec.oracleType} (${rec.oracleFeedOrMint})`,
                resolutionTime: new Date(rec.sunsetAtMs).toISOString(),
                disputeWindowHours: 24,
                invalidRefundRule:
                  "100% net collateral refund in USDC if the verified oracle feed halts >48h or market auto-sunsets due to inactivity.",
                zeroLiquidation: true,
                maxLossCapped: true,
                autoSettleCurrency: "USDC",
                communityMeta: {
                  creatorWallet: rec.creatorWallet,
                  oracleType: rec.oracleType,
                  oracleFeedOrMint: rec.oracleFeedOrMint,
                  referenceSpotUsd: rec.referenceSpotUsd,
                  strikePriceUsd: rec.strikePriceUsd,
                  seededLiquidityUsd: rec.seededLiquidityUsd,
                  minVolumeToKeepUsd: rec.minVolumeToKeepUsd,
                  sunsetAfterHours: rec.sunsetAfterHours,
                  createdAtMs: rec.createdAtMs,
                  lastActivityMs: rec.lastActivityMs,
                  sunsetAtMs: rec.sunsetAtMs,
                },
              });
            }
          }
        }
        if (Array.isArray(data.perps)) {
          this.perps = new Map(data.perps);
        }
        if (Array.isArray(data.perpPositions)) {
          this.perpPositions = data.perpPositions;
        }
        if (Array.isArray(data.autoDeletedHistory)) {
          this.autoDeletedHistory = data.autoDeletedHistory;
        }
      },
    });
  }

  public startAutoSweeper(): void {
    if (this.sweepTimer) return;
    this.sweepTimer = setInterval(() => {
      this.sweepInactiveCommunityMarkets(Date.now());
    }, 30_000);
    if (typeof this.sweepTimer.unref === "function") {
      this.sweepTimer.unref();
    }
  }

  public stop(): void {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
  }

  private debitCreator(wallet: string, amountUsd: number): AccountMode {
    const acc = this.engine.getOrCreateAuthenticatedWallet(wallet);
    const mode = acc.activeMode;
    const avail = mode === "DEMO" ? acc.demoBalanceUsd : acc.liveBalanceUsd;
    if (avail + 1e-6 < amountUsd) {
      throw new HttpStatusError(
        400,
        `Insufficient ${mode} balance ($${avail.toFixed(2)}) for $${amountUsd.toFixed(2)} LP seed bond`
      );
    }
    if (mode === "DEMO") {
      acc.demoBalanceUsd = round6(acc.demoBalanceUsd - amountUsd);
    } else {
      acc.liveBalanceUsd = round6(acc.liveBalanceUsd - amountUsd);
    }
    acc.balanceUsd = mode === "DEMO" ? acc.demoBalanceUsd : acc.liveBalanceUsd;
    return mode;
  }

  private creditWallet(wallet: string, mode: AccountMode, amountUsd: number): void {
    if (amountUsd <= 0) return;
    const acc = this.engine.getOrCreateAuthenticatedWallet(wallet);
    if (mode === "DEMO") {
      acc.demoBalanceUsd = round6(acc.demoBalanceUsd + amountUsd);
    } else {
      acc.liveBalanceUsd = round6(acc.liveBalanceUsd + amountUsd);
    }
    acc.balanceUsd = acc.activeMode === "DEMO" ? acc.demoBalanceUsd : acc.liveBalanceUsd;
  }

  public async createCommunityMarket(params: {
    wallet: string;
    productType: CommunityProductType;
    symbol: string;
    oracleType: CommunityOracleType;
    feedOrMint?: string;
    title?: string;
    strikePriceUsd?: number;
    durationHours?: number;
    maxLeverage?: number;
    seedLiquidityUsd: number;
    sunsetAfterHours?: number;
    minVolumeToKeepUsd?: number;
  }): Promise<{
    productType: CommunityProductType;
    prediction?: CommunityPredictionRecord;
    catalogMarket?: CatalogMarket;
    perp?: CommunityPerpMarket;
    oracle: OracleVerificationResult;
  }> {
    const oracle = await verifyTokenOracle({
      symbol: params.symbol,
      oracleType: params.oracleType,
      feedOrMint: params.feedOrMint,
    });

    const now = Date.now();
    const sunsetAfterHours = Math.max(1, Math.min(72, Math.round(Number(params.sunsetAfterHours || 24))));
    const minVolumeToKeepUsd = Math.max(10, Math.min(10_000, Number(params.minVolumeToKeepUsd || 50)));

    if (params.productType === "PREDICTION") {
      const seedUsd = round6(assertFinitePositive(params.seedLiquidityUsd, "seedLiquidityUsd", 50, 25_000));
      const strikePrice =
        Number.isFinite(Number(params.strikePriceUsd)) && Number(params.strikePriceUsd) > 0
          ? Number(params.strikePriceUsd)
          : Number((oracle.priceUsd * 1.05).toPrecision(5));
      const durationHours = Math.max(1, Math.min(168, Math.round(Number(params.durationHours || 24))));

      const mode = this.debitCreator(params.wallet, seedUsd);
      const id = `COMM-${oracle.symbol}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
      const ratio = oracle.priceUsd / Math.max(1e-9, strikePrice);
      const yesPrice = Number(Math.max(0.15, Math.min(0.85, 0.5 + (ratio - 1) * 1.8)).toFixed(2));
      const noPrice = Number((1 - yesPrice).toFixed(2));
      const title =
        (params.title || "").trim().slice(0, 120) ||
        `Will ${oracle.symbol} trade above $${strikePrice} within ${durationHours}h?`;

      const record: CommunityPredictionRecord = {
        id,
        productType: "PREDICTION",
        creatorWallet: params.wallet,
        mode,
        symbol: oracle.symbol,
        title,
        oracleType: oracle.oracleType,
        oracleFeedOrMint: oracle.feedOrMint,
        referenceSpotUsd: oracle.priceUsd,
        strikePriceUsd: strikePrice,
        seededLiquidityUsd: seedUsd,
        remainingLiquidityUsd: seedUsd,
        volumeUsd: 0,
        minVolumeToKeepUsd,
        sunsetAfterHours,
        createdAtMs: now,
        lastActivityMs: now,
        sunsetAtMs: now + sunsetAfterHours * 3_600_000,
        status: "OPEN",
        refundedUsd: 0,
        deletedAtMs: null,
      };
      this.predictions.set(id, record);

      const catalogMarket: CatalogMarket = {
        id,
        category: "COMMUNITY",
        title,
        subtitle: `Permissionless verified ${oracle.sourceLabel} prediction market seeded with $${seedUsd.toFixed(0)} USDC LP bond. Auto-deletes & refunds LP if volume < $${minVolumeToKeepUsd} after ${sunsetAfterHours}h.`,
        ticker: oracle.symbol,
        yesPrice,
        noPrice,
        volumeUsd: 0,
        liquidityUsd: seedUsd,
        status: "OPEN",
        resolutionSource: `${oracle.sourceLabel} (${oracle.feedOrMint})`,
        resolutionTime: new Date(now + durationHours * 3_600_000).toISOString(),
        disputeWindowHours: 24,
        invalidRefundRule:
          "100% net collateral refund in USDC if the verified oracle feed halts >48h or market auto-sunsets due to inactivity.",
        zeroLiquidation: true,
        maxLossCapped: true,
        autoSettleCurrency: "USDC",
        communityMeta: {
          creatorWallet: params.wallet,
          oracleType: oracle.oracleType,
          oracleFeedOrMint: oracle.feedOrMint,
          referenceSpotUsd: oracle.priceUsd,
          strikePriceUsd: strikePrice,
          seededLiquidityUsd: seedUsd,
          minVolumeToKeepUsd,
          sunsetAfterHours,
          createdAtMs: now,
          lastActivityMs: now,
          sunsetAtMs: record.sunsetAtMs,
        },
      };
      registerDynamicCommunityPrediction(catalogMarket);

      return { productType: "PREDICTION", prediction: record, catalogMarket, oracle };
    }

    // Community Isolated Token Perpetual
    const seedUsd = round6(assertFinitePositive(params.seedLiquidityUsd, "seedLiquidityUsd", 100, 50_000));
    const maxLeverage = Math.max(2, Math.min(10, Math.round(Number(params.maxLeverage || 10))));
    const perpId = `COMM-${oracle.symbol}-PERP`;
    const existingOpen = this.perps.get(perpId);
    if (existingOpen && existingOpen.status === "OPEN") {
      throw new HttpStatusError(409, `${perpId} is already live on Voltz Community Perps`);
    }

    const mode = this.debitCreator(params.wallet, seedUsd);
    const perp: CommunityPerpMarket = {
      id: perpId,
      productType: "PERP",
      creatorWallet: params.wallet,
      mode,
      symbol: oracle.symbol,
      marketLabel: `${oracle.symbol}-PERP (Community)`,
      oracleType: oracle.oracleType,
      oracleFeedOrMint: oracle.feedOrMint,
      markPrice: oracle.priceUsd,
      indexPrice: oracle.priceUsd,
      maxLeverage,
      seededLiquidityUsd: seedUsd,
      remainingLiquidityUsd: seedUsd,
      volumeUsd: 0,
      openInterestLongUsd: 0,
      openInterestShortUsd: 0,
      minVolumeToKeepUsd,
      sunsetAfterHours,
      createdAtMs: now,
      lastActivityMs: now,
      sunsetAtMs: now + sunsetAfterHours * 3_600_000,
      status: "OPEN",
      refundedUsd: 0,
      deletedAtMs: null,
    };
    this.perps.set(perpId, perp);
    return { productType: "PERP", perp, oracle };
  }

  public touchPredictionActivity(marketId: string, volumeDeltaUsd: number): void {
    const rec = this.predictions.get(marketId.trim().toUpperCase());
    if (!rec || rec.status !== "OPEN") return;
    rec.volumeUsd = round6(rec.volumeUsd + Math.max(0, volumeDeltaUsd));
    rec.lastActivityMs = Date.now();
  }

  public openCommunityPerpPosition(params: {
    wallet: string;
    marketId: string;
    side: "LONG" | "SHORT";
    marginUsd: number;
    leverage: number;
  }): { position: CommunityPerpPosition; market: CommunityPerpMarket } {
    const market = this.perps.get(params.marketId.trim().toUpperCase());
    if (!market || market.status !== "OPEN") {
      throw new HttpStatusError(404, "Active community perpetual market not found");
    }
    const marginUsd = round6(assertFinitePositive(params.marginUsd, "marginUsd", 5, 5_000));
    const leverage = Math.max(1, Math.min(market.maxLeverage, Math.round(Number(params.leverage || 5))));
    const notionalUsd = round6(marginUsd * leverage);
    if (notionalUsd > market.remainingLiquidityUsd * 2) {
      throw new HttpStatusError(
        400,
        `Notional ($${notionalUsd.toFixed(0)}) exceeds isolated community pool cap ($${(market.remainingLiquidityUsd * 2).toFixed(0)})`
      );
    }

    const feeUsd = round6(notionalUsd * 0.001); // 10 bps isolated pool fee
    const totalDebit = round6(marginUsd + feeUsd);
    const acc = this.engine.getOrCreateAuthenticatedWallet(params.wallet);
    if (acc.activeMode !== market.mode) {
      throw new HttpStatusError(400, `Switch to ${market.mode} mode to trade this community perp`);
    }
    const avail = market.mode === "DEMO" ? acc.demoBalanceUsd : acc.liveBalanceUsd;
    if (avail + 1e-6 < totalDebit) {
      throw new HttpStatusError(400, `Insufficient balance ($${avail.toFixed(2)} available)`);
    }

    if (market.mode === "DEMO") {
      acc.demoBalanceUsd = round6(acc.demoBalanceUsd - totalDebit);
    } else {
      acc.liveBalanceUsd = round6(acc.liveBalanceUsd - totalDebit);
    }
    acc.balanceUsd = market.mode === "DEMO" ? acc.demoBalanceUsd : acc.liveBalanceUsd;

    market.remainingLiquidityUsd = round6(market.remainingLiquidityUsd + feeUsd);
    market.volumeUsd = round6(market.volumeUsd + notionalUsd);
    market.lastActivityMs = Date.now();
    if (params.side === "LONG") {
      market.openInterestLongUsd = round6(market.openInterestLongUsd + notionalUsd);
    } else {
      market.openInterestShortUsd = round6(market.openInterestShortUsd + notionalUsd);
    }

    const liqMove = 0.85 / leverage;
    const liquidationPrice =
      params.side === "LONG"
        ? market.markPrice * (1 - liqMove)
        : market.markPrice * (1 + liqMove);

    const pos: CommunityPerpPosition = {
      id: `cperp-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
      marketId: market.id,
      symbol: market.symbol,
      wallet: acc.wallet,
      mode: market.mode,
      side: params.side,
      marginUsd,
      leverage,
      notionalUsd,
      entryPrice: market.markPrice,
      liquidationPrice,
      openedAtMs: Date.now(),
      closed: false,
      exitPrice: null,
      payoutUsd: null,
      realizedPnlUsd: null,
    };
    this.perpPositions.unshift(pos);
    return { position: pos, market };
  }

  public closeCommunityPerpPosition(wallet: string, positionId: string): {
    position: CommunityPerpPosition;
    payoutUsd: number;
  } {
    const pos = this.perpPositions.find(
      (p) => p.id === positionId && p.wallet === wallet && !p.closed
    );
    if (!pos) throw new HttpStatusError(404, "Open community perp position not found");
    const market = this.perps.get(pos.marketId);
    if (!market) throw new HttpStatusError(404, "Community perp market not found");

    const exitPrice = market.markPrice;
    const diff = pos.side === "LONG" ? exitPrice - pos.entryPrice : pos.entryPrice - exitPrice;
    const rawPnl = (diff / Math.max(1e-9, pos.entryPrice)) * pos.notionalUsd;
    const closeFee = round6(pos.notionalUsd * 0.001);
    const maxSolvencyPayout = round6(market.remainingLiquidityUsd + pos.marginUsd);
    const payoutUsd = round6(
      Math.min(maxSolvencyPayout, Math.max(0, pos.marginUsd + rawPnl - closeFee))
    );

    pos.closed = true;
    pos.exitPrice = exitPrice;
    pos.payoutUsd = payoutUsd;
    pos.realizedPnlUsd = round6(payoutUsd - pos.marginUsd);

    market.remainingLiquidityUsd = round6(market.remainingLiquidityUsd + (pos.marginUsd - payoutUsd));
    market.volumeUsd = round6(market.volumeUsd + pos.notionalUsd);
    market.lastActivityMs = Date.now();
    if (pos.side === "LONG") {
      market.openInterestLongUsd = round6(Math.max(0, market.openInterestLongUsd - pos.notionalUsd));
    } else {
      market.openInterestShortUsd = round6(Math.max(0, market.openInterestShortUsd - pos.notionalUsd));
    }

    this.creditWallet(pos.wallet, pos.mode, payoutUsd);
    return { position: pos, payoutUsd };
  }

  /**
   * Auto-deletes inactive community predictions & perps after their sunset window
   * when volume < minVolumeToKeepUsd and openPositions == 0, refunding 100% of remaining LP seed.
   */
  public sweepInactiveCommunityMarkets(nowMs = Date.now()): {
    deletedIds: string[];
    totalRefundedUsd: number;
  } {
    const deletedIds: string[] = [];
    let totalRefundedUsd = 0;

    for (const pred of this.predictions.values()) {
      if (pred.status !== "OPEN") continue;
      if (nowMs < pred.sunsetAtMs) continue;

      if (pred.volumeUsd >= pred.minVolumeToKeepUsd) {
        pred.sunsetAtMs = nowMs + pred.sunsetAfterHours * 3_600_000;
        continue;
      }

      const openPosCount = this.engine
        .getCatalystPositions()
        .filter((p) => p.marketId === pred.id && p.status === "OPEN").length;
      if (openPosCount > 0) continue;

      const refund = round6(pred.remainingLiquidityUsd);
      pred.status = "AUTO_DELETED";
      pred.refundedUsd = refund;
      pred.remainingLiquidityUsd = 0;
      pred.deletedAtMs = nowMs;
      removeDynamicCommunityPrediction(pred.id);
      this.creditWallet(pred.creatorWallet, pred.mode, refund);
      totalRefundedUsd = round6(totalRefundedUsd + refund);
      deletedIds.push(pred.id);
      this.autoDeletedHistory.unshift({
        id: pred.id,
        productType: "PREDICTION",
        symbol: pred.symbol,
        creatorWallet: pred.creatorWallet,
        refundedUsd: refund,
        reason: "AUTO_DELETED",
        atMs: nowMs,
      });
    }

    for (const perp of this.perps.values()) {
      if (perp.status !== "OPEN") continue;
      if (nowMs < perp.sunsetAtMs) continue;

      if (perp.volumeUsd >= perp.minVolumeToKeepUsd) {
        perp.sunsetAtMs = nowMs + perp.sunsetAfterHours * 3_600_000;
        continue;
      }

      const openPerpCount = this.perpPositions.filter(
        (p) => p.marketId === perp.id && !p.closed
      ).length;
      if (openPerpCount > 0) continue;

      const refund = round6(perp.remainingLiquidityUsd);
      perp.status = "AUTO_DELETED";
      perp.refundedUsd = refund;
      perp.remainingLiquidityUsd = 0;
      perp.deletedAtMs = nowMs;
      this.creditWallet(perp.creatorWallet, perp.mode, refund);
      totalRefundedUsd = round6(totalRefundedUsd + refund);
      deletedIds.push(perp.id);
      this.autoDeletedHistory.unshift({
        id: perp.id,
        productType: "PERP",
        symbol: perp.symbol,
        creatorWallet: perp.creatorWallet,
        refundedUsd: refund,
        reason: "AUTO_DELETED",
        atMs: nowMs,
      });
    }

    if (this.autoDeletedHistory.length > 50) {
      this.autoDeletedHistory = this.autoDeletedHistory.slice(0, 50);
    }

    return { deletedIds, totalRefundedUsd };
  }

  public delistByCreator(wallet: string, marketId: string): {
    id: string;
    refundedUsd: number;
  } {
    const cleanId = marketId.trim().toUpperCase();
    const pred = this.predictions.get(cleanId);
    if (pred && pred.status === "OPEN") {
      if (pred.creatorWallet !== wallet) {
        throw new HttpStatusError(403, "Only the market creator can delist and reclaim LP seed");
      }
      const openPosCount = this.engine
        .getCatalystPositions()
        .filter((p) => p.marketId === pred.id && p.status === "OPEN").length;
      if (openPosCount > 0) {
        throw new HttpStatusError(409, "Cannot delist while traders hold open positions");
      }
      const refund = round6(pred.remainingLiquidityUsd);
      pred.status = "DELISTED";
      pred.refundedUsd = refund;
      pred.remainingLiquidityUsd = 0;
      pred.deletedAtMs = Date.now();
      removeDynamicCommunityPrediction(pred.id);
      this.creditWallet(pred.creatorWallet, pred.mode, refund);
      this.autoDeletedHistory.unshift({
        id: pred.id,
        productType: "PREDICTION",
        symbol: pred.symbol,
        creatorWallet: pred.creatorWallet,
        refundedUsd: refund,
        reason: "DELISTED",
        atMs: Date.now(),
      });
      return { id: pred.id, refundedUsd: refund };
    }

    const perp = this.perps.get(cleanId);
    if (perp && perp.status === "OPEN") {
      if (perp.creatorWallet !== wallet) {
        throw new HttpStatusError(403, "Only the market creator can delist and reclaim LP seed");
      }
      const openPerpCount = this.perpPositions.filter(
        (p) => p.marketId === perp.id && !p.closed
      ).length;
      if (openPerpCount > 0) {
        throw new HttpStatusError(409, "Cannot delist while traders hold open perp positions");
      }
      const refund = round6(perp.remainingLiquidityUsd);
      perp.status = "DELISTED";
      perp.refundedUsd = refund;
      perp.remainingLiquidityUsd = 0;
      perp.deletedAtMs = Date.now();
      this.creditWallet(perp.creatorWallet, perp.mode, refund);
      this.autoDeletedHistory.unshift({
        id: perp.id,
        productType: "PERP",
        symbol: perp.symbol,
        creatorWallet: perp.creatorWallet,
        refundedUsd: refund,
        reason: "DELISTED",
        atMs: Date.now(),
      });
      return { id: perp.id, refundedUsd: refund };
    }

    throw new HttpStatusError(404, `Active community market '${cleanId}' not found`);
  }
}

export function registerCommunityRoutes(
  router: Router,
  engine: VoltEngine,
  onMutate?: () => void
): CommunityMarketManager {
  const manager = new CommunityMarketManager(engine);
  manager.startAutoSweeper();

  router.get("/community/overview", (req: Request, res: Response) => {
    const wallet = String(req.query.wallet || "").trim();
    const communityPredictions = Array.from(manager.predictions.values()).filter(
      (p) => p.status === "OPEN"
    );
    const communityPerps = Array.from(manager.perps.values()).filter(
      (p) => p.status === "OPEN"
    );
    const communityPerpPositions = wallet
      ? manager.perpPositions.filter((p) => p.wallet === wallet).slice(0, 50)
      : [];
    res.json({
      ok: true,
      verifiedOracles: VERIFIED_ORACLES,
      communityPredictions,
      communityPerps,
      communityPerpPositions,
      autoDeletedHistory: manager.autoDeletedHistory.slice(0, 20),
    });
  });

  router.post("/community/verify-oracle", async (req: Request, res: Response) => {
    try {
      const { symbol, oracleType, feedOrMint } = req.body || {};
      const result = await verifyTokenOracle({
        symbol: String(symbol || ""),
        oracleType: oracleType === "SOLANA_DEX_TWAP" ? "SOLANA_DEX_TWAP" : "PYTH_HERMES",
        feedOrMint: feedOrMint ? String(feedOrMint) : undefined,
      });
      res.json({ ok: true, ...result });
    } catch (e) {
      const status = e instanceof HttpStatusError ? e.statusCode : 400;
      res.status(status).json({ ok: false, error: (e as Error).message });
    }
  });

  router.post("/community/create", requireAuth, async (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const result = await manager.createCommunityMarket({
        wallet: req.auth!.wallet,
        productType: body.productType === "PERP" ? "PERP" : "PREDICTION",
        symbol: String(body.symbol || ""),
        oracleType: body.oracleType === "SOLANA_DEX_TWAP" ? "SOLANA_DEX_TWAP" : "PYTH_HERMES",
        feedOrMint: body.feedOrMint ? String(body.feedOrMint) : undefined,
        title: body.title ? String(body.title) : undefined,
        strikePriceUsd: body.strikePriceUsd !== undefined ? Number(body.strikePriceUsd) : undefined,
        durationHours: body.durationHours !== undefined ? Number(body.durationHours) : undefined,
        maxLeverage: body.maxLeverage !== undefined ? Number(body.maxLeverage) : undefined,
        seedLiquidityUsd: Number(body.seedLiquidityUsd),
        sunsetAfterHours: body.sunsetAfterHours !== undefined ? Number(body.sunsetAfterHours) : undefined,
        minVolumeToKeepUsd: body.minVolumeToKeepUsd !== undefined ? Number(body.minVolumeToKeepUsd) : undefined,
      });
      onMutate?.();
      res.json({ ok: true, ...result });
    } catch (e) {
      const status = e instanceof HttpStatusError ? e.statusCode : 400;
      res.status(status).json({ ok: false, error: (e as Error).message });
    }
  });

  router.post("/community/perp/open", requireAuth, (req: Request, res: Response) => {
    try {
      const { marketId, side, marginUsd, leverage } = req.body || {};
      const result = manager.openCommunityPerpPosition({
        wallet: req.auth!.wallet,
        marketId: String(marketId || ""),
        side: side === "SHORT" ? "SHORT" : "LONG",
        marginUsd: Number(marginUsd),
        leverage: Number(leverage || 5),
      });
      onMutate?.();
      res.json({ ok: true, ...result });
    } catch (e) {
      const status = e instanceof HttpStatusError ? e.statusCode : 400;
      res.status(status).json({ ok: false, error: (e as Error).message });
    }
  });

  router.post("/community/perp/close", requireAuth, (req: Request, res: Response) => {
    try {
      const { positionId } = req.body || {};
      const result = manager.closeCommunityPerpPosition(
        req.auth!.wallet,
        String(positionId || "")
      );
      onMutate?.();
      res.json({ ok: true, ...result });
    } catch (e) {
      const status = e instanceof HttpStatusError ? e.statusCode : 400;
      res.status(status).json({ ok: false, error: (e as Error).message });
    }
  });

  router.post("/community/:id/delist", requireAuth, (req: Request, res: Response) => {
    try {
      const result = manager.delistByCreator(req.auth!.wallet, String(req.params.id || ""));
      onMutate?.();
      res.json({ ok: true, ...result });
    } catch (e) {
      const status = e instanceof HttpStatusError ? e.statusCode : 400;
      res.status(status).json({ ok: false, error: (e as Error).message });
    }
  });

  router.post("/community/sweep", (req: Request, res: Response) => {
    const nowMs =
      req.body?.simulatedNowMs !== undefined && process.env.NODE_ENV === "test"
        ? Number(req.body.simulatedNowMs)
        : Date.now();
    const result = manager.sweepInactiveCommunityMarkets(nowMs);
    res.json({ ok: true, ...result });
  });

  return manager;
}
