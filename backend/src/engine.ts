import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import {
  FeeCurveMode,
  computeDynamicLiquidity,
  computeFairBinaryProbability,
  computeTradeFee,
  impliedYesPrice,
  initialEquilibriumReserve,
  quotePmAmmBuy,
  quotePmAmmSell,
  round6,
  solvePmAmmBuyForNotional,
} from "./math";
import { AssetSymbol, OracleTick, PYTH_FEEDS } from "./pyth";
import { SolanaBridge } from "./solanaBridge";
import {
  BatchCommitmentSummary,
  CompactMatchProof,
  MatchingCommitmentEngine,
  VerifyCommitmentRequest,
  VerifyCommitmentResult,
} from "./matchingCommitment";
import {
  AuthSessionPayload,
  SlidingWindowLimiter,
  assertFinitePositive,
  deriveDeterministicPrivyWallet,
  isValidSolanaPubkey,
  logSecurityEvent,
  sanitizeOptionalEmail,
} from "./auth";
import type { NeonStateStore } from "./db";

export type TimeframeLabel = "5m" | "15m" | "1h";
export type AccountMode = "DEMO" | "DEVNET_LIVE";

export class HttpStatusError extends Error {
  public readonly statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export interface MarketConfig {
  seriesId: string;
  title: string;
  subtitle: string;
  symbol: AssetSymbol;
  timeframe: TimeframeLabel;
  durationSec: number;
  entryCutoffSec: number;
  initialL0: number;
  defaultFeeMode: FeeCurveMode;
  maxLeverage: number;
}

export const MARKET_CONFIGS: MarketConfig[] = [
  {
    seriesId: "BTC-5M",
    title: "Bitcoin above strike in 5m?",
    subtitle: "Resolves YES if 5-tick BTC/USD TWAP >= Strike at 5m close",
    symbol: "BTC",
    timeframe: "5m",
    durationSec: 300,
    entryCutoffSec: 10,
    initialL0: 65000,
    defaultFeeMode: "voltz",
    maxLeverage: 10,
  },
  {
    seriesId: "BTC-15M",
    title: "Bitcoin above strike in 15m?",
    subtitle: "Resolves YES if 5-tick BTC/USD TWAP >= Strike at 15m close",
    symbol: "BTC",
    timeframe: "15m",
    durationSec: 900,
    entryCutoffSec: 20,
    initialL0: 95000,
    defaultFeeMode: "voltz",
    maxLeverage: 10,
  },
  {
    seriesId: "BTC-1H",
    title: "Bitcoin above strike in 1h?",
    subtitle: "Resolves YES if 5-tick BTC/USD TWAP >= Strike at hourly close",
    symbol: "BTC",
    timeframe: "1h",
    durationSec: 3600,
    entryCutoffSec: 30,
    initialL0: 140000,
    defaultFeeMode: "voltz",
    maxLeverage: 10,
  },
  {
    seriesId: "ETH-5M",
    title: "Ethereum above strike in 5m?",
    subtitle: "Resolves YES if 5-tick ETH/USD TWAP >= Strike at 5m close",
    symbol: "ETH",
    timeframe: "5m",
    durationSec: 300,
    entryCutoffSec: 10,
    initialL0: 52000,
    defaultFeeMode: "voltz",
    maxLeverage: 10,
  },
  {
    seriesId: "ETH-15M",
    title: "Ethereum above strike in 15m?",
    subtitle: "Resolves YES if 5-tick ETH/USD TWAP >= Strike at 15m close",
    symbol: "ETH",
    timeframe: "15m",
    durationSec: 900,
    entryCutoffSec: 20,
    initialL0: 78000,
    defaultFeeMode: "voltz",
    maxLeverage: 10,
  },
  {
    seriesId: "ETH-1H",
    title: "Ethereum above strike in 1h?",
    subtitle: "Resolves YES if 5-tick ETH/USD TWAP >= Strike at hourly close",
    symbol: "ETH",
    timeframe: "1h",
    durationSec: 3600,
    entryCutoffSec: 30,
    initialL0: 110000,
    defaultFeeMode: "voltz",
    maxLeverage: 10,
  },
  {
    seriesId: "SOL-5M",
    title: "Solana above strike in 5m?",
    subtitle: "Resolves YES if 5-tick SOL/USD TWAP >= Strike at 5m close",
    symbol: "SOL",
    timeframe: "5m",
    durationSec: 300,
    entryCutoffSec: 10,
    initialL0: 48000,
    defaultFeeMode: "voltz",
    maxLeverage: 10,
  },
  {
    seriesId: "SOL-15M",
    title: "Solana above strike in 15m?",
    subtitle: "Resolves YES if 5-tick SOL/USD TWAP >= Strike at 15m close",
    symbol: "SOL",
    timeframe: "15m",
    durationSec: 900,
    entryCutoffSec: 20,
    initialL0: 72000,
    defaultFeeMode: "voltz",
    maxLeverage: 10,
  },
  {
    seriesId: "SOL-1H",
    title: "Solana above strike in 1h?",
    subtitle: "Resolves YES if 5-tick SOL/USD TWAP >= Strike at hourly close",
    symbol: "SOL",
    timeframe: "1h",
    durationSec: 3600,
    entryCutoffSec: 30,
    initialL0: 105000,
    defaultFeeMode: "voltz",
    maxLeverage: 10,
  },
];

export interface PricePoint {
  ts: number;
  spot: number;
  yesProb: number;
  lEff: number;
}

export interface RestingLimitOrder {
  id: string;
  mode: AccountMode;
  seriesId: string;
  roundNumber: number;
  wallet: string;
  side: "YES" | "NO";
  limitPrice: number;
  contracts: number;
  remainingContracts: number;
  leverage: number;
  lockedMarginUsd: number;
  remainingLockedMarginUsd: number;
  autoRoll: boolean;
  createdAt: number;
}

export interface TradeFill {
  id: string;
  mode: AccountMode;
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

export interface ActiveRound {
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
  netVaultPnlThisRoundUsd: number;
  openTxSig: string | null;
  openExplorerUrl: string | null;
  chartHistory: PricePoint[];
}

export interface UserPositionState {
  id: string;
  mode: AccountMode;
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
  autoRollCount: number;
  openedAtMs: number;
  accruedYieldUsd: number;
  settled: boolean;
  closeReason?: "RESOLVED" | "EARLY_EXIT" | "LIQUIDATED" | "INVALID_REFUND";
  outcome?: "YES" | "NO" | "INVALID";
  payoutUsd?: number;
  pnlUsd?: number;
}

export interface CatalystPositionState {
  id: string;
  mode: AccountMode;
  wallet: string;
  marketId: string;
  side: "YES" | "NO";
  collateralUsd: number;
  maxLossUsd: number;
  maxPayoutUsd: number;
  entryPrice: number;
  shares: number;
  feeUsd: number;
  autoSettleAtIso: string;
  zeroLiquidation: true;
  status: "OPEN" | "WON" | "LOST" | "REFUNDED";
  payoutUsd?: number;
  pnlUsd?: number;
  openedAtMs: number;
}

export interface RoundDisputeState {
  key: string; // `${seriesId}:${roundNumber}` or catalog marketId
  seriesId: string;
  roundNumber: number;
  status: "OPEN" | "PROPOSED" | "FINALIZED" | "INVALID";
  disputeWindowHours: number;
  proposedOutcome?: "YES" | "NO";
  proposedAtMs?: number;
  disputeDeadlineMs?: number;
  invalidReason?: string;
  resolutionSource: string;
  resolutionTime: string;
  invalidRefundRule: string;
}

export interface VoltzShieldResult {
  shieldId: string;
  perpPosition: PerpPositionState;
  hedgePosition: UserPositionState;
  totalMarginUsd: number;
  protectedDownsideSummary: string;
  account: WalletAccount;
}

export interface ComboLeg {
  marketId: string;
  title: string;
  assetOrGroup: string;
  side: "YES" | "NO";
  prob: number;
}

export interface ComboTicket {
  id: string;
  mode: AccountMode;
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
  mode: AccountMode;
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

export interface WalletAccount {
  wallet: string;
  emailOrSocial?: string | null;
  activeMode: AccountMode;
  /** Active mode's spendable balance (mirrors `demoBalanceUsd` or `liveBalanceUsd`) */
  balanceUsd: number;
  demoUnlocked: boolean;
  demoUnlockTxSig: string | null;
  demoBalanceUsd: number;
  liveBalanceUsd: number;
  totalRealDepositedUsd: number;
  totalRealWithdrawnUsd: number;
  faucetClaimedTotalUsd: number;
  lastFaucetMs: number;
  createdAtMs: number;
  authenticated: boolean;
  sessionDelegate: string | null;
  sessionMaxSpendUsd: number;
  sessionSpentUsd: number;
  sessionValidUntilMs: number;
  referralCodeUsed: string | null;
  referralBonusClaimed: boolean;
  ownReferralCode: string;
  predictPoints: number;
  dailyPointsEarned: number;
  dailyPointsResetMs: number;
  winStreak: number;
  totalVolumeUsd: number;
  makerVolumeUsd: number;
  makerRebatesEarnedUsd: number;
  yieldEarnedUsd: number;
  lastYieldCalcMs: number;
  lastLpDepositMs: number;
}

export interface LpBenchmarkPoint {
  ts: number;
  pmAmmCumulativePnlUsd: number;
  naiveCpmmCumulativePnlUsd: number;
  cumulativeLvrSavedUsd: number;
}

interface ModeVaultPool {
  totalAssetsUsd: number;
  totalShares: number;
  sharesByWallet: Map<string, number>;
  principalByWallet: Map<string, number>;
  userEntryFeePerShare: Map<string, number>;
  userEntryYieldPerShare: Map<string, number>;
  realizedFeeByWallet: Map<string, number>;
  realizedYieldByWallet: Map<string, number>;
  accFeePerShare: number;
  accYieldPerShare: number;
  totalVolumeUsd: number;
  predictionFeesUsd: number;
  perpFeesUsd: number;
  comboCatalystFeesUsd: number;
  collateralYieldUsd: number;
  traderLossesCapturedUsd: number;
  traderPayoutsPaidUsd: number;
  cumulativeLpFeesUsd: number;
  cumulativeMakerRebatesUsd: number;
  cumulativeLvrSavedUsd: number;
  totalExternalInflowUsd: number;
  history: VaultHistoryPoint[];
  ledger: VaultLedgerEntry[];
}

function createInitialModeVaultPool(now = Date.now()): ModeVaultPool {
  return {
    totalAssetsUsd: 0,
    totalShares: 0,
    sharesByWallet: new Map(),
    principalByWallet: new Map(),
    userEntryFeePerShare: new Map(),
    userEntryYieldPerShare: new Map(),
    realizedFeeByWallet: new Map(),
    realizedYieldByWallet: new Map(),
    accFeePerShare: 0,
    accYieldPerShare: 0,
    totalVolumeUsd: 0,
    predictionFeesUsd: 0,
    perpFeesUsd: 0,
    comboCatalystFeesUsd: 0,
    collateralYieldUsd: 0,
    traderLossesCapturedUsd: 0,
    traderPayoutsPaidUsd: 0,
    cumulativeLpFeesUsd: 0,
    cumulativeMakerRebatesUsd: 0,
    cumulativeLvrSavedUsd: 0,
    totalExternalInflowUsd: 0,
    history: [
      {
        ts: now - 3600_000,
        tvlUsd: 0,
        cumulativeVolumeUsd: 0,
        cumulativeNetEarningsUsd: 0,
        sharePriceUsd: 1,
      },
      {
        ts: now,
        tvlUsd: 0,
        cumulativeVolumeUsd: 0,
        cumulativeNetEarningsUsd: 0,
        sharePriceUsd: 1,
      },
    ],
    ledger: [],
  };
}

export interface PersistedSnapshot {
  version: number;
  savedAtMs: number;
  paused: boolean;
  usedTxSigs: string[];
  wallets: WalletAccount[];
  positions: UserPositionState[];
  perpPositions: PerpPositionState[];
  restingOrders: RestingLimitOrder[];
  roundHistory: RoundHistoryItem[];
  privyDidBindings?: Array<[string, string]>;
  catalystPositions?: CatalystPositionState[];
  comboPositions?: ComboTicket[];
  subAccountCreditedLamports?: Array<[string, number]>;
  subAccountCreditedSplRaw?: Array<[string, string]>;
  moduleSnapshots?: Record<string, unknown>;
  demoVault: {
    totalAssetsUsd: number;
    totalShares: number;
    sharesByWallet: Array<[string, number]>;
    cumulativeLpFeesUsd: number;
    cumulativeMakerRebatesUsd: number;
    cumulativeLvrSavedUsd: number;
    totalExternalInflowUsd: number;
  };
  liveVault: {
    totalAssetsUsd: number;
    totalShares: number;
    sharesByWallet: Array<[string, number]>;
    cumulativeLpFeesUsd: number;
    cumulativeMakerRebatesUsd: number;
    cumulativeLvrSavedUsd: number;
    totalExternalInflowUsd: number;
  };
}

export class VoltEngine {
  private solana: SolanaBridge;
  private baseTakerFeeBps: number;
  private perpTakerFeeBps: number;
  private makerRebateShareBps: number;
  private collateralYieldApyBps: number;
  private persistPath: string | null;
  private neonStore: NeonStateStore | null = null;
  private persistDirty = false;
  private paused = false;

  private rounds: Map<string, ActiveRound> = new Map();
  private restingOrders: RestingLimitOrder[] = [];
  private recentFills: TradeFill[] = [];
  private roundHistory: RoundHistoryItem[] = [];
  private positions: UserPositionState[] = [];

  private perpMarkets: Map<PerpMarketState["marketId"], PerpMarketState> = new Map();
  private perpPositions: PerpPositionState[] = [];
  private catalystPositions: CatalystPositionState[] = [];
  private comboPositions: ComboTicket[] = [];
  private disputeStates: Map<string, RoundDisputeState> = new Map();
  private claimedInvalidRefundIds: Set<string> = new Set();
  public readonly commitments: MatchingCommitmentEngine = new MatchingCommitmentEngine();

  private wallets: Map<string, WalletAccount> = new Map();
  private usedTxSigs: Set<string> = new Set();
  private oracles: Record<AssetSymbol, OracleTick>;

  private demoVault: ModeVaultPool = createInitialModeVaultPool();

  private liveVault: ModeVaultPool = createInitialModeVaultPool();
  private subAccountCreditedLamports = new Map<string, number>();
  private subAccountCreditedSplRaw = new Map<string, bigint>();
  private externalLockedUsdProviders: Array<(mode: AccountMode) => number> = [];
  private privyDidToWallet = new Map<string, string>();
  private persistenceModules = new Map<
    string,
    { dump: () => unknown; load: (data: unknown) => void }
  >();
  private pendingModuleSnapshots: Record<string, unknown> = {};

  private lpBenchmarkSeries: LpBenchmarkPoint[] = [];
  private startedAtMs = Date.now();

  private tradeLimiter = new SlidingWindowLimiter(20, 60_000);
  private earlyExitLimiter = new SlidingWindowLimiter(10, 60_000);

  private loopTimer: NodeJS.Timeout | null = null;
  private mmTickCounter = 0;

  constructor(opts: {
    solana: SolanaBridge;
    initialOracles: Record<AssetSymbol, OracleTick>;
    baseTakerFeeBps: number;
    perpTakerFeeBps?: number;
    makerRebateShareBps: number;
    collateralYieldApyBps: number;
    persistPath?: string | null;
    neonStore?: NeonStateStore | null;
  }) {
    this.solana = opts.solana;
    this.oracles = opts.initialOracles;
    this.baseTakerFeeBps = opts.baseTakerFeeBps;
    this.perpTakerFeeBps = opts.perpTakerFeeBps ?? 2;
    this.makerRebateShareBps = opts.makerRebateShareBps;
    this.collateralYieldApyBps = opts.collateralYieldApyBps;
    this.neonStore = opts.neonStore ?? null;
    this.persistPath =
      opts.persistPath === undefined
        ? this.neonStore
          ? null
          : path.resolve(__dirname, "../../.data/voltz-state.json")
        : opts.persistPath;

    this.seedGenesisProtocolWallets();

    const now = Date.now();
    MARKET_CONFIGS.forEach((cfg, idx) => {
      const staggerMs = (idx * 37 * 1000) % Math.floor(cfg.durationSec * 650);
      this.openNewRound(cfg, 2100 + idx, now - staggerMs, now);
    });
    this.initPerpMarkets(now);
    this.loadPersistedState();
  }

  public setAdminPause(paused: boolean): void {
    this.paused = paused;
    logSecurityEvent("ADMIN_PAUSE_CHANGED", { paused });
    this.markDirty();
  }

  public isPaused(): boolean {
    return this.paused;
  }

  private assertNotPaused(): void {
    if (this.paused) {
      throw new HttpStatusError(503, "Protocol trading is temporarily paused by administrator");
    }
  }

  private assertOracleHealthy(sym: AssetSymbol): OracleTick {
    const tick = this.oracles[sym];
    if (!tick || !Number.isFinite(tick.price) || tick.price <= 0) {
      throw new HttpStatusError(503, `Oracle unavailable for ${sym}`);
    }
    if (tick.stale) {
      logSecurityEvent("ORACLE_STALE_PAUSE", { sym, updatedAtMs: tick.updatedAtMs });
      throw new HttpStatusError(503, `Oracle stale for ${sym} — trading paused until fresh tick`);
    }
    if (tick.divergent) {
      logSecurityEvent("ORACLE_DIVERGENCE_PAUSE", { sym, price: tick.price });
      throw new HttpStatusError(503, `Cross-exchange oracle divergence >1.5% on ${sym} — paused`);
    }
    return tick;
  }

  private getVault(mode: AccountMode): ModeVaultPool {
    return mode === "DEMO" ? this.demoVault : this.liveVault;
  }

  private syncAccountActiveBalance(acc: WalletAccount): void {
    acc.demoBalanceUsd = round6(Math.max(0, acc.demoBalanceUsd));
    acc.liveBalanceUsd = round6(Math.max(0, acc.liveBalanceUsd));
    acc.balanceUsd = acc.activeMode === "DEMO" ? acc.demoBalanceUsd : acc.liveBalanceUsd;
  }

  private debitAccount(acc: WalletAccount, mode: AccountMode, amountUsd: number): void {
    const amt = round6(amountUsd);
    if (amt < 0 || !Number.isFinite(amt)) throw new Error("Invalid debit amount");
    if (mode === "DEMO") {
      if (!acc.demoUnlocked) {
        throw new HttpStatusError(
          402,
          "Demo Mode is locked — send 2.5 Devnet SOL to unlock $2,500 counterpart demo funds, or switch to Real Devnet mode."
        );
      }
      if (acc.demoBalanceUsd + 1e-6 < amt) {
        throw new Error(
          `Insufficient Demo balance ($${acc.demoBalanceUsd.toFixed(2)} available, $${amt.toFixed(2)} required).`
        );
      }
      acc.demoBalanceUsd = round6(Math.max(0, acc.demoBalanceUsd - amt));
    } else {
      if (acc.liveBalanceUsd + 1e-6 < amt) {
        throw new Error(
          `Insufficient Real Devnet balance ($${acc.liveBalanceUsd.toFixed(2)} available). Deposit Devnet SOL collateral first!`
        );
      }
      acc.liveBalanceUsd = round6(Math.max(0, acc.liveBalanceUsd - amt));
    }
    this.syncAccountActiveBalance(acc);
  }

  private creditAccount(acc: WalletAccount, mode: AccountMode, amountUsd: number): void {
    const amt = round6(amountUsd);
    if (!Number.isFinite(amt) || amt <= 0) return;
    if (mode === "DEMO") {
      acc.demoBalanceUsd = round6(acc.demoBalanceUsd + amt);
    } else {
      acc.liveBalanceUsd = round6(acc.liveBalanceUsd + amt);
    }
    this.syncAccountActiveBalance(acc);
  }

  public registerExternalLockedUsdProvider(fn: (mode: AccountMode) => number): void {
    this.externalLockedUsdProviders.push(fn);
  }

  public adjustExternalInflow(mode: AccountMode, deltaUsd: number): void {
    const vault = this.getVault(mode);
    vault.totalExternalInflowUsd = round6(vault.totalExternalInflowUsd + deltaUsd);
  }

