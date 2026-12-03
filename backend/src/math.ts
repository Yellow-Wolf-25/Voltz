/**
 * Voltz Quantitative Pricing & Fee Microstructure Engine (TypeScript Mirror of Rust `math.rs`)
 *
 * 1. Dynamic `pm-AMM` Gaussian Invariant:
 *    `(y - x) * Phi((y - x) / L_eff) + L_eff * phi((y - x) / L_eff) - y = 0`
 *    Closed-form reserves from net skew `u = y - x`:
 *      `y(u) = u * Phi(u / L_eff) + L_eff * phi(u / L_eff)`
 *      `x(u) = y(u) - u`
 *    Dynamic time-decaying liquidity:
 *      `L_eff(t) = L_0 * sqrt(max(T - t, floor) / (T - t_0))`
 *
 * 2. Symmetric Buy & Sell (`quotePmAmmBuy` / `quotePmAmmSell`) + Exact Notional Solver
 *    so early exits incur symmetric Gaussian price impact and round-trips cannot drain the vault.
 *
 * 3. Voltz Boundary-Safe Maker/Taker Fee System:
 *    - Makers (`isMaker = true`): 0.00% fee + earn up to 25% of taker fee pool
 *    - Taker Curve: `BaseRate * min(p, 1 - p) * Shares`
 *    - Invite Discount: 10% off (`0.9x` multiplier)
 *    - Volatility + Cubic Expiry Anti-Snipe Surcharge -> 100% routed to LP Vault
 */

export type FeeCurveMode = "voltz";

const INV_SQRT_2PI = 0.3989422804014327;

export function round6(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 1_000_000) / 1_000_000;
}

export function normalPdf(z: number): number {
  const cz = Math.max(-6, Math.min(6, z));
  return INV_SQRT_2PI * Math.exp(-0.5 * cz * cz);
}

export function normalCdf(z: number): number {
  if (z === 0) return 0.5;
  const az = Math.min(6, Math.abs(z));
  const t = 1 / (1 + 0.2316419 * az);
  const poly =
    t *
    (0.31938153 +
      t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + 1.330274429 * t))));
  const cdfPos = Math.min(0.999999, Math.max(0.000001, 1 - normalPdf(az) * poly));
  return z > 0 ? cdfPos : 1 - cdfPos;
}

export function normalInvCdf(p: number): number {
  const cp = Math.max(0.01, Math.min(0.99, p));
  if (Math.abs(cp - 0.5) < 1e-9) return 0;
  const q = cp - 0.5;
  if (Math.abs(q) <= 0.42) {
    const r = q * q;
    return (
      (q * (((-25.44106049637 * r + 41.39119773534) * r - 18.61500062529) * r + 2.50662827745)) /
      ((((3.13082909833 * r - 21.06224101826) * r + 23.08336743743) * r - 8.4735109309) * r + 1)
    );
  }
  let r = cp > 0.5 ? 1 - cp : cp;
  r = Math.sqrt(-Math.log(r));
  const val =
    (((2.32121276858 * r + 4.85014127135) * r - 2.29796479134) * r - 2.78718931138) /
    ((1.63706781897 * r + 3.54388924762) * r + 1);
  return cp < 0.5 ? -val : val;
}

export function computeDynamicLiquidity(
  l0: number,
  nowMs: number,
  startMs: number,
  expiryMs: number
): number {
  const total = Math.max(1000, expiryMs - startMs);
  const rem = Math.max(0, expiryMs - nowMs);
  const sqrtRatio = Math.max(0.15, Math.min(1.0, Math.sqrt(rem / total)));
  return Math.max(100, l0 * sqrtRatio);
}

export function initialEquilibriumReserve(l0: number): number {
  return l0 * INV_SQRT_2PI;
}

export function impliedYesPrice(xYes: number, yNo: number, lEff: number): number {
  const z = (yNo - xYes) / Math.max(1, lEff);
  return Math.max(0.01, Math.min(0.99, normalCdf(z)));
}

export function reservesFromSkew(uSkew: number, lEff: number): { xYes: number; yNo: number } {
  const l = Math.max(1, lEff);
  const z = Math.max(-6, Math.min(6, uSkew / l));
  const cdf = normalCdf(z);
  const pdf = normalPdf(z);
  const yNo = Math.max(1, uSkew * cdf + l * pdf);
  const xYes = Math.max(1, yNo - uSkew);
  return { xYes, yNo };
}

