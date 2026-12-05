"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Scale,
  ShieldCheck,
  Sparkles,
  Trophy,
  Zap,
} from "lucide-react";
import { BACKEND_URL, useVolt } from "@/context/VoltContext";
import {
  CatalogMarket,
  CatalogMarketCategory,
  CatalystPosition,
} from "@/lib/types";

type FilterTab = "ALL" | CatalogMarketCategory;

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

export function NewMarketsSection() {
  const { authedPost, activeWallet, showToast } = useVolt();
  const [markets, setMarkets] = useState<CatalogMarket[]>(FALLBACK_CATALOG_MARKETS);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<FilterTab>("ALL");
  const [expandedRulesId, setExpandedRulesId] = useState<string | null>(null);
  const [tradeTarget, setTradeTarget] = useState<{
    market: CatalogMarket;
    side: "YES" | "NO";
  } | null>(null);
  const [collateralInput, setCollateralInput] = useState("100");
  const [submitting, setSubmitting] = useState(false);
  const [myPositions, setMyPositions] = useState<CatalystPosition[]>([]);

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
    if (activeTab === "ALL") return markets;
    return markets.filter((m) => m.category === activeTab);
  }, [markets, activeTab]);

  const handleOpenPosition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tradeTarget) return;
    const collateralUsd = Number(collateralInput);
    if (!Number.isFinite(collateralUsd) || collateralUsd < 1 || collateralUsd > 50_000) {
      showToast("err", "Collateral must be between $1 and $50,000 USDC.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await authedPost<{ position?: CatalystPosition }>("/api/v2/catalyst/open", {
        marketId: tradeTarget.market.id,
        side: tradeTarget.side,
        collateralUsd,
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

  const tabs: Array<{ id: FilterTab; label: string; icon: React.ReactNode }> = [
    { id: "ALL", label: "All Markets", icon: <Sparkles className="h-3.5 w-3.5" /> },
    { id: "IPO", label: "IPO Markets", icon: <Building2 className="h-3.5 w-3.5" /> },
    { id: "HACKATHON", label: "Hackathon", icon: <Trophy className="h-3.5 w-3.5" /> },
    { id: "CATALYST", label: "Max-Loss Catalysts", icon: <Zap className="h-3.5 w-3.5" /> },
  ];

  const categoryBadgeStyle = (cat: CatalogMarketCategory) => {
    if (cat === "IPO") {
      return {
        bg: "var(--volt-soft)",
        color: "var(--volt-text-accent)",
        border: "var(--volt-border)",
        label: "IPO",
      };
    }
    if (cat === "HACKATHON") {
      return {
        bg: "var(--yes-soft)",
        color: "var(--yes-color)",
        border: "rgba(22, 199, 132, 0.35)",
        label: "HACKATHON",
      };
    }
    return {
      bg: "var(--bg-elevated)",
      color: "var(--text-primary)",
      border: "var(--border-strong)",
      label: "ZERO-LIQ CATALYST",
    };
  };

  return (
    <section aria-label="Event, IPO, Hackathon, and Max-Loss Catalyst Markets" className="space-y-6">
      {/* Header & Filter Bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full border border-[var(--volt-border)] bg-[var(--volt-soft)] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[var(--volt-text-accent)]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Zero-Liquidation · Explicit Dispute &amp; Refund Rules
          </div>
          <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
            IPO, Hackathon &amp; Max-Loss Catalyst Markets
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Every contract publishes its primary resolution oracle, 24h dispute window, and 100% invalid-market USDC refund rule upfront.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Filter event markets by category"
          className="flex flex-wrap gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-1"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--volt)] ${
                  active
                    ? "bg-[var(--volt)] text-[var(--volt-ink)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Market Grid */}
      {loading && filteredMarkets.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="volt-card h-64 animate-pulse p-5"
              aria-busy="true"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredMarkets.map((market) => {
            const badge = categoryBadgeStyle(market.category);
            const rulesOpen = expandedRulesId === market.id;
            const yesPct = Math.round(market.yesPrice * 100);
            const noPct = Math.round(market.noPrice * 100);

            return (
              <article
                key={market.id}
                className="volt-card-hover flex flex-col justify-between p-5"
              >
                <div>
                  {/* Top Row: Category + Ticker + Zero-Liq badge */}
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span
                      className="inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                      style={{
                        backgroundColor: badge.bg,
                        color: badge.color,
                        borderColor: badge.border,
                      }}
                    >
                      {badge.label}
                    </span>
                    <span className="font-mono text-xs font-semibold text-[var(--text-muted)]">
                      {market.ticker}
                    </span>
                  </div>

                  {/* Title & Subtitle */}
                  <h3 className="text-base font-bold leading-snug text-[var(--text-primary)]">
                    {market.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {market.subtitle}
                  </p>

                  {/* Catalyst / Protection Pills */}
                  <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                    {market.zeroLiquidation && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-elevated)] px-2 py-0.5 font-medium text-[var(--text-secondary)]">
                        <ShieldCheck className="h-3 w-3 text-[var(--yes-color)]" />
                        No Liquidation
                      </span>
                    )}
                    {market.maxLossCapped && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-elevated)] px-2 py-0.5 font-medium text-[var(--text-secondary)]">
                        Max Loss = Collateral
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-elevated)] px-2 py-0.5 font-medium text-[var(--text-secondary)]">
                      <Scale className="h-3 w-3" />
                      {market.disputeWindowHours}h Dispute
                    </span>
                  </div>

                  {/* Probability Bar */}
                  <div className="mt-4">
                    <div className="mb-1 flex justify-between text-xs font-semibold">
                      <span className="text-[var(--yes-color)]">YES {yesPct}¢</span>
                      <span className="text-[var(--no-color)]">NO {noPct}¢</span>
                    </div>
                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                      <div
                        style={{ width: `${yesPct}%`, backgroundColor: "var(--yes-color)" }}
                        aria-hidden="true"
                      />
                      <div
                        style={{ width: `${noPct}%`, backgroundColor: "var(--no-color)" }}
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                </div>

                {/* Action Buttons & Metadata Footer */}
                <div className="mt-4 space-y-3 border-t border-[var(--border-color)] pt-3">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setTradeTarget({ market, side: "YES" })}
                      className="rounded-xl border border-[rgba(22,199,132,0.35)] bg-[var(--yes-soft)] px-3 py-2 text-xs font-bold text-[var(--yes-color)] transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--volt)]"
                    >
                      Buy YES · {yesPct}¢
                    </button>
                    <button
                      type="button"
                      onClick={() => setTradeTarget({ market, side: "NO" })}
                      className="rounded-xl border border-[rgba(234,57,67,0.35)] bg-[var(--no-soft)] px-3 py-2 text-xs font-bold text-[var(--no-color)] transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--volt)]"
                    >
                      Buy NO · {noPct}¢
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                    <span>Vol {formatUsdCompact(market.volumeUsd)}</span>
                    <span>Liq {formatUsdCompact(market.liquidityUsd)}</span>
                    <button
                      type="button"
                      aria-expanded={rulesOpen}
                      onClick={() => setExpandedRulesId(rulesOpen ? null : market.id)}
                      className="inline-flex items-center gap-1 font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--volt)]"
                    >
                      Rules
                      {rulesOpen ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  {rulesOpen && (
                    <div className="space-y-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      <div>
                        <span className="font-semibold text-[var(--text-primary)]">
                          Resolution Source:{" "}
                        </span>
                        {market.resolutionSource}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <CalendarClock className="h-3.5 w-3.5 shrink-0 text-[var(--volt-text-accent)]" />
                        <span>
                          <strong className="text-[var(--text-primary)]">Resolution Time:</strong>{" "}
                          {formatUtcDate(market.resolutionTime)} ({market.disputeWindowHours}h dispute window)
                        </span>
                      </div>
                      <div>
                        <span className="font-semibold text-[var(--text-primary)]">
                          Invalid Refund Rule:{" "}
                        </span>
                        {market.invalidRefundRule}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Inline Max-Loss Order Ticket */}
      {tradeTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Open ${tradeTarget.side} position on ${tradeTarget.market.title}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handleOpenPosition}
            className="volt-card w-full max-w-md space-y-4 p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--volt-text-accent)]">
                  Zero-Liquidation Max-Loss Order
                </span>
                <h3 className="mt-0.5 text-base font-bold text-[var(--text-primary)]">
                  {tradeTarget.market.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setTradeTarget(null)}
                aria-label="Close order modal"
                className="rounded-lg px-2 py-1 text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(["YES", "NO"] as const).map((side) => {
                const selected = tradeTarget.side === side;
                const price =
                  side === "YES" ? tradeTarget.market.yesPrice : tradeTarget.market.noPrice;
                return (
                  <button
                    key={side}
                    type="button"
                    onClick={() => setTradeTarget({ ...tradeTarget, side })}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      selected
                        ? side === "YES"
                          ? "border-[var(--yes-color)] bg-[var(--yes-soft)] text-[var(--yes-color)]"
                          : "border-[var(--no-color)] bg-[var(--no-soft)] text-[var(--no-color)]"
                        : "border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {side} · {Math.round(price * 100)}¢
                  </button>
                );
              })}
            </div>

            <div>
              <label
                htmlFor="v2-catalyst-collateral"
                className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Collateral (USDC · Strictly Capped Max Loss)
              </label>
              <input
                id="v2-catalyst-collateral"
                type="number"
                min={1}
                max={50000}
                step="1"
                value={collateralInput}
                onChange={(e) => setCollateralInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 py-2.5 font-mono text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--volt)] focus:outline-none"
              />
            </div>

            {(() => {
              const col = Math.max(0, Number(collateralInput) || 0);
              const px =
                tradeTarget.side === "YES"
                  ? tradeTarget.market.yesPrice
                  : tradeTarget.market.noPrice;
              const estShares = px > 0 ? col / px : 0;
              return (
                <div className="space-y-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">Max Loss (Gap-Protected)</span>
                    <span className="font-mono font-bold text-[var(--text-primary)]">
                      ${col.toFixed(2)} USDC
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">Est. Payout if {tradeTarget.side}</span>
                    <span className="font-mono font-bold text-[var(--yes-color)]">
                      ${estShares.toFixed(2)} USDC
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">Liquidation Price</span>
                    <span className="font-semibold text-[var(--volt-text-accent)]">
                      None (Zero-Liquidation)
                    </span>
                  </div>
                </div>
              );
            })()}

            <button
              type="submit"
              disabled={submitting}
              className="volt-btn w-full py-2.5 text-sm disabled:opacity-60"
            >
              {submitting
                ? "Submitting Order..."
                : `Confirm ${tradeTarget.side} Order ($${Number(collateralInput || 0).toFixed(2)})`}
            </button>
          </form>
        </div>
      )}

      {/* Active User Catalyst Positions Strip */}
      {myPositions.length > 0 && (
        <div className="volt-card p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            <CheckCircle2 className="h-4 w-4 text-[var(--yes-color)]" />
            Your Active Max-Loss Event Positions ({myPositions.length})
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {myPositions.slice(0, 6).map((pos) => (
              <div
                key={pos.id}
                className="volt-surface-elevated rounded-xl p-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[var(--text-primary)]">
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
                  <span className="rounded bg-[var(--volt-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--volt-text-accent)]">
                    ZERO-LIQ
                  </span>
                </div>
                <div className="mt-1.5 flex justify-between text-[var(--text-secondary)]">
                  <span>Max Loss: ${pos.maxLossUsd.toFixed(2)}</span>
                  <span className="font-semibold text-[var(--yes-color)]">
                    Max Payout: ${pos.maxPayoutUsd.toFixed(2)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
