"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock,
  Coins,
  ExternalLink,
  Landmark,
  Layers,
  Shield,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Zap,
} from "lucide-react";
import { useVolt } from "@/context/VoltContext";
import { Badge, Button, Card } from "@/components/ui";

type PreviewMode = "ROUNDS" | "STOCK_EARN" | "PERP_SHIELD" | "CREDIT_COMBO";

interface HeroPillAsset {
  symbol: string;
  tag: string;
  metricLabel: string;
  fallbackValue: string;
  accent: string;
  href: string;
}

const HERO_PILLS: HeroPillAsset[] = [
  {
    symbol: "USDC",
    tag: "SPL Stable",
    metricLabel: "Direct Devnet Sub-Account",
    fallbackValue: "$1.00",
    accent: "#34D399",
    href: "/markets",
  },
  {
    symbol: "NVDAx",
    tag: "Tokenized Stock",
    metricLabel: "Delta-Neutral Funding APY",
    fallbackValue: "21.6% APY",
    accent: "#E8FF00",
    href: "/vault#earn-stocks",
  },
  {
    symbol: "TSLAx",
    tag: "Tokenized Stock",
    metricLabel: "Delta-Neutral Funding APY",
    fallbackValue: "28.2% APY",
    accent: "#F87171",
    href: "/vault#earn-stocks",
  },
  {
    symbol: "SOL",
    tag: "5m–1h + 50x",
    metricLabel: "Pyth Live Oracle",
    fallbackValue: "$72.01",
    accent: "#9CAF88",
    href: "/markets?m=SOL-15M",
  },
  {
    symbol: "BTC",
    tag: "5m–1h + 50x",
    metricLabel: "Pyth Live Oracle",
    fallbackValue: "$59,552",
    accent: "#F59E0B",
    href: "/markets?m=BTC-15M",
  },
  {
    symbol: "ETH",
    tag: "5m–1h + 50x",
    metricLabel: "Pyth Live Oracle",
    fallbackValue: "$1,663",
    accent: "#818CF8",
    href: "/markets?m=ETH-15M",
  },
];

const STOCK_EARN_TILES = [
  {
    symbol: "NVDAx",
    name: "NVIDIA Tokenized Equity",
    apy: "21.6%",
    funding: "18.4%",
    fees: "3.2%",
    sector: "SPL Stock + USDC",
    glow: "radial-gradient(130% 95% at 100% 0%, rgba(232, 255, 0, 0.16) 0%, rgba(52, 211, 153, 0.11) 36%, rgba(17, 17, 19, 0.96) 72%)",
    lightGlow:
      "radial-gradient(130% 95% at 100% 0%, rgba(232, 255, 0, 0.34) 0%, rgba(52, 211, 153, 0.14) 40%, #ffffff 78%)",
  },
  {
    symbol: "TSLAx",
    name: "Tesla Tokenized Equity",
    apy: "28.2%",
    funding: "24.1%",
    fees: "4.1%",
    sector: "SPL Stock + USDC",
    glow: "radial-gradient(130% 95% at 100% 0%, rgba(232, 255, 0, 0.14) 0%, rgba(248, 113, 113, 0.14) 38%, rgba(17, 17, 19, 0.96) 72%)",
    lightGlow:
      "radial-gradient(130% 95% at 100% 0%, rgba(232, 255, 0, 0.30) 0%, rgba(248, 113, 113, 0.14) 42%, #ffffff 78%)",
  },
  {
    symbol: "AAPLx",
    name: "Apple Tokenized Equity",
    apy: "11.7%",
    funding: "9.8%",
    fees: "1.9%",
    sector: "SPL Stock + USDC",
    glow: "radial-gradient(130% 95% at 100% 0%, rgba(232, 255, 0, 0.13) 0%, rgba(148, 163, 184, 0.16) 38%, rgba(17, 17, 19, 0.96) 72%)",
    lightGlow:
      "radial-gradient(130% 95% at 100% 0%, rgba(232, 255, 0, 0.28) 0%, rgba(148, 163, 184, 0.15) 42%, #ffffff 78%)",
  },
  {
    symbol: "SOL",
    name: "Solana Delta-Neutral Vault",
    apy: "19.4%",
    funding: "15.6%",
    fees: "3.8%",
    sector: "1x Spot + 1x Short",
    glow: "radial-gradient(130% 95% at 100% 0%, rgba(232, 255, 0, 0.20) 0%, rgba(156, 175, 136, 0.10) 40%, rgba(17, 17, 19, 0.96) 72%)",
    lightGlow:
      "radial-gradient(130% 95% at 100% 0%, rgba(232, 255, 0, 0.40) 0%, rgba(156, 175, 136, 0.14) 44%, #ffffff 78%)",
  },
];

