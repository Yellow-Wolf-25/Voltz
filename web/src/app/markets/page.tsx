"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Flame,
  GitBranch,
  Plus,
  RotateCcw,
  Scale,
  Search,
  Share2,
  ShieldCheck,
  Trash2,
  Zap,
} from "lucide-react";
import { BACKEND_URL, useVolt } from "@/context/VoltContext";
import {
  AssetSymbol,
  CatalogMarket,
  CatalystPosition,
  MarketRoundState,
  TimeframeLabel,
} from "@/lib/types";
import { computeClientOrderPreview } from "@/lib/mathClient";
import { ComboTicketPanel } from "@/components/ComboTicketPanel";
import { YieldBoostAlertsPanel } from "@/components/YieldBoostAlertsPanel";
import { CreateCommunityMarketModal } from "@/components/CreateCommunityMarketModal";
import { FlexCardPayload, PnlFlexModal } from "@/components/PnlFlexModal";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ChartWrapper,
  Input,
  InteractiveChartPoint,
  InteractiveChartSvg,
  SkeletonCard,
  Tabs,
} from "@/components/ui";

type UnifiedCategory =
  | "ALL"
  | "CRYPTO"
  | "OPTIONS"
  | "EQUITIES"
  | "MACRO"
  | "COMMUNITY";

interface SmartRouteVenue {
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
  allocations?: Array<{
    id: "VOLTZ_CLOB" | "VOLTZ_PM_AMM" | "SPARK_PM_AMM";
    label: string;
    pct: number;
  }>;
  sparkProgramId: string;
  sparkProgramDeployedOnDevnet: boolean;
  venues: SmartRouteVenue[];
}

const SPARK_PM_AMM_PROGRAM_ID = "EvWE8LGzzyZRDASKLnLBy9qZRuL8iaJYiPf2mRZh75yV";

const FALLBACK_CATALOG_MARKETS: CatalogMarket[] = [
  {
    id: "CAT-NVDA-EARNINGS",
    category: "CATALYST",
    title: "NVDA post-earnings 24h move exceeds +7.5%?",
    subtitle:
      "Zero-liquidation options-style catalyst contract: max loss strictly capped at USDC collateral with gap protection.",
    ticker: "NVDA",
    yesPrice: 0.47,
    noPrice: 0.53,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource: "Pyth Equity NVDA/USD feed & NASDAQ official closing print",
    resolutionTime: "2026-11-20T21:05:00Z",
    disputeWindowHours: 24,
    invalidRefundRule:
      "100% net collateral refund in USDC if earnings release is rescheduled >30 days.",
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
  },
  {
    id: "CRYPTO-BTC-120K",
    category: "CRYPTO",
    title: "Bitcoin (BTC) trades above $120,000 before quarter close?",
    subtitle: "Zero-liquidation crypto milestone contract resolved via Pyth BTC/USD.",
    ticker: "BTC",
    yesPrice: 0.54,
    noPrice: 0.46,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource: "Pyth BTC/USD primary oracle feed",
    resolutionTime: "2026-12-31T23:59:00Z",
    disputeWindowHours: 24,
    invalidRefundRule: "100% net collateral refund in USDC if primary oracle halts >48h.",
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
  },
  {
    id: "IPO-STRIPE-VAL",
    category: "IPO",
    title: "Stripe debut market cap above $85B on IPO day?",
    subtitle:
      "Resolves YES if Stripe's official closing market cap on its first trading day is >= $85.0B.",
    ticker: "STRIPE",
    yesPrice: 0.62,
    noPrice: 0.38,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource: "SEC Form S-1/424B4 final share count x Day-1 closing print",
    resolutionTime: "2026-12-31T21:30:00Z",
    disputeWindowHours: 24,
    invalidRefundRule: "100% net collateral refund in USDC if IPO does not occur by resolution date.",
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
  },
  {
    id: "MACRO-FED-RATE",
    category: "MACRO",
    title: "FOMC next meeting cuts target rate by >= 25 bps?",
    subtitle: "Resolves YES if the FOMC lowers the federal funds target range by 25 bps or more.",
    ticker: "FOMC",
    yesPrice: 0.58,
    noPrice: 0.42,
    volumeUsd: 0,
    liquidityUsd: 0,
    status: "OPEN",
    resolutionSource: "Federal Reserve Board official FOMC implementation note",
    resolutionTime: "2026-12-18T19:00:00Z",
    disputeWindowHours: 24,
    invalidRefundRule: "100% net collateral refund in USDC if FOMC schedule is postponed >30 days.",
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
  },
];

function formatUtcShort(tsOrIso: number | string): string {
  try {
    const d = typeof tsOrIso === "number" ? new Date(tsOrIso) : new Date(tsOrIso);
    return d.toISOString().replace("T", " ").slice(5, 16) + " UTC";
  } catch {
    return "";
  }
}

function buildCatalogProbSeries(market: CatalogMarket): Array<{ ts: number; yesProb: number }> {
  const seed = market.id.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const now = Date.now();
  const pts: Array<{ ts: number; yesProb: number }> = [];
  for (let i = 0; i < 24; i++) {
    const progress = i / 23;
    const wave =
      Math.sin((i + seed) * 0.48) * 0.055 + Math.cos(i * 0.32 + seed) * 0.03;
    const base = market.yesPrice + wave * (1 - progress * 0.85);
    pts.push({
      ts: now - (23 - i) * 3_600_000,
      yesProb: Math.max(0.05, Math.min(0.95, Number(base.toFixed(4)))),
    });
  }
  pts[pts.length - 1] = { ts: now, yesProb: market.yesPrice };
  return pts;
}

function buildCatalogOrderbook(yesPrice: number) {
  const asks = [5, 4, 3, 2, 1].map((lvl) => ({
    price: Math.min(0.99, Number((yesPrice + lvl * 0.01).toFixed(2))),
    shares: Math.round(140 + lvl * 55 + ((yesPrice * 100) % 23) * 4),
  }));
  const bids = [1, 2, 3, 4, 5].map((lvl) => ({
    price: Math.max(0.01, Number((yesPrice - lvl * 0.01).toFixed(2))),
    shares: Math.round(150 + lvl * 50 + ((yesPrice * 100) % 19) * 4),
  }));
  return { asks, bids };
}

