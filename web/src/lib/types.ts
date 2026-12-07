export type AssetSymbol = "SOL" | "BTC" | "ETH" | "JUP";
export type TimeframeLabel = "5m" | "15m" | "1h";
export type FeeCurveMode = "voltz";
export type AccountMode = "DEMO" | "DEVNET_LIVE";

export interface OracleTick {
  symbol: AssetSymbol;
  feedId: string;
  price: number;
  twap5Price?: number;
  conf: number;
  confBps: number;
  publishTime: number;
  updatedAtMs?: number;
  stale?: boolean;
  divergent?: boolean;
  prevPrice: number;
  change24hPct: number;
  source: "pyth-hermes-live" | "pyth-cached";
}

export interface MarketConfig {
  seriesId: string;
  title: string;
  subtitle: string;
  symbol: AssetSymbol;
  timeframe: TimeframeLabel;
  durationSec: number;
  entryCutoffSec?: number;
  initialL0: number;
  defaultFeeMode: FeeCurveMode;
  maxLeverage: number;
}

export interface PricePoint {
  ts: number;
  spot: number;
  yesProb: number;
  lEff: number;
}

export interface OrderbookLevel {
  price: number;
  shares: number;
  source: "pm-AMM" | "Maker+pmAMM";
}

export interface MarketRoundState {
  seriesId: string;
  config: MarketConfig;
  roundNumber: number;
  strikePrice: number;
  startMs: number;
  expiryMs: number;
  l0: number;
  lEff: number;
  xYes: number;
  yNo: number;
  yesPrice: number;
  noPrice: number;
  fairYesProb: number;
  volumeUsd: number;
  openInterestContracts: number;
  feesCollectedUsd: number;
  makerRebatesUsd: number;
  lvrSavedUsd: number;
  openTxSig: string | null;
  openExplorerUrl: string | null;
  chartHistory: PricePoint[];
  orderbook: {
    yesAsks: OrderbookLevel[];
    yesBids: OrderbookLevel[];
  };
}

export interface PerpMarketState {
  marketId: "SOL-PERP" | "ETH-PERP" | "BTC-PERP";
  symbol: AssetSymbol;
  title: string;
  markPrice: number;
  indexPrice: number;
  change24hPct: number;
  fundingRateHourlyPct: number;
  openInterestLongUsd: number;
  openInterestShortUsd: number;
  volume24hUsd: number;
  maxLeverage: number;
  takerFeeBps: number;
  makerFeeBps: number;
  priceHistory: Array<{ ts: number; price: number }>;
  orderbook: {
    asks: Array<{ price: number; sizeAsset: number; totalUsd: number }>;
    bids: Array<{ price: number; sizeAsset: number; totalUsd: number }>;
  };
}

export interface PerpPositionState {
  id: string;
  mode?: AccountMode;
  wallet: string;
  marketId: "SOL-PERP" | "ETH-PERP" | "BTC-PERP";
  symbol: AssetSymbol;
  side: "LONG" | "SHORT";
  marginUsd: number;
  leverage: number;
  notionalUsd: number;
  sizeAsset: number;
  entryPrice: number;
  markPrice: number;
  liquidationPrice: number;
  tpPrice: number | null;
  slPrice: number | null;
  unrealizedPnlUsd: number;
  roePct: number;
  fundingAccruedUsd: number;
  feesPaidUsd: number;
  openedAtMs: number;
  closed: boolean;
  closeReason?: "MANUAL" | "TP" | "SL" | "LIQUIDATED";
  realizedPnlUsd?: number;
  payoutUsd?: number;
}

export interface TradeFill {
  id: string;
  mode?: AccountMode;
  seriesId: string;
  roundNumber: number;
  wallet: string;
  traderLabel: string;
  side: "YES" | "NO";
  orderType: "MARKET_TAKER" | "LIMIT_MAKER" | "CLOB_MATCH" | "EARLY_EXIT";
  leverage: number;
  contracts: number;
  execPrice: number;
  notionalUsd: number;
  feeUsd: number;
  makerRebateUsd: number;
  feeMode: FeeCurveMode;
  yesPriceAfter: number;
  lEffAtFill: number;
  txSig: string | null;
  explorerUrl: string | null;
  ts: number;
}

