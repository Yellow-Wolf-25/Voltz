"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Plus,
  Scale,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  Zap,
} from "lucide-react";
import { BACKEND_URL, useVolt } from "@/context/VoltContext";
import {
  CatalogMarket,
  CatalogMarketCategory,
  CatalystPosition,
} from "@/lib/types";
import { FlexCardPayload, PnlFlexModal } from "@/components/PnlFlexModal";
import { CreateCommunityMarketModal } from "@/components/CreateCommunityMarketModal";
import { Badge, Button, Card, Input, Modal, SkeletonCard, Tabs } from "@/components/ui";

type FilterTab = "ALL" | CatalogMarketCategory;
type SortMode = "TRENDING" | "LIQUIDITY" | "CLOSING_SOON";

const FALLBACK_CATALOG_MARKETS: CatalogMarket[] = [
  {
    id: "IPO-STRIPE-VAL",
    category: "IPO",
    title: "Stripe debut market cap above $85B on IPO day?",
    subtitle:
      "Resolves YES if Stripe's official closing market capitalization on its first trading day on NYSE or NASDAQ is >= $85.0B.",
    ticker: "STRIPE",
    yesPrice: 0.62,
    noPrice: 0.38,
    volumeUsd: 482_500,
    liquidityUsd: 165_000,
    status: "OPEN",
    resolutionSource:
      "SEC Form S-1/424B4 final diluted share count multiplied by primary exchange Day-1 closing print",
    resolutionTime: "2026-12-31T21:30:00Z",
    disputeWindowHours: 24,
    invalidRefundRule:
      "100% net collateral refund in USDC if Stripe does not complete an IPO or direct listing by 2026-12-31T21:30:00Z or if listing is postponed >30 days.",
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
  },
  {
    id: "HACK-SOL-SUBMISSIONS",
    category: "HACKATHON",
    title: "Solana Perps & Prediction Hackathon total submissions > 120?",
    subtitle:
      "Resolves YES if the official final count of eligible submitted projects on the hackathon portal exceeds 120.",
    ticker: "HACK-SUB",
    yesPrice: 0.68,
    noPrice: 0.32,
    volumeUsd: 142_800,
    liquidityUsd: 64_000,
    status: "OPEN",
    resolutionSource:
      "Official Solana Perps & Prediction Markets Hackathon organizer final submission tally announcement",
    resolutionTime: "2026-12-20T18:00:00Z",
    disputeWindowHours: 24,
    invalidRefundRule:
      "100% net collateral refund in USDC if the primary resolution source is unavailable for >48h or the event is postponed >30 days.",
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
  },
  {
    id: "CAT-NVDA-EARNINGS",
    category: "CATALYST",
    title: "NVDA post-earnings 24h move exceeds +7.5%?",
    subtitle:
      "Zero-liquidation catalyst contract: max loss is strictly capped at posted USDC collateral with gap protection and automatic settlement.",
    ticker: "NVDA",
    yesPrice: 0.47,
    noPrice: 0.53,
    volumeUsd: 624_000,
    liquidityUsd: 240_000,
    status: "OPEN",
    resolutionSource:
      "Pyth Equity NVDA/USD feed & NASDAQ official closing print 24h post-earnings release vs pre-earnings close",
    resolutionTime: "2026-11-20T21:05:00Z",
    disputeWindowHours: 24,
    invalidRefundRule:
      "100% net collateral refund in USDC if NVDA earnings release is rescheduled >30 days or oracle feeds diverge >2%.",
    zeroLiquidation: true,
    maxLossCapped: true,
    autoSettleCurrency: "USDC",
    catalystMeta: {
      underlyingTicker: "NVDA",
      eventType: "EARNINGS",
      thresholdLabel: "> +7.5% Post-Earnings Close",
      settlementWindowLabel: "T+24h Auto-USDC Settlement",
      impliedMovePct: 8.2,
    },
  },
];

