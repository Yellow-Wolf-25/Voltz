export type CatalogMarketCategory =
  | "IPO"
  | "HACKATHON"
  | "CATALYST"
  | "MACRO"
  | "EQUITIES"
  | "COMMUNITY";

export type CatalogMarketStatus =
  | "OPEN"
  | "DISPUTE_WINDOW"
  | "RESOLVED"
  | "INVALID_REFUND";

export interface CatalogMarket {
  id: string;
  category: CatalogMarketCategory;
  title: string;
  subtitle: string;
  ticker: string;
  yesPrice: number;
  noPrice: number;
  volumeUsd: number;
  liquidityUsd: number;
  status: CatalogMarketStatus;
  /** Authoritative primary oracle / verification source */
  resolutionSource: string;
  /** Scheduled resolution timestamp in ISO 8601 UTC */
  resolutionTime: string;
  /** Explicit challenge / dispute period in hours before final settlement */
  disputeWindowHours: number;
  /** Deterministic invalidation & 100% net collateral refund policy */
  invalidRefundRule: string;
  /** True when collateral cannot be forcibly liquidated mid-event */
  zeroLiquidation: boolean;
  /** True when max loss is strictly capped at posted collateral */
  maxLossCapped: boolean;
  /** Auto-settlement quote asset */
  autoSettleCurrency: "USDC";
  ipoMeta?: {
    company: string;
    metricType: "VALUATION_BRACKET" | "LISTING_DATE" | "DAY1_CLOSE";
    targetThreshold: string;
  };
  hackathonMeta?: {
    eventName: string;
    metricType: "SUBMISSIONS" | "TRACK_WINNER" | "PRIZE_POOL" | "MECHANISM";
  };
  catalystMeta?: {
    underlyingTicker: string;
    eventType: "EARNINGS" | "PROTOCOL_CATALYST";
    thresholdLabel: string;
    settlementWindowLabel: string;
    impliedMovePct: number;
    historicalReactions?: {
      avgAbsMovePct: number;
      movedUpCount: number;
      sampleSize: number;
      recentMovesPct: number[];
    };
  };
  communityMeta?: {
    creatorWallet: string;
    oracleType: "PYTH_HERMES" | "SOLANA_DEX_TWAP";
    oracleFeedOrMint: string;
    referenceSpotUsd: number;
    strikePriceUsd: number;
    seededLiquidityUsd: number;
    minVolumeToKeepUsd: number;
    sunsetAfterHours: number;
    createdAtMs: number;
    lastActivityMs: number;
    sunsetAtMs: number;
  };
}

export interface MarketDisputeInfo {
  marketId: string;
  category: CatalogMarketCategory;
  title: string;
  status: CatalogMarketStatus;
  resolutionSource: string;
  resolutionTime: string;
  disputeWindowHours: number;
  invalidRefundRule: string;
  refundPercentage: number;
  doubleClaimProtection: string;
}

const STANDARD_INVALID_REFUND_RULE =
  "100% net collateral refund in USDC if the primary resolution source is unavailable for >48h, the underlying event is cancelled or postponed >30 days past resolutionTime, or the final outcome is formally deemed ambiguous during the dispute window.";