const EVENT_CATALYST_TILES = [
  {
    id: "IPO-STRIPE-VAL",
    badge: "IPO · ZERO-LIQ",
    ticker: "STRIPE",
    title: "Stripe debut market cap above $85B on IPO day?",
    yesCents: 62,
    note: "Chart & pm-AMM Orderbook · 24h Dispute",
    glow: "radial-gradient(125% 95% at 100% 0%, rgba(129, 140, 248, 0.18) 0%, rgba(232, 255, 0, 0.06) 38%, rgba(17, 17, 19, 0.96) 72%)",
    lightGlow:
      "radial-gradient(125% 95% at 100% 0%, rgba(129, 140, 248, 0.22) 0%, rgba(232, 255, 0, 0.18) 42%, #ffffff 78%)",
  },
  {
    id: "CAT-NVDA-EARNINGS",
    badge: "CATALYST · EARNINGS",
    ticker: "NVDA",
    title: "NVDA post-earnings 24h move exceeds +7.5%?",
    yesCents: 47,
    note: "Hist. Avg ±9.0% · Moved Up 5/8",
    glow: "radial-gradient(125% 95% at 100% 0%, rgba(52, 211, 153, 0.18) 0%, rgba(232, 255, 0, 0.08) 40%, rgba(17, 17, 19, 0.96) 72%)",
    lightGlow:
      "radial-gradient(125% 95% at 100% 0%, rgba(52, 211, 153, 0.22) 0%, rgba(232, 255, 0, 0.22) 42%, #ffffff 78%)",
  },
  {
    id: "CAT-SOL-UPGRADE",
    badge: "CATALYST · SOLANA",
    ticker: "SOL",
    title: "SOL 48h catalyst closes > +10% after Firedancer milestone?",
    yesCents: 44,
    note: "Max Loss = Stake · 100% Invalid Refund",
    glow: "radial-gradient(125% 95% at 100% 0%, rgba(232, 255, 0, 0.18) 0%, rgba(156, 175, 136, 0.10) 40%, rgba(17, 17, 19, 0.96) 72%)",
    lightGlow:
      "radial-gradient(125% 95% at 100% 0%, rgba(232, 255, 0, 0.36) 0%, rgba(156, 175, 136, 0.15) 44%, #ffffff 78%)",
  },
];

function roundTileBg(symbol: string, isLight: boolean): React.CSSProperties {
  const s = symbol.toUpperCase();
  if (isLight) {
    if (s.includes("BTC")) {
      return {
        background:
          "radial-gradient(125% 95% at 100% 0%, rgba(245, 158, 11, 0.22) 0%, rgba(232, 255, 0, 0.2) 40%, #ffffff 78%)",
      };
    }
    if (s.includes("ETH")) {
      return {
        background:
          "radial-gradient(125% 95% at 100% 0%, rgba(129, 140, 248, 0.2) 0%, rgba(232, 255, 0, 0.18) 40%, #ffffff 78%)",
      };
    }
    return {
      background:
        "radial-gradient(125% 95% at 100% 0%, rgba(232, 255, 0, 0.34) 0%, rgba(52, 211, 153, 0.14) 44%, #ffffff 78%)",
    };
  }

  if (s.includes("BTC")) {
    return {
      background:
        "radial-gradient(125% 95% at 100% 0%, rgba(245, 158, 11, 0.17) 0%, rgba(232, 255, 0, 0.06) 38%, rgba(17, 17, 19, 0.96) 72%)",
    };
  }
  if (s.includes("ETH")) {
    return {
      background:
        "radial-gradient(125% 95% at 100% 0%, rgba(129, 140, 248, 0.17) 0%, rgba(232, 255, 0, 0.06) 38%, rgba(17, 17, 19, 0.96) 72%)",
    };
  }
  return {
    background:
      "radial-gradient(125% 95% at 100% 0%, rgba(232, 255, 0, 0.16) 0%, rgba(52, 211, 153, 0.10) 40%, rgba(17, 17, 19, 0.96) 72%)",
  };
}

