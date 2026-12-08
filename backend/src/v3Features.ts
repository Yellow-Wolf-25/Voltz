import crypto from "node:crypto";
import { Request, Response, Router } from "express";
import { AccountMode, HttpStatusError, VoltEngine } from "./engine";
import { assertFinitePositive, requireAuth } from "./auth";
import { getCatalogMarketById } from "./marketsCatalog";

function round6(n: number): number {
  return Math.round(n * 1_000_000) / 1_000_000;
}

function sha256Hex(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

// ============================================================================
// 1. Prediction Credit (Borrow USDC up to 35% LTV against open pm-AMM shares)
// ============================================================================

export interface PredictionCreditLoan {
  id: string;
  wallet: string;
  mode: AccountMode;
  positionId: string;
  seriesId: string;
  side: "YES" | "NO";
  sharesPledged: number;
  valuationPrice: number;
  collateralValueUsd: number;
  maxLtvPct: number;
  principalUsd: number;
  interestAprPct: number;
  openedAtMs: number;
  status: "ACTIVE" | "REPAID" | "AUTO_SETTLED";
  repaidAtMs: number | null;
}

// ============================================================================
// 2. Odds-Armed Perp Auto-Exit (Anti-whipsaw N-tick hold + Min-depth guard)
// ============================================================================

export interface OddsAutoExitRule {
  id: string;
  wallet: string;
  perpPositionId: string;
  perpMarketId: string;
  watchSeriesId: string;
  watchSide: "YES" | "NO";
  direction: "ABOVE" | "BELOW";
  thresholdPct: number;
  holdTicks: number;
  minDepthUsd: number;
  consecutiveHits: number;
  status: "ARMED" | "TRIGGERED" | "CANCELLED";
  createdAtMs: number;
  triggeredAtMs: number | null;
  lastObservedPct: number | null;
  triggerSummary: string | null;
}

// ============================================================================
// 3. Hold-to-Earn Delta-Neutral Stock & Crypto Hedged Funding Vaults
// ============================================================================

export interface HedgedEarnVaultConfig {
  id: string;
  symbol: string;
  name: string;
  sector: "EQUITIES" | "CRYPTO";
  strategyLabel: string;
  fundingApyPct: number;
  feeApyPct: number;
  totalApyPct: number;
  hedgeRatio: string;
  riskTier: "Low" | "Moderate";
  apyKind: "LIVE_ENGINE" | "SIMULATED_DEVNET";
  apyBasisNote: string;
}

export interface HedgedEarnPosition {
  vaultId: string;
  wallet: string;
  mode: AccountMode;
  depositedUsd: number;
  accruedYieldUsd: number;
  depositedAtMs: number;
  lastAccrualMs: number;
}

const HEDGED_VAULT_CATALOG: readonly HedgedEarnVaultConfig[] = Object.freeze([
  {
    id: "EARN-NVDAX",
    symbol: "NVDAx",
    name: "NVIDIA Tokenized Equity Vault",
    sector: "EQUITIES",
    strategyLabel: "1x Spot NVDAx + 1x Short Perp Funding Capture",
    fundingApyPct: 10.8,
    feeApyPct: 0,
    totalApyPct: 10.8,
    hedgeRatio: "1.00x Delta-Neutral",
    riskTier: "Moderate",
    apyKind: "SIMULATED_DEVNET",
    apyBasisNote: "Approx. equity carry (~4.3% USD base + ~6.5% long-perp funding) + realized LP fees",
  },
  {
    id: "EARN-TSLAX",
    symbol: "TSLAx",
    name: "Tesla Tokenized Equity Vault",
    sector: "EQUITIES",
    strategyLabel: "1x Spot TSLAx + 1x Short Perp Funding Capture",
    fundingApyPct: 12.6,
    feeApyPct: 0,
    totalApyPct: 12.6,
    hedgeRatio: "1.00x Delta-Neutral",
    riskTier: "Moderate",
    apyKind: "SIMULATED_DEVNET",
    apyBasisNote: "Approx. equity carry (~4.3% USD base + ~8.3% long-perp funding) + realized LP fees",
  },
  {
    id: "EARN-AAPLX",
    symbol: "AAPLx",
    name: "Apple Tokenized Equity Vault",
    sector: "EQUITIES",
    strategyLabel: "1x Spot AAPLx + 1x Short Perp Funding Capture",
    fundingApyPct: 6.4,
    feeApyPct: 0,
    totalApyPct: 6.4,
    hedgeRatio: "1.00x Delta-Neutral",
    riskTier: "Low",
    apyKind: "SIMULATED_DEVNET",
    apyBasisNote: "Approx. equity carry (~4.3% USD base + ~2.1% long-perp funding) + realized LP fees",
  },
  {
    id: "EARN-SOL",
    symbol: "SOL",
    name: "Solana Delta-Neutral Funding Vault",
    sector: "CRYPTO",
    strategyLabel: "1x Spot SOL + 1x Short SOL-PERP Funding Capture",
    fundingApyPct: 8.76,
    feeApyPct: 0,
    totalApyPct: 8.76,
    hedgeRatio: "1.00x Delta-Neutral",
    riskTier: "Low",
    apyKind: "LIVE_ENGINE",
    apyBasisNote: "Live annualized SOL-PERP funding rate + realized vault fee velocity",
  },
  {
    id: "EARN-ETH",
    symbol: "ETH",
    name: "Ethereum Delta-Neutral Funding Vault",
    sector: "CRYPTO",
    strategyLabel: "1x Spot ETH + 1x Short ETH-PERP Funding Capture",
    fundingApyPct: 7.45,
    feeApyPct: 0,
    totalApyPct: 7.45,
    hedgeRatio: "1.00x Delta-Neutral",
    riskTier: "Low",
    apyKind: "LIVE_ENGINE",
    apyBasisNote: "Live annualized ETH-PERP funding rate + realized vault fee velocity",
  },
  {
    id: "EARN-BTC",
    symbol: "BTC",
    name: "Bitcoin Delta-Neutral Funding Vault",
    sector: "CRYPTO",
    strategyLabel: "1x Spot BTC + 1x Short BTC-PERP Funding Capture",
    fundingApyPct: 6.57,
    feeApyPct: 0,
    totalApyPct: 6.57,
    hedgeRatio: "1.00x Delta-Neutral",
    riskTier: "Low",
    apyKind: "LIVE_ENGINE",
    apyBasisNote: "Live annualized BTC-PERP funding rate + realized vault fee velocity",
  },
]);

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeLiveVaultCatalog(engine: VoltEngine): HedgedEarnVaultConfig[] {
  const st = engine.getFullState();
  const realizedFeeApy = round2(Math.max(0, st.lpVault.estimatedAprPct || 0));
  const perpByAsset = new Map(
    st.perpMarkets.map((p) => [p.marketId.split("-")[0].toUpperCase(), p])
  );

  return HEDGED_VAULT_CATALOG.map((cfg) => {
    if (cfg.sector === "CRYPTO") {
      const perp = perpByAsset.get(cfg.symbol.toUpperCase());
      const liveAnnualizedFunding = perp
        ? round2(
            Math.max(
              4.2,
              Math.min(65, Math.abs(perp.fundingRateHourlyPct) * 24 * 365)
            )
          )
        : cfg.fundingApyPct;
      return {
        ...cfg,
        fundingApyPct: liveAnnualizedFunding,
        feeApyPct: realizedFeeApy,
        totalApyPct: round2(liveAnnualizedFunding + realizedFeeApy),
        apyKind: "LIVE_ENGINE",
        apyBasisNote: `Live annualized ${cfg.symbol}-PERP funding (${liveAnnualizedFunding.toFixed(2)}%) + realized LP fees (${realizedFeeApy.toFixed(2)}%)`,
      };
    }
    return {
      ...cfg,
      feeApyPct: realizedFeeApy,
      totalApyPct: round2(cfg.fundingApyPct + realizedFeeApy),
      apyKind: "SIMULATED_DEVNET",
      apyBasisNote: `Oracle-implied Devnet equity carry (${cfg.fundingApyPct.toFixed(1)}%) + realized LP fees (${realizedFeeApy.toFixed(2)}%)`,
    };
  });
}

// ============================================================================
// 4. Odds Threshold Alerts
// ============================================================================

export interface OddsAlertRule {
  id: string;
  wallet: string;
  seriesId: string;
  side: "YES" | "NO";
  direction: "ABOVE" | "BELOW";
  thresholdPct: number;
  triggered: boolean;
  triggeredAtMs: number | null;
  triggeredPricePct: number | null;
  createdAtMs: number;
}

// ============================================================================
// V3 Feature Coordinator (attached to Router)
// ============================================================================

export class V3FeatureStore {
  public loans: PredictionCreditLoan[] = [];
  public autoExitRules: OddsAutoExitRule[] = [];
  public earnPositions: Map<string, HedgedEarnPosition> = new Map();
  public alerts: OddsAlertRule[] = [];
  private evalTimer: NodeJS.Timeout | null = null;

  constructor(private readonly engine: VoltEngine) {
    this.engine.registerExternalLockedUsdProvider((mode) => {
      let earnPrincipal = 0;
      for (const pos of this.earnPositions.values()) {
        if (pos.mode === mode && pos.depositedUsd > 0) {
          earnPrincipal += pos.depositedUsd;
        }
      }
      let activeLoans = 0;
      for (const l of this.loans) {
        if (l.mode === mode && l.status === "ACTIVE") {
          activeLoans += l.principalUsd;
        }
      }
      return round6(earnPrincipal - activeLoans);
    });

    this.engine.registerPersistenceModule("v3Features", {
      dump: () => ({
        loans: this.loans.slice(0, 1000),
        autoExitRules: this.autoExitRules.slice(0, 1000),
        earnPositions: Array.from(this.earnPositions.entries()),
        alerts: this.alerts.slice(0, 1000),
      }),
      load: (raw) => {
        if (!raw || typeof raw !== "object") return;
        const data = raw as {
          loans?: PredictionCreditLoan[];
          autoExitRules?: OddsAutoExitRule[];
          earnPositions?: Array<[string, HedgedEarnPosition]>;
          alerts?: OddsAlertRule[];
        };
        if (Array.isArray(data.loans)) this.loans = data.loans;
        if (Array.isArray(data.autoExitRules)) this.autoExitRules = data.autoExitRules;
        if (Array.isArray(data.earnPositions)) {
          this.earnPositions = new Map(data.earnPositions);
        }
        if (Array.isArray(data.alerts)) this.alerts = data.alerts;
      },
    });
  }

  public startBackgroundEvaluator(): void {
    if (this.evalTimer) return;
    this.evalTimer = setInterval(() => {
      this.evaluateTick();
    }, 2000);
    if (typeof this.evalTimer.unref === "function") {
      this.evalTimer.unref();
    }
  }

  public stop(): void {
    if (this.evalTimer) {
      clearInterval(this.evalTimer);
      this.evalTimer = null;
    }
  }

  private getEarnKey(vaultId: string, wallet: string, mode: AccountMode): string {
    return `${mode}:${vaultId}:${wallet}`;
  }

  /**
   * Computes conservative collateral valuation `min(spot, EMA, Fair)` and expiry-tapered max LTV.
   */
  public quotePositionCredit(wallet: string, positionId: string): {
    positionId: string;
    seriesId: string;
    side: "YES" | "NO";
    shares: number;
    spotPrice: number;
    emaPrice: number;
    fairPrice: number;
    conservativePrice: number;
    collateralValueUsd: number;
    timeRemainingRatio: number;
    maxLtvPct: number;
    maxBorrowUsd: number;
    existingDebtUsd: number;
    availableBorrowUsd: number;
  } {
    const state = this.engine.getFullState(wallet);
    const pos = state.user?.positions.find((p) => p.id === positionId && !p.settled);
    if (!pos) {
      throw new HttpStatusError(404, "Open prediction position not found");
    }
    const round = state.markets.find((m) => m.seriesId === pos.seriesId);
    if (!round) {
      throw new HttpStatusError(404, "Active market round not found");
    }

    const spotYes = round.yesPrice;
    const fairYes = round.fairYesProb;
    const hist = round.chartHistory.slice(-5);
    const emaYes =
      hist.length > 0
        ? hist.reduce((s, pt) => s + pt.yesProb, 0) / hist.length
        : spotYes;

    const spotPrice = pos.side === "YES" ? spotYes : 1 - spotYes;
    const emaPrice = pos.side === "YES" ? emaYes : 1 - emaYes;
    const fairPrice = pos.side === "YES" ? fairYes : 1 - fairYes;
    const conservativePrice = round6(Math.max(0.02, Math.min(spotPrice, emaPrice, fairPrice)));
    const collateralValueUsd = round6(pos.shares * conservativePrice);

    const totalDuration = Math.max(1, round.expiryMs - round.startMs);
    const remainingMs = Math.max(0, round.expiryMs - Date.now());
    const timeRemainingRatio = Math.max(0, Math.min(1, remainingMs / totalDuration));

    // LTV ramps down linearly to 0% inside final 15% of round window
    const rawLtv =
      timeRemainingRatio >= 0.15 ? 35 : round6(35 * (timeRemainingRatio / 0.15));
    const maxLtvPct = Math.max(0, Math.min(35, Number(rawLtv.toFixed(2))));
    const maxBorrowUsd = round6(collateralValueUsd * (maxLtvPct / 100));

    const existingDebtUsd = round6(
      this.loans
        .filter((l) => l.positionId === positionId && l.status === "ACTIVE")
        .reduce((s, l) => s + l.principalUsd, 0)
    );
    const availableBorrowUsd = round6(Math.max(0, maxBorrowUsd - existingDebtUsd));

    return {
      positionId: pos.id,
      seriesId: pos.seriesId,
      side: pos.side,
      shares: pos.shares,
      spotPrice: round6(spotPrice),
      emaPrice: round6(emaPrice),
      fairPrice: round6(fairPrice),
      conservativePrice,
      collateralValueUsd,
      timeRemainingRatio: round6(timeRemainingRatio),
      maxLtvPct,
      maxBorrowUsd,
      existingDebtUsd,
      availableBorrowUsd,
    };
  }

  /**
   * Evaluates armed Odds-Armed Perp Auto-Exit rules and Odds Alerts against live pm-AMM markets.
   */
  public evaluateTick(): void {
    const state = this.engine.getFullState();
    const now = Date.now();
    const marketBySeries = new Map(state.markets.map((m) => [m.seriesId, m]));

    // 1. Evaluate Odds-Armed Perp Auto-Exit rules
    for (const rule of this.autoExitRules) {
      if (rule.status !== "ARMED") continue;
      const round = marketBySeries.get(rule.watchSeriesId);
      if (!round) continue;

      const observedPct = Number(
        ((rule.watchSide === "YES" ? round.yesPrice : round.noPrice) * 100).toFixed(2)
      );
      rule.lastObservedPct = observedPct;

      const conditionMet =
        rule.direction === "ABOVE"
          ? observedPct >= rule.thresholdPct
          : observedPct <= rule.thresholdPct;
      const depthMet = round.lEff >= rule.minDepthUsd;

      if (conditionMet && depthMet) {
        rule.consecutiveHits += 1;
        if (rule.consecutiveHits >= rule.holdTicks) {
          try {
            this.engine.closePerpPosition(rule.wallet, rule.perpPositionId);
            rule.status = "TRIGGERED";
            rule.triggeredAtMs = now;
            rule.triggerSummary = `Auto-closed ${rule.perpMarketId} when ${rule.watchSeriesId} ${rule.watchSide} held ${rule.direction.toLowerCase()} ${rule.thresholdPct}% (${observedPct}%) for ${rule.holdTicks} ticks.`;
          } catch {
            // Position may already be closed
            rule.status = "CANCELLED";
          }
        }
      } else {
        rule.consecutiveHits = 0;
      }
    }

    // 2. Evaluate Odds Threshold Alerts
    for (const alert of this.alerts) {
      if (alert.triggered) continue;
      const round = marketBySeries.get(alert.seriesId);
      if (!round) continue;
      const pct = Number(
        ((alert.side === "YES" ? round.yesPrice : round.noPrice) * 100).toFixed(2)
      );
      const hit =
        alert.direction === "ABOVE" ? pct >= alert.thresholdPct : pct <= alert.thresholdPct;
      if (hit) {
        alert.triggered = true;
        alert.triggeredAtMs = now;
        alert.triggeredPricePct = pct;
      }
    }

    // 3. Accrue live funding yield on real Hold-to-Earn deposits
    const liveCatalog = computeLiveVaultCatalog(this.engine);
    for (const pos of this.earnPositions.values()) {
      if (pos.depositedUsd <= 0) continue;
      const cfg = liveCatalog.find((v) => v.id === pos.vaultId);
      if (!cfg) continue;
      const dtSec = Math.max(0, (now - pos.lastAccrualMs) / 1000);
      if (dtSec <= 0) continue;
      const yieldDelta = round6(
        pos.depositedUsd * (cfg.totalApyPct / 100) * (dtSec / (365.25 * 86400))
      );
      pos.accruedYieldUsd = round6(pos.accruedYieldUsd + yieldDelta);
      pos.lastAccrualMs = now;
    }
  }

  public getEarnVaultSummary(wallet?: string, mode: AccountMode = "DEVNET_LIVE") {
    const now = Date.now();
    const liveCatalog = computeLiveVaultCatalog(this.engine);
    // Accrue up to now
    for (const pos of this.earnPositions.values()) {
      if (pos.depositedUsd <= 0) continue;
      const cfg = liveCatalog.find((v) => v.id === pos.vaultId);
      if (!cfg) continue;
      const dtSec = Math.max(0, (now - pos.lastAccrualMs) / 1000);
      if (dtSec > 0) {
        pos.accruedYieldUsd = round6(
          pos.accruedYieldUsd +
            pos.depositedUsd * (cfg.totalApyPct / 100) * (dtSec / (365.25 * 86400))
        );
        pos.lastAccrualMs = now;
      }
    }

    return liveCatalog.map((cfg) => {
      let realTvlUsd = 0;
      let userDepositedUsd = 0;
      let userAccruedYieldUsd = 0;
      for (const pos of this.earnPositions.values()) {
        if (pos.vaultId === cfg.id && pos.mode === mode) {
          realTvlUsd = round6(realTvlUsd + pos.depositedUsd + pos.accruedYieldUsd);
          if (wallet && pos.wallet === wallet) {
            userDepositedUsd = round6(pos.depositedUsd);
            userAccruedYieldUsd = round6(pos.accruedYieldUsd);
          }
        }
      }
      return {
        ...cfg,
        acceptedAssets: ["USDC", cfg.symbol],
        realTvlUsd,
        userDepositedUsd,
        userAccruedYieldUsd,
      };
    });
  }

  public depositToEarnVault(wallet: string, vaultId: string, amountUsd: number) {
    const cfg = HEDGED_VAULT_CATALOG.find((v) => v.id === vaultId);
    if (!cfg) throw new HttpStatusError(404, "Earn vault not found");
    const amt = round6(assertFinitePositive(amountUsd, "amountUsd", 1, 100_000));
    const acc = this.engine.getOrCreateAuthenticatedWallet(wallet);
    const mode = acc.activeMode;

    // Debit user's balance via engine balance check
    const avail = mode === "DEMO" ? acc.demoBalanceUsd : acc.liveBalanceUsd;
    if (avail + 1e-6 < amt) {
      throw new HttpStatusError(400, `Insufficient ${mode} balance ($${avail.toFixed(2)} available)`);
    }
    if (mode === "DEMO") {
      acc.demoBalanceUsd = round6(acc.demoBalanceUsd - amt);
    } else {
      acc.liveBalanceUsd = round6(acc.liveBalanceUsd - amt);
    }
    acc.balanceUsd = mode === "DEMO" ? acc.demoBalanceUsd : acc.liveBalanceUsd;

    const key = this.getEarnKey(vaultId, acc.wallet, mode);
    const now = Date.now();
    const existing = this.earnPositions.get(key);
    if (existing) {
      existing.depositedUsd = round6(existing.depositedUsd + amt);
      existing.lastAccrualMs = now;
    } else {
      this.earnPositions.set(key, {
        vaultId,
        wallet: acc.wallet,
        mode,
        depositedUsd: amt,
        accruedYieldUsd: 0,
        depositedAtMs: now,
        lastAccrualMs: now,
      });
    }

    return {
      vault: cfg,
      position: this.earnPositions.get(key)!,
      account: acc,
    };
  }

  public withdrawFromEarnVault(wallet: string, vaultId: string, amountUsd: number) {
    const cfg = HEDGED_VAULT_CATALOG.find((v) => v.id === vaultId);
    if (!cfg) throw new HttpStatusError(404, "Earn vault not found");
    const acc = this.engine.getOrCreateAuthenticatedWallet(wallet);
    const mode = acc.activeMode;
    const key = this.getEarnKey(vaultId, acc.wallet, mode);
    const pos = this.earnPositions.get(key);
    if (!pos || pos.depositedUsd <= 0) {
      throw new HttpStatusError(400, "No active deposit in this vault");
    }

    const totalAvail = round6(pos.depositedUsd + pos.accruedYieldUsd);
    const reqAmt = round6(Math.min(totalAvail, assertFinitePositive(amountUsd, "amountUsd", 0.01, 100_000)));
    const yieldPortion = Math.min(pos.accruedYieldUsd, reqAmt);
    const principalPortion = round6(reqAmt - yieldPortion);

    pos.accruedYieldUsd = round6(Math.max(0, pos.accruedYieldUsd - yieldPortion));
    pos.depositedUsd = round6(Math.max(0, pos.depositedUsd - principalPortion));
    pos.lastAccrualMs = Date.now();

    if (mode === "DEMO") {
      acc.demoBalanceUsd = round6(acc.demoBalanceUsd + reqAmt);
    } else {
      acc.liveBalanceUsd = round6(acc.liveBalanceUsd + reqAmt);
    }
    acc.balanceUsd = mode === "DEMO" ? acc.demoBalanceUsd : acc.liveBalanceUsd;
    if (yieldPortion > 0) {
      this.engine.adjustExternalInflow(mode, round6(yieldPortion));
    }

    return {
      withdrawnUsd: reqAmt,
      yieldClaimedUsd: round6(yieldPortion),
      remainingDepositedUsd: pos.depositedUsd,
      account: acc,
    };
  }
}

// ============================================================================
// Register V3 Routes on `/api/v2` Router
// ============================================================================

export function registerV3Routes(
  router: Router,
  engine: VoltEngine,
  onMutate?: () => void
): V3FeatureStore {
  const store = new V3FeatureStore(engine);
  store.startBackgroundEvaluator();

  // --------------------------------------------------------------------------
  // 1. Prediction Credit (Borrow / Repay USDC against open pm-AMM shares)
  // --------------------------------------------------------------------------
  router.get("/credit/positions", (req: Request, res: Response) => {
    const wallet = String(req.query.wallet || "").trim();
    if (!wallet) {
      res.json({ ok: true, loans: [], quotes: [] });
      return;
    }
    const state = engine.getFullState(wallet);
    const openPositions = (state.user?.positions || []).filter((p) => !p.settled);
    const quotes = openPositions
      .map((p) => {
        try {
          return store.quotePositionCredit(wallet, p.id);
        } catch {
          return null;
        }
      })
      .filter((x) => x !== null);
    const loans = store.loans.filter((l) => l.wallet === wallet).slice(0, 50);
    res.json({ ok: true, loans, quotes });
  });

  router.post("/credit/borrow", requireAuth, (req: Request, res: Response) => {
    try {
      const { positionId, borrowUsd } = req.body || {};
      const wallet = req.auth!.wallet;
      const quote = store.quotePositionCredit(wallet, String(positionId || ""));
      const amount = round6(assertFinitePositive(Number(borrowUsd), "borrowUsd", 1, 50_000));
      if (amount > quote.availableBorrowUsd + 1e-6) {
        throw new HttpStatusError(
          400,
          `Requested $${amount.toFixed(2)} exceeds available LTV credit ($${quote.availableBorrowUsd.toFixed(2)} at ${quote.maxLtvPct}% max LTV)`
        );
      }

      const acc = engine.getOrCreateAuthenticatedWallet(wallet);
      const mode = acc.activeMode;
      if (mode === "DEMO") {
        acc.demoBalanceUsd = round6(acc.demoBalanceUsd + amount);
      } else {
        acc.liveBalanceUsd = round6(acc.liveBalanceUsd + amount);
      }
      acc.balanceUsd = mode === "DEMO" ? acc.demoBalanceUsd : acc.liveBalanceUsd;

      const loan: PredictionCreditLoan = {
        id: `crd-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`,
        wallet,
        mode,
        positionId: quote.positionId,
        seriesId: quote.seriesId,
        side: quote.side,
        sharesPledged: quote.shares,
        valuationPrice: quote.conservativePrice,
        collateralValueUsd: quote.collateralValueUsd,
        maxLtvPct: quote.maxLtvPct,
        principalUsd: amount,
        interestAprPct: 6.5,
        openedAtMs: Date.now(),
        status: "ACTIVE",
        repaidAtMs: null,
      };
      store.loans.unshift(loan);
      onMutate?.();
      res.json({ ok: true, loan, account: acc });
    } catch (e) {
      const status = e instanceof HttpStatusError ? e.statusCode : 400;
      res.status(status).json({ ok: false, error: (e as Error).message });
    }
  });

  router.post("/credit/repay", requireAuth, (req: Request, res: Response) => {
    try {
      const { loanId } = req.body || {};
      const wallet = req.auth!.wallet;
      const loan = store.loans.find((l) => l.id === String(loanId || "") && l.wallet === wallet);
      if (!loan || loan.status !== "ACTIVE") {
        throw new HttpStatusError(404, "Active credit loan not found");
      }
      const acc = engine.getOrCreateAuthenticatedWallet(wallet);
      const avail = loan.mode === "DEMO" ? acc.demoBalanceUsd : acc.liveBalanceUsd;
      if (avail + 1e-6 < loan.principalUsd) {
        throw new HttpStatusError(
          400,
          `Need $${loan.principalUsd.toFixed(2)} to repay loan ($${avail.toFixed(2)} available)`
        );
      }
      if (loan.mode === "DEMO") {
        acc.demoBalanceUsd = round6(acc.demoBalanceUsd - loan.principalUsd);
      } else {
        acc.liveBalanceUsd = round6(acc.liveBalanceUsd - loan.principalUsd);
      }
      acc.balanceUsd = acc.activeMode === "DEMO" ? acc.demoBalanceUsd : acc.liveBalanceUsd;
      loan.status = "REPAID";
      loan.repaidAtMs = Date.now();
      onMutate?.();
      res.json({ ok: true, loan, account: acc });
    } catch (e) {
      const status = e instanceof HttpStatusError ? e.statusCode : 400;
      res.status(status).json({ ok: false, error: (e as Error).message });
    }
  });

  // --------------------------------------------------------------------------
  // 2. Yield-Bearing Outcome Shares ("Boost Without Paying Extra")
  // --------------------------------------------------------------------------
  router.get("/yield/boost-calc", (req: Request, res: Response) => {
    const stakeUsd = Math.max(1, Math.min(100_000, Number(req.query.stakeUsd || 100)));
    const entryProb = Math.max(0.05, Math.min(0.95, Number(req.query.entryProb || 0.5)));
    const daysHeld = Math.max(1, Math.min(365, Number(req.query.daysHeld || 30)));
    const baseApyPct = 4.5;

    const baseShares = round6(stakeUsd / entryProb);
    const yieldUsd = round6(stakeUsd * (baseApyPct / 100) * (daysHeld / 365));
    const bonusOutcomeShares = round6(yieldUsd / entryProb);
    const boostedTotalShares = round6(baseShares + bonusOutcomeShares);
    const effectiveApyIfWinPct = Number((baseApyPct / entryProb).toFixed(2));
    const extraPayoutIfWinUsd = round6(bonusOutcomeShares * 1.0);

    res.json({
      ok: true,
      stakeUsd,
      entryProb,
      daysHeld,
      simpleApyPct: baseApyPct,
      effectiveApyIfWinPct,
      baseShares,
      bonusOutcomeShares,
      boostedTotalShares,
      extraPayoutIfWinUsd,
    });
  });

  // --------------------------------------------------------------------------
  // 3. Odds-Armed Perp Auto-Exit
  // --------------------------------------------------------------------------
  router.get("/perps/auto-exit", (req: Request, res: Response) => {
    const wallet = String(req.query.wallet || "").trim();
    const rules = wallet
      ? store.autoExitRules.filter((r) => r.wallet === wallet)
      : store.autoExitRules.slice(0, 50);
    res.json({ ok: true, rules });
  });

  router.post("/perps/auto-exit", requireAuth, (req: Request, res: Response) => {
    try {
      const {
        perpPositionId,
        watchSeriesId,
        watchSide,
        direction,
        thresholdPct,
        holdTicks,
        minDepthUsd,
      } = req.body || {};
      const wallet = req.auth!.wallet;
      const state = engine.getFullState(wallet);
      const perp = state.user?.perpPositions.find(
        (p) => p.id === String(perpPositionId || "") && !p.closed
      );
      if (!perp) {
        throw new HttpStatusError(404, "Open perpetual position not found");
      }
      const series = state.markets.find((m) => m.seriesId === String(watchSeriesId || ""));
      if (!series) {
        throw new HttpStatusError(404, "Prediction market series not found");
      }
      const pct = Math.max(5, Math.min(95, Number(thresholdPct || 65)));
      const ticks = Math.max(1, Math.min(10, Math.round(Number(holdTicks || 2))));
      const depth = Math.max(0, Math.min(500_000, Number(minDepthUsd ?? 5000)));

      const rule: OddsAutoExitRule = {
        id: `aex-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`,
        wallet,
        perpPositionId: perp.id,
        perpMarketId: perp.marketId,
        watchSeriesId: series.seriesId,
        watchSide: watchSide === "NO" ? "NO" : "YES",
        direction: direction === "BELOW" ? "BELOW" : "ABOVE",
        thresholdPct: pct,
        holdTicks: ticks,
        minDepthUsd: depth,
        consecutiveHits: 0,
        status: "ARMED",
        createdAtMs: Date.now(),
        triggeredAtMs: null,
        lastObservedPct: Number(
          ((watchSide === "NO" ? series.noPrice : series.yesPrice) * 100).toFixed(2)
        ),
        triggerSummary: null,
      };
      store.autoExitRules.unshift(rule);
      onMutate?.();
      res.json({ ok: true, rule });
    } catch (e) {
      const status = e instanceof HttpStatusError ? e.statusCode : 400;
      res.status(status).json({ ok: false, error: (e as Error).message });
    }
  });

  router.delete("/perps/auto-exit/:id", requireAuth, (req: Request, res: Response) => {
    const rule = store.autoExitRules.find(
      (r) => r.id === req.params.id && r.wallet === req.auth!.wallet
    );
    if (!rule) {
      res.status(404).json({ ok: false, error: "Auto-exit rule not found" });
      return;
    }
    rule.status = "CANCELLED";
    onMutate?.();
    res.json({ ok: true, rule });
  });

  // --------------------------------------------------------------------------
  // 4. Hold-to-Earn Stock & Crypto Hedged Funding Vaults
  // --------------------------------------------------------------------------
  router.get("/earn/vaults", (req: Request, res: Response) => {
    const wallet = String(req.query.wallet || "").trim() || undefined;
    const mode: AccountMode = req.query.mode === "DEMO" ? "DEMO" : "DEVNET_LIVE";
    const vaults = store.getEarnVaultSummary(wallet, mode);
    const totalRealTvlUsd = round6(vaults.reduce((s, v) => s + v.realTvlUsd, 0));
    res.json({ ok: true, mode, totalRealTvlUsd, vaults });
  });

  router.post("/earn/deposit", requireAuth, (req: Request, res: Response) => {
    try {
      const { vaultId, amountUsd } = req.body || {};
      const result = store.depositToEarnVault(
        req.auth!.wallet,
        String(vaultId || ""),
        Number(amountUsd)
      );
      onMutate?.();
      res.json({ ok: true, ...result });
    } catch (e) {
      const status = e instanceof HttpStatusError ? e.statusCode : 400;
      res.status(status).json({ ok: false, error: (e as Error).message });
    }
  });

  router.post("/earn/deposit-spl", requireAuth, async (req: Request, res: Response) => {
    try {
      const { vaultId, amountUsd } = req.body || {};
      const wallet = req.auth!.wallet;
      try {
        await engine.syncSubAccountDeposit({ wallet });
      } catch {
        // Proceed if balance was already synced
      }
      const result = store.depositToEarnVault(
        wallet,
        String(vaultId || ""),
        Number(amountUsd)
      );
      onMutate?.();
      res.json({ ok: true, ...result });
    } catch (e) {
      const status = e instanceof HttpStatusError ? e.statusCode : 400;
      res.status(status).json({ ok: false, error: (e as Error).message });
    }
  });

  router.post("/earn/withdraw", requireAuth, (req: Request, res: Response) => {
    try {
      const { vaultId, amountUsd } = req.body || {};
      const result = store.withdrawFromEarnVault(
        req.auth!.wallet,
        String(vaultId || ""),
        Number(amountUsd)
      );
      onMutate?.();
      res.json({ ok: true, ...result });
    } catch (e) {
      const status = e instanceof HttpStatusError ? e.statusCode : 400;
      res.status(status).json({ ok: false, error: (e as Error).message });
    }
  });

  // --------------------------------------------------------------------------
  // 5. Odds Threshold Alerts + 5-Stage Settlement Stepper & SHA-256 Proof
  // --------------------------------------------------------------------------
  router.get("/alerts", (req: Request, res: Response) => {
    const wallet = String(req.query.wallet || "").trim();
    const list = wallet
      ? store.alerts.filter((a) => a.wallet === wallet)
      : store.alerts.slice(0, 50);
    res.json({ ok: true, alerts: list });
  });

  router.post("/alerts", requireAuth, (req: Request, res: Response) => {
    const { seriesId, side, direction, thresholdPct } = req.body || {};
    const alert: OddsAlertRule = {
      id: `alt-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`,
      wallet: req.auth!.wallet,
      seriesId: String(seriesId || "SOL-15M").slice(0, 32),
      side: side === "NO" ? "NO" : "YES",
      direction: direction === "BELOW" ? "BELOW" : "ABOVE",
      thresholdPct: Math.max(2, Math.min(98, Number(thresholdPct || 65))),
      triggered: false,
      triggeredAtMs: null,
      triggeredPricePct: null,
      createdAtMs: Date.now(),
    };
    store.alerts.unshift(alert);
    onMutate?.();
    res.json({ ok: true, alert });
  });

  router.delete("/alerts/:id", requireAuth, (req: Request, res: Response) => {
    const idx = store.alerts.findIndex(
      (a) => a.id === req.params.id && a.wallet === req.auth!.wallet
    );
    if (idx === -1) {
      res.status(404).json({ ok: false, error: "Alert not found" });
      return;
    }
    store.alerts.splice(idx, 1);
    onMutate?.();
    res.json({ ok: true });
  });

  router.get("/markets/:id/settlement-proof", (req: Request, res: Response) => {
    const market = getCatalogMarketById(String(req.params.id || ""));
    if (!market) {
      res.status(404).json({ ok: false, error: "Catalog market not found" });
      return;
    }
    const stageIdx =
      market.status === "OPEN"
        ? 0
        : market.status === "DISPUTE_WINDOW"
        ? 3
        : 4;
    const stages = [
      { key: "OPEN", label: "Market Open", description: "Active pm-AMM + CLOB liquidity" },
      { key: "LOCKED", label: "Entry Locked", description: "Trading halted prior to oracle snapshot" },
      { key: "PROPOSED", label: "Outcome Proposed", description: "Primary oracle & SHA-256 evidence digest posted" },
      { key: "DISPUTE", label: `Dispute Window (${market.disputeWindowHours}h)`, description: "2-of-3 guardian challenge & invalid-refund check" },
      { key: "FINALIZED", label: "Finalized & Auto-Paid", description: "100% USDC settlement or full invalid refund" },
    ];
    const evidencePayload = JSON.stringify({
      marketId: market.id,
      resolutionSource: market.resolutionSource,
      resolutionTime: market.resolutionTime,
      disputeWindowHours: market.disputeWindowHours,
      status: market.status,
    });
    const evidenceHash = sha256Hex(evidencePayload);

    res.json({
      ok: true,
      marketId: market.id,
      title: market.title,
      status: market.status,
      currentStageIndex: stageIdx,
      stages,
      resolutionSource: market.resolutionSource,
      resolutionTime: market.resolutionTime,
      disputeWindowHours: market.disputeWindowHours,
      invalidRefundRule: market.invalidRefundRule,
      evidenceSha256: evidenceHash,
      memoProgram: "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
    });
  });

  return store;
}
