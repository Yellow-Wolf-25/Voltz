"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock, ShieldCheck } from "lucide-react";
import { useVolt } from "@/context/VoltContext";
import { Badge, Button, Card, SkeletonCard } from "@/components/ui";

const HERO_ASSETS = [
  { symbol: "SOL", accent: "var(--accent-sage)" },
  { symbol: "BTC", accent: "var(--accent-sand)" },
  { symbol: "ETH", accent: "var(--yes-color)" },
  { symbol: "NVDA", accent: "var(--text-primary)" },
];

const STOCK_EARN_TILES = [
  {
    symbol: "NVDAx",
    name: "NVIDIA Hedged Vault",
    apy: "21.6%",
    sector: "Tokenized Stock",
    glow: "radial-gradient(125% 95% at 100% 0%, rgba(52, 211, 153, 0.20) 0%, rgba(17, 17, 19, 0.96) 65%)",
  },
  {
    symbol: "TSLAx",
    name: "Tesla Hedged Vault",
    apy: "28.2%",
    sector: "Tokenized Stock",
    glow: "radial-gradient(125% 95% at 100% 0%, rgba(248, 113, 113, 0.19) 0%, rgba(17, 17, 19, 0.96) 65%)",
  },
  {
    symbol: "AAPLx",
    name: "Apple Hedged Vault",
    apy: "11.7%",
    sector: "Tokenized Stock",
    glow: "radial-gradient(125% 95% at 100% 0%, rgba(148, 163, 184, 0.19) 0%, rgba(17, 17, 19, 0.96) 65%)",
  },
  {
    symbol: "SOL",
    name: "Solana Funding Vault",
    apy: "19.4%",
    sector: "Delta-Neutral",
    glow: "radial-gradient(125% 95% at 100% 0%, rgba(232, 255, 0, 0.14) 0%, rgba(17, 17, 19, 0.96) 65%)",
  },
];

function assetTileGradient(symbol: string): React.CSSProperties {
  const s = symbol.toUpperCase();
  if (s.includes("BTC")) {
    return {
      background:
        "radial-gradient(120% 90% at 100% 0%, rgba(245, 158, 11, 0.16) 0%, rgba(17, 17, 19, 0.96) 64%)",
    };
  }
  if (s.includes("ETH")) {
    return {
      background:
        "radial-gradient(120% 90% at 100% 0%, rgba(129, 140, 248, 0.17) 0%, rgba(17, 17, 19, 0.96) 64%)",
    };
  }
  return {
    background:
      "radial-gradient(120% 90% at 100% 0%, rgba(52, 211, 153, 0.16) 0%, rgba(17, 17, 19, 0.96) 64%)",
  };
}

const INFRA_PARTNERS = [
  { name: "Solana", detail: "~400ms finality" },
  { name: "Pyth", detail: "5-tick TWAP oracle" },
  { name: "USDC", detail: "Auto-settlement" },
  { name: "Anchor", detail: "2h Merkle PDAs" },
];