  /**
   * Checks strict conservation of value in both `DEMO` and `DEVNET_LIVE` pools:
   * `sum(balances) + sum(openPredMargins) + sum(openPerpMargins) + sum(lockedLimitMargins) + vault.totalAssetsUsd === vault.totalExternalInflowUsd`
   */
  public verifyAccountingInvariant(mode: AccountMode): {
    ok: boolean;
    totalActualUsd: number;
    expectedUsd: number;
    driftUsd: number;
  } {
    const vault = this.getVault(mode);
    let walletBalances = 0;
    for (const w of this.wallets.values()) {
      walletBalances += mode === "DEMO" ? w.demoBalanceUsd : w.liveBalanceUsd;
    }
    let openPredMargins = 0;
    for (const p of this.positions) {
      if (!p.settled && p.mode === mode) openPredMargins += p.marginUsd;
    }
    let openPerpMargins = 0;
    for (const pp of this.perpPositions) {
      if (!pp.closed && pp.mode === mode) openPerpMargins += pp.marginUsd;
    }
    let lockedLimitMargins = 0;
    for (const ord of this.restingOrders) {
      if (ord.mode === mode) lockedLimitMargins += ord.remainingLockedMarginUsd;
    }
    let openCatalystMargins = 0;
    for (const cp of this.catalystPositions) {
      if (cp.status === "OPEN" && cp.mode === mode) openCatalystMargins += cp.collateralUsd;
    }
    let openComboMargins = 0;
    for (const cb of this.comboPositions) {
      if (cb.status === "OPEN" && cb.mode === mode) openComboMargins += cb.stakeUsd;
    }

    const externalLockedUsd = this.externalLockedUsdProviders.reduce(
      (s, fn) => s + fn(mode),
      0
    );

    const totalActualUsd = round6(
      walletBalances +
        openPredMargins +
        openPerpMargins +
        lockedLimitMargins +
        openCatalystMargins +
        openComboMargins +
        externalLockedUsd +
        vault.totalAssetsUsd
    );
    const expectedUsd = round6(vault.totalExternalInflowUsd);
    const driftUsd = round6(Math.abs(totalActualUsd - expectedUsd));

    if (driftUsd > 1.0) {
      logSecurityEvent("ACCOUNTING_INVARIANT_BREACH", {
        mode,
        totalActualUsd,
        expectedUsd,
        driftUsd,
      });
      this.paused = true;
      return { ok: false, totalActualUsd, expectedUsd, driftUsd };
    }
    return { ok: true, totalActualUsd, expectedUsd, driftUsd };
  }

  private seedGenesisProtocolWallets(): void {
    const now = Date.now();
    // Valid 32-byte base58 Solana protocol liquidity & genesis accounts (zero competitor brand names!)
    const genesis = [
      {
        w: "8PuxKTKCugqADTCEnPEMJzTP5Qmfs4CRGY61SUWXTEBr",
        code: "VOLTZ",
        pts: 18420,
        vol: 142500,
        mkr: 84200,
        streak: 7,
      },
      {
        w: "CpVtSGjYkY6nmBtnjjUM1EFLT8i2754xV5d8VBzJRfT7",
        code: "SPARK",
        pts: 12950,
        vol: 94800,
        mkr: 41200,
        streak: 5,
      },
      {
        w: "3WiDP5BK66fWvcxskPtvMrwMCHqWdcYDmMge6cwBLVVd",
        code: "SOLANA",
        pts: 9640,
        vol: 68400,
        mkr: 29500,
        streak: 4,
      },
    ];
    for (const g of genesis) {
      this.wallets.set(g.w, {
        wallet: g.w,
        emailOrSocial: null,
        activeMode: "DEVNET_LIVE",
        balanceUsd: 0,
        demoUnlocked: false,
        demoUnlockTxSig: null,
        demoBalanceUsd: 0,
        liveBalanceUsd: 0,
        totalRealDepositedUsd: 0,
        totalRealWithdrawnUsd: 0,
        faucetClaimedTotalUsd: 0,
        lastFaucetMs: 0,
        createdAtMs: now - 7 * 86_400_000,
        authenticated: true,
        sessionDelegate: null,
        sessionMaxSpendUsd: 0,
        sessionSpentUsd: 0,
        sessionValidUntilMs: 0,
        referralCodeUsed: null,
        referralBonusClaimed: true,
        ownReferralCode: g.code,
        predictPoints: g.pts,
        dailyPointsEarned: 0,
        dailyPointsResetMs: now,
        winStreak: g.streak,
        totalVolumeUsd: g.vol,
        makerVolumeUsd: g.mkr,
        makerRebatesEarnedUsd: 0,
        yieldEarnedUsd: 0,
        lastYieldCalcMs: now,
        lastLpDepositMs: 0,
      });
    }
  }

  /**
   * Creates or returns a cryptographically authenticated wallet account.
   * Starts with `$0.00` in both modes (`DEMO` unlocks $2,500 after 2.5 Devnet SOL payment;
   * `DEVNET_LIVE` credits exact Devnet SOL deposits).
   */
  public getOrCreateAuthenticatedWallet(
    wallet: string,
    emailOrSocial?: string
  ): WalletAccount {
    const clean = wallet.trim();
    if (!isValidSolanaPubkey(clean)) {
      throw new HttpStatusError(400, "Invalid Solana wallet public key");
    }
    let acc = this.wallets.get(clean);
    const now = Date.now();
    if (!acc) {
      if (this.wallets.size >= 50_000) {
        throw new HttpStatusError(503, "Maximum active wallet registry capacity reached");
      }
      // Ensure unique referral code
      const baseCode = `VOLTZ-${clean.slice(0, 6).toUpperCase()}`;
      acc = {
        wallet: clean,
        emailOrSocial: sanitizeOptionalEmail(emailOrSocial) ?? null,
        activeMode: "DEVNET_LIVE",
        balanceUsd: 0,
        demoUnlocked: false,
        demoUnlockTxSig: null,
        demoBalanceUsd: 0,
        liveBalanceUsd: 0,
        totalRealDepositedUsd: 0,
        totalRealWithdrawnUsd: 0,
        faucetClaimedTotalUsd: 0,
        lastFaucetMs: 0,
        createdAtMs: now,
        authenticated: true,
        sessionDelegate: null,
        sessionMaxSpendUsd: 0,
        sessionSpentUsd: 0,
        sessionValidUntilMs: 0,
        referralCodeUsed: null,
        referralBonusClaimed: false,
        ownReferralCode: baseCode,
        predictPoints: 0,
        dailyPointsEarned: 0,
        dailyPointsResetMs: now,
        winStreak: 0,
        totalVolumeUsd: 0,
        makerVolumeUsd: 0,
        makerRebatesEarnedUsd: 0,
        yieldEarnedUsd: 0,
        lastYieldCalcMs: now,
        lastLpDepositMs: 0,
      };
      this.wallets.set(clean, acc);
      this.markDirty();
    } else {
      acc.authenticated = true;
      const sanitizedEmail = sanitizeOptionalEmail(emailOrSocial);
      if (sanitizedEmail && !acc.emailOrSocial) {
        acc.emailOrSocial = sanitizedEmail;
        this.markDirty();
      }
    }
    this.syncAccountActiveBalance(acc);
    return acc;
  }

  private awardFeePoints(acc: WalletAccount, mode: AccountMode, feePaidUsd: number): void {
    // Only award leaderboard points in Real Devnet Live mode (or verified Demo after 10 min account age), strictly proportional to real fees paid
    if (feePaidUsd <= 0) return;
    const now = Date.now();
    if (now - acc.dailyPointsResetMs >= 86_400_000) {
      acc.dailyPointsEarned = 0;
      acc.dailyPointsResetMs = now;
    }
    if (mode === "DEMO" && now - acc.createdAtMs < 600_000) {
      return;
    }
    const rawPts = Math.max(1, Math.floor(feePaidUsd * 25));
    const allowed = Math.max(0, Math.min(rawPts, 5000 - acc.dailyPointsEarned));
    if (allowed > 0) {
      acc.predictPoints += allowed;
      acc.dailyPointsEarned += allowed;
    }
    if (acc.referralCodeUsed && !acc.referralBonusClaimed && acc.totalVolumeUsd >= 50) {
      acc.referralBonusClaimed = true;
      acc.predictPoints += 200;
    }
  }

  private enforceSessionGuard(acc: WalletAccount, auth: AuthSessionPayload | undefined, spendUsd: number): void {
    if (!auth) {
      throw new HttpStatusError(401, "Missing authentication session");
    }
    if (auth.wallet !== acc.wallet) {
      throw new HttpStatusError(403, "Authenticated wallet mismatch");
    }
    if (auth.kind === "delegate") {
      const now = Date.now();
      if (!acc.sessionDelegate || acc.sessionDelegate !== auth.delegate) {
        throw new HttpStatusError(403, "Session delegate is not authorized for this wallet");
      }
      if (now > acc.sessionValidUntilMs) {
        throw new HttpStatusError(401, "1-Click Session key has expired — please re-authorize");
      }
      if (acc.sessionSpentUsd + spendUsd > acc.sessionMaxSpendUsd) {
        throw new HttpStatusError(403, "Session key spend limit reached");
      }
      acc.sessionSpentUsd = round6(acc.sessionSpentUsd + spendUsd);
    }
  }

  public switchAccountMode(wallet: string, mode: AccountMode): WalletAccount {
    const acc = this.getOrCreateAuthenticatedWallet(wallet);
    if (mode !== "DEMO" && mode !== "DEVNET_LIVE") {
      throw new HttpStatusError(400, "Mode must be DEMO or DEVNET_LIVE");
    }
    if (mode === "DEMO" && !acc.demoUnlocked) {
      throw new HttpStatusError(
        402,
        "Demo Mode requires a one-time 2.5 Devnet SOL access transfer on Solana Devnet."
      );
    }
    acc.activeMode = mode;
    this.syncAccountActiveBalance(acc);
    this.markDirty();
    return acc;
  }

  /**
   * Unlocks Counterpart `DEMO` Mode after verifying a real `2.5 Devnet SOL` payment on Solana Devnet
   * (either via `unlock_demo_mode` PDA or confirmed transfer to Voltz treasury/escrow).
   */
  public async unlockDemoModeWithSol(params: {
    wallet: string;
    txSig?: string;
    emailOrSocial?: string;
  }): Promise<{ account: WalletAccount; explorerUrl: string | null }> {
    const acc = this.getOrCreateAuthenticatedWallet(params.wallet, params.emailOrSocial);
    if (acc.demoUnlocked) {
      acc.activeMode = "DEMO";
      this.syncAccountActiveBalance(acc);
      return {
        account: acc,
        explorerUrl: acc.demoUnlockTxSig
          ? `https://solscan.io/tx/${acc.demoUnlockTxSig}?cluster=${this.solana.cluster}`
          : null,
      };
    }

    // First check if `DemoAccessPass` PDA is already unlocked on-chain
    const hasPda = await this.solana.hasOnChainDemoPass(acc.wallet);
    let explorerUrl: string | null = null;

    if (!hasPda) {
      const cleanSig = (params.txSig || "").trim();
      if (!cleanSig) {
        throw new HttpStatusError(
          400,
          "Provide the Solana Devnet transaction signature for the 2.5 SOL Demo Access transfer."
        );
      }
      if (this.usedTxSigs.has(cleanSig)) {
        throw new HttpStatusError(409, "This transaction signature has already been redeemed.");
      }

      const check = await this.solana.verifyConfirmedSolPayment({
        txSig: cleanSig,
        expectedWallet: acc.wallet,
        minSol: 2.5,
        allowExternalSenderWithMemo: true,
      });
      if (!check.ok) {
        logSecurityEvent("DEMO_UNLOCK_FAILED", {
          wallet: acc.wallet,
          txSig: cleanSig,
          error: check.error,
        });
        throw new HttpStatusError(400, check.error || "2.5 Devnet SOL payment verification failed");
      }

      this.usedTxSigs.add(cleanSig);
      acc.demoUnlockTxSig = cleanSig;
      explorerUrl = check.explorerUrl;
    }

    acc.demoUnlocked = true;
    acc.activeMode = "DEMO";
    const starterGrant = 2500;
    acc.demoBalanceUsd = round6(acc.demoBalanceUsd + starterGrant);
    this.demoVault.totalExternalInflowUsd = round6(
      this.demoVault.totalExternalInflowUsd + starterGrant
    );
    this.syncAccountActiveBalance(acc);
    this.markDirty();

    return { account: acc, explorerUrl };
  }

  /**
   * Credits `DEVNET_LIVE` balance after verifying a real confirmed Devnet SOL deposit on-chain.
   */
  public async depositRealDevnetSol(params: {
    wallet: string;
    txSig: string;
    emailOrSocial?: string;
  }): Promise<{ account: WalletAccount; creditedUsd: number; solDeposited: number; explorerUrl: string }> {
    this.assertNotPaused();
    const acc = this.getOrCreateAuthenticatedWallet(params.wallet, params.emailOrSocial);
    const cleanSig = (params.txSig || "").trim();
    if (!cleanSig) {
      throw new HttpStatusError(400, "Deposit transaction signature is required");
    }
    if (this.usedTxSigs.has(cleanSig)) {
      throw new HttpStatusError(409, "Deposit transaction signature already credited");
    }

    const solTick = this.assertOracleHealthy("SOL");
    const check = await this.solana.verifyConfirmedSolPayment({
      txSig: cleanSig,
      expectedWallet: acc.wallet,
      minSol: 0.01,
      allowExternalSenderWithMemo: true,
    });
    if (!check.ok) {
      throw new HttpStatusError(400, check.error || "Could not verify Devnet SOL deposit");
    }

    this.usedTxSigs.add(cleanSig);
    const solDeposited = check.lamportsReceived / LAMPORTS_PER_SOL;
    const creditedUsd = round6(solDeposited * solTick.price);

    acc.activeMode = "DEVNET_LIVE";
    acc.liveBalanceUsd = round6(acc.liveBalanceUsd + creditedUsd);
    acc.totalRealDepositedUsd = round6(acc.totalRealDepositedUsd + creditedUsd);
    this.liveVault.totalExternalInflowUsd = round6(
      this.liveVault.totalExternalInflowUsd + creditedUsd
    );
    this.syncAccountActiveBalance(acc);
    this.markDirty();

    return {
      account: acc,
      creditedUsd,
      solDeposited: round6(solDeposited),
      explorerUrl: check.explorerUrl,
    };
  }

  /**
   * Returns the user's unique deterministic seed-derived Solana Devnet deposit sub-account
   * along with live on-chain SOL & SPL token (USDC, vUSDC, NVDAx, TSLAx, AAPLx) balances.
   */
  public async getDepositSubAccountInfo(wallet: string): Promise<{
    wallet: string;
    subAccountAddress: string;
    seedLabel: string;
    onChainSol: number;
    creditedSol: number;
    uncreditedSol: number;
    splTokens: Array<{
      symbol: string;
      name: string;
      mint: string;
      ata: string;
      decimals: number;
      priceUsd: number;
      onChainUi: number;
      creditedUi: number;
      uncreditedUi: number;
      uncreditedUsd: number;
      isOfficialUsdc: boolean;
      mintableOnDevnet: boolean;
      targetVaultId?: string;
    }>;
    totalUncreditedUsd: number;
    demoUnlockFeeSol: number;
    demoUnlocked: boolean;
    explorerUrl: string;
  }> {
    const acc = this.getOrCreateAuthenticatedWallet(wallet);
    const derived = this.solana.deriveUserDepositSubAccount(acc.wallet);
    const [bal, splBalances] = await Promise.all([
      this.solana.getSubAccountBalanceLamports(acc.wallet),
      this.solana.getSubAccountSplBalances(acc.wallet),
    ]);
    const creditedLamports = this.subAccountCreditedLamports.get(acc.wallet) ?? 0;
    const uncreditedLamports = Math.max(0, bal.lamports - creditedLamports);
    const solSpot = this.oracles.SOL?.price || 75;
    const uncreditedSol = round6(uncreditedLamports / LAMPORTS_PER_SOL);

    let splUncreditedUsdTotal = 0;
    const splTokens = splBalances.map((sp) => {
      const key = `${acc.wallet}:${sp.mint}`;
      const onChainRaw = BigInt(sp.rawAmount || "0");
      const creditedRaw = this.subAccountCreditedSplRaw.get(key) ?? 0n;
      const uncreditedRaw = onChainRaw > creditedRaw ? onChainRaw - creditedRaw : 0n;
      const denom = 10 ** sp.decimals;
      const creditedUi = round6(Number(creditedRaw) / denom);
      const uncreditedUi = round6(Number(uncreditedRaw) / denom);
      const uncreditedUsd = round6(uncreditedUi * sp.priceUsd);
      splUncreditedUsdTotal = round6(splUncreditedUsdTotal + uncreditedUsd);
      return {
        symbol: sp.symbol,
        name: sp.name,
        mint: sp.mint,
        ata: sp.ata,
        decimals: sp.decimals,
        priceUsd: sp.priceUsd,
        onChainUi: round6(sp.uiAmount),
        creditedUi,
        uncreditedUi,
        uncreditedUsd,
        isOfficialUsdc: sp.isOfficialUsdc,
        mintableOnDevnet: sp.mintableOnDevnet,
        targetVaultId: sp.targetVaultId,
      };
    });

    const totalUncreditedUsd = round6(uncreditedSol * solSpot + splUncreditedUsdTotal);

    return {
      wallet: acc.wallet,
      subAccountAddress: derived.address,
      seedLabel: derived.seedLabel,
      onChainSol: round6(bal.sol),
      creditedSol: round6(creditedLamports / LAMPORTS_PER_SOL),
      uncreditedSol,
      splTokens,
      totalUncreditedUsd,
      demoUnlockFeeSol: 2.5,
      demoUnlocked: acc.demoUnlocked,
      explorerUrl: `https://solscan.io/account/${derived.address}?cluster=${this.solana.cluster}`,
    };
  }

  /**
   * Credits `DEVNET_LIVE` balance strictly by reading real on-chain SOL + SPL token
   * (`USDC`, `vUSDC`, `NVDAx`, `TSLAx`, `AAPLx`) balance deltas on the user's personal
   * seed-derived Solana Devnet deposit sub-account.
   */
  public async syncSubAccountDeposit(params: {
    wallet: string;
    emailOrSocial?: string;
  }): Promise<{
    account: WalletAccount;
    subAccountAddress: string;
    solDeposited: number;
    splCredited: Array<{ symbol: string; uiAmount: number; usdValue: number; mint: string }>;
    creditedUsd: number;
    totalSubAccountSol: number;
    explorerUrl: string;
  }> {
    this.assertNotPaused();
    const acc = this.getOrCreateAuthenticatedWallet(params.wallet, params.emailOrSocial);
    const solTick = this.assertOracleHealthy("SOL");
    const [bal, splBalances] = await Promise.all([
      this.solana.getSubAccountBalanceLamports(acc.wallet),
      this.solana.getSubAccountSplBalances(acc.wallet),
    ]);

    const creditedLamports = this.subAccountCreditedLamports.get(acc.wallet) ?? 0;
    const deltaLamports = bal.lamports - creditedLamports;
    let solDeposited = 0;
    let solCreditedUsd = 0;
    if (deltaLamports >= 10_000_000) {
      solDeposited = deltaLamports / LAMPORTS_PER_SOL;
      solCreditedUsd = round6(solDeposited * solTick.price);
    }

    const splCredited: Array<{ symbol: string; uiAmount: number; usdValue: number; mint: string }> = [];
    const pendingSplUpdates: Array<{ key: string; newRaw: bigint }> = [];
    let splCreditedUsd = 0;

    for (const sp of splBalances) {
      const key = `${acc.wallet}:${sp.mint}`;
      const onChainRaw = BigInt(sp.rawAmount || "0");
      const creditedRaw = this.subAccountCreditedSplRaw.get(key) ?? 0n;
      if (onChainRaw <= creditedRaw) continue;
      const deltaRaw = onChainRaw - creditedRaw;
      const uiDelta = round6(Number(deltaRaw) / 10 ** sp.decimals);
      const usdDelta = round6(uiDelta * sp.priceUsd);
      if (usdDelta >= 0.1) {
        splCreditedUsd = round6(splCreditedUsd + usdDelta);
        splCredited.push({
          symbol: sp.symbol,
          uiAmount: uiDelta,
          usdValue: usdDelta,
          mint: sp.mint,
        });
        pendingSplUpdates.push({ key, newRaw: onChainRaw });
      }
    }

    const totalCreditedUsd = round6(solCreditedUsd + splCreditedUsd);
    if (totalCreditedUsd < 0.1) {
      throw new HttpStatusError(
        400,
        `No new Devnet SOL, USDC, or SPL tokens detected in your sub-account (${bal.address.slice(0, 6)}..${bal.address.slice(-4)}). Send at least 0.01 SOL or $0.10 USDC/SPL first.`
      );
    }

    if (deltaLamports >= 10_000_000) {
      this.subAccountCreditedLamports.set(acc.wallet, bal.lamports);
    }
    for (const upd of pendingSplUpdates) {
      this.subAccountCreditedSplRaw.set(upd.key, upd.newRaw);
    }

    acc.activeMode = "DEVNET_LIVE";
    acc.liveBalanceUsd = round6(acc.liveBalanceUsd + totalCreditedUsd);
    acc.totalRealDepositedUsd = round6(acc.totalRealDepositedUsd + totalCreditedUsd);
    this.liveVault.totalExternalInflowUsd = round6(
      this.liveVault.totalExternalInflowUsd + totalCreditedUsd
    );
    this.syncAccountActiveBalance(acc);
    this.markDirty();

    return {
      account: acc,
      subAccountAddress: bal.address,
      solDeposited: round6(solDeposited),
      splCredited,
      creditedUsd: totalCreditedUsd,
      totalSubAccountSol: round6(bal.sol),
      explorerUrl: `https://solscan.io/account/${bal.address}?cluster=${this.solana.cluster}`,
    };
  }

