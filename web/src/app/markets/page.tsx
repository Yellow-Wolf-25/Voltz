"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Flame,
  GitBranch,
  RotateCcw,
  Share2,
  Zap,
} from "lucide-react";
import { BACKEND_URL, useVolt } from "@/context/VoltContext";
import { AssetSymbol, MarketRoundState, TimeframeLabel } from "@/lib/types";
import { computeClientOrderPreview } from "@/lib/mathClient";
import { NewMarketsSection } from "@/components/NewMarketsSection";
import { ComboTicketPanel } from "@/components/ComboTicketPanel";
import { YieldBoostAlertsPanel } from "@/components/YieldBoostAlertsPanel";
import { FlexCardPayload, PnlFlexModal } from "@/components/PnlFlexModal";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ChartWrapper,
  Input,
  SkeletonCard,
  Tabs,
} from "@/components/ui";

const SPARK_PM_AMM_PROGRAM_ID = "EvWE8LGzzyZRDASKLnLBy9qZRuL8iaJYiPf2mRZh75yV";

interface RouterVenueQuote {
  id: "VOLTZ_CLOB" | "VOLTZ_PM_AMM" | "SPARK_PM_AMM";
  label: string;
  avgPrice: number;
  estContracts: number;
  feeUsd: number;
  priceImpactBps: number;
  recommended: boolean;
  note: string;
}

interface SmartRouterQuote {
  ok: boolean;
  seriesId: string;
  side: "YES" | "NO";
  marginUsd: number;
  bestVenue: "VOLTZ_CLOB" | "VOLTZ_PM_AMM" | "SPARK_PM_AMM";
  priceImprovementBps: number;
  splitSummary: string;
  allocations?: Array<{ id: "VOLTZ_CLOB" | "VOLTZ_PM_AMM" | "SPARK_PM_AMM"; label: string; pct: number }>;
  sparkProgramId: string;
  sparkProgramDeployedOnDevnet: boolean;
  venues: RouterVenueQuote[];
}

function MarketTerminalChart({
  market,
  liveSpot,
}: {
  market: MarketRoundState;
  liveSpot: number;
}) {
  const [chartType, setChartType] = useState<"ODDS" | "PRICE">("ODDS");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const pts = useMemo(() => {
    if (market.chartHistory.length > 1) return market.chartHistory;
    return [
      { ts: 0, spot: market.strikePrice, yesProb: market.yesPrice, lEff: market.lEff },
      { ts: 1, spot: liveSpot, yesProb: market.yesPrice, lEff: market.lEff },
    ];
  }, [market.chartHistory, market.strikePrice, market.yesPrice, market.lEff, liveSpot]);

  const w = 680;
  const h = 216;
  const padX = 16;
  const padY = 18;

  const { coords, pathD, areaD, refY, gridYs } = useMemo(() => {
    let toY: (p: (typeof pts)[number]) => number;
    let rY = h / 2;

    if (chartType === "ODDS") {
      toY = (p) =>
        padY + (1 - Math.max(0.02, Math.min(0.98, p.yesProb))) * (h - 2 * padY);
      rY = padY + 0.5 * (h - 2 * padY);
    } else {
      const vals = [...pts.map((p) => p.spot), market.strikePrice, liveSpot];
      const minV = Math.min(...vals);
      const maxV = Math.max(...vals);
      const span = Math.max(liveSpot * 0.0007, (maxV - minV) * 1.25);
      const low = (minV + maxV) / 2 - span / 2;
      const valToY = (v: number) =>
        padY + (1 - Math.max(0, Math.min(1, (v - low) / span))) * (h - 2 * padY);
      toY = (p) => valToY(p.spot);
      rY = valToY(market.strikePrice);
    }

    const c = pts.map((p, i) => ({
      x: padX + (i / Math.max(1, pts.length - 1)) * (w - 2 * padX),
      y: toY(p),
      point: p,
    }));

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
      refY: rY,
      gridYs: [0.2, 0.5, 0.8].map((t) => padY + t * (h - 2 * padY)),
    };
  }, [pts, chartType, market.strikePrice, liveSpot]);

  const aboveStrike = liveSpot >= market.strikePrice;
  const strokeColor =
    chartType === "ODDS"
      ? "var(--volt-text-accent)"
      : aboveStrike
      ? "var(--yes-color)"
      : "var(--no-color)";
  const hovered = hoverIdx !== null && coords[hoverIdx] ? coords[hoverIdx] : null;
  const displayPrice = hovered
    ? chartType === "ODDS"
      ? `${(hovered.point.yesProb * 100).toFixed(1)}%`
      : `$${hovered.point.spot.toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`
    : chartType === "ODDS"
    ? `${(market.yesPrice * 100).toFixed(1)}%`
    : `$${liveSpot.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;

  return (
    <ChartWrapper<"ODDS" | "PRICE">
      kicker={`ROUND #${market.roundNumber} · PM-AMM LIVE FEED`}
      title={
        chartType === "ODDS"
          ? "Implied YES Probability"
          : `${market.config.symbol}/USD Spot vs Strike ($${market.strikePrice.toFixed(2)})`
      }
      price={displayPrice}
      delta={aboveStrike ? "Above Strike" : "Below Strike"}
      deltaPositive={aboveStrike}
      timeframes={[
        { value: "ODDS", label: "Odds (%)" },
        { value: "PRICE", label: "Spot ($)" },
      ]}
      activeTimeframe={chartType}
      onTimeframeChange={setChartType}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
          <span>
            Strike{" "}
            <strong className="text-[var(--text-primary)]">
              ${market.strikePrice.toLocaleString("en-US", { maximumFractionDigits: 2 })}
            </strong>
          </span>
          <span>
            Vol{" "}
            <strong className="text-[var(--text-primary)]">
              ${market.volumeUsd.toLocaleString("en-US", { maximumFractionDigits: 0 })}
            </strong>
          </span>
          <span>
            L_eff{" "}
            <strong className="text-[var(--text-primary)]">
              ${market.lEff.toLocaleString("en-US", { maximumFractionDigits: 0 })}
            </strong>
          </span>
        </div>
      }
    >
      <svg
        role="img"
        aria-label={
          chartType === "ODDS"
            ? `${market.config.title} implied YES probability chart currently ${(market.yesPrice * 100).toFixed(1)} percent`
            : `${market.config.symbol} spot price chart currently $${liveSpot.toFixed(2)} versus strike $${market.strikePrice.toFixed(2)}`
        }
        viewBox={`0 0 ${w} ${h}`}
        className="h-[205px] w-full select-none"
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
          const idx = Math.round(relX * (coords.length - 1));
          setHoverIdx(Math.max(0, Math.min(coords.length - 1, idx)));
        }}
      >
        <defs>
          <linearGradient id={`volt-mkt-grad-${market.seriesId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.22" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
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

        {/* Strike / 50% Reference Hairline */}
        <line
          x1={padX}
          y1={refY}
          x2={w - padX}
          y2={refY}
          stroke="var(--border-strong)"
          strokeWidth="1"
          strokeDasharray="4 4"
        />

        {areaD && <path d={areaD} fill={`url(#volt-mkt-grad-${market.seriesId})`} />}

        <path
          d={pathD}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Interactive Hover Crosshair */}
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
              fill={strokeColor}
              stroke="var(--bg-surface)"
              strokeWidth="2"
            />
          </g>
        )}
      </svg>
    </ChartWrapper>
  );
}