export interface RoundHistoryItem {
  seriesId: string;
  roundNumber: number;
  strikePrice: number;
  settlementPrice: number;
  outcome: "YES" | "NO";
  volumeUsd: number;
  lvrSavedUsd: number;
  resolvedAt: number;
  txSig: string | null;
  explorerUrl: string | null;
}

export interface UserPositionState {
  id: string;
  mode?: AccountMode;
  wallet: string;
  seriesId: string;
  roundNumber: number;
  strikePrice: number;
  side: "YES" | "NO";
  shares: number;
  entrySharePrice: number;
  marginUsd: number;
  notionalUsd: number;
  leverage: number;
  liqSharePrice: number | null;
  feesPaidUsd: number;
  autoRoll: boolean;
  openedAtMs: number;
  accruedYieldUsd: number;
  settled: boolean;
  closeReason?: "RESOLVED" | "EARLY_EXIT" | "LIQUIDATED";
  outcome?: "YES" | "NO";
  payoutUsd?: number;
  pnlUsd?: number;
}

export interface RestingLimitOrder {
  id: string;
  mode?: AccountMode;
  seriesId: string;
  roundNumber: number;
  wallet: string;
  side: "YES" | "NO";
  limitPrice: number;
  contracts: number;
  remainingContracts: number;
  leverage: number;
  lockedMarginUsd: number;
  remainingLockedMarginUsd?: number;
  autoRoll: boolean;
  createdAt: number;
}

export interface WalletAccount {
  wallet: string;
  emailOrSocial?: string | null;
  activeMode: AccountMode;
  balanceUsd: number;
  demoUnlocked: boolean;
  demoUnlockTxSig: string | null;
  demoBalanceUsd: number;
  liveBalanceUsd: number;
  totalRealDepositedUsd: number;
  totalRealWithdrawnUsd: number;
  faucetClaimedTotalUsd?: number;
  lastFaucetMs?: number;
  sessionDelegate: string | null;
  sessionMaxSpendUsd: number;
  sessionSpentUsd: number;
  sessionValidUntilMs: number;
  referralCodeUsed: string | null;
  ownReferralCode: string;
  predictPoints: number;
  winStreak: number;
  totalVolumeUsd: number;
  makerVolumeUsd: number;
  makerRebatesEarnedUsd: number;
  yieldEarnedUsd: number;
  lastYieldCalcMs: number;
}

export interface LpBenchmarkPoint {
  ts: number;
  pmAmmCumulativePnlUsd: number;
  naiveCpmmCumulativePnlUsd: number;
  cumulativeLvrSavedUsd: number;
}

export interface SolanaTelemetry {
  cluster: string;
  rpcEndpointLabel: string;
  programId: string;
  vaultEscrowPda?: string;
  treasuryWallet?: string;
  demoAccessFeeSol?: number;
  programDeployedOnChain: boolean;
  keeperPubkey: string | null;
  keeperSolBalance: number;
  liveSlot: number;
  rpcLatencyMs: number;
  avgConfirmMs: number;
  estimatedTxFeeUsd: number;
  computeUnitsAvg: number;
}