  /**
   * Unlocks `DEMO` mode by verifying >= 2.5 uncredited Devnet SOL in the user's seed-derived sub-account.
   */
  public async syncSubAccountDemoUnlock(params: {
    wallet: string;
    emailOrSocial?: string;
  }): Promise<{ account: WalletAccount; subAccountAddress: string; explorerUrl: string }> {
    this.assertNotPaused();
    const acc = this.getOrCreateAuthenticatedWallet(params.wallet, params.emailOrSocial);
    const bal = await this.solana.getSubAccountBalanceLamports(acc.wallet);
    const explorerUrl = `https://solscan.io/account/${bal.address}?cluster=${this.solana.cluster}`;

    if (acc.demoUnlocked) {
      acc.activeMode = "DEMO";
      this.syncAccountActiveBalance(acc);
      return { account: acc, subAccountAddress: bal.address, explorerUrl };
    }

    const creditedLamports = this.subAccountCreditedLamports.get(acc.wallet) ?? 0;
    const availableLamports = bal.lamports - creditedLamports;
    const requiredLamports = Math.round(2.5 * LAMPORTS_PER_SOL);
    if (availableLamports < requiredLamports) {
      throw new HttpStatusError(
        400,
        `Need 2.500 uncredited Devnet SOL in your sub-account (${(availableLamports / LAMPORTS_PER_SOL).toFixed(3)} SOL available).`
      );
    }

    this.subAccountCreditedLamports.set(acc.wallet, creditedLamports + requiredLamports);
    acc.demoUnlocked = true;
    acc.demoUnlockTxSig = `subaccount:${bal.address.slice(0, 12)}`;
    acc.activeMode = "DEMO";
    acc.demoBalanceUsd = round6(acc.demoBalanceUsd + 2500);
    this.demoVault.totalExternalInflowUsd = round6(this.demoVault.totalExternalInflowUsd + 2500);
    this.syncAccountActiveBalance(acc);
    this.markDirty();

    return { account: acc, subAccountAddress: bal.address, explorerUrl };
  }

  /**
   * Withdraws `DEVNET_LIVE` balance back to the user's Solana Devnet wallet in real SOL.
   */
  public async withdrawRealDevnetSol(params: {
    wallet: string;
    amountUsd: number;
    auth?: AuthSessionPayload;
  }): Promise<{ account: WalletAccount; withdrawnUsd: number; solSent: number; txSig: string; explorerUrl: string }> {
    this.assertNotPaused();
    if (params.auth?.kind === "delegate") {
      throw new HttpStatusError(403, "Withdrawals require owner wallet authentication, not a session key");
    }
    const acc = this.getOrCreateAuthenticatedWallet(params.wallet);
    const amountUsd = round6(assertFinitePositive(params.amountUsd, "amountUsd", 2, 50_000));
    if (acc.liveBalanceUsd + 1e-6 < amountUsd) {
      throw new HttpStatusError(
        400,
        `Insufficient Real Devnet unlocked balance ($${acc.liveBalanceUsd.toFixed(2)} available)`
      );
    }

    const solTick = this.assertOracleHealthy("SOL");
    const solToSend = amountUsd / solTick.price;
    const lamports = Math.floor(solToSend * LAMPORTS_PER_SOL);
    if (lamports < 1_000_000) {
      throw new HttpStatusError(400, "Withdrawal amount is below 0.001 SOL minimum");
    }

    // Optimistic lock before async RPC call, with full rollback if RPC fails
    acc.liveBalanceUsd = round6(acc.liveBalanceUsd - amountUsd);
    this.liveVault.totalExternalInflowUsd = round6(
      this.liveVault.totalExternalInflowUsd - amountUsd
    );
    this.syncAccountActiveBalance(acc);

    try {
      const res = await this.solana.payoutRealDevnetSol({
        recipientWallet: acc.wallet,
        lamports,
      });
      acc.totalRealWithdrawnUsd = round6(acc.totalRealWithdrawnUsd + amountUsd);
      this.markDirty();
      return {
        account: acc,
        withdrawnUsd: amountUsd,
        solSent: round6(lamports / LAMPORTS_PER_SOL),
        txSig: res.txSig,
        explorerUrl: res.explorerUrl,
      };
    } catch (err) {
      // Roll back debit atomically
      acc.liveBalanceUsd = round6(acc.liveBalanceUsd + amountUsd);
      this.liveVault.totalExternalInflowUsd = round6(
        this.liveVault.totalExternalInflowUsd + amountUsd
      );
      this.syncAccountActiveBalance(acc);
      throw new HttpStatusError(502, (err as Error).message);
    }
  }

  private initPerpMarkets(now: number): void {
    const defs: Array<{
      id: PerpMarketState["marketId"];
      sym: AssetSymbol;
      title: string;
    }> = [
      { id: "SOL-PERP", sym: "SOL", title: "Solana Perpetual" },
      { id: "BTC-PERP", sym: "BTC", title: "Bitcoin Perpetual" },
      { id: "ETH-PERP", sym: "ETH", title: "Ethereum Perpetual" },
    ];

    for (const d of defs) {
      const tick = this.oracles[d.sym];
      const history = Array.from({ length: 40 }, (_, i) => ({
        ts: now - (40 - i) * 2000,
        price: tick.price,
      }));
      this.perpMarkets.set(d.id, {
        marketId: d.id,
        symbol: d.sym,
        title: d.title,
        markPrice: tick.price,
        indexPrice: tick.price,
        change24hPct: tick.change24hPct,
        fundingRateHourlyPct: 0,
        openInterestLongUsd: 0,
        openInterestShortUsd: 0,
        volume24hUsd: 0,
        maxLeverage: 50,
        takerFeeBps: this.perpTakerFeeBps,
        makerFeeBps: 0,
        priceHistory: history,
        orderbook: this.buildPerpOrderbook(tick.price, d.sym),
      });
    }
  }

  private buildPerpOrderbook(mid: number, sym: AssetSymbol) {
    const stepPct = sym === "BTC" ? 0.00015 : 0.0003;
    const baseUsd = sym === "BTC" ? 48000 : sym === "ETH" ? 28000 : 18000;
    const asks = [];
    const bids = [];
    for (let i = 1; i <= 7; i++) {
      const askP = mid * (1 + i * stepPct);
      const bidP = mid * (1 - i * stepPct);
      const askUsd = baseUsd * (0.7 + (i % 3) * 0.45);
      const bidUsd = baseUsd * (0.75 + ((i + 1) % 3) * 0.42);
      asks.push({
        price: Number(askP.toFixed(mid < 10 ? 4 : 2)),
        sizeAsset: Number((askUsd / askP).toFixed(mid > 1000 ? 3 : 2)),
        totalUsd: Math.round(askUsd),
      });
      bids.push({
        price: Number(bidP.toFixed(mid < 10 ? 4 : 2)),
        sizeAsset: Number((bidUsd / bidP).toFixed(mid > 1000 ? 3 : 2)),
        totalUsd: Math.round(bidUsd),
      });
    }
    return { asks: asks.reverse(), bids };
  }

  public onOracleUpdate(ticks: Record<AssetSymbol, OracleTick>): void {
    this.oracles = ticks;
    const now = Date.now();

    // 1. Update all 9 Prediction Markets (BTC/ETH/SOL x 5m/15m/1h)
    for (const round of this.rounds.values()) {
      const spot = ticks[round.config.symbol].price;
      const secsRem = Math.max(0, (round.expiryMs - now) / 1000);
      const vol = PYTH_FEEDS[round.config.symbol].vol;

      round.lEff = computeDynamicLiquidity(round.l0, now, round.startMs, round.expiryMs);
      round.fairYesProb = computeFairBinaryProbability(spot, round.strikePrice, secsRem, vol);
      round.yesPrice = impliedYesPrice(round.xYes, round.yNo, round.lEff);
      round.noPrice = Math.max(0.01, Math.min(0.99, 1 - round.yesPrice));

      round.chartHistory.push({
        ts: now,
        spot,
        yesProb: round.yesPrice,
        lEff: round.lEff,
      });
      if (round.chartHistory.length > 90) round.chartHistory.shift();
    }

    // 2. Check Leveraged Prediction Position Liquidations (exact vault credit on liquidation!)
    for (const pos of this.positions) {
      if (pos.settled) continue;
      const heldSec = Math.max(0, (now - pos.openedAtMs) / 1000);
      // Display-only estimate of open position collateral yield; paid once at settlement from vault
      pos.accruedYieldUsd = round6(
        pos.marginUsd * (this.collateralYieldApyBps / 10000) * (heldSec / (365.25 * 86400))
      );

      if (pos.leverage > 1 && pos.liqSharePrice !== null) {
        const r = this.rounds.get(pos.seriesId);
        if (r && r.roundNumber === pos.roundNumber) {
          const curShare = pos.side === "YES" ? r.yesPrice : r.noPrice;
          if (curShare <= pos.liqSharePrice) {
            pos.settled = true;
            pos.closeReason = "LIQUIDATED";
            pos.payoutUsd = 0;
            pos.pnlUsd = -pos.marginUsd;
            const vault = this.getVault(pos.mode);
            vault.totalAssetsUsd = round6(vault.totalAssetsUsd + pos.marginUsd);
            this.recordVaultSettlementDelta(vault, pos.marginUsd, 0, `${pos.seriesId} liq`, now);
            r.openInterestContracts = Math.max(0, r.openInterestContracts - pos.shares);
            this.markDirty();
          }
        }
      }
    }

    // 3. Update 3 Perpetual Markets (basis clamped to +-0.5%, liquidations strictly on Oracle Index Price!)
    for (const pm of this.perpMarkets.values()) {
      const tick = ticks[pm.symbol];
      const totalOi = pm.openInterestLongUsd + pm.openInterestShortUsd;
      const rawBasis =
        totalOi > 10_000
          ? ((pm.openInterestLongUsd - pm.openInterestShortUsd) / totalOi) * 0.0008
          : 0;
      const clampedBasis = Math.max(-0.005, Math.min(0.005, rawBasis));
      pm.indexPrice = tick.price;
      pm.markPrice = round6(tick.price * (1 + clampedBasis));
      pm.change24hPct = tick.change24hPct;
      pm.fundingRateHourlyPct = Number((clampedBasis * 25).toFixed(4));
      pm.priceHistory.push({ ts: now, price: pm.markPrice });
      if (pm.priceHistory.length > 90) pm.priceHistory.shift();
      pm.orderbook = this.buildPerpOrderbook(pm.markPrice, pm.symbol);
    }

    // 4. Perp PnL, Funding, TP/SL & Index-Price Liquidation with Bad-Debt Vault Insurance
    for (const pp of this.perpPositions) {
      if (pp.closed) continue;
      const pm = this.perpMarkets.get(pp.marketId);
      if (!pm) continue;
      pp.markPrice = pm.markPrice;

      // Evaluate PnL and liquidations against manipulation-resistant Oracle Index Price
      const refPrice = pm.indexPrice;
      const priceDiff =
        pp.side === "LONG" ? refPrice - pp.entryPrice : pp.entryPrice - refPrice;
      const rawPnl = (priceDiff / pp.entryPrice) * pp.notionalUsd;
      const hrsHeld = Math.max(0, (now - pp.openedAtMs) / 3_600_000);
      const fundingSign = pp.side === "LONG" ? 1 : -1;
      pp.fundingAccruedUsd = round6(
        pp.notionalUsd * (pm.fundingRateHourlyPct / 100) * hrsHeld * fundingSign
      );
      pp.unrealizedPnlUsd = round6(rawPnl - pp.fundingAccruedUsd);
      pp.roePct = Number(((pp.unrealizedPnlUsd / Math.max(0.01, pp.marginUsd)) * 100).toFixed(2));

      const hitLiq =
        (pp.side === "LONG" && refPrice <= pp.liquidationPrice) ||
        (pp.side === "SHORT" && refPrice >= pp.liquidationPrice);

      if (hitLiq) {
        const liqFee = round6(pp.notionalUsd * 0.005);
        const netAfterGap = rawPnl - pp.fundingAccruedUsd - liqFee;
        const badDebt = Math.max(0, -netAfterGap - pp.marginUsd);

        pp.closed = true;
        pp.closeReason = "LIQUIDATED";
        pp.realizedPnlUsd = -pp.marginUsd;
        pp.payoutUsd = 0;

        if (pp.side === "LONG") {
          pm.openInterestLongUsd = Math.max(0, pm.openInterestLongUsd - pp.notionalUsd);
        } else {
          pm.openInterestShortUsd = Math.max(0, pm.openInterestShortUsd - pp.notionalUsd);
        }

        // Vault absorbs margin minus any gap bad-debt
        const vault = this.getVault(pp.mode);
        vault.totalAssetsUsd = round6(
          Math.max(0, vault.totalAssetsUsd + pp.marginUsd - badDebt)
        );
        vault.cumulativeLpFeesUsd = round6(vault.cumulativeLpFeesUsd + liqFee);
        this.recordVaultSettlementDelta(
          vault,
          pp.marginUsd,
          badDebt,
          `${pp.marketId} liq`,
          now
        );
        this.markDirty();
        continue;
      }

      if (pp.tpPrice !== null) {
        const hitTp =
          (pp.side === "LONG" && refPrice >= pp.tpPrice) ||
          (pp.side === "SHORT" && refPrice <= pp.tpPrice);
        if (hitTp) {
          this.settlePerpClose(pp, "TP");
          continue;
        }
      }
      if (pp.slPrice !== null) {
        const hitSl =
          (pp.side === "LONG" && refPrice <= pp.slPrice) ||
          (pp.side === "SHORT" && refPrice >= pp.slPrice);
        if (hitSl) {
          this.settlePerpClose(pp, "SL");
        }
      }
    }
  }

  public startLifecycleLoop(onBroadcast: () => void): void {
    this.loopTimer = setInterval(() => {
      this.tickLifecycle(onBroadcast);
    }, 1000);
  }

  public stop(): void {
    if (this.loopTimer) clearInterval(this.loopTimer);
    this.flushPersistedStateSync();
  }

  private tickLifecycle(onBroadcast: () => void): void {
    const now = Date.now();
    this.mmTickCounter++;

    // 1. Settle expired rounds SYNCHRONOUSLY first (eliminating async Solana race condition P2-5!)
    for (const cfg of MARKET_CONFIGS) {
      const round = this.rounds.get(cfg.seriesId);
      if (round && now >= round.expiryMs) {
        this.resolveAndRollRoundSync(round, now);
      }
    }

    // 2. Accrue idle-balance yield & 4.5% LP Vault USDC reserve yield once per second on timer
    this.accrueIdleYieldTick(now);
    this.accrueVaultCollateralYield("DEVNET_LIVE", 1, now);
    this.accrueVaultCollateralYield("DEMO", 1, now);

    // 3. Autonomous MM quote alignment (rebalances AMM odds toward fair probability without fabricating vault inflows)
    if (this.mmTickCounter % 3 === 0) {
      this.rebalanceAmmQuotesTowardFairValue(now);
    }

    // 4. Periodically sync keeper oracle on-chain, seal 2h commitments, prune >15d raw orders & benchmark telemetry
    if (this.mmTickCounter % 30 === 0) {
      void this.solana.syncKeeperOracleOnChain(
        this.oracles.SOL.price,
        this.oracles.BTC.price,
        this.oracles.ETH.price
      );
      const newlySealed = this.commitments.sealCompletedBatches(now);
      for (const batch of newlySealed) {
        void this.solana
          .publishBatchCommitmentOnChain({
            batchId: batch.batchId,
            merkleRootHex: batch.merkleRoot,
            matchCount: batch.matchCount,
            totalVolumeUsd: batch.totalVolumeUsd,
            windowStartSec: Math.floor(batch.windowStartMs / 1000),
            windowEndSec: Math.floor(batch.windowEndMs / 1000),
          })
          .then((res) => {
            if (res.txSig) this.commitments.setOnChainTxSig(batch.batchId, res.txSig);
          });
      }
      this.commitments.pruneExpiredRawOrders(now);
    }

    if (this.mmTickCounter % 10 === 0) {
      const fees = this.liveVault.cumulativeLpFeesUsd + this.demoVault.cumulativeLpFeesUsd;
      const lvr = this.liveVault.cumulativeLvrSavedUsd + this.demoVault.cumulativeLvrSavedUsd;
      this.lpBenchmarkSeries.push({
        ts: now,
        pmAmmCumulativePnlUsd: round6(fees - lvr * 0.12),
        naiveCpmmCumulativePnlUsd: round6(fees * 0.35 - lvr * 1.12),
        cumulativeLvrSavedUsd: round6(lvr),
      });
      if (this.lpBenchmarkSeries.length > 40) this.lpBenchmarkSeries.shift();
    }

    // 5. Continuous invariant check on both pools
    this.verifyAccountingInvariant("DEMO");
    this.verifyAccountingInvariant("DEVNET_LIVE");

    if (this.persistDirty && this.mmTickCounter % 3 === 0) {
      this.flushPersistedStateSync();
    }

    onBroadcast();
  }

  private accrueIdleYieldTick(now: number): void {
    const ratePerSec = this.collateralYieldApyBps / 10000 / (365.25 * 86400);
    for (const acc of this.wallets.values()) {
      const dtSec = Math.min(5, Math.max(0, (now - acc.lastYieldCalcMs) / 1000));
      acc.lastYieldCalcMs = now;
      if (dtSec <= 0) continue;

      if (acc.demoUnlocked && acc.demoBalanceUsd > 1 && this.demoVault.totalAssetsUsd > 10_000) {
        const yDemo = round6(acc.demoBalanceUsd * ratePerSec * dtSec);
        if (yDemo > 0 && this.demoVault.totalAssetsUsd - yDemo > 10_000) {
          acc.demoBalanceUsd = round6(acc.demoBalanceUsd + yDemo);
          this.demoVault.totalAssetsUsd = round6(this.demoVault.totalAssetsUsd - yDemo);
          if (acc.activeMode === "DEMO") acc.yieldEarnedUsd = round6(acc.yieldEarnedUsd + yDemo);
        }
      }

      if (acc.liveBalanceUsd > 1 && this.liveVault.totalAssetsUsd > 10_000) {
        const yLive = round6(acc.liveBalanceUsd * ratePerSec * dtSec);
        if (yLive > 0 && this.liveVault.totalAssetsUsd - yLive > 10_000) {
          acc.liveBalanceUsd = round6(acc.liveBalanceUsd + yLive);
          this.liveVault.totalAssetsUsd = round6(this.liveVault.totalAssetsUsd - yLive);
          acc.yieldEarnedUsd = round6(acc.yieldEarnedUsd + yLive);
        }
      }
      this.syncAccountActiveBalance(acc);
    }
  }

  private openNewRound(
    cfg: MarketConfig,
    roundNumber: number,
    startMs: number,
    nowMs: number
  ): ActiveRound {
    const spot = this.oracles[cfg.symbol].price;
    const eq = initialEquilibriumReserve(cfg.initialL0);
    const expiryMs = startMs + cfg.durationSec * 1000;
    const lEff = computeDynamicLiquidity(cfg.initialL0, nowMs, startMs, expiryMs);

    const history: PricePoint[] = [
      { ts: nowMs - 1000, spot, yesProb: 0.5, lEff },
      { ts: nowMs, spot, yesProb: 0.5, lEff },
    ];

    const round: ActiveRound = {
      seriesId: cfg.seriesId,
      config: cfg,
      roundNumber,
      strikePrice: spot,
      startMs,
      expiryMs,
      l0: cfg.initialL0,
      lEff,
      xYes: eq,
      yNo: eq,
      yesPrice: 0.5,
      noPrice: 0.5,
      fairYesProb: 0.5,
      volumeUsd: 0,
      openInterestContracts: 0,
      feesCollectedUsd: 0,
      makerRebatesUsd: 0,
      lvrSavedUsd: 0,
      netVaultPnlThisRoundUsd: 0,
      openTxSig: null,
      openExplorerUrl: null,
      chartHistory: history,
    };
    this.rounds.set(cfg.seriesId, round);

    void this.solana
      .submitOnChainRoundProof({
        action: "OPEN_ROUND",
        seriesId: cfg.seriesId,
        roundNumber,
        strikePrice: spot,
        durationSec: cfg.durationSec,
      })
      .then((res) => {
        if (res.txSig) {
          round.openTxSig = res.txSig;
          round.openExplorerUrl = res.explorerUrl;
        }
      });

    return round;
  }