export const CATALOG_MARKETS: readonly CatalogMarket[] = Object.freeze([
  // =========================================================================
  // IPO MARKETS
  // =========================================================================
  {
    id: "IPO-STRIPE-VAL",
    category: "IPO",
    title: "Stripe debut market cap above $85B on IPO day?",
    subtitle:
      "Resolves YES if Stripe's official closing market capitalization on its first trading day on NYSE or NASDAQ is >= $85.0B.",
    ticker: "STRIPE",
    yesPrice: 0.62,
    noPrice: 0.38,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource:
      "SEC Form S-1/424B4 final diluted share count multiplied by primary exchange (NYSE/NASDAQ) official Day-1 closing print",
    resolutionTime: "2026-12-31T21:30:00Z",
    disputeWindowHours: 24,
    invalidRefundRule:
      "100% net collateral refund in USDC if Stripe does not complete an IPO or direct listing by 2026-12-31T21:30:00Z, if SEC filing data is unavailable, or if listing is postponed >30 days.",
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
    ipoMeta: {
      company: "Stripe",
      metricType: "VALUATION_BRACKET",
      targetThreshold: ">= $85.0B Day-1 Close Valuation",
    },
  },
  {
    id: "IPO-STARLINK-DATE",
    category: "IPO",
    title: "SpaceX Starlink completes public listing before Dec 31, 2026?",
    subtitle:
      "Resolves YES if Starlink shares begin regular-way trading on a tier-1 US exchange prior to 2026-12-31 23:59 UTC.",
    ticker: "STARLINK",
    yesPrice: 0.34,
    noPrice: 0.66,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource:
      "Official NYSE/NASDAQ listing notice and SEC EDGAR Form 8-A / S-1 effectiveness filing for Starlink or SpaceX spin-off entity",
    resolutionTime: "2026-12-31T23:59:00Z",
    disputeWindowHours: 24,
    invalidRefundRule: STANDARD_INVALID_REFUND_RULE,
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
    ipoMeta: {
      company: "SpaceX / Starlink",
      metricType: "LISTING_DATE",
      targetThreshold: "Regular-way trading before 2026-12-31",
    },
  },
  {
    id: "IPO-DATABRICKS-CLOSE",
    category: "IPO",
    title: "Databricks listing-day close >15% above IPO offer price?",
    subtitle:
      "Resolves YES if Databricks Day-1 official closing price is strictly greater than 1.15x the final IPO offer price in SEC Form 424B4.",
    ticker: "DBRX",
    yesPrice: 0.56,
    noPrice: 0.44,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource:
      "NASDAQ/NYSE official closing auction print vs final IPO prospectus offer price (SEC Form 424B4)",
    resolutionTime: "2026-11-30T21:30:00Z",
    disputeWindowHours: 24,
    invalidRefundRule:
      "100% net collateral refund in USDC if Databricks does not price an IPO before resolutionTime, uses a direct listing without an offer price, or if exchange close data is unavailable.",
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
    ipoMeta: {
      company: "Databricks",
      metricType: "DAY1_CLOSE",
      targetThreshold: "> +15% vs IPO Offer Price",
    },
  },
  {
    id: "IPO-ANDURIL-VAL",
    category: "IPO",
    title: "Anduril Industries IPO opening valuation above $35B?",
    subtitle:
      "Resolves YES if Anduril's debut opening print implies a fully diluted market cap >= $35.0B.",
    ticker: "ANDURIL",
    yesPrice: 0.48,
    noPrice: 0.52,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource:
      "SEC Form 424B4 diluted share count multiplied by primary exchange official opening auction cross",
    resolutionTime: "2026-12-31T21:30:00Z",
    disputeWindowHours: 24,
    invalidRefundRule: STANDARD_INVALID_REFUND_RULE,
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
    ipoMeta: {
      company: "Anduril Industries",
      metricType: "VALUATION_BRACKET",
      targetThreshold: ">= $35.0B Opening Valuation",
    },
  },

  // =========================================================================
  // HACKATHON MARKETS
  // =========================================================================
  {
    id: "HACK-SOL-SUBMISSIONS",
    category: "HACKATHON",
    title: "Solana Perps & Prediction Hackathon total submissions > 120?",
    subtitle:
      "Resolves YES if the official final count of eligible submitted projects on the hackathon portal exceeds 120.",
    ticker: "HACK-SUB",
    yesPrice: 0.68,
    noPrice: 0.32,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource:
      "Official Solana Perps & Prediction Markets Hackathon organizer final submission tally announcement",
    resolutionTime: "2026-12-20T18:00:00Z",
    disputeWindowHours: 24,
    invalidRefundRule: STANDARD_INVALID_REFUND_RULE,
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
    hackathonMeta: {
      eventName: "Solana Perps & Prediction Markets Hackathon",
      metricType: "SUBMISSIONS",
    },
  },
  {
    id: "HACK-SOL-WINNER-CAT",
    category: "HACKATHON",
    title: "Hybrid Perps + Prediction track wins Grand Prize?",
    subtitle:
      "Resolves YES if the overall 1st-place Grand Prize winner combines perpetuals and prediction markets in one protocol.",
    ticker: "HACK-CAT",
    yesPrice: 0.59,
    noPrice: 0.41,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource:
      "Official hackathon judging panel winners publication and signed organizer results post",
    resolutionTime: "2026-12-22T20:00:00Z",
    disputeWindowHours: 24,
    invalidRefundRule: STANDARD_INVALID_REFUND_RULE,
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
    hackathonMeta: {
      eventName: "Solana Perps & Prediction Markets Hackathon",
      metricType: "TRACK_WINNER",
    },
  },
  {
    id: "HACK-SOL-PRIZE-POOL",
    category: "HACKATHON",
    title: "Total hackathon prize & grant pool exceeds $250,000?",
    subtitle:
      "Resolves YES if total announced cash prizes plus ecosystem follow-on grants for the event exceed $250,000 USD.",
    ticker: "HACK-PRIZE",
    yesPrice: 0.54,
    noPrice: 0.46,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource:
      "Official hackathon sponsor & prize pool breakdown published by event organizers",
    resolutionTime: "2026-12-22T20:00:00Z",
    disputeWindowHours: 24,
    invalidRefundRule: STANDARD_INVALID_REFUND_RULE,
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
    hackathonMeta: {
      eventName: "Solana Perps & Prediction Markets Hackathon",
      metricType: "PRIZE_POOL",
    },
  },
  {
    id: "HACK-SOL-MECHANISM",
    category: "HACKATHON",
    title: "Top-judged mechanism uses verifiable offchain CLOB + pm-AMM?",
    subtitle:
      "Resolves YES if the Best Technical Architecture / Grand Prize winner implements hybrid CLOB + dynamic pm-AMM with cryptographic match commitments.",
    ticker: "HACK-MECH",
    yesPrice: 0.64,
    noPrice: 0.36,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource:
      "Official hackathon winners announcement and verified public repository architecture of the winning submission",
    resolutionTime: "2026-12-22T20:00:00Z",
    disputeWindowHours: 24,
    invalidRefundRule: STANDARD_INVALID_REFUND_RULE,
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
    hackathonMeta: {
      eventName: "Solana Perps & Prediction Markets Hackathon",
      metricType: "MECHANISM",
    },
  },

  // =========================================================================
  // ZERO-LIQUIDATION MAX-LOSS CATALYST MARKETS
  // =========================================================================
  {
    id: "CAT-NVDA-EARNINGS",
    category: "CATALYST",
    title: "NVDA post-earnings 24h move exceeds +7.5%?",
    subtitle:
      "Zero-liquidation catalyst contract: max loss is strictly capped at posted USDC collateral with gap protection and automatic settlement.",
    ticker: "NVDA",
    yesPrice: 0.47,
    noPrice: 0.53,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource:
      "Pyth Equity NVDA/USD feed & NASDAQ official closing print 24h post-earnings release vs pre-earnings close",
    resolutionTime: "2026-11-20T21:05:00Z",
    disputeWindowHours: 24,
    invalidRefundRule:
      "100% net collateral refund in USDC if NVDA earnings release is rescheduled >30 days, trading is halted through the settlement window, or oracle feeds diverge >2%.",
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
    catalystMeta: {
      underlyingTicker: "NVDA",
      eventType: "EARNINGS",
      thresholdLabel: "> +7.5% Post-Earnings Close",
      settlementWindowLabel: "T+24h Auto-USDC Settlement",
      impliedMovePct: 8.2,
      historicalReactions: {
        avgAbsMovePct: 9.0,
        movedUpCount: 5,
        sampleSize: 8,
        recentMovesPct: [16.4, 9.3, -6.4, 0.5, -8.5, 5.2, 11.1, -4.6],
      },
    },
  },
  {
    id: "CAT-TSLA-EARNINGS",
    category: "CATALYST",
    title: "TSLA post-earnings 24h move exceeds +6.0%?",
    subtitle:
      "Fixed max-loss earnings bracket: no mid-event stop-outs or overnight gap liquidations. Auto-settles in USDC after the 24h window.",
    ticker: "TSLA",
    yesPrice: 0.51,
    noPrice: 0.49,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource:
      "Pyth Equity TSLA/USD feed & NASDAQ official closing print 24h post-earnings release vs pre-earnings close",
    resolutionTime: "2026-10-23T21:05:00Z",
    disputeWindowHours: 24,
    invalidRefundRule:
      "100% net collateral refund in USDC if TSLA earnings release is rescheduled >30 days, trading is halted through the settlement window, or oracle feeds diverge >2%.",
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
    catalystMeta: {
      underlyingTicker: "TSLA",
      eventType: "EARNINGS",
      thresholdLabel: "> +6.0% Post-Earnings Close",
      settlementWindowLabel: "T+24h Auto-USDC Settlement",
      impliedMovePct: 7.4,
      historicalReactions: {
        avgAbsMovePct: 10.4,
        movedUpCount: 4,
        sampleSize: 8,
        recentMovesPct: [-12.1, 12.1, -12.3, 21.9, 2.9, -9.8, 6.4, -5.7],
      },
    },
  },
  {
    id: "CAT-SOL-UPGRADE",
    category: "CATALYST",
    title: "SOL 48h catalyst window closes > +10% after Firedancer milestone?",
    subtitle:
      "Zero-liquidation protocol catalyst market: hold through volatility spikes with strictly capped max loss and automatic USDC payout.",
    ticker: "SOL",
    yesPrice: 0.44,
    noPrice: 0.56,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource:
      "Pyth SOL/USD 5-tick TWAP at 48h post-activation cutoff vs pre-activation snapshot",
    resolutionTime: "2026-12-15T16:00:00Z",
    disputeWindowHours: 24,
    invalidRefundRule: STANDARD_INVALID_REFUND_RULE,
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
    catalystMeta: {
      underlyingTicker: "SOL",
      eventType: "PROTOCOL_CATALYST",
      thresholdLabel: "> +10.0% 48h TWAP Move",
      settlementWindowLabel: "T+48h Auto-USDC Settlement",
      impliedMovePct: 11.5,
      historicalReactions: {
        avgAbsMovePct: 12.2,
        movedUpCount: 4,
        sampleSize: 6,
        recentMovesPct: [14.8, -7.2, 18.5, 9.4, -11.0, 12.3],
      },
    },
  },

  // =========================================================================
  // MACRO MARKETS
  // =========================================================================
  {
    id: "MACRO-FED-RATE",
    category: "MACRO",
    title: "FOMC next meeting cuts target rate by >= 25 bps?",
    subtitle:
      "Resolves YES if the Federal Open Market Committee lowers the federal funds target range by 25 bps or more at its next scheduled decision.",
    ticker: "FOMC",
    yesPrice: 0.58,
    noPrice: 0.42,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource:
      "Federal Reserve Board official FOMC implementation note and target range statement",
    resolutionTime: "2026-12-18T19:00:00Z",
    disputeWindowHours: 24,
    invalidRefundRule: STANDARD_INVALID_REFUND_RULE,
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
  },
  {
    id: "MACRO-GOLD-3200",
    category: "MACRO",
    title: "Gold (XAU/USD) Pyth 5-tick TWAP breaks $3,200/oz before year-end?",
    subtitle:
      "Resolves YES if the verified Pyth XAU/USD 5-tick TWAP prints >= $3,200.00/oz at any hourly checkpoint prior to Dec 31, 2026 UTC.",
    ticker: "XAU",
    yesPrice: 0.49,
    noPrice: 0.51,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource: "Pyth Network XAU/USD verified price feed (5-tick TWAP)",
    resolutionTime: "2026-12-31T23:59:00Z",
    disputeWindowHours: 24,
    invalidRefundRule: STANDARD_INVALID_REFUND_RULE,
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
  },
  {
    id: "MACRO-SOL-ETF",
    category: "MACRO",
    title: "US Spot Solana ETF receives SEC S-1 effectiveness before Q1 close?",
    subtitle:
      "Resolves YES if at least one US Spot Solana ETF issuer receives SEC S-1 effectiveness and begins regular-way trading before Q1 close.",
    ticker: "SOL-ETF",
    yesPrice: 0.64,
    noPrice: 0.36,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource: "SEC EDGAR official Form S-1 effectiveness notice & exchange listing circular",
    resolutionTime: "2027-03-31T21:00:00Z",
    disputeWindowHours: 24,
    invalidRefundRule: STANDARD_INVALID_REFUND_RULE,
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
  },
  {
    id: "MACRO-CPI-COOL",
    category: "MACRO",
    title: "Next US Headline CPI YoY print comes in <= 2.6%?",
    subtitle:
      "Resolves YES if the Bureau of Labor Statistics next monthly CPI-U 12-month percentage change prints at or below 2.6%.",
    ticker: "US-CPI",
    yesPrice: 0.55,
    noPrice: 0.45,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource: "US Bureau of Labor Statistics official CPI news release",
    resolutionTime: "2026-12-12T13:30:00Z",
    disputeWindowHours: 24,
    invalidRefundRule: STANDARD_INVALID_REFUND_RULE,
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
  },

  // =========================================================================
  // EQUITIES MARKETS
  // =========================================================================
  {
    id: "EQ-AAPL-AI",
    category: "EQUITIES",
    title: "AAPL post-earnings 24h close exceeds +4.5% on AI Services growth?",
    subtitle:
      "Zero-liquidation equity earnings contract backed by Pyth AAPL/USD oracle & NASDAQ official closing print.",
    ticker: "AAPL",
    yesPrice: 0.52,
    noPrice: 0.48,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource: "Pyth Equity AAPL/USD feed & NASDAQ official closing print",
    resolutionTime: "2026-11-05T21:05:00Z",
    disputeWindowHours: 24,
    invalidRefundRule: STANDARD_INVALID_REFUND_RULE,
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
    catalystMeta: {
      underlyingTicker: "AAPL",
      eventType: "EARNINGS",
      thresholdLabel: "> +4.5% Post-Earnings Close",
      settlementWindowLabel: "T+24h Auto-USDC Settlement",
      impliedMovePct: 4.8,
      historicalReactions: {
        avgAbsMovePct: 4.8,
        movedUpCount: 5,
        sampleSize: 8,
        recentMovesPct: [6.1, -3.4, 4.9, 2.2, -4.8, 7.3, 3.5, -2.9],
      },
    },
  },
  {
    id: "EQ-MSFT-CLOUD",
    category: "EQUITIES",
    title: "MSFT Azure YoY constant-currency growth >= 32% in next 10-Q?",
    subtitle:
      "Resolves YES if Microsoft's official earnings release reports Intelligent Cloud Azure constant-currency YoY revenue growth >= 32%.",
    ticker: "MSFT",
    yesPrice: 0.61,
    noPrice: 0.39,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource: "Microsoft Investor Relations quarterly Form 10-Q & earnings release",
    resolutionTime: "2026-10-30T21:00:00Z",
    disputeWindowHours: 24,
    invalidRefundRule: STANDARD_INVALID_REFUND_RULE,
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
  },
  {
    id: "EQ-SPY-620",
    category: "EQUITIES",
    title: "S&P 500 (SPY) closes above $620 before monthly options expiry?",
    subtitle:
      "Resolves YES if SPY official regular-session closing price prints >= $620.00 on or before monthly OPEX Friday.",
    ticker: "SPY",
    yesPrice: 0.57,
    noPrice: 0.43,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource: "Pyth Equity SPY/USD feed & NYSE Arca official closing print",
    resolutionTime: "2026-12-18T21:00:00Z",
    disputeWindowHours: 24,
    invalidRefundRule: STANDARD_INVALID_REFUND_RULE,
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
  },
]);