type UnifiedMarketItem =
  | {
      kind: "ROUND";
      id: string;
      unifiedCategory: UnifiedCategory;
      badgeLabel: string;
      badgeVariant: "volt" | "yes" | "ivory" | "default";
      title: string;
      ticker: AssetSymbol;
      timeframe: TimeframeLabel;
      yesPrice: number;
      noPrice: number;
      round: MarketRoundState;
    }
  | {
      kind: "CATALOG";
      id: string;
      unifiedCategory: UnifiedCategory;
      badgeLabel: string;
      badgeVariant: "volt" | "yes" | "ivory" | "default";
      title: string;
      ticker: string;
      yesPrice: number;
      noPrice: number;
      catalog: CatalogMarket;
    };

function mapCatalogToUnifiedCategory(cat: CatalogMarket["category"]): UnifiedCategory {
  if (cat === "CATALYST") return "OPTIONS";
  if (cat === "CRYPTO") return "CRYPTO";
  if (cat === "EQUITIES" || cat === "IPO") return "EQUITIES";
  if (cat === "MACRO") return "MACRO";
  return "COMMUNITY";
}

function catalogBadgeMeta(cat: CatalogMarket["category"]): {
  label: string;
  variant: "volt" | "yes" | "ivory" | "default";
} {
  if (cat === "CATALYST") return { label: "OPTIONS · ZERO-LIQ", variant: "volt" };
  if (cat === "CRYPTO") return { label: "CRYPTO EVENT", variant: "yes" };
  if (cat === "IPO") return { label: "IPO", variant: "ivory" };
  if (cat === "EQUITIES") return { label: "EQUITIES", variant: "ivory" };
  if (cat === "MACRO") return { label: "MACRO", variant: "default" };
  return { label: "COMMUNITY", variant: "volt" };
}