  /**
   * Synchronous round settlement + 5-tick TWAP oracle resolution; submits on-chain proof in background.
   */
  private resolveAndRollRoundSync(round: ActiveRound, nowMs: number): void {
    const tick = this.oracles[round.config.symbol];
    // If oracle has been stale > 60s, void round and refund exact original margins!
    const oracleDead = nowMs - tick.updatedAtMs > 60_000;
    const settlementPrice = tick.twap5Price || tick.price;
    const outcome: "YES" | "NO" = settlementPrice >= round.strikePrice ? "YES" : "NO";

    const histItem: RoundHistoryItem = {
      seriesId: round.seriesId,
      roundNumber: round.roundNumber,
      strikePrice: round.strikePrice,
      settlementPrice,
      outcome,
      volumeUsd: round.volumeUsd,
      lvrSavedUsd: round.lvrSavedUsd,
      resolvedAt: nowMs,
      txSig: null,
      explorerUrl: null,
    };
    this.roundHistory.unshift(histItem);
    if (this.roundHistory.length > 30) this.roundHistory.pop();

    // Refund remaining locked margin on unfilled resting limit orders
    this.restingOrders = this.restingOrders.filter((ord) => {
      if (ord.seriesId === round.seriesId && ord.roundNumber === round.roundNumber) {
        const acc = this.wallets.get(ord.wallet);
        if (acc && ord.remainingLockedMarginUsd > 0) {
          this.creditAccount(acc, ord.mode, ord.remainingLockedMarginUsd);
        }
        ord.remainingLockedMarginUsd = 0;
        return false;
      }
      return true;
    });

    // Open next round immediately so zero trades can ever hit an expired round
    const nextRound = this.openNewRound(round.config, round.roundNumber + 1, nowMs, nowMs);

    // Settle all open positions in this round with exact vault conservation
    for (const pos of this.positions) {
      if (
        pos.seriesId === round.seriesId &&
        pos.roundNumber === round.roundNumber &&
        !pos.settled
      ) {
        const acc = this.wallets.get(pos.wallet);
        const vault = this.getVault(pos.mode);

        if (oracleDead) {
          pos.settled = true;
          pos.closeReason = "RESOLVED";
          pos.payoutUsd = pos.marginUsd;
          pos.pnlUsd = 0;
          if (acc) this.creditAccount(acc, pos.mode, pos.marginUsd);
          continue;
        }

        const won = pos.side === outcome;
        const borrowedUsd = round6(pos.notionalUsd - pos.marginUsd);
        const grossWin = won ? pos.shares * 1.0 : 0;
        const netSettlement = won ? Math.max(0, grossWin - borrowedUsd) : 0;

        // Open-margin yield funded strictly from vault if solvent
        const heldSec = Math.max(0, (nowMs - pos.openedAtMs) / 1000);
        const rawYield = round6(
          pos.marginUsd * (this.collateralYieldApyBps / 10000) * (heldSec / (365.25 * 86400))
        );
        const reserveFloor = vault.totalAssetsUsd > 1000 ? 1000 : 0;
        const maxVaultPayout = Math.max(0, vault.totalAssetsUsd - reserveFloor + pos.marginUsd);
        const payoutUsd = round6(Math.min(maxVaultPayout, netSettlement + rawYield));

        pos.settled = true;
        pos.closeReason = "RESOLVED";
        pos.outcome = outcome;
        pos.payoutUsd = payoutUsd;
        pos.pnlUsd = round6(payoutUsd - pos.marginUsd);
        pos.accruedYieldUsd = rawYield;

        // Vault conservation: `vault += (pos.marginUsd - payoutUsd)`
        vault.totalAssetsUsd = round6(vault.totalAssetsUsd + (pos.marginUsd - payoutUsd));
        this.recordVaultSettlementDelta(
          vault,
          pos.marginUsd,
          payoutUsd,
          `${round.seriesId} #${round.roundNumber} settle`,
          nowMs
        );

        if (acc) {
          acc.yieldEarnedUsd = round6(acc.yieldEarnedUsd + rawYield);
          this.creditAccount(acc, pos.mode, payoutUsd);

          if (won) {
            acc.winStreak += 1;
            // Safe auto-roll: max 3 consecutive rolls, requires active valid session
            const hasActiveSession =
              Boolean(acc.sessionDelegate) && nowMs <= acc.sessionValidUntilMs;
            if (
              pos.autoRoll &&
              pos.autoRollCount < 3 &&
              hasActiveSession &&
              payoutUsd >= 5
            ) {
              try {
                const rolled = this.executeTrade({
                  wallet: pos.wallet,
                  seriesId: nextRound.seriesId,
                  side: pos.side,
                  marginUsd: round6(Math.min(payoutUsd * 0.9, pos.marginUsd * 1.5)),
                  leverage: pos.leverage,
                  orderType: "MARKET",
                  autoRoll: true,
                  autoRollCount: pos.autoRollCount + 1,
                  modeOverride: pos.mode,
                  auth: { wallet: pos.wallet, kind: "owner", iat: nowMs, exp: nowMs + 60_000 },
                });
                void rolled;
              } catch {
                // Payout remains safely in wallet
              }
            }
          } else {
            acc.winStreak = 0;
          }
        }
      }
    }

    this.markDirty();

    // Submit on-chain settlement proof asynchronously in background
    void this.solana
      .submitOnChainRoundProof({
        action: "RESOLVE_ROUND",
        seriesId: round.seriesId,
        roundNumber: round.roundNumber,
        strikePrice: round.strikePrice,
        settlementPrice,
        details: `Outcome=${outcome}`,
      })
      .then((proof) => {
        if (proof.txSig) {
          histItem.txSig = proof.txSig;
          histItem.explorerUrl = proof.explorerUrl;
        }
      });
  }

  private rebalanceAmmQuotesTowardFairValue(nowMs: number): void {
    const candidates = Array.from(this.rounds.values());
    const round = candidates[this.mmTickCounter % candidates.length];
    if (!round) return;
    const secsLeft = (round.expiryMs - nowMs) / 1000;
    if (secsLeft < 15) return;

    const edge = round.fairYesProb - round.yesPrice;
    if (Math.abs(edge) < 0.015) return;

    const sideYes = edge > 0;
    const contracts = round6(Math.min(120, Math.abs(edge) * round.lEff * 0.08));
    if (contracts < 5) return;

    const quote = quotePmAmmBuy(
      round.xYes,
      round.yNo,
      round.lEff,
      round.l0,
      sideYes,
      contracts
    );
    round.xYes = quote.newXYes;
    round.yNo = quote.newYNo;
    round.yesPrice = quote.yesPriceAfter;
    round.noPrice = 1 - round.yesPrice;
  }

  private createPredictionPosition(params: {
    mode: AccountMode;
    wallet: string;
    round: ActiveRound;
    side: "YES" | "NO";
    contracts: number;
    execPrice: number;
    marginUsd: number;
    notionalUsd: number;
    leverage: number;
    feeUsd: number;
    autoRoll: boolean;
    autoRollCount?: number;
    nowMs: number;
  }): UserPositionState {
    const liqSharePrice =
      params.leverage <= 1
        ? null
        : Math.max(0.01, round6(params.execPrice * (1 - 0.88 / params.leverage)));

    const pos: UserPositionState = {
      id: crypto.randomUUID(),
      mode: params.mode,
      wallet: params.wallet,
      seriesId: params.round.seriesId,
      roundNumber: params.round.roundNumber,
      strikePrice: params.round.strikePrice,
      side: params.side,
      shares: round6(params.contracts),
      entrySharePrice: round6(params.execPrice),
      marginUsd: round6(params.marginUsd),
      notionalUsd: round6(params.notionalUsd),
      leverage: params.leverage,
      liqSharePrice,
      feesPaidUsd: round6(params.feeUsd),
      autoRoll: params.autoRoll,
      autoRollCount: params.autoRollCount ?? 0,
      openedAtMs: params.nowMs,
      accruedYieldUsd: 0,
      settled: false,
    };
    this.positions.unshift(pos);
    return pos;
  }

  private recordFill(
    fill: Omit<TradeFill, "id" | "txSig" | "explorerUrl"> & {
      txSig?: string | null;
      explorerUrl?: string | null;
    }
  ): TradeFill {
    const item: TradeFill = {
      id: crypto.randomUUID(),
      txSig: fill.txSig ?? null,
      explorerUrl: fill.explorerUrl ?? null,
      ...fill,
    };
    this.recentFills.unshift(item);
    if (this.recentFills.length > 60) this.recentFills.pop();
    this.commitments.recordMatch({
      matchId: item.id,
      seriesId: item.seriesId,
      roundNumber: item.roundNumber,
      wallet: item.wallet,
      side: item.side,
      orderType: item.orderType,
      contractsE6: Math.round(item.contracts * 1_000_000),
      execPriceE6: Math.round(item.execPrice * 1_000_000),
      notionalE6: Math.round(item.notionalUsd * 1_000_000),
      feeE6: Math.round(item.feeUsd * 1_000_000),
      tsMs: item.ts,
    });
    return item;
  }

  /**
   * Hardened Hybrid FIFO CLOB + Exact Gaussian `pm-AMM` Execution for 5m / 15m / 1h Prediction Markets.
   */
  public executeTrade(params: {
    wallet: string;
    emailOrSocial?: string;
    seriesId: string;
    side: "YES" | "NO";
    marginUsd: number;
    leverage?: number;
    orderType: "MARKET" | "LIMIT";
    limitPrice?: number;
    autoRoll: boolean;
    autoRollCount?: number;
    modeOverride?: AccountMode;
    clientTxSig?: string;
    auth?: AuthSessionPayload;
  }) {
    this.assertNotPaused();
    const round = this.rounds.get(params.seriesId);
    if (!round) throw new HttpStatusError(404, "Market series not found");

    const now = Date.now();
    const secsLeft = (round.expiryMs - now) / 1000;
    if (secsLeft <= round.config.entryCutoffSec) {
      throw new HttpStatusError(
        400,
        `New orders close ${round.config.entryCutoffSec}s before expiry to prevent latency sniping — next window opens shortly!`
      );
    }

    const oracleTick = this.assertOracleHealthy(round.config.symbol);

    const marginUsd = round6(assertFinitePositive(params.marginUsd, "marginUsd", 1, 50_000));
    const rawLev = Number(params.leverage ?? 1);
    if (!Number.isInteger(rawLev) || rawLev < 1 || rawLev > round.config.maxLeverage) {
      throw new HttpStatusError(
        400,
        `Leverage must be an integer between 1x and ${round.config.maxLeverage}x`
      );
    }
    const leverage = rawLev;

    const acc = this.getOrCreateAuthenticatedWallet(params.wallet, params.emailOrSocial);
    if (!this.tradeLimiter.check(acc.wallet, now)) {
      throw new HttpStatusError(429, "Trade rate limit exceeded (max 20 orders/min)");
    }

    const mode: AccountMode = params.modeOverride ?? acc.activeMode;
    const vault = this.getVault(mode);
    const riskPoolFloor = Math.max(vault.totalAssetsUsd, 250_000);
    const maxOrderNotional = mode === "DEVNET_LIVE" ? Math.min(25_000, riskPoolFloor * 0.05) : 25_000;
    const targetNotionalUsd = round6(marginUsd * leverage);
    if (targetNotionalUsd > maxOrderNotional) {
      throw new HttpStatusError(
        400,
        `Order notional ($${targetNotionalUsd}) exceeds vault risk cap ($${maxOrderNotional.toFixed(0)})`
      );
    }

    const currentSidePrice = params.side === "YES" ? round.yesPrice : round.noPrice;

    // 1. Resting Maker Limit Order (0% Fee)
    if (params.orderType === "LIMIT") {
      const limitPrice = round6(
        assertFinitePositive(params.limitPrice ?? currentSidePrice - 0.02, "limitPrice", 0.02, 0.98)
      );
      if (limitPrice < currentSidePrice) {
        this.enforceSessionGuard(acc, params.auth, marginUsd);
        this.debitAccount(acc, mode, marginUsd);

        const contracts = round6(targetNotionalUsd / limitPrice);
        const resting: RestingLimitOrder = {
          id: crypto.randomUUID(),
          mode,
          seriesId: round.seriesId,
          roundNumber: round.roundNumber,
          wallet: acc.wallet,
          side: params.side,
          limitPrice,
          contracts,
          remainingContracts: contracts,
          leverage,
          lockedMarginUsd: marginUsd,
          remainingLockedMarginUsd: marginUsd,
          autoRoll: params.autoRoll,
          createdAt: now,
        };
        this.restingOrders.push(resting);
        this.markDirty();
        return {
          status: "RESTING_MAKER_LIMIT",
          restingOrder: resting,
          account: acc,
        };
      }
    }

    // 2. Preview CLOB + Exact AMM Fill BEFORE mutating balances (atomic execution!)
    const oppositeSide: "YES" | "NO" = params.side === "YES" ? "NO" : "YES";
    let remainingNotional = targetNotionalUsd;
    let clobMatchedContracts = 0;
    let clobCostUsd = 0;

    const matchingMakers = this.restingOrders
      .filter(
        (o) =>
          o.mode === mode &&
          o.seriesId === round.seriesId &&
          o.roundNumber === round.roundNumber &&
          o.side === oppositeSide &&
          o.wallet !== acc.wallet &&
          o.remainingContracts > 0.001 &&
          1 - o.limitPrice <= currentSidePrice + 0.02
      )
      .sort((a, b) => b.limitPrice - a.limitPrice || a.createdAt - b.createdAt);

    const plannedMakerFills: Array<{
      maker: RestingLimitOrder;
      matchedContracts: number;
      takerChunkUsd: number;
      makerMarginChunkUsd: number;
    }> = [];

    for (const maker of matchingMakers) {
      if (remainingNotional <= 0.0001) break;
      const impliedFillPrice = round6(Math.max(0.01, 1 - maker.limitPrice));
      const maxTakeContracts = remainingNotional / impliedFillPrice;
      const matched = round6(Math.min(maker.remainingContracts, maxTakeContracts));
      if (matched <= 0) continue;

      const frac = Math.min(1, matched / Math.max(1e-9, maker.remainingContracts));
      const makerMarginChunkUsd = round6(maker.remainingLockedMarginUsd * frac);
      const takerChunkUsd = round6(matched * impliedFillPrice);

      plannedMakerFills.push({
        maker,
        matchedContracts: matched,
        takerChunkUsd,
        makerMarginChunkUsd,
      });

      remainingNotional = round6(Math.max(0, remainingNotional - takerChunkUsd));
      clobMatchedContracts = round6(clobMatchedContracts + matched);
      clobCostUsd = round6(clobCostUsd + takerChunkUsd);
    }

    let ammQuote: ReturnType<typeof solvePmAmmBuyForNotional> | null = null;
    if (remainingNotional > 0.0001) {
      ammQuote = solvePmAmmBuyForNotional(
        round.xYes,
        round.yNo,
        round.lEff,
        round.l0,
        params.side === "YES",
        remainingNotional
      );
    }

    const ammContracts = ammQuote ? ammQuote.contracts : 0;
    const ammCostUsd = ammQuote ? ammQuote.rawCostUsd : 0;
    const lvrSaved = ammQuote ? ammQuote.lvrSavedVsCpmmUsd : 0;

    const totalContracts = round6(clobMatchedContracts + ammContracts);
    const totalNotionalExec = round6(clobCostUsd + ammCostUsd);
    if (totalContracts <= 0 || !Number.isFinite(totalContracts)) {
      throw new HttpStatusError(400, "Order size too small to execute");
    }
    const avgExecPrice = round6(totalNotionalExec / totalContracts);

    const fee = computeTradeFee({
      contracts: totalContracts,
      execPrice: avgExecPrice,
      baseTakerFeeBps: this.baseTakerFeeBps,
      makerRebateShareBps: this.makerRebateShareBps,
      isMaker: false,
      hasReferral: Boolean(acc.referralCodeUsed),
      pythConfBps: oracleTick.confBps,
      secsToExpiry: secsLeft,
      windowDurationSec: round.config.durationSec,
    });

    // Refund any tiny dust notional difference so exact margin corresponds to executed notional
    const actualMarginUsed = round6(Math.min(marginUsd, totalNotionalExec / leverage));
    const totalUpfront = round6(actualMarginUsed + fee.totalFeeUsd);

    this.enforceSessionGuard(acc, params.auth, totalUpfront);
    // Atomic debit of margin + taker fee (throws if insufficient before any pool/CLOB state mutates!)
    this.debitAccount(acc, mode, totalUpfront);

    // 3. Apply CLOB fills & Maker Rebates (strictly funded out of `fee.totalFeeUsd`, NEVER printed!)
    let totalMakerRebatePaidUsd = 0;
    const maxRebatePoolUsd = fee.makerRebateUsd;

    for (const item of plannedMakerFills) {
      const { maker, matchedContracts, takerChunkUsd, makerMarginChunkUsd } = item;
      maker.remainingContracts = round6(Math.max(0, maker.remainingContracts - matchedContracts));
      maker.remainingLockedMarginUsd = round6(
        Math.max(0, maker.remainingLockedMarginUsd - makerMarginChunkUsd)
      );

      const shareOfClob = clobCostUsd > 0 ? takerChunkUsd / clobCostUsd : 0;
      const rebateUsd = round6(
        Math.min(
          maxRebatePoolUsd - totalMakerRebatePaidUsd,
          maxRebatePoolUsd * shareOfClob * (clobCostUsd / Math.max(0.01, totalNotionalExec))
        )
      );

      const makerNotional = round6(matchedContracts * maker.limitPrice);
      const makerAcc = this.wallets.get(maker.wallet);
      if (makerAcc) {
        if (rebateUsd > 0) {
          this.creditAccount(makerAcc, mode, rebateUsd);
          totalMakerRebatePaidUsd = round6(totalMakerRebatePaidUsd + rebateUsd);
          makerAcc.makerRebatesEarnedUsd = round6(makerAcc.makerRebatesEarnedUsd + rebateUsd);
        }
        makerAcc.makerVolumeUsd = round6(makerAcc.makerVolumeUsd + makerNotional);
        makerAcc.totalVolumeUsd = round6(makerAcc.totalVolumeUsd + makerNotional);
      }

      this.createPredictionPosition({
        mode,
        wallet: maker.wallet,
        round,
        side: maker.side,
        contracts: matchedContracts,
        execPrice: maker.limitPrice,
        marginUsd: makerMarginChunkUsd,
        notionalUsd: makerNotional,
        leverage: maker.leverage,
        feeUsd: 0,
        autoRoll: maker.autoRoll,
        nowMs: now,
      });
    }

    // Refund any tiny remaining locked margin on fully-depleted resting orders
    this.restingOrders = this.restingOrders.filter((o) => {
      if (o.remainingContracts <= 0.001) {
        if (o.remainingLockedMarginUsd > 0) {
          const mAcc = this.wallets.get(o.wallet);
          if (mAcc) this.creditAccount(mAcc, o.mode, o.remainingLockedMarginUsd);
          o.remainingLockedMarginUsd = 0;
        }
        return false;
      }
      return true;
    });

    // 4. Apply AMM reserve update
    if (ammQuote) {
      round.xYes = ammQuote.newXYes;
      round.yNo = ammQuote.newYNo;
      round.yesPrice = ammQuote.yesPriceAfter;
      round.noPrice = 1 - round.yesPrice;
    }

    // 5. Exact fee conservation: `lpRetainedFee = fee.totalFeeUsd - totalMakerRebatePaidUsd`
    const lpRetainedFeeUsd = round6(Math.max(0, fee.totalFeeUsd - totalMakerRebatePaidUsd));
    vault.totalAssetsUsd = round6(vault.totalAssetsUsd + lpRetainedFeeUsd);
    vault.cumulativeLpFeesUsd = round6(vault.cumulativeLpFeesUsd + lpRetainedFeeUsd);
    vault.cumulativeMakerRebatesUsd = round6(
      vault.cumulativeMakerRebatesUsd + totalMakerRebatePaidUsd
    );
    vault.cumulativeLvrSavedUsd = round6(vault.cumulativeLvrSavedUsd + lvrSaved);
    this.recordVaultFeeInflow(
      vault,
      "PREDICTION",
      lpRetainedFeeUsd,
      totalNotionalExec,
      totalMakerRebatePaidUsd,
      `${round.seriesId} ${params.side}`,
      now
    );

    acc.totalVolumeUsd = round6(acc.totalVolumeUsd + totalNotionalExec);
    this.awardFeePoints(acc, mode, fee.totalFeeUsd);

    round.volumeUsd = round6(round.volumeUsd + totalNotionalExec);
    round.openInterestContracts = round6(round.openInterestContracts + totalContracts);
    round.feesCollectedUsd = round6(round.feesCollectedUsd + fee.totalFeeUsd);
    round.makerRebatesUsd = round6(round.makerRebatesUsd + totalMakerRebatePaidUsd);
    round.lvrSavedUsd = round6(round.lvrSavedUsd + lvrSaved);

    const position = this.createPredictionPosition({
      mode,
      wallet: acc.wallet,
      round,
      side: params.side,
      contracts: totalContracts,
      execPrice: avgExecPrice,
      marginUsd: actualMarginUsed,
      notionalUsd: totalNotionalExec,
      leverage,
      feeUsd: fee.totalFeeUsd,
      autoRoll: params.autoRoll,
      autoRollCount: params.autoRollCount ?? 0,
      nowMs: now,
    });

    const fill = this.recordFill({
      mode,
      seriesId: round.seriesId,
      roundNumber: round.roundNumber,
      wallet: acc.wallet,
      traderLabel: `${acc.wallet.slice(0, 4)}..${acc.wallet.slice(-4)}`,
      side: params.side,
      orderType: clobMatchedContracts > 0 ? "CLOB_MATCH" : "MARKET_TAKER",
      leverage,
      contracts: totalContracts,
      execPrice: avgExecPrice,
      notionalUsd: totalNotionalExec,
      feeUsd: fee.totalFeeUsd,
      makerRebateUsd: totalMakerRebatePaidUsd,
      feeMode: "voltz",
      yesPriceAfter: round.yesPrice,
      lEffAtFill: round.lEff,
      txSig: params.clientTxSig ?? null,
      explorerUrl: params.clientTxSig
        ? `https://solscan.io/tx/${params.clientTxSig}?cluster=${this.solana.cluster}`
        : null,
      ts: now,
    });

    this.markDirty();
    return {
      status: "FILLED",
      fill,
      position,
      account: acc,
      clobMatchedContracts,
    };
  }