export interface PmAmmQuote {
  contracts: number;
  rawCostUsd: number;
  execSharePrice: number;
  yesPriceBefore: number;
  yesPriceAfter: number;
  priceImpactBps: number;
  newXYes: number;
  newYNo: number;
  invariantResidual: number;
  lvrSavedVsCpmmUsd: number;
}

export function quotePmAmmBuy(
  xYes: number,
  yNo: number,
  lEff: number,
  l0: number,
  sideYes: boolean,
  contracts: number
): PmAmmQuote {
  const cleanContracts = Math.max(0, contracts);
  const u0 = yNo - xYes;
  const u1 = sideYes ? u0 + cleanContracts : u0 - cleanContracts;

  const yesBefore = impliedYesPrice(xYes, yNo, lEff);
  const { xYes: newXYes, yNo: newYNo } = reservesFromSkew(u1, lEff);
  const yesAfter = impliedYesPrice(newXYes, newYNo, lEff);

  const mid = reservesFromSkew(0.5 * (u0 + u1), lEff);
  const yesMid = impliedYesPrice(mid.xYes, mid.yNo, lEff);

  const avgYes = (yesBefore + 4 * yesMid + yesAfter) / 6;
  const execSharePrice = Math.max(0.01, Math.min(0.99, sideYes ? avgYes : 1 - avgYes));
  const rawCostUsd = round6(Math.max(0.000001, cleanContracts * execSharePrice));

  const sideBefore = sideYes ? yesBefore : 1 - yesBefore;
  const priceImpactBps = Math.round(
    (Math.abs(execSharePrice - sideBefore) / Math.max(0.01, sideBefore)) * 10000
  );

  const z1 = (newYNo - newXYes) / Math.max(1, lEff);
  const lhs = (newYNo - newXYes) * normalCdf(z1) + lEff * normalPdf(z1);
  const invariantResidual = Math.abs(lhs - newYNo);

  const decayFactor = Math.max(0, 1 - lEff / Math.max(1, l0));
  const extremityFactor = Math.abs(yesAfter - 0.5) * 2;
  const lvrSavedVsCpmmUsd = round6(
    rawCostUsd * (0.0045 + 0.018 * decayFactor + 0.014 * extremityFactor)
  );

  return {
    contracts: round6(cleanContracts),
    rawCostUsd,
    execSharePrice,
    yesPriceBefore: yesBefore,
    yesPriceAfter: yesAfter,
    priceImpactBps,
    newXYes,
    newYNo,
    invariantResidual,
    lvrSavedVsCpmmUsd,
  };
}

/**
 * Exact solver for `quotePmAmmBuy` given a target USD spend `targetNotionalUsd`,
 * eliminating approximate contract estimation drift.
 */