function formatUsdCompact(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(2)}`;
}

function formatUtcDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
  } catch {
    return iso;
  }
}

function tileGradientStyle(market: CatalogMarket): React.CSSProperties {
  const ticker = market.ticker.toUpperCase();
  if (ticker.includes("NVDA")) {
    return {
      background:
        "radial-gradient(120% 90% at 100% 0%, rgba(52, 211, 153, 0.16) 0%, rgba(17, 17, 19, 0.96) 62%)",
    };
  }
  if (ticker.includes("TSLA")) {
    return {
      background:
        "radial-gradient(120% 90% at 100% 0%, rgba(248, 113, 113, 0.15) 0%, rgba(17, 17, 19, 0.96) 62%)",
    };
  }
  if (ticker.includes("SOL") || market.category === "HACKATHON") {
    return {
      background:
        "radial-gradient(120% 90% at 100% 0%, rgba(232, 255, 0, 0.12) 0%, rgba(17, 17, 19, 0.96) 62%)",
    };
  }
  if (market.category === "IPO") {
    return {
      background:
        "radial-gradient(120% 90% at 100% 0%, rgba(129, 140, 248, 0.16) 0%, rgba(17, 17, 19, 0.96) 62%)",
    };
  }
  return {
    background:
      "radial-gradient(120% 90% at 100% 0%, rgba(156, 175, 136, 0.14) 0%, rgba(17, 17, 19, 0.96) 62%)",
  };
}

function buildCatalogProbSeries(market: CatalogMarket): number[] {
  const seed = market.id.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const pts: number[] = [];
  for (let i = 0; i < 20; i++) {
    const progress = i / 19;
    const wave = Math.sin((i + seed) * 0.55) * 0.045 + Math.cos(i * 0.35 + seed) * 0.025;
    const base = market.yesPrice + wave * (1 - progress * 0.85);
    pts.push(Math.max(0.05, Math.min(0.95, Number(base.toFixed(3)))));
  }
  pts[pts.length - 1] = market.yesPrice;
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

export function NewMarketsSection() {
  const { authedPost, activeWallet, showToast } = useVolt();
  const [markets, setMarkets] = useState<CatalogMarket[]>(FALLBACK_CATALOG_MARKETS);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<FilterTab>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("TRENDING");
  const [createOpen, setCreateOpen] = useState(false);
  const [expandedRulesId, setExpandedRulesId] = useState<string | null>(null);
  const [inspectMarket, setInspectMarket] = useState<CatalogMarket | null>(null);
  const [tradeTarget, setTradeTarget] = useState<{
    market: CatalogMarket;
    side: "YES" | "NO";
  } | null>(null);
  const [collateralInput, setCollateralInput] = useState("100");
  const [submitting, setSubmitting] = useState(false);
  const [myPositions, setMyPositions] = useState<CatalystPosition[]>([]);
  const [flexData, setFlexData] = useState<FlexCardPayload | null>(null);

  const fetchCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/v2/markets`);
      if (res.ok) {
        const json = await res.json();
        if (json.ok && Array.isArray(json.markets) && json.markets.length > 0) {
          setMarkets(json.markets);
        }
      }
    } catch {
      // keep fallback catalog when backend is offline
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchMyPositions = useCallback(async () => {
    if (!activeWallet) return;
    try {
      const res = await fetch(
        `${BACKEND_URL}/api/v2/catalyst/positions?wallet=${encodeURIComponent(activeWallet)}`
      );
      if (res.ok) {
        const json = await res.json();
        if (json.ok && Array.isArray(json.positions)) {
          setMyPositions(json.positions);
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
    void fetchMyPositions();
  }, [fetchMyPositions]);

  const filteredMarkets = useMemo(() => {
    let list = activeTab === "ALL" ? markets : markets.filter((m) => m.category === activeTab);
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (m) =>
          m.title.toLowerCase().includes(q) ||
          m.ticker.toLowerCase().includes(q) ||
          m.category.toLowerCase().includes(q)
      );
    }
    const copy = [...list];
    if (sortMode === "LIQUIDITY") {
      copy.sort((a, b) => b.liquidityUsd - a.liquidityUsd || b.volumeUsd - a.volumeUsd);
    } else if (sortMode === "CLOSING_SOON") {
      copy.sort(
        (a, b) =>
          new Date(a.resolutionTime).getTime() - new Date(b.resolutionTime).getTime()
      );
    } else {
      copy.sort((a, b) => {
        if (a.category === "COMMUNITY" && b.category !== "COMMUNITY") return -1;
        if (b.category === "COMMUNITY" && a.category !== "COMMUNITY") return 1;
        return b.volumeUsd - a.volumeUsd;
      });
    }
    return copy;
  }, [markets, activeTab, searchQuery, sortMode]);

  const handleDelistCommunity = async (id: string) => {
    try {
      const res = await authedPost<{ refundedUsd?: number }>(
        `/api/v2/community/${id}/delist`,
        {}
      );
      if (!res.ok) throw new Error(res.error || "Could not delist market");
      await fetchCatalog();
      showToast(
        "ok",
        `Delisted ${id} & refunded $${Number(res.refundedUsd || 0).toFixed(2)} LP bond!`
      );
    } catch (err) {
      showToast("err", (err as Error).message);
    }
  };

  const parsedCollateral = Number(collateralInput);
  const collateralError =
    !Number.isFinite(parsedCollateral) || parsedCollateral < 1 || parsedCollateral > 50_000
      ? "Collateral must be between $1 and $50,000 USDC."
      : null;

  const handleOpenPosition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tradeTarget || collateralError) return;
    setSubmitting(true);
    try {
      const res = await authedPost<{ position?: CatalystPosition }>("/api/v2/catalyst/open", {
        marketId: tradeTarget.market.id,
        side: tradeTarget.side,
        collateralUsd: parsedCollateral,
      });
      if (!res.ok || !res.position) {
        throw new Error(res.error || "Could not open position");
      }
      setMyPositions((prev) => [res.position!, ...prev]);
      showToast(
        "ok",
        `Opened ${res.position.side} on ${res.position.ticker} — Max loss strictly capped at $${res.position.maxLossUsd.toFixed(2)} USDC.`
      );
      setTradeTarget(null);
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const categoryBadge = (cat: CatalogMarketCategory) => {
    if (cat === "IPO") return { variant: "ivory" as const, label: "IPO" };
    if (cat === "HACKATHON") return { variant: "yes" as const, label: "HACKATHON" };
    if (cat === "MACRO") return { variant: "default" as const, label: "MACRO" };
    if (cat === "EQUITIES") return { variant: "ivory" as const, label: "EQUITIES" };
    if (cat === "COMMUNITY") return { variant: "volt" as const, label: "COMMUNITY" };
    return { variant: "volt" as const, label: "ZERO-LIQ CATALYST" };
  };

  return (
    <section
      aria-label="Event, IPO, Macro, Equities, Hackathon, and Community Markets"
      className="space-y-6 pt-8 border-t border-[var(--border-hairline)]"
    >
      {/* Header & + Create Market CTA */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
            ZERO-LIQUIDATION · 24H DISPUTE &amp; VERIFIED ORACLE LISTING
          </div>
          <h2 className="text-[clamp(1.5rem,2.6vw,2rem)] font-medium leading-[1.15] tracking-[-0.03em]">
            <span className="text-[var(--text-primary)]">IPO, Macro, Equities &amp; Community Markets. </span>
            <span className="text-[var(--text-secondary)]">Explicit oracle rules.</span>
          </h2>
        </div>

        <Button variant="volt" size="md" onClick={() => setCreateOpen(true)} className="self-start lg:self-auto shrink-0">
          <Plus className="h-4 w-4" strokeWidth={2} />
          Create Market / Perp
        </Button>
      </div>

      {/* Category Pills + Search + Sort Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs<FilterTab>
          ariaLabel="Filter event markets by category"
          size="sm"
          value={activeTab}
          onChange={setActiveTab}
          items={[
            {
              value: "ALL",
              label: (
                <span className="inline-flex items-center gap-1">
                  <Sparkles className="h-3 w-3" strokeWidth={1.6} /> All ({markets.length})
                </span>
              ),
            },
            { value: "IPO", label: "IPO" },
            { value: "CATALYST", label: "Catalysts" },
            { value: "MACRO", label: "Macro" },
            { value: "EQUITIES", label: "Equities" },
            { value: "HACKATHON", label: "Hackathon" },
            { value: "COMMUNITY", label: "Community" },
          ]}
        />

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="w-full sm:w-56">
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ticker or event..."
              prefix={<Search className="h-3.5 w-3.5" strokeWidth={1.6} />}
              aria-label="Search markets"
            />
          </div>
          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            aria-label="Sort markets"
            className="h-[42px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-medium text-[var(--text-primary)]"
          >
            <option value="TRENDING">Sort: Trending</option>
            <option value="LIQUIDITY">Sort: Highest Liquidity</option>
            <option value="CLOSING_SOON">Sort: Closing Soon</option>
          </select>
        </div>
      </div>

      {/* Market Cards Grid */}
      {loading && filteredMarkets.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((idx) => (
            <SkeletonCard key={idx} lines={4} />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredMarkets.map((market) => {
            const cat = categoryBadge(market.category);
            const rulesOpen = expandedRulesId === market.id;
            const yesPct = Math.round(market.yesPrice * 100);
            const noPct = Math.round(market.noPrice * 100);

            return (
              <Card
                key={market.id}
                padding="md"
                interactive
                style={tileGradientStyle(market)}
                className="flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {/* Top Row */}
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant={cat.variant}>{cat.label}</Badge>
                    <span className="font-mono text-xs text-[var(--text-muted)]">
                      {market.ticker}
                    </span>
                  </div>

                  {/* Title & Subtitle */}
                  <div>
                    <h3 className="text-[15px] font-medium leading-snug text-[var(--text-primary)]">
                      {market.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {market.subtitle}
                    </p>
                  </div>

                  {/* Protection Badges */}
                  <div className="flex flex-wrap gap-1.5">
                    {market.zeroLiquidation && (
                      <Badge variant="default">
                        <ShieldCheck
                          className="h-3 w-3 text-[var(--yes-color)]"
                          strokeWidth={1.6}
                        />
                        No Liquidation
                      </Badge>
                    )}
                    {market.maxLossCapped && <Badge variant="default">Max Loss = Collateral</Badge>}
                    {market.communityMeta && (
                      <Badge variant="volt">
                        LP ${market.communityMeta.seededLiquidityUsd.toFixed(0)} · Auto-Sunset {market.communityMeta.sunsetAfterHours}h
                      </Badge>
                    )}
                    <Badge variant="default">
                      <Scale className="h-3 w-3" strokeWidth={1.6} />
                      {market.disputeWindowHours}h Dispute
                    </Badge>
                  </div>

                  {market.communityMeta && activeWallet === market.communityMeta.creatorWallet && (
                    <button
                      type="button"
                      onClick={() => void handleDelistCommunity(market.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--no-color)] hover:underline cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delist &amp; Reclaim ${market.communityMeta.seededLiquidityUsd.toFixed(0)} LP
                    </button>
                  )}

                  {/* Historical Catalyst Reactions (Earnings / Protocol Events) */}
                  {market.catalystMeta?.historicalReactions && (
                    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/70 p-2.5 space-y-1.5 text-[11px] tabular-nums">
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[var(--text-secondary)]">
                        <span>
                          Hist. Avg Move:{" "}
                          <strong className="font-mono text-[var(--text-primary)]">
                            ±{market.catalystMeta.historicalReactions.avgAbsMovePct.toFixed(1)}%
                          </strong>
                        </span>
                        <span>
                          Moved Up:{" "}
                          <strong className="font-mono text-[var(--yes-color)]">
                            {market.catalystMeta.historicalReactions.movedUpCount}/
                            {market.catalystMeta.historicalReactions.sampleSize}
                          </strong>
                        </span>
                      </div>
                      <div className="flex items-end gap-1 h-5">
                        {market.catalystMeta.historicalReactions.recentMovesPct.map((mv, i) => {
                          const h = Math.max(20, Math.min(100, Math.abs(mv) * 4.5));
                          return (
                            <div
                              key={i}
                              title={`Past catalyst #${i + 1}: ${mv >= 0 ? "+" : ""}${mv}%`}
                              className="flex-1 rounded-xs"
                              style={{
                                height: `${h}%`,
                                background:
                                  mv >= 0 ? "var(--yes-color)" : "var(--no-color)",
                                opacity: 0.85,
                              }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Probability Bar */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex justify-between font-mono text-xs font-medium tabular-nums">
                      <span className="text-[var(--yes-color)]">YES {yesPct}¢</span>
                      <span className="text-[var(--no-color)]">NO {noPct}¢</span>
                    </div>
                    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="bg-[var(--yes-color)]"
                        style={{ width: `${yesPct}%` }}
                        aria-hidden="true"
                      />
                      <div
                        className="bg-[var(--no-color)]"
                        style={{ width: `${noPct}%` }}
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                </div>

                {/* Actions & Expandable Resolution / Dispute Rules */}
                <div className="space-y-3 border-t border-[var(--border-hairline)] pt-3">
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      fullWidth
                      onClick={() => setTradeTarget({ market, side: "YES" })}
                      className="border-[var(--yes-color)]/30 bg-[var(--yes-bg)] text-[var(--yes-color)] hover:border-[var(--yes-color)]/60 font-mono"
                    >
                      Buy YES · {yesPct}¢
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      fullWidth
                      onClick={() => setTradeTarget({ market, side: "NO" })}
                      className="border-[var(--no-color)]/30 bg-[var(--no-bg)] text-[var(--no-color)] hover:border-[var(--no-color)]/60 font-mono"
                    >
                      Buy NO · {noPct}¢
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                    <span>Auto-USDC · {market.disputeWindowHours}h Dispute</span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setInspectMarket(market)}
                        className="inline-flex items-center gap-1 font-sans font-medium text-[var(--volt-text-accent)] hover:underline cursor-pointer"
                      >
                        <BarChart3 className="h-3.5 w-3.5" strokeWidth={1.6} />
                        Chart &amp; Book
                      </button>
                      <button
                        type="button"
                        aria-expanded={rulesOpen}
                        onClick={() => setExpandedRulesId(rulesOpen ? null : market.id)}
                        className="inline-flex items-center gap-1 font-sans font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                      >
                        Rules
                        {rulesOpen ? (
                          <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.6} />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.6} />
                        )}
                      </button>
                    </div>
                  </div>

                  {rulesOpen && (
                    <div className="space-y-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      {/* 5-Stage Settlement Stepper */}
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                          5-Stage Settlement &amp; SHA-256 Proof Pipeline
                        </div>
                        <div className="grid grid-cols-5 gap-1 text-center font-mono text-[9px]">
                          {["1.Open", "2.Lock", "3.Prop", "4.24h", "5.Paid"].map((step, idx) => {
                            const activeIdx =
                              market.status === "OPEN"
                                ? 0
                                : market.status === "DISPUTE_WINDOW"
                                ? 3
                                : 4;
                            const done = idx <= activeIdx;
                            return (
                              <div
                                key={step}
                                className={[
                                  "rounded px-1 py-1 border",
                                  done
                                    ? "border-[var(--volt-text-accent)]/50 bg-[var(--volt-bg-subtle)] text-[var(--volt-text-accent)]"
                                    : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)]",
                                ].join(" ")}
                              >
                                {step}
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <span className="font-medium text-[var(--text-primary)]">
                          Resolution Source:{" "}
                        </span>
                        {market.resolutionSource}
                      </div>
                      <div className="flex items-start gap-1.5">
                        <CalendarClock
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-sage)]"
                          strokeWidth={1.6}
                        />
                        <span>
                          <strong className="text-[var(--text-primary)]">Resolution Time:</strong>{" "}
                          {formatUtcDate(market.resolutionTime)} ({market.disputeWindowHours}h
                          dispute window)
                        </span>
                      </div>
                      <div>
                        <span className="font-medium text-[var(--text-primary)]">
                          Invalid Refund Rule:{" "}
                        </span>
                        {market.invalidRefundRule}
                      </div>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Interactive Chart & pm-AMM Orderbook Modal for IPO, Hackathon & Catalyst Markets */}
      <Modal
        open={Boolean(inspectMarket)}
        onClose={() => setInspectMarket(null)}
        title={inspectMarket?.title || "Market Chart & Orderbook"}
        subtitle={
          inspectMarket
            ? `${inspectMarket.category} · ${inspectMarket.ticker} · Zero-Liquidation Auto-USDC`
            : undefined
        }
        icon={<BarChart3 className="h-4 w-4 text-[var(--volt-text-accent)]" strokeWidth={1.6} />}
      >
        {inspectMarket &&
          (() => {
            const pts = buildCatalogProbSeries(inspectMarket);
            const ob = buildCatalogOrderbook(inspectMarket.yesPrice);
            const maxDepth = Math.max(
              ...ob.asks.map((a) => a.shares),
              ...ob.bids.map((b) => b.shares),
              1
            );
            const w = 440;
            const h = 140;
            const polyPoints = pts
              .map((p, idx) => {
                const x = (idx / (pts.length - 1)) * w;
                const y = h - p * (h - 16) - 8;
                return `${x.toFixed(1)},${y.toFixed(1)}`;
              })
              .join(" ");
            const areaPoints = `0,${h} ${polyPoints} ${w},${h}`;

            return (
              <div className="space-y-4 text-xs">
                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
                    <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                      YES Implied Probability Curve
                    </span>
                    <div className="flex items-center gap-2 font-mono">
                      <Badge variant="yes">YES {Math.round(inspectMarket.yesPrice * 100)}¢</Badge>
                      <Badge variant="no">NO {Math.round(inspectMarket.noPrice * 100)}¢</Badge>
                    </div>
                  </div>
                  <svg
                    viewBox={`0 0 ${w} ${h}`}
                    className="w-full h-36 overflow-visible"
                    role="img"
                    aria-label={`${inspectMarket.ticker} YES probability chart`}
                  >
                    <defs>
                      <linearGradient id="catProbGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#34D399" stopOpacity="0.28" />
                        <stop offset="100%" stopColor="#34D399" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    {[0.25, 0.5, 0.75].map((lvl) => {
                      const y = h - lvl * (h - 16) - 8;
                      return (
                        <line
                          key={lvl}
                          x1={0}
                          x2={w}
                          y1={y}
                          y2={y}
                          stroke="var(--border-hairline)"
                          strokeDasharray="3 3"
                        />
                      );
                    })}
                    <polygon points={areaPoints} fill="url(#catProbGrad)" />
                    <polyline
                      points={polyPoints}
                      fill="none"
                      stroke="#34D399"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>

                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                      pm-AMM + 0% Maker CLOB Orderbook
                    </span>
                    <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                      Spread 2¢
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 font-mono text-[11px] tabular-nums">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10px] uppercase text-[var(--yes-color)]">
                        <span>YES Bids</span>
                        <span>Shares</span>
                      </div>
                      {ob.bids.map((b, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => {
                            const m = inspectMarket;
                            setInspectMarket(null);
                            setTradeTarget({ market: m, side: "YES" });
                          }}
                          className="relative flex w-full items-center justify-between overflow-hidden rounded bg-[var(--bg-surface)] px-2 py-1 hover:border-[var(--yes-color)]/50 border border-transparent cursor-pointer"
                        >
                          <span
                            className="pointer-events-none absolute inset-y-0 left-0 bg-[var(--yes-bg)]"
                            style={{ width: `${(b.shares / maxDepth) * 100}%` }}
                          />
                          <span className="relative text-[var(--yes-color)]">
                            {Math.round(b.price * 100)}¢
                          </span>
                          <span className="relative text-[var(--text-primary)]">{b.shares}</span>
                        </button>
                      ))}
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10px] uppercase text-[var(--no-color)]">
                        <span>YES Asks</span>
                        <span>Shares</span>
                      </div>
                      {ob.asks.map((a, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => {
                            const m = inspectMarket;
                            setInspectMarket(null);
                            setTradeTarget({ market: m, side: "NO" });
                          }}
                          className="relative flex w-full items-center justify-between overflow-hidden rounded bg-[var(--bg-surface)] px-2 py-1 hover:border-[var(--no-color)]/50 border border-transparent cursor-pointer"
                        >
                          <span
                            className="pointer-events-none absolute inset-y-0 right-0 bg-[var(--no-bg)]"
                            style={{ width: `${(a.shares / maxDepth) * 100}%` }}
                          />
                          <span className="relative text-[var(--no-color)]">
                            {Math.round(a.price * 100)}¢
                          </span>
                          <span className="relative text-[var(--text-primary)]">{a.shares}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="yes"
                    size="md"
                    fullWidth
                    onClick={() => {
                      const m = inspectMarket;
                      setInspectMarket(null);
                      setTradeTarget({ market: m, side: "YES" });
                    }}
                  >
                    Trade YES · {Math.round(inspectMarket.yesPrice * 100)}¢
                  </Button>
                  <Button
                    variant="no"
                    size="md"
                    fullWidth
                    onClick={() => {
                      const m = inspectMarket;
                      setInspectMarket(null);
                      setTradeTarget({ market: m, side: "NO" });
                    }}
                  >
                    Trade NO · {Math.round(inspectMarket.noPrice * 100)}¢
                  </Button>
                </div>
              </div>
            );
          })()}
      </Modal>

      {/* Zero-Liquidation Max-Loss Order Modal */}
      <Modal
        open={Boolean(tradeTarget)}
        onClose={() => setTradeTarget(null)}
        title={tradeTarget?.market.title || ""}
        subtitle="Zero-liquidation max-loss contract · Auto-settles in USDC"
        icon={<ShieldCheck className="h-4 w-4 text-[var(--yes-color)]" strokeWidth={1.6} />}
      >
        {tradeTarget && (
          <form onSubmit={handleOpenPosition} className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {(["YES", "NO"] as const).map((side) => {
                const selected = tradeTarget.side === side;
                const price =
                  side === "YES" ? tradeTarget.market.yesPrice : tradeTarget.market.noPrice;
                return (
                  <button
                    key={side}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setTradeTarget({ ...tradeTarget, side })}
                    className={[
                      "rounded-lg border px-3 py-2.5 font-mono text-xs font-medium transition-colors cursor-pointer tabular-nums",
                      selected
                        ? side === "YES"
                          ? "border-[var(--yes-color)] bg-[var(--yes-bg)] text-[var(--yes-color)]"
                          : "border-[var(--no-color)] bg-[var(--no-bg)] text-[var(--no-color)]"
                        : "border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]",
                    ].join(" ")}
                  >
                    {side} · {Math.round(price * 100)}¢
                  </button>
                );
              })}
            </div>

            <Input
              id="v2-catalyst-collateral"
              label="Collateral (USDC · Strictly Capped Max Loss)"
              type="number"
              min={1}
              max={50000}
              step="1"
              mono
              prefix="$"
              suffix="USDC"
              value={collateralInput}
              onChange={(e) => setCollateralInput(e.target.value)}
              error={collateralError}
            />

            {(() => {
              const col = Math.max(0, Number(collateralInput) || 0);
              const px =
                tradeTarget.side === "YES"
                  ? tradeTarget.market.yesPrice
                  : tradeTarget.market.noPrice;
              const estShares = px > 0 ? col / px : 0;
              return (
                <div className="space-y-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5 text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">Max Loss (Gap-Protected)</span>
                    <span className="font-mono font-medium text-[var(--text-primary)]">
                      ${col.toFixed(2)} USDC
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">
                      Est. Payout if {tradeTarget.side}
                    </span>
                    <span className="font-mono font-medium text-[var(--yes-color)]">
                      ${estShares.toFixed(2)} USDC
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">Liquidation Price</span>
                    <Badge variant="yes">None (Zero-Liq)</Badge>
                  </div>
                </div>
              );
            })()}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              loading={submitting}
              disabled={Boolean(collateralError)}
            >
              {submitting
                ? "Submitting Order..."
                : `Confirm ${tradeTarget.side} Order ($${Number(collateralInput || 0).toFixed(2)})`}
            </Button>
          </form>
        )}
      </Modal>

      {/* Active User Catalyst Positions Strip */}
      {myPositions.length > 0 && (
        <Card padding="md" className="space-y-3">
          <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
            <CheckCircle2 className="h-3.5 w-3.5 text-[var(--yes-color)]" strokeWidth={1.6} />
            Your Active Max-Loss Event Positions ({myPositions.length})
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {myPositions.slice(0, 6).map((pos) => {
              const mult =
                pos.collateralUsd > 0 ? pos.maxPayoutUsd / pos.collateralUsd : 1;
              return (
                <div
                  key={pos.id}
                  className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-xs tabular-nums space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-medium text-[var(--text-primary)]">
                      {pos.ticker} ·{" "}
                      <span
                        className={
                          pos.side === "YES"
                            ? "text-[var(--yes-color)]"
                            : "text-[var(--no-color)]"
                        }
                      >
                        {pos.side}
                      </span>
                    </span>
                    <Badge variant="sage">ZERO-LIQ</Badge>
                  </div>
                  <div className="flex justify-between font-mono text-[11px] text-[var(--text-secondary)]">
                    <span>Max Loss ${pos.maxLossUsd.toFixed(2)}</span>
                    <span className="text-[var(--yes-color)]">
                      Payout ${pos.maxPayoutUsd.toFixed(2)}
                    </span>
                  </div>
                  <div className="pt-0.5 flex justify-end">
                    <Button
                      variant="secondary"
                      size="sm"
                      fullWidth
                      onClick={() =>
                        setFlexData({
                          title: pos.marketTitle,
                          subtitle: `${pos.ticker} · Zero-Liquidation Catalyst Contract`,
                          badgeText: `${pos.side} · ZERO-LIQ`,
                          side: pos.side,
                          headlineValue: `${mult.toFixed(2)}x`,
                          headlinePositive: true,
                          subMetricLeftLabel: "Capped Max Loss",
                          subMetricLeftValue: `$${pos.maxLossUsd.toFixed(2)} USDC`,
                          subMetricRightLabel: "Target Payout",
                          subMetricRightValue: `$${pos.maxPayoutUsd.toFixed(2)} USDC`,
                        })
                      }
                    >
                      <Share2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                      Share Flex
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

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
    </section>
  );
}