  /**
   * Arb-Proof Early Exit (`P0-4`):
   * - 5s minimum hold guard
   * - 15s pre-expiry gamma freeze
   * - Liquidation check before exit
   * - Symmetric reverse `pm-AMM` sell swap (`quotePmAmmSell`) with reserve update
   * - Oracle fair-probability cap (`min(ammSellPrice, fairSideProb - 0.01)`)
   * - Full taker exit fee (`min(p, 1-p)`, no discount)
   * - Exact leveraged debt subtraction & LP vault conservation + 3% round exposure cap
   */
  public closePredictionPositionEarly(
    wallet: string,
    positionId: string,
    auth?: AuthSessionPayload
  ) {
    this.assertNotPaused();
    const pos = this.positions.find(
      (p) => p.id === positionId && p.wallet === wallet && !p.settled
    );
    if (!pos) throw new HttpStatusError(404, "Active prediction position not found");

    const acc = this.getOrCreateAuthenticatedWallet(wallet);
    if (auth) this.enforceSessionGuard(acc, auth, 0);

    const now = Date.now();
    if (now - pos.openedAtMs < 5000) {
      throw new HttpStatusError(
        400,
        "Minimum 5-second hold required before early cash-out to prevent round-trip arbitrage"
      );
    }

    const round = this.rounds.get(pos.seriesId);
    if (!round || round.roundNumber !== pos.roundNumber) {
      throw new HttpStatusError(400, "Market round has already closed");
    }

    const secsRemaining = (round.expiryMs - now) / 1000;
    if (secsRemaining <= 15) {
      throw new HttpStatusError(
        400,
        "Early exits are frozen in the final 15 seconds before oracle settlement"
      );
    }

    if (!this.earlyExitLimiter.check(acc.wallet, now)) {
      throw new HttpStatusError(429, "Early exit rate limit reached (max 10 exits/minute)");
    }

    const oracleTick = this.assertOracleHealthy(round.config.symbol);
    const vault = this.getVault(pos.mode);

    // Re-check live liquidation before allowing early exit (closes race condition!)
    const curMarkShare = pos.side === "YES" ? round.yesPrice : round.noPrice;
    if (pos.leverage > 1 && pos.liqSharePrice !== null && curMarkShare <= pos.liqSharePrice) {
      pos.settled = true;
      pos.closeReason = "LIQUIDATED";
      pos.payoutUsd = 0;
      pos.pnlUsd = -pos.marginUsd;
      vault.totalAssetsUsd = round6(vault.totalAssetsUsd + pos.marginUsd);
      round.openInterestContracts = Math.max(0, round.openInterestContracts - pos.shares);
      this.markDirty();
      throw new HttpStatusError(400, "Position crossed liquidation threshold and was liquidated");
    }

    // Refresh fair probability from latest spot before pricing exit
    const liveFairYes = computeFairBinaryProbability(
      oracleTick.price,
      round.strikePrice,
      secsRemaining,
      PYTH_FEEDS[round.config.symbol].vol
    );
    round.fairYesProb = liveFairYes;
    const fairSideProb = pos.side === "YES" ? liveFairYes : 1 - liveFairYes;

    // Symmetric reverse Gaussian swap
    const sellQuote = quotePmAmmSell(
      round.xYes,
      round.yNo,
      round.lEff,
      pos.side === "YES",
      pos.shares
    );

    // Conservative oracle cap: never pay above `fairSideProb - 0.01`
    const cappedExitPrice = round6(
      Math.max(0.01, Math.min(sellQuote.execSharePrice, fairSideProb - 0.01))
    );
    const grossProceedsUsd = round6(pos.shares * cappedExitPrice);

    const exitFee = computeTradeFee({
      contracts: pos.shares,
      execPrice: cappedExitPrice,
      baseTakerFeeBps: this.baseTakerFeeBps,
      makerRebateShareBps: this.makerRebateShareBps,
      isMaker: false,
      hasReferral: false,
      pythConfBps: oracleTick.confBps,
      secsToExpiry: secsRemaining,
      windowDurationSec: round.config.durationSec,
    });

    const borrowedUsd = round6(pos.notionalUsd - pos.marginUsd);
    const payoutUsd = round6(
      Math.max(0, grossProceedsUsd - borrowedUsd - exitFee.totalFeeUsd)
    );
    const netProfitFromVaultUsd = round6(payoutUsd - pos.marginUsd);

    // 3% per-round LP vault exposure guard
    const earlyRiskFloor = Math.max(vault.totalAssetsUsd, 250_000);
    if (netProfitFromVaultUsd > 0) {
      if (
        round.netVaultPnlThisRoundUsd - netProfitFromVaultUsd <
        -earlyRiskFloor * 0.03
      ) {
        throw new HttpStatusError(
          400,
          "Per-round early-exit vault risk cap (3% TVL) reached — hold position to oracle settlement"
        );
      }
      if (vault.totalAssetsUsd > 1000 && vault.totalAssetsUsd - netProfitFromVaultUsd < 1000) {
        throw new HttpStatusError(503, "Insufficient free LP vault liquidity for early exit");
      }
      if (vault.totalAssetsUsd <= 1000 && netProfitFromVaultUsd > vault.totalAssetsUsd) {
        throw new HttpStatusError(503, "Insufficient free LP vault liquidity for early exit");
      }
    }

    // Commit symmetric reserve impact & exact vault conservation (`vault += pos.marginUsd - payoutUsd`)
    round.xYes = sellQuote.newXYes;
    round.yNo = sellQuote.newYNo;
    round.yesPrice = sellQuote.yesPriceAfter;
    round.noPrice = 1 - round.yesPrice;
    round.openInterestContracts = round6(Math.max(0, round.openInterestContracts - pos.shares));
    round.feesCollectedUsd = round6(round.feesCollectedUsd + exitFee.totalFeeUsd);
    round.netVaultPnlThisRoundUsd = round6(
      round.netVaultPnlThisRoundUsd + (pos.marginUsd - payoutUsd)
    );

    vault.totalAssetsUsd = round6(vault.totalAssetsUsd + (pos.marginUsd - payoutUsd));
    vault.cumulativeLpFeesUsd = round6(vault.cumulativeLpFeesUsd + exitFee.totalFeeUsd);
    this.recordVaultFeeInflow(
      vault,
      "PREDICTION",
      exitFee.totalFeeUsd,
      grossProceedsUsd,
      0,
      `${round.seriesId} early exit fee`,
      now
    );
    this.recordVaultSettlementDelta(
      vault,
      pos.marginUsd,
      round6(payoutUsd + exitFee.totalFeeUsd),
      `${round.seriesId} early exit`,
      now
    );

    pos.settled = true;
    pos.closeReason = "EARLY_EXIT";
    pos.payoutUsd = payoutUsd;
    pos.pnlUsd = round6(payoutUsd - pos.marginUsd);

    this.creditAccount(acc, pos.mode, payoutUsd);

    this.recordFill({
      mode: pos.mode,
      seriesId: round.seriesId,
      roundNumber: round.roundNumber,
      wallet,
      traderLabel: `${wallet.slice(0, 4)}..${wallet.slice(-4)}`,
      side: pos.side,
      orderType: "EARLY_EXIT",
      leverage: pos.leverage,
      contracts: pos.shares,
      execPrice: cappedExitPrice,
      notionalUsd: grossProceedsUsd,
      feeUsd: exitFee.totalFeeUsd,
      makerRebateUsd: 0,
      feeMode: "voltz",
      yesPriceAfter: round.yesPrice,
      lEffAtFill: round.lEff,
      ts: now,
    });

    this.markDirty();
    return { position: pos, account: acc, payoutUsd, execPrice: cappedExitPrice };
  }

  // ==================== HARDENED PERPETUAL FUTURES ENGINE ====================
  public openPerpPosition(params: {
    wallet: string;
    emailOrSocial?: string;
    marketId: "SOL-PERP" | "ETH-PERP" | "BTC-PERP";
    side: "LONG" | "SHORT";
    marginUsd: number;
    leverage: number;
    tpPrice?: number | null;
    slPrice?: number | null;
    auth?: AuthSessionPayload;
  }) {
    this.assertNotPaused();
    const pm = this.perpMarkets.get(params.marketId);
    if (!pm) throw new HttpStatusError(404, "Perp market not found");

    const tick = this.assertOracleHealthy(pm.symbol);
    const marginUsd = round6(assertFinitePositive(params.marginUsd, "marginUsd", 5, 50_000));
    const leverage = Number(params.leverage);
    if (!Number.isInteger(leverage) || leverage < 1 || leverage > pm.maxLeverage) {
      throw new HttpStatusError(400, `Leverage must be an integer between 1x and ${pm.maxLeverage}x`);
    }

    const notionalUsd = round6(marginUsd * leverage);
    // Tiered max leverage by notional (`P1-2`)
    if (notionalUsd > 50_000 && leverage > 10) {
      throw new HttpStatusError(400, "Max leverage is 10x for positions above $50,000 notional");
    }
    if (notionalUsd > 5_000 && leverage > 20) {
      throw new HttpStatusError(400, "Max leverage is 20x for positions above $5,000 notional");
    }

    const acc = this.getOrCreateAuthenticatedWallet(params.wallet, params.emailOrSocial);
    const now = Date.now();
    if (!this.tradeLimiter.check(acc.wallet, now)) {
      throw new HttpStatusError(429, "Trade rate limit exceeded (max 20 orders/min)");
    }

    const mode = acc.activeMode;
    const vault = this.getVault(mode);

    // Per-wallet & per-market OI caps (`P1-1`)
    const walletOpenNotional = this.perpPositions
      .filter((p) => !p.closed && p.wallet === acc.wallet && p.mode === mode)
      .reduce((s, p) => s + p.notionalUsd, 0);
    const perpRiskFloor = Math.max(vault.totalAssetsUsd, 250_000);
    const maxWalletNotional = perpRiskFloor * 0.05;
    if (walletOpenNotional + notionalUsd > maxWalletNotional) {
      throw new HttpStatusError(
        400,
        `Wallet open perp notional exceeds 5% vault cap ($${maxWalletNotional.toFixed(0)})`
      );
    }

    const nextLongOi =
      pm.openInterestLongUsd + (params.side === "LONG" ? notionalUsd : 0);
    const nextShortOi =
      pm.openInterestShortUsd + (params.side === "SHORT" ? notionalUsd : 0);
    const nextTotalOi = nextLongOi + nextShortOi;
    if (nextTotalOi > Math.min(5_000_000, perpRiskFloor * 5)) {
      throw new HttpStatusError(400, "Market open interest cap reached");
    }
    if (nextTotalOi > 25_000) {
      const sideShare = (params.side === "LONG" ? nextLongOi : nextShortOi) / nextTotalOi;
      if (sideShare > 0.7) {
        throw new HttpStatusError(
          400,
          "Order rejected: would push market Open Interest skew above 70/30 safety threshold"
        );
      }
    }

    // Uncapped depth-linear entry slippage (`P1-2`)
    const depthUsd = pm.symbol === "BTC" ? 12_000_000 : pm.symbol === "ETH" ? 8_000_000 : 5_000_000;
    const impactPct = notionalUsd / depthUsd;
    const entryPrice = round6(
      params.side === "LONG"
        ? tick.price * (1 + impactPct)
        : tick.price * Math.max(0.05, 1 - impactPct)
    );
    const sizeAsset = round6(notionalUsd / entryPrice);

    // 2.5% maintenance margin liquidation formula (`P1-2`)
    const liqMove = Math.max(0.008, 1 / leverage - 0.025);
    const liquidationPrice = round6(
      params.side === "LONG"
        ? entryPrice * (1 - liqMove)
        : entryPrice * (1 + liqMove)
    );

    // Strict TP / SL side validation (`P1-3` & Acceptance Test #5!)
    let tpPrice: number | null = null;
    let slPrice: number | null = null;
    if (params.tpPrice !== undefined && params.tpPrice !== null && String(params.tpPrice) !== "") {
      tpPrice = round6(assertFinitePositive(params.tpPrice, "tpPrice", 0.0001, 10_000_000));
      if (params.side === "LONG" && tpPrice <= entryPrice) {
        throw new HttpStatusError(
          400,
          `Invalid Take-Profit ($${tpPrice}): Long TP must be strictly above entry price ($${entryPrice.toFixed(2)})`
        );
      }
      if (params.side === "SHORT" && tpPrice >= entryPrice) {
        throw new HttpStatusError(
          400,
          `Invalid Take-Profit ($${tpPrice}): Short TP must be strictly below entry price ($${entryPrice.toFixed(2)})`
        );
      }
    }
    if (params.slPrice !== undefined && params.slPrice !== null && String(params.slPrice) !== "") {
      slPrice = round6(assertFinitePositive(params.slPrice, "slPrice", 0.0001, 10_000_000));
      if (params.side === "LONG") {
        if (slPrice >= entryPrice || slPrice <= liquidationPrice) {
          throw new HttpStatusError(
            400,
            `Invalid Stop-Loss ($${slPrice}): Long SL must be below entry ($${entryPrice.toFixed(2)}) and above liquidation ($${liquidationPrice.toFixed(2)})`
          );
        }
      } else {
        if (slPrice <= entryPrice || slPrice >= liquidationPrice) {
          throw new HttpStatusError(
            400,
            `Invalid Stop-Loss ($${slPrice}): Short SL must be above entry ($${entryPrice.toFixed(2)}) and below liquidation ($${liquidationPrice.toFixed(2)})`
          );
        }
      }
    }

    const feeUsd = round6(notionalUsd * (pm.takerFeeBps / 10000));
    const totalUpfront = round6(marginUsd + feeUsd);

    if (params.auth) this.enforceSessionGuard(acc, params.auth, totalUpfront);
    this.debitAccount(acc, mode, totalUpfront);

    acc.totalVolumeUsd = round6(acc.totalVolumeUsd + notionalUsd);
    this.awardFeePoints(acc, mode, feeUsd);

    if (params.side === "LONG") {
      pm.openInterestLongUsd = round6(pm.openInterestLongUsd + notionalUsd);
    } else {
      pm.openInterestShortUsd = round6(pm.openInterestShortUsd + notionalUsd);
    }
    pm.volume24hUsd = round6(pm.volume24hUsd + notionalUsd);

    vault.totalAssetsUsd = round6(vault.totalAssetsUsd + feeUsd);
    vault.cumulativeLpFeesUsd = round6(vault.cumulativeLpFeesUsd + feeUsd);
    this.recordVaultFeeInflow(
      vault,
      "PERP",
      feeUsd,
      notionalUsd,
      0,
      `${pm.marketId} ${params.side} open`,
      now
    );

    const perpPos: PerpPositionState = {
      id: crypto.randomUUID(),
      mode,
      wallet: acc.wallet,
      marketId: pm.marketId,
      symbol: pm.symbol,
      side: params.side,
      marginUsd,
      leverage,
      notionalUsd,
      sizeAsset,
      entryPrice,
      markPrice: pm.markPrice,
      liquidationPrice,
      tpPrice,
      slPrice,
      unrealizedPnlUsd: 0,
      roePct: 0,
      fundingAccruedUsd: 0,
      feesPaidUsd: feeUsd,
      openedAtMs: now,
      closed: false,
    };

    this.perpPositions.unshift(perpPos);
    this.markDirty();
    return { perpPosition: perpPos, account: acc };
  }

  private settlePerpClose(
    pp: PerpPositionState,
    reason: "MANUAL" | "TP" | "SL"
  ): { payoutUsd: number; account: WalletAccount } {
    const pm = this.perpMarkets.get(pp.marketId)!;
    const vault = this.getVault(pp.mode);
    const refPrice = pm.indexPrice;

    const depthUsd = pm.symbol === "BTC" ? 12_000_000 : pm.symbol === "ETH" ? 8_000_000 : 5_000_000;
    const impactPct = pp.notionalUsd / depthUsd;
    const execExitPrice =
      pp.side === "LONG" ? refPrice * (1 - impactPct) : refPrice * (1 + impactPct);

    const diff =
      pp.side === "LONG" ? execExitPrice - pp.entryPrice : pp.entryPrice - execExitPrice;
    const rawPnl = (diff / pp.entryPrice) * pp.notionalUsd;
    const closeFee = round6(pp.notionalUsd * (pm.takerFeeBps / 10000));
    const netPnl = round6(rawPnl - pp.fundingAccruedUsd - closeFee);
    const perpReserveFloor = vault.totalAssetsUsd > 1000 ? 1000 : 0;
    const maxSolvencyPayout = Math.max(0, vault.totalAssetsUsd - perpReserveFloor + pp.marginUsd);
    const payoutUsd = round6(Math.min(maxSolvencyPayout, Math.max(0, pp.marginUsd + netPnl)));

    pp.closed = true;
    pp.closeReason = reason;
    pp.realizedPnlUsd = round6(payoutUsd - pp.marginUsd);
    pp.payoutUsd = payoutUsd;

    if (pp.side === "LONG") {
      pm.openInterestLongUsd = round6(Math.max(0, pm.openInterestLongUsd - pp.notionalUsd));
    } else {
      pm.openInterestShortUsd = round6(Math.max(0, pm.openInterestShortUsd - pp.notionalUsd));
    }

    // Exact vault conservation (`vault += pp.marginUsd - payoutUsd`)
    vault.totalAssetsUsd = round6(vault.totalAssetsUsd + (pp.marginUsd - payoutUsd));
    vault.cumulativeLpFeesUsd = round6(vault.cumulativeLpFeesUsd + closeFee);
    this.recordVaultFeeInflow(
      vault,
      "PERP",
      closeFee,
      pp.notionalUsd,
      0,
      `${pp.marketId} close fee`
    );
    this.recordVaultSettlementDelta(
      vault,
      pp.marginUsd,
      round6(payoutUsd + closeFee),
      `${pp.marketId} ${reason}`
    );

    const acc = this.getOrCreateAuthenticatedWallet(pp.wallet);
    this.creditAccount(acc, pp.mode, payoutUsd);
    if (payoutUsd > pp.marginUsd) {
      acc.winStreak += 1;
    } else if (payoutUsd < pp.marginUsd) {
      acc.winStreak = 0;
    }
    this.markDirty();
    return { payoutUsd, account: acc };
  }

  public closePerpPosition(wallet: string, perpPositionId: string, auth?: AuthSessionPayload) {
    this.assertNotPaused();
    const pp = this.perpPositions.find(
      (p) => p.id === perpPositionId && p.wallet === wallet && !p.closed
    );
    if (!pp) throw new HttpStatusError(404, "Open perp position not found");
    const acc = this.getOrCreateAuthenticatedWallet(wallet);
    if (auth) this.enforceSessionGuard(acc, auth, 0);
    this.assertOracleHealthy(pp.symbol);
    const res = this.settlePerpClose(pp, "MANUAL");
    return { perpPosition: pp, ...res };
  }

  // ==================== V2 ENGINE PRIMITIVES (COMMITMENTS, CATALYST, SHIELD, DISPUTE/REFUND) ====================

  public getCommitmentBatches(limit = 25): BatchCommitmentSummary[] {
    return this.commitments.getBatchesSummary(limit);
  }

  public verifyMatchCommitment(req: VerifyCommitmentRequest): VerifyCommitmentResult {
    return this.commitments.verifyCommitment(req);
  }

  public getMatchProof(batchId: number, matchId: string): CompactMatchProof | null {
    return this.commitments.getCompactProof(batchId, matchId);
  }

  public sealCommitmentBatch(batchId: number, nowMs = Date.now()): BatchCommitmentSummary | null {
    return this.commitments.sealBatch(batchId, nowMs);
  }

  public pruneExpiredCommitmentOrders(nowMs = Date.now()) {
    return this.commitments.pruneExpiredRawOrders(nowMs);
  }

