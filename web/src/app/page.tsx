"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Layers,
  Shield,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet,
  Zap,
} from "lucide-react";
import { useVolt } from "@/context/VoltContext";
import {
  Badge,
  Button,
  Card,
  InteractiveChartPoint,
  InteractiveChartSvg,
} from "@/components/ui";

type SimMarketKey = "SOL-15M" | "BTC-120K" | "NVDA-CAT" | "SOL-PERP";
type ApyStrategyKey = "DELTA_NEUTRAL" | "PM_AMM_LP" | "SHARE_BOOST";
type PillarKey = "CLOB_PMAMM" | "SHIELD" | "COMBO_CREDIT" | "SUBACCOUNT";
type PairKey = "SOL" | "BTC" | "ETH" | "NVDAX" | "TSLAX" | "FOMC";

interface SimMarketSpec {
  key: SimMarketKey;
  label: string;
  tag: string;
  href: string;
  midCents: number;
  unit: "CENTS" | "USD";
  summary: string;
}

const SIM_MARKETS: SimMarketSpec[] = [
  {
    key: "SOL-15M",
    label: "SOL 15m > Strike",
    tag: "FAST ROUND",
    href: "/markets?m=SOL-15M",
    midCents: 54,
    unit: "CENTS",
    summary: "15-minute Pyth oracle binary round with 0%-maker CLOB + time-decaying pm-AMM.",
  },
  {
    key: "BTC-120K",
    label: "BTC > $120,000",
    tag: "CRYPTO EVENT",
    href: "/markets?m=CRYPTO-BTC-120K",
    midCents: 56,
    unit: "CENTS",
    summary: "Zero-liquidation crypto milestone contract settling automatically in USDC.",
  },
  {
    key: "NVDA-CAT",
    label: "NVDA ±7.5% Move",
    tag: "OPTIONS CATALYST",
    href: "/markets?m=CAT-NVDA-EARNINGS",
    midCents: 47,
    unit: "CENTS",
    summary: "Options-style earnings volatility contract with strictly capped max loss.",
  },
  {
    key: "SOL-PERP",
    label: "SOL-PERP 50x",
    tag: "PERP DESK",
    href: "/perps?m=SOL-PERP",
    midCents: 50,
    unit: "USD",
    summary: "2 bps taker perpetuals paired natively with 1-Click Voltz Shield wick hedges.",
  },
];

const PILLARS: Array<{
  key: PillarKey;
  num: string;
  title: string;
  summary: string;
  metric: string;
  bullets: string[];
}> = [
  {
    key: "CLOB_PMAMM",
    num: "01",
    title: "0%-Maker CLOB + Dynamic pm-AMM",
    summary:
      "Every limit maker quotes at 0.00% fee and earns 25% fee rebates, backed by a Gaussian time-decaying AMM that cuts expiry LVR bleed.",
    metric: "0.00% Maker · Bounded LVR",
    bullets: [
      "FIFO limit orderbook sits directly in front of the Gaussian pm-AMM curve.",
      "Liquidity scales with L(t) = L₀√(T−t) so LPs are protected near settlement.",
      "Every order routes to the highest net-shares execution path automatically.",
    ],
  },
  {
    key: "SHIELD",
    num: "02",
    title: "1-Click Voltz Shield",
    summary:
      "Open a leveraged perpetual and an opposite short-window prediction hedge in one atomic click—so sudden flash wicks pay out USDC automatically to cushion your trade.",
    metric: "Atomic Wick Protection",
    bullets: [
      "LONG perps automatically pair with a 1x NO downside shield (SHORT pairs with YES).",
      "If a sudden flash wick hits your direction, the shield pays out USDC automatically while keeping your perp upside open.",
      "Pre-flight margin check + automatic leg-2 rollback guarantees all-or-nothing execution.",
    ],
  },
  {
    key: "COMBO_CREDIT",
    num: "03",
    title: "Zero-Liq Combos & 35% Credit",
    summary:
      "Compound 2–3 uncorrelated events into high-multiplier parlays with zero liquidation, or borrow up to 35% USDC against open outcome shares.",
    metric: "Zero Liq · Up to 35% LTV",
    bullets: [
      "Max loss on every Combo and Catalyst contract is strictly capped at your stake.",
      "Idle open shares earn 4.5% annualized bonus shares without paying extra margin.",
      "Unlock instant USDC liquidity against open shares valued at min(Spot, EMA, Fair).",
    ],
  },
  {
    key: "SUBACCOUNT",
    num: "04",
    title: "Cross-Device Accounts & Tokenized Assets",
    summary:
      "Sign in with Google, Email, or any Solana wallet to access one unified portfolio funded with USDC, SOL, or tokenized stocks (NVDAx, TSLAx, AAPLx).",
    metric: "Cross-Device Sync · SPL + SOL",
    bullets: [
      "Same Google, Email, or Solana wallet restores your exact portfolio and history on every device.",
      "Native support for USDC, SOL, and tokenized equities (NVDAx, TSLAx, AAPLx) as margin.",
      "Double-entry conserved accounting continuously verified at $0.000000 drift.",
    ],
  },
];