export default function HomePage() {
  const { state, backendLive, setAuthModalOpen, isAuthenticated } = useVolt();
  // Defer Date.now() to client mount to prevent SSR/client hydration mismatch
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const featuredMarkets = state.markets.slice(0, 6);

  return (
    <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
      <div className="editorial-rail">
        {/* 1. Editorial Hero with Atmospheric Halftone Portal */}
        <section
          aria-labelledby="hero-heading"
          className="relative overflow-hidden px-5 py-14 sm:px-10 sm:py-20 lg:px-12 lg:py-24"
        >
          {/* Subtle halftone & atmospheric sage/sand radial portal */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-halftone-grid opacity-35"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 h-[380px] w-[720px] -translate-x-1/2 rounded-full blur-3xl opacity-22"
            style={{
              background:
                "radial-gradient(ellipse at center, rgba(232, 255, 0, 0.24) 0%, var(--accent-sage) 38%, transparent 72%)",
            }}
          />

          <div className="relative space-y-10">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                SOLANA DEVNET · UNIFIED SHARE VAULT
              </span>
              <Badge variant={backendLive ? "yes" : "default"} dot>
                {backendLive ? "Engine Live" : "Standby Feed"}
              </Badge>
            </div>

            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-8">
                <h1
                  id="hero-heading"
                  className="text-[clamp(2.5rem,5.2vw,4.25rem)] font-medium leading-[1.05] tracking-[-0.035em]"
                >
                  <span className="text-[var(--text-primary)]">Trade event outcomes on </span>
                  <span className="inline-flex flex-wrap items-center gap-1.5 align-middle mx-1">
                    {HERO_ASSETS.map((a) => (
                      <span
                        key={a.symbol}
                        className="inline-flex h-8 sm:h-9 items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 sm:px-3 font-mono text-[11px] sm:text-xs font-medium tracking-normal text-[var(--text-primary)] align-middle"
                      >
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: a.accent }}
                        />
                        {a.symbol}
                      </span>
                    ))}
                  </span>{" "}
                  <span className="text-[var(--text-secondary)]">
                    with capped max loss and 50x perps.
                  </span>
                </h1>
              </div>

              <div className="space-y-5 lg:col-span-4 lg:text-right">
                <p className="text-[15px] leading-[1.55] text-[var(--text-secondary)]">
                  Short-horizon 5m/15m/1h crypto rounds, zero-liquidation IPO &amp; catalyst
                  contracts, and 50x perpetuals — backed by 0% maker fees and 2-hour on-chain
                  Merkle verification.
                </p>

                <div className="flex flex-wrap items-center gap-2.5 lg:justify-end">
                  <Link href="/markets" className="w-full sm:w-auto">
                    <Button variant="volt" size="lg" fullWidth>
                      Start Trading <ArrowRight className="h-4 w-4" strokeWidth={1.8} />
                    </Button>
                  </Link>
                  <Link href="/perps" className="w-full sm:w-auto">
                    <Button variant="secondary" size="lg" fullWidth>
                      Explore Perps
                    </Button>
                  </Link>
                </div>

                {!isAuthenticated && (
                  <div className="pt-0.5">
                    <button
                      type="button"
                      onClick={() => setAuthModalOpen(true)}
                      className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] underline underline-offset-4 transition-colors cursor-pointer"
                    >
                      Or sign in via Privy (Google · Verified Email OTP · WalletConnect) →
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 2. Three-Column Architectural Showcase Cards */}
        <section
          aria-label="Core protocol primitives"
          className="editorial-divider px-5 py-12 sm:px-10 sm:py-16 lg:px-12"
        >
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {/* Card 1: PICK THE MOMENT */}
            <Card padding="lg" interactive className="flex flex-col justify-between gap-8">
              <div className="space-y-3">
                <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  01 · PICK THE MOMENT
                </div>
                <h2 className="text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                  5m, 15m &amp; 1h crypto rounds plus IPO catalysts.
                </h2>
                <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  Dynamic Gaussian pm-AMM pricing keeps spreads tight until expiry with arb-safe
                  early cash-out anytime.
                </p>
              </div>

              {/* Minimal Micro-UI Preview */}
              <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5 space-y-3">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-mono font-medium text-[var(--text-primary)]">
                    BTC · 15M
                  </span>
                  <div className="flex items-center gap-1">
                    {["5m", "15m", "1h"].map((tf) => (
                      <span
                        key={tf}
                        className={[
                          "rounded px-1.5 py-0.5 font-mono text-[10px]",
                          tf === "15m"
                            ? "bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-color)]"
                            : "text-[var(--text-muted)]",
                        ].join(" ")}
                      >
                        {tf}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between font-mono text-[11px] tabular-nums">
                    <span className="text-[var(--yes-color)]">YES 62¢</span>
                    <span className="text-[var(--no-color)]">NO 38¢</span>
                  </div>
                  <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div className="w-[62%] bg-[var(--yes-color)]" />
                    <div className="w-[38%] bg-[var(--no-color)]" />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-[var(--text-muted)]">0% Maker CLOB</span>
                <Link
                  href="/markets"
                  aria-label="Open Prediction Markets"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-color)] text-[var(--text-secondary)] hover:border-[#E8FF00]/70 hover:bg-[var(--volt-soft)] hover:text-[var(--volt-text-accent)] transition-colors"
                >
                  <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
                </Link>
              </div>
            </Card>

            {/* Card 2: NO LIQUIDATION */}
            <Card padding="lg" interactive className="flex flex-col justify-between gap-8">
              <div className="space-y-3">
                <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  02 · NO LIQUIDATION
                </div>
                <h2 className="text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                  Max loss capped strictly at posted collateral.
                </h2>
                <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  Hold through earnings gaps and sudden wicks without mid-event stop-outs, or pair
                  50x perps with a 1-click Voltz Shield hedge.
                </p>
              </div>

              {/* Minimal Micro-UI Preview */}
              <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5 text-xs tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-[var(--text-muted)]">NVDA Earnings Catalyst</span>
                  <Badge variant="yes">ZERO-LIQ</Badge>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-2">
                    <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                      Max Loss
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-medium text-[var(--text-primary)]">
                      $50.00
                    </div>
                  </div>
                  <div className="rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-2">
                    <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                      Liq. Price
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-medium text-[var(--yes-color)]">
                      None
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-[var(--text-muted)]">1-Click Voltz Shield</span>
                <Link
                  href="/perps"
                  aria-label="Open Perpetual Futures and Voltz Shield"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-color)] text-[var(--text-secondary)] hover:border-[#E8FF00]/70 hover:bg-[var(--volt-soft)] hover:text-[var(--volt-text-accent)] transition-colors"
                >
                  <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
                </Link>
              </div>
            </Card>

            {/* Card 3: SETTLES ITSELF — Signature Tilted Warm-Ivory Receipt */}
            <Card padding="lg" interactive className="flex flex-col justify-between gap-8">
              <div className="space-y-3">
                <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  03 · SETTLES ITSELF
                </div>
                <h2 className="text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                  Deterministic USDC payouts &amp; 24h dispute safety.
                </h2>
                <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  Every market publishes its oracle source, UTC close time, 100% invalid-refund
                  guarantee, and 2-hour Merkle inclusion proof.
                </p>
              </div>

              {/* Signature Tilted Warm-Ivory Auto-Settlement Receipt */}
              <div className="py-1 px-1">
                <div className="-rotate-1 rounded-xl bg-[var(--receipt-bg)] text-[var(--receipt-fg)] p-4 shadow-[0_24px_64px_rgba(0,0,0,0.45)] space-y-2.5 tabular-nums">
                  <div className="flex items-center justify-between text-[11px] font-medium opacity-70">
                    <span className="uppercase tracking-[0.1em]">Auto-Settlement Receipt</span>
                    <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
                  </div>
                  <div className="font-mono text-2xl font-semibold tracking-[-0.03em]">
                    +83.20 USDC
                  </div>
                  <div className="flex items-center justify-between border-t border-current/15 pt-2 text-[11px] font-mono opacity-80">
                    <span>Settled · Max loss $50.00</span>
                    <span>Merkle ✓</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-[var(--text-muted)]">Verify 2h Proofs</span>
                <Link
                  href="/docs#match-verifier"
                  aria-label="Open 2h Merkle Match Verifier"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-color)] text-[var(--text-secondary)] hover:border-[#E8FF00]/70 hover:bg-[var(--volt-soft)] hover:text-[var(--volt-text-accent)] transition-colors"
                >
                  <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
                </Link>
              </div>
            </Card>
          </div>
        </section>

        {/* 3. Horizontal Infrastructure Rail */}
        <section aria-label="Protocol infrastructure" className="editorial-divider">
          <div className="grid grid-cols-2 divide-y sm:divide-y-0 sm:grid-cols-5 divide-[var(--border-hairline)] sm:divide-x">
            <div className="col-span-2 sm:col-span-1 flex items-center px-5 py-4 sm:px-6 text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
              Built on
            </div>
            {INFRA_PARTNERS.map((p) => (
              <div key={p.name} className="px-5 py-4 sm:px-6">
                <div className="text-sm font-medium text-[var(--text-primary)]">{p.name}</div>
                <div className="mt-0.5 text-xs text-[var(--text-muted)]">{p.detail}</div>
              </div>
            ))}
          </div>
        </section>

        {/* 4. Editorial 3-Column Metrics Strip */}
        <section aria-label="Protocol metrics" className="editorial-divider">
          <div className="grid grid-cols-1 divide-y md:divide-y-0 md:grid-cols-3 divide-[var(--border-hairline)] md:divide-x">
            {[
              {
                kicker: "MAKER LIMIT FEE",
                value: "0.00%",
                caption: "Zero maker fees on CLOB limit orders + 25% fee rebates.",
              },
              {
                kicker: "HOLD-TO-EARN YIELD",
                value: "4.5%–28.2%",
                caption: "Yield-bearing outcome shares + delta-neutral stock funding vaults.",
              },
              {
                kicker: "SOLANA EXECUTION",
                value: `~${state.solana.avgConfirmMs}ms`,
                caption: `Est. $${state.solana.estimatedTxFeeUsd} network fee · 2h on-chain Merkle roots.`,
              },
            ].map((stat) => (
              <div key={stat.kicker} className="px-5 py-10 sm:px-10 lg:px-12 space-y-2">
                <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  {stat.kicker}
                </div>
                <div className="font-mono text-[clamp(2.25rem,4vw,3.25rem)] font-medium leading-[1.05] tracking-[-0.03em] text-[var(--text-primary)] tabular-nums">
                  {stat.value}
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  {stat.caption}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 5. Live Prediction Markets Snapshot Grid */}
        <section
          aria-labelledby="live-markets-heading"
          className="editorial-divider px-5 py-12 sm:px-10 sm:py-16 lg:px-12 space-y-8"
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                LIVE ORDERBOOK &amp; PM-AMM
              </div>
              <h2
                id="live-markets-heading"
                className="text-[clamp(1.75rem,3.2vw,2.4rem)] font-medium leading-[1.12] tracking-[-0.03em]"
              >
                <span className="text-[var(--text-primary)]">Active 5m, 15m &amp; 1h rounds. </span>
                <span className="text-[var(--text-secondary)]">Deterministic settlement.</span>
              </h2>
            </div>

            <Link href="/markets">
              <Button variant="secondary" size="md">
                View All Markets <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
              </Button>
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {featuredMarkets.length === 0
              ? Array.from({ length: 6 }).map((_, idx) => <SkeletonCard key={idx} lines={3} />)
              : featuredMarkets.map((mkt) => {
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
                    <Link
                      key={mkt.seriesId}
                      href={`/markets?m=${mkt.seriesId}`}
                      aria-label={`${mkt.config.title}, Yes ${yesCents} cents, No ${noCents} cents`}
                      className="block group"
                    >
                      <Card
                        padding="md"
                        interactive
                        style={assetTileGradient(mkt.config.symbol)}
                        className="flex h-full flex-col justify-between gap-5"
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

                        <div className="space-y-2.5">
                          <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                            <div
                              className="h-full transition-all duration-300 bg-[var(--yes-color)]"
                              style={{ width: `${yesCents}%` }}
                            />
                            <div
                              className="h-full transition-all duration-300 bg-[var(--no-color)]"
                              style={{ width: `${noCents}%` }}
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2 font-mono text-xs font-medium tabular-nums">
                            <div className="rounded-lg bg-[var(--yes-bg)] border border-[var(--yes-color)]/20 py-2 text-center text-[var(--yes-color)]">
                              YES {yesCents}¢
                            </div>
                            <div className="rounded-lg bg-[var(--no-bg)] border border-[var(--no-color)]/20 py-2 text-center text-[var(--no-color)]">
                              NO {noCents}¢
                            </div>
                          </div>
                        </div>
                      </Card>
                    </Link>
                  );
                })}
          </div>
        </section>

        {/* 6. Perpetual Futures Preview Strip */}
        <section
          aria-labelledby="perps-preview-heading"
          className="editorial-divider px-5 py-12 sm:px-10 sm:py-16 lg:px-12 space-y-8"
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                PERPETUAL FUTURES · UP TO 50X
              </div>
              <h2
                id="perps-preview-heading"
                className="text-[clamp(1.75rem,3.2vw,2.4rem)] font-medium leading-[1.12] tracking-[-0.03em]"
              >
                <span className="text-[var(--text-primary)]">SOL, BTC &amp; ETH perps. </span>
                <span className="text-[var(--text-secondary)]">Pair with Voltz Shield.</span>
              </h2>
            </div>

            <Link href="/perps">
              <Button variant="secondary" size="md">
                Open Perps Terminal <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
              </Button>
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {state.perpMarkets.map((pm) => {
              const up = pm.change24hPct >= 0;
              return (
                <Link key={pm.marketId} href={`/perps?m=${pm.marketId}`} className="block group">
                  <Card
                    padding="md"
                    interactive
                    style={assetTileGradient(pm.symbol)}
                    className="flex items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-[var(--text-primary)]">
                          {pm.marketId}
                        </span>
                        <Badge variant="default">50x</Badge>
                      </div>
                      <div className="font-mono text-2xl font-medium tracking-[-0.02em] text-[var(--text-primary)] tabular-nums">
                        $
                        {pm.markPrice.toLocaleString("en-US", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </div>
                      <div className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                        24h Vol ${(pm.volume24hUsd / 1_000_000).toFixed(1)}M · Funding{" "}
                        {pm.fundingRateHourlyPct >= 0 ? "+" : ""}
                        {pm.fundingRateHourlyPct}%/h
                      </div>
                    </div>

                    <div className="flex flex-col items-end justify-between gap-3 shrink-0">
                      <Badge variant={up ? "yes" : "no"}>
                        {up ? "+" : ""}
                        {pm.change24hPct.toFixed(2)}%
                      </Badge>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors">
                        <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.6} />
                        Trade →
                      </span>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        </section>
        {/* 7. Hold-to-Earn Tokenized Stocks & Crypto Gradient Tiles */}
        <section
          aria-labelledby="stock-earn-heading"
          className="editorial-divider px-5 py-12 sm:px-10 sm:py-16 lg:px-12 space-y-8"
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                HOLD-TO-EARN · DELTA-NEUTRAL STOCK &amp; CRYPTO VAULTS
              </div>
              <h2
                id="stock-earn-heading"
                className="text-[clamp(1.75rem,3.2vw,2.4rem)] font-medium leading-[1.12] tracking-[-0.03em]"
              >
                <span className="text-[var(--text-primary)]">Earn on tokenized stocks. </span>
                <span className="text-[var(--text-secondary)]">1x Spot + 1x Short Perp.</span>
              </h2>
            </div>

            <Link href="/vault#earn-stocks">
              <Button variant="volt" size="md">
                Open Earn Vaults <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.8} />
              </Button>
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STOCK_EARN_TILES.map((t) => (
              <Link key={t.symbol} href="/vault#earn-stocks" className="block group">
                <Card
                  padding="md"
                  interactive
                  style={{ background: t.glow }}
                  className="flex h-full flex-col justify-between gap-5"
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
                    <div className="text-xs text-[var(--text-secondary)]">{t.name}</div>
                  </div>
                  <div className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-2.5 text-[11px] text-[var(--text-muted)]">
                    <span>Delta-Neutral</span>
                    <span className="font-medium text-[var(--text-primary)] group-hover:underline">
                      Deposit →
                    </span>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