  /**
   * Opens a Fixed Max-Loss / Zero-Liquidation Catalyst Position.
   * Gap-protected: zero leverage, zero mid-window liquidation, max loss strictly == posted collateral.
   */
  public openCatalystPosition(params: {
    wallet: string;
    marketId: string;
    side: "YES" | "NO";
    collateralUsd: number;
    entryPrice?: number;
    autoSettleAtIso?: string;
    auth?: AuthSessionPayload;
  }): { position: CatalystPositionState; account: WalletAccount } {
    this.assertNotPaused();
    const marketId = String(params.marketId || "").trim().slice(0, 64);
    if (!marketId) throw new HttpStatusError(400, "Invalid catalyst marketId");
    const side: "YES" | "NO" = params.side === "NO" ? "NO" : "YES";

    const collateralUsd = round6(assertFinitePositive(params.collateralUsd, "collateralUsd", 1, 50_000));
    const entryPrice = round6(
      assertFinitePositive(params.entryPrice ?? 0.5, "entryPrice", 0.05, 0.95)
    );

    const acc = this.getOrCreateAuthenticatedWallet(params.wallet);
    const now = Date.now();
    if (!this.tradeLimiter.check(acc.wallet, now)) {
      throw new HttpStatusError(429, "Trade rate limit exceeded (max 20 orders/min)");
    }

    const mode = acc.activeMode;
    const vault = this.getVault(mode);
    // Floor shares to micro-units so vault liability is never over-committed
    const shares = Math.floor((collateralUsd / entryPrice) * 1_000_000) / 1_000_000;
    const maxPayoutUsd = round6(shares);
    const maxVaultLiability = round6(Math.max(0, maxPayoutUsd - collateralUsd));
    const liabilityRiskFloor = Math.max(vault.totalAssetsUsd, 250_000);
    if (maxVaultLiability > liabilityRiskFloor * 0.05) {
      throw new HttpStatusError(
        400,
        `Catalyst payout liability ($${maxVaultLiability.toFixed(2)}) exceeds 5% LP vault risk cap`
      );
    }

    const feeUsd = round6(collateralUsd * 0.005); // 50 bps bounded protocol fee
    const totalUpfront = round6(collateralUsd + feeUsd);

    if (params.auth) this.enforceSessionGuard(acc, params.auth, totalUpfront);
    this.debitAccount(acc, mode, totalUpfront);

    vault.totalAssetsUsd = round6(vault.totalAssetsUsd + feeUsd);
    vault.cumulativeLpFeesUsd = round6(vault.cumulativeLpFeesUsd + feeUsd);
    this.recordVaultFeeInflow(
      vault,
      "COMBO_CATALYST",
      feeUsd,
      collateralUsd,
      0,
      `Catalyst ${marketId}`,
      now
    );
    acc.totalVolumeUsd = round6(acc.totalVolumeUsd + collateralUsd);
    this.awardFeePoints(acc, mode, feeUsd);

    const autoSettleAtIso =
      params.autoSettleAtIso && !Number.isNaN(Date.parse(params.autoSettleAtIso))
        ? new Date(params.autoSettleAtIso).toISOString()
        : new Date(now + 24 * 3600_000).toISOString();

    const pos: CatalystPositionState = {
      id: crypto.randomUUID(),
      mode,
      wallet: acc.wallet,
      marketId,
      side,
      collateralUsd,
      maxLossUsd: collateralUsd,
      maxPayoutUsd,
      entryPrice,
      shares,
      feeUsd,
      autoSettleAtIso,
      zeroLiquidation: true,
      status: "OPEN",
      openedAtMs: now,
    };
    this.catalystPositions.unshift(pos);

    this.commitments.recordMatch({
      matchId: pos.id,
      seriesId: marketId,
      roundNumber: 1,
      wallet: acc.wallet,
      side,
      orderType: "CATALYST_MAX_LOSS",
      contractsE6: Math.round(shares * 1_000_000),
      execPriceE6: Math.round(entryPrice * 1_000_000),
      notionalE6: Math.round(collateralUsd * 1_000_000),
      feeE6: Math.round(feeUsd * 1_000_000),
      tsMs: now,
    });

    this.markDirty();
    return { position: pos, account: acc };
  }

  /**
   * Settles a Fixed Max-Loss Catalyst position (`YES`, `NO`, or `INVALID` 100% collateral refund).
   * Single-settlement guard; exact vault conservation (`vault += collateral - payout`).
   */
  public settleCatalystPosition(params: {
    positionId: string;
    outcome: "YES" | "NO" | "INVALID";
  }): { position: CatalystPositionState; payoutUsd: number; account: WalletAccount } {
    const pos = this.catalystPositions.find((p) => p.id === params.positionId);
    if (!pos) throw new HttpStatusError(404, "Catalyst position not found");
    if (pos.status !== "OPEN") {
      throw new HttpStatusError(409, "Catalyst position already settled");
    }

    const vault = this.getVault(pos.mode);
    const acc = this.getOrCreateAuthenticatedWallet(pos.wallet);

    let payoutUsd = 0;
    if (params.outcome === "INVALID") {
      payoutUsd = pos.collateralUsd;
      pos.status = "REFUNDED";
    } else {
      const won = pos.side === params.outcome;
      if (won) {
        const catReserveFloor = vault.totalAssetsUsd > 1000 ? 1000 : 0;
        const maxSolvencyPayout = Math.max(0, vault.totalAssetsUsd - catReserveFloor + pos.collateralUsd);
        payoutUsd = round6(Math.min(maxSolvencyPayout, pos.maxPayoutUsd));
        pos.status = "WON";
      } else {
        payoutUsd = 0;
        pos.status = "LOST";
      }
    }

    pos.payoutUsd = payoutUsd;
    pos.pnlUsd = round6(payoutUsd - pos.collateralUsd);

    // Exact conservation: vault += (collateral - payout)
    vault.totalAssetsUsd = round6(vault.totalAssetsUsd + (pos.collateralUsd - payoutUsd));
    if (params.outcome !== "INVALID") {
      this.recordVaultSettlementDelta(
        vault,
        pos.collateralUsd,
        payoutUsd,
        `Catalyst ${pos.marketId} ${pos.status}`
      );
    }
    if (payoutUsd > 0) {
      this.creditAccount(acc, pos.mode, payoutUsd);
    }

    this.markDirty();
    return { position: pos, payoutUsd, account: acc };
  }

  public getCatalystPositions(wallet?: string): CatalystPositionState[] {
    if (!wallet) return this.catalystPositions.slice(0, 50);
    return this.catalystPositions.filter((p) => p.wallet === wallet).slice(0, 50);
  }

  /**
   * Opens a 2–3 leg Zero-Liquidation Voltz Combo (parlay).
   * Enforces:
   * - 2 or 3 legs with strictly distinct `assetOrGroup` and `marketId`
   * - Unified Voltz boundary-safe fee `BaseRate * min(p, 1 - p) * Contracts`
   * - Potential payout liability capped <= 5% of LP vault equity
   * - `maxLossUsd == stakeUsd` (zero mid-window liquidation)
   */
  public openComboPosition(params: {
    wallet: string;
    stakeUsd: number;
    legs: ComboLeg[];
    auth?: AuthSessionPayload;
  }): { combo: ComboTicket; account: WalletAccount } {
    this.assertNotPaused();
    const stakeUsd = round6(assertFinitePositive(params.stakeUsd, "stakeUsd", 1, 25_000));
    if (!Array.isArray(params.legs) || (params.legs.length !== 2 && params.legs.length !== 3)) {
      throw new HttpStatusError(400, "Voltz Combo requires 2 or 3 legs");
    }

    const seenGroups = new Set<string>();
    const seenMarketIds = new Set<string>();
    const normalizedLegs: ComboLeg[] = [];

    for (const rawLeg of params.legs) {
      const marketId = String(rawLeg?.marketId || "").trim().slice(0, 64);
      const title = String(rawLeg?.title || marketId).trim().slice(0, 140);
      const fallbackGroup = marketId.split("-")[0] || marketId;
      const assetOrGroup = String(rawLeg?.assetOrGroup || fallbackGroup)
        .trim()
        .toUpperCase()
        .slice(0, 48);
      const side = rawLeg?.side === "NO" ? "NO" : rawLeg?.side === "YES" ? "YES" : null;
      const prob = round6(assertFinitePositive(rawLeg?.prob, "leg.prob", 0.05, 0.95));

      if (!marketId || !assetOrGroup || !side) {
        throw new HttpStatusError(400, "Each combo leg must specify marketId, assetOrGroup, side, and prob");
      }
      if (seenMarketIds.has(marketId) || seenGroups.has(assetOrGroup)) {
        throw new HttpStatusError(
          400,
          `Duplicate underlying asset or event group '${assetOrGroup}' is not allowed in a Voltz Combo`
        );
      }
      seenMarketIds.add(marketId);
      seenGroups.add(assetOrGroup);
      normalizedLegs.push({ marketId, title, assetOrGroup, side, prob });
    }

    const acc = this.getOrCreateAuthenticatedWallet(params.wallet);
    const now = Date.now();
    if (!this.tradeLimiter.check(acc.wallet, now)) {
      throw new HttpStatusError(429, "Trade rate limit exceeded (max 20 orders/min)");
    }

    const mode = acc.activeMode;
    const vault = this.getVault(mode);

    const rawCombinedProb = normalizedLegs.reduce((prod, l) => prod * l.prob, 1);
    const combinedProb = round6(Math.max(0.02, Math.min(0.9, rawCombinedProb)));
    const multiplier = round6(1 / combinedProb);
    const potentialPayoutUsd = round6(stakeUsd * multiplier);

    const maxVaultLiability = round6(Math.max(0, potentialPayoutUsd - stakeUsd));
    const liabilityRiskFloor = Math.max(vault.totalAssetsUsd, 250_000);
    if (maxVaultLiability > liabilityRiskFloor * 0.05) {
      throw new HttpStatusError(
        400,
        `Combo payout liability ($${maxVaultLiability.toFixed(2)}) exceeds 5% LP vault risk cap`
      );
    }

    // Unified Voltz boundary-safe fee: BaseRate * min(p, 1 - p) * Contracts
    const minP = Math.min(combinedProb, 1 - combinedProb);
    const contracts = stakeUsd / combinedProb;
    const discount = acc.referralCodeUsed ? 0.9 : 1.0;
    const feeUsd = round6(
      Math.max(0.01, contracts * (this.baseTakerFeeBps / 10000) * minP * discount)
    );
    const totalUpfront = round6(stakeUsd + feeUsd);

    if (params.auth) this.enforceSessionGuard(acc, params.auth, totalUpfront);
    this.debitAccount(acc, mode, totalUpfront);

    vault.totalAssetsUsd = round6(vault.totalAssetsUsd + feeUsd);
    vault.cumulativeLpFeesUsd = round6(vault.cumulativeLpFeesUsd + feeUsd);
    this.recordVaultFeeInflow(
      vault,
      "COMBO_CATALYST",
      feeUsd,
      stakeUsd,
      0,
      `Voltz Combo (${normalizedLegs.length} legs)`,
      now
    );

    acc.totalVolumeUsd = round6(acc.totalVolumeUsd + stakeUsd);
    this.awardFeePoints(acc, mode, feeUsd);

    const combo: ComboTicket = {
      id: `cmb_${crypto.randomUUID().slice(0, 12)}`,
      mode,
      wallet: acc.wallet,
      legs: normalizedLegs,
      stakeUsd,
      maxLossUsd: stakeUsd,
      combinedProb,
      multiplier,
      feeUsd,
      potentialPayoutUsd,
      zeroLiquidation: true,
      status: "OPEN",
      openedAtMs: now,
    };
    if (this.comboPositions.length >= 5_000) {
      this.comboPositions.pop();
    }
    this.comboPositions.unshift(combo);

    this.commitments.recordMatch({
      matchId: combo.id,
      seriesId: `COMBO-${normalizedLegs.length}L`,
      roundNumber: 1,
      wallet: acc.wallet,
      side: normalizedLegs[0].side,
      orderType: "VOLTZ_COMBO",
      contractsE6: Math.round(contracts * 1_000_000),
      execPriceE6: Math.round(combinedProb * 1_000_000),
      notionalE6: Math.round(stakeUsd * 1_000_000),
      feeE6: Math.round(feeUsd * 1_000_000),
      tsMs: now,
    });

    this.markDirty();
    return { combo, account: acc };
  }

  /**
   * Settles a 2–3 leg Voltz Combo (`WON`, `LOST`, or `REFUNDED`).
   * Enforces single-settlement guard and strict double-entry LP vault conservation.
   */
  public settleComboPosition(params: {
    comboId: string;
    outcome: "WON" | "LOST" | "REFUNDED";
  }): { combo: ComboTicket; payoutUsd: number; account: WalletAccount } {
    const combo = this.comboPositions.find((c) => c.id === params.comboId);
    if (!combo) throw new HttpStatusError(404, "Voltz Combo ticket not found");
    if (combo.status !== "OPEN") {
      throw new HttpStatusError(409, "Voltz Combo ticket already settled");
    }

    const vault = this.getVault(combo.mode);
    const acc = this.getOrCreateAuthenticatedWallet(combo.wallet);

    let payoutUsd = 0;
    if (params.outcome === "REFUNDED") {
      payoutUsd = combo.stakeUsd;
      combo.status = "REFUNDED";
    } else if (params.outcome === "WON") {
      const maxSolvencyPayout = Math.max(0, vault.totalAssetsUsd - 1000 + combo.stakeUsd);
      payoutUsd = round6(Math.min(maxSolvencyPayout, combo.potentialPayoutUsd));
      combo.status = "WON";
    } else {
      payoutUsd = 0;
      combo.status = "LOST";
    }

    combo.payoutUsd = payoutUsd;
    combo.pnlUsd = round6(payoutUsd - combo.stakeUsd);

    vault.totalAssetsUsd = round6(vault.totalAssetsUsd + (combo.stakeUsd - payoutUsd));
    if (params.outcome !== "REFUNDED") {
      this.recordVaultSettlementDelta(
        vault,
        combo.stakeUsd,
        payoutUsd,
        `Voltz Combo ${combo.id} ${combo.status}`
      );
    }
    if (payoutUsd > 0) {
      this.creditAccount(acc, combo.mode, payoutUsd);
    }

    this.markDirty();
    return { combo, payoutUsd, account: acc };
  }

  public getComboPositions(wallet?: string): ComboTicket[] {
    if (!wallet) return this.comboPositions.slice(0, 50);
    return this.comboPositions.filter((c) => c.wallet === wallet).slice(0, 50);
  }

  // ==================== LP VAULT ANALYTICS & PER-USER ATTRIBUTION ====================

  private pushVaultLedger(
    vault: ModeVaultPool,
    type: VaultLedgerEntryType,
    label: string,
    amountUsd: number,
    direction: "IN" | "OUT",
    nowMs = Date.now()
  ): void {
    const amt = round6(amountUsd);
    if (amt <= 0) return;
    vault.ledger.unshift({
      id: `vlg_${crypto.randomUUID().slice(0, 10)}`,
      ts: nowMs,
      type,
      label,
      amountUsd: amt,
      direction,
    });
    if (vault.ledger.length > 50) vault.ledger.pop();
  }

  private recordVaultHistoryPoint(vault: ModeVaultPool, nowMs = Date.now()): void {
    const sharePriceUsd =
      vault.totalShares > 0 ? round6(vault.totalAssetsUsd / vault.totalShares) : 1;
    const cumulativeNetEarningsUsd = round6((sharePriceUsd - 1) * vault.totalShares);
    vault.history.push({
      ts: nowMs,
      tvlUsd: round6(vault.totalAssetsUsd),
      cumulativeVolumeUsd: round6(vault.totalVolumeUsd),
      cumulativeNetEarningsUsd,
      sharePriceUsd,
    });
    if (vault.history.length > 60) vault.history.shift();
  }

  private recordVaultFeeInflow(
    vault: ModeVaultPool,
    category: "PREDICTION" | "PERP" | "COMBO_CATALYST",
    retainedFeeUsd: number,
    volumeUsd: number,
    makerRebateUsd: number,
    label: string,
    nowMs = Date.now()
  ): void {
    vault.totalVolumeUsd = round6(vault.totalVolumeUsd + volumeUsd);
    if (category === "PREDICTION") {
      vault.predictionFeesUsd = round6(vault.predictionFeesUsd + retainedFeeUsd + makerRebateUsd);
    } else if (category === "PERP") {
      vault.perpFeesUsd = round6(vault.perpFeesUsd + retainedFeeUsd);
    } else {
      vault.comboCatalystFeesUsd = round6(vault.comboCatalystFeesUsd + retainedFeeUsd);
    }

    if (retainedFeeUsd > 0 && vault.totalShares > 0) {
      vault.accFeePerShare += retainedFeeUsd / vault.totalShares;
      this.pushVaultLedger(vault, "FEE_INFLOW", label, retainedFeeUsd, "IN", nowMs);
    }
    if (makerRebateUsd > 0) {
      this.pushVaultLedger(
        vault,
        "MAKER_REBATE",
        `Maker rebate · ${label}`,
        makerRebateUsd,
        "OUT",
        nowMs
      );
    }
    this.recordVaultHistoryPoint(vault, nowMs);
  }

  private recordVaultSettlementDelta(
    vault: ModeVaultPool,
    marginUsd: number,
    payoutUsd: number,
    label: string,
    nowMs = Date.now()
  ): void {
    if (payoutUsd > marginUsd) {
      const netPaid = round6(payoutUsd - marginUsd);
      vault.traderPayoutsPaidUsd = round6(vault.traderPayoutsPaidUsd + netPaid);
      this.pushVaultLedger(vault, "TRADER_PAYOUT", label, netPaid, "OUT", nowMs);
    } else if (payoutUsd < marginUsd) {
      const netWon = round6(marginUsd - payoutUsd);
      vault.traderLossesCapturedUsd = round6(vault.traderLossesCapturedUsd + netWon);
      this.pushVaultLedger(vault, "MM_WIN", label, netWon, "IN", nowMs);
    }
    this.recordVaultHistoryPoint(vault, nowMs);
  }

  /**
   * Accrues 4.50% annualized USDC collateral reserve yield into the LP Vault.
   * Credits both `totalAssetsUsd` and `totalExternalInflowUsd` identically so the
   * double-entry accounting invariant holds with zero drift while share price appreciates.
   */
  public accrueVaultCollateralYield(
    mode: AccountMode,
    dtSec: number,
    nowMs = Date.now()
  ): number {
    if (!Number.isFinite(dtSec) || dtSec <= 0) return 0;
    const vault = this.getVault(mode);
    if (vault.totalAssetsUsd <= 0 || vault.totalShares <= 0) return 0;

    const annualRate = 0.045; // 4.5% USDC collateral reserve yield
    const yieldDelta = round6(
      vault.totalAssetsUsd * annualRate * (dtSec / (365.25 * 86_400))
    );
    if (yieldDelta <= 0) return 0;

    vault.totalAssetsUsd = round6(vault.totalAssetsUsd + yieldDelta);
    vault.totalExternalInflowUsd = round6(vault.totalExternalInflowUsd + yieldDelta);
    vault.collateralYieldUsd = round6(vault.collateralYieldUsd + yieldDelta);
    vault.accYieldPerShare += yieldDelta / vault.totalShares;

    if (dtSec >= 60 || this.mmTickCounter % 60 === 0) {
      this.pushVaultLedger(
        vault,
        "COLLATERAL_YIELD",
        "4.5% USDC reserve collateral yield",
        yieldDelta,
        "IN",
        nowMs
      );
      this.recordVaultHistoryPoint(vault, nowMs);
    }
    return yieldDelta;
  }

  private harvestUserLpAttribution(vault: ModeVaultPool, wallet: string): void {
    const curShares = vault.sharesByWallet.get(wallet) ?? 0;
    const entryF = vault.userEntryFeePerShare.get(wallet) ?? vault.accFeePerShare;
    const entryY = vault.userEntryYieldPerShare.get(wallet) ?? vault.accYieldPerShare;
    if (curShares > 0) {
      const pendingF = curShares * Math.max(0, vault.accFeePerShare - entryF);
      const pendingY = curShares * Math.max(0, vault.accYieldPerShare - entryY);
      vault.realizedFeeByWallet.set(
        wallet,
        round6((vault.realizedFeeByWallet.get(wallet) ?? 0) + pendingF)
      );
      vault.realizedYieldByWallet.set(
        wallet,
        round6((vault.realizedYieldByWallet.get(wallet) ?? 0) + pendingY)
      );
    }
    vault.userEntryFeePerShare.set(wallet, vault.accFeePerShare);
    vault.userEntryYieldPerShare.set(wallet, vault.accYieldPerShare);
  }