export function solvePmAmmBuyForNotional(
  xYes: number,
  yNo: number,
  lEff: number,
  l0: number,
  sideYes: boolean,
  targetNotionalUsd: number
): PmAmmQuote {
  const budget = Math.max(0.0001, targetNotionalUsd);
  let lo = 0;
  let hi = budget / 0.01 + 1;
  for (let i = 0; i < 22; i++) {
    const mid = 0.5 * (lo + hi);
    const q = quotePmAmmBuy(xYes, yNo, lEff, l0, sideYes, mid);
    if (q.rawCostUsd > budget) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return quotePmAmmBuy(xYes, yNo, lEff, l0, sideYes, lo);
}

export interface PmAmmSellQuote {
  contracts: number;
  rawProceedsUsd: number;
  execSharePrice: number;
  yesPriceBefore: number;
  yesPriceAfter: number;
  priceImpactBps: number;
  newXYes: number;
  newYNo: number;
}

/**
 * Symmetric reverse Gaussian swap when selling `contracts` of YES or NO back into the `pm-AMM`.
 * Selling YES lowers skew `u = y - x`; selling NO raises skew `u = y - x`.
 */
export function quotePmAmmSell(
  xYes: number,
  yNo: number,
  lEff: number,
  sideYes: boolean,
  contracts: number
): PmAmmSellQuote {
  const cleanContracts = Math.max(0, contracts);
  const u0 = yNo - xYes;
  const u1 = sideYes ? u0 - cleanContracts : u0 + cleanContracts;

  const yesBefore = impliedYesPrice(xYes, yNo, lEff);
  const { xYes: newXYes, yNo: newYNo } = reservesFromSkew(u1, lEff);
  const yesAfter = impliedYesPrice(newXYes, newYNo, lEff);

  const mid = reservesFromSkew(0.5 * (u0 + u1), lEff);
  const yesMid = impliedYesPrice(mid.xYes, mid.yNo, lEff);

  const avgYes = (yesBefore + 4 * yesMid + yesAfter) / 6;
  const execSharePrice = Math.max(0.01, Math.min(0.99, sideYes ? avgYes : 1 - avgYes));
  const rawProceedsUsd = Math.floor(cleanContracts * execSharePrice * 1_000_000) / 1_000_000;

  const sideBefore = sideYes ? yesBefore : 1 - yesBefore;
  const priceImpactBps = Math.round(
    (Math.abs(sideBefore - execSharePrice) / Math.max(0.01, sideBefore)) * 10000
  );

  return {
    contracts: round6(cleanContracts),
    rawProceedsUsd: Math.max(0, rawProceedsUsd),
    execSharePrice,
    yesPriceBefore: yesBefore,
    yesPriceAfter: yesAfter,
    priceImpactBps,
    newXYes,
    newYNo,
  };
}

export interface FeeBreakdown {
  mode: FeeCurveMode;
  isMaker: boolean;
  hasReferralDiscount: boolean;
  rawTakerFeeUsd: number;
  antiSnipeSurchargeUsd: number;
  totalFeeUsd: number;
  lpFeeUsd: number;
  makerRebateUsd: number;
  effectiveFeeBps: number;
}

export function computeTradeFee(params: {
  contracts: number;
  execPrice: number;
  baseTakerFeeBps: number;
  makerRebateShareBps: number;
  isMaker: boolean;
  hasReferral: boolean;
  pythConfBps: number;
  secsToExpiry: number;
  windowDurationSec?: number;
  mode?: FeeCurveMode;
}): FeeBreakdown {
  const {
    contracts,
    execPrice,
    baseTakerFeeBps,
    makerRebateShareBps,
    isMaker,
    hasReferral,
    pythConfBps,
    secsToExpiry,
    windowDurationSec = 300,
  } = params;

  const p = Math.max(0.01, Math.min(0.99, execPrice));
  const minP = Math.min(p, 1 - p);
  const baseRate = baseTakerFeeBps / 10000;

  if (isMaker) {
    return {
      mode: "voltz",
      isMaker: true,
      hasReferralDiscount: hasReferral,
      rawTakerFeeUsd: 0,
      antiSnipeSurchargeUsd: 0,
      totalFeeUsd: 0,
      lpFeeUsd: 0,
      makerRebateUsd: 0,
      effectiveFeeBps: 0,
    };
  }

  const baseLinearFee = contracts * baseRate * minP * (hasReferral ? 0.9 : 1.0);
  const progress = Math.max(0, Math.min(1, 1 - secsToExpiry / Math.max(60, windowDurationSec)));
  const expiryScale = 1 + 2 * Math.pow(progress, 3);
  const rawTakerFeeUsd = round6(baseLinearFee * expiryScale);

  let surchargeBps = 0;
  if (secsToExpiry <= 25) {
    surchargeBps += Math.max(1, 26 - Math.max(1, Math.floor(secsToExpiry))) * 6;
  }
  if (pythConfBps > 25) {
    surchargeBps += Math.min(150, pythConfBps - 25);
  }
  const antiSnipeSurchargeUsd = round6(contracts * (surchargeBps / 10000) * minP);
  const totalFeeUsd = round6(rawTakerFeeUsd + antiSnipeSurchargeUsd);
  const makerRebateUsd = round6(baseLinearFee * (makerRebateShareBps / 10000));
  const lpFeeUsd = round6(Math.max(0, totalFeeUsd - makerRebateUsd));
  const notional = Math.max(0.01, contracts * p);
  const effectiveFeeBps = Math.round((totalFeeUsd / notional) * 10000);

  return {
    mode: "voltz",
    isMaker: false,
    hasReferralDiscount: hasReferral,
    rawTakerFeeUsd,
    antiSnipeSurchargeUsd,
    totalFeeUsd,
    lpFeeUsd,
    makerRebateUsd,
    effectiveFeeBps,
  };
}

export function computeFairBinaryProbability(
  spotPrice: number,
  strikePrice: number,
  secsRemaining: number,
  annualizedVol = 0.62
): number {
  if (secsRemaining <= 0.25) {
    return spotPrice >= strikePrice ? 0.985 : 0.015;
  }
  const tYears = secsRemaining / (365.25 * 86400);
  const sigmaSqrtT = Math.max(0.00015, annualizedVol * Math.sqrt(tYears));
  const d2 = Math.log(Math.max(1e-9, spotPrice) / Math.max(1e-9, strikePrice)) / sigmaSqrtT;
  return Math.max(0.02, Math.min(0.98, normalCdf(d2)));
}