// ============================================================================
// Dynamic Community Prediction Registry & Real Live Trade Volume Tracking
// ============================================================================

const dynamicCommunityMarkets = new Map<string, CatalogMarket>();
const liveMarketVolumeById = new Map<string, number>();

export function registerDynamicCommunityPrediction(market: CatalogMarket): void {
  dynamicCommunityMarkets.set(market.id.toUpperCase(), market);
}

export function removeDynamicCommunityPrediction(id: string): void {
  dynamicCommunityMarkets.delete(id.trim().toUpperCase());
}

export function recordCatalogMarketVolume(id: string, volumeDeltaUsd: number): void {
  const key = id.trim().toUpperCase();
  const delta = Math.max(0, Number(volumeDeltaUsd) || 0);
  const next = Math.round(((liveMarketVolumeById.get(key) ?? 0) + delta) * 1_000_000) / 1_000_000;
  liveMarketVolumeById.set(key, next);
  const dyn = dynamicCommunityMarkets.get(key);
  if (dyn) {
    dyn.volumeUsd = next;
    if (dyn.communityMeta) {
      dyn.communityMeta.lastActivityMs = Date.now();
    }
  }
}

function withLiveVolume(m: CatalogMarket): CatalogMarket {
  const key = m.id.toUpperCase();
  const liveVol = liveMarketVolumeById.get(key);
  if (liveVol === undefined) return m;
  return { ...m, volumeUsd: liveVol };
}