  /**
   * Returns complete LP Vault analytics & personal staker `pm-AMM` earnings attribution.
   */
  public getVaultAnalytics(params: { wallet?: string; mode?: AccountMode }) {
    const cleanWallet =
      params.wallet && isValidSolanaPubkey(params.wallet.trim())
        ? params.wallet.trim()
        : undefined;
    const acc = cleanWallet ? this.wallets.get(cleanWallet) : undefined;
    const mode: AccountMode =
      params.mode === "DEMO" || params.mode === "DEVNET_LIVE"
        ? params.mode
        : acc?.activeMode ?? "DEVNET_LIVE";
    const vault = this.getVault(mode);

    const tvlUsd = round6(vault.totalAssetsUsd);
    const totalShares = round6(vault.totalShares);
    const sharePriceUsd = totalShares > 0 ? round6(tvlUsd / totalShares) : 1;

    const grossFeeRevenueUsd = round6(
      vault.predictionFeesUsd + vault.perpFeesUsd + vault.comboCatalystFeesUsd
    );
    const mmCounterpartyPnlUsd = round6(
      vault.traderLossesCapturedUsd - vault.traderPayoutsPaidUsd
    );
    const netEarningsUsd = round6((sharePriceUsd - 1) * totalShares);

    const elapsedYears = Math.max(
      1 / (365.25 * 24),
      (Date.now() - this.startedAtMs) / (365.25 * 86_400_000)
    );
    const realizedFeeYieldPct =
      tvlUsd > 0
        ? Math.min(80, (Math.max(0, netEarningsUsd) / tvlUsd / elapsedYears) * 100)
        : 0;
    const apyPct = Number((4.5 + realizedFeeYieldPct).toFixed(2));

    let activeStakers = 1; // Genesis protocol liquidity reserve
    for (const sh of vault.sharesByWallet.values()) {
      if (sh > 0) activeStakers += 1;
    }
    const insuranceReserveUsd = round6(tvlUsd * 0.05);

    const lpShares = cleanWallet ? round6(vault.sharesByWallet.get(cleanWallet) ?? 0) : 0;
    const stakedPrincipalUsd = cleanWallet
      ? round6(vault.principalByWallet.get(cleanWallet) ?? 0)
      : 0;
    const currentValueUsd =
      totalShares > 0 && lpShares > 0 ? round6((lpShares / totalShares) * tvlUsd) : 0;
    const userNetEarningsUsd = round6(currentValueUsd - stakedPrincipalUsd);
    const roiPct =
      stakedPrincipalUsd > 0
        ? Number(((userNetEarningsUsd / stakedPrincipalUsd) * 100).toFixed(2))
        : 0;
    const poolSharePct =
      totalShares > 0 && lpShares > 0
        ? Number(((lpShares / totalShares) * 100).toFixed(4))
        : 0;

    const entryF = cleanWallet
      ? vault.userEntryFeePerShare.get(cleanWallet) ?? vault.accFeePerShare
      : vault.accFeePerShare;
    const entryY = cleanWallet
      ? vault.userEntryYieldPerShare.get(cleanWallet) ?? vault.accYieldPerShare
      : vault.accYieldPerShare;
    const feeEarningsUsd =
      cleanWallet && lpShares > 0
        ? round6(
            (vault.realizedFeeByWallet.get(cleanWallet) ?? 0) +
              lpShares * Math.max(0, vault.accFeePerShare - entryF)
          )
        : 0;
    const userCollateralYieldUsd =
      cleanWallet && lpShares > 0
        ? round6(
            (vault.realizedYieldByWallet.get(cleanWallet) ?? 0) +
              lpShares * Math.max(0, vault.accYieldPerShare - entryY)
          )
        : 0;
    const mmPnlUsd =
      cleanWallet && lpShares > 0
        ? round6(userNetEarningsUsd - feeEarningsUsd - userCollateralYieldUsd)
        : 0;

    return {
      ok: true,
      mode,
      vault: {
        tvlUsd,
        totalShares,
        sharePriceUsd,
        apyPct,
        totalVolumeUsd: round6(vault.totalVolumeUsd),
        netEarningsUsd,
        grossFeeRevenueUsd,
        predictionFeesUsd: round6(vault.predictionFeesUsd),
        perpFeesUsd: round6(vault.perpFeesUsd),
        comboCatalystFeesUsd: round6(vault.comboCatalystFeesUsd),
        collateralYieldUsd: round6(vault.collateralYieldUsd),
        mmCounterpartyPnlUsd,
        traderLossesCapturedUsd: round6(vault.traderLossesCapturedUsd),
        traderPayoutsPaidUsd: round6(vault.traderPayoutsPaidUsd),
        makerRebatesPaidUsd: round6(vault.cumulativeMakerRebatesUsd),
        insuranceReserveUsd,
        activeStakers,
        history: vault.history.slice(-60),
        ledger: vault.ledger.slice(0, 40),
      },
      userLp: {
        stakedPrincipalUsd,
        lpShares,
        currentValueUsd,
        netEarningsUsd: userNetEarningsUsd,
        roiPct,
        feeEarningsUsd,
        collateralYieldUsd: userCollateralYieldUsd,
        mmPnlUsd,
        poolSharePct,
      },
    };
  }

  /**
   * 1-Click Perp Hedge ("Voltz Shield"):
   * Atomically pairs a Perpetual Futures position with an opposite-direction short-window
   * 1x Prediction Market shield (`LONG` perp -> `NO` shield, `SHORT` perp -> `YES` shield).
   * Rolls back the perp leg cleanly if the shield leg fails so no partial unhedged state can exist.
   */
  public openPerpWithShield(params: {
    wallet: string;
    perpMarketId: "SOL-PERP" | "ETH-PERP" | "BTC-PERP";
    perpSide: "LONG" | "SHORT";
    perpMarginUsd: number;
    perpLeverage: number;
    shieldSeriesId: string;
    shieldMarginUsd: number;
    tpPrice?: number | null;
    slPrice?: number | null;
    auth?: AuthSessionPayload;
  }): VoltzShieldResult {
    this.assertNotPaused();
    const perpMargin = round6(assertFinitePositive(params.perpMarginUsd, "perpMarginUsd", 5, 50_000));
    const shieldMargin = round6(assertFinitePositive(params.shieldMarginUsd, "shieldMarginUsd", 1, 25_000));

    const round = this.rounds.get(params.shieldSeriesId);
    if (!round) throw new HttpStatusError(404, "Shield prediction market series not found");
    const pm = this.perpMarkets.get(params.perpMarketId);
    if (!pm) throw new HttpStatusError(404, "Perp market not found");

    const acc = this.getOrCreateAuthenticatedWallet(params.wallet);
    const mode = acc.activeMode;
    const avail = mode === "DEMO" ? acc.demoBalanceUsd : acc.liveBalanceUsd;
    const estPerpFee = round6(perpMargin * params.perpLeverage * (pm.takerFeeBps / 10_000));
    if (avail + 1e-6 < perpMargin + shieldMargin + estPerpFee) {
      throw new HttpStatusError(
        400,
        `Insufficient balance for Voltz Shield ($${avail.toFixed(2)} available, ~$${(
          perpMargin +
          shieldMargin +
          estPerpFee
        ).toFixed(2)} required)`
      );
    }

    // 1. Open Perp leg
    const perpRes = this.openPerpPosition({
      wallet: params.wallet,
      marketId: params.perpMarketId,
      side: params.perpSide,
      marginUsd: perpMargin,
      leverage: params.perpLeverage,
      tpPrice: params.tpPrice ?? null,
      slPrice: params.slPrice ?? null,
      auth: params.auth,
    });

    // 2. Open opposite 1x Prediction Shield leg; rollback Perp atomically on any failure
    const shieldSide: "YES" | "NO" = params.perpSide === "LONG" ? "NO" : "YES";
    try {
      const hedgeRes = this.executeTrade({
        wallet: params.wallet,
        seriesId: params.shieldSeriesId,
        side: shieldSide,
        marginUsd: shieldMargin,
        leverage: 1,
        orderType: "MARKET",
        autoRoll: false,
        auth: params.auth,
      });
      if (!hedgeRes.position) {
        throw new HttpStatusError(400, "Shield hedge leg did not fill immediately");
      }

      const shieldId = `shield-${crypto.randomUUID().slice(0, 12)}`;
      const totalMarginUsd = round6(perpRes.perpPosition.marginUsd + hedgeRes.position.marginUsd);
      const maxShieldPayout = round6(hedgeRes.position.shares);
      const protectedDownsideSummary = `${params.perpSide} ${params.perpMarketId} (${params.perpLeverage}x) shielded by ${shieldSide} on ${params.shieldSeriesId} (up to $${maxShieldPayout.toFixed(
        2
      )} downside offset)`;

      return {
        shieldId,
        perpPosition: perpRes.perpPosition,
        hedgePosition: hedgeRes.position,
        totalMarginUsd,
        protectedDownsideSummary,
        account: hedgeRes.account,
      };
    } catch (err) {
      // Atomic rollback of perp leg so vault + balance conservation holds identically
      const pp = perpRes.perpPosition;
      const idx = this.perpPositions.findIndex((p) => p.id === pp.id);
      if (idx >= 0) this.perpPositions.splice(idx, 1);

      const vault = this.getVault(pp.mode);
      vault.totalAssetsUsd = round6(Math.max(0, vault.totalAssetsUsd - pp.feesPaidUsd));
      vault.cumulativeLpFeesUsd = round6(Math.max(0, vault.cumulativeLpFeesUsd - pp.feesPaidUsd));

      if (pp.side === "LONG") {
        pm.openInterestLongUsd = round6(Math.max(0, pm.openInterestLongUsd - pp.notionalUsd));
      } else {
        pm.openInterestShortUsd = round6(Math.max(0, pm.openInterestShortUsd - pp.notionalUsd));
      }
      pm.volume24hUsd = round6(Math.max(0, pm.volume24hUsd - pp.notionalUsd));
      acc.totalVolumeUsd = round6(Math.max(0, acc.totalVolumeUsd - pp.notionalUsd));
      this.creditAccount(acc, pp.mode, round6(pp.marginUsd + pp.feesPaidUsd));
      this.markDirty();
      throw err;
    }
  }

  /**
   * Proposes resolution for a round with an explicit dispute window.
   */
  public proposeRoundResolution(params: {
    seriesId: string;
    roundNumber: number;
    proposedOutcome: "YES" | "NO";
    disputeWindowHours?: number;
  }): RoundDisputeState {
    const disputeWindowHours = Math.max(1, Math.min(168, Number(params.disputeWindowHours ?? 24)));
    const key = `${params.seriesId}:${params.roundNumber}`;
    const now = Date.now();
    const state: RoundDisputeState = {
      key,
      seriesId: params.seriesId,
      roundNumber: params.roundNumber,
      status: "PROPOSED",
      disputeWindowHours,
      proposedOutcome: params.proposedOutcome,
      proposedAtMs: now,
      disputeDeadlineMs: now + disputeWindowHours * 3600_000,
      resolutionSource: "Pyth Network 5-tick TWAP (Keeper-Attested)",
      resolutionTime: new Date(now).toISOString(),
      invalidRefundRule: "100% net posted collateral refunded if oracle unavailable, event postponed >30d, or outcome ambiguous.",
    };
    this.disputeStates.set(key, state);
    this.markDirty();
    return state;
  }

  /**
   * Marks a market round as INVALID so holders can claim a 100% net collateral refund.
   */
  public markRoundInvalid(params: {
    seriesId: string;
    roundNumber: number;
    reason: string;
  }): RoundDisputeState {
    const key = `${params.seriesId}:${params.roundNumber}`;
    const existing = this.disputeStates.get(key);
    const now = Date.now();
    const state: RoundDisputeState = {
      key,
      seriesId: params.seriesId,
      roundNumber: params.roundNumber,
      status: "INVALID",
      disputeWindowHours: existing?.disputeWindowHours ?? 24,
      proposedAtMs: existing?.proposedAtMs ?? now,
      disputeDeadlineMs: existing?.disputeDeadlineMs ?? now,
      invalidReason: String(params.reason || "Oracle unavailable / ambiguous outcome").slice(0, 160),
      resolutionSource: existing?.resolutionSource ?? "Pyth Network 5-tick TWAP (Keeper-Attested)",
      resolutionTime: existing?.resolutionTime ?? new Date(now).toISOString(),
      invalidRefundRule: "100% net posted collateral refunded if oracle unavailable, event postponed >30d, or outcome ambiguous.",
    };
    this.disputeStates.set(key, state);
    this.markDirty();
    return state;
  }

  /**
   * Claims a 100% net collateral refund for a position in a round marked INVALID.
   * Enforces strict double-claim prevention (`pos.settled` + `claimedInvalidRefundIds`).
   */
  public claimInvalidRefund(params: {
    wallet: string;
    positionId: string;
    auth?: AuthSessionPayload;
  }): { position: UserPositionState; refundedUsd: number; account: WalletAccount } {
    this.assertNotPaused();
    const pos = this.positions.find((p) => p.id === params.positionId && p.wallet === params.wallet);
    if (!pos) throw new HttpStatusError(404, "Prediction position not found");

    const acc = this.getOrCreateAuthenticatedWallet(params.wallet);
    if (params.auth) this.enforceSessionGuard(acc, params.auth, 0);

    if (pos.settled || this.claimedInvalidRefundIds.has(pos.id)) {
      throw new HttpStatusError(409, "Invalid market refund already claimed for this position");
    }

    const key = `${pos.seriesId}:${pos.roundNumber}`;
    const dispute = this.disputeStates.get(key);
    if (!dispute || dispute.status !== "INVALID") {
      throw new HttpStatusError(400, "Market round is not marked INVALID for refund");
    }

    const refundedUsd = round6(pos.marginUsd);
    pos.settled = true;
    pos.closeReason = "INVALID_REFUND";
    pos.outcome = "INVALID";
    pos.payoutUsd = refundedUsd;
    pos.pnlUsd = 0;
    this.claimedInvalidRefundIds.add(pos.id);

    // Exact conservation: locked open margin moves 1:1 back to user wallet, zero vault drain
    this.creditAccount(acc, pos.mode, refundedUsd);

    const activeRound = this.rounds.get(pos.seriesId);
    if (activeRound && activeRound.roundNumber === pos.roundNumber) {
      activeRound.openInterestContracts = round6(
        Math.max(0, activeRound.openInterestContracts - pos.shares)
      );
    }

    this.markDirty();
    return { position: pos, refundedUsd, account: acc };
  }

  public getDisputeInfo(marketId: string): {
    marketId: string;
    resolutionSource: string;
    resolutionTime: string;
    disputeWindowHours: number;
    invalidRefundRule: string;
    status: "OPEN" | "PROPOSED" | "FINALIZED" | "INVALID";
  } {
    const clean = String(marketId || "").trim();
    const direct = this.disputeStates.get(clean);
    if (direct) {
      return {
        marketId: clean,
        resolutionSource: direct.resolutionSource,
        resolutionTime: direct.resolutionTime,
        disputeWindowHours: direct.disputeWindowHours,
        invalidRefundRule: direct.invalidRefundRule,
        status: direct.status,
      };
    }

    const activeRound = this.rounds.get(clean);
    if (activeRound) {
      const roundKey = `${activeRound.seriesId}:${activeRound.roundNumber}`;
      const roundDispute = this.disputeStates.get(roundKey);
      return {
        marketId: clean,
        resolutionSource: `Pyth Network ${activeRound.config.symbol}/USD 5-tick TWAP`,
        resolutionTime: new Date(activeRound.expiryMs).toISOString(),
        disputeWindowHours: roundDispute?.disputeWindowHours ?? 24,
        invalidRefundRule:
          "100% net collateral refund if oracle feed is stale >60s, source unavailable, or outcome ambiguous.",
        status: roundDispute?.status ?? "OPEN",
      };
    }

    return {
      marketId: clean,
      resolutionSource: "Pyth Network / Official Primary Settlement Source",
      resolutionTime: new Date(Date.now() + 24 * 3600_000).toISOString(),
      disputeWindowHours: 24,
      invalidRefundRule:
        "100% net collateral refund if official source is unavailable, event postponed >30 days, or outcome ambiguous.",
      status: "OPEN",
    };
  }

  public authorizeSession(params: {
    wallet: string;
    delegate: string;
    maxSpendUsd: number;
    durationHours: number;
    auth?: AuthSessionPayload;
  }): WalletAccount {
    if (params.auth?.kind === "delegate") {
      throw new HttpStatusError(403, "Only the wallet owner can authorize a session delegate");
    }
    if (!isValidSolanaPubkey(params.delegate)) {
      throw new HttpStatusError(400, "Delegate must be a valid Solana public key");
    }
    const acc = this.getOrCreateAuthenticatedWallet(params.wallet);
    if (params.delegate === acc.wallet) {
      throw new HttpStatusError(400, "Session delegate must be distinct from owner wallet");
    }
    const maxCap = Math.max(10, acc.balanceUsd);
    const requestedCap = assertFinitePositive(params.maxSpendUsd, "maxSpendUsd", 10, 50_000);
    const durationHours = assertFinitePositive(params.durationHours, "durationHours", 0.1, 24);

    acc.sessionDelegate = params.delegate;
    acc.sessionMaxSpendUsd = round6(Math.min(requestedCap, maxCap));
    acc.sessionSpentUsd = 0;
    acc.sessionValidUntilMs = Date.now() + Math.round(durationHours * 3600_000);
    this.markDirty();
    return acc;
  }

  /**
   * Hardened Referral System (`P1-10` & Acceptance Test #6):
   * - One referral code per wallet lifetime (`if (acc.referralCodeUsed) throw`)
   * - Code MUST match an existing registered wallet's `ownReferralCode`
   * - Self-referral blocked
   * - +200 VP bonus deferred until >= $50 real trading volume
   */
  public applyReferral(wallet: string, code: string): WalletAccount {
    const acc = this.getOrCreateAuthenticatedWallet(wallet);
    if (acc.referralCodeUsed) {
      throw new HttpStatusError(400, "An invite code has already been applied to this wallet");
    }
    const cleaned = (code || "").trim().toUpperCase();
    if (!cleaned || cleaned.length > 24) {
      throw new HttpStatusError(400, "Invalid invite code format");
    }
    if (cleaned === acc.ownReferralCode.toUpperCase()) {
      throw new HttpStatusError(400, "Cannot apply your own invite code");
    }

    let referrerFound: WalletAccount | null = null;
    for (const candidate of this.wallets.values()) {
      if (candidate.ownReferralCode.toUpperCase() === cleaned && candidate.wallet !== acc.wallet) {
        referrerFound = candidate;
        break;
      }
    }
    if (!referrerFound) {
      throw new HttpStatusError(400, "Invite code does not belong to an existing Voltz wallet");
    }

    acc.referralCodeUsed = cleaned;
    if (acc.totalVolumeUsd >= 50 && !acc.referralBonusClaimed) {
      acc.referralBonusClaimed = true;
      acc.predictPoints += 200;
    }
    this.markDirty();
    return acc;
  }

  /**
   * Hardened Demo Faucet (`P0-2` & Acceptance Test #4):
   * - Disabled in `DEVNET_LIVE` mode (unless `ALLOW_DEVNET_FAUCET=true` is explicitly set for test harnesses)
   * - Requires `demoUnlocked` (`2.5 Devnet SOL` gate) in `DEMO` mode
   * - Enforces 1 claim per 24h (`429 Too Many Requests`) and `$5,000` lifetime cap
   */
  public faucetTopUp(wallet: string, amountUsd = 1000, emailOrSocial?: string): WalletAccount {
    const faucetEnabled = process.env.FAUCET_ENABLED !== "false";
    if (!faucetEnabled) {
      throw new HttpStatusError(403, "Faucet is disabled on this deployment");
    }

    const acc = this.getOrCreateAuthenticatedWallet(wallet, emailOrSocial);
    if (acc.activeMode === "DEVNET_LIVE") {
      throw new HttpStatusError(
        403,
        "Faucet is only available in Demo Mode. Deposit real Devnet SOL collateral, or unlock Demo Mode (2.5 Devnet SOL)."
      );
    }
    if (!acc.demoUnlocked) {
      throw new HttpStatusError(
        402,
        "Unlock Demo Mode first by sending 2.5 Devnet SOL on-chain."
      );
    }

    const now = Date.now();
    if (acc.lastFaucetMs > 0 && now - acc.lastFaucetMs < 86_400_000) {
      const hrsRem = ((86_400_000 - (now - acc.lastFaucetMs)) / 3600_000).toFixed(1);
      throw new HttpStatusError(
        429,
        `Faucet cooldown active: 1 claim per 24h (${hrsRem}h remaining)`
      );
    }

    const clampedReq = round6(assertFinitePositive(amountUsd, "amountUsd", 100, 1000));
    if (acc.faucetClaimedTotalUsd + clampedReq > 5000) {
      throw new HttpStatusError(400, "Lifetime Demo faucet cap ($5,000) reached for this wallet");
    }

    acc.lastFaucetMs = now;
    acc.faucetClaimedTotalUsd = round6(acc.faucetClaimedTotalUsd + clampedReq);
    acc.demoBalanceUsd = round6(acc.demoBalanceUsd + clampedReq);
    this.demoVault.totalExternalInflowUsd = round6(
      this.demoVault.totalExternalInflowUsd + clampedReq
    );
    this.syncAccountActiveBalance(acc);
    this.markDirty();
    return acc;
  }