export interface FullPlatformState {
  serverTimeMs: number;
  paused?: boolean;
  solana: SolanaTelemetry;
  oracles: Record<AssetSymbol, OracleTick>;
  feeConfig: {
    baseTakerFeeBps: number;
    perpTakerFeeBps: number;
    makerFeeBps: number;
    makerRebateShareBps: number;
    referralDiscountPct: number;
    collateralYieldApyPct: number;
  };
  lpVault: {
    mode?: AccountMode;
    tvlUsd: number;
    estimatedAprPct: number;
    cumulativeLpFeesUsd: number;
    cumulativeMakerRebatesUsd: number;
    cumulativeLvrSavedUsd: number;
    userLpDepositUsd: number;
    userLpShares?: number;
    benchmarkSeries: LpBenchmarkPoint[];
  };
  markets: MarketRoundState[];
  perpMarkets: PerpMarketState[];
  recentFills: TradeFill[];
  roundHistory: RoundHistoryItem[];
  leaderboard: Array<{
    rank: number;
    wallet: string;
    predictPoints: number;
    totalVolumeUsd: number;
    makerVolumeUsd: number;
    winStreak: number;
  }>;
  user: {
    account: WalletAccount;
    positions: UserPositionState[];
    perpPositions: PerpPositionState[];
    restingOrders: RestingLimitOrder[];
  } | null;
}

// ============================================================================
// Voltz v2 Feature Types (Catalog Markets, Dispute Info, Commitments, Shield)
// ============================================================================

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
  resolutionSource: string;
  resolutionTime: string;
  disputeWindowHours: number;
  invalidRefundRule: string;
  zeroLiquidation: boolean;
  maxLossCapped: boolean;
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

export interface CatalystPosition {
  id: string;
  wallet: string;
  marketId: string;
  marketTitle: string;
  ticker: string;
  side: "YES" | "NO";
  collateralUsd: number;
  maxLossUsd: number;
  entryPrice: number;
  shares: number;
  maxPayoutUsd: number;
  zeroLiquidation: true;
  autoSettleCurrency: "USDC";
  autoSettleAtIso: string;
  status: "OPEN" | "SETTLED" | "REFUNDED";
  openedAtMs: number;
}

export interface VoltzShieldPosition {
  shieldId: string;
  wallet: string;
  perpMarketId: "SOL-PERP" | "ETH-PERP" | "BTC-PERP";
  perpSide: "LONG" | "SHORT";
  perpMarginUsd: number;
  perpLeverage: number;
  perpNotionalUsd: number;
  perpEntryPrice: number;
  perpPositionId: string | null;
  shieldSeriesId: string;
  shieldSide: "YES" | "NO";
  shieldMarginUsd: number;
  shieldPositionId: string | null;
  totalMarginUsd: number;
  protectedDownsideSummary: string;
  openedAtMs: number;
}

export interface MerkleProofStep {
  hash: string;
  position: "left" | "right";
}

export interface MatchCommitmentBatch {
  batchId: string;
  merkleRoot: string;
  matchCount: number;
  totalVolumeUsd: number;
  windowStartMs: number;
  windowEndMs: number;
  publishedAtMs: number;
  onChainTxSig: string;
  rawOrdersPruned: boolean;
  retentionPolicy: string;
  sampleMatchIds: string[];
}

export interface MatchVerificationResult {
  ok: boolean;
  verified: boolean;
  batchId: string;
  matchId: string | null;
  merkleRoot: string;
  leafHash: string;
  computedRoot: string;
  proofSteps: number;
  rawOrdersPruned: boolean;
  onChainTxSig: string;
  error?: string;
}

// ============================================================================
// Voltz Combo (2-3 Leg Zero-Liquidation Parlay) & LP Vault Analytics Types
// ============================================================================

export interface ComboLeg {
  marketId: string;
  title: string;
  assetOrGroup: string;
  side: "YES" | "NO";
  prob: number;
}

export interface ComboTicket {
  id: string;
  mode?: AccountMode;
  wallet: string;
  legs: ComboLeg[];
  stakeUsd: number;
  maxLossUsd: number;
  combinedProb: number;
  multiplier: number;
  feeUsd: number;
  potentialPayoutUsd: number;
  zeroLiquidation: true;
  status: "OPEN" | "WON" | "LOST" | "REFUNDED";
  payoutUsd?: number;
  pnlUsd?: number;
  openedAtMs: number;
}

export type VaultLedgerEntryType =
  | "FEE_INFLOW"
  | "COLLATERAL_YIELD"
  | "MM_WIN"
  | "TRADER_PAYOUT"
  | "MAKER_REBATE"
  | "LP_STAKE"
  | "LP_UNSTAKE";

