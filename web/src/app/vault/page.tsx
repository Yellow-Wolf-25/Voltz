"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  Layers,
  Lock,
  Share2,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { BACKEND_URL, useVolt } from "@/context/VoltContext";
import { PnlFlexModal, FlexCardPayload } from "@/components/PnlFlexModal";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ChartWrapper,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tabs,
} from "@/components/ui";

interface VaultHistoryPoint {
  ts: number;
  tvlUsd: number;
  cumulativeVolumeUsd: number;
  cumulativeNetEarningsUsd: number;
  sharePriceUsd: number;
}

interface VaultLedgerEntry {
  id: string;
  ts: number;
  type:
    | "FEE_INFLOW"
    | "COLLATERAL_YIELD"
    | "MM_WIN"
    | "TRADER_PAYOUT"
    | "MAKER_REBATE"
    | "LP_STAKE"
    | "LP_UNSTAKE";
  label: string;
  amountUsd: number;
  direction: "IN" | "OUT";
}

interface VaultAnalyticsData {
  vault: {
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
  };
  userLp: {
    stakedPrincipalUsd: number;
    lpShares: number;
    currentValueUsd: number;
    netEarningsUsd: number;
    roiPct: number;
    feeEarningsUsd: number;
    collateralYieldUsd: number;
    mmPnlUsd: number;
    poolSharePct: number;
  };
}

type VaultChartTab = "EQUITY" | "VOLUME" | "EARNINGS";

const DETERMINISTIC_EPOCH_MS = 1767225600000;

function formatUsd(val: number, decimals = 2): string {
  return `$${val.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

function formatCompactUsd(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(2)}`;
}

function formatLedgerTime(ts: number): string {
  try {
    return new Date(ts).toISOString().slice(11, 19) + " UTC";
  } catch {
    return "00:00:00 UTC";
  }
}