  /**
   * Share-Based LP Vault Deposit (`P1-8`):
   */
  public depositLp(wallet: string, amountUsd: number) {
    this.assertNotPaused();
    const amt = round6(assertFinitePositive(amountUsd, "amountUsd", 10, 100_000));
    const acc = this.getOrCreateAuthenticatedWallet(wallet);
    const mode = acc.activeMode;
    const vault = this.getVault(mode);

    const sharesMinted =
      vault.totalShares <= 0 || vault.totalAssetsUsd <= 0
        ? amt
        : round6((amt * vault.totalShares) / vault.totalAssetsUsd);
    if (sharesMinted <= 0) {
      throw new HttpStatusError(400, "Deposit too small to mint LP shares");
    }

    const now = Date.now();
    this.debitAccount(acc, mode, amt);
    acc.lastLpDepositMs = now;

    this.harvestUserLpAttribution(vault, acc.wallet);
    vault.principalByWallet.set(
      acc.wallet,
      round6((vault.principalByWallet.get(acc.wallet) ?? 0) + amt)
    );

    vault.totalAssetsUsd = round6(vault.totalAssetsUsd + amt);
    vault.totalShares = round6(vault.totalShares + sharesMinted);
    vault.sharesByWallet.set(
      acc.wallet,
      round6((vault.sharesByWallet.get(acc.wallet) ?? 0) + sharesMinted)
    );
    this.pushVaultLedger(
      vault,
      "LP_STAKE",
      `LP stake · ${acc.wallet.slice(0, 4)}..${acc.wallet.slice(-4)}`,
      amt,
      "IN",
      now
    );
    this.recordVaultHistoryPoint(vault, now);

    const userShares = vault.sharesByWallet.get(acc.wallet) ?? 0;
    const userLpValueUsd = round6((userShares / vault.totalShares) * vault.totalAssetsUsd);
    this.markDirty();

    return {
      account: acc,
      sharesMinted,
      userLpShares: userShares,
      userLpBalanceUsd: userLpValueUsd,
      vaultTvlUsd: vault.totalAssetsUsd,
    };
  }

  /**
   * Share-Based LP Vault Withdrawal (`P1-8`):
   * Enforces free-liquidity lock against open positions and a `0.10%` anti-JIT fee if withdrawn within 1h.
   */
  public withdrawLp(wallet: string, amountUsd: number) {
    this.assertNotPaused();
    const requestedUsd = round6(assertFinitePositive(amountUsd, "amountUsd", 1, 100_000));
    const acc = this.getOrCreateAuthenticatedWallet(wallet);
    const mode = acc.activeMode;
    const vault = this.getVault(mode);

    const userShares = vault.sharesByWallet.get(acc.wallet) ?? 0;
    if (userShares <= 0 || vault.totalShares <= 0) {
      throw new HttpStatusError(400, "No LP shares staked in this mode");
    }

    const userMaxUsd = (userShares / vault.totalShares) * vault.totalAssetsUsd;
    if (requestedUsd > userMaxUsd + 0.01) {
      throw new HttpStatusError(
        400,
        `Requested withdrawal ($${requestedUsd.toFixed(2)}) exceeds your LP value ($${userMaxUsd.toFixed(2)})`
      );
    }

    const lockedExposure =
      this.positions
        .filter((p) => !p.settled && p.mode === mode)
        .reduce((s, p) => s + p.shares, 0) +
      this.perpPositions
        .filter((p) => !p.closed && p.mode === mode)
        .reduce((s, p) => s + p.marginUsd * 2, 0) +
      this.comboPositions
        .filter((c) => c.status === "OPEN" && c.mode === mode)
        .reduce((s, c) => s + c.potentialPayoutUsd, 0);
    const freeLiquidity = Math.max(0, vault.totalAssetsUsd - lockedExposure - 5000);
    if (requestedUsd > freeLiquidity) {
      throw new HttpStatusError(
        400,
        `Insufficient free vault liquidity ($${freeLiquidity.toFixed(2)} unlocked while rounds are active)`
      );
    }

    const now = Date.now();
    this.harvestUserLpAttribution(vault, acc.wallet);

    const sharesToBurn = Math.min(
      userShares,
      round6((requestedUsd * vault.totalShares) / vault.totalAssetsUsd)
    );
    const fracRemaining = Math.max(0, Math.min(1, (userShares - sharesToBurn) / userShares));
    vault.principalByWallet.set(
      acc.wallet,
      round6((vault.principalByWallet.get(acc.wallet) ?? 0) * fracRemaining)
    );
    vault.realizedFeeByWallet.set(
      acc.wallet,
      round6((vault.realizedFeeByWallet.get(acc.wallet) ?? 0) * fracRemaining)
    );
    vault.realizedYieldByWallet.set(
      acc.wallet,
      round6((vault.realizedYieldByWallet.get(acc.wallet) ?? 0) * fracRemaining)
    );

    const grossUsd = round6((sharesToBurn / vault.totalShares) * vault.totalAssetsUsd);
    const within1h = now - acc.lastLpDepositMs < 3_600_000;
    const exitFeeUsd = within1h ? round6(grossUsd * 0.001) : 0;
    const netOutUsd = round6(Math.max(0, grossUsd - exitFeeUsd));

    vault.sharesByWallet.set(acc.wallet, round6(Math.max(0, userShares - sharesToBurn)));
    vault.totalShares = round6(Math.max(0, vault.totalShares - sharesToBurn));
    vault.totalAssetsUsd = round6(Math.max(0, vault.totalAssetsUsd - netOutUsd));
    vault.cumulativeLpFeesUsd = round6(vault.cumulativeLpFeesUsd + exitFeeUsd);
    if (exitFeeUsd > 0 && vault.totalShares > 0) {
      vault.accFeePerShare += exitFeeUsd / vault.totalShares;
    }

    this.pushVaultLedger(
      vault,
      "LP_UNSTAKE",
      `LP unstake · ${acc.wallet.slice(0, 4)}..${acc.wallet.slice(-4)}`,
      netOutUsd,
      "OUT",
      now
    );
    this.recordVaultHistoryPoint(vault, now);

    this.creditAccount(acc, mode, netOutUsd);
    this.markDirty();

    const remShares = vault.sharesByWallet.get(acc.wallet) ?? 0;
    const remVal =
      vault.totalShares > 0 ? round6((remShares / vault.totalShares) * vault.totalAssetsUsd) : 0;

    return {
      account: acc,
      withdrawnUsd: netOutUsd,
      exitFeeUsd,
      userLpShares: remShares,
      userLpBalanceUsd: remVal,
      vaultTvlUsd: vault.totalAssetsUsd,
    };
  }

  public buildOrderbookForSeries(seriesId: string) {
    const round = this.rounds.get(seriesId);
    if (!round) return { yesAsks: [], yesBids: [] };

    const mid = round.yesPrice;
    const yesAsks: Array<{ price: number; shares: number; source: "pm-AMM" | "Maker+pmAMM" }> = [];
    const yesBids: Array<{ price: number; shares: number; source: "pm-AMM" | "Maker+pmAMM" }> = [];

    for (let i = 1; i <= 6; i++) {
      const askPrice = Math.min(0.99, Number((mid + i * 0.01).toFixed(2)));
      const bidPrice = Math.max(0.01, Number((mid - i * 0.01).toFixed(2)));

      const ammDepth = Number(((round.lEff * 0.022) / (1 + i * 0.18)).toFixed(1));
      const makerAskShares = this.restingOrders
        .filter(
          (o) =>
            o.seriesId === seriesId &&
            o.side === "NO" &&
            Math.abs(1 - o.limitPrice - askPrice) < 0.006
        )
        .reduce((s, o) => s + o.remainingContracts, 0);
      const makerBidShares = this.restingOrders
        .filter(
          (o) =>
            o.seriesId === seriesId &&
            o.side === "YES" &&
            Math.abs(o.limitPrice - bidPrice) < 0.006
        )
        .reduce((s, o) => s + o.remainingContracts, 0);

      yesAsks.push({
        price: askPrice,
        shares: Number((ammDepth + makerAskShares).toFixed(1)),
        source: makerAskShares > 0 ? "Maker+pmAMM" : "pm-AMM",
      });
      yesBids.push({
        price: bidPrice,
        shares: Number((ammDepth + makerBidShares).toFixed(1)),
        source: makerBidShares > 0 ? "Maker+pmAMM" : "pm-AMM",
      });
    }

    return { yesAsks: yesAsks.reverse(), yesBids };
  }

  /**
   * Strictly READ-ONLY state snapshot (`P2-10`): never creates accounts or mutates balances.
   */
  public getFullState(wallet?: string) {
    const roundsArr = MARKET_CONFIGS.map((c) => {
      const r = this.rounds.get(c.seriesId)!;
      return {
        ...r,
        orderbook: this.buildOrderbookForSeries(c.seriesId),
      };
    });

    const perpsArr = (["SOL-PERP", "BTC-PERP", "ETH-PERP"] as const).map(
      (id) => this.perpMarkets.get(id)!
    );

    const leaderboard = Array.from(this.wallets.values())
      .filter((w) => w.authenticated && w.predictPoints > 0)
      .sort((a, b) => b.predictPoints - a.predictPoints)
      .slice(0, 10)
      .map((w, idx) => ({
        rank: idx + 1,
        wallet: w.wallet,
        predictPoints: w.predictPoints,
        totalVolumeUsd: Number(w.totalVolumeUsd.toFixed(2)),
        makerVolumeUsd: Number(w.makerVolumeUsd.toFixed(2)),
        winStreak: w.winStreak,
      }));

    const cleanWallet = wallet && isValidSolanaPubkey(wallet.trim()) ? wallet.trim() : undefined;
    const existingAcc = cleanWallet ? this.wallets.get(cleanWallet) ?? null : null;
    const activeMode: AccountMode = existingAcc ? existingAcc.activeMode : "DEVNET_LIVE";
    const vault = this.getVault(activeMode);

    const elapsedYears = Math.max(1 / (365.25 * 24), (Date.now() - this.startedAtMs) / (365.25 * 86_400_000));
    const realizedFeeAprPct =
      vault.totalAssetsUsd > 0
        ? Number(
            Math.min(
              85,
              (vault.cumulativeLpFeesUsd / vault.totalAssetsUsd / elapsedYears) * 100
            ).toFixed(2)
          )
        : 0;

    const userShares = cleanWallet ? vault.sharesByWallet.get(cleanWallet) ?? 0 : 0;
    const userLpDepositUsd =
      vault.totalShares > 0 ? round6((userShares / vault.totalShares) * vault.totalAssetsUsd) : 0;

    const userPositions =
      cleanWallet && existingAcc
        ? this.positions
            .filter((p) => p.wallet === cleanWallet && p.mode === activeMode)
            .slice(0, 30)
        : [];
    const userPerpPositions =
      cleanWallet && existingAcc
        ? this.perpPositions
            .filter((p) => p.wallet === cleanWallet && p.mode === activeMode)
            .slice(0, 30)
        : [];
    const userRestingOrders =
      cleanWallet && existingAcc
        ? this.restingOrders.filter((o) => o.wallet === cleanWallet && o.mode === activeMode)
        : [];

    return {
      serverTimeMs: Date.now(),
      paused: this.paused,
      solana: this.solana.getTelemetry(),
      oracles: this.oracles,
      feeConfig: {
        baseTakerFeeBps: this.baseTakerFeeBps,
        perpTakerFeeBps: this.perpTakerFeeBps,
        makerFeeBps: 0,
        makerRebateShareBps: this.makerRebateShareBps,
        referralDiscountPct: 10,
        collateralYieldApyPct: this.collateralYieldApyBps / 100,
      },
      lpVault: {
        mode: activeMode,
        tvlUsd: Number(vault.totalAssetsUsd.toFixed(2)),
        estimatedAprPct: realizedFeeAprPct,
        cumulativeLpFeesUsd: Number(vault.cumulativeLpFeesUsd.toFixed(2)),
        cumulativeMakerRebatesUsd: Number(vault.cumulativeMakerRebatesUsd.toFixed(2)),
        cumulativeLvrSavedUsd: Number(vault.cumulativeLvrSavedUsd.toFixed(2)),
        userLpDepositUsd,
        userLpShares: userShares,
        benchmarkSeries: this.lpBenchmarkSeries,
      },
      markets: roundsArr,
      perpMarkets: perpsArr,
      recentFills: this.recentFills.slice(0, 35),
      roundHistory: this.roundHistory.slice(0, 15),
      leaderboard,
      user: existingAcc
        ? {
            account: { ...existingAcc },
            positions: userPositions,
            perpPositions: userPerpPositions,
            restingOrders: userRestingOrders,
          }
        : null,
    };
  }

  // ==================== DISK PERSISTENCE (`P2-4`) ====================
  private markDirty(): void {
    this.persistDirty = true;
  }

  public registerPersistenceModule(
    key: string,
    handlers: { dump: () => unknown; load: (data: unknown) => void }
  ): void {
    this.persistenceModules.set(key, handlers);
    if (Object.prototype.hasOwnProperty.call(this.pendingModuleSnapshots, key)) {
      try {
        handlers.load(this.pendingModuleSnapshots[key]);
      } catch (e) {
        logSecurityEvent("PERSIST_MODULE_HYDRATE_ERROR", {
          key,
          error: (e as Error).message,
        });
      }
      delete this.pendingModuleSnapshots[key];
    }
  }

  public resolveOrBindPrivyWallet(params: {
    privyDid: string;
    preferredSolanaWallet?: string;
    emailOrSocial?: string;
  }): WalletAccount {
    const cleanDid = String(params.privyDid || "").trim();
    if (!cleanDid.startsWith("did:privy:")) {
      throw new HttpStatusError(400, "Invalid Privy DID");
    }

    let boundWallet = this.privyDidToWallet.get(cleanDid);
    if (!boundWallet) {
      const candidate =
        params.preferredSolanaWallet && isValidSolanaPubkey(params.preferredSolanaWallet.trim())
          ? params.preferredSolanaWallet.trim()
          : null;
      const alreadyBoundToOther =
        candidate !== null &&
        Array.from(this.privyDidToWallet.entries()).some(
          ([did, w]) => w === candidate && did !== cleanDid
        );
      boundWallet =
        candidate && !alreadyBoundToOther
          ? candidate
          : deriveDeterministicPrivyWallet(cleanDid);
      this.privyDidToWallet.set(cleanDid, boundWallet);
    }

    const acc = this.getOrCreateAuthenticatedWallet(
      boundWallet,
      sanitizeOptionalEmail(params.emailOrSocial)
    );
    if (acc.activeMode !== "DEVNET_LIVE") {
      acc.activeMode = "DEVNET_LIVE";
      acc.balanceUsd = acc.liveBalanceUsd;
    }
    this.markDirty();
    return acc;
  }

  public getPersistedSnapshot(): PersistedSnapshot {
    return this.buildPersistedSnapshot();
  }

  private buildPersistedSnapshot(): PersistedSnapshot {
    const moduleSnapshots: Record<string, unknown> = { ...this.pendingModuleSnapshots };
    for (const [key, handlers] of this.persistenceModules.entries()) {
      try {
        moduleSnapshots[key] = handlers.dump();
      } catch (e) {
        logSecurityEvent("PERSIST_MODULE_DUMP_ERROR", {
          key,
          error: (e as Error).message,
        });
      }
    }

    return {
      version: 2,
      savedAtMs: Date.now(),
      paused: this.paused,
      usedTxSigs: Array.from(this.usedTxSigs),
      wallets: Array.from(this.wallets.values()),
      positions: this.positions.slice(0, 2000),
      perpPositions: this.perpPositions.slice(0, 2000),
      restingOrders: this.restingOrders,
      roundHistory: this.roundHistory,
      privyDidBindings: Array.from(this.privyDidToWallet.entries()),
      catalystPositions: this.catalystPositions.slice(0, 2000),
      comboPositions: this.comboPositions.slice(0, 2000),
      subAccountCreditedLamports: Array.from(this.subAccountCreditedLamports.entries()),
      subAccountCreditedSplRaw: Array.from(this.subAccountCreditedSplRaw.entries()).map(
        ([k, v]) => [k, v.toString()] as [string, string]
      ),
      moduleSnapshots,
      demoVault: {
        totalAssetsUsd: this.demoVault.totalAssetsUsd,
        totalShares: this.demoVault.totalShares,
        sharesByWallet: Array.from(this.demoVault.sharesByWallet.entries()),
        cumulativeLpFeesUsd: this.demoVault.cumulativeLpFeesUsd,
        cumulativeMakerRebatesUsd: this.demoVault.cumulativeMakerRebatesUsd,
        cumulativeLvrSavedUsd: this.demoVault.cumulativeLvrSavedUsd,
        totalExternalInflowUsd: this.demoVault.totalExternalInflowUsd,
      },
      liveVault: {
        totalAssetsUsd: this.liveVault.totalAssetsUsd,
        totalShares: this.liveVault.totalShares,
        sharesByWallet: Array.from(this.liveVault.sharesByWallet.entries()),
        cumulativeLpFeesUsd: this.liveVault.cumulativeLpFeesUsd,
        cumulativeMakerRebatesUsd: this.liveVault.cumulativeMakerRebatesUsd,
        cumulativeLvrSavedUsd: this.liveVault.cumulativeLvrSavedUsd,
        totalExternalInflowUsd: this.liveVault.totalExternalInflowUsd,
      },
    };
  }

  public flushPersistedStateSync(): void {
    if (!this.persistPath && !this.neonStore) return;
    try {
      const snap = this.buildPersistedSnapshot();
      if (this.neonStore) {
        this.neonStore.queueSave(snap);
      }
      if (this.persistPath) {
        fs.mkdirSync(path.dirname(this.persistPath), { recursive: true });
        const tmp = `${this.persistPath}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(snap), "utf8");
        fs.renameSync(tmp, this.persistPath);
      }
      this.persistDirty = false;
    } catch (e) {
      logSecurityEvent("PERSIST_FLUSH_ERROR", { error: (e as Error).message });
    }
  }

  public applyPersistedSnapshot(raw: PersistedSnapshot): void {
    if (!raw || raw.version !== 2) return;
    this.paused = Boolean(raw.paused);
    this.usedTxSigs = new Set(raw.usedTxSigs || []);
    for (const w of raw.wallets || []) {
      this.wallets.set(w.wallet, w);
    }
    this.positions = raw.positions || [];
    this.perpPositions = raw.perpPositions || [];
    this.restingOrders = raw.restingOrders || [];
    this.roundHistory = raw.roundHistory || [];
    this.catalystPositions = Array.isArray(raw.catalystPositions) ? raw.catalystPositions : [];
    this.comboPositions = Array.isArray(raw.comboPositions) ? raw.comboPositions : [];
    this.privyDidToWallet = new Map(raw.privyDidBindings || []);
    this.subAccountCreditedLamports = new Map(raw.subAccountCreditedLamports || []);
    this.subAccountCreditedSplRaw = new Map(
      (raw.subAccountCreditedSplRaw || []).map(([k, v]) => [k, BigInt(v || "0")] as [string, bigint])
    );

    if (raw.moduleSnapshots && typeof raw.moduleSnapshots === "object") {
      for (const [key, data] of Object.entries(raw.moduleSnapshots)) {
        const mod = this.persistenceModules.get(key);
        if (mod) {
          try {
            mod.load(data);
          } catch (e) {
            logSecurityEvent("PERSIST_MODULE_LOAD_ERROR", {
              key,
              error: (e as Error).message,
            });
          }
        } else {
          this.pendingModuleSnapshots[key] = data;
        }
      }
    }

    const stripLegacySeed = (pool: ModeVaultPool) => {
      const userSharesSum = Array.from(pool.sharesByWallet.values()).reduce((a, b) => a + b, 0);
      if (pool.totalShares >= 250_000 && pool.totalShares - userSharesSum >= 249_999) {
        pool.totalShares = round6(Math.max(0, pool.totalShares - 250_000));
        pool.totalAssetsUsd = round6(Math.max(0, pool.totalAssetsUsd - 250_000));
        pool.totalExternalInflowUsd = round6(Math.max(0, pool.totalExternalInflowUsd - 250_000));
      }
    };

    if (raw.demoVault) {
      this.demoVault = {
        ...createInitialModeVaultPool(),
        ...raw.demoVault,
        sharesByWallet: new Map(raw.demoVault.sharesByWallet || []),
      };
      stripLegacySeed(this.demoVault);
    }
    if (raw.liveVault) {
      this.liveVault = {
        ...createInitialModeVaultPool(),
        ...raw.liveVault,
        sharesByWallet: new Map(raw.liveVault.sharesByWallet || []),
      };
      stripLegacySeed(this.liveVault);
    }

    // Refund or settle any stale pre-restart positions/orders whose round no longer exists
    for (const ord of this.restingOrders) {
      const r = this.rounds.get(ord.seriesId);
      if (!r || r.roundNumber !== ord.roundNumber) {
        const acc = this.wallets.get(ord.wallet);
        if (acc && ord.remainingLockedMarginUsd > 0) {
          this.creditAccount(acc, ord.mode, ord.remainingLockedMarginUsd);
        }
        ord.remainingLockedMarginUsd = 0;
      }
    }
    this.restingOrders = this.restingOrders.filter((o) => o.remainingLockedMarginUsd > 0);
  }

  private loadPersistedState(): void {
    if (!this.persistPath || !fs.existsSync(this.persistPath)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.persistPath, "utf8")) as PersistedSnapshot;
      this.applyPersistedSnapshot(raw);
    } catch (e) {
      logSecurityEvent("PERSIST_LOAD_ERROR", { error: (e as Error).message });
    }
  }
}