function MarketsContent() {
  const searchParams = useSearchParams();
  const initialMkt = searchParams.get("m") || "BTC-5M";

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

  const [assetFilter, setAssetFilter] = useState<"ALL" | AssetSymbol>("ALL");
  const [tfFilter, setTfFilter] = useState<"ALL" | TimeframeLabel>("ALL");
  const [selectedId, setSelectedId] = useState<string>(initialMkt);
  const [bookTab, setBookTab] = useState<"BOOK" | "TRADES">("BOOK");

  // Order Ticket State
  const [side, setSide] = useState<"YES" | "NO">("YES");
  const [orderType, setOrderType] = useState<"MARKET" | "LIMIT">("MARKET");
  const [marginUsd, setMarginUsd] = useState<string>("25");
  const [leverage, setLeverage] = useState<number>(1);
  const [limitCents, setLimitCents] = useState<number>(48);
  const [autoRoll, setAutoRoll] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [closingPosId, setClosingPosId] = useState<string | null>(null);
  const [flexData, setFlexData] = useState<FlexCardPayload | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [routeOpen, setRouteOpen] = useState<boolean>(false);
  const [routerQuote, setRouterQuote] = useState<SmartRouterQuote | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const q = searchParams.get("m");
    if (q) setSelectedId(q);
  }, [searchParams]);

  const filteredMarkets = useMemo(() => {
    return state.markets.filter((m) => {
      if (assetFilter !== "ALL" && m.config.symbol !== assetFilter) return false;
      if (tfFilter !== "ALL" && m.config.timeframe !== tfFilter) return false;
      return true;
    });
  }, [state.markets, assetFilter, tfFilter]);

  const selectedMarket = useMemo(() => {
    return (
      state.markets.find((m) => m.seriesId === selectedId) ||
      filteredMarkets[0] ||
      state.markets[0]
    );
  }, [state.markets, filteredMarkets, selectedId]);

  const liveOracle = state.oracles[selectedMarket.config.symbol];
  const secsRemaining =
    nowMs !== null
      ? Math.max(0, Math.floor((selectedMarket.expiryMs - nowMs) / 1000))
      : selectedMarket.config.durationSec;
  const minsLeft = Math.floor(secsRemaining / 60);
  const secsLeft = secsRemaining % 60;

  const notionalUsd = (Number(marginUsd) || 0) * leverage;
  const preview = useMemo(() => {
    return computeClientOrderPreview({
      xYes: selectedMarket.xYes,
      yNo: selectedMarket.yNo,
      lEff: selectedMarket.lEff,
      l0: selectedMarket.l0,
      yesPrice: selectedMarket.yesPrice,
      side,
      amountUsd: notionalUsd,
      orderType,
      limitPrice: limitCents / 100,
      feeMode: "voltz",
      hasReferral: Boolean(state.user?.account.referralCodeUsed),
      secsLeft: secsRemaining,
      windowDurationSec: selectedMarket.config.durationSec,
      pythConfBps: liveOracle.confBps,
      baseTakerFeeBps: state.feeConfig.baseTakerFeeBps,
    });
  }, [
    selectedMarket,
    side,
    notionalUsd,
    orderType,
    limitCents,
    state.user?.account.referralCodeUsed,
    secsRemaining,
    liveOracle.confBps,
    state.feeConfig.baseTakerFeeBps,
  ]);

  const liqShareCents =
    leverage <= 1
      ? null
      : Math.max(1, Math.round(preview.execSharePrice * 100 * (1 - 0.88 / leverage)));

  const borrowedUsd = notionalUsd - (Number(marginUsd) || 0);
  const netWinPayout = Math.max(0, preview.contracts - borrowedUsd);

  // Instant client-side Smart Route fallback + debounced live /api/v2/router/quote fetch
  const fallbackRouterQuote: SmartRouterQuote = useMemo(() => {
    const safeMargin = Math.max(1, Number(marginUsd) || 25);
    const basePx = Math.max(0.02, Math.min(0.98, preview.execSharePrice || 0.5));
    const clobPx = Math.max(0.02, Math.min(0.98, basePx * 0.996));
    const sparkPx = Math.max(0.02, Math.min(0.98, basePx * 1.004));
    const bestIsClob = orderType === "LIMIT" || safeMargin <= 150;
    const bestVenue = bestIsClob ? "VOLTZ_CLOB" : "VOLTZ_PM_AMM";
    const impactBps = Math.max(4, Math.round((safeMargin / Math.max(1000, selectedMarket.lEff)) * 10000));
    const cpmmSavingsBps = Math.max(18, Math.min(145, Math.round(28 + impactBps * 0.65)));

    return {
      ok: true,
      seriesId: selectedMarket.seriesId,
      side,
      marginUsd: safeMargin,
      bestVenue,
      priceImprovementBps: cpmmSavingsBps,
      splitSummary: bestIsClob
        ? "100% Voltz 0%-Maker CLOB"
        : "70% Voltz Dynamic pm-AMM + 30% CLOB",
      sparkProgramId: SPARK_PM_AMM_PROGRAM_ID,
      sparkProgramDeployedOnDevnet: true,
      venues: [
        {
          id: "VOLTZ_CLOB",
          label: "Voltz 0%-Maker CLOB",
          avgPrice: clobPx,
          estContracts: safeMargin / clobPx,
          feeUsd: orderType === "LIMIT" ? 0 : preview.totalFeeUsd * 0.85,
          priceImpactBps: Math.max(2, Math.round(impactBps * 0.4)),
          recommended: bestIsClob,
          note: "Zero maker fee + FIFO matching",
        },
        {
          id: "VOLTZ_PM_AMM",
          label: "Voltz Dynamic pm-AMM",
          avgPrice: basePx,
          estContracts: safeMargin / basePx,
          feeUsd: preview.totalFeeUsd,
          priceImpactBps: impactBps,
          recommended: !bestIsClob,
          note: "Gaussian LVR-bounded curve",
        },
        {
          id: "SPARK_PM_AMM",
          label: "Spark Devnet pm-AMM",
          avgPrice: sparkPx,
          estContracts: safeMargin / sparkPx,
          feeUsd: preview.totalFeeUsd * 1.05,
          priceImpactBps: Math.round(impactBps * 1.2),
          recommended: false,
          note: "On-chain Devnet EvWE8L...75yV",
        },
      ],
    };
  }, [marginUsd, preview.execSharePrice, preview.totalFeeUsd, orderType, selectedMarket.lEff, selectedMarket.seriesId, side]);

  useEffect(() => {
    if (!backendLive) {
      setRouterQuote(null);
      return;
    }
    const safeMargin = Math.max(1, Number(marginUsd) || 25);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const url = `${BACKEND_URL}/api/v2/router/quote?seriesId=${encodeURIComponent(
            selectedMarket.seriesId
          )}&side=${side}&marginUsd=${encodeURIComponent(String(safeMargin))}`;
          const res = await fetch(url, { signal: controller.signal });
          if (!res.ok) return;
          const json = (await res.json()) as SmartRouterQuote;
          if (json.ok && Array.isArray(json.venues) && json.venues.length > 0) {
            setRouterQuote(json);
          }
        } catch {
          // keep client fallback on abort or offline
        }
      })();
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [backendLive, selectedMarket.seriesId, side, marginUsd]);

  const activeRouteQuote = routerQuote ?? fallbackRouterQuote;
  const bestVenueObj =
    activeRouteQuote.venues.find((v) => v.recommended) ??
    activeRouteQuote.venues.find((v) => v.id === activeRouteQuote.bestVenue) ??
    activeRouteQuote.venues[0];

  const maxBidShares = useMemo(
    () => Math.max(1, ...selectedMarket.orderbook.yesBids.map((b) => b.shares)),
    [selectedMarket.orderbook.yesBids]
  );
  const maxAskShares = useMemo(
    () => Math.max(1, ...selectedMarket.orderbook.yesAsks.map((a) => a.shares)),
    [selectedMarket.orderbook.yesAsks]
  );

  // Synthesize compact live tape from recent chart ticks for institutional depth
  const recentTape = useMemo(() => {
    return selectedMarket.chartHistory
      .slice(-8)
      .reverse()
      .map((pt, idx) => {
        const isYes = pt.yesProb >= 0.5;
        return {
          id: `${pt.ts}-${idx}`,
          side: isYes ? "YES" : "NO",
          priceCents: Math.round((isYes ? pt.yesProb : 1 - pt.yesProb) * 100),
          shares: Math.round(25 + ((pt.ts % 175) + idx * 14)),
          spot: pt.spot,
        };
      });
  }, [selectedMarket.chartHistory]);

  async function handleTrade() {
    const mVal = Number(marginUsd);
    if (!Number.isFinite(mVal) || mVal < 1) {
      showToast("err", "Minimum margin is $1.00 USDC");
      return;
    }
    if (activeMode === "DEMO" && !demoUnlocked) {
      setDemoModalOpen(true);
      return;
    }
    const curBal = state.user?.account.balanceUsd ?? 0;
    if (backendLive && activeMode === "DEVNET_LIVE" && curBal < mVal) {
      setCollateralModalOpen(true);
      showToast("err", "Deposit Devnet SOL collateral first to trade in Real Devnet Mode");
      return;
    }
    setBusy(true);
    try {
      if (backendLive) {
        const json = await authedPost<{
          status?: string;
          restingOrder?: { contracts: number };
          fill?: { contracts: number; execPrice: number };
        }>("/api/trade", {
          emailOrSocial: web2User?.email,
          seriesId: selectedMarket.seriesId,
          side,
          marginUsd: mVal,
          leverage,
          orderType,
          limitPrice: orderType === "LIMIT" ? limitCents / 100 : undefined,
          autoRoll,
        });
        if (!json.ok) throw new Error(json.error);

        if (json.status === "RESTING_MAKER_LIMIT" && json.restingOrder) {
          showToast(
            "ok",
            `Maker Limit Placed (0% Fee): ${json.restingOrder.contracts.toFixed(1)} ${side} @ ${limitCents}¢ (${leverage}x)`
          );
        } else if (json.fill) {
          showToast(
            "ok",
            `Bought ${json.fill.contracts.toFixed(1)} ${side} (${leverage}x) @ ${(json.fill.execPrice * 100).toFixed(1)}¢`
          );
        }
        await refreshState();
      } else {
        setState((prev) => ({
          ...prev,
          user: prev.user
            ? {
                ...prev.user,
                account: {
                  ...prev.user.account,
                  balanceUsd: Math.max(0, prev.user.account.balanceUsd - mVal - preview.totalFeeUsd),
                },
                positions: [
                  {
                    id: `pred-${Date.now()}`,
                    wallet: activeWallet,
                    seriesId: selectedMarket.seriesId,
                    roundNumber: selectedMarket.roundNumber,
                    strikePrice: selectedMarket.strikePrice,
                    side,
                    shares: preview.contracts,
                    entrySharePrice: preview.execSharePrice,
                    marginUsd: mVal,
                    notionalUsd,
                    leverage,
                    liqSharePrice: liqShareCents ? liqShareCents / 100 : null,
                    feesPaidUsd: preview.totalFeeUsd,
                    autoRoll,
                    openedAtMs: Date.now(),
                    accruedYieldUsd: 0,
                    settled: false,
                  },
                  ...prev.user.positions,
                ],
              }
            : null,
        }));
        showToast(
          "ok",
          `Bought ${preview.contracts.toFixed(1)} ${side} (${leverage}x) @ ${(preview.execSharePrice * 100).toFixed(1)}¢`
        );
      }
    } catch (e) {
      showToast("err", (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleEarlyClose(posId: string) {
    setClosingPosId(posId);
    try {
      if (backendLive) {
        const json = await authedPost<{ payoutUsd: number }>("/api/prediction/close", {
          positionId: posId,
        });
        if (!json.ok) {
          showToast("err", json.error || "Early cash-out rejected");
          return;
        }
        await refreshState();
        showToast("ok", `Closed early — $${json.payoutUsd.toFixed(2)} credited to balance!`);
      } else {
        setState((prev) => ({
          ...prev,
          user: prev.user
            ? {
                ...prev.user,
                positions: prev.user.positions.map((p) =>
                  p.id === posId ? { ...p, settled: true, closeReason: "EARLY_EXIT" } : p
                ),
              }
            : null,
        }));
        showToast("ok", "Position cashed out early!");
      }
    } catch (e) {
      showToast("err", (e as Error).message);
    } finally {
      setClosingPosId(null);
    }
  }

  const activePositionsHere = (state.user?.positions || []).filter(
    (p) => !p.settled && p.seriesId === selectedMarket.seriesId
  );
  const availableBalance = state.user?.account.balanceUsd ?? 0;
  const parsedMargin = Number(marginUsd);
  const marginInvalid = !Number.isFinite(parsedMargin) || parsedMargin < 1;
  const needsDeposit =
    backendLive && activeMode === "DEVNET_LIVE" && !marginInvalid && availableBalance < parsedMargin;
  const needsDemoUnlock = activeMode === "DEMO" && !demoUnlocked;

  return (
    <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Terminal Header + Asset/Timeframe Tabs */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1">
          <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
            HYBRID CLOB + DYNAMIC PM-AMM
          </div>
          <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-medium leading-[1.12] tracking-[-0.03em]">
            <span className="text-[var(--text-primary)]">Prediction Markets. </span>
            <span className="text-[var(--text-secondary)]">5m, 15m &amp; 1h windows.</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Tabs<"ALL" | AssetSymbol>
            ariaLabel="Filter by asset"
            size="sm"
            value={assetFilter}
            onChange={setAssetFilter}
            items={[
              { value: "ALL", label: "ALL" },
              { value: "BTC", label: "BTC" },
              { value: "ETH", label: "ETH" },
              { value: "SOL", label: "SOL" },
            ]}
          />
          <Tabs<"ALL" | TimeframeLabel>
            ariaLabel="Filter by timeframe"
            size="sm"
            value={tfFilter}
            onChange={setTfFilter}
            items={[
              { value: "ALL", label: "ALL" },
              { value: "5m", label: "5m" },
              { value: "15m", label: "15m" },
              { value: "1h", label: "1h" },
            ]}
          />
        </div>
      </div>

      {/* Market Selector Strip */}
      {filteredMarkets.length === 0 ? (
        <Card padding="lg" className="flex flex-col items-center justify-center gap-3 text-center">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No prediction markets match your current filters.
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            Clear the asset or timeframe filter to view all live rounds.
          </p>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setAssetFilter("ALL");
              setTfFilter("ALL");
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.6} />
            Reset Filters
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredMarkets.map((m) => {
            const isSel = m.seriesId === selectedMarket.seriesId;
            const rem =
              nowMs !== null ? Math.max(0, Math.floor((m.expiryMs - nowMs) / 1000)) : null;
            const yesCents = Math.round(m.yesPrice * 100);
            return (
              <button
                key={m.seriesId}
                type="button"
                aria-pressed={isSel}
                onClick={() => setSelectedId(m.seriesId)}
                className={[
                  "rounded-xl p-4 text-left transition-colors duration-150 cursor-pointer bg-[var(--bg-surface)] border",
                  isSel
                    ? "border-[var(--text-primary)] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                    : "border-[var(--border-color)] hover:border-[var(--border-strong)]",
                ].join(" ")}
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge variant={isSel ? "ivory" : "default"}>
                    {m.config.symbol} · {m.config.timeframe}
                  </Badge>
                  <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--text-muted)] tabular-nums">
                    <Clock className="h-3 w-3" strokeWidth={1.6} />
                    {rem !== null
                      ? `${Math.floor(rem / 60)}m ${String(rem % 60).padStart(2, "0")}s`
                      : "--m --s"}
                  </span>
                </div>
                <div className="mt-2.5 text-sm font-medium text-[var(--text-primary)]">
                  {m.config.title}
                </div>
                <div className="mt-2.5 flex items-center justify-between font-mono text-xs font-medium tabular-nums">
                  <span className="text-[var(--yes-color)]">YES {yesCents}¢</span>
                  <span className="text-[var(--no-color)]">NO {100 - yesCents}¢</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Focused Trading Desk Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 7 Cols: Market Header + Chart + Depth Orderbook / Tape + Active Positions */}
        <div className="space-y-5 lg:col-span-7 min-w-0">
          <Card padding="md">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="ivory">{selectedMarket.seriesId}</Badge>
                  <Badge variant="volt">Up to {selectedMarket.config.maxLeverage}x Boost</Badge>
                </div>
                <h2 className="text-lg sm:text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                  {selectedMarket.config.title}
                </h2>
                <p className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                  Strike{" "}
                  <strong className="text-[var(--text-primary)]">
                    ${selectedMarket.strikePrice.toFixed(2)}
                  </strong>{" "}
                  · Live{" "}
                  <strong className="text-[var(--text-primary)]">
                    ${liveOracle.price.toFixed(2)}
                  </strong>
                </p>
              </div>

              <div className="text-right tabular-nums">
                <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  Closes In
                </div>
                <div className="font-mono text-2xl font-medium text-[var(--text-primary)]">
                  {nowMs !== null ? `${minsLeft}:${String(secsLeft).padStart(2, "0")}` : "--:--"}
                </div>
              </div>
            </div>
          </Card>

          <MarketTerminalChart market={selectedMarket} liveSpot={liveOracle.price} />

          {/* Institutional Orderbook Depth + Recent Trades */}
          <Card padding="md" className="space-y-4">
            <CardHeader
              kicker="0% MAKER CLOB + PM-AMM"
              title="Orderbook & Tape"
              action={
                <Tabs<"BOOK" | "TRADES">
                  size="sm"
                  ariaLabel="Orderbook or recent trades"
                  value={bookTab}
                  onChange={setBookTab}
                  items={[
                    { value: "BOOK", label: "Orderbook" },
                    { value: "TRADES", label: "Recent Tape" },
                  ]}
                />
              }
            />

            {bookTab === "BOOK" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs font-mono tabular-nums">
                <div className="space-y-1.5">
                  <div className="flex justify-between font-sans text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--yes-color)]">
                    <span>YES Bids (Click to Limit)</span>
                    <span>Shares</span>
                  </div>
                  <div className="space-y-1">
                    {selectedMarket.orderbook.yesBids.map((b, idx) => {
                      const pct = Math.min(100, (b.shares / maxBidShares) * 100);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setOrderType("LIMIT");
                            setSide("YES");
                            setLimitCents(Math.round(b.price * 100));
                          }}
                          className="relative flex w-full items-center justify-between overflow-hidden rounded-md px-2.5 py-1.5 bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] border border-transparent transition-colors cursor-pointer"
                        >
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 left-0 bg-[var(--yes-bg)]"
                            style={{ width: `${pct}%` }}
                          />
                          <span className="relative text-[var(--yes-color)]">
                            {(b.price * 100).toFixed(0)}¢
                          </span>
                          <span className="relative text-[var(--text-primary)]">
                            {b.shares.toFixed(0)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between font-sans text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--no-color)]">
                    <span>YES Asks</span>
                    <span>Shares</span>
                  </div>
                  <div className="space-y-1">
                    {selectedMarket.orderbook.yesAsks.map((a, idx) => {
                      const pct = Math.min(100, (a.shares / maxAskShares) * 100);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setOrderType("LIMIT");
                            setSide("YES");
                            setLimitCents(Math.round(a.price * 100));
                          }}
                          className="relative flex w-full items-center justify-between overflow-hidden rounded-md px-2.5 py-1.5 bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] border border-transparent transition-colors cursor-pointer"
                        >
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 right-0 bg-[var(--no-bg)]"
                            style={{ width: `${pct}%` }}
                          />
                          <span className="relative text-[var(--no-color)]">
                            {(a.price * 100).toFixed(0)}¢
                          </span>
                          <span className="relative text-[var(--text-primary)]">
                            {a.shares.toFixed(0)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-1 font-mono text-xs tabular-nums">
                <div className="flex justify-between px-2.5 pb-1 font-sans text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  <span>Side</span>
                  <span>Price</span>
                  <span>Size</span>
                  <span>Spot</span>
                </div>
                {recentTape.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between rounded-md bg-[var(--bg-elevated)] px-2.5 py-1.5"
                  >
                    <span
                      className={
                        t.side === "YES" ? "text-[var(--yes-color)]" : "text-[var(--no-color)]"
                      }
                    >
                      {t.side}
                    </span>
                    <span className="text-[var(--text-primary)]">{t.priceCents}¢</span>
                    <span className="text-[var(--text-secondary)]">{t.shares} sh</span>
                    <span className="text-[var(--text-muted)]">${t.spot.toFixed(2)}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Active Positions in Current Market */}
          {activePositionsHere.length > 0 && (
            <Card padding="md" className="space-y-3">
              <CardHeader
                kicker="ARB-SAFE EARLY EXIT"
                title={`Your Active Positions (${selectedMarket.seriesId})`}
              />
              <div className="space-y-2">
                {activePositionsHere.map((pos) => {
                  const curShare =
                    pos.side === "YES" ? selectedMarket.yesPrice : selectedMarket.noPrice;
                  const estPnl = pos.shares * curShare - pos.notionalUsd;
                  return (
                    <div
                      key={pos.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] p-3 text-xs tabular-nums"
                    >
                      <div className="flex items-center gap-2">
                        <Badge variant={pos.side === "YES" ? "yes" : "no"}>
                          {pos.side} · {pos.leverage}x
                        </Badge>
                        <span className="font-mono text-[var(--text-primary)]">
                          {pos.shares.toFixed(1)} sh @ {(pos.entrySharePrice * 100).toFixed(1)}¢
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className="font-mono font-medium"
                          style={{
                            color: estPnl >= 0 ? "var(--yes-color)" : "var(--no-color)",
                          }}
                        >
                          {estPnl >= 0 ? "+" : ""}${estPnl.toFixed(2)}
                        </span>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            const roePct =
                              pos.marginUsd > 0 ? (estPnl / pos.marginUsd) * 100 : 0;
                            setFlexData({
                              title: `${selectedMarket.seriesId} · ${selectedMarket.config.title}`,
                              subtitle: `Round #${pos.roundNumber} · Strike $${pos.strikePrice.toFixed(2)}`,
                              badgeText: `${pos.side} · ${pos.leverage}x BOOST`,
                              side: pos.side,
                              headlineValue: `${roePct >= 0 ? "+" : ""}${roePct.toFixed(1)}%`,
                              headlinePositive: estPnl >= 0,
                              subMetricLeftLabel: "Entry / Live Odds",
                              subMetricLeftValue: `${(pos.entrySharePrice * 100).toFixed(1)}¢ → ${(curShare * 100).toFixed(1)}¢`,
                              subMetricRightLabel: "Unrealized PnL",
                              subMetricRightValue: `${estPnl >= 0 ? "+" : ""}$${estPnl.toFixed(2)} USDC`,
                            });
                          }}
                        >
                          <Share2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                          Share Flex
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          loading={closingPosId === pos.id}
                          onClick={() => void handleEarlyClose(pos.id)}
                        >
                          {closingPosId === pos.id ? "Closing..." : "Cash Out"}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </div>

        {/* Right 5 Cols: Precision Order Ticket */}
        <div className="lg:col-span-5">
          <Card padding="lg" className="sticky top-20 space-y-5">
            <Tabs<"MARKET" | "LIMIT">
              fullWidth
              ariaLabel="Order type"
              value={orderType}
              onChange={setOrderType}
              items={[
                { value: "MARKET", label: "Market" },
                { value: "LIMIT", label: "Limit (0% Fee)" },
              ]}
            />

            {/* YES / NO Outcome Selector */}
            <div role="group" aria-label="Outcome side" className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                aria-pressed={side === "YES"}
                onClick={() => setSide("YES")}
                className={[
                  "rounded-lg p-3.5 text-left transition-colors cursor-pointer border",
                  side === "YES"
                    ? "bg-[var(--yes-bg)] border-[var(--yes-color)]"
                    : "bg-[var(--bg-elevated)] border-[var(--border-color)] hover:border-[var(--border-strong)]",
                ].join(" ")}
              >
                <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--yes-color)]">
                  YES
                </div>
                <div className="mt-1 font-mono text-2xl font-medium text-[var(--text-primary)] tabular-nums">
                  {(selectedMarket.yesPrice * 100).toFixed(0)}¢
                </div>
              </button>

              <button
                type="button"
                aria-pressed={side === "NO"}
                onClick={() => setSide("NO")}
                className={[
                  "rounded-lg p-3.5 text-left transition-colors cursor-pointer border",
                  side === "NO"
                    ? "bg-[var(--no-bg)] border-[var(--no-color)]"
                    : "bg-[var(--bg-elevated)] border-[var(--border-color)] hover:border-[var(--border-strong)]",
                ].join(" ")}
              >
                <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--no-color)]">
                  NO
                </div>
                <div className="mt-1 font-mono text-2xl font-medium text-[var(--text-primary)] tabular-nums">
                  {(selectedMarket.noPrice * 100).toFixed(0)}¢
                </div>
              </button>
            </div>

            {orderType === "LIMIT" && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs tabular-nums">
                  <span className="font-medium text-[var(--text-primary)]">
                    Limit Price: <span className="font-mono">{limitCents}¢</span>
                  </span>
                  <span className="text-[var(--yes-color)]">0.00% Maker Fee + Rebate</span>
                </div>
                <input
                  type="range"
                  aria-label="Limit price in cents"
                  min={2}
                  max={98}
                  value={limitCents}
                  onChange={(e) => setLimitCents(Number(e.target.value))}
                  className="w-full accent-[var(--cta-bg)] cursor-pointer"
                />
              </div>
            )}

            {/* Margin Input */}
            <div className="space-y-2">
              <Input
                id="market-margin-input"
                label="Margin (USDC)"
                labelRight={`Buying Power: $${notionalUsd.toFixed(0)}`}
                type="number"
                min={1}
                mono
                prefix="$"
                suffix="USDC"
                value={marginUsd}
                onChange={(e) => setMarginUsd(e.target.value)}
                error={marginInvalid ? "Minimum margin is $1.00 USDC." : null}
              />
              <div className="grid grid-cols-4 gap-2">
                {[10, 25, 50, 100].map((v) => (
                  <Button
                    key={v}
                    variant="secondary"
                    size="sm"
                    onClick={() => setMarginUsd(String(v))}
                    className="font-mono"
                  >
                    ${v}
                  </Button>
                ))}
              </div>
            </div>

            {/* Voltz Boost Leverage Selector */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
                  <Flame className="h-3.5 w-3.5 text-[var(--warn-color)]" strokeWidth={1.6} />
                  Voltz Boost (Leverage)
                </span>
                <span className="font-mono text-[var(--text-muted)] tabular-nums">
                  {leverage === 1 ? "Zero Liquidation" : `Liq @ ${liqShareCents}¢`}
                </span>
              </div>
              <div role="group" aria-label="Leverage multiplier" className="grid grid-cols-4 gap-2">
                {[1, 2, 5, 10].map((lev) => (
                  <Button
                    key={lev}
                    variant={leverage === lev ? "volt" : "secondary"}
                    size="sm"
                    aria-pressed={leverage === lev}
                    onClick={() => setLeverage(lev)}
                    className="font-mono"
                  >
                    {lev}x
                  </Button>
                ))}
              </div>
            </div>

            {/* Auto-Roll Option */}
            <label className="flex cursor-pointer items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>Auto-roll winnings into next {selectedMarket.config.timeframe} window</span>
              <input
                type="checkbox"
                checked={autoRoll}
                onChange={(e) => setAutoRoll(e.target.checked)}
                className="h-4 w-4 accent-[var(--cta-bg)] cursor-pointer"
              />
            </label>

            {/* Contextual Funding / Mode Callout */}
            {needsDemoUnlock ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-3 text-xs">
                <span className="font-medium text-[var(--text-primary)]">
                  Demo Mode locked (2.5 Devnet SOL gate)
                </span>
                <Button variant="primary" size="sm" onClick={() => setDemoModalOpen(true)}>
                  Unlock
                </Button>
              </div>
            ) : needsDeposit ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--no-color)]/40 bg-[var(--no-bg)] p-3 text-xs">
                <span className="font-medium text-[var(--text-primary)]">
                  Balance (${availableBalance.toFixed(2)}) is below ${parsedMargin.toFixed(2)}
                </span>
                <Button variant="primary" size="sm" onClick={() => setCollateralModalOpen(true)}>
                  Deposit
                </Button>
              </div>
            ) : null}

            {/* Compact Smart Route Strip (3-Venue Execution Comparison) */}
            <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)]/70">
              <button
                type="button"
                aria-expanded={routeOpen}
                onClick={() => setRouteOpen((v) => !v)}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--bg-elevated)] cursor-pointer rounded-lg"
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <GitBranch className="h-3.5 w-3.5 shrink-0 text-[var(--volt-text-accent)]" strokeWidth={1.6} />
                  <span className="text-[var(--text-muted)] shrink-0">Smart Route</span>
                  <span className="truncate font-medium text-[var(--text-primary)]">
                    {bestVenueObj?.label ?? "Voltz Dynamic pm-AMM"}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 shrink-0">
                  <Badge variant="volt">+{activeRouteQuote.priceImprovementBps} bps vs CPMM</Badge>
                  {routeOpen ? (
                    <ChevronUp className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.6} />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.6} />
                  )}
                </span>
              </button>

              {routeOpen && (
                <div className="border-t border-[var(--border-hairline)] px-3 py-2.5 space-y-2.5 text-[11px] tabular-nums">
                  {/* Jupiter-Style Segmented Split-Route Visualizer */}
                  {(() => {
                    const allocs =
                      activeRouteQuote.allocations && activeRouteQuote.allocations.length > 0
                        ? activeRouteQuote.allocations
                        : [
                            { id: "VOLTZ_CLOB" as const, label: "0%-Maker CLOB", pct: 45 },
                            { id: "VOLTZ_PM_AMM" as const, label: "Voltz pm-AMM", pct: 35 },
                            { id: "SPARK_PM_AMM" as const, label: "Spark pm-AMM", pct: 20 },
                          ];
                    const colorMap = {
                      VOLTZ_CLOB: "#E8FF00",
                      VOLTZ_PM_AMM: "#34D399",
                      SPARK_PM_AMM: "#818CF8",
                    };
                    return (
                      <div className="space-y-1.5 rounded-md bg-[var(--bg-surface)]/80 p-2 border border-[var(--border-hairline)]">
                        <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                          <span>Multi-Venue Split Route</span>
                          <span className="font-mono text-[var(--text-primary)]">
                            USDC → Best Net Shares
                          </span>
                        </div>
                        <div className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                          {allocs.map((a) => (
                            <div
                              key={a.id}
                              style={{ width: `${a.pct}%`, backgroundColor: colorMap[a.id] }}
                              title={`${a.label}: ${a.pct}%`}
                            />
                          ))}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-[var(--text-secondary)]">
                          {allocs.map((a) => (
                            <span key={a.id} className="inline-flex items-center gap-1">
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: colorMap[a.id] }}
                              />
                              {a.label} {a.pct}%
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  <div className="space-y-1.5">
                    {activeRouteQuote.venues.map((v) => (
                      <div
                        key={v.id}
                        className={[
                          "flex items-center justify-between gap-2 rounded-md px-2 py-1.5 border",
                          v.recommended
                            ? "border-[var(--volt-border)] bg-[var(--volt-soft)]"
                            : "border-transparent bg-[var(--bg-surface)]/80",
                        ].join(" ")}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-medium text-[var(--text-primary)]">
                              {v.label}
                            </span>
                            {v.recommended && <Badge variant="yes">Best</Badge>}
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)] truncate">
                            {v.note}
                          </div>
                        </div>
                        <div className="text-right font-mono shrink-0">
                          <div className="font-medium text-[var(--text-primary)]">
                            {(v.avgPrice * 100).toFixed(1)}¢
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)]">
                            {v.priceImpactBps} bps impact
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-hairline)] text-[10px] text-[var(--text-muted)]">
                    <span className="truncate">{activeRouteQuote.splitSummary}</span>
                    <a
                      href={`https://explorer.solana.com/address/${activeRouteQuote.sparkProgramId}?cluster=devnet`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 shrink-0 font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                    >
                      Spark EvWE8L…75yV
                      <ExternalLink className="h-2.5 w-2.5" strokeWidth={1.6} />
                    </a>
                  </div>
                </div>
              )}
            </div>

            {/* Primary CTA */}
            <Button
              variant="primary"
              size="lg"
              fullWidth
              loading={busy}
              disabled={marginInvalid}
              onClick={() => void handleTrade()}
            >
              <Zap className="h-4 w-4" strokeWidth={1.8} />
              {busy
                ? "Submitting..."
                : orderType === "LIMIT"
                ? `Post 0%-Fee ${side} Limit (${leverage}x)`
                : `Buy ${side} · ${leverage}x ($${Number(marginUsd || 0).toFixed(0)})`}
            </Button>

            {/* Execution Receipt */}
            <div className="space-y-1.5 border-t border-[var(--border-hairline)] pt-4 text-xs tabular-nums">
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Shares Controlled</span>
                <strong className="font-mono text-[var(--text-primary)]">
                  {preview.contracts.toFixed(2)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Avg Price</span>
                <strong className="font-mono text-[var(--text-primary)]">
                  {(preview.execSharePrice * 100).toFixed(1)}¢
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">
                  {orderType === "LIMIT" ? "Maker Fee" : "Taker Fee"}
                </span>
                <strong className="font-mono text-[var(--text-primary)]">
                  {orderType === "LIMIT" ? "$0.00 (0%)" : `$${preview.totalFeeUsd.toFixed(3)}`}
                </strong>
              </div>
              <div className="flex justify-between pt-1.5 font-medium">
                <span className="text-[var(--text-primary)]">Net Payout if {side} Wins</span>
                <span className="font-mono text-[var(--yes-color)]">
                  ${netWinPayout.toFixed(2)}
                </span>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Yield-Bearing Outcome Shares ("Boost Without Paying Extra") & Odds Threshold Alerts */}
      <YieldBoostAlertsPanel selectedSeriesId={selectedMarket.seriesId} />

      {/* 2–3 Leg Zero-Liquidation Voltz Combo Parlay Builder */}
      <ComboTicketPanel />

      {/* IPO, Hackathon & Zero-Liquidation Max-Loss Catalyst Markets */}
      <NewMarketsSection />

      <PnlFlexModal
        open={Boolean(flexData)}
        onClose={() => setFlexData(null)}
        data={flexData}
      />
    </div>
  );
}

function MarketsSkeleton() {
  return (
    <div
      className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-8 space-y-6"
      aria-busy="true"
      aria-label="Loading prediction markets"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <SkeletonCard key={i} lines={3} />
        ))}
      </div>
    </div>
  );
}

export default function MarketsPage() {
  return (
    <Suspense fallback={<MarketsSkeleton />}>
      <MarketsContent />
    </Suspense>
  );
}