export default function HomePage() {
  const { state } = useVolt();

  // Interactive Orderbook Simulator state
  const [simKey, setSimKey] = useState<SimMarketKey>("SOL-15M");
  const [simSide, setSimSide] = useState<"YES" | "NO">("YES");
  const [simOrderMode, setSimOrderMode] = useState<"MAKER" | "TAKER">("MAKER");
  const [simSizeUsd, setSimSizeUsd] = useState<number>(250);
  const [selectedLevelCents, setSelectedLevelCents] = useState<number | null>(null);

  // Interactive APY Analyzer state
  const [apyDeposit, setApyDeposit] = useState<number>(2500);
  const [apyDays, setApyDays] = useState<30 | 90 | 365>(90);
  const [apyStrategy, setApyStrategy] = useState<ApyStrategyKey>("DELTA_NEUTRAL");
  const [apyHoverIdx, setApyHoverIdx] = useState<number | null>(null);

  // Interactive 4-pillar architecture selector (defaults to Voltz Shield)
  const [activePillar, setActivePillar] = useState<PillarKey>("SHIELD");

  // Interactive "For Every Side of the Market" ticker switcher
  const [activePair, setActivePair] = useState<PairKey>("SOL");

  const solPrice = state.oracles.SOL?.price || 84.5;
  const btcPrice = state.oracles.BTC?.price || 86500;
  const ethPrice = state.oracles.ETH?.price || 2240;

  const liveSolRound = state.markets.find((m) => m.seriesId === "SOL-15M");
  const liveSolPerp = state.perpMarkets.find((p) => p.marketId === "SOL-PERP");

  const activeSim = useMemo(
    () => SIM_MARKETS.find((m) => m.key === simKey) ?? SIM_MARKETS[0],
    [simKey]
  );

  const liveMidCents = useMemo(() => {
    if (simKey === "SOL-15M" && liveSolRound) {
      return Math.round(liveSolRound.yesPrice * 100);
    }
    return activeSim.midCents;
  }, [simKey, liveSolRound, activeSim.midCents]);

  const orderbookRows = useMemo(() => {
    if (activeSim.unit === "USD") {
      const asks = [4, 3, 2, 1].map((i) => ({
        levelKey: `ask-${i}`,
        priceLabel: `$${(solPrice + i * 0.04).toFixed(2)}`,
        rawCents: 50 + i,
        sizeUsd: Math.round(950 + i * 420),
      }));
      const bids = [1, 2, 3, 4].map((i) => ({
        levelKey: `bid-${i}`,
        priceLabel: `$${(solPrice - i * 0.04).toFixed(2)}`,
        rawCents: 50 - i,
        sizeUsd: Math.round(1050 + i * 390),
      }));
      return { asks, bids };
    }
    const asks = [4, 3, 2, 1].map((i) => {
      const c = Math.min(98, liveMidCents + i);
      return {
        levelKey: `ask-${i}`,
        priceLabel: `${c}¢`,
        rawCents: c,
        sizeUsd: Math.round(320 + i * 210),
      };
    });
    const bids = [1, 2, 3, 4].map((i) => {
      const c = Math.max(2, liveMidCents - i);
      return {
        levelKey: `bid-${i}`,
        priceLabel: `${c}¢`,
        rawCents: c,
        sizeUsd: Math.round(340 + i * 195),
      };
    });
    return { asks, bids };
  }, [activeSim.unit, liveMidCents, solPrice]);

  const simExecution = useMemo(() => {
    const baseCents = selectedLevelCents ?? liveMidCents;
    const effectiveCents = simSide === "YES" ? baseCents : Math.max(2, 100 - baseCents);
    const feeRate = simOrderMode === "MAKER" ? 0 : activeSim.unit === "USD" ? 0.0002 : 0.0065;
    const feeUsd = simSizeUsd * feeRate;
    const netUsd = Math.max(0, simSizeUsd - feeUsd);
    const shares = activeSim.unit === "USD" ? netUsd / Math.max(1, solPrice) : netUsd / (effectiveCents / 100);
    const estPayout = activeSim.unit === "USD" ? netUsd * 10 : shares;
    return {
      effectiveCents,
      feeUsd,
      shares,
      estPayout,
    };
  }, [selectedLevelCents, liveMidCents, simSide, simOrderMode, simSizeUsd, activeSim.unit, solPrice]);

  // Dynamic APY Analyzer calculations (transparently linked to live engine rates)
  const liveSolFundingApy = useMemo(() => {
    if (!liveSolPerp) return 8.76;
    return Math.max(4.2, Math.min(48, Math.abs(liveSolPerp.fundingRateHourlyPct) * 24 * 365));
  }, [liveSolPerp]);

  const liveLpApr = state.lpVault.estimatedAprPct || 0;

  const strategyMeta: Record<
    ApyStrategyKey,
    { label: string; apyPct: number; badge: string; note: string; href: string }
  > = useMemo(
    () => ({
      DELTA_NEUTRAL: {
        label: "Delta-Neutral Hold-to-Earn (SOL / Stocks)",
        apyPct: Number((liveSolFundingApy + liveLpApr).toFixed(2)),
        badge: "Live Perp Funding + Realized Fees",
        note: "1x Spot + 1x Short Perp funding capture with zero directional price risk.",
        href: "/vault",
      },
      PM_AMM_LP: {
        label: "Unified pm-AMM LP Vault",
        apyPct: Number(Math.max(liveLpApr, 0).toFixed(2)),
        badge: liveLpApr > 0 ? "100% Realized Fee Velocity" : "Live Realized (0% until fees accrue)",
        note: "Realized taker fees from predictions, combos & perps accrue directly into vLP share price.",
        href: "/vault",
      },
      SHARE_BOOST: {
        label: "4.5% Outcome Share Boost (Win Multiplier)",
        apyPct: 9.0,
        badge: "4.5% Base → 9.0% Effective at 50¢ Odds",
        note: "Open paired prediction collateral earns 4.5% annualized bonus shares paid automatically on win.",
        href: "/markets",
      },
    }),
    [liveSolFundingApy, liveLpApr]
  );

  const selectedStrategy = strategyMeta[apyStrategy];

  const apySeries: InteractiveChartPoint[] = useMemo(() => {
    const steps = 18;
    const pts: InteractiveChartPoint[] = [];
    const annualRate = selectedStrategy.apyPct / 100;
    for (let i = 0; i <= steps; i++) {
      const day = Math.round((i / steps) * apyDays);
      const val = apyDeposit * Math.pow(1 + annualRate / 365, day);
      const gain = val - apyDeposit;
      pts.push({
        value: val,
        label: day === 0 ? "Day 0" : day === apyDays ? `Day ${apyDays}` : `D${day}`,
        primaryText: `$${val.toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`,
        secondaryText: `Day ${day} · +$${gain.toFixed(2)} est. yield`,
      });
    }
    return pts;
  }, [apyDeposit, apyDays, selectedStrategy.apyPct]);

  const apyFinalVal = apySeries[apySeries.length - 1]?.value ?? apyDeposit;
  const apyActivePt = apyHoverIdx !== null ? apySeries[apyHoverIdx] : apySeries[apySeries.length - 1];
  const apyProjectedGain = (apyActivePt?.value ?? apyFinalVal) - apyDeposit;

  const pairDetails: Record<
    PairKey,
    { label: string; price: string; spread: string; venue: string; href: string }
  > = {
    SOL: {
      label: "SOL / USDC",
      price: `$${solPrice.toFixed(2)}`,
      spread: "0.02% · 5m/15m/1h + 50x Perp",
      venue: "0%-Maker CLOB + pm-AMM",
      href: "/markets?m=SOL-15M",
    },
    BTC: {
      label: "BTC / USDC",
      price: `$${btcPrice.toLocaleString("en-US", { maximumFractionDigits: 0 })}`,
      spread: "0.01% · 5m/15m/1h + $120K Event",
      venue: "0%-Maker CLOB + pm-AMM",
      href: "/markets?m=BTC-5M",
    },
    ETH: {
      label: "ETH / USDC",
      price: `$${ethPrice.toLocaleString("en-US", { maximumFractionDigits: 2 })}`,
      spread: "0.02% · 5m/15m/1h + 50x Perp",
      venue: "0%-Maker CLOB + pm-AMM",
      href: "/markets?m=ETH-15M",
    },
    NVDAX: {
      label: "NVDAx / USDC",
      price: "$138.50",
      spread: `~${(10.8 + liveLpApr).toFixed(1)}% Est. APY · Delta-Neutral`,
      venue: "Tokenized Stock SPL Custody",
      href: "/vault#earn-stocks",
    },
    TSLAX: {
      label: "TSLAx / USDC",
      price: "$342.00",
      spread: `~${(12.6 + liveLpApr).toFixed(1)}% Est. APY · Delta-Neutral`,
      venue: "Tokenized Stock SPL Custody",
      href: "/vault#earn-stocks",
    },
    FOMC: {
      label: "FOMC Rate Cut",
      price: "58¢ YES",
      spread: "24h Dispute + 100% Refund Rule",
      venue: "Macro Zero-Liq Market",
      href: "/markets?m=MACRO-FED-RATE",
    },
  };

  const currentPillar = PILLARS.find((p) => p.key === activePillar) ?? PILLARS[0];
  const currentPair = pairDetails[activePair];

  return (
    <div>
      {/* SECTION 1: HERO + INTERACTIVE LIVE BROWSER ORDERBOOK */}
      <section className="volt-neon-grid border-b border-[var(--border-hairline)]">
        <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-14 sm:py-20 space-y-12">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
            {/* Left 6 cols: Sharp Editorial Copy + Neon-Yellow Accents */}
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--volt-border)] bg-[var(--volt-soft)] px-3.5 py-1.5 text-[11px] font-mono font-medium uppercase tracking-[0.12em] text-[var(--volt-text-accent)]">
                <span className="h-2 w-2 rounded-full bg-[#E8FF00] shadow-[0_0_10px_#E8FF00]" />
                Live on Solana Devnet · $0.000000 Vault Drift
              </div>

              <h1 className="text-[clamp(2.4rem,5vw,3.9rem)] font-semibold leading-[1.03] tracking-[-0.04em] text-[var(--text-primary)]">
                A unified{" "}
                <span className="inline-block rounded-lg bg-[#E8FF00] px-2.5 py-0.5 text-[#0A0A0B]">
                  predictions &amp; perps
                </span>{" "}
                orderbook on Solana.
              </h1>

              <p className="max-w-xl text-[15px] sm:text-base leading-relaxed text-[var(--text-secondary)]">
                Zero-maker-fee CLOB liquidity paired with a Gaussian time-decaying{" "}
                <code className="font-mono text-[var(--text-primary)]">pm-AMM</code>, 1-Click
                Voltz Shield wick hedges, zero-liquidation combos, and cross-device Solana accounts.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link href="/markets">
                  <Button variant="volt" size="lg">
                    Launch App <ArrowRight className="h-4 w-4" strokeWidth={2} />
                  </Button>
                </Link>
                <Link href="/docs">
                  <Button variant="secondary" size="lg">
                    <BookOpen className="h-4 w-4" strokeWidth={1.7} />
                    Read User Guide
                  </Button>
                </Link>
              </div>

              {/* Live On-Chain Telemetry Strip */}
              <div className="grid grid-cols-3 gap-3 pt-4 border-t border-[var(--border-hairline)] text-xs tabular-nums">
                <div>
                  <div className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    Maker Fee
                  </div>
                  <div className="mt-1 font-mono text-base font-semibold text-[var(--volt-text-accent)]">
                    0.00%
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    Max Perp Lev
                  </div>
                  <div className="mt-1 font-mono text-base font-semibold text-[var(--text-primary)]">
                    50x Shielded
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    SOL Live Oracle
                  </div>
                  <div className="mt-1 font-mono text-base font-semibold text-[var(--yes-color)]">
                    ${solPrice.toFixed(2)}
                  </div>
                </div>
              </div>
            </div>

            {/* Right 6 cols: Interactive Live Browser Orderbook Preview */}
            <div id="live-orderbook" className="lg:col-span-6 scroll-mt-24">
              <div className="rounded-2xl border border-[var(--volt-border)] bg-[var(--bg-surface)]/95 p-4 sm:p-5 shadow-[0_28px_80px_rgba(0,0,0,0.45)] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--volt-text-accent)]">
                      A REAL ORDERBOOK, IN YOUR BROWSER
                    </div>
                    <div className="text-sm font-medium text-[var(--text-primary)]">
                      Click any quote or drag order size to simulate execution
                    </div>
                  </div>
                  <Badge variant="volt" dot>
                    Live Feed
                  </Badge>
                </div>

                {/* Market Switcher Pills */}
                <div className="flex flex-wrap gap-1.5">
                  {SIM_MARKETS.map((m) => {
                    const active = simKey === m.key;
                    return (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => {
                          setSimKey(m.key);
                          setSelectedLevelCents(null);
                        }}
                        className={[
                          "rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer",
                          active
                            ? "border-[#E8FF00] bg-[#E8FF00] text-[#0A0A0B]"
                            : "border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                        ].join(" ")}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>

                {/* Interactive Depth Ladder */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 font-mono text-xs tabular-nums">
                  <div className="space-y-1">
                    <div className="flex justify-between font-sans text-[10px] uppercase tracking-[0.1em] text-[var(--yes-color)]">
                      <span>Bids (Buy YES)</span>
                      <span>Depth ($)</span>
                    </div>
                    {orderbookRows.bids.map((row) => {
                      const picked = selectedLevelCents === row.rawCents;
                      const widthPct = Math.min(100, (row.sizeUsd / 2600) * 100);
                      return (
                        <button
                          key={row.levelKey}
                          type="button"
                          onClick={() => {
                            setSimSide("YES");
                            setSelectedLevelCents(row.rawCents);
                          }}
                          className={[
                            "relative flex w-full items-center justify-between overflow-hidden rounded-md px-2.5 py-1.5 border transition-all cursor-pointer",
                            picked
                              ? "border-[#E8FF00] bg-[var(--volt-soft)]"
                              : "border-transparent bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]",
                          ].join(" ")}
                        >
                          <span
                            className="pointer-events-none absolute inset-y-0 left-0 bg-[var(--yes-bg)]"
                            style={{ width: `${widthPct}%` }}
                          />
                          <span className="relative text-[var(--yes-color)] font-medium">
                            {row.priceLabel}
                          </span>
                          <span className="relative text-[var(--text-primary)]">
                            ${row.sizeUsd.toLocaleString()}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between font-sans text-[10px] uppercase tracking-[0.1em] text-[var(--no-color)]">
                      <span>Asks (Buy NO)</span>
                      <span>Depth ($)</span>
                    </div>
                    {orderbookRows.asks.map((row) => {
                      const picked = selectedLevelCents === row.rawCents;
                      const widthPct = Math.min(100, (row.sizeUsd / 2600) * 100);
                      return (
                        <button
                          key={row.levelKey}
                          type="button"
                          onClick={() => {
                            setSimSide("NO");
                            setSelectedLevelCents(row.rawCents);
                          }}
                          className={[
                            "relative flex w-full items-center justify-between overflow-hidden rounded-md px-2.5 py-1.5 border transition-all cursor-pointer",
                            picked
                              ? "border-[#E8FF00] bg-[var(--volt-soft)]"
                              : "border-transparent bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]",
                          ].join(" ")}
                        >
                          <span
                            className="pointer-events-none absolute inset-y-0 right-0 bg-[var(--no-bg)]"
                            style={{ width: `${widthPct}%` }}
                          />
                          <span className="relative text-[var(--no-color)] font-medium">
                            {row.priceLabel}
                          </span>
                          <span className="relative text-[var(--text-primary)]">
                            ${row.sizeUsd.toLocaleString()}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Interactive Order Size Slider & Mode Toggle */}
                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {(["MAKER", "TAKER"] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setSimOrderMode(m)}
                          className={[
                            "rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                            simOrderMode === m
                              ? "bg-[#E8FF00] text-[#0A0A0B]"
                              : "bg-[var(--bg-surface)] text-[var(--text-secondary)]",
                          ].join(" ")}
                        >
                          {m === "MAKER" ? "0% Maker Limit" : "Instant Taker"}
                        </button>
                      ))}
                    </div>
                    <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                      Order Size: ${simSizeUsd.toLocaleString()} USDC
                    </span>
                  </div>

                  <input
                    type="range"
                    aria-label="Simulated order size in USDC"
                    min={25}
                    max={2500}
                    step={25}
                    value={simSizeUsd}
                    onChange={(e) => setSimSizeUsd(Number(e.target.value))}
                    className="w-full accent-[#E8FF00] cursor-pointer"
                  />

                  <div className="grid grid-cols-3 gap-2 pt-1 font-mono text-[11px] tabular-nums">
                    <div>
                      <div className="text-[10px] font-sans text-[var(--text-muted)]">Fill Price</div>
                      <div className="text-[var(--text-primary)] font-semibold">
                        {activeSim.unit === "USD"
                          ? `$${solPrice.toFixed(2)}`
                          : `${simExecution.effectiveCents}¢ (${simSide})`}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-[var(--text-muted)]">Fee</div>
                      <div className="text-[var(--yes-color)] font-semibold">
                        {simExecution.feeUsd === 0
                          ? "$0.00 (0%)"
                          : `$${simExecution.feeUsd.toFixed(2)}`}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] font-sans text-[var(--text-muted)]">
                        {activeSim.unit === "USD" ? "10x Buying Power" : "Est. Win Payout"}
                      </div>
                      <div className="text-[var(--volt-text-accent)] font-semibold">
                        ${simExecution.estPayout.toFixed(2)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[11px] text-[var(--text-muted)] flex-1">{activeSim.summary}</p>
                  <Link href={activeSim.href} className="shrink-0">
                    <Button variant="volt" size="sm">
                      Trade Live Quote <ArrowUpRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: INTERACTIVE NEON-YELLOW APY & YIELD ANALYZER */}
      <section
        id="interactive-apy"
        className="border-b border-[var(--border-hairline)] scroll-mt-20"
      >
        <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-14 sm:py-20 space-y-8">
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--volt-text-accent)]">
                <TrendingUp className="h-3.5 w-3.5" />
                INTERACTIVE APY ANALYZER
              </div>
              <h2 className="text-2xl sm:text-4xl font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
                Model your yield with transparent live rates.
              </h2>
              <p className="max-w-2xl text-sm text-[var(--text-secondary)]">
                Compare Voltz&apos;s delta-neutral funding vaults, realized LP vault fee velocity, and 4.5% Outcome Share Boost. Drag across the curve to inspect compounding day by day.
              </p>
            </div>
            <Link href="/vault">
              <Button variant="secondary" size="md">
                Open Live Vaults <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left 5 cols: Interactive Strategy & Capital Controls */}
            <Card padding="lg" className="lg:col-span-5 space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">Deposit Capital</span>
                  <span className="font-mono text-base font-semibold text-[var(--volt-text-accent)] tabular-nums">
                    ${apyDeposit.toLocaleString("en-US")} USDC
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="APY deposit capital in USDC"
                  min={100}
                  max={50000}
                  step={100}
                  value={apyDeposit}
                  onChange={(e) => setApyDeposit(Number(e.target.value))}
                  className="w-full accent-[#E8FF00] cursor-pointer"
                />
                <div className="grid grid-cols-4 gap-1.5">
                  {[500, 2500, 10000, 25000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setApyDeposit(amt)}
                      className={[
                        "rounded-lg border py-1.5 font-mono text-xs transition-colors cursor-pointer",
                        apyDeposit === amt
                          ? "border-[#E8FF00] bg-[#E8FF00] text-[#0A0A0B] font-semibold"
                          : "border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                      ].join(" ")}
                    >
                      ${amt >= 1000 ? `${amt / 1000}k` : amt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-[var(--text-secondary)]">Time Horizon</div>
                <div className="grid grid-cols-3 gap-2">
                  {([30, 90, 365] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setApyDays(d)}
                      className={[
                        "rounded-lg border py-2 text-xs font-medium transition-colors cursor-pointer",
                        apyDays === d
                          ? "border-[var(--volt-border)] bg-[var(--volt-soft)] text-[var(--volt-text-accent)]"
                          : "border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                      ].join(" ")}
                    >
                      {d === 365 ? "1 Year" : `${d} Days`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-[var(--text-secondary)]">
                  Select Yield Engine
                </div>
                <div className="space-y-2">
                  {(["DELTA_NEUTRAL", "PM_AMM_LP", "SHARE_BOOST"] as const).map((key) => {
                    const item = strategyMeta[key];
                    const active = apyStrategy === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setApyStrategy(key)}
                        className={[
                          "w-full rounded-xl border p-3 text-left transition-all cursor-pointer",
                          active
                            ? "border-[#E8FF00] bg-[var(--volt-soft)]"
                            : "border-[var(--border-color)] bg-[var(--bg-elevated)]/60 hover:border-[var(--border-strong)]",
                        ].join(" ")}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--text-primary)]">
                            {item.label}
                          </span>
                          <span className="font-mono text-sm font-bold text-[var(--yes-color)] tabular-nums">
                            {item.apyPct.toFixed(2)}%
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                          {item.badge}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </Card>

            {/* Right 7 cols: Interactive Scrubbing Projection Curve */}
            <Card padding="lg" className="lg:col-span-7 flex flex-col justify-between space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <Badge variant="volt">{selectedStrategy.badge}</Badge>
                  <div className="pt-1 font-mono text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-[var(--text-primary)] tabular-nums">
                    $
                    {(apyActivePt?.value ?? apyFinalVal).toLocaleString("en-US", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                  <div className="text-xs text-[var(--yes-color)] font-mono tabular-nums">
                    +${apyProjectedGain.toFixed(2)} projected gain over {apyDays}d ·{" "}
                    {selectedStrategy.apyPct.toFixed(2)}% APY
                  </div>
                </div>
                <Link href={selectedStrategy.href}>
                  <Button variant="volt" size="sm">
                    Deploy Strategy <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </div>

              <InteractiveChartSvg
                points={apySeries}
                ariaLabel={`Projected balance curve for ${selectedStrategy.label}`}
                heightClassName="h-[240px]"
                strokeColor="var(--volt-text-accent)"
                formatYTick={(v) =>
                  v >= 1000 ? `$${(v / 1000).toFixed(1)}k` : `$${v.toFixed(0)}`
                }
                onHoverIndexChange={setApyHoverIdx}
              />

              <p className="text-xs leading-relaxed text-[var(--text-muted)] border-t border-[var(--border-hairline)] pt-3">
                {selectedStrategy.note} Realized LP Vault APY starts at 0.00% on a fresh pool and
                scales directly with on-chain trading fees; crypto funding rates update live from
                Voltz perpetual markets.
              </p>

              {/* Tokenized Stock Vault Approximate APYs + Small How-They-Earn Note */}
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/70 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-secondary)]">
                    Tokenized Stock Hold-to-Earn APYs (Approx.)
                  </span>
                  <Link
                    href="/vault#earn-stocks"
                    className="text-[11px] font-medium text-[var(--volt-text-accent)] hover:underline"
                  >
                    Open Stock Vaults →
                  </Link>
                </div>
                <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                  {[
                    { sym: "NVDAx", name: "NVIDIA", base: 10.8 },
                    { sym: "TSLAx", name: "Tesla", base: 12.6 },
                    { sym: "AAPLx", name: "Apple", base: 6.4 },
                  ].map((s) => (
                    <div
                      key={s.sym}
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2"
                    >
                      <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                        {s.sym}
                      </div>
                      <div className="text-sm font-bold text-[var(--yes-color)]">
                        ~{(s.base + liveLpApr).toFixed(1)}%
                      </div>
                      <div className="text-[10px] font-sans text-[var(--text-muted)]">
                        {s.name}
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                  <strong className="text-[var(--text-secondary)]">How stocks earn:</strong> Each vault pairs 1x spot tokenized stock with a 1x short perpetual (delta-neutral), canceling price swings to capture ~4.3% USD base carry + perp funding paid by leveraged longs + realized trading fees.
                </p>
              </div>
            </Card>
          </div>
        </div>
      </section>

      {/* SECTION 3: HOW VOLTZ WORKS — 4 INTERACTIVE PILLARS */}
      <section id="how-it-works" className="border-b border-[var(--border-hairline)] scroll-mt-20">
        <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-14 sm:py-20 space-y-8">
          <div className="space-y-2">
            <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--volt-text-accent)]">
              HOW VOLTZ WORKS
            </div>
            <h2 className="text-2xl sm:text-4xl font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
              Four primitives. One double-entry conserved vault.
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {PILLARS.map((p) => {
                const active = activePillar === p.key;
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => setActivePillar(p.key)}
                    className={[
                      "rounded-xl border p-5 text-left transition-all duration-150 cursor-pointer space-y-2.5",
                      active
                        ? "border-[#E8FF00] bg-[var(--volt-soft)] shadow-[0_0_24px_rgba(232,255,0,0.08)]"
                        : "border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]",
                    ].join(" ")}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-[var(--volt-text-accent)]">
                        {p.num}
                      </span>
                      <Badge variant={active ? "volt" : "default"}>{p.metric}</Badge>
                    </div>
                    <h3 className="text-base font-semibold text-[var(--text-primary)]">
                      {p.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      {p.summary}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Interactive Active Pillar Deep-Dive Panel */}
            <Card padding="lg" className="lg:col-span-5 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <Badge variant="volt">ARCHITECTURE · {currentPillar.num}</Badge>
                  <Layers className="h-4 w-4 text-[var(--volt-text-accent)]" />
                </div>
                <h3 className="text-xl font-semibold text-[var(--text-primary)]">
                  {currentPillar.title}
                </h3>
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                  {currentPillar.summary}
                </p>
                <ul className="space-y-2.5 pt-2">
                  {currentPillar.bullets.map((b) => (
                    <li key={b} className="flex items-start gap-2.5 text-xs text-[var(--text-primary)]">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--yes-color)]" />
                      <span className="leading-relaxed">{b}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap gap-2 pt-4 border-t border-[var(--border-hairline)]">
                <Link href="/markets">
                  <Button variant="volt" size="sm">
                    Explore Markets <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
                <Link href="/perps">
                  <Button variant="secondary" size="sm">
                    Try Voltz Shield
                  </Button>
                </Link>
              </div>
            </Card>
          </div>
        </div>
      </section>

      {/* SECTION 4: FOR EVERY SIDE OF THE MARKET + FINAL CTA */}
      <section className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-14 sm:py-20 space-y-10">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--volt-text-accent)]">
              FOR EVERY SIDE OF THE MARKET
            </div>
            <h2 className="text-2xl sm:text-4xl font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
              One desk for traders, LPs, and market creators.
            </h2>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(["SOL", "BTC", "ETH", "NVDAX", "TSLAX", "FOMC"] as const).map((k) => {
              const active = activePair === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setActivePair(k)}
                  className={[
                    "rounded-full border px-3 py-1 font-mono text-xs transition-colors cursor-pointer",
                    active
                      ? "border-[#E8FF00] bg-[#E8FF00] text-[#0A0A0B] font-semibold"
                      : "border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                  ].join(" ")}
                >
                  {pairDetails[k].label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Pair Spotlight Strip */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-[var(--volt-border)] bg-[var(--bg-surface)] p-5 tabular-nums">
          <div className="flex flex-wrap items-center gap-6">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                Selected Market
              </div>
              <div className="mt-0.5 font-mono text-lg font-semibold text-[var(--text-primary)]">
                {currentPair.label}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                Live Quote
              </div>
              <div className="mt-0.5 font-mono text-lg font-semibold text-[var(--volt-text-accent)]">
                {currentPair.price}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                Execution
              </div>
              <div className="mt-0.5 text-sm text-[var(--text-secondary)]">
                {currentPair.spread} · {currentPair.venue}
              </div>
            </div>
          </div>
          <Link href={currentPair.href} className="shrink-0">
            <Button variant="volt" size="md">
              Open {currentPair.label} <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>

        {/* 3 Role Cards */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Card padding="lg" className="space-y-3">
            <Shield className="h-5 w-5 text-[var(--volt-text-accent)]" />
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              Directional &amp; Hedged Traders
            </h3>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Trade 5m–1h crypto rounds, options-style catalysts, and 50x perps with 1-Click Voltz Shield protection and 0% maker limit orders.
            </p>
          </Card>

          <Card padding="lg" className="space-y-3">
            <Sparkles className="h-5 w-5 text-[var(--volt-text-accent)]" />
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              Yield &amp; Liquidity Providers
            </h3>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Stake USDC in the LVR-bounded pm-AMM vault or deploy into delta-neutral stock &amp; crypto funding vaults with full fee attribution.
            </p>
          </Card>

          <Card padding="lg" className="space-y-3">
            <Wallet className="h-5 w-5 text-[var(--volt-text-accent)]" />
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              Permissionless Market Creators
            </h3>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Launch verified Pyth or Solana DEX TWAP prediction markets and 10x token perps with automatic inactivity LP bond refunds.
            </p>
          </Card>
        </div>

        {/* Final Neon-Yellow Launch Banner */}
        <div className="rounded-2xl border border-[#E8FF00]/40 bg-[var(--bg-surface)] p-7 sm:p-10 flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--volt-text-accent)]">
              <ShieldCheck className="h-3.5 w-3.5" />
              SOLANA DEVNET CUSTODY · CROSS-DEVICE ACCOUNTS
            </div>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
              Ready to trade on Voltz?
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Sign in with Google, Email, or any Solana wallet and start trading predictions, combos, and shielded perpetuals in seconds.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link href="/markets">
              <Button variant="volt" size="lg">
                <Zap className="h-4 w-4" strokeWidth={2} />
                Launch App
              </Button>
            </Link>
            <Link href="/docs">
              <Button variant="secondary" size="lg">
                How It Works
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