export interface VaultLedgerEntry {
  id: string;
  ts: number;
  type: VaultLedgerEntryType;
  label: string;
  amountUsd: number;
  direction: "IN" | "OUT";
}

export interface VaultHistoryPoint {
  ts: number;
  tvlUsd: number;
  cumulativeVolumeUsd: number;
  cumulativeNetEarningsUsd: number;
  sharePriceUsd: number;
}

export interface VaultAnalyticsSummary {
  tvlUsd: number;
  totalShares: number;
  sharePriceUsd: number;
  apyPct: number;
  totalVolumeUsd: number;
  netEarningsUsd: number;
  grossFeeRevenueUsd: number;
  predictionFeesUsd: number;
  perpFeesUsd: number;
  comboCatalystFeesUsd: number;
  collateralYieldUsd: number;
  mmCounterpartyPnlUsd: number;
  traderLossesCapturedUsd: number;
  traderPayoutsPaidUsd: number;
  makerRebatesPaidUsd: number;
  insuranceReserveUsd: number;
  activeStakers: number;
  history: VaultHistoryPoint[];
  ledger: VaultLedgerEntry[];
}

export interface UserLpAnalytics {
  stakedPrincipalUsd: number;
  lpShares: number;
  currentValueUsd: number;
  netEarningsUsd: number;
  roiPct: number;
  feeEarningsUsd: number;
  collateralYieldUsd: number;
  mmPnlUsd: number;
  poolSharePct: number;
}

export interface VaultAnalyticsResponse {
  ok: boolean;
  mode: AccountMode;
  vault: VaultAnalyticsSummary;
  userLp: UserLpAnalytics;
}

// ============================================================================
// Smart Liquidity Router, Risk/LVR Overview & Autonomous Agent API Types
// ============================================================================

export type RouterVenueId = "VOLTZ_CLOB" | "VOLTZ_PM_AMM" | "SPARK_PM_AMM";

export interface RouterVenueQuote {
  id: RouterVenueId;
  label: string;
  avgPrice: number;
  estContracts: number;
  feeUsd: number;
  priceImpactBps: number;
  recommended: boolean;
  note: string;
}

export interface RouterQuoteResponse {
  ok: boolean;
  seriesId: string;
  side: "YES" | "NO";
  marginUsd: number;
  bestVenue: RouterVenueId;
  priceImprovementBps: number;
  splitSummary: string;
  sparkProgramId: string;
  sparkProgramDeployedOnDevnet: boolean;
  venues: RouterVenueQuote[];
}

export interface RiskOracleStatus {
  asset: "BTC" | "ETH" | "SOL";
  spotPrice: number;
  twap5Price: number;
  spreadBps: number;
  stale: boolean;
  divergent: boolean;
  source: string;
  updatedAtMs: number;
}

export interface LvrComparisonPoint {
  timeElapsedPct: number;
  pmAmmLvrPct: number;
  cpmmLvrPct: number;
}

export interface RiskOverviewResponse {
  ok: boolean;
  paused: boolean;
  solvencyRatioPct: number;
  vaultConservationDriftUsd: number;
  totalAssetsUsd: number;
  totalOpenLiabilitiesUsd: number;
  insuranceReserveUsd: number;
  programs: {
    voltzProgramId: string;
    sparkPmAmmProgramId: string;
  };
  oracles: RiskOracleStatus[];
  oiSkew: {
    predictionYesUsd: number;
    predictionNoUsd: number;
    perpLongUsd: number;
    perpShortUsd: number;
  };
  lvrComparison: LvrComparisonPoint[];
  lvrSavedPct: number;
}

export interface AgentEndpointInfo {
  method: string;
  path: string;
  description: string;
}

export interface AgentOverviewResponse {
  ok: boolean;
  authScheme: string;
  endpoints: AgentEndpointInfo[];
  botScriptPath: string;
  rateLimits: {
    windowSec: number;
    maxRequests: number;
  };
  activeAgentSessions: number;
}