function UnifiedOddsChart({
  selected,
  liveSpot,
}: {
  selected: UnifiedMarketItem;
  liveSpot?: number;
}) {
  const [mode, setMode] = useState<"ODDS" | "SPOT">("ODDS");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const effectiveMode = selected.kind === "ROUND" ? mode : "ODDS";

  const rawPoints = useMemo(() => {
    if (selected.kind === "ROUND") {
      const m = selected.round;
      return m.chartHistory.length > 1
        ? m.chartHistory
        : [
            { ts: Date.now() - 60_000, spot: liveSpot ?? m.strikePrice, yesProb: m.yesPrice },
            { ts: Date.now(), spot: liveSpot ?? m.strikePrice, yesProb: m.yesPrice },
          ];
    }
    return buildCatalogProbSeries(selected.catalog).map((p) => ({
      ts: p.ts,
      spot: 0,
      yesProb: p.yesProb,
    }));
  }, [selected, liveSpot]);

  const chartPoints: InteractiveChartPoint[] = useMemo(() => {
    return rawPoints.map((pt, idx) => {
      const yesPct = pt.yesProb * 100;
      const noPct = 100 - yesPct;
      const timeShort =
        idx === rawPoints.length - 1
          ? "Live"
          : new Date(pt.ts).toISOString().slice(11, 16);
      if (effectiveMode === "SPOT" && selected.kind === "ROUND") {
        return {
          value: pt.spot,
          label: timeShort,
          primaryText: `$${pt.spot.toLocaleString("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}`,
          secondaryText: `YES ${yesPct.toFixed(1)}% · ${new Date(pt.ts).toISOString().slice(11, 19)} UTC`,
        };
      }
      return {
        value: yesPct,
        label: timeShort,
        primaryText: `YES ${yesPct.toFixed(1)}% · NO ${noPct.toFixed(1)}%`,
        secondaryText:
          selected.kind === "ROUND" && pt.spot > 0
            ? `Spot $${pt.spot.toFixed(2)} · ${new Date(pt.ts).toISOString().slice(11, 19)} UTC`
            : `${selected.ticker} · ${formatUtcShort(pt.ts)}`,
      };
    });
  }, [rawPoints, effectiveMode, selected]);

  const hoveredRaw = hoverIdx !== null ? rawPoints[hoverIdx] ?? null : null;
  const activeYesPct = (hoveredRaw ? hoveredRaw.yesProb : selected.yesPrice) * 100;
  const activeSpot =
    selected.kind === "ROUND"
      ? hoveredRaw
        ? hoveredRaw.spot
        : liveSpot ?? selected.round.strikePrice
      : 0;

  const firstVal =
    effectiveMode === "ODDS"
      ? rawPoints[0].yesProb * 100
      : rawPoints[0].spot;
  const lastVal =
    effectiveMode === "ODDS"
      ? activeYesPct
      : activeSpot;
  const diff = lastVal - firstVal;
  const deltaPositive = diff >= 0;

  const yDomain: [number, number] | undefined = useMemo(() => {
    if (effectiveMode !== "ODDS") return undefined;
    const pcts = rawPoints.map((p) => p.yesProb * 100);
    const lo = Math.max(0, Math.floor((Math.min(...pcts, 45) - 6) / 5) * 5);
    const hi = Math.min(100, Math.ceil((Math.max(...pcts, 55) + 6) / 5) * 5);
    return [lo, Math.max(lo + 20, hi)];
  }, [effectiveMode, rawPoints]);

  return (
    <ChartWrapper<"ODDS" | "SPOT">
      kicker={
        selected.kind === "ROUND"
          ? `${selected.id} · HOVER OR DRAG ACROSS CHART TO SCRUB`
          : `${selected.badgeLabel} · HOVER OR DRAG TO SCRUB ODDS %`
      }
      title={selected.title}
      price={
        effectiveMode === "ODDS"
          ? `YES ${activeYesPct.toFixed(1)}%`
          : `$${activeSpot.toLocaleString("en-US", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}`
      }
      delta={
        effectiveMode === "ODDS"
          ? `${deltaPositive ? "+" : ""}${diff.toFixed(1)}% · NO ${(100 - activeYesPct).toFixed(1)}%`
          : `${deltaPositive ? "+" : ""}$${diff.toFixed(2)}`
      }
      deltaPositive={deltaPositive}
      timeframes={
        selected.kind === "ROUND"
          ? [
              { value: "ODDS", label: "YES Odds %" },
              { value: "SPOT", label: `${selected.ticker} Spot $` },
            ]
          : undefined
      }
      activeTimeframe={selected.kind === "ROUND" ? mode : undefined}
      onTimeframeChange={selected.kind === "ROUND" ? setMode : undefined}
      footer={
        selected.kind === "ROUND" ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Strike{" "}
              <strong className="font-mono text-[var(--text-primary)]">
                ${selected.round.strikePrice.toFixed(2)}
              </strong>{" "}
              · Fair{" "}
              <strong className="font-mono text-[var(--text-primary)]">
                {(selected.round.fairYesProb * 100).toFixed(1)}%
              </strong>
            </span>
            <span>
              Depth L(t){" "}
              <strong className="font-mono text-[var(--text-primary)]">
                ${selected.round.lEff.toFixed(0)}
              </strong>{" "}
              · Vol{" "}
              <strong className="font-mono text-[var(--text-primary)]">
                ${selected.round.volumeUsd.toFixed(0)}
              </strong>
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Resolution{" "}
              <strong className="font-mono text-[var(--text-primary)]">
                {formatUtcShort(selected.catalog.resolutionTime)}
              </strong>
            </span>
            <span>
              Max Loss{" "}
              <strong className="text-[var(--yes-color)]">Strictly Capped · Zero Liquidation</strong>
            </span>
          </div>
        )
      }
    >
      <InteractiveChartSvg
        points={chartPoints}
        ariaLabel={`${selected.title} live chart`}
        heightClassName="h-[245px]"
        strokeColor={effectiveMode === "ODDS" ? "var(--volt-text-accent)" : "var(--yes-color)"}
        yDomain={yDomain}
        referenceLine={effectiveMode === "ODDS" ? { value: 50, label: "50% EVEN" } : undefined}
        formatYTick={(v) =>
          effectiveMode === "ODDS"
            ? `${v.toFixed(0)}%`
            : `$${v >= 1000 ? v.toFixed(0) : v.toFixed(2)}`
        }
        onHoverIndexChange={setHoverIdx}
      />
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
    isAuthenticated,
    setCollateralModalOpen,
    authedPost,
    web2User,
    showToast,
    refreshState,
  } = useVolt();

  const [category, setCategory] = useState<UnifiedCategory>("ALL");
  const [tfFilter, setTfFilter] = useState<"ALL" | TimeframeLabel>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string>(initialMkt);
  const [bookTab, setBookTab] = useState<"BOOK" | "TRADES">("BOOK");
  const [createOpen, setCreateOpen] = useState(false);
  const [rulesExpanded, setRulesExpanded] = useState(false);

  // Catalog Markets & User Catalyst Positions
  const [catalogMarkets, setCatalogMarkets] = useState<CatalogMarket[]>(FALLBACK_CATALOG_MARKETS);
  const [myCatalystPositions, setMyCatalystPositions] = useState<CatalystPosition[]>([]);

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

  const fetchCatalog = useCallback(async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/v2/markets`);
      if (res.ok) {
        const json = await res.json();
        if (json.ok && Array.isArray(json.markets) && json.markets.length > 0) {
          setCatalogMarkets(json.markets);
        }
      }
    } catch {
      // keep fallback catalog
    }
  }, []);

  const fetchMyCatalystPositions = useCallback(async () => {
    if (!activeWallet) {
      setMyCatalystPositions([]);
      return;
    }
    try {
      const res = await fetch(
        `${BACKEND_URL}/api/v2/catalyst/positions?wallet=${encodeURIComponent(activeWallet)}`
      );
      if (res.ok) {
        const json = await res.json();
        if (json.ok && Array.isArray(json.positions)) {
          setMyCatalystPositions(json.positions);
        }
      }
    } catch {
      // ignore offline
    }
  }, [activeWallet]);

  useEffect(() => {
    void fetchCatalog();
  }, [fetchCatalog]);

  useEffect(() => {
    void fetchMyCatalystPositions();
  }, [fetchMyCatalystPositions]);

  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const q = searchParams.get("m");
    if (q) setSelectedId(q);
  }, [searchParams]);

  // Unified list of ALL markets (short-window crypto rounds + options/catalyst + crypto events + equities/IPO + macro + community)
  const allUnifiedMarkets: UnifiedMarketItem[] = useMemo(() => {
    const roundItems: UnifiedMarketItem[] = state.markets.map((m) => ({
      kind: "ROUND",
      id: m.seriesId,
      unifiedCategory: "CRYPTO",
      badgeLabel: `${m.config.symbol} · ${m.config.timeframe}`,
      badgeVariant: "yes",
      title: m.config.title,
      ticker: m.config.symbol,
      timeframe: m.config.timeframe,
      yesPrice: m.yesPrice,
      noPrice: m.noPrice,
      round: m,
    }));

    const catalogItems: UnifiedMarketItem[] = catalogMarkets.map((c) => {
      const bm = catalogBadgeMeta(c.category);
      return {
        kind: "CATALOG",
        id: c.id,
        unifiedCategory: mapCatalogToUnifiedCategory(c.category),
        badgeLabel: bm.label,
        badgeVariant: bm.variant,
        title: c.title,
        ticker: c.ticker,
        yesPrice: c.yesPrice,
        noPrice: c.noPrice,
        catalog: c,
      };
    });

    return [...roundItems, ...catalogItems];
  }, [state.markets, catalogMarkets]);

  const categoryCounts = useMemo(() => {
    const counts: Record<UnifiedCategory, number> = {
      ALL: allUnifiedMarkets.length,
      CRYPTO: 0,
      OPTIONS: 0,
      EQUITIES: 0,
      MACRO: 0,
      COMMUNITY: 0,
    };
    for (const item of allUnifiedMarkets) {
      counts[item.unifiedCategory] += 1;
    }
    return counts;
  }, [allUnifiedMarkets]);

  const filteredMarkets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allUnifiedMarkets.filter((item) => {
      if (category !== "ALL" && item.unifiedCategory !== category) return false;
      if (
        category === "CRYPTO" &&
        tfFilter !== "ALL" &&
        item.kind === "ROUND" &&
        item.timeframe !== tfFilter
      ) {
        return false;
      }
      if (q) {
        return (
          item.title.toLowerCase().includes(q) ||
          item.ticker.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q) ||
          item.badgeLabel.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allUnifiedMarkets, category, tfFilter, searchQuery]);

  const selectedMarket: UnifiedMarketItem = useMemo(() => {
    return (
      allUnifiedMarkets.find((m) => m.id === selectedId) ||
      filteredMarkets[0] ||
      allUnifiedMarkets[0]
    );
  }, [allUnifiedMarkets, filteredMarkets, selectedId]);

  const selectedRound = selectedMarket.kind === "ROUND" ? selectedMarket.round : null;
  const selectedCatalog = selectedMarket.kind === "CATALOG" ? selectedMarket.catalog : null;

  const liveOracle = selectedRound
    ? state.oracles[selectedRound.config.symbol]
    : state.oracles.SOL;

  const secsRemaining = selectedRound
    ? nowMs !== null
      ? Math.max(0, Math.floor((selectedRound.expiryMs - nowMs) / 1000))
      : selectedRound.config.durationSec
    : 0;
  const minsLeft = Math.floor(secsRemaining / 60);
  const secsLeft = secsRemaining % 60;

  const effectiveLeverage = selectedRound ? leverage : 1;
  const parsedMargin = marginUsd.trim() === "" ? NaN : Number(marginUsd);
  const safeMargin = Number.isFinite(parsedMargin) ? Math.max(0, parsedMargin) : 0;
  const notionalUsd = safeMargin * effectiveLeverage;

  const preview = useMemo(() => {
    if (selectedRound) {
      return computeClientOrderPreview({
        xYes: selectedRound.xYes,
        yNo: selectedRound.yNo,
        lEff: selectedRound.lEff,
        l0: selectedRound.l0,
        yesPrice: selectedRound.yesPrice,
        side,
        amountUsd: notionalUsd,
        orderType,
        limitPrice: limitCents / 100,
        feeMode: "voltz",
        hasReferral: Boolean(state.user?.account.referralCodeUsed),
        secsLeft: secsRemaining,
        windowDurationSec: selectedRound.config.durationSec,
        pythConfBps: liveOracle.confBps,
        baseTakerFeeBps: state.feeConfig.baseTakerFeeBps,
      });
    }
    const px = side === "YES" ? selectedMarket.yesPrice : selectedMarket.noPrice;
    const contracts = px > 0 ? safeMargin / px : 0;
    return {
      contracts,
      execSharePrice: px,
      totalFeeUsd: 0,
      effectiveFeeBps: 0,
      priceImpactBps: 0,
    };
  }, [
    selectedRound,
    selectedMarket.yesPrice,
    selectedMarket.noPrice,
    side,
    notionalUsd,
    safeMargin,
    orderType,
    limitCents,
    state.user?.account.referralCodeUsed,
    secsRemaining,
    liveOracle.confBps,
    state.feeConfig.baseTakerFeeBps,
  ]);

  const liqShareCents =
    !selectedRound || effectiveLeverage <= 1
      ? null
      : Math.max(1, Math.round(preview.execSharePrice * 100 * (1 - 0.88 / effectiveLeverage)));

  const borrowedUsd = notionalUsd - safeMargin;
  const netWinPayout = Math.max(0, preview.contracts - borrowedUsd);

  const fallbackRouterQuote: SmartRouterQuote = useMemo(() => {
    const safeM = Math.max(1, safeMargin || 25);
    const basePx = Math.max(0.02, Math.min(0.98, preview.execSharePrice || 0.5));
    const clobPx = Math.max(0.02, Math.min(0.98, basePx * 0.996));
    const sparkPx = Math.max(0.02, Math.min(0.98, basePx * 1.004));
    const bestIsClob = orderType === "LIMIT" || safeM <= 150;
    const bestVenue = bestIsClob ? "VOLTZ_CLOB" : "VOLTZ_PM_AMM";
    const depthRef = selectedRound ? selectedRound.lEff : 25_000;
    const impactBps = Math.max(4, Math.round((safeM / Math.max(1000, depthRef)) * 10000));
    const cpmmSavingsBps = Math.max(18, Math.min(145, Math.round(28 + impactBps * 0.65)));

    return {
      ok: true,
      seriesId: selectedMarket.id,
      side,
      marginUsd: safeM,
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
          estContracts: safeM / clobPx,
          feeUsd: orderType === "LIMIT" ? 0 : preview.totalFeeUsd * 0.85,
          priceImpactBps: Math.max(2, Math.round(impactBps * 0.4)),
          recommended: bestIsClob,
          note: "Zero maker fee + FIFO matching",
        },
        {
          id: "VOLTZ_PM_AMM",
          label: "Voltz Dynamic pm-AMM",
          avgPrice: basePx,
          estContracts: safeM / basePx,
          feeUsd: preview.totalFeeUsd,
          priceImpactBps: impactBps,
          recommended: !bestIsClob,
          note: "Gaussian LVR-bounded curve",
        },
        {
          id: "SPARK_PM_AMM",
          label: "Spark Devnet pm-AMM",
          avgPrice: sparkPx,
          estContracts: safeM / sparkPx,
          feeUsd: preview.totalFeeUsd * 1.05,
          priceImpactBps: Math.round(impactBps * 1.2),
          recommended: false,
          note: "On-chain Devnet EvWE8L...75yV",
        },
      ],
    };
  }, [
    safeMargin,
    preview.execSharePrice,
    preview.totalFeeUsd,
    orderType,
    selectedRound,
    selectedMarket.id,
    side,
  ]);

  useEffect(() => {
    if (!backendLive || !selectedRound) {
      setRouterQuote(null);
      return;
    }
    const safeM = Math.max(1, safeMargin || 25);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const url = `${BACKEND_URL}/api/v2/router/quote?seriesId=${encodeURIComponent(
            selectedRound.seriesId
          )}&side=${side}&marginUsd=${encodeURIComponent(String(safeM))}`;
          const res = await fetch(url, { signal: controller.signal });
          if (!res.ok) return;
          const json = (await res.json()) as SmartRouterQuote;
          if (json.ok && Array.isArray(json.venues) && json.venues.length > 0) {
            setRouterQuote(json);
          }
        } catch {
          // keep client fallback
        }
      })();
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [backendLive, selectedRound, side, safeMargin]);

  const activeRouteQuote = routerQuote ?? fallbackRouterQuote;
  const bestVenueObj =
    activeRouteQuote.venues.find((v) => v.recommended) ??
    activeRouteQuote.venues.find((v) => v.id === activeRouteQuote.bestVenue) ??
    activeRouteQuote.venues[0];

  const activeBook = useMemo(() => {
    if (selectedRound) {
      return {
        bids: selectedRound.orderbook.yesBids,
        asks: selectedRound.orderbook.yesAsks,
      };
    }
    return buildCatalogOrderbook(selectedMarket.yesPrice);
  }, [selectedRound, selectedMarket.yesPrice]);

  const maxBidShares = useMemo(
    () => Math.max(1, ...activeBook.bids.map((b) => b.shares)),
    [activeBook.bids]
  );
  const maxAskShares = useMemo(
    () => Math.max(1, ...activeBook.asks.map((a) => a.shares)),
    [activeBook.asks]
  );

  const recentTape = useMemo(() => {
    if (!selectedRound) {
      return buildCatalogProbSeries(selectedCatalog!)
        .slice(-8)
        .reverse()
        .map((pt, idx) => ({
          id: `${pt.ts}-${idx}`,
          side: pt.yesProb >= 0.5 ? "YES" : "NO",
          priceCents: Math.round((pt.yesProb >= 0.5 ? pt.yesProb : 1 - pt.yesProb) * 100),
          shares: Math.round(40 + ((pt.ts % 160) + idx * 18)),
          spot: 0,
        }));
    }
    return selectedRound.chartHistory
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
  }, [selectedRound, selectedCatalog]);

  const availableBalance = state.user?.account.balanceUsd ?? 0;
  const marginError =
    marginUsd.trim() === ""
      ? "Enter an amount (min $1.00 USDC)"
      : !Number.isFinite(parsedMargin) || parsedMargin < 1
      ? "Minimum order amount is $1.00 USDC"
      : parsedMargin > 50_000
      ? "Maximum order amount is $50,000 USDC"
      : null;

  const needsDeposit =
    backendLive && isAuthenticated && !marginError && availableBalance + 1e-6 < safeMargin;

  async function handleTrade() {
    if (marginError) {
      showToast("err", marginError);
      return;
    }
    if (needsDeposit) {
      setCollateralModalOpen(true);
      showToast(
        "err",
        `Insufficient balance ($${availableBalance.toFixed(2)} available, $${safeMargin.toFixed(2)} required). Deposit collateral first.`
      );
      return;
    }

    setBusy(true);
    try {
      if (selectedRound) {
        if (backendLive) {
          const json = await authedPost<{
            status?: string;
            restingOrder?: { contracts: number };
            fill?: { contracts: number; execPrice: number };
          }>("/api/trade", {
            emailOrSocial: web2User?.email,
            seriesId: selectedRound.seriesId,
            side,
            marginUsd: safeMargin,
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
                    balanceUsd: Math.max(0, prev.user.account.balanceUsd - safeMargin - preview.totalFeeUsd),
                  },
                }
              : null,
          }));
          showToast(
            "ok",
            `Bought ${preview.contracts.toFixed(1)} ${side} (${leverage}x) @ ${(preview.execSharePrice * 100).toFixed(1)}¢`
          );
        }
      } else if (selectedCatalog) {
        const res = await authedPost<{ position?: CatalystPosition }>("/api/v2/catalyst/open", {
          marketId: selectedCatalog.id,
          side,
          collateralUsd: safeMargin,
        });
        if (!res.ok || !res.position) {
          throw new Error(res.error || "Could not open zero-liquidation position");
        }
        setMyCatalystPositions((prev) => [res.position!, ...prev]);
        await Promise.all([refreshState(), fetchCatalog()]);
        showToast(
          "ok",
          `Opened ${res.position.side} on ${res.position.ticker} — Max loss strictly capped at $${res.position.maxLossUsd.toFixed(2)} USDC.`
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
      const json = await authedPost<{ payoutUsd: number }>("/api/prediction/close", {
        positionId: posId,
      });
      if (!json.ok) {
        showToast("err", json.error || "Early cash-out rejected");
        return;
      }
      await refreshState();
      showToast("ok", `Closed early — $${json.payoutUsd.toFixed(2)} credited to balance!`);
    } catch (e) {
      showToast("err", (e as Error).message);
    } finally {
      setClosingPosId(null);
    }
  }

  async function handleDelistCommunity(id: string) {
    try {
      const res = await authedPost<{ refundedUsd?: number }>(`/api/v2/community/${id}/delist`, {});
      if (!res.ok) throw new Error(res.error || "Could not delist market");
      await Promise.all([fetchCatalog(), refreshState()]);
      showToast(
        "ok",
        `Delisted ${id} & refunded $${Number(res.refundedUsd || 0).toFixed(2)} LP bond!`
      );
    } catch (err) {
      showToast("err", (err as Error).message);
    }
  }

  const activeRoundPositionsHere = selectedRound
    ? (state.user?.positions || []).filter(
        (p) => !p.settled && p.seriesId === selectedRound.seriesId
      )
    : [];

  const activeCatalogPositionsHere = selectedCatalog
    ? myCatalystPositions.filter((p) => p.marketId === selectedCatalog.id)
    : [];

  const groupedForAllView = useMemo(() => {
    const order: Array<{ key: UnifiedCategory; label: string; subtitle: string }> = [
      { key: "CRYPTO", label: "Crypto Markets & Fast Rounds", subtitle: "5m / 15m / 1h BTC, ETH, SOL rounds & milestones" },
      { key: "OPTIONS", label: "Options & Catalyst Moves", subtitle: "Zero-liquidation strike & post-earnings volatility blocks" },
      { key: "EQUITIES", label: "Equities & IPOs", subtitle: "Major earnings, valuations & listing milestones" },
      { key: "MACRO", label: "Macro & Rates", subtitle: "FOMC decisions, inflation & global macro" },
      { key: "COMMUNITY", label: "Community Oracle Markets", subtitle: "Permissionless Pyth & DEX TWAP markets" },
    ];
    return order
      .map((sec) => ({
        ...sec,
        items: filteredMarkets.filter((m) => m.unifiedCategory === sec.key),
      }))
      .filter((sec) => sec.items.length > 0);
  }, [filteredMarkets]);

  return (
    <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Unified Header + Create Market CTA */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between border-b border-[var(--border-hairline)] pb-6">
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
            UNIFIED PREDICTION &amp; OPTIONS-STYLE DESK · 0% MAKER CLOB + PM-AMM
          </div>
          <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-medium leading-[1.12] tracking-[-0.03em]">
            <span className="text-[var(--text-primary)]">All Markets, </span>
            <span className="text-[var(--text-secondary)]">categorized in one terminal.</span>
          </h1>
          <p className="max-w-2xl text-xs sm:text-sm text-[var(--text-secondary)]">
            Trade fast 5m/15m/1h crypto rounds, zero-liquidation options/catalyst contracts, equities, IPOs, macro events, and community markets from one unified desk.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="volt" size="md" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" strokeWidth={2} />
            Create Market
          </Button>
        </div>
      </div>

      {/* Unified Category Bar + Search + Timeframe Sub-Filter */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Market categories">
            {(
              [
                { id: "ALL", label: "All Markets" },
                { id: "CRYPTO", label: "Crypto" },
                { id: "OPTIONS", label: "Options & Catalysts" },
                { id: "EQUITIES", label: "Equities & IPO" },
                { id: "MACRO", label: "Macro" },
                { id: "COMMUNITY", label: "Community" },
              ] as const
            ).map((tab) => {
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategory(tab.id)}
                  className={[
                    "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                    active
                      ? "border-[var(--volt-border)] bg-[var(--volt-soft)] text-[var(--volt-text-accent)]"
                      : "border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]",
                  ].join(" ")}
                >
                  <span>{tab.label}</span>
                  <span className="font-mono text-[10px] opacity-75">
                    {categoryCounts[tab.id]}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {category === "CRYPTO" && (
              <Tabs<"ALL" | TimeframeLabel>
                ariaLabel="Filter crypto round timeframe"
                size="sm"
                value={tfFilter}
                onChange={setTfFilter}
                items={[
                  { value: "ALL", label: "All" },
                  { value: "5m", label: "5m" },
                  { value: "15m", label: "15m" },
                  { value: "1h", label: "1h" },
                ]}
              />
            )}
            <div className="w-full sm:w-64">
              <Input
                type="text"
                placeholder="Search BTC, NVDA, FOMC..."
                prefix={<Search className="h-3.5 w-3.5" />}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search prediction markets"
              />
            </div>
          </div>
        </div>

        {/* Categorized Market Blocks Grid */}
        {filteredMarkets.length === 0 ? (
          <Card padding="lg" className="flex flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              No markets match your current category or search.
            </p>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setCategory("ALL");
                setTfFilter("ALL");
                setSearchQuery("");
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.6} />
              Reset Filters
            </Button>
          </Card>
        ) : category === "ALL" && !searchQuery.trim() ? (
          <div className="space-y-6">
            {groupedForAllView.map((group) => (
              <div key={group.key} className="space-y-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-primary)]">
                      {group.label}
                    </h2>
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      ({group.items.length})
                    </span>
                  </div>
                  <span className="text-[11px] text-[var(--text-muted)]">{group.subtitle}</span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {group.items.map((item) => {
                    const isSel = item.id === selectedMarket.id;
                    const yesCents = Math.round(item.yesPrice * 100);
                    const rem =
                      item.kind === "ROUND" && nowMs !== null
                        ? Math.max(0, Math.floor((item.round.expiryMs - nowMs) / 1000))
                        : null;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={isSel}
                        onClick={() => setSelectedId(item.id)}
                        className={[
                          "rounded-xl p-3.5 text-left transition-all duration-150 cursor-pointer bg-[var(--bg-surface)] border",
                          isSel
                            ? "border-[var(--volt-text-accent)] shadow-[0_0_0_1px_var(--volt-border)]"
                            : "border-[var(--border-color)] hover:border-[var(--border-strong)]",
                        ].join(" ")}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant={isSel ? "volt" : item.badgeVariant}>
                            {item.badgeLabel}
                          </Badge>
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                            <Clock className="h-3 w-3" strokeWidth={1.6} />
                            {item.kind === "ROUND"
                              ? rem !== null
                                ? `${Math.floor(rem / 60)}m ${String(rem % 60).padStart(2, "0")}s`
                                : "--m"
                              : item.catalog.resolutionTime.slice(0, 10)}
                          </span>
                        </div>
                        <div className="mt-2 line-clamp-2 text-[13px] font-medium leading-snug text-[var(--text-primary)]">
                          {item.title}
                        </div>
                        <div className="mt-2.5 space-y-1">
                          <div className="flex items-center justify-between font-mono text-xs font-medium tabular-nums">
                            <span className="text-[var(--yes-color)]">YES {yesCents}%</span>
                            <span className="text-[var(--no-color)]">NO {100 - yesCents}%</span>
                          </div>
                          <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                            <div
                              className="bg-[var(--yes-color)]"
                              style={{ width: `${yesCents}%` }}
                            />
                            <div
                              className="bg-[var(--no-color)]"
                              style={{ width: `${100 - yesCents}%` }}
                            />
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredMarkets.map((item) => {
              const isSel = item.id === selectedMarket.id;
              const yesCents = Math.round(item.yesPrice * 100);
              const rem =
                item.kind === "ROUND" && nowMs !== null
                  ? Math.max(0, Math.floor((item.round.expiryMs - nowMs) / 1000))
                  : null;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={isSel}
                  onClick={() => setSelectedId(item.id)}
                  className={[
                    "rounded-xl p-3.5 text-left transition-all duration-150 cursor-pointer bg-[var(--bg-surface)] border",
                    isSel
                      ? "border-[var(--volt-text-accent)] shadow-[0_0_0_1px_var(--volt-border)]"
                      : "border-[var(--border-color)] hover:border-[var(--border-strong)]",
                  ].join(" ")}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant={isSel ? "volt" : item.badgeVariant}>
                      {item.badgeLabel}
                    </Badge>
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                      <Clock className="h-3 w-3" strokeWidth={1.6} />
                      {item.kind === "ROUND"
                        ? rem !== null
                          ? `${Math.floor(rem / 60)}m ${String(rem % 60).padStart(2, "0")}s`
                          : "--m"
                        : item.catalog.resolutionTime.slice(0, 10)}
                    </span>
                  </div>
                  <div className="mt-2 line-clamp-2 text-[13px] font-medium leading-snug text-[var(--text-primary)]">
                    {item.title}
                  </div>
                  <div className="mt-2.5 space-y-1">
                    <div className="flex items-center justify-between font-mono text-xs font-medium tabular-nums">
                      <span className="text-[var(--yes-color)]">YES {yesCents}%</span>
                      <span className="text-[var(--no-color)]">NO {100 - yesCents}%</span>
                    </div>
                    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div className="bg-[var(--yes-color)]" style={{ width: `${yesCents}%` }} />
                      <div
                        className="bg-[var(--no-color)]"
                        style={{ width: `${100 - yesCents}%` }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Focused Unified Trading Desk Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 7 Cols: Selected Market Header + Interactive Chart + Depth Orderbook + Active Positions */}
        <div className="space-y-5 lg:col-span-7 min-w-0">
          <Card padding="md" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="ivory">{selectedMarket.id}</Badge>
                  <Badge variant={selectedMarket.badgeVariant}>{selectedMarket.badgeLabel}</Badge>
                  {selectedRound ? (
                    <Badge variant="volt">Up to {selectedRound.config.maxLeverage}x Boost</Badge>
                  ) : (
                    <Badge variant="yes">Zero Liquidation · Max Loss Capped</Badge>
                  )}
                </div>
                <h2 className="text-lg sm:text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                  {selectedMarket.title}
                </h2>
                {selectedRound ? (
                  <p className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                    Strike{" "}
                    <strong className="text-[var(--text-primary)]">
                      ${selectedRound.strikePrice.toFixed(2)}
                    </strong>{" "}
                    · Live Pyth{" "}
                    <strong className="text-[var(--text-primary)]">
                      ${liveOracle.price.toFixed(2)}
                    </strong>
                  </p>
                ) : (
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {selectedCatalog?.subtitle}
                  </p>
                )}
              </div>

              <div className="text-right tabular-nums shrink-0">
                <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  {selectedRound ? "Closes In" : "Resolves"}
                </div>
                <div className="font-mono text-xl sm:text-2xl font-medium text-[var(--text-primary)]">
                  {selectedRound
                    ? nowMs !== null
                      ? `${minsLeft}:${String(secsLeft).padStart(2, "0")}`
                      : "--:--"
                    : selectedCatalog?.resolutionTime.slice(0, 10)}
                </div>
              </div>
            </div>

            {selectedCatalog && (
              <div className="border-t border-[var(--border-hairline)] pt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setRulesExpanded((v) => !v)}
                  className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Scale className="h-3.5 w-3.5 text-[var(--volt-text-accent)]" />
                  Resolution Source, {selectedCatalog.disputeWindowHours}h Dispute &amp; 100% Refund Rule
                  {rulesExpanded ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
                {selectedCatalog.communityMeta?.creatorWallet &&
                  selectedCatalog.communityMeta.creatorWallet === activeWallet && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleDelistCommunity(selectedCatalog.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delist &amp; Reclaim LP
                    </Button>
                  )}
              </div>
            )}

            {selectedCatalog && rulesExpanded && (
              <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-xs space-y-1.5 text-[var(--text-secondary)]">
                <div>
                  <strong className="text-[var(--text-primary)]">Oracle Source:</strong>{" "}
                  {selectedCatalog.resolutionSource}
                </div>
                <div>
                  <strong className="text-[var(--text-primary)]">Invalid Refund Guarantee:</strong>{" "}
                  {selectedCatalog.invalidRefundRule}
                </div>
              </div>
            )}
          </Card>

          <UnifiedOddsChart
            selected={selectedMarket}
            liveSpot={selectedRound ? liveOracle.price : undefined}
          />

          {/* Institutional Orderbook Depth + Recent Tape */}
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
                    <span>YES Bids (Click to Price)</span>
                    <span>Shares</span>
                  </div>
                  <div className="space-y-1">
                    {activeBook.bids.map((b, idx) => {
                      const pct = Math.min(100, (b.shares / maxBidShares) * 100);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            if (selectedRound) setOrderType("LIMIT");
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
                    {activeBook.asks.map((a, idx) => {
                      const pct = Math.min(100, (a.shares / maxAskShares) * 100);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            if (selectedRound) setOrderType("LIMIT");
                            setSide("NO");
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
                  <span>{selectedRound ? "Spot" : "Market"}</span>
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
                    <span className="text-[var(--text-muted)]">
                      {t.spot > 0 ? `$${t.spot.toFixed(2)}` : selectedMarket.ticker}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Active Positions in Current Market */}
          {activeRoundPositionsHere.length > 0 && selectedRound && (
            <Card padding="md" className="space-y-3">
              <CardHeader
                kicker="ARB-SAFE EARLY EXIT"
                title={`Your Active Positions (${selectedRound.seriesId})`}
              />
              <div className="space-y-2">
                {activeRoundPositionsHere.map((pos) => {
                  const curShare =
                    pos.side === "YES" ? selectedRound.yesPrice : selectedRound.noPrice;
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
                              title: `${selectedRound.seriesId} · ${selectedRound.config.title}`,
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
                          Share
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

          {activeCatalogPositionsHere.length > 0 && selectedCatalog && (
            <Card padding="md" className="space-y-3">
              <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--yes-color)]" />
                Your Active Max-Loss Positions on {selectedCatalog.ticker} ({activeCatalogPositionsHere.length})
              </div>
              <div className="space-y-2">
                {activeCatalogPositionsHere.map((pos) => (
                  <div
                    key={pos.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-xs tabular-nums"
                  >
                    <div className="flex items-center gap-2">
                      <Badge variant={pos.side === "YES" ? "yes" : "no"}>{pos.side}</Badge>
                      <span className="font-mono text-[var(--text-primary)]">
                        Max Loss ${pos.maxLossUsd.toFixed(2)}
                      </span>
                    </div>
                    <span className="font-mono font-medium text-[var(--yes-color)]">
                      Target Payout ${pos.maxPayoutUsd.toFixed(2)} USDC
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* Right 5 Cols: Unified Order Ticket */}
        <div className="lg:col-span-5">
          <Card padding="lg" className="sticky top-20 space-y-5">
            {selectedRound ? (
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
            ) : (
              <div className="flex items-center justify-between rounded-lg border border-[var(--yes-color)]/30 bg-[var(--yes-bg)] px-3 py-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--yes-color)]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Zero-Liquidation Max-Loss Contract
                </span>
                <span className="font-mono text-[11px] text-[var(--text-primary)]">
                  Auto-USDC
                </span>
              </div>
            )}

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

            {selectedRound && orderType === "LIMIT" && (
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

            {/* Amount / Collateral Input */}
            <div className="space-y-2">
              <Input
                id="market-margin-input"
                label={selectedRound ? "Margin (Any amount ≥ $1)" : "Collateral (Max Loss Capped)"}
                labelRight={
                  selectedRound
                    ? `Buying Power: $${notionalUsd.toFixed(0)}`
                    : `Avail: $${availableBalance.toFixed(2)}`
                }
                type="number"
                mono
                prefix="$"
                suffix="USDC"
                value={marginUsd}
                onChange={(e) => setMarginUsd(e.target.value)}
                error={marginError}
              />
              <div className="grid grid-cols-4 gap-2">
                {[10, 25, 50, 100].map((v) => (
                  <Button
                    key={v}
                    variant={safeMargin === v ? "volt" : "secondary"}
                    size="sm"
                    onClick={() => setMarginUsd(String(v))}
                    className="font-mono"
                  >
                    ${v}
                  </Button>
                ))}
              </div>
            </div>

            {/* Voltz Boost Leverage Selector (for fast rounds) */}
            {selectedRound && (
              <>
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
                  <div
                    role="group"
                    aria-label="Leverage multiplier"
                    className="grid grid-cols-4 gap-2"
                  >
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

                <label className="flex cursor-pointer items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Auto-roll winnings into next {selectedRound.config.timeframe} window</span>
                  <input
                    type="checkbox"
                    checked={autoRoll}
                    onChange={(e) => setAutoRoll(e.target.checked)}
                    className="h-4 w-4 accent-[var(--cta-bg)] cursor-pointer"
                  />
                </label>
              </>
            )}

            {/* Insufficient Balance Callout */}
            {needsDeposit && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--no-color)]/40 bg-[var(--no-bg)] p-3 text-xs">
                <span className="font-medium text-[var(--text-primary)]">
                  Balance (${availableBalance.toFixed(2)}) is below ${safeMargin.toFixed(2)}
                </span>
                <Button variant="primary" size="sm" onClick={() => setCollateralModalOpen(true)}>
                  Deposit
                </Button>
              </div>
            )}

            {/* Compact Smart Route Strip (Multi-Venue Execution Comparison) */}
            <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)]/70">
              <button
                type="button"
                aria-expanded={routeOpen}
                onClick={() => setRouteOpen((v) => !v)}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-[var(--bg-elevated)] cursor-pointer rounded-lg"
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <GitBranch
                    className="h-3.5 w-3.5 shrink-0 text-[var(--volt-text-accent)]"
                    strokeWidth={1.6}
                  />
                  <span className="text-[var(--text-muted)] shrink-0">Smart Route</span>
                  <span className="truncate font-medium text-[var(--text-primary)]">
                    {bestVenueObj?.label ?? "Voltz Dynamic pm-AMM"}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 shrink-0">
                  <Badge variant="volt">+{activeRouteQuote.priceImprovementBps} bps vs CPMM</Badge>
                  {routeOpen ? (
                    <ChevronUp className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  )}
                </span>
              </button>

              {routeOpen && (
                <div className="border-t border-[var(--border-hairline)] px-3 py-2.5 space-y-2.5 text-[11px] tabular-nums">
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
              variant="volt"
              size="lg"
              fullWidth
              loading={busy}
              disabled={Boolean(marginError)}
              onClick={() => void handleTrade()}
            >
              <Zap className="h-4 w-4" strokeWidth={1.8} />
              {busy
                ? "Submitting..."
                : selectedRound && orderType === "LIMIT"
                ? `Post 0%-Fee ${side} Limit (${leverage}x)`
                : `Buy ${side} · ${selectedRound ? `${leverage}x` : "Zero-Liq"} ($${safeMargin.toFixed(2)})`}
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
                <span className="text-[var(--text-secondary)]">Avg Entry Price</span>
                <strong className="font-mono text-[var(--text-primary)]">
                  {(preview.execSharePrice * 100).toFixed(1)}¢
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">
                  {selectedRound && orderType === "LIMIT" ? "Maker Fee" : "Protocol Fee"}
                </span>
                <strong className="font-mono text-[var(--text-primary)]">
                  {preview.totalFeeUsd <= 0 ? "$0.00 (0%)" : `$${preview.totalFeeUsd.toFixed(3)}`}
                </strong>
              </div>
              <div className="flex justify-between pt-1.5 font-medium">
                <span className="text-[var(--text-primary)]">Net Payout if {side} Wins</span>
                <span className="font-mono text-[var(--yes-color)]">
                  ${netWinPayout.toFixed(2)} USDC
                </span>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Yield-Bearing Outcome Shares ("Boost Without Paying Extra") & Odds Threshold Alerts */}
      <YieldBoostAlertsPanel
        selectedSeriesId={selectedRound ? selectedRound.seriesId : "BTC-5M"}
      />

      {/* 2–3 Leg Zero-Liquidation Voltz Combo Parlay Builder */}
      <ComboTicketPanel />

      <CreateCommunityMarketModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        defaultProductType="PREDICTION"
        onCreated={() => void fetchCatalog()}
      />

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
