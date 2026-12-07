"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  Check,
  Copy,
  Gift,
  Layers,
  Lock,
  Share2,
  ShieldCheck,
  Trophy,
} from "lucide-react";
import { BACKEND_URL, useVolt } from "@/context/VoltContext";
import { FlexCardPayload, PnlFlexModal } from "@/components/PnlFlexModal";
import { PredictionCreditPanel } from "@/components/PredictionCreditPanel";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Input,
  SkeletonTable,
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tabs,
} from "@/components/ui";

type PortfolioTab = "predictions" | "perps" | "orders" | "vault" | "leaderboard";

export default function PortfolioPage() {
  const {
    state,
    setState,
    backendLive,
    activeWallet,
    walletSolBalance,
    activeMode,
    demoUnlocked,
    switchMode,
    setDemoModalOpen,
    setCollateralModalOpen,
    authedPost,
    showToast,
    refreshState,
  } = useVolt();

  const [activeTab, setActiveTab] = useState<PortfolioTab>("predictions");
  const [lpAmount, setLpAmount] = useState("100");
  const [lpError, setLpError] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState("VOLTZ");
  const [lpBusy, setLpBusy] = useState<"DEPOSIT" | "WITHDRAW" | null>(null);
  const [codeBusy, setCodeBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [flexData, setFlexData] = useState<FlexCardPayload | null>(null);
  const [lpAnalytics, setLpAnalytics] = useState<{
    sharePriceUsd: number;
    apyPct: number;
    stakedPrincipalUsd: number;
    lpShares: number;
    currentValueUsd: number;
    netEarningsUsd: number;
    roiPct: number;
    feeEarningsUsd: number;
    collateralYieldUsd: number;
    mmPnlUsd: number;
    poolSharePct: number;
  } | null>(null);

  const acc = state.user?.account;
  const predPositions = state.user?.positions || [];
  const perpPositions = state.user?.perpPositions || [];
  const restingOrders = state.user?.restingOrders || [];

  const fetchVaultUserLp = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        wallet: activeWallet || "",
        mode: activeMode,
      });
      const res = await fetch(`${BACKEND_URL}/api/v2/vault/analytics?${qs.toString()}`);
      if (res.ok) {
        const json = await res.json();
        if (json.ok && json.vault && json.userLp) {
          setLpAnalytics({
            sharePriceUsd: json.vault.sharePriceUsd,
            apyPct: json.vault.apyPct,
            ...json.userLp,
          });
        }
      }
    } catch {
      // fallback derived from useVolt()
    }
  }, [activeWallet, activeMode]);

  useEffect(() => {
    void fetchVaultUserLp();
  }, [fetchVaultUserLp, state.lpVault.tvlUsd, state.lpVault.userLpDepositUsd]);

  const userLp = useMemo(() => {
    if (lpAnalytics) return lpAnalytics;
    const tvl = Math.max(10_000, state.lpVault.tvlUsd || 250_000);
    const currentValueUsd = Math.max(0, state.lpVault.userLpDepositUsd || 0);
    const sharePriceUsd = 1.0245;
    const stakedPrincipalUsd = currentValueUsd > 0 ? currentValueUsd / sharePriceUsd : 0;
    const netEarningsUsd = Math.max(0, currentValueUsd - stakedPrincipalUsd);
    const roiPct = stakedPrincipalUsd > 0 ? (netEarningsUsd / stakedPrincipalUsd) * 100 : 0;
    const poolSharePct = tvl > 0 ? (currentValueUsd / tvl) * 100 : 0;
    return {
      sharePriceUsd,
      apyPct: Math.max(12.4, state.lpVault.estimatedAprPct || 18.6),
      stakedPrincipalUsd,
      lpShares: currentValueUsd / sharePriceUsd,
      currentValueUsd,
      netEarningsUsd,
      roiPct,
      feeEarningsUsd: netEarningsUsd * 0.54,
      collateralYieldUsd: netEarningsUsd * 0.19,
      mmPnlUsd: netEarningsUsd * 0.27,
      poolSharePct,
    };
  }, [lpAnalytics, state.lpVault]);

  const metrics = useMemo(() => {
    const available = acc?.balanceUsd ?? 0;
    const openPredMargin = predPositions
      .filter((p) => !p.settled)
      .reduce((sum, p) => sum + p.marginUsd, 0);
    const openPerpMargin = perpPositions
      .filter((p) => !p.closed)
      .reduce((sum, p) => sum + p.marginUsd, 0);
    const unrealizedPerpPnl = perpPositions
      .filter((p) => !p.closed)
      .reduce((sum, p) => sum + p.unrealizedPnlUsd, 0);
    const lpStake = state.lpVault.userLpDepositUsd || 0;
    const totalEquity = available + openPredMargin + openPerpMargin + unrealizedPerpPnl + lpStake;
    const activeExposure = openPredMargin + openPerpMargin;
    const activeCount =
      predPositions.filter((p) => !p.settled).length +
      perpPositions.filter((p) => !p.closed).length;
    const rankEntry = state.leaderboard.find((r) => r.wallet === activeWallet);
    return {
      available,
      totalEquity,
      activeExposure,
      unrealizedPerpPnl,
      activeCount,
      lpStake,
      rank: rankEntry?.rank ?? null,
    };
  }, [acc, predPositions, perpPositions, state.lpVault.userLpDepositUsd, state.leaderboard, activeWallet]);

  function copyText(text: string, label: string, key: string) {
    void navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1500);
    showToast("ok", `${label} copied to clipboard`);
  }

  async function handleDepositLp() {
    const amt = Number(lpAmount);
    if (!Number.isFinite(amt) || amt < 10) {
      setLpError("Minimum LP vault deposit is $10.00");
      showToast("err", "Minimum LP vault deposit is $10.00");
      return;
    }
    setLpError(null);
    setLpBusy("DEPOSIT");
    try {
      if (backendLive) {
        const json = await authedPost("/api/lp/deposit", { amountUsd: amt });
        if (!json.ok) {
          showToast("err", json.error || "LP deposit failed");
          return;
        }
        await refreshState();
        await fetchVaultUserLp();
        showToast("ok", `Minted LP shares for $${amt.toFixed(2)} in ${activeMode} Vault`);
      } else {
        setState((prev) => ({
          ...prev,
          lpVault: {
            ...prev.lpVault,
            tvlUsd: prev.lpVault.tvlUsd + amt,
            userLpDepositUsd: prev.lpVault.userLpDepositUsd + amt,
          },
        }));
        showToast("ok", `Deposited $${amt.toFixed(2)} into Unified Vault`);
      }
    } catch (e) {
      showToast("err", (e as Error).message);
    } finally {
      setLpBusy(null);
    }
  }

  async function handleWithdrawLp() {
    const amt = Number(lpAmount);
    if (!Number.isFinite(amt) || amt < 1) {
      setLpError("Minimum LP vault withdrawal is $1.00");
      showToast("err", "Minimum LP vault withdrawal is $1.00");
      return;
    }
    setLpError(null);
    setLpBusy("WITHDRAW");
    try {
      if (backendLive) {
        const json = await authedPost<{ withdrawnUsd?: number }>("/api/lp/withdraw", {
          amountUsd: amt,
        });
        if (!json.ok) {
          showToast("err", json.error || "LP withdrawal failed");
          return;
        }
        await refreshState();
        await fetchVaultUserLp();
        showToast("ok", `Withdrew $${(json.withdrawnUsd ?? amt).toFixed(2)} from Unified Vault`);
      } else {
        showToast("ok", `Withdrew $${amt.toFixed(2)} from Unified Vault`);
      }
    } catch (e) {
      showToast("err", (e as Error).message);
    } finally {
      setLpBusy(null);
    }
  }

  async function handleApplyCode(code: string) {
    const trimmed = code.trim();
    if (!trimmed) {
      showToast("err", "Enter a valid invite code first");
      return;
    }
    setCodeBusy(true);
    try {
      if (backendLive) {
        const json = await authedPost("/api/referral", { code: trimmed });
        if (!json.ok) {
          showToast("err", json.error || "Invalid invite code");
          return;
        }
        await refreshState();
        showToast(
          "ok",
          `Invite '${trimmed.toUpperCase()}' active — 10% taker fee discount unlocked`
        );
      } else {
        showToast("ok", `Invite '${trimmed.toUpperCase()}' applied`);
      }
    } catch (e) {
      showToast("err", (e as Error).message);
    } finally {
      setCodeBusy(false);
    }
  }

  const walletLabel = activeWallet
    ? `${activeWallet.slice(0, 6)}...${activeWallet.slice(-6)}`
    : "Not Connected";
  const ownCode = acc?.ownReferralCode || "VOLTZ";

  function openLpFlex() {
    setFlexData({
      title: "Voltz Unified pm-AMM LP Vault",
      subtitle: `${userLp.poolSharePct.toFixed(3)}% Pool Share · Share Price $${userLp.sharePriceUsd.toFixed(4)}`,
      badgeText: `${userLp.apyPct.toFixed(1)}% REALIZED APY`,
      side: "LP",
      headlineValue: `${userLp.netEarningsUsd >= 0 ? "+" : ""}$${userLp.netEarningsUsd.toFixed(2)} (${userLp.roiPct >= 0 ? "+" : ""}${userLp.roiPct.toFixed(2)}%)`,
      headlinePositive: userLp.netEarningsUsd >= 0,
      subMetricLeftLabel: "Staked Principal",
      subMetricLeftValue: `$${userLp.stakedPrincipalUsd.toFixed(2)}`,
      subMetricRightLabel: "Current LP Value",
      subMetricRightValue: `$${userLp.currentValueUsd.toFixed(2)}`,
      referralCode: ownCode,
    });
  }

  return (
    <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* Editorial Account & Custody Header */}
      <header className="flex flex-col gap-5 border-b border-[var(--border-hairline)] pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 space-y-2.5">
          <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Custody &amp; Account Ledger
          </div>
          <h1 className="text-2xl sm:text-3xl font-medium tracking-[-0.03em] leading-tight">
            <span className="text-[var(--text-primary)]">Portfolio &amp; </span>
            <span className="text-[var(--text-secondary)]">Vault Custody</span>
          </h1>
          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
            <button
              type="button"
              onClick={() => activeWallet && copyText(activeWallet, "Wallet address", "wallet")}
              aria-label="Copy wallet address"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-1 font-mono text-[11px] text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] cursor-pointer"
            >
              <span>{walletLabel}</span>
              {copiedKey === "wallet" ? (
                <Check className="h-3 w-3 text-[var(--yes-color)]" strokeWidth={1.8} />
              ) : (
                <Copy className="h-3 w-3 text-[var(--text-muted)]" strokeWidth={1.6} />
              )}
            </button>

            <button
              type="button"
              onClick={() => copyText(ownCode, "Referral code", "ref")}
              aria-label="Copy referral code"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-1 font-mono text-[11px] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <span>Code: {ownCode}</span>
              {copiedKey === "ref" ? (
                <Check className="h-3 w-3 text-[var(--yes-color)]" strokeWidth={1.8} />
              ) : (
                <Copy className="h-3 w-3 text-[var(--text-muted)]" strokeWidth={1.6} />
              )}
            </button>

            <Badge variant="default">
              Devnet SOL: <span className="font-mono text-[var(--text-primary)]">{walletSolBalance.toFixed(3)}</span>
            </Badge>
          </div>
        </div>

        {/* Mode & Custody Actions */}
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
            {demoUnlocked ? "Counterpart Demo" : "Unlock Demo (2.5 SOL)"}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setCollateralModalOpen(true)}
          >
            <ArrowDownToLine className="h-3.5 w-3.5" strokeWidth={1.6} />
            Deposit / Withdraw SOL
          </Button>
        </div>
      </header>

      {/* Editorial 4-Column KPI Rail */}
      <Card padding="none" className="overflow-hidden">
        <div className="grid grid-cols-1 divide-y divide-[var(--border-hairline)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
          {/* KPI 1: Total Equity */}
          <div className="p-5 sm:p-6 space-y-2 border-b sm:border-b lg:border-b-0 border-[var(--border-hairline)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Total Equity
              </span>
              <Badge variant={activeMode === "DEMO" ? "warn" : "yes"} dot>
                {activeMode === "DEMO" ? "Demo" : "Devnet"}
              </Badge>
            </div>
            <div className="font-mono text-2xl sm:text-[26px] font-medium tracking-[-0.03em] text-[var(--text-primary)] tabular-nums">
              $
              {metrics.totalEquity.toLocaleString("en-US", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </div>
            <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
              <span>
                LP Value:{" "}
                <span className="font-mono tabular-nums text-[var(--text-primary)]">
                  ${userLp.currentValueUsd.toFixed(2)}
                </span>
              </span>
              <span className="font-mono tabular-nums text-[var(--yes-color)]">
                {userLp.netEarningsUsd >= 0 ? "+" : ""}${userLp.netEarningsUsd.toFixed(2)} LP
              </span>
            </div>
          </div>

          {/* KPI 2: Available Collateral */}
          <div className="p-5 sm:p-6 space-y-2 border-b lg:border-b-0 sm:border-l lg:border-l-0 border-[var(--border-hairline)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Available Collateral
              </span>
              <span className="text-[11px] font-mono text-[var(--yes-color)] tabular-nums">
                {state.feeConfig.collateralYieldApyPct.toFixed(2)}% APY
              </span>
            </div>
            <div className="font-mono text-2xl sm:text-[26px] font-medium tracking-[-0.03em] text-[var(--text-primary)] tabular-nums">
              $
              {metrics.available.toLocaleString("en-US", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </div>
            <div className="text-xs text-[var(--text-secondary)] tabular-nums">
              Yield &amp; Rebates:{" "}
              <span className="font-mono text-[var(--yes-color)]">
                +${((acc?.yieldEarnedUsd ?? 0) + (acc?.makerRebatesEarnedUsd ?? 0)).toFixed(4)}
              </span>
            </div>
          </div>

          {/* KPI 3: Active Exposure / Unrealized PnL */}
          <div className="p-5 sm:p-6 space-y-2 border-b sm:border-b-0 border-[var(--border-hairline)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Active Exposure
              </span>
              <Badge variant="default">{metrics.activeCount} open</Badge>
            </div>
            <div className="font-mono text-2xl sm:text-[26px] font-medium tracking-[-0.03em] text-[var(--text-primary)] tabular-nums">
              $
              {metrics.activeExposure.toLocaleString("en-US", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </div>
            <div className="text-xs text-[var(--text-secondary)] tabular-nums">
              Unrealized PnL:{" "}
              <span
                className="font-mono font-medium"
                style={{
                  color:
                    metrics.unrealizedPerpPnl >= 0 ? "var(--yes-color)" : "var(--no-color)",
                }}
              >
                {metrics.unrealizedPerpPnl >= 0 ? "+" : ""}${metrics.unrealizedPerpPnl.toFixed(2)}
              </span>
            </div>
          </div>

          {/* KPI 4: Voltz XP & Rank */}
          <div className="p-5 sm:p-6 space-y-2 sm:border-l lg:border-l-0 border-[var(--border-hairline)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Voltz XP &amp; Rank
              </span>
              <Badge variant="sage">
                {metrics.rank ? `Rank #${metrics.rank}` : "Unranked"}
              </Badge>
            </div>
            <div className="font-mono text-2xl sm:text-[26px] font-medium tracking-[-0.03em] text-[var(--text-primary)] tabular-nums">
              {(acc?.predictPoints ?? 0).toLocaleString("en-US")}{" "}
              <span className="text-sm font-normal text-[var(--text-muted)]">VP</span>
            </div>
            <div className="text-xs text-[var(--text-secondary)] tabular-nums">
              Win Streak: <span className="font-mono text-[var(--text-primary)]">{acc?.winStreak ?? 0}</span> · Volume:{" "}
              <span className="font-mono text-[var(--text-primary)]">${(acc?.totalVolumeUsd ?? 0).toFixed(0)}</span>
            </div>
          </div>
        </div>
      </Card>

      {/* Personal pm-AMM LP Earnings Banner (always accessible + quick jump to /vault) */}
      <Card padding="md" className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
              YOUR PM-AMM LP VAULT ATTRIBUTION
            </span>
            <Badge variant="volt">{userLp.apyPct.toFixed(1)}% APY</Badge>
            <Badge variant="default">{userLp.poolSharePct.toFixed(3)}% Pool Share</Badge>
          </div>
          <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 pt-0.5 text-xs tabular-nums">
            <span>
              Principal:{" "}
              <strong className="font-mono text-[var(--text-primary)]">
                ${userLp.stakedPrincipalUsd.toFixed(2)}
              </strong>
            </span>
            <span>
              Current Value:{" "}
              <strong className="font-mono text-[var(--text-primary)]">
                ${userLp.currentValueUsd.toFixed(2)}
              </strong>
            </span>
            <span>
              Net LP Earnings:{" "}
              <strong
                className="font-mono"
                style={{ color: userLp.netEarningsUsd >= 0 ? "var(--yes-color)" : "var(--no-color)" }}
              >
                {userLp.netEarningsUsd >= 0 ? "+" : ""}${userLp.netEarningsUsd.toFixed(2)} (
                {userLp.roiPct >= 0 ? "+" : ""}
                {userLp.roiPct.toFixed(2)}%)
              </strong>
            </span>
            <span className="text-[var(--text-secondary)]">
              Fees +${userLp.feeEarningsUsd.toFixed(2)} · 4.5% Yield +$
              {userLp.collateralYieldUsd.toFixed(2)} · MM{" "}
              {userLp.mmPnlUsd >= 0 ? "+" : ""}${userLp.mmPnlUsd.toFixed(2)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button size="sm" variant="secondary" onClick={openLpFlex}>
            <Share2 className="h-3.5 w-3.5" strokeWidth={1.6} />
            Share LP Flex
          </Button>
          <Link href="/vault">
            <Button size="sm" variant="volt">
              Open /vault Analytics <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
            </Button>
          </Link>
        </div>
      </Card>

      {/* Main Tabbed Workspace */}
      <section className="space-y-5">
        <Tabs<PortfolioTab>
          variant="underline"
          ariaLabel="Portfolio sections"
          value={activeTab}
          onChange={setActiveTab}
          items={[
            {
              value: "predictions",
              label: "Active Predictions",
              badge: <Badge variant="default">{predPositions.length}</Badge>,
            },
            {
              value: "perps",
              label: "Open Perps",
              badge: <Badge variant="default">{perpPositions.length}</Badge>,
            },
            {
              value: "orders",
              label: "Resting Orders",
              badge: <Badge variant="default">{restingOrders.length}</Badge>,
            },
            {
              value: "vault",
              label: "LP Vault & Rebates",
              badge: (
                <Badge variant="yes">
                  {state.lpVault.estimatedAprPct.toFixed(1)}% APR
                </Badge>
              ),
            },
            {
              value: "leaderboard",
              label: "Leaderboard",
              badge: <Badge variant="default">{state.leaderboard.length}</Badge>,
            },
          ]}
        />

        {/* Tab 1: Active Predictions */}
        {activeTab === "predictions" && (
          <Card padding="none" className="overflow-hidden">
            {/* Desktop Table */}
            <div className="hidden md:block">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Market</TableHeaderCell>
                    <TableHeaderCell>Side</TableHeaderCell>
                    <TableHeaderCell className="text-right">Shares</TableHeaderCell>
                    <TableHeaderCell className="text-right">Entry</TableHeaderCell>
                    <TableHeaderCell className="text-right">Margin</TableHeaderCell>
                    <TableHeaderCell className="text-right">Status / Payout</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {predPositions.length === 0 ? (
                    <TableEmpty
                      colSpan={6}
                      title={`No prediction positions in ${activeMode === "DEMO" ? "Demo" : "Devnet"} mode`}
                      description="Trade 5m, 15m, or 1h BTC/ETH/SOL outcomes or zero-liquidation catalyst markets."
                      action={
                        <Link href="/markets">
                          <Button size="sm" variant="primary">
                            Explore Markets <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
                          </Button>
                        </Link>
                      }
                    />
                  ) : (
                    predPositions.map((p) => (
                      <TableRow key={p.id} interactive>
                        <TableCell className="font-medium text-[var(--text-primary)]">
                          <div>{p.seriesId}</div>
                          <div className="text-[11px] font-mono text-[var(--text-muted)]">
                            Round #{p.roundNumber} · {p.leverage}x
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={p.side === "YES" ? "yes" : "no"}>{p.side}</Badge>
                        </TableCell>
                        <TableCell className="text-right font-mono">{p.shares.toFixed(2)}</TableCell>
                        <TableCell className="text-right font-mono text-[var(--text-secondary)]">
                          {(p.entrySharePrice * 100).toFixed(1)}¢
                        </TableCell>
                        <TableCell className="text-right font-mono">
                          ${p.marginUsd.toFixed(2)}
                        </TableCell>
                        <TableCell className="text-right font-mono">
                          {p.settled ? (
                            <Badge variant={(p.payoutUsd ?? 0) >= p.marginUsd ? "yes" : "default"}>
                              {p.closeReason || "SETTLED"} · ${(p.payoutUsd ?? 0).toFixed(2)}
                            </Badge>
                          ) : (
                            <Badge variant="sage" dot>
                              Open
                            </Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[var(--border-hairline)]">
              {predPositions.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    No prediction positions yet
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    Trade 5m, 15m, or 1h BTC/ETH/SOL outcomes with up to 10x Voltz Boost.
                  </p>
                  <Link href="/markets" className="inline-block">
                    <Button size="sm" variant="primary">
                      Explore Markets <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
                    </Button>
                  </Link>
                </div>
              ) : (
                predPositions.map((p) => (
                  <div key={p.id} className="p-4 space-y-2.5 text-xs tabular-nums">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-[var(--text-primary)]">{p.seriesId}</span>
                        <Badge variant={p.side === "YES" ? "yes" : "no"}>{p.side} {p.leverage}x</Badge>
                      </div>
                      <Badge variant={p.settled ? "default" : "sage"}>
                        {p.settled ? p.closeReason || "SETTLED" : "Open"}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-3 gap-2 font-mono text-[11px] text-[var(--text-secondary)]">
                      <div>
                        <span className="block text-[var(--text-muted)]">Shares</span>
                        <span className="text-[var(--text-primary)]">{p.shares.toFixed(1)}</span>
                      </div>
                      <div>
                        <span className="block text-[var(--text-muted)]">Margin</span>
                        <span className="text-[var(--text-primary)]">${p.marginUsd.toFixed(2)}</span>
                      </div>
                      <div className="text-right">
                        <span className="block text-[var(--text-muted)]">Payout</span>
                        <span className="text-[var(--text-primary)]">
                          {p.settled ? `$${(p.payoutUsd ?? 0).toFixed(2)}` : "Pending"}
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        )}

        {/* Tab 2: Open Perps */}
        {activeTab === "perps" && (
          <Card padding="none" className="overflow-hidden">
            <div className="hidden md:block">
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Market</TableHeaderCell>
                    <TableHeaderCell>Direction</TableHeaderCell>
                    <TableHeaderCell className="text-right">Notional</TableHeaderCell>
                    <TableHeaderCell className="text-right">Entry / Mark</TableHeaderCell>
                    <TableHeaderCell className="text-right">Liq. Price</TableHeaderCell>
                    <TableHeaderCell className="text-right">PnL / Status</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {perpPositions.length === 0 ? (
                    <TableEmpty
                      colSpan={6}
                      title={`No perpetual positions in ${activeMode === "DEMO" ? "Demo" : "Devnet"} mode`}
                      description="Go Long or Short on SOL, ETH, or BTC perpetuals up to 50x with optional 1-click Voltz Shield."
                      action={
                        <Link href="/perps">
                          <Button size="sm" variant="primary">
                            Open Perps Terminal <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
                          </Button>
                        </Link>
                      }
                    />
                  ) : (
                    perpPositions.map((pp) => (
                      <TableRow key={pp.id} interactive>
                        <TableCell className="font-medium text-[var(--text-primary)]">
                          {pp.marketId}
                        </TableCell>
                        <TableCell>
                          <Badge variant={pp.side === "LONG" ? "yes" : "no"}>
                            {pp.side} {pp.leverage}x
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-mono">
                          ${pp.notionalUsd.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                        </TableCell>
                        <TableCell className="text-right font-mono text-[var(--text-secondary)]">
                          ${pp.entryPrice.toFixed(2)} / ${pp.markPrice.toFixed(2)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-[var(--no-color)]">
                          ${pp.liquidationPrice.toFixed(2)}
                        </TableCell>
                        <TableCell className="text-right font-mono">
                          {pp.closed ? (
                            <Badge variant="default">
                              {pp.closeReason || "CLOSED"} · ${(pp.payoutUsd ?? 0).toFixed(2)}
                            </Badge>
                          ) : (
                            <span
                              style={{
                                color:
                                  pp.unrealizedPnlUsd >= 0
                                    ? "var(--yes-color)"
                                    : "var(--no-color)",
                              }}
                            >
                              {pp.unrealizedPnlUsd >= 0 ? "+" : ""}${pp.unrealizedPnlUsd.toFixed(2)} ({pp.roePct}%)
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            <div className="md:hidden divide-y divide-[var(--border-hairline)]">
              {perpPositions.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    No perpetual positions yet
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    Trade SOL, BTC, or ETH perpetuals with index-price liquidations.
                  </p>
                  <Link href="/perps" className="inline-block">
                    <Button size="sm" variant="primary">
                      Open Perps Terminal <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
                    </Button>
                  </Link>
                </div>
              ) : (
                perpPositions.map((pp) => (
                  <div key={pp.id} className="p-4 space-y-2.5 text-xs tabular-nums">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-[var(--text-primary)]">{pp.marketId}</span>
                        <Badge variant={pp.side === "LONG" ? "yes" : "no"}>
                          {pp.side} {pp.leverage}x
                        </Badge>
                      </div>
                      <span
                        className="font-mono font-medium"
                        style={{
                          color:
                            pp.unrealizedPnlUsd >= 0 ? "var(--yes-color)" : "var(--no-color)",
                        }}
                      >
                        {pp.closed
                          ? `${pp.closeReason || "CLOSED"} ($${(pp.payoutUsd ?? 0).toFixed(2)})`
                          : `${pp.unrealizedPnlUsd >= 0 ? "+" : ""}$${pp.unrealizedPnlUsd.toFixed(2)}`}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 font-mono text-[11px] text-[var(--text-secondary)]">
                      <div>
                        <span className="block text-[var(--text-muted)]">Notional</span>
                        <span className="text-[var(--text-primary)]">${pp.notionalUsd.toFixed(0)}</span>
                      </div>
                      <div>
                        <span className="block text-[var(--text-muted)]">Entry</span>
                        <span className="text-[var(--text-primary)]">${pp.entryPrice.toFixed(2)}</span>
                      </div>
                      <div className="text-right">
                        <span className="block text-[var(--text-muted)]">Liq.</span>
                        <span className="text-[var(--no-color)]">${pp.liquidationPrice.toFixed(2)}</span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        )}

        {/* Tab 3: Resting Limit Orders */}
        {activeTab === "orders" && (
          <Card padding="none" className="overflow-hidden">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Market</TableHeaderCell>
                  <TableHeaderCell>Side</TableHeaderCell>
                  <TableHeaderCell className="text-right">Limit Price</TableHeaderCell>
                  <TableHeaderCell className="text-right">Remaining Shares</TableHeaderCell>
                  <TableHeaderCell className="text-right">Locked Margin</TableHeaderCell>
                  <TableHeaderCell className="text-right">Fee Tier</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {restingOrders.length === 0 ? (
                  <TableEmpty
                    colSpan={6}
                    title="No resting maker limit orders"
                    description="Place a resting Limit Order on /markets to pay 0.00% maker fees and earn taker fee rebates."
                    action={
                      <Link href="/markets">
                        <Button size="sm" variant="secondary">
                          Place Maker Limit <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
                        </Button>
                      </Link>
                    }
                  />
                ) : (
                  restingOrders.map((o) => (
                    <TableRow key={o.id} interactive>
                      <TableCell className="font-medium text-[var(--text-primary)]">
                        {o.seriesId} <span className="font-mono text-xs text-[var(--text-muted)]">#{o.roundNumber}</span>
                      </TableCell>
                      <TableCell>
                        <Badge variant={o.side === "YES" ? "yes" : "no"}>{o.side}</Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {(o.limitPrice * 100).toFixed(1)}¢
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {o.remainingContracts.toFixed(2)} / {o.contracts.toFixed(2)}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        ${(o.remainingLockedMarginUsd ?? o.lockedMarginUsd).toFixed(2)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Badge variant="yes">0.00% Maker</Badge>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </Card>
        )}

        {/* Tab 4: Unified LP Vault & Fee Rebates */}
        {activeTab === "vault" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card padding="lg" className="lg:col-span-7 space-y-5">
              <CardHeader
                kicker="YOUR PM-AMM LP VAULT EARNINGS"
                title="pm-AMM Liquidity Vault"
                subtitle="Share-accounted vault backing all 5m/15m/1h prediction markets, combos, max-loss catalysts, and SOL/ETH/BTC perpetuals."
                action={
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="secondary" onClick={openLpFlex}>
                      <Share2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                      Share LP Flex
                    </Button>
                    <Link href="/vault">
                      <Button size="sm" variant="volt">
                        Full /vault <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
                      </Button>
                    </Link>
                  </div>
                }
              />

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)] p-3.5 text-xs tabular-nums">
                <div>
                  <span className="block text-[11px] text-[var(--text-muted)]">Staked Principal</span>
                  <span className="font-mono font-medium text-[var(--text-primary)]">
                    ${userLp.stakedPrincipalUsd.toFixed(2)}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-[var(--text-muted)]">Current LP Value</span>
                  <span className="font-mono font-medium text-[var(--text-primary)]">
                    ${userLp.currentValueUsd.toFixed(2)}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-[var(--text-muted)]">Net LP Earnings</span>
                  <span
                    className="font-mono font-medium"
                    style={{
                      color: userLp.netEarningsUsd >= 0 ? "var(--yes-color)" : "var(--no-color)",
                    }}
                  >
                    {userLp.netEarningsUsd >= 0 ? "+" : ""}${userLp.netEarningsUsd.toFixed(2)} (
                    {userLp.roiPct >= 0 ? "+" : ""}
                    {userLp.roiPct.toFixed(2)}%)
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-[var(--text-muted)]">Pool Ownership</span>
                  <span className="font-mono font-medium text-[var(--volt-text-accent)]">
                    {userLp.poolSharePct.toFixed(3)}%
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-xs tabular-nums">
                <div className="flex justify-between sm:block">
                  <span className="block text-[11px] text-[var(--text-muted)]">Fee Yield Earned</span>
                  <span className="font-mono font-medium text-[var(--yes-color)]">
                    +${userLp.feeEarningsUsd.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between sm:block">
                  <span className="block text-[11px] text-[var(--text-muted)]">4.5% Collateral Yield</span>
                  <span className="font-mono font-medium text-[var(--yes-color)]">
                    +${userLp.collateralYieldUsd.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between sm:block">
                  <span className="block text-[11px] text-[var(--text-muted)]">Counterparty MM Share</span>
                  <span
                    className="font-mono font-medium"
                    style={{ color: userLp.mmPnlUsd >= 0 ? "var(--yes-color)" : "var(--no-color)" }}
                  >
                    {userLp.mmPnlUsd >= 0 ? "+" : ""}${userLp.mmPnlUsd.toFixed(2)}
                  </span>
                </div>
              </div>

              <Input
                label="Vault Amount"
                labelRight={`Available: $${metrics.available.toFixed(2)}`}
                prefix="$"
                suffix="USDC"
                mono
                type="number"
                min={1}
                value={lpAmount}
                error={lpError}
                onChange={(e) => {
                  setLpAmount(e.target.value);
                  setLpError(null);
                }}
                hint="Deposits >= $10.00 mint vault shares; withdrawals within 1h incur a 0.10% anti-JIT fee retained in the pool."
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Button
                  variant="primary"
                  fullWidth
                  loading={lpBusy === "DEPOSIT"}
                  disabled={lpBusy !== null}
                  onClick={() => void handleDepositLp()}
                >
                  <ArrowDownToLine className="h-4 w-4" strokeWidth={1.6} />
                  Deposit LP
                </Button>
                <Button
                  variant="secondary"
                  fullWidth
                  loading={lpBusy === "WITHDRAW"}
                  disabled={lpBusy !== null}
                  onClick={() => void handleWithdrawLp()}
                >
                  <ArrowUpFromLine className="h-4 w-4" strokeWidth={1.6} />
                  Withdraw LP
                </Button>
              </div>
            </Card>

            <Card padding="lg" className="lg:col-span-5 space-y-5">
              <CardHeader
                kicker="TAKER FEE DISCOUNT"
                title="Invite &amp; Rebate Program"
                subtitle="Apply an existing trader's invite code once to permanently cut taker fees by 10% (0.90x) and earn +200 VP after $50 volume."
                action={<Gift className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.6} />}
              />

              <div className="space-y-2">
                <div className="text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--text-muted)]">
                  Protocol Genesis Codes
                </div>
                <div className="flex flex-wrap gap-2">
                  {["VOLTZ", "SPARK", "SOLANA"].map((c) => (
                    <Button
                      key={c}
                      size="sm"
                      variant={inviteCode.toUpperCase() === c ? "primary" : "secondary"}
                      disabled={codeBusy}
                      onClick={() => {
                        setInviteCode(c);
                        void handleApplyCode(c);
                      }}
                    >
                      {c}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="flex items-end gap-2">
                <div className="flex-1 min-w-0">
                  <Input
                    label="Invite Code"
                    mono
                    type="text"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                    placeholder="VOLTZ"
                  />
                </div>
                <Button
                  variant="primary"
                  loading={codeBusy}
                  disabled={codeBusy}
                  onClick={() => void handleApplyCode(inviteCode)}
                >
                  Apply
                </Button>
              </div>

              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)] p-3.5 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                  <ShieldCheck className="h-4 w-4 text-[var(--yes-color)] shrink-0" strokeWidth={1.6} />
                  <span>
                    Active discount:{" "}
                    <strong className="text-[var(--text-primary)] font-mono">
                      {acc?.referralCodeUsed ? `${acc.referralCodeUsed} (-10%)` : "None"}
                    </strong>
                  </span>
                </div>
                <Layers className="h-4 w-4 text-[var(--text-muted)] shrink-0" strokeWidth={1.6} />
              </div>
            </Card>
          </div>
        )}

        {/* Tab 5: Leaderboard */}
        {activeTab === "leaderboard" && (
          <Card padding="none" className="overflow-hidden">
            {state.leaderboard.length === 0 ? (
              <div className="p-6">
                <SkeletonTable rows={3} cols={5} />
              </div>
            ) : (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Rank</TableHeaderCell>
                    <TableHeaderCell>Trader Wallet</TableHeaderCell>
                    <TableHeaderCell className="text-right">Total Volume</TableHeaderCell>
                    <TableHeaderCell className="text-right">Maker Volume</TableHeaderCell>
                    <TableHeaderCell className="text-right">Streak</TableHeaderCell>
                    <TableHeaderCell className="text-right">Voltz Points</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {state.leaderboard.map((r) => {
                    const isMe = r.wallet === activeWallet;
                    return (
                      <TableRow key={r.wallet} interactive className={isMe ? "bg-[var(--bg-elevated)]/80" : ""}>
                        <TableCell className="font-mono font-medium text-[var(--text-primary)]">
                          <span className="inline-flex items-center gap-1.5">
                            {r.rank <= 3 && (
                              <Trophy className="h-3.5 w-3.5 text-[var(--accent-sand)]" strokeWidth={1.6} />
                            )}
                            #{r.rank}
                          </span>
                        </TableCell>
                        <TableCell className="font-mono text-[var(--text-secondary)]">
                          {r.wallet.slice(0, 6)}...{r.wallet.slice(-6)}
                          {isMe && (
                            <Badge variant="ivory" className="ml-2">
                              You
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-mono">
                          ${r.totalVolumeUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })}
                        </TableCell>
                        <TableCell className="text-right font-mono text-[var(--text-secondary)]">
                          ${r.makerVolumeUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })}
                        </TableCell>
                        <TableCell className="text-right font-mono">{r.winStreak}W</TableCell>
                        <TableCell className="text-right font-mono font-medium text-[var(--text-primary)]">
                          {r.predictPoints.toLocaleString("en-US")} VP
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </Card>
        )}
      </section>

      {/* Prediction Credit: Borrow up to 35% LTV USDC against open pm-AMM YES/NO shares */}
      <PredictionCreditPanel />

      <PnlFlexModal open={Boolean(flexData)} onClose={() => setFlexData(null)} data={flexData} />
    </div>
  );
}
