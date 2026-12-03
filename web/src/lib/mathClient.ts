import { FeeCurveMode } from "./types";

const INV_SQRT_2PI = 0.3989422804014327;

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

export function computeClientOrderPreview(params: {
  xYes: number;
  yNo: number;
  lEff: number;
  l0: number;
  yesPrice: number;
  side: "YES" | "NO";
  amountUsd: number;
  orderType: "MARKET" | "LIMIT";
  limitPrice: number;
  feeMode?: FeeCurveMode;
  hasReferral: boolean;
  secsLeft: number;
  windowDurationSec?: number;
  pythConfBps: number;
  baseTakerFeeBps?: number;
}) {
  const baseBps = params.baseTakerFeeBps ?? 200;
  const baseRate = baseBps / 10000;
  const amt = Math.max(0, params.amountUsd);

  if (params.orderType === "LIMIT") {
    const p = Math.max(0.02, Math.min(0.98, params.limitPrice));
    const contracts = amt / p;
    const minP = Math.min(p, 1 - p);
    return {
      contracts,
      execSharePrice: p,
      priceImpactBps: 0,
      totalFeeUsd: 0,
      antiSnipeUsd: 0,
      makerRebateEligibleUsd: contracts * baseRate * minP * 0.25,
      maxPayoutUsd: contracts,
      netProfitUsd: contracts - amt,
      roiPct: amt > 0 ? ((contracts - amt) / amt) * 100 : 0,
      predictPointsEarned: 0,
    };
  }

  const sideSpot = params.side === "YES" ? params.yesPrice : 1 - params.yesPrice;
  const approxContracts = amt / Math.max(0.02, sideSpot);
  const u0 = params.yNo - params.xYes;
  const u1 = params.side === "YES" ? u0 + approxContracts : u0 - approxContracts;
  const z1 = Math.max(-6, Math.min(6, u1 / Math.max(1, params.lEff)));
  const yesAfter = Math.max(0.01, Math.min(0.99, normalCdf(z1)));
  const zMid = Math.max(-6, Math.min(6, (0.5 * (u0 + u1)) / Math.max(1, params.lEff)));
  const yesMid = normalCdf(zMid);
  const avgYes = (params.yesPrice + 4 * yesMid + yesAfter) / 6;
  const execSharePrice = Math.max(
    0.01,
    Math.min(0.99, params.side === "YES" ? avgYes : 1 - avgYes)
  );

  const contracts = amt / execSharePrice;
  const minP = Math.min(execSharePrice, 1 - execSharePrice);
  const discount = params.hasReferral ? 0.9 : 1.0;

  const winDur = Math.max(60, params.windowDurationSec ?? 300);
  const progress = Math.max(0, Math.min(1, 1 - params.secsLeft / winDur));
  const expiryScale = 1 + 2 * Math.pow(progress, 3);
  const rawFee = contracts * baseRate * minP * discount * expiryScale;

  let surchargeBps = 0;
  if (params.secsLeft <= 25) {
    surchargeBps += Math.max(1, 26 - Math.max(1, Math.floor(params.secsLeft))) * 6;
  }
  if (params.pythConfBps > 25) {
    surchargeBps += Math.min(150, params.pythConfBps - 25);
  }
  const antiSnipeUsd = contracts * (surchargeBps / 10000) * minP;
  const totalFeeUsd = rawFee + antiSnipeUsd;
  const rawCost = contracts * execSharePrice;
  const totalSpend = rawCost + totalFeeUsd;
  const priceImpactBps = Math.round(
    (Math.abs(execSharePrice - sideSpot) / Math.max(0.01, sideSpot)) * 10000
  );

  return {
    contracts,
    execSharePrice,
    priceImpactBps,
    totalFeeUsd,
    antiSnipeUsd,
    makerRebateEligibleUsd: 0,
    maxPayoutUsd: contracts,
    netProfitUsd: contracts - totalSpend,
    roiPct: totalSpend > 0 ? ((contracts - totalSpend) / totalSpend) * 100 : 0,
    predictPointsEarned: Math.max(1, Math.floor(totalFeeUsd * 25)),
  };
}