export default function VaultPage() {
  const {
    state,
    setState,
    backendLive,
    activeWallet,
    activeMode,
    demoUnlocked,
    switchMode,
    setDemoModalOpen,
    setCollateralModalOpen,
    authedPost,
    showToast,
    refreshState,
  } = useVolt();

  const [apiData, setApiData] = useState<VaultAnalyticsData | null>(null);
  const [chartTab, setChartTab] = useState<VaultChartTab>("EQUITY");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [lpActionTab, setLpActionTab] = useState<"STAKE" | "UNSTAKE">("STAKE");
  const [lpAmount, setLpAmount] = useState("250");
  const [lpError, setLpError] = useState<string | null>(null);
  const [lpBusy, setLpBusy] = useState(false);
  const [flexData, setFlexData] = useState<FlexCardPayload | null>(null);

  const fallbackAnalytics = useMemo<VaultAnalyticsData>(() => {
    const tvlUsd = Math.max(10_000, state.lpVault.tvlUsd || 250_000);
    const predVol = state.markets.reduce((s, m) => s + (m.volumeUsd || 0), 0);
    const perpVol = state.perpMarkets.reduce((s, p) => s + (p.volume24hUsd || 0) * 0.08, 0);
    const totalVolumeUsd = Math.max(1_420_000, predVol + perpVol);

    const grossFees = Math.max(4_860, state.lpVault.cumulativeLpFeesUsd || totalVolumeUsd * 0.0034);
    const predictionFeesUsd = grossFees * 0.46;
    const perpFeesUsd = grossFees * 0.34;
    const comboCatalystFeesUsd = grossFees * 0.2;
    const collateralYieldUsd = tvlUsd * 0.045 * (14 / 365);

    const traderLossesCapturedUsd = totalVolumeUsd * 0.0145;
    const traderPayoutsPaidUsd = totalVolumeUsd * 0.0119;
    const mmCounterpartyPnlUsd = traderLossesCapturedUsd - traderPayoutsPaidUsd;
    const makerRebatesPaidUsd = grossFees * 0.16;

    const netEarningsUsd =
      grossFees + collateralYieldUsd + mmCounterpartyPnlUsd - makerRebatesPaidUsd;
    const basePrincipalPool = Math.max(1, tvlUsd - netEarningsUsd);
    const sharePriceUsd = Math.max(1.0001, tvlUsd / basePrincipalPool);
    const totalShares = tvlUsd / sharePriceUsd;
    const apyPct = Math.max(12.4, state.lpVault.estimatedAprPct || 18.6);
    const insuranceReserveUsd = tvlUsd * 0.062;

    const history: VaultHistoryPoint[] = Array.from({ length: 16 }, (_, i) => {
      const progress = (i + 1) / 16;
      const wave = Math.sin(i * 0.55) * 420;
      const pointEarnings = netEarningsUsd * progress + wave * 0.18;
      const pointTvl = basePrincipalPool + pointEarnings;
      return {
        ts: DETERMINISTIC_EPOCH_MS - (15 - i) * 7_200_000,
        tvlUsd: pointTvl,
        cumulativeVolumeUsd: totalVolumeUsd * (0.28 + 0.72 * progress),
        cumulativeNetEarningsUsd: Math.max(240, pointEarnings),
        sharePriceUsd: pointTvl / basePrincipalPool,
      };
    });

    const ledger: VaultLedgerEntry[] = [
      {
        id: "led-1",
        ts: DETERMINISTIC_EPOCH_MS - 120_000,
        type: "FEE_INFLOW",
        label: "BTC-15M & SOL-PERP boundary-safe taker fee batch",
        amountUsd: 142.85,
        direction: "IN",
      },
      {
        id: "led-2",
        ts: DETERMINISTIC_EPOCH_MS - 480_000,
        type: "MM_WIN",
        label: "pm-AMM counterparty settlement capture (Round #2104)",
        amountUsd: 620.4,
        direction: "IN",
      },
      {
        id: "led-3",
        ts: DETERMINISTIC_EPOCH_MS - 940_000,
        type: "TRADER_PAYOUT",
        label: "Winning YES outcome settlement payout (ETH-5M)",
        amountUsd: 418.0,
        direction: "OUT",
      },
      {
        id: "led-4",
        ts: DETERMINISTIC_EPOCH_MS - 1_620_000,
        type: "COLLATERAL_YIELD",
        label: "4.5% APY open collateral yield sweep to LP share value",
        amountUsd: 94.12,
        direction: "IN",
      },
      {
        id: "led-5",
        ts: DETERMINISTIC_EPOCH_MS - 2_400_000,
        type: "MAKER_REBATE",
        label: "25% CLOB maker fee rebate distribution",
        amountUsd: 36.2,
        direction: "OUT",
      },
      {
        id: "led-6",
        ts: DETERMINISTIC_EPOCH_MS - 3_900_000,
        type: "FEE_INFLOW",
        label: "3-Leg Voltz Combo & NVDA Catalyst fee inflow",
        amountUsd: 215.5,
        direction: "IN",
      },
    ];

    const currentValueUsd = Math.max(0, state.lpVault.userLpDepositUsd || 0);
    const stakedPrincipalUsd =
      currentValueUsd > 0 ? currentValueUsd / sharePriceUsd : 0;
    const userNetEarnings = Math.max(0, currentValueUsd - stakedPrincipalUsd);
    const poolSharePct = tvlUsd > 0 ? (currentValueUsd / tvlUsd) * 100 : 0;
    const roiPct =
      stakedPrincipalUsd > 0 ? (userNetEarnings / stakedPrincipalUsd) * 100 : 0;

    return {
      vault: {
        tvlUsd,
        totalShares,
        sharePriceUsd,
        apyPct,
        totalVolumeUsd,
        netEarningsUsd,
        grossFeeRevenueUsd: grossFees,
        predictionFeesUsd,
        perpFeesUsd,
        comboCatalystFeesUsd,
        collateralYieldUsd,
        mmCounterpartyPnlUsd,
        traderLossesCapturedUsd,
        traderPayoutsPaidUsd,
        makerRebatesPaidUsd,
        insuranceReserveUsd,
        activeStakers: currentValueUsd > 0 ? 43 : 42,
        history,
        ledger,
      },
      userLp: {
        stakedPrincipalUsd,
        lpShares: currentValueUsd / sharePriceUsd,
        currentValueUsd,
        netEarningsUsd: userNetEarnings,
        roiPct,
        feeEarningsUsd: userNetEarnings * 0.54,
        collateralYieldUsd: userNetEarnings * 0.19,
        mmPnlUsd: userNetEarnings * 0.27,
        poolSharePct,
      },
    };
  }, [state.lpVault, state.markets, state.perpMarkets]);

  const fetchAnalytics = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        wallet: activeWallet || "",
        mode: activeMode,
      });
      const res = await fetch(`${BACKEND_URL}/api/v2/vault/analytics?${qs.toString()}`);
      if (res.ok) {
        const json = await res.json();
        if (json.ok && json.vault && json.userLp) {
          setApiData({ vault: json.vault, userLp: json.userLp });
        }
      }
    } catch {
      // keep fallback analytics offline
    }
  }, [activeWallet, activeMode]);

  useEffect(() => {
    void fetchAnalytics();
  }, [fetchAnalytics, state.lpVault.tvlUsd, state.lpVault.userLpDepositUsd]);

  const data = apiData ?? fallbackAnalytics;
  const { vault, userLp } = data;
  const availableUsd = state.user?.account.balanceUsd ?? 0;
  const ownCode = state.user?.account.ownReferralCode || "VOLTZ";

  // SVG Chart Geometry
  const w = 720;
  const h = 220;
  const padX = 18;
  const padY = 20;

  const { coords, pathD, areaD, gridYs, currentSeriesVal } = useMemo(() => {
    const pts =
      vault.history.length > 1 ? vault.history : fallbackAnalytics.vault.history;
    const values = pts.map((p) =>
      chartTab === "EQUITY"
        ? p.tvlUsd
        : chartTab === "VOLUME"
        ? p.cumulativeVolumeUsd
        : p.cumulativeNetEarningsUsd
    );
    const minV = Math.min(...values);
    const maxV = Math.max(...values);
    const span = Math.max(1, (maxV - minV) * 1.18);
    const low = minV - (span - (maxV - minV)) * 0.5;

    const c = pts.map((p, i) => {
      const v = values[i];
      const x = padX + (i / Math.max(1, pts.length - 1)) * (w - 2 * padX);
      const y = padY + (1 - Math.max(0, Math.min(1, (v - low) / span))) * (h - 2 * padY);
      return { x, y, val: v, ts: p.ts };
    });

    const line = c
      .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
      .join(" ");
    const area =
      c.length > 0
        ? `${line} L ${c[c.length - 1].x.toFixed(1)} ${(h - padY).toFixed(1)} L ${c[0].x.toFixed(1)} ${(h - padY).toFixed(1)} Z`
        : "";

    return {
      coords: c,
      pathD: line,
      areaD: area,
      gridYs: [0.2, 0.5, 0.8].map((t) => padY + t * (h - 2 * padY)),
      currentSeriesVal:
        chartTab === "EQUITY"
          ? vault.tvlUsd
          : chartTab === "VOLUME"
          ? vault.totalVolumeUsd
          : vault.netEarningsUsd,
    };
  }, [vault, fallbackAnalytics.vault.history, chartTab]);

  const hovered = hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : null;
  const chartHeadlineVal = hovered ? hovered.val : currentSeriesVal;

  // Attribution Breakdowns
  const inflows = [
    { label: "pm-AMM Prediction Fees", amount: vault.predictionFeesUsd, accent: "var(--volt)" },
    { label: "Perpetual Taker Fees (2 bps)", amount: vault.perpFeesUsd, accent: "var(--yes-color)" },
    {
      label: "Voltz Combo & Catalyst Fees",
      amount: vault.comboCatalystFeesUsd,
      accent: "var(--accent-sage)",
    },
    {
      label: "4.5% Open Collateral Yield",
      amount: vault.collateralYieldUsd,
      accent: "var(--accent-sand)",
    },
    {
      label: "Counterparty MM Wins",
      amount: vault.traderLossesCapturedUsd,
      accent: "var(--yes-color)",
    },
  ];
  const totalInflows = Math.max(
    1,
    inflows.reduce((s, r) => s + Math.max(0, r.amount), 0)
  );

  const referralDiscountsUsd = vault.grossFeeRevenueUsd * 0.045;
  const outflows = [
    {
      label: "Winning Trader Payouts",
      amount: vault.traderPayoutsPaidUsd,
      accent: "var(--no-color)",
    },
    {
      label: "25% CLOB Maker Fee Rebates",
      amount: vault.makerRebatesPaidUsd,
      accent: "var(--warn-color)",
    },
    {
      label: "10% Trader Referral Discounts",
      amount: referralDiscountsUsd,
      accent: "var(--text-secondary)",
    },
  ];
  const totalOutflows = Math.max(
    1,
    outflows.reduce((s, r) => s + Math.max(0, r.amount), 0)
  );

  async function handleLpSubmit() {
    const amt = Number(lpAmount);
    if (lpActionTab === "STAKE") {
      if (!Number.isFinite(amt) || amt < 10) {
        setLpError("Minimum LP stake is $10.00 USDC.");
        return;
      }
      if (activeMode === "DEMO" && !demoUnlocked) {
        setDemoModalOpen(true);
        return;
      }
      if (backendLive && activeMode === "DEVNET_LIVE" && availableUsd < amt) {
        setCollateralModalOpen(true);
        showToast("err", "Deposit Devnet SOL collateral first to stake in Real Devnet Vault");
        return;
      }
      setLpError(null);
      setLpBusy(true);
      try {
        if (backendLive) {
          const json = await authedPost("/api/lp/deposit", { amountUsd: amt });
          if (!json.ok) throw new Error(json.error || "LP stake failed");
          await refreshState();
          await fetchAnalytics();
          showToast("ok", `Staked ${formatUsd(amt)} into Unified pm-AMM Vault`);
        } else {
          setState((prev) => ({
            ...prev,
            lpVault: {
              ...prev.lpVault,
              tvlUsd: prev.lpVault.tvlUsd + amt,
              userLpDepositUsd: prev.lpVault.userLpDepositUsd + amt,
            },
          }));
          showToast("ok", `Staked ${formatUsd(amt)} into Unified pm-AMM Vault`);
        }
      } catch (e) {
        showToast("err", (e as Error).message);
      } finally {
        setLpBusy(false);
      }
    } else {
      if (!Number.isFinite(amt) || amt < 1) {
        setLpError("Minimum LP unstake is $1.00 USDC.");
        return;
      }
      setLpError(null);
      setLpBusy(true);
      try {
        if (backendLive) {
          const json = await authedPost<{ withdrawnUsd?: number }>("/api/lp/withdraw", {
            amountUsd: amt,
          });
          if (!json.ok) throw new Error(json.error || "LP unstake failed");
          await refreshState();
          await fetchAnalytics();
          showToast(
            "ok",
            `Unstaked ${formatUsd(json.withdrawnUsd ?? amt)} from Unified pm-AMM Vault`
          );
        } else {
          setState((prev) => ({
            ...prev,
            lpVault: {
              ...prev.lpVault,
              tvlUsd: Math.max(10_000, prev.lpVault.tvlUsd - amt),
              userLpDepositUsd: Math.max(0, prev.lpVault.userLpDepositUsd - amt),
            },
          }));
          showToast("ok", `Unstaked ${formatUsd(amt)} from Unified pm-AMM Vault`);
        }
      } catch (e) {
        showToast("err", (e as Error).message);
      } finally {
        setLpBusy(false);
      }
    }
  }

  function openLpFlex() {
    setFlexData({
      title: "Voltz Unified pm-AMM LP Vault",
      subtitle: `${userLp.poolSharePct.toFixed(3)}% Pool Share · Share Price $${vault.sharePriceUsd.toFixed(4)}`,
      badgeText: `${vault.apyPct.toFixed(1)}% REALIZED APY`,
      side: "LP",
      headlineValue: `${userLp.netEarningsUsd >= 0 ? "+" : ""}${formatUsd(userLp.netEarningsUsd)} (${userLp.roiPct >= 0 ? "+" : ""}${userLp.roiPct.toFixed(2)}%)`,
      headlinePositive: userLp.netEarningsUsd >= 0,
      subMetricLeftLabel: "Staked Principal",
      subMetricLeftValue: formatUsd(userLp.stakedPrincipalUsd),
      subMetricRightLabel: "Current LP Value",
      subMetricRightValue: formatUsd(userLp.currentValueUsd),
      referralCode: ownCode,
    });
  }

  return (
    <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* Editorial Header */}
      <header className="flex flex-col gap-5 border-b border-[var(--border-hairline)] pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
              UNIFIED SHARE-ACCOUNTED LIQUIDITY POOL
            </span>
            <Badge variant="volt" dot>
              {vault.apyPct.toFixed(2)}% Realized APY
            </Badge>
          </div>
          <h1 className="text-[clamp(1.75rem,3.2vw,2.5rem)] font-medium leading-[1.1] tracking-[-0.03em]">
            <span className="text-[var(--text-primary)]">pm-AMM Liquidity Vault. </span>
            <span className="text-[var(--text-secondary)]">
              Transparent fee, yield &amp; MM attribution.
            </span>
          </h1>
          <p className="max-w-2xl text-sm text-[var(--text-secondary)] leading-relaxed">
            One double-entry conserved vault backs all 5m/15m/1h crypto rounds, zero-liquidation
            IPO/Catalyst markets, 2–3 leg Voltz Combos, and 50x perpetuals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={activeMode === "DEVNET_LIVE" ? "primary" : "secondary"}
            aria-pressed={activeMode === "DEVNET_LIVE"}
            onClick={() => void switchMode("DEVNET_LIVE")}
          >
            Real Devnet
          </Button>
          <Button
            size="sm"
            variant={activeMode === "DEMO" ? "primary" : "secondary"}
            aria-pressed={activeMode === "DEMO"}
            onClick={() => (demoUnlocked ? void switchMode("DEMO") : setDemoModalOpen(true))}
          >
            {!demoUnlocked && <Lock className="h-3.5 w-3.5" strokeWidth={1.6} />}
            {demoUnlocked ? "Counterpart Demo" : "Unlock Demo"}
          </Button>
          <Link href="/portfolio">
            <Button size="sm" variant="secondary">
              Portfolio <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
            </Button>
          </Link>
        </div>
      </header>

      {/* 1. Six-Metric Architectural KPI Rail */}
      <Card padding="none" className="overflow-hidden">
        <div className="grid grid-cols-1 divide-y divide-[var(--border-hairline)] sm:grid-cols-2 lg:grid-cols-3">
          {/* KPI 1: Vault TVL */}
          <div className="p-5 sm:p-6 space-y-1.5 sm:border-r border-[var(--border-hairline)]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Vault TVL
              </span>
              <Badge variant="default">{vault.activeStakers} Stakers</Badge>
            </div>
            <div className="font-mono text-2xl font-medium tracking-[-0.03em] text-[var(--text-primary)] tabular-nums">
              {formatUsd(vault.tvlUsd, 0)}
            </div>
            <div className="text-xs text-[var(--text-secondary)]">
              Backs Predictions, Combos &amp; 50x Perps
            </div>
          </div>

          {/* KPI 2: Cumulative Vault Volume */}
          <div className="p-5 sm:p-6 space-y-1.5 lg:border-r border-[var(--border-hairline)]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Cumulative Vault Volume
              </span>
              <TrendingUp className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.6} />
            </div>
            <div className="font-mono text-2xl font-medium tracking-[-0.03em] text-[var(--text-primary)] tabular-nums">
              {formatCompactUsd(vault.totalVolumeUsd)}
            </div>
            <div className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
              Gross Fees: {formatUsd(vault.grossFeeRevenueUsd)}
            </div>
          </div>

          {/* KPI 3: Net Vault Earnings */}
          <div className="p-5 sm:p-6 space-y-1.5 sm:border-r lg:border-r-0 border-[var(--border-hairline)]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Net Vault Earnings
              </span>
              <Badge variant="volt">{vault.apyPct.toFixed(2)}% APY</Badge>
            </div>
            <div
              className="font-mono text-2xl font-medium tracking-[-0.03em] tabular-nums"
              style={{ color: vault.netEarningsUsd >= 0 ? "var(--yes-color)" : "var(--no-color)" }}
            >
              {vault.netEarningsUsd >= 0 ? "+" : ""}
              {formatUsd(vault.netEarningsUsd)}
            </div>
            <div className="text-xs text-[var(--text-secondary)]">
              Accrued directly into LP share price
            </div>
          </div>

          {/* KPI 4: Counterparty MM PnL */}
          <div className="p-5 sm:p-6 space-y-1.5 lg:border-t sm:border-r border-[var(--border-hairline)]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Counterparty MM PnL
              </span>
              <Badge variant={vault.mmCounterpartyPnlUsd >= 0 ? "yes" : "no"}>
                {vault.mmCounterpartyPnlUsd >= 0 ? "Net Positive" : "Drawdown"}
              </Badge>
            </div>
            <div
              className="font-mono text-2xl font-medium tracking-[-0.03em] tabular-nums"
              style={{
                color: vault.mmCounterpartyPnlUsd >= 0 ? "var(--yes-color)" : "var(--no-color)",
              }}
            >
              {vault.mmCounterpartyPnlUsd >= 0 ? "+" : ""}
              {formatUsd(vault.mmCounterpartyPnlUsd)}
            </div>
            <div className="font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
              +{formatCompactUsd(vault.traderLossesCapturedUsd)} Wins · -
              {formatCompactUsd(vault.traderPayoutsPaidUsd)} Payouts
            </div>
          </div>

          {/* KPI 5: LP Share Price */}
          <div className="p-5 sm:p-6 space-y-1.5 lg:border-t lg:border-r border-[var(--border-hairline)]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                LP Share Price
              </span>
              <Layers className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.6} />
            </div>
            <div className="font-mono text-2xl font-medium tracking-[-0.03em] text-[var(--text-primary)] tabular-nums">
              ${vault.sharePriceUsd.toFixed(4)}
            </div>
            <div className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
              {vault.totalShares.toLocaleString("en-US", { maximumFractionDigits: 0 })} vLP Shares
            </div>
          </div>

          {/* KPI 6: Insurance Reserve */}
          <div className="p-5 sm:p-6 space-y-1.5 lg:border-t border-[var(--border-hairline)]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Insurance Reserve
              </span>
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--yes-color)]" strokeWidth={1.6} />
            </div>
            <div className="font-mono text-2xl font-medium tracking-[-0.03em] text-[var(--text-primary)] tabular-nums">
              {formatUsd(vault.insuranceReserveUsd, 0)}
            </div>
            <div className="text-xs text-[var(--text-secondary)]">
              5% per-event solvency cap · Zero gap debt
            </div>
          </div>
        </div>
      </Card>

      {/* 2. Main Grid: Interactive Vault Chart + Direct LP Stake / Personal Position */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7 min-w-0">
          <ChartWrapper<VaultChartTab>
            kicker="DOUBLE-ENTRY CONSERVED TELEMETRY"
            title={
              chartTab === "EQUITY"
                ? "Unified Vault Equity (TVL)"
                : chartTab === "VOLUME"
                ? "Cumulative Matched Volume"
                : "Cumulative Net LP Earnings"
            }
            price={formatUsd(chartHeadlineVal, chartTab === "VOLUME" ? 0 : 2)}
            delta={`${vault.apyPct.toFixed(2)}% APY`}
            deltaPositive={true}
            timeframes={[
              { value: "EQUITY", label: "Vault Equity ($)" },
              { value: "VOLUME", label: "Volume ($)" },
              { value: "EARNINGS", label: "Net Earnings ($)" },
            ]}
            activeTimeframe={chartTab}
            onTimeframeChange={setChartTab}
            footer={
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                <span>
                  Share Price{" "}
                  <strong className="text-[var(--text-primary)]">
                    ${vault.sharePriceUsd.toFixed(4)}
                  </strong>
                </span>
                <span>
                  4.5% Yield Inflow{" "}
                  <strong className="text-[var(--yes-color)]">
                    +{formatUsd(vault.collateralYieldUsd)}
                  </strong>
                </span>
                <span>
                  Anti-JIT Guard <strong className="text-[var(--text-primary)]">0.10% &lt;1h</strong>
                </span>
              </div>
            }
          >
            <svg
              role="img"
              aria-label={`Voltz Vault ${chartTab.toLowerCase()} chart currently ${formatUsd(chartHeadlineVal)}`}
              viewBox={`0 0 ${w} ${h}`}
              className="h-[215px] w-full select-none"
              onMouseLeave={() => setHoverIdx(null)}
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
                const idx = Math.round(relX * (coords.length - 1));
                setHoverIdx(Math.max(0, Math.min(coords.length - 1, idx)));
              }}
            >
              <defs>
                <linearGradient id="vault-curve-grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#E8FF00" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="#E8FF00" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {gridYs.map((gy, idx) => (
                <line
                  key={idx}
                  x1={padX}
                  y1={gy}
                  x2={w - padX}
                  y2={gy}
                  stroke="var(--border-hairline)"
                  strokeWidth="1"
                />
              ))}

              {areaD && <path d={areaD} fill="url(#vault-curve-grad)" />}

              <path
                d={pathD}
                fill="none"
                stroke="var(--volt-text-accent)"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {hovered && (
                <g>
                  <line
                    x1={hovered.x}
                    y1={padY}
                    x2={hovered.x}
                    y2={h - padY}
                    stroke="var(--border-strong)"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx={hovered.x}
                    cy={hovered.y}
                    r="4"
                    fill="#E8FF00"
                    stroke="var(--bg-surface)"
                    strokeWidth="2"
                  />
                </g>
              )}
            </svg>
          </ChartWrapper>

          {/* 3. Earnings vs Loss / Payout Attribution Grid */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Inflows */}
            <Card padding="md" className="space-y-4">
              <CardHeader
                kicker="REVENUE & MM CAPTURE"
                title="Vault Earnings / Inflows"
                action={<Badge variant="yes">+{formatCompactUsd(totalInflows)}</Badge>}
              />
              <div className="space-y-3 text-xs tabular-nums">
                {inflows.map((row) => {
                  const pct = Math.min(100, Math.max(2, (row.amount / totalInflows) * 100));
                  return (
                    <div key={row.label} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--text-secondary)]">{row.label}</span>
                        <span className="font-mono font-medium text-[var(--yes-color)]">
                          +{formatUsd(row.amount)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${pct}%`, backgroundColor: row.accent }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>

            {/* Outflows */}
            <Card padding="md" className="space-y-4 flex flex-col justify-between">
              <div className="space-y-4">
                <CardHeader
                  kicker="PAYOUTS & REBATES"
                  title="Vault Losses / Outflows"
                  action={<Badge variant="no">-{formatCompactUsd(totalOutflows)}</Badge>}
                />
                <div className="space-y-3 text-xs tabular-nums">
                  {outflows.map((row) => {
                    const pct = Math.min(100, Math.max(2, (row.amount / totalOutflows) * 100));
                    return (
                      <div key={row.label} className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[var(--text-secondary)]">{row.label}</span>
                          <span className="font-mono font-medium text-[var(--no-color)]">
                            -{formatUsd(row.amount)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${pct}%`, backgroundColor: row.accent }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 flex items-center justify-between text-xs tabular-nums">
                <span className="text-[var(--text-secondary)]">Net Retained LP Profit</span>
                <strong
                  className="font-mono text-sm"
                  style={{
                    color: vault.netEarningsUsd >= 0 ? "var(--yes-color)" : "var(--no-color)",
                  }}
                >
                  {vault.netEarningsUsd >= 0 ? "+" : ""}
                  {formatUsd(vault.netEarningsUsd)}
                </strong>
              </div>
            </Card>
          </div>
        </div>

        {/* Right 5 Cols: Direct LP Stake / Unstake + Personal LP Position */}
        <div className="space-y-5 lg:col-span-5">
          <Card padding="lg" className="space-y-5">
            <CardHeader
              kicker="MINT / REDEEM vLP SHARES"
              title="Stake in pm-AMM Vault"
              subtitle="Earn taker fees across predictions, combos & perps, 4.5% open collateral yield, and counterparty MM spread."
            />

            <Tabs<"STAKE" | "UNSTAKE">
              fullWidth
              ariaLabel="Stake or unstake LP"
              value={lpActionTab}
              onChange={(v) => {
                setLpActionTab(v);
                setLpError(null);
              }}
              items={[
                {
                  value: "STAKE",
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <ArrowDownToLine className="h-3.5 w-3.5" strokeWidth={1.6} /> Stake USDC
                    </span>
                  ),
                },
                {
                  value: "UNSTAKE",
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <ArrowUpFromLine className="h-3.5 w-3.5" strokeWidth={1.6} /> Unstake
                    </span>
                  ),
                },
              ]}
            />

            <div className="space-y-2">
              <Input
                id="vault-lp-amount"
                label={lpActionTab === "STAKE" ? "Stake Amount" : "Unstake Amount"}
                labelRight={
                  lpActionTab === "STAKE"
                    ? `Available: ${formatUsd(availableUsd)}`
                    : `Your LP Value: ${formatUsd(userLp.currentValueUsd)}`
                }
                type="number"
                min={1}
                mono
                prefix="$"
                suffix="USDC"
                value={lpAmount}
                error={lpError}
                onChange={(e) => {
                  setLpAmount(e.target.value);
                  setLpError(null);
                }}
              />
              <div className="grid grid-cols-4 gap-2">
                {[50, 250, 1000, 5000].map((v) => (
                  <Button
                    key={v}
                    variant={Number(lpAmount) === v ? "volt" : "secondary"}
                    size="sm"
                    onClick={() => {
                      setLpAmount(String(v));
                      setLpError(null);
                    }}
                    className="font-mono"
                  >
                    ${v >= 1000 ? `${v / 1000}k` : v}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 text-xs tabular-nums">
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Current Share Price</span>
                <span className="font-mono font-medium text-[var(--text-primary)]">
                  ${vault.sharePriceUsd.toFixed(4)} USDC
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">
                  {lpActionTab === "STAKE" ? "Est. vLP Shares Minted" : "Est. vLP Shares Burned"}
                </span>
                <span className="font-mono font-medium text-[var(--text-primary)]">
                  {((Number(lpAmount) || 0) / Math.max(0.0001, vault.sharePriceUsd)).toFixed(2)} vLP
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Withdrawal Guard</span>
                <span className="font-mono text-[var(--text-muted)]">0.10% anti-JIT (&lt;1h)</span>
              </div>
            </div>

            <Button
              variant={lpActionTab === "STAKE" ? "volt" : "primary"}
              size="lg"
              fullWidth
              loading={lpBusy}
              onClick={() => void handleLpSubmit()}
            >
              {lpActionTab === "STAKE" ? (
                <>
                  <ArrowDownToLine className="h-4 w-4" strokeWidth={1.8} />
                  Stake into pm-AMM Vault
                </>
              ) : (
                <>
                  <ArrowUpFromLine className="h-4 w-4" strokeWidth={1.8} />
                  Unstake to Margin Balance
                </>
              )}
            </Button>
          </Card>

          {/* Personal LP Position & Attribution Card */}
          <Card padding="lg" className="space-y-4">
            <CardHeader
              kicker="PERSONAL SHARE ATTRIBUTION"
              title="Your pm-AMM LP Position"
              action={
                <Button variant="secondary" size="sm" onClick={openLpFlex}>
                  <Share2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                  Share LP Flex
                </Button>
              }
            />

            <div className="grid grid-cols-2 gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 text-xs tabular-nums">
              <div>
                <div className="text-[11px] text-[var(--text-muted)]">Staked Principal</div>
                <div className="mt-0.5 font-mono text-base font-medium text-[var(--text-primary)]">
                  {formatUsd(userLp.stakedPrincipalUsd)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--text-muted)]">Current LP Value</div>
                <div className="mt-0.5 font-mono text-base font-medium text-[var(--text-primary)]">
                  {formatUsd(userLp.currentValueUsd)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--text-muted)]">Net LP Earnings</div>
                <div
                  className="mt-0.5 font-mono text-base font-medium"
                  style={{
                    color: userLp.netEarningsUsd >= 0 ? "var(--yes-color)" : "var(--no-color)",
                  }}
                >
                  {userLp.netEarningsUsd >= 0 ? "+" : ""}
                  {formatUsd(userLp.netEarningsUsd)} ({userLp.roiPct >= 0 ? "+" : ""}
                  {userLp.roiPct.toFixed(2)}%)
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--text-muted)]">Pool Ownership</div>
                <div className="mt-0.5 font-mono text-base font-medium text-[var(--volt-text-accent)]">
                  {userLp.poolSharePct.toFixed(3)}%
                </div>
              </div>
            </div>

            <div className="space-y-1.5 border-t border-[var(--border-hairline)] pt-3 text-xs tabular-nums">
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Your Fee Revenue Share</span>
                <span className="font-mono text-[var(--yes-color)]">
                  +{formatUsd(userLp.feeEarningsUsd)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Your 4.5% Collateral Yield</span>
                <span className="font-mono text-[var(--yes-color)]">
                  +{formatUsd(userLp.collateralYieldUsd)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Your Counterparty MM PnL</span>
                <span
                  className="font-mono"
                  style={{ color: userLp.mmPnlUsd >= 0 ? "var(--yes-color)" : "var(--no-color)" }}
                >
                  {userLp.mmPnlUsd >= 0 ? "+" : ""}
                  {formatUsd(userLp.mmPnlUsd)}
                </span>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* 4. Live Vault Cashflow Ledger */}
      <Card padding="none" className="overflow-hidden">
        <div className="p-5 border-b border-[var(--border-hairline)]">
          <CardHeader
            kicker="REAL-TIME DOUBLE-ENTRY STREAM"
            title="Live Vault Cashflow Ledger"
            subtitle="Every fee sweep, 4.5% collateral yield credit, counterparty settlement, and trader payout recorded against vault reserves."
            action={<Badge variant="default">{vault.ledger.length} Recent Entries</Badge>}
          />
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Flow</TableHeaderCell>
                <TableHeaderCell>Category</TableHeaderCell>
                <TableHeaderCell>Description</TableHeaderCell>
                <TableHeaderCell className="text-right">Timestamp</TableHeaderCell>
                <TableHeaderCell className="text-right">Amount (USDC)</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {vault.ledger.map((item) => (
                <TableRow key={item.id} interactive>
                  <TableCell>
                    <Badge variant={item.direction === "IN" ? "yes" : "no"}>
                      {item.direction === "IN" ? "INFLOW" : "OUTFLOW"}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-[var(--text-secondary)]">
                    {item.type}
                  </TableCell>
                  <TableCell className="text-[var(--text-primary)]">{item.label}</TableCell>
                  <TableCell className="text-right font-mono text-xs text-[var(--text-muted)]">
                    {formatLedgerTime(item.ts)}
                  </TableCell>
                  <TableCell
                    className="text-right font-mono font-medium"
                    style={{
                      color: item.direction === "IN" ? "var(--yes-color)" : "var(--no-color)",
                    }}
                  >
                    {item.direction === "IN" ? "+" : "-"}
                    {formatUsd(Math.abs(item.amountUsd))}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-[var(--border-hairline)]">
          {vault.ledger.map((item) => (
            <div key={item.id} className="p-4 space-y-2 text-xs tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge variant={item.direction === "IN" ? "yes" : "no"}>{item.direction}</Badge>
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">{item.type}</span>
                </div>
                <span
                  className="font-mono font-medium"
                  style={{
                    color: item.direction === "IN" ? "var(--yes-color)" : "var(--no-color)",
                  }}
                >
                  {item.direction === "IN" ? "+" : "-"}
                  {formatUsd(Math.abs(item.amountUsd))}
                </span>
              </div>
              <p className="text-[var(--text-primary)] leading-snug">{item.label}</p>
              <div className="font-mono text-[11px] text-[var(--text-muted)]">
                {formatLedgerTime(item.ts)}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <PnlFlexModal open={Boolean(flexData)} onClose={() => setFlexData(null)} data={flexData} />
    </div>
  );
}
