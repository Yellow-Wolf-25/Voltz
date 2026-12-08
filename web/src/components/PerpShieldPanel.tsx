"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Share2, Shield, ShieldCheck, Zap } from "lucide-react";
import { BACKEND_URL, useVolt } from "@/context/VoltContext";
import { VoltzShieldPosition } from "@/lib/types";
import { FlexCardPayload, PnlFlexModal } from "@/components/PnlFlexModal";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tabs,
} from "@/components/ui";

type PerpMarketId = "SOL-PERP" | "ETH-PERP" | "BTC-PERP";
type ShieldWindow = "5M" | "15M" | "1H";

const MARKET_TABS: Array<{ value: PerpMarketId; label: string }> = [
  { value: "SOL-PERP", label: "SOL" },
  { value: "ETH-PERP", label: "ETH" },
  { value: "BTC-PERP", label: "BTC" },
];

const WINDOW_TABS: Array<{ value: ShieldWindow; label: string }> = [
  { value: "5M", label: "5m" },
  { value: "15M", label: "15m" },
  { value: "1H", label: "1h" },
];

export function PerpShieldPanel() {
  const {
    state,
    activeWallet,
    isAuthenticated,
    setCollateralModalOpen,
    authedPost,
    refreshState,
    showToast,
  } = useVolt();

  const [perpMarketId, setPerpMarketId] = useState<PerpMarketId>("SOL-PERP");
  const [perpSide, setPerpSide] = useState<"LONG" | "SHORT">("LONG");
  const [perpMarginUsd, setPerpMarginUsd] = useState("100");
  const [perpLeverage, setPerpLeverage] = useState(10);
  const [shieldWindow, setShieldWindow] = useState<ShieldWindow>("15M");
  const [shieldMarginUsd, setShieldMarginUsd] = useState("25");
  const [submitting, setSubmitting] = useState(false);
  const [shields, setShields] = useState<VoltzShieldPosition[]>([]);
  const [flexData, setFlexData] = useState<FlexCardPayload | null>(null);

  const openShieldFlex = (sh: VoltzShieldPosition) => {
    setFlexData({
      title: `${sh.perpMarketId} ${sh.perpSide} + ${sh.shieldSeriesId} ${sh.shieldSide} Shield`,
      subtitle: "1-Click Voltz Shield · Atomic Perp + Opposite Prediction Hedge",
      badgeText: `SHIELD · ${sh.perpLeverage}x`,
      side: sh.perpSide,
      headlineValue: `${sh.perpLeverage}x HEDGED`,
      headlinePositive: true,
      subMetricLeftLabel: "Perp Notional",
      subMetricLeftValue: `$${sh.perpNotionalUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })} USD`,
      subMetricRightLabel: "Combined Margin",
      subMetricRightValue: `$${sh.totalMarginUsd.toFixed(2)} USDC`,
    });
  };

  const assetPrefix = perpMarketId.split("-")[0];
  const shieldSeriesId = `${assetPrefix}-${shieldWindow}`;
  const shieldSide: "YES" | "NO" = perpSide === "LONG" ? "NO" : "YES";

  const selectedPerp = useMemo(
    () => state.perpMarkets.find((m) => m.marketId === perpMarketId) ?? state.perpMarkets[0],
    [state.perpMarkets, perpMarketId]
  );

  const selectedRound = useMemo(
    () => state.markets.find((m) => m.seriesId === shieldSeriesId),
    [state.markets, shieldSeriesId]
  );

  const fetchShields = useCallback(async () => {
    if (!activeWallet) return;
    try {
      const res = await fetch(
        `${BACKEND_URL}/api/v2/shield/positions?wallet=${encodeURIComponent(activeWallet)}`
      );
      if (res.ok) {
        const json = await res.json();
        if (json.ok && Array.isArray(json.shields)) {
          setShields(json.shields);
        }
      }
    } catch {
      // offline fallback
    }
  }, [activeWallet]);

  useEffect(() => {
    void fetchShields();
  }, [fetchShields]);

  const availableBalance = state.user?.account.balanceUsd ?? 0;
  const parsedPerpMargin = perpMarginUsd.trim() === "" ? NaN : Number(perpMarginUsd);
  const parsedShieldMargin = shieldMarginUsd.trim() === "" ? NaN : Number(shieldMarginUsd);
  const safePerpMargin = Number.isFinite(parsedPerpMargin) ? Math.max(0, parsedPerpMargin) : 0;
  const safeShieldMargin = Number.isFinite(parsedShieldMargin) ? Math.max(0, parsedShieldMargin) : 0;
  const totalMargin = safePerpMargin + safeShieldMargin;
  const notionalUsd = safePerpMargin * perpLeverage;
  const shieldPrice = selectedRound
    ? shieldSide === "YES"
      ? selectedRound.yesPrice
      : selectedRound.noPrice
    : 0.5;
  const estShieldPayout = shieldPrice > 0 ? safeShieldMargin / shieldPrice : 0;

  const perpMarginError =
    perpMarginUsd.trim() === ""
      ? "Enter a perp margin amount (min $5.00)"
      : !Number.isFinite(parsedPerpMargin) || parsedPerpMargin < 5
      ? "Minimum perp margin is $5.00 USD"
      : parsedPerpMargin > 50_000
      ? "Maximum perp margin is $50,000 USD"
      : null;

  const shieldMarginError =
    shieldMarginUsd.trim() === ""
      ? "Enter a shield collateral amount (min $1.00)"
      : !Number.isFinite(parsedShieldMargin) || parsedShieldMargin < 1
      ? "Minimum shield collateral is $1.00 USDC"
      : parsedShieldMargin > 25_000
      ? "Maximum shield collateral is $25,000 USDC"
      : null;

  const insufficientBalance =
    isAuthenticated &&
    !perpMarginError &&
    !shieldMarginError &&
    totalMargin > availableBalance + 1e-6;

  const handleOpenShield = async (e: React.FormEvent) => {
    e.preventDefault();
    if (perpMarginError) {
      showToast("err", perpMarginError);
      return;
    }
    if (shieldMarginError) {
      showToast("err", shieldMarginError);
      return;
    }
    if (insufficientBalance) {
      setCollateralModalOpen(true);
      showToast(
        "err",
        `Insufficient balance ($${availableBalance.toFixed(2)} available, $${totalMargin.toFixed(2)} needed). Deposit collateral first.`
      );
      return;
    }
    setSubmitting(true);
    try {
      const res = await authedPost<{ shield?: VoltzShieldPosition }>("/api/v2/shield/open", {
        perpMarketId,
        perpSide,
        perpMarginUsd: safePerpMargin,
        perpLeverage,
        shieldSeriesId,
        shieldMarginUsd: safeShieldMargin,
      });
      if (!res.ok || !res.shield) {
        throw new Error(res.error || "Could not execute 1-Click Voltz Shield");
      }
      setShields((prev) => [res.shield!, ...prev]);
      await refreshState();
      showToast("ok", `Voltz Shield active: ${res.shield.protectedDownsideSummary}`);
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section aria-label="1-Click Voltz Shield Perp Hedge">
      <Card padding="lg" className="space-y-6">
        <CardHeader
          kicker="ATOMIC CROSS-PRODUCT HEDGE"
          title={
            <span className="inline-flex items-center gap-2">
              <Shield className="h-4 w-4 text-[var(--volt-text-accent)]" strokeWidth={1.6} />
              1-Click Voltz Shield
            </span>
          }
          subtitle="Pair a leveraged perpetual with an opposite short-window prediction shield in one atomic order—with automatic leg-2 rollback if either leg fails."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="volt" dot>
                Rollback Protected
              </Badge>
              {selectedPerp && (
                <Badge variant="default">
                  {selectedPerp.marketId} ${selectedPerp.markPrice.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                </Badge>
              )}
            </div>
          }
        />

        <form noValidate onSubmit={handleOpenShield} className="space-y-5">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Leg 1: Perpetual Position */}
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/60 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
                <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-primary)]">
                  Leg 1 · Perpetual Position
                </span>
                <span className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                  Notional ${notionalUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })}
                </span>
              </div>

              <Tabs
                items={MARKET_TABS}
                value={perpMarketId}
                onChange={setPerpMarketId}
                size="sm"
                fullWidth
                ariaLabel="Select perpetual market for Voltz Shield"
              />

              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant={perpSide === "LONG" ? "yes" : "secondary"}
                  size="sm"
                  fullWidth
                  aria-pressed={perpSide === "LONG"}
                  onClick={() => setPerpSide("LONG")}
                >
                  <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.8} />
                  Long
                </Button>
                <Button
                  variant={perpSide === "SHORT" ? "no" : "secondary"}
                  size="sm"
                  fullWidth
                  aria-pressed={perpSide === "SHORT"}
                  onClick={() => setPerpSide("SHORT")}
                >
                  <ArrowDownRight className="h-3.5 w-3.5" strokeWidth={1.8} />
                  Short
                </Button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  id="shield-perp-margin"
                  type="number"
                  label="Perp Margin (Any amount ≥ $5)"
                  prefix="$"
                  suffix="USD"
                  mono
                  value={perpMarginUsd}
                  onChange={(e) => setPerpMarginUsd(e.target.value)}
                  error={perpMarginError}
                />

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label
                      htmlFor="shield-perp-leverage"
                      className="font-medium text-[var(--text-secondary)]"
                    >
                      Leverage
                    </label>
                    <Badge variant="ivory">{perpLeverage}x</Badge>
                  </div>
                  <div className="flex h-[42px] items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3">
                    <input
                      id="shield-perp-leverage"
                      type="range"
                      min={1}
                      max={50}
                      value={perpLeverage}
                      onChange={(e) => setPerpLeverage(Number(e.target.value))}
                      className="w-full accent-[var(--text-primary)] cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Leg 2: Auto-Opposite Prediction Shield */}
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/60 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
                <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-primary)]">
                  Leg 2 · Auto-Opposite Shield
                </span>
                <Badge variant={shieldSide === "NO" ? "no" : "yes"}>
                  {shieldSeriesId} · {shieldSide}
                </Badge>
              </div>

              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                {perpSide === "LONG"
                  ? `Cushions your ${perpMarketId} LONG against sudden downside wicks: pays out automatically in USDC if ${assetPrefix} closes below strike at ${shieldWindow} expiry. Max shield loss is capped at collateral.`
                  : `Cushions your ${perpMarketId} SHORT against upside squeezes: pays out automatically in USDC if ${assetPrefix} closes above strike at ${shieldWindow} expiry. Max shield loss is capped at collateral.`}
              </p>

              <div className="space-y-1.5">
                <div className="text-xs font-medium text-[var(--text-secondary)]">
                  Protection Window
                </div>
                <Tabs
                  items={WINDOW_TABS}
                  value={shieldWindow}
                  onChange={setShieldWindow}
                  size="sm"
                  fullWidth
                  ariaLabel="Select shield protection window"
                />
              </div>

              <Input
                id="shield-hedge-margin"
                type="number"
                label="Shield Collateral (Any amount ≥ $1)"
                prefix="$"
                suffix="USDC"
                mono
                value={shieldMarginUsd}
                onChange={(e) => setShieldMarginUsd(e.target.value)}
                error={shieldMarginError}
              />

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs tabular-nums">
                <span className="text-[var(--text-secondary)]">Est. Shield Payout on Wick</span>
                <span className="font-mono font-semibold text-[var(--yes-color)]">
                  +${estShieldPayout.toFixed(2)} USDC
                </span>
              </div>
            </div>
          </div>

          {/* Atomic Execution Bar */}
          {insufficientBalance && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--no-color)]/45 bg-[var(--no-bg)] px-4 py-3 text-xs">
              <span className="font-medium text-[var(--text-primary)]">
                Combined margin (${totalMargin.toFixed(2)}) exceeds your available balance ($
                {availableBalance.toFixed(2)}).
              </span>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => setCollateralModalOpen(true)}
              >
                Deposit Collateral
              </Button>
            </div>
          )}

          <div className="flex flex-col items-stretch justify-between gap-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 sm:flex-row sm:items-center">
            <div className="space-y-1 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-[var(--text-primary)] font-medium tabular-nums">
                <span>Combined Atomic Margin</span>
                <span className="font-mono text-sm font-semibold">
                  ${totalMargin.toFixed(2)} USDC
                </span>
                <span className="text-[var(--text-muted)]">
                  (${safePerpMargin.toFixed(2)} Perp + ${safeShieldMargin.toFixed(2)} Shield)
                </span>
              </div>
              <p className="text-[var(--text-muted)]">
                Pre-flight margin check + atomic rollback preserves vault conservation if either leg fails.
              </p>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={submitting}
              disabled={Boolean(perpMarginError) || Boolean(shieldMarginError)}
              className="w-full sm:w-auto shrink-0"
            >
              <Zap className="h-4 w-4" strokeWidth={1.8} />
              {submitting ? "Executing Voltz Shield..." : "Activate 1-Click Voltz Shield"}
            </Button>
          </div>
        </form>

        {/* Active Voltz Shields List */}
        {shields.length > 0 && (
          <div className="border-t border-[var(--border-hairline)] pt-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--yes-color)]" strokeWidth={1.8} />
                Active Voltz Shields ({shields.length})
              </div>
            </div>

            <div className="hidden md:block">
              <Table>
                <TableHead>
                  <tr>
                    <TableHeaderCell>Perp Leg</TableHeaderCell>
                    <TableHeaderCell>Shield Leg</TableHeaderCell>
                    <TableHeaderCell>Protection Summary</TableHeaderCell>
                    <TableHeaderCell>Total Margin</TableHeaderCell>
                    <TableHeaderCell className="text-right">Share</TableHeaderCell>
                  </tr>
                </TableHead>
                <TableBody>
                  {shields.slice(0, 5).map((sh) => (
                    <TableRow key={sh.shieldId} interactive>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Badge variant={sh.perpSide === "LONG" ? "yes" : "no"}>
                            {sh.perpSide} {sh.perpLeverage}x
                          </Badge>
                          <span className="font-medium text-[var(--text-primary)]">
                            {sh.perpMarketId}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={sh.shieldSide === "NO" ? "no" : "yes"}>
                          {sh.shieldSeriesId} · {sh.shieldSide}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-[var(--text-secondary)]">
                        {sh.protectedDownsideSummary}
                      </TableCell>
                      <TableCell className="font-mono font-medium text-[var(--text-primary)]">
                        ${sh.totalMarginUsd.toFixed(2)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => openShieldFlex(sh)}
                        >
                          <Share2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                          Share Flex
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="space-y-2 md:hidden">
              {shields.slice(0, 5).map((sh) => (
                <div
                  key={sh.shieldId}
                  className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant={sh.perpSide === "LONG" ? "yes" : "no"}>
                      {sh.perpSide} {sh.perpLeverage}x {sh.perpMarketId}
                    </Badge>
                    <span className="font-mono font-medium text-[var(--text-primary)] tabular-nums">
                      ${sh.totalMarginUsd.toFixed(2)}
                    </span>
                  </div>
                  <p className="text-[var(--text-secondary)]">{sh.protectedDownsideSummary}</p>
                  <Button
                    variant="secondary"
                    size="sm"
                    fullWidth
                    onClick={() => openShieldFlex(sh)}
                  >
                    <Share2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                    Share Flex
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      <PnlFlexModal
        open={Boolean(flexData)}
        onClose={() => setFlexData(null)}
        data={flexData}
      />
    </section>
  );
}
