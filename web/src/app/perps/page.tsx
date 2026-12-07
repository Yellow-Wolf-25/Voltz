"use client";

import React, { Suspense, useEffect, useId, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowDownRight,
  ArrowUpRight,
  Layers,
  Share2,
  ShieldAlert,
  Zap,
} from "lucide-react";
import { useVolt } from "@/context/VoltContext";
import { PerpMarketState, PerpPositionState } from "@/lib/types";
import { PerpShieldPanel } from "@/components/PerpShieldPanel";
import { PerpAutoExitPanel } from "@/components/PerpAutoExitPanel";
import { CommunityPerpsPanel } from "@/components/CommunityPerpsPanel";
import { FlexCardPayload, PnlFlexModal } from "@/components/PnlFlexModal";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ChartWrapper,
  Input,
  Skeleton,
  SkeletonCard,
  SkeletonTable,
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui";

type PerpMarketId = "SOL-PERP" | "BTC-PERP" | "ETH-PERP";

function PerpChart({ perp }: { perp: PerpMarketState }) {
  const gradId = useId().replace(/:/g, "");
  const pts =
    perp.priceHistory.length > 1
      ? perp.priceHistory
      : [
          { ts: 0, price: perp.markPrice },
          { ts: 1, price: perp.markPrice },
        ];

  const w = 720;
  const h = 232;
  const padLeft = 14;
  const padRight = 64;
  const padTop = 18;
  const padBottom = 18;

  const vals = pts.map((p) => p.price);
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const span = Math.max(perp.markPrice * 0.001, (maxV - minV) * 1.25);
  const low = (minV + maxV) / 2 - span / 2;
  const high = low + span;

  const plotW = w - padLeft - padRight;
  const plotH = h - padTop - padBottom;

  const coords = pts.map((p, i) => {
    const x = padLeft + (i / Math.max(1, pts.length - 1)) * plotW;
    const norm = Math.max(0, Math.min(1, (p.price - low) / span));
    const y = padTop + (1 - norm) * plotH;
    return { x, y, price: p.price };
  });

  const pathD = coords
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(" ");

  const areaD = `${pathD} L ${coords[coords.length - 1].x.toFixed(1)} ${(h - padBottom).toFixed(
    1
  )} L ${coords[0].x.toFixed(1)} ${(h - padBottom).toFixed(1)} Z`;

  const lastPt = coords[coords.length - 1];
  const up = perp.change24hPct >= 0;
  const strokeColor = up ? "var(--yes-color)" : "var(--no-color)";

  const gridLevels = [0, 0.33, 0.66, 1].map((t) => ({
    y: padTop + t * plotH,
    price: high - t * span,
  }));

  const totalOiUsd = perp.openInterestLongUsd + perp.openInterestShortUsd;

  return (
    <ChartWrapper
      kicker="PERPETUAL MARK ORACLE"
      title={perp.title}
      price={`$${perp.markPrice.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`}
      delta={`${up ? "+" : ""}${perp.change24hPct.toFixed(2)}%`}
      deltaPositive={up}
      headerRight={
        <div className="flex flex-wrap items-center divide-x divide-[var(--border-hairline)] rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] text-xs tabular-nums">
          <div className="px-3 py-1.5">
            <div className="text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
              Index
            </div>
            <div className="font-mono font-medium text-[var(--text-primary)]">
              ${perp.indexPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>
          <div className="px-3 py-1.5">
            <div className="text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
              1h Funding
            </div>
            <div
              className="font-mono font-medium"
              style={{
                color:
                  perp.fundingRateHourlyPct >= 0 ? "var(--yes-color)" : "var(--no-color)",
              }}
            >
              {perp.fundingRateHourlyPct >= 0 ? "+" : ""}
              {perp.fundingRateHourlyPct.toFixed(4)}%
            </div>
          </div>
          <div className="px-3 py-1.5">
            <div className="text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
              Open Interest
            </div>
            <div className="font-mono font-medium text-[var(--text-primary)]">
              ${(totalOiUsd / 1_000_000).toFixed(2)}M
            </div>
          </div>
        </div>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <span>
              24h Vol{" "}
              <strong className="font-mono text-[var(--text-primary)]">
                ${(perp.volume24hUsd / 1_000_000).toFixed(2)}M
              </strong>
            </span>
            <span>
              Max Leverage{" "}
              <strong className="font-mono text-[var(--text-primary)]">
                {perp.maxLeverage}x
              </strong>
            </span>
            <span>
              Maint. Margin{" "}
              <strong className="font-mono text-[var(--text-primary)]">2.50%</strong>
            </span>
          </div>
          <span className="text-[11px] text-[var(--text-muted)]">
            Index-price liquidations · Unified Solana Vault
          </span>
        </div>
      }
    >
      <svg
        role="img"
        aria-label={`${perp.marketId} live mark price chart currently $${perp.markPrice.toFixed(2)}`}
        viewBox={`0 0 ${w} ${h}`}
        className="h-[210px] sm:h-[232px] w-full overflow-visible"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.18" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Subtle 1px horizontal gridlines & price axis */}
        {gridLevels.map((g, idx) => (
          <g key={idx}>
            <line
              x1={padLeft}
              y1={g.y}
              x2={w - padRight}
              y2={g.y}
              stroke="var(--border-hairline)"
              strokeWidth="1"
            />
            <text
              x={w - padRight + 8}
              y={g.y + 3.5}
              fill="var(--text-muted)"
              fontSize="10"
              fontFamily="var(--font-mono)"
            >
              ${g.price >= 1000 ? g.price.toFixed(0) : g.price.toFixed(2)}
            </text>
          </g>
        ))}

        {/* Live mark price dashed hairline */}
        <line
          x1={padLeft}
          y1={lastPt.y}
          x2={w - padRight}
          y2={lastPt.y}
          stroke="var(--border-strong)"
          strokeWidth="1"
          strokeDasharray="3 4"
        />

        {/* Area fill & price stroke */}
        <path d={areaD} fill={`url(#${gradId})`} />
        <path
          d={pathD}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Live terminal point */}
        <circle cx={lastPt.x} cy={lastPt.y} r="6" fill={strokeColor} opacity="0.2" />
        <circle cx={lastPt.x} cy={lastPt.y} r="3" fill={strokeColor} />
      </svg>
    </ChartWrapper>
  );
}