export default function HomePage() {
  const { state, backendLive, theme } = useVolt();
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [hoveredAsset, setHoveredAsset] = useState<string>("NVDAx");
  const [previewMode, setPreviewMode] = useState<PreviewMode>("ROUNDS");
  const [simYesPct, setSimYesPct] = useState<number>(42);
  const [simEarnDeposit, setSimEarnDeposit] = useState<number>(1000);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const isLight = theme === "light";

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
    el.style.setProperty("--spot-x", `${x.toFixed(1)}%`);
    el.style.setProperty("--spot-y", `${y.toFixed(1)}%`);
  }

  const activePill = useMemo(() => {
    const found = HERO_PILLS.find((p) => p.symbol === hoveredAsset) ?? HERO_PILLS[1];
    if (found.symbol === "SOL" || found.symbol === "BTC" || found.symbol === "ETH") {
      const livePx = state.oracles[found.symbol]?.price;
      if (livePx) {
        return {
          ...found,
          liveDisplay: `$${livePx.toLocaleString("en-US", { maximumFractionDigits: 2 })}`,
        };
      }
    }
    return { ...found, liveDisplay: found.fallbackValue };
  }, [hoveredAsset, state.oracles]);

  const effectiveWinApy = (4.5 / Math.max(0.05, simYesPct / 100)).toFixed(1);
  const featuredRounds = state.markets.slice(0, 3);

  return (
    <div
      ref={canvasRef}
      onPointerMove={handlePointerMove}
      className="voltz-landing-canvas overflow-hidden"
    >
      {/* Interactive Cursor-Tracking Light Neon-Yellow Radial Aura */}
      <div aria-hidden="true" className="voltz-landing-spotlight" />

      <div className="relative mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
        <div className="editorial-rail">
          {/* ================================================================
              1. INTERACTIVE LIGHT NEON-YELLOW HERO
              ================================================================ */}
          <section
            aria-labelledby="voltz-hero-title"
            className="relative px-5 pt-14 pb-16 sm:px-10 sm:pt-20 sm:pb-24 lg:px-12 lg:pt-24"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-halftone-grid opacity-30"
            />

            <div className="relative space-y-10">
              {/* Status & Interactive Hover Ticker Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex flex-wrap items-center gap-2.5">
                  <Badge variant="volt" dot>
                    SOLANA DEVNET · UNIFIED USDC + SPL ENGINE
                  </Badge>
                  <Badge variant={backendLive ? "yes" : "default"}>
                    {backendLive ? "Pyth Oracle Live" : "Live Feed Standby"}
                  </Badge>
                </div>

                <div className="inline-flex items-center gap-2.5 rounded-full border border-[var(--volt-border)] bg-[var(--bg-surface)]/85 px-3.5 py-1.5 text-xs backdrop-blur-md tabular-nums">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: activePill.accent }}
                  />
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {activePill.symbol}
                  </span>
                  <span className="text-[var(--text-muted)]">{activePill.metricLabel}</span>
                  <span className="font-mono font-semibold text-[var(--volt-text-accent)]">
                    {activePill.liveDisplay}
                  </span>
                </div>
              </div>

              {/* Hero Headline + Launch App CTA */}
              <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-end">
                <div className="space-y-6 lg:col-span-8">
                  <h1
                    id="voltz-hero-title"
                    className="text-[clamp(2.65rem,5.8vw,4.75rem)] font-medium leading-[1.02] tracking-[-0.04em]"
                  >
                    <span className="text-[var(--text-primary)]">Predict outcomes. </span>
                    <span
                      className="bg-clip-text text-transparent"
                      style={{
                        backgroundImage: isLight
                          ? "linear-gradient(95deg, #0A0A0B 0%, #3F4A00 55%, #0A0A0B 100%)"
                          : "linear-gradient(95deg, #F5F3EC 0%, #E8FF00 54%, #D9FF66 100%)",
                      }}
                    >
                      Earn on tokenized stocks.
                    </span>{" "}
                    <span className="text-[var(--text-secondary)]">Hedge 50x perps.</span>
                  </h1>

                  {/* Interactive Hovering Asset Pills */}
                  <div className="flex flex-wrap items-center gap-2">
                    {HERO_PILLS.map((pill) => {
                      const active = hoveredAsset === pill.symbol;
                      return (
                        <Link
                          key={pill.symbol}
                          href={pill.href}
                          onMouseEnter={() => setHoveredAsset(pill.symbol)}
                          onFocus={() => setHoveredAsset(pill.symbol)}
                          className={[
                            "inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 font-mono text-xs font-medium transition-all duration-200",
                            active
                              ? "border-[var(--volt-border)] bg-[var(--volt-soft)] text-[var(--text-primary)] -translate-y-0.5 shadow-[0_10px_28px_-10px_rgba(232,255,0,0.45)]"
                              : "border-[var(--border-color)] bg-[var(--bg-surface)]/80 text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                          ].join(" ")}
                        >
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: pill.accent }}
                          />
                          <span>{pill.symbol}</span>
                          <span className="text-[10px] font-sans text-[var(--text-muted)]">
                            {pill.tag}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-5 lg:col-span-4 lg:text-right">
                  <p className="text-[15px] leading-[1.6] text-[var(--text-secondary)]">
                    Deposit <strong className="text-[var(--text-primary)]">USDC, SOL, or SPL stock mints</strong>{" "}
                    into your seed-derived sub-account. Trade 5m–1h pm-AMM rounds, zero-liquidation
                    IPOs, delta-neutral stock vaults, and 50x perps with 0% maker fees.
                  </p>

                  <div className="flex flex-col gap-2.5 sm:flex-row lg:justify-end">
                    <Link href="/markets" className="w-full sm:w-auto">
                      <Button variant="volt" size="lg" fullWidth>
                        Launch App <ArrowRight className="h-4 w-4" strokeWidth={2} />
                      </Button>
                    </Link>
                    <Link href="/vault#earn-stocks" className="w-full sm:w-auto">
                      <Button variant="secondary" size="lg" fullWidth>
                        Earn on Stocks
                      </Button>
                    </Link>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)] lg:justify-end">
                    <a
                      href="https://jup.ag/swap/SOL-USDC"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)] hover:text-[var(--volt-text-accent)] underline underline-offset-4 transition-colors"
                    >
                      Swap SOL → USDC (Jupiter) <ExternalLink className="h-3 w-3" />
                    </a>
                    <span aria-hidden="true">·</span>
                    <a
                      href="https://faucet.circle.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)] hover:text-[var(--volt-text-accent)] underline underline-offset-4 transition-colors"
                    >
                      Devnet USDC Faucet <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              </div>

              {/* Clean Real Protocol Metrics Bar (Zero Fake TVL) */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pt-2">
                {[
                  {
                    kicker: "CLOB MAKER FEE",
                    value: "0.00%",
                    sub: "+25% taker-fee rebates for resting limit orders",
                  },
                  {
                    kicker: "STOCK & SHARE YIELD",
                    value: "4.5%–28.2%",
                    sub: "Yield-bearing outcome shares + delta-neutral stock vaults",
                  },
                  {
                    kicker: "SOLANA EXECUTION",
                    value: `~${state.solana.avgConfirmMs}ms`,
                    sub: "Seed-derived USDC/SPL sub-accounts · 2h Merkle proofs",
                  },
                ].map((m) => (
                  <div
                    key={m.kicker}
                    className="voltz-hover-tile rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]/85 p-4 sm:p-5 backdrop-blur-md space-y-1"
                  >
                    <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--text-muted)]">
                      {m.kicker}
                    </div>
                    <div className="font-mono text-2xl sm:text-3xl font-medium tracking-[-0.03em] text-[var(--text-primary)] tabular-nums">
                      {m.value}
                    </div>
                    <div className="text-xs text-[var(--text-secondary)]">{m.sub}</div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* ================================================================
              2. INTERACTIVE 4-MODE HOVER / CLICK TERMINAL SHOWCASE
              ================================================================ */}
          <section
            id="interactive-preview"
            aria-labelledby="interactive-preview-heading"
            className="editorial-divider scroll-mt-16 px-5 py-14 sm:px-10 sm:py-18 lg:px-12 space-y-8"
          >
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--volt-text-accent)]">
                  INTERACTIVE PROTOCOL SANDBOX
                </div>
                <h2
                  id="interactive-preview-heading"
                  className="text-[clamp(1.75rem,3.4vw,2.5rem)] font-medium leading-[1.1] tracking-[-0.03em]"
                >
                  <span className="text-[var(--text-primary)]">Hover to explore the engine. </span>
                  <span className="text-[var(--text-secondary)]">Launch when ready.</span>
                </h2>
              </div>

              <Link href="/markets">
                <Button variant="volt" size="md">
                  Launch Full Terminal <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.8} />
                </Button>
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left 5 Cols: Hover/Click Mode Selector */}
              <div className="space-y-2.5 lg:col-span-5">
                {(
                  [
                    {
                      id: "ROUNDS" as const,
                      num: "01",
                      title: "Dynamic pm-AMM + Yield Boost",
                      desc: "5m/15m/1h crypto rounds + zero-liq IPOs that accrue 4.5% APY in bonus outcome shares.",
                      icon: Sparkles,
                    },
                    {
                      id: "STOCK_EARN" as const,
                      num: "02",
                      title: "Hold-to-Earn Tokenized Stocks",
                      desc: "Deposit USDC or NVDAx/TSLAx/AAPLx SPL mints into 1x Spot + 1x Short delta-neutral funding vaults.",
                      icon: TrendingUp,
                    },
                    {
                      id: "PERP_SHIELD" as const,
                      num: "03",
                      title: "50x Perps + 1-Click Voltz Shield",
                      desc: "Atomically pair a perp with an opposite prediction hedge + anti-whipsaw Odds-Armed Auto-Exit.",
                      icon: Shield,
                    },
                    {
                      id: "CREDIT_COMBO" as const,
                      num: "04",
                      title: "35% LTV Credit & Zero-Liq Combos",
                      desc: "Borrow instant USDC against open YES/NO shares or stack 2–3 uncorrelated outcomes.",
                      icon: Landmark,
                    },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = previewMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setPreviewMode(item.id)}
                      onClick={() => setPreviewMode(item.id)}
                      className={[
                        "w-full text-left rounded-xl border p-4 transition-all duration-200 cursor-pointer",
                        active
                          ? "border-[var(--volt-border)] bg-[var(--bg-elevated)] shadow-[0_14px_34px_-16px_rgba(232,255,0,0.28)]"
                          : "border-[var(--border-color)] bg-[var(--bg-surface)]/75 hover:border-[var(--border-strong)]",
                      ].join(" ")}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={[
                            "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border",
                            active
                              ? "border-[var(--volt-border)] bg-[var(--volt-soft)] text-[var(--volt-text-accent)]"
                              : "border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]",
                          ].join(" ")}
                        >
                          <Icon className="h-4 w-4" strokeWidth={1.7} />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] text-[var(--text-muted)]">
                              {item.num}
                            </span>
                            <span className="text-sm font-medium text-[var(--text-primary)]">
                              {item.title}
                            </span>
                          </div>
                          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                            {item.desc}
                          </p>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Right 7 Cols: Live Interactive Preview Panel */}
              <div
                className="lg:col-span-7 rounded-2xl border border-[var(--volt-border)] p-5 sm:p-7 flex flex-col justify-between gap-6"
                style={{
                  background: isLight
                    ? "radial-gradient(110% 90% at 100% 0%, rgba(232, 255, 0, 0.28) 0%, #ffffff 70%)"
                    : "radial-gradient(110% 90% at 100% 0%, rgba(232, 255, 0, 0.14) 0%, rgba(17, 17, 19, 0.96) 66%)",
                }}
              >
                {previewMode === "ROUNDS" && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="volt" dot>
                        YIELD-BEARING OUTCOME SHARES
                      </Badge>
                      <span className="font-mono text-xs text-[var(--text-secondary)]">
                        72.8% LVR Saved vs CPMM
                      </span>
                    </div>
                    <h3 className="text-xl sm:text-2xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                      Boost winning payouts without adding extra margin.
                    </h3>
                    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]/90 p-4 space-y-4">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[var(--text-secondary)]">
                          Slide entry YES probability:
                        </span>
                        <span className="font-mono font-semibold text-[var(--yes-color)] tabular-nums">
                          {simYesPct}¢ YES / {100 - simYesPct}¢ NO
                        </span>
                      </div>
                      <input
                        type="range"
                        min={15}
                        max={85}
                        value={simYesPct}
                        onChange={(e) => setSimYesPct(Number(e.target.value))}
                        aria-label="Simulate entry probability"
                        className="w-full accent-[#E8FF00] cursor-pointer"
                      />
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 font-mono text-xs tabular-nums">
                        <div className="rounded-lg bg-[var(--bg-elevated)] p-3 border border-[var(--border-hairline)]">
                          <div className="text-[10px] text-[var(--text-muted)]">Base Yield</div>
                          <div className="mt-1 text-base font-semibold text-[var(--text-primary)]">
                            4.5% APY
                          </div>
                        </div>
                        <div className="rounded-lg bg-[var(--bg-elevated)] p-3 border border-[var(--volt-border)]">
                          <div className="text-[10px] text-[var(--text-muted)]">
                            Effective Win APY
                          </div>
                          <div className="mt-1 text-base font-semibold text-[var(--volt-text-accent)]">
                            {effectiveWinApy}% APY
                          </div>
                        </div>
                        <div className="col-span-2 sm:col-span-1 rounded-lg bg-[var(--bg-elevated)] p-3 border border-[var(--border-hairline)]">
                          <div className="text-[10px] text-[var(--text-muted)]">Smart Router</div>
                          <div className="mt-1 text-base font-semibold text-[var(--yes-color)]">
                            +40 bps
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <span className="text-xs text-[var(--text-muted)]">
                        Includes Spark Devnet pm-AMM comparison + 0% maker CLOB
                      </span>
                      <Link href="/markets">
                        <Button variant="volt" size="md">
                          Open Markets <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    </div>
                  </div>
                )}

                {previewMode === "STOCK_EARN" && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="volt" dot>
                        1X SPOT + 1X SHORT PERP · DELTA-NEUTRAL
                      </Badge>
                      <Badge variant="yes">USDC + SPL Stock Mints</Badge>
                    </div>
                    <h3 className="text-xl sm:text-2xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                      Capture equity perp funding with zero directional price risk.
                    </h3>
                    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]/90 p-4 space-y-4">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="text-[var(--text-secondary)]">
                          Simulate NVDAx / TSLAx deposit:
                        </span>
                        <span className="font-mono font-semibold text-[var(--text-primary)]">
                          ${simEarnDeposit.toLocaleString("en-US")} USDC
                        </span>
                      </div>
                      <input
                        type="range"
                        min={100}
                        max={25000}
                        step={100}
                        value={simEarnDeposit}
                        onChange={(e) => setSimEarnDeposit(Number(e.target.value))}
                        aria-label="Simulate stock earn deposit"
                        className="w-full accent-[#E8FF00] cursor-pointer"
                      />
                      <div className="grid grid-cols-3 gap-2.5 font-mono text-xs tabular-nums">
                        {[
                          { sym: "NVDAx", apy: 0.216 },
                          { sym: "TSLAx", apy: 0.282 },
                          { sym: "AAPLx", apy: 0.117 },
                        ].map((row) => (
                          <div
                            key={row.sym}
                            className="rounded-lg bg-[var(--bg-elevated)] p-3 border border-[var(--border-hairline)]"
                          >
                            <div className="text-[10px] text-[var(--text-muted)]">{row.sym} / yr</div>
                            <div className="mt-1 text-sm font-semibold text-[var(--yes-color)]">
                              +${Math.round(simEarnDeposit * row.apy).toLocaleString("en-US")}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <span className="text-xs text-[var(--text-muted)]">
                        Real $0 base TVL · Devnet SPL mints live for NVDAx, TSLAx &amp; AAPLx
                      </span>
                      <Link href="/vault#earn-stocks">
                        <Button variant="volt" size="md">
                          Open Earn Vaults <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    </div>
                  </div>
                )}

                {previewMode === "PERP_SHIELD" && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="volt" dot>
                        ATOMIC CROSS-PRODUCT HEDGE
                      </Badge>
                      <Badge variant="default">Up to 50x Leverage</Badge>
                    </div>
                    <h3 className="text-xl sm:text-2xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                      Protect leveraged perps from wicks with 1-Click Voltz Shield &amp; Odds Auto-Exit.
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]/90 p-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-semibold text-[var(--text-primary)]">
                            Leg 1 · SOL-PERP
                          </span>
                          <Badge variant="yes">LONG 10x</Badge>
                        </div>
                        <p className="text-[var(--text-secondary)] leading-relaxed">
                          Index-price liquidation guard + 2 bps taker fee + 0% maker limit orders.
                        </p>
                      </div>
                      <div className="rounded-xl border border-[var(--volt-border)] bg-[var(--bg-surface)]/90 p-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-semibold text-[var(--text-primary)]">
                            Leg 2 · SOL-15M Shield
                          </span>
                          <Badge variant="no">NO HEDGE</Badge>
                        </div>
                        <p className="text-[var(--text-secondary)] leading-relaxed">
                          Pays out in USDC if SOL wicks below strike—plus N-tick anti-whipsaw Odds
                          Auto-Exit.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                        <Activity className="h-3.5 w-3.5 text-[var(--volt-text-accent)]" />
                        Atomic rollback guarantees zero partial-fill exposure
                      </span>
                      <Link href="/perps">
                        <Button variant="volt" size="md">
                          Open Perps Desk <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    </div>
                  </div>
                )}

                {previewMode === "CREDIT_COMBO" && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="volt" dot>
                        35% LTV PREDICTION CREDIT
                      </Badge>
                      <Badge variant="yes">Zero-Liq 2–3 Leg Combos</Badge>
                    </div>
                    <h3 className="text-xl sm:text-2xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                      Never lock capital idle—borrow USDC against live prediction shares.
                    </h3>
                    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]/90 p-4 space-y-3 text-xs tabular-nums">
                      <div className="flex items-center justify-between">
                        <span className="text-[var(--text-secondary)]">Conservative Valuation</span>
                        <span className="font-mono font-medium text-[var(--text-primary)]">
                          min(Spot, EMA, Fair)
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[var(--text-secondary)]">Expiry LTV Taper</span>
                        <span className="font-mono font-medium text-[var(--volt-text-accent)]">
                          35% → 0% inside final 15%
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[var(--text-secondary)]">Multi-Leg Combos</span>
                        <span className="font-mono font-medium text-[var(--yes-color)]">
                          Max Loss = Stake (Zero-Liq)
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <span className="text-xs text-[var(--text-muted)]">
                        Verified $0.000000 double-entry conservation across every loan &amp; combo
                      </span>
                      <Link href="/portfolio">
                        <Button variant="volt" size="md">
                          Open Portfolio Credit <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* ================================================================
              3. HOVERING GRADIENT TILES: HOLD-TO-EARN STOCKS & CRYPTO
              ================================================================ */}
          <section
            id="stock-earn"
            aria-labelledby="landing-stock-earn"
            className="editorial-divider scroll-mt-16 px-5 py-14 sm:px-10 sm:py-18 lg:px-12 space-y-8"
          >
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  HOLD-TO-EARN · SPL STOCK MINTS + USDC
                </div>
                <h2
                  id="landing-stock-earn"
                  className="text-[clamp(1.75rem,3.2vw,2.4rem)] font-medium leading-[1.12] tracking-[-0.03em]"
                >
                  <span className="text-[var(--text-primary)]">Earn on tokenized stocks. </span>
                  <span className="text-[var(--text-secondary)]">Delta-neutral by default.</span>
                </h2>
              </div>

              <Link href="/vault#earn-stocks">
                <Button variant="secondary" size="md">
                  Explore All 6 Vaults <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
                </Button>
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {STOCK_EARN_TILES.map((t) => (
                <Link key={t.symbol} href="/vault#earn-stocks" className="block group">
                  <Card
                    padding="md"
                    style={{ background: isLight ? t.lightGlow : t.glow }}
                    className="voltz-hover-tile flex h-full flex-col justify-between gap-5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-semibold text-[var(--text-primary)]">
                        {t.symbol}
                      </span>
                      <Badge variant="default">{t.sector}</Badge>
                    </div>
                    <div className="space-y-1">
                      <div className="font-mono text-3xl font-medium tracking-[-0.03em] text-[var(--yes-color)] tabular-nums">
                        {t.apy}
                      </div>
                      <div className="text-xs font-medium text-[var(--text-primary)]">{t.name}</div>
                      <div className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                        Funding {t.funding} · Fees {t.fees}
                      </div>
                    </div>
                    <div className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-2.5 text-[11px]">
                      <span className="text-[var(--text-secondary)]">1x Spot + 1x Short</span>
                      <span className="font-medium text-[var(--volt-text-accent)] group-hover:underline">
                        Deposit →
                      </span>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          </section>

          {/* ================================================================
              4. HOVERING GRADIENT TILES: LIVE ROUNDS & IPO / CATALYSTS
              ================================================================ */}
          <section
            id="gradient-markets"
            aria-labelledby="landing-markets"
            className="editorial-divider scroll-mt-16 px-5 py-14 sm:px-10 sm:py-18 lg:px-12 space-y-8"
          >
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  LIVE PM-AMM ROUNDS · IPO &amp; EARNINGS CATALYSTS
                </div>
                <h2
                  id="landing-markets"
                  className="text-[clamp(1.75rem,3.2vw,2.4rem)] font-medium leading-[1.12] tracking-[-0.03em]"
                >
                  <span className="text-[var(--text-primary)]">Every market, live orderbooks. </span>
                  <span className="text-[var(--text-secondary)]">Zero-liquidation protection.</span>
                </h2>
              </div>

              <Link href="/markets">
                <Button variant="secondary" size="md">
                  Launch Markets <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
                </Button>
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {featuredRounds.map((mkt) => {
                const spot = state.oracles[mkt.config.symbol].price;
                const secsLeft =
                  nowMs !== null
                    ? Math.max(0, Math.floor((mkt.expiryMs - nowMs) / 1000))
                    : null;
                const mins = secsLeft !== null ? Math.floor(secsLeft / 60) : 0;
                const secs = secsLeft !== null ? secsLeft % 60 : 0;
                const yesCents = Math.round(mkt.yesPrice * 100);
                const noCents = 100 - yesCents;

                return (
                  <Link key={mkt.seriesId} href={`/markets?m=${mkt.seriesId}`} className="block group">
                    <Card
                      padding="md"
                      style={roundTileBg(mkt.config.symbol, isLight)}
                      className="voltz-hover-tile flex h-full flex-col justify-between gap-5"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Badge variant="ivory">
                              {mkt.config.symbol} · {mkt.config.timeframe}
                            </Badge>
                            <Badge variant="volt">Up to {mkt.config.maxLeverage}x</Badge>
                          </div>
                          <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--text-muted)] tabular-nums">
                            <Clock className="h-3.5 w-3.5" strokeWidth={1.6} />
                            {secsLeft !== null
                              ? `${mins}m ${String(secs).padStart(2, "0")}s`
                              : "--m --s"}
                          </span>
                        </div>
                        <h3 className="text-[15px] font-medium leading-snug text-[var(--text-primary)] group-hover:underline underline-offset-4">
                          {mkt.config.title}
                        </h3>
                        <div className="flex items-center justify-between gap-2 font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                          <span>
                            Strike{" "}
                            <strong className="text-[var(--text-primary)]">
                              ${mkt.strikePrice.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                            </strong>
                          </span>
                          <span>
                            Live{" "}
                            <strong className="text-[var(--text-primary)]">
                              ${spot.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                            </strong>
                          </span>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 font-mono text-xs font-medium tabular-nums">
                        <div className="rounded-lg bg-[var(--yes-bg)] border border-[var(--yes-color)]/25 py-2 text-center text-[var(--yes-color)]">
                          YES {yesCents}¢
                        </div>
                        <div className="rounded-lg bg-[var(--no-bg)] border border-[var(--no-color)]/25 py-2 text-center text-[var(--no-color)]">
                          NO {noCents}¢
                        </div>
                      </div>
                    </Card>
                  </Link>
                );
              })}

              {EVENT_CATALYST_TILES.map((ev) => (
                <Link key={ev.id} href="/markets" className="block group">
                  <Card
                    padding="md"
                    style={{ background: isLight ? ev.lightGlow : ev.glow }}
                    className="voltz-hover-tile flex h-full flex-col justify-between gap-5"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="volt">{ev.badge}</Badge>
                        <span className="font-mono text-xs text-[var(--text-muted)]">
                          {ev.ticker}
                        </span>
                      </div>
                      <h3 className="text-[15px] font-medium leading-snug text-[var(--text-primary)] group-hover:underline underline-offset-4">
                        {ev.title}
                      </h3>
                      <div className="text-xs text-[var(--text-secondary)]">{ev.note}</div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 font-mono text-xs font-medium tabular-nums">
                      <div className="rounded-lg bg-[var(--yes-bg)] border border-[var(--yes-color)]/25 py-2 text-center text-[var(--yes-color)]">
                        YES {ev.yesCents}¢
                      </div>
                      <div className="rounded-lg bg-[var(--no-bg)] border border-[var(--no-color)]/25 py-2 text-center text-[var(--no-color)]">
                        NO {100 - ev.yesCents}¢
                      </div>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          </section>

          {/* ================================================================
              5. SEED-DERIVED USDC + SPL CUSTODY & LAUNCH APP PORTAL
              ================================================================ */}
          <section
            aria-label="USDC and SPL onboarding flow"
            className="editorial-divider px-5 py-14 sm:px-10 sm:py-20 lg:px-12 space-y-8"
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {[
                {
                  step: "STEP 01",
                  icon: ShieldCheck,
                  title: "Verified Privy or Solana Wallet",
                  desc: "Sign in with Google OAuth, verified Email OTP, WalletConnect QR, Phantom, Solflare, or Backpack.",
                },
                {
                  step: "STEP 02",
                  icon: Coins,
                  title: "Swap SOL → USDC or Mint SPL Equities",
                  desc: "Swap via Jupiter or Raydium, grab Circle Devnet USDC, or mint Devnet NVDAx / TSLAx / AAPLx SPL tokens.",
                },
                {
                  step: "STEP 03",
                  icon: Layers,
                  title: "Personal Seed-Derived Sub-Account",
                  desc: "Deposit SOL, USDC, or SPL tokens straight to your deterministic sub-account—verified purely on-chain.",
                },
              ].map((s) => {
                const Icon = s.icon;
                return (
                  <div
                    key={s.step}
                    className="voltz-hover-tile rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]/85 p-5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] tracking-[0.14em] text-[var(--volt-text-accent)]">
                        {s.step}
                      </span>
                      <Icon className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.6} />
                    </div>
                    <h3 className="text-sm font-medium text-[var(--text-primary)]">{s.title}</h3>
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{s.desc}</p>
                  </div>
                );
              })}
            </div>

            {/* Neon-Yellow Gradient Launch App Portal Banner */}
            <div
              className="rounded-2xl border border-[var(--volt-border)] p-6 sm:p-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between"
              style={{
                background: isLight
                  ? "radial-gradient(120% 100% at 85% 0%, rgba(232, 255, 0, 0.45) 0%, #ffffff 68%)"
                  : "radial-gradient(120% 100% at 85% 0%, rgba(232, 255, 0, 0.22) 0%, rgba(17, 17, 19, 0.96) 65%)",
              }}
            >
              <div className="space-y-2 max-w-xl">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--volt-text-accent)]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  ZERO FAKE TVL · 2H MERKLE VERIFICATION · SOLANA DEVNET
                </div>
                <h2 className="text-2xl sm:text-3xl font-medium tracking-[-0.03em] text-[var(--text-primary)]">
                  Ready to trade predictions, earn on stocks, and hedge 50x perps?
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <Link href="/markets">
                  <Button variant="volt" size="lg">
                    <Zap className="h-4 w-4" strokeWidth={2} />
                    Launch Voltz App
                  </Button>
                </Link>
                <a
                  href="https://jup.ag/swap/SOL-USDC"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Button variant="secondary" size="lg">
                    Swap SOL → USDC <ExternalLink className="h-3.5 w-3.5" />
                  </Button>
                </a>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