const VALID_CATEGORIES = new Set<CatalogMarketCategory>([
  "IPO",
  "HACKATHON",
  "CATALYST",
  "MACRO",
  "EQUITIES",
  "COMMUNITY",
]);

export function getCatalogMarkets(category?: string): CatalogMarket[] {
  const all = [
    ...Array.from(dynamicCommunityMarkets.values()),
    ...CATALOG_MARKETS,
  ].map(withLiveVolume);

  if (!category || category.toUpperCase() === "ALL") {
    return all;
  }
  const normalized = category.toUpperCase() as CatalogMarketCategory;
  if (!VALID_CATEGORIES.has(normalized)) {
    return [];
  }
  return all.filter((m) => m.category === normalized);
}

export function getCatalogMarketById(id: string): CatalogMarket | undefined {
  const clean = id.trim().toUpperCase();
  const dyn = dynamicCommunityMarkets.get(clean);
  if (dyn) return withLiveVolume(dyn);
  const found = CATALOG_MARKETS.find((m) => m.id.toUpperCase() === clean);
  return found ? withLiveVolume(found) : undefined;
}

export function getMarketDisputeInfo(id: string): MarketDisputeInfo | undefined {
  const m = getCatalogMarketById(id);
  if (!m) return undefined;
  return {
    marketId: m.id,
    category: m.category,
    title: m.title,
    status: m.status,
    resolutionSource: m.resolutionSource,
    resolutionTime: m.resolutionTime,
    disputeWindowHours: m.disputeWindowHours,
    invalidRefundRule: m.invalidRefundRule,
    refundPercentage: 100,
    doubleClaimProtection: "Per-wallet deterministic settlement PDA / nonce guard prevents duplicate claims",
  };
}