function PerpsContent() {
  const searchParams = useSearchParams();
  const initialMkt = (searchParams.get("m") as PerpMarketId) || "SOL-PERP";

  const {
    state,
    setState,
    backendLive,
    activeWallet,
    activeMode,
    demoUnlocked,
    setDemoModalOpen,
    setCollateralModalOpen,
    authedPost,
    web2User,
    showToast,
    refreshState,
  } = useVolt();

  const [marketId, setMarketId] = useState<PerpMarketId>(
    initialMkt === "BTC-PERP" || initialMkt === "ETH-PERP" ? initialMkt : "SOL-PERP"
  );
  const [side, setSide] = useState<"LONG" | "SHORT">("LONG");
  const [marginUsd, setMarginUsd] = useState<string>("50");
  const [leverage, setLeverage] = useState<number>(10);
  const [tpPrice, setTpPrice] = useState<string>("");
  const [slPrice, setSlPrice] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [closingPerpId, setClosingPerpId] = useState<string | null>(null);
  const [flexData, setFlexData] = useState<FlexCardPayload | null>(null);

  const openPerpFlex = (p: PerpPositionState) => {
    const pos = p.unrealizedPnlUsd >= 0;
    setFlexData({
      title: `${p.marketId} Perpetual Futures`,
      subtitle: `Notional $${p.notionalUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })} · Liq $${p.liquidationPrice.toFixed(2)}`,
      badgeText: `${p.side} · ${p.leverage}x`,
      side: p.side,
      headlineValue: `${pos ? "+" : ""}${p.roePct.toFixed(1)}%`,
      headlinePositive: pos,
      subMetricLeftLabel: "Entry → Mark Price",
      subMetricLeftValue: `$${p.entryPrice.toFixed(2)} → $${p.markPrice.toFixed(2)}`,
      subMetricRightLabel: "Unrealized PnL",
      subMetricRightValue: `${pos ? "+" : ""}$${p.unrealizedPnlUsd.toFixed(2)} USD`,
    });
  };

  useEffect(() => {
    const q = searchParams.get("m");
    if (q === "SOL-PERP" || q === "BTC-PERP" || q === "ETH-PERP") {
      setMarketId(q);
    }
  }, [searchParams]);

  const perp = useMemo(() => {
    return state.perpMarkets.find((p) => p.marketId === marketId) || state.perpMarkets[0];
  }, [state.perpMarkets, marketId]);

  const marginNum = Number(marginUsd) || 0;
  const notionalUsd = marginNum * leverage;
  const sizeAsset = notionalUsd / Math.max(0.01, perp.markPrice);
  const feeUsd = notionalUsd * (perp.takerFeeBps / 10000);
  const liqMove = Math.max(0.008, 1 / leverage - 0.025);
  const estLiqPrice =
    side === "LONG" ? perp.markPrice * (1 - liqMove) : perp.markPrice * (1 + liqMove);

  const maxBidSize = useMemo(
    () => Math.max(1e-6, ...perp.orderbook.bids.slice(0, 6).map((b) => b.sizeAsset)),
    [perp.orderbook.bids]
  );
  const maxAskSize = useMemo(
    () => Math.max(1e-6, ...perp.orderbook.asks.slice(0, 6).map((a) => a.sizeAsset)),
    [perp.orderbook.asks]
  );

  const bestBid = perp.orderbook.bids[0]?.price ?? perp.markPrice;
  const bestAsk = perp.orderbook.asks[0]?.price ?? perp.markPrice;
  const spreadBps = bestBid > 0 ? ((bestAsk - bestBid) / bestBid) * 10_000 : 0;

  async function handleOpenPerp() {
    if (!Number.isFinite(marginNum) || marginNum < 5) {
      showToast("err", "Minimum perpetual margin is $5.00 USDC");
      return;
    }
    if (activeMode === "DEMO" && !demoUnlocked) {
      setDemoModalOpen(true);
      return;
    }
    const curBal = state.user?.account.balanceUsd ?? 0;
    if (backendLive && activeMode === "DEVNET_LIVE" && curBal < marginNum) {
      setCollateralModalOpen(true);
      showToast("err", "Deposit Devnet SOL collateral first to open a Real Devnet perp");
      return;
    }
    setBusy(true);
    try {
      if (backendLive) {
        const json = await authedPost("/api/perp/open", {
          emailOrSocial: web2User?.email,
          marketId: perp.marketId,
          side,
          marginUsd: marginNum,
          leverage,
          tpPrice: tpPrice ? Number(tpPrice) : null,
          slPrice: slPrice ? Number(slPrice) : null,
        });
        if (!json.ok) throw new Error(json.error);
        await refreshState();
        showToast(
          "ok",
          `Opened ${leverage}x ${side} on ${perp.marketId} ($${notionalUsd.toLocaleString()} size)`
        );
      } else {
        setState((prev) => ({
          ...prev,
          user: prev.user
            ? {
                ...prev.user,
                account: {
                  ...prev.user.account,
                  balanceUsd: Math.max(0, prev.user.account.balanceUsd - marginNum - feeUsd),
                },
                perpPositions: [
                  {
                    id: `perp-${Date.now()}`,
                    wallet: activeWallet,
                    marketId: perp.marketId,
                    symbol: perp.symbol,
                    side,
                    marginUsd: marginNum,
                    leverage,
                    notionalUsd,
                    sizeAsset,
                    entryPrice: perp.markPrice,
                    markPrice: perp.markPrice,
                    liquidationPrice: estLiqPrice,
                    tpPrice: tpPrice ? Number(tpPrice) : null,
                    slPrice: slPrice ? Number(slPrice) : null,
                    unrealizedPnlUsd: 0,
                    roePct: 0,
                    fundingAccruedUsd: 0,
                    feesPaidUsd: feeUsd,
                    openedAtMs: Date.now(),
                    closed: false,
                  },
                  ...prev.user.perpPositions,
                ],
              }
            : null,
        }));
        showToast("ok", `Opened ${leverage}x ${side} on ${perp.marketId}`);
      }
    } catch (e) {
      showToast("err", (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleClosePerp(id: string) {
    setClosingPerpId(id);
    try {
      if (backendLive) {
        const json = await authedPost<{ payoutUsd: number }>("/api/perp/close", {
          perpPositionId: id,
        });
        if (!json.ok) {
          showToast("err", json.error || "Close failed");
          return;
        }
        await refreshState();
        showToast("ok", `Closed Perp — $${json.payoutUsd.toFixed(2)} returned to balance.`);
      } else {
        setState((prev) => ({
          ...prev,
          user: prev.user
            ? {
                ...prev.user,
                perpPositions: prev.user.perpPositions.map((p) =>
                  p.id === id ? { ...p, closed: true, closeReason: "MANUAL" } : p
                ),
              }
            : null,
        }));
        showToast("ok", "Perp position closed");
      }
    } catch (e) {
      showToast("err", (e as Error).message);
    } finally {
      setClosingPerpId(null);
    }
  }

  const openPerps = (state.user?.perpPositions || []).filter((p) => !p.closed);
  const availableBalance = state.user?.account.balanceUsd ?? 0;
  const marginInvalid = !Number.isFinite(marginNum) || marginNum < 5;
  const tpNum = tpPrice ? Number(tpPrice) : null;
  const slNum = slPrice ? Number(slPrice) : null;
  const tpError =
    tpNum !== null &&
    Number.isFinite(tpNum) &&
    ((side === "LONG" && tpNum <= perp.markPrice) ||
      (side === "SHORT" && tpNum >= perp.markPrice))
      ? `Must be ${side === "LONG" ? "above" : "below"} $${perp.markPrice.toFixed(2)}`
      : null;
  const slError =
    slNum !== null &&
    Number.isFinite(slNum) &&
    ((side === "LONG" && slNum >= perp.markPrice) ||
      (side === "SHORT" && slNum <= perp.markPrice))
      ? `Must be ${side === "LONG" ? "below" : "above"} $${perp.markPrice.toFixed(2)}`
      : null;
  const needsDemoUnlock = activeMode === "DEMO" && !demoUnlocked;
  const needsDeposit =
    backendLive && activeMode === "DEVNET_LIVE" && !marginInvalid && availableBalance < marginNum;

  return (
    <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      {/* Editorial Terminal Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[var(--border-hairline)] pb-6">
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
            SOLANA PERPETUAL DESK · 0% MAKER / 2 BPS TAKER
          </div>
          <h1 className="text-2xl sm:text-3xl font-medium tracking-[-0.03em] leading-tight text-[var(--text-primary)]">
            Perpetual Futures{" "}
            <span className="text-[var(--text-secondary)]">up to 50x leverage</span>
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant={backendLive ? "yes" : "default"} dot>
            {backendLive ? "Engine Live" : "Oracle Feed"}
          </Badge>
          <Badge variant="default">
            Avail. ${availableBalance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </Badge>
        </div>
      </div>

      {/* Compact Top Market Ticker Strip */}
      <Card padding="none" className="overflow-hidden">
        <div
          role="tablist"
          aria-label="Select perpetual market"
          className="grid grid-cols-1 divide-y divide-[var(--border-hairline)] sm:grid-cols-3 sm:divide-x sm:divide-y-0"
        >
          {state.perpMarkets.map((m) => {
            const active = m.marketId === perp.marketId;
            const positive = m.change24hPct >= 0;
            const oiM = ((m.openInterestLongUsd + m.openInterestShortUsd) / 1_000_000).toFixed(2);
            return (
              <button
                key={m.marketId}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMarketId(m.marketId)}
                className={[
                  "relative flex items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors duration-150 cursor-pointer",
                  active
                    ? "bg-[var(--bg-subtle)]"
                    : "bg-transparent hover:bg-[var(--bg-elevated)]/60",
                ].join(" ")}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                      {m.marketId}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {m.maxLeverage}x
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                    OI ${oiM}M · Fund {m.fundingRateHourlyPct >= 0 ? "+" : ""}
                    {m.fundingRateHourlyPct.toFixed(3)}%
                  </div>
                </div>

                <div className="text-right space-y-1 shrink-0">
                  <div className="font-mono text-sm font-medium text-[var(--text-primary)] tabular-nums">
                    ${m.markPrice.toLocaleString("en-US", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                  <Badge variant={positive ? "yes" : "no"}>
                    {positive ? "+" : ""}
                    {m.change24hPct.toFixed(2)}%
                  </Badge>
                </div>

                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[var(--text-primary)]"
                  />
                )}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Main 12-Col Terminal Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 8 Cols: Chart + Orderbook + Open Positions */}
        <div className="space-y-6 lg:col-span-8 min-w-0">
          <PerpChart perp={perp} />

          {/* High-Density Depth Orderbook */}
          <Card padding="md" className="space-y-4">
            <CardHeader
              kicker="DEPTH OF BOOK"
              title={`${perp.marketId} Orderbook`}
              subtitle={`Spread ${spreadBps.toFixed(1)} bps · Deep Unified Vault Liquidity`}
              action={<Badge variant="sage">0% Maker</Badge>}
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 font-mono text-xs tabular-nums">
              {/* Bids */}
              <div className="space-y-1">
                <div className="flex justify-between px-2 pb-1 font-sans text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  <span>Bid (USD)</span>
                  <span>Size ({perp.symbol})</span>
                </div>
                {perp.orderbook.bids.slice(0, 6).map((b, i) => {
                  const pct = Math.min(100, (b.sizeAsset / maxBidSize) * 100);
                  return (
                    <div
                      key={i}
                      className="relative flex items-center justify-between overflow-hidden rounded-md px-2.5 py-1.5 bg-[var(--bg-elevated)]/60"
                    >
                      <div
                        aria-hidden="true"
                        className="absolute inset-y-0 right-0 transition-all duration-150"
                        style={{ width: `${pct}%`, backgroundColor: "var(--yes-bg)" }}
                      />
                      <span className="relative z-10 font-medium text-[var(--yes-color)]">
                        ${b.price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                      <span className="relative z-10 text-[var(--text-primary)]">
                        {b.sizeAsset.toFixed(3)}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Asks */}
              <div className="space-y-1">
                <div className="flex justify-between px-2 pb-1 font-sans text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  <span>Ask (USD)</span>
                  <span>Size ({perp.symbol})</span>
                </div>
                {perp.orderbook.asks.slice(0, 6).map((a, i) => {
                  const pct = Math.min(100, (a.sizeAsset / maxAskSize) * 100);
                  return (
                    <div
                      key={i}
                      className="relative flex items-center justify-between overflow-hidden rounded-md px-2.5 py-1.5 bg-[var(--bg-elevated)]/60"
                    >
                      <div
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 transition-all duration-150"
                        style={{ width: `${pct}%`, backgroundColor: "var(--no-bg)" }}
                      />
                      <span className="relative z-10 font-medium text-[var(--no-color)]">
                        ${a.price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                      <span className="relative z-10 text-[var(--text-primary)]">
                        {a.sizeAsset.toFixed(3)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </Card>

          {/* Open Perpetual Positions */}
          <Card padding="none" className="overflow-hidden">
            <div className="p-5 border-b border-[var(--border-hairline)]">
              <CardHeader
                kicker="ACTIVE EXPOSURE"
                title={`Open Positions (${openPerps.length})`}
                action={
                  openPerps.length > 0 ? (
                    <Badge variant="ivory" dot>
                      Live Mark
                    </Badge>
                  ) : (
                    <Badge variant="default">Flat</Badge>
                  )
                }
              />
            </div>

            {openPerps.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-10 px-4 text-center">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-muted)]">
                  <Layers className="h-4 w-4" strokeWidth={1.6} />
                </div>
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  No open perpetual positions
                </p>
                <p className="max-w-sm text-xs text-[var(--text-muted)]">
                  Configure collateral, leverage, and optional TP/SL on the order ticket—or use Voltz Shield below for atomic downside protection.
                </p>
              </div>
            ) : (
              <>
                {/* Mobile Cards */}
                <div className="divide-y divide-[var(--border-hairline)] md:hidden">
                  {openPerps.map((p) => {
                    const pnlPos = p.unrealizedPnlUsd >= 0;
                    return (
                      <div key={p.id} className="p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Badge variant={p.side === "LONG" ? "yes" : "no"}>
                              {p.side} {p.leverage}x
                            </Badge>
                            <span className="text-sm font-medium text-[var(--text-primary)]">
                              {p.marketId}
                            </span>
                          </div>
                          <span
                            className="font-mono text-xs font-semibold tabular-nums"
                            style={{
                              color: pnlPos ? "var(--yes-color)" : "var(--no-color)",
                            }}
                          >
                            {pnlPos ? "+" : ""}${p.unrealizedPnlUsd.toFixed(2)} (
                            {p.roePct.toFixed(1)}%)
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 rounded-lg bg-[var(--bg-elevated)] p-2.5 font-mono text-[11px] tabular-nums">
                          <div>
                            <div className="font-sans text-[10px] text-[var(--text-muted)]">
                              Notional
                            </div>
                            <div className="font-medium text-[var(--text-primary)]">
                              ${p.notionalUsd.toFixed(0)}
                            </div>
                          </div>
                          <div>
                            <div className="font-sans text-[10px] text-[var(--text-muted)]">
                              Entry / Mark
                            </div>
                            <div className="font-medium text-[var(--text-primary)]">
                              ${p.entryPrice.toFixed(2)}
                            </div>
                          </div>
                          <div>
                            <div className="font-sans text-[10px] text-[var(--text-muted)]">
                              Liq. Price
                            </div>
                            <div className="font-medium text-[var(--no-color)]">
                              ${p.liquidationPrice.toFixed(2)}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            fullWidth
                            onClick={() => openPerpFlex(p)}
                          >
                            <Share2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                            Share Flex
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            fullWidth
                            loading={closingPerpId === p.id}
                            onClick={() => void handleClosePerp(p.id)}
                          >
                            {closingPerpId === p.id ? "Closing..." : "Close"}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block">
                  <Table>
                    <TableHead>
                      <tr>
                        <TableHeaderCell>Market</TableHeaderCell>
                        <TableHeaderCell>Size</TableHeaderCell>
                        <TableHeaderCell>Entry / Mark</TableHeaderCell>
                        <TableHeaderCell>Liq. Price</TableHeaderCell>
                        <TableHeaderCell>Unrealized PnL</TableHeaderCell>
                        <TableHeaderCell className="text-right">Action</TableHeaderCell>
                      </tr>
                    </TableHead>
                    <TableBody>
                      {openPerps.length === 0 ? (
                        <TableEmpty
                          colSpan={6}
                          title="No open perpetual positions"
                          description="Open a Long or Short on the order ticket."
                        />
                      ) : (
                        openPerps.map((p) => {
                          const pnlPos = p.unrealizedPnlUsd >= 0;
                          return (
                            <TableRow key={p.id} interactive>
                              <TableCell>
                                <div className="flex items-center gap-2">
                                  <Badge variant={p.side === "LONG" ? "yes" : "no"}>
                                    {p.side} {p.leverage}x
                                  </Badge>
                                  <span className="font-medium text-[var(--text-primary)]">
                                    {p.marketId}
                                  </span>
                                </div>
                              </TableCell>
                              <TableCell className="font-mono text-[var(--text-primary)]">
                                ${p.notionalUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })}
                              </TableCell>
                              <TableCell className="font-mono text-[var(--text-secondary)]">
                                <span className="text-[var(--text-primary)]">
                                  ${p.entryPrice.toFixed(2)}
                                </span>{" "}
                                / ${p.markPrice.toFixed(2)}
                              </TableCell>
                              <TableCell className="font-mono font-medium text-[var(--no-color)]">
                                ${p.liquidationPrice.toFixed(2)}
                              </TableCell>
                              <TableCell
                                className="font-mono font-semibold"
                                style={{
                                  color: pnlPos ? "var(--yes-color)" : "var(--no-color)",
                                }}
                              >
                                {pnlPos ? "+" : ""}${p.unrealizedPnlUsd.toFixed(2)}{" "}
                                <span className="text-[11px] font-normal">
                                  ({p.roePct.toFixed(1)}%)
                                </span>
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => openPerpFlex(p)}
                                  >
                                    <Share2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                                    Share Flex
                                  </Button>
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    loading={closingPerpId === p.id}
                                    onClick={() => void handleClosePerp(p.id)}
                                  >
                                    Close
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </Card>
        </div>

        {/* Right 4 Cols: Sticky Precision Long / Short Order Ticket */}
        <div className="lg:col-span-4">
          <Card padding="md" className="sticky top-20 space-y-5">
            <CardHeader
              kicker="ORDER TICKET"
              title={perp.marketId}
              action={
                <Badge variant={activeMode === "DEMO" ? "warn" : "sage"} dot>
                  {activeMode === "DEMO" ? "Demo" : "Devnet"}
                </Badge>
              }
            />

            {/* Long / Short Direction Toggle */}
            <div role="group" aria-label="Position direction" className="grid grid-cols-2 gap-2">
              <Button
                variant={side === "LONG" ? "yes" : "secondary"}
                size="md"
                fullWidth
                aria-pressed={side === "LONG"}
                onClick={() => setSide("LONG")}
              >
                <ArrowUpRight className="h-4 w-4" strokeWidth={1.8} />
                Long
              </Button>
              <Button
                variant={side === "SHORT" ? "no" : "secondary"}
                size="md"
                fullWidth
                aria-pressed={side === "SHORT"}
                onClick={() => setSide("SHORT")}
              >
                <ArrowDownRight className="h-4 w-4" strokeWidth={1.8} />
                Short
              </Button>
            </div>

            {/* Collateral Margin Input + Quick Chips */}
            <div className="space-y-2">
              <Input
                id="perp-margin-input"
                type="number"
                min={5}
                step="5"
                label="Collateral Margin"
                labelRight={
                  <span className="font-mono">
                    Notional ${notionalUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })}
                  </span>
                }
                prefix="$"
                suffix="USDC"
                mono
                value={marginUsd}
                onChange={(e) => setMarginUsd(e.target.value)}
                error={marginInvalid ? "Minimum perpetual margin is $5.00 USDC." : null}
              />
              <div className="grid grid-cols-4 gap-1.5">
                {[25, 50, 100, 250].map((v) => (
                  <Button
                    key={v}
                    variant={Number(marginUsd) === v ? "primary" : "secondary"}
                    size="sm"
                    onClick={() => setMarginUsd(String(v))}
                  >
                    ${v}
                  </Button>
                ))}
              </div>
            </div>

            {/* Leverage Slider 1x-50x */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="perp-leverage-range" className="font-medium text-[var(--text-secondary)]">
                  Leverage
                </label>
                <Badge variant="volt">{leverage}x</Badge>
              </div>
              <input
                id="perp-leverage-range"
                type="range"
                min={1}
                max={50}
                value={leverage}
                onChange={(e) => setLeverage(Number(e.target.value))}
                className="w-full accent-[#E8FF00] cursor-pointer"
              />
              <div className="grid grid-cols-5 gap-1.5">
                {[2, 5, 10, 25, 50].map((lv) => (
                  <Button
                    key={lv}
                    variant={leverage === lv ? "volt" : "secondary"}
                    size="sm"
                    onClick={() => setLeverage(lv)}
                  >
                    {lv}x
                  </Button>
                ))}
              </div>
            </div>

            {/* Optional Take Profit / Stop Loss */}
            <div className="grid grid-cols-2 gap-2.5">
              <Input
                id="perp-tp-input"
                type="number"
                label="Take Profit"
                prefix="$"
                placeholder="Optional"
                mono
                value={tpPrice}
                onChange={(e) => setTpPrice(e.target.value)}
                error={tpError}
              />
              <Input
                id="perp-sl-input"
                type="number"
                label="Stop Loss"
                prefix="$"
                placeholder="Optional"
                mono
                value={slPrice}
                onChange={(e) => setSlPrice(e.target.value)}
                error={slError}
              />
            </div>

            {/* Contextual Account Gate Banner */}
            {needsDemoUnlock ? (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--warn-color)]/30 bg-[var(--warn-bg)] px-3 py-2.5 text-xs">
                <span className="flex items-center gap-1.5 text-[var(--warn-color)] font-medium">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  Demo Mode locked (2.5 SOL)
                </span>
                <Button variant="primary" size="sm" onClick={() => setDemoModalOpen(true)}>
                  Unlock
                </Button>
              </div>
            ) : needsDeposit ? (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--no-color)]/30 bg-[var(--no-bg)] px-3 py-2.5 text-xs">
                <span className="text-[var(--no-color)] font-medium tabular-nums">
                  Balance ${availableBalance.toFixed(2)} &lt; ${marginNum.toFixed(2)}
                </span>
                <Button variant="primary" size="sm" onClick={() => setCollateralModalOpen(true)}>
                  Deposit
                </Button>
              </div>
            ) : null}

            {/* Primary Order Execution Button */}
            <Button
              variant={side === "LONG" ? "yes" : "no"}
              size="lg"
              fullWidth
              loading={busy}
              disabled={marginInvalid || Boolean(tpError) || Boolean(slError)}
              onClick={() => void handleOpenPerp()}
            >
              <Zap className="h-4 w-4" strokeWidth={1.8} />
              {busy ? "Executing Order..." : `${side} ${perp.symbol} · ${leverage}x`}
            </Button>

            {/* Execution Breakdown */}
            <div className="space-y-2 border-t border-[var(--border-hairline)] pt-4 text-xs tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">Position Size</span>
                <span className="font-mono font-medium text-[var(--text-primary)]">
                  {sizeAsset.toFixed(3)} {perp.symbol} (${notionalUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })})
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">Entry Mark Price</span>
                <span className="font-mono font-medium text-[var(--text-primary)]">
                  ${perp.markPrice.toFixed(2)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">Est. Liquidation Price</span>
                <span className="font-mono font-medium text-[var(--no-color)]">
                  ${estLiqPrice.toFixed(2)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">Taker Fee (2 bps)</span>
                <span className="font-mono font-medium text-[var(--text-primary)]">
                  ${feeUsd.toFixed(3)}
                </span>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Architectural Hairline Divider -> 1-Click Voltz Shield, Odds Auto-Exit & Community Perps */}
      <div className="border-t border-[var(--border-hairline)] pt-6 space-y-6">
        <PerpShieldPanel />
        <PerpAutoExitPanel />
        <CommunityPerpsPanel />
      </div>

      <PnlFlexModal
        open={Boolean(flexData)}
        onClose={() => setFlexData(null)}
        data={flexData}
      />
    </div>
  );
}

function PerpsSkeleton() {
  return (
    <div
      className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6"
      aria-busy="true"
      aria-label="Loading perpetual futures desk"
    >
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-6">
        <div className="space-y-2">
          <Skeleton className="h-3 w-48" />
          <Skeleton className="h-8 w-72" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-6 w-24 rounded-full" />
          <Skeleton className="h-6 w-28 rounded-full" />
        </div>
      </div>

      <Skeleton className="h-16 w-full rounded-xl" />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <SkeletonCard lines={5} />
          <SkeletonTable rows={4} cols={5} />
        </div>
        <div className="lg:col-span-4">
          <SkeletonCard lines={7} />
        </div>
      </div>
    </div>
  );
}

export default function PerpsPage() {
  return (
    <Suspense fallback={<PerpsSkeleton />}>
      <PerpsContent />
    </Suspense>
  );
}
