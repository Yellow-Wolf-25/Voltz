"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Clock, ShieldCheck, Sparkles, TrendingUp, Zap } from "lucide-react";
import { useVolt } from "@/context/VoltContext";

export default function HomePage() {
  const { state, backendLive, setAuthModalOpen, isAuthenticated } = useVolt();
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Pick 6 clean featured markets (BTC/ETH/SOL across 5m, 15m, 1h)
  const featuredMarkets = state.markets.slice(0, 6);

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 sm:py-12 space-y-12 sm:space-y-16">
      {/* Clean Voltz Hero Section */}
      <section aria-labelledby="hero-heading" className="grid grid-cols-1 items-center gap-8 lg:gap-10 lg:grid-cols-12">
        <div className="space-y-5 sm:space-y-6 lg:col-span-6">
          <div
            className="inline-flex max-w-full items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold"
            style={{
              backgroundColor: "var(--volt-soft)",
              border: "1px solid var(--volt-border)",
            }}
          >
            <Zap className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              Built on Solana • Dynamic pm-AMM × Hybrid Orderbook
            </span>
            <span
              className="hidden sm:inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold"
              style={{
                backgroundColor: backendLive ? "var(--yes-soft)" : "var(--bg-elevated)",
                color: backendLive ? "var(--yes-color)" : "var(--text-secondary)",
              }}
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full"
                style={{
                  backgroundColor: backendLive ? "var(--yes-color)" : "var(--text-muted)",
                }}
              />
              {backendLive ? "Devnet Live" : "Standby"}
            </span>
          </div>

          <h1
            id="hero-heading"
            className="text-3xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl"
          >
            Predict Short-Term Crypto.{" "}
            <span
              className="inline-block rounded-xl px-2.5 py-0.5"
              style={{ backgroundColor: "var(--volt)", color: "#09090B" }}
            >
              Trade Perps.
            </span>{" "}
            Zero Clutter.
          </h1>

          <p className="max-w-xl text-sm sm:text-base leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Trade <strong>5m, 15m, and 1h</strong> outcomes on BTC, ETH, and SOL with optional{" "}
            <strong>1x–10x Voltz Boost</strong>, or go up to <strong>50x</strong> on perpetual futures. Enjoy{" "}
            <strong>0% Maker fees</strong>, boundary-safe dynamic taker fees, and{" "}
            <strong>6.80% APY</strong> on open collateral.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/markets"
              className="volt-btn inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-3 sm:py-3.5 text-sm shadow-sm w-full sm:w-auto"
            >
              Explore Predictions <ArrowRight className="h-4 w-4" />
            </Link>

            <Link
              href="/perps"
              className="inline-flex items-center justify-center gap-2 rounded-xl px-5 sm:px-6 py-3 sm:py-3.5 text-sm font-bold transition hover:opacity-90 w-full sm:w-auto"
              style={{
                backgroundColor: "var(--bg-surface)",
                border: "1px solid var(--border-strong)",
              }}
            >
              Trade SOL / BTC / ETH Perps
            </Link>

            {!isAuthenticated && (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-2 py-2 text-xs font-bold underline cursor-pointer hover:opacity-80"
                style={{ color: "var(--text-secondary)" }}
              >
                Sign in with Gmail →
              </button>
            )}
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="volt-card overflow-hidden p-2 shadow-xl">
            <img
              src="/images/hero-volt.svg"
              alt="Voltz — Leveraged Prediction Markets & Perpetuals"
              className="w-full rounded-xl"
            />
          </div>
        </div>
      </section>

      {/* Clean 4-Metric Protocol Strip */}
      <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          {
            label: "Unified Vault TVL",
            value: `$${state.lpVault.tvlUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}`,
            sub: "Backs Predictions + Perps",
          },
          {
            label: "Maker Limit Fee",
            value: "0.00%",
            sub: "+ 25% Taker Fee Rebate",
          },
          {
            label: "Open Position Yield",
            value: `${state.feeConfig.collateralYieldApyPct.toFixed(2)}% APY`,
            sub: "Accrues live every second",
          },
          {
            label: "Solana Execution",
            value: `~${state.solana.avgConfirmMs}ms`,
            sub: `$${state.solana.estimatedTxFeeUsd} network fee`,
          },
        ].map((stat) => (
          <div key={stat.label} className="volt-card p-4 sm:p-5">
            <div className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
              {stat.label}
            </div>
            <div className="mt-1.5 font-mono text-xl sm:text-2xl font-extrabold tabular-nums">
              {stat.value}
            </div>
            <div className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
              {stat.sub}
            </div>
          </div>
        ))}
      </section>

      {/* Clean Prediction Market Cards */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight">
              Live 5m • 15m • 1h Prediction Markets
            </h2>
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              Deterministic settlement • Early cash-out anytime • Optional 1x–10x Boost leverage
            </p>
          </div>
          <Link
            href="/markets"
            className="inline-flex items-center gap-1.5 text-sm font-bold hover:underline"
          >
            View all 9 markets <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {featuredMarkets.length === 0
            ? Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="volt-card p-5 space-y-4" aria-hidden="true">
                  <div className="flex justify-between">
                    <div className="volt-skeleton h-6 w-28" />
                    <div className="volt-skeleton h-5 w-16" />
                  </div>
                  <div className="volt-skeleton h-5 w-3/4" />
                  <div className="volt-skeleton h-2 w-full" />
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="volt-skeleton h-10" />
                    <div className="volt-skeleton h-10" />
                  </div>
                </div>
              ))
            : featuredMarkets.map((mkt) => {
                const spot = state.oracles[mkt.config.symbol].price;
                const secsLeft = Math.max(0, Math.floor((mkt.expiryMs - nowMs) / 1000));
                const mins = Math.floor(secsLeft / 60);
                const secs = secsLeft % 60;
                const yesCents = Math.round(mkt.yesPrice * 100);
                const noCents = 100 - yesCents;

                return (
                  <Link
                    key={mkt.seriesId}
                    href={`/markets?m=${mkt.seriesId}`}
                    aria-label={`${mkt.config.title}, Yes ${yesCents} cents, No ${noCents} cents`}
                    className="volt-card-hover flex flex-col justify-between p-5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span
                            className="rounded-lg px-2.5 py-1 font-extrabold"
                            style={{ backgroundColor: "var(--volt)", color: "#09090B" }}
                          >
                            {mkt.config.symbol} • {mkt.config.timeframe}
                          </span>
                          <span
                            className="rounded-lg px-2 py-1 font-semibold"
                            style={{
                              backgroundColor: "var(--bg-elevated)",
                              color: "var(--text-secondary)",
                            }}
                          >
                            Up to {mkt.config.maxLeverage}x
                          </span>
                        </div>
                        <span
                          className="flex items-center gap-1 font-mono font-semibold tabular-nums shrink-0"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          <Clock className="h-3.5 w-3.5" />
                          {mins}m {String(secs).padStart(2, "0")}s
                        </span>
                      </div>

                      <h3 className="mt-3.5 text-base font-bold">{mkt.config.title}</h3>
                      <div
                        className="mt-1 flex items-center justify-between gap-2 text-xs tabular-nums"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        <span>
                          Strike:{" "}
                          <strong className="font-mono">
                            ${mkt.strikePrice.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                          </strong>
                        </span>
                        <span>
                          Live:{" "}
                          <strong className="font-mono">
                            ${spot.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                          </strong>
                        </span>
                      </div>
                    </div>

                    {/* Clean Dual Outcome Bar */}
                    <div className="mt-5 space-y-2.5">
                      <div
                        className="h-2 w-full overflow-hidden rounded-full"
                        style={{ backgroundColor: "var(--bg-muted)" }}
                      >
                        <div
                          className="h-full transition-all duration-300"
                          style={{ width: `${yesCents}%`, backgroundColor: "var(--yes-color)" }}
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 text-xs font-extrabold tabular-nums">
                        <div
                          className="rounded-xl py-2.5 text-center"
                          style={{ backgroundColor: "var(--yes-soft)", color: "var(--yes-color)" }}
                        >
                          Yes {yesCents}¢
                        </div>
                        <div
                          className="rounded-xl py-2.5 text-center"
                          style={{ backgroundColor: "var(--no-soft)", color: "var(--no-color)" }}
                        >
                          No {noCents}¢
                        </div>
                      </div>
                    </div>
                  </Link>
                );
              })}
        </div>
      </section>

      {/* Clean Perpetual Futures Preview Section */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight">
              Perpetual Futures (Up to 50x)
            </h2>
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              Deep liquidity on SOL, BTC, and ETH with 0% Maker fees and automated TP/SL
            </p>
          </div>
          <Link href="/perps" className="inline-flex items-center gap-1.5 text-sm font-bold hover:underline">
            Open Perps Terminal <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {state.perpMarkets.map((pm) => {
            const up = pm.change24hPct >= 0;
            return (
              <Link
                key={pm.marketId}
                href={`/perps?m=${pm.marketId}`}
                className="volt-card-hover flex items-center justify-between p-5"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-extrabold">{pm.marketId}</span>
                    <span
                      className="rounded-md px-2 py-0.5 text-[11px] font-bold"
                      style={{ backgroundColor: "var(--volt)", color: "#09090B" }}
                    >
                      50x
                    </span>
                  </div>
                  <div className="mt-1.5 font-mono text-2xl font-extrabold">
                    ${pm.markPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                  <div className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
                    24h Vol ${(pm.volume24hUsd / 1_000_000).toFixed(1)}M • Funding {pm.fundingRateHourlyPct >= 0 ? "+" : ""}
                    {pm.fundingRateHourlyPct}%/1h
                  </div>
                </div>

                <div className="text-right">
                  <span
                    className="inline-block rounded-lg px-2.5 py-1 font-mono text-xs font-bold"
                    style={{
                      backgroundColor: up ? "var(--yes-soft)" : "var(--no-soft)",
                      color: up ? "var(--yes-color)" : "var(--no-color)",
                    }}
                  >
                    {up ? "+" : ""}
                    {pm.change24hPct.toFixed(2)}%
                  </span>
                  <div className="mt-3 text-xs font-bold underline">Trade →</div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Simple 3-Card Architecture Value Prop */}
      <section className="grid grid-cols-1 gap-5 md:grid-cols-3">
        <div className="volt-card p-6 space-y-2.5">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-xl"
            style={{ backgroundColor: "var(--volt)", color: "#09090B" }}
          >
            <TrendingUp className="h-5 w-5" />
          </div>
          <h3 className="text-base font-extrabold">Voltz Boost + Early Exit</h3>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Trade 1x with zero liquidation risk, or apply 2x–10x Boost on 5m, 15m, and 1h outcomes and cash out early anytime before resolution.
          </p>
        </div>

        <div className="volt-card p-6 space-y-2.5">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-xl"
            style={{ backgroundColor: "var(--volt)", color: "#09090B" }}
          >
            <ShieldCheck className="h-5 w-5" />
          </div>
          <h3 className="text-base font-extrabold">Boundary-Safe Fees &amp; Yield</h3>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Makers pay 0.00% and earn rebates. Takers pay boundary-safe <code className="font-mono">min(p, 1-p)</code> fees, while open collateral earns 6.80% APY.
          </p>
        </div>

        <div className="volt-card p-6 space-y-2.5">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-xl"
            style={{ backgroundColor: "var(--volt)", color: "#09090B" }}
          >
            <Sparkles className="h-5 w-5" />
          </div>
          <h3 className="text-base font-extrabold">Gmail Login + Solana Speed</h3>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Sign in with Google/Email in one click (powered by Privy embedded Solana keys) or connect Phantom &amp; Solflare directly.
          </p>
        </div>
      </section>

      {/* Clean Footer */}
      <footer
        className="flex flex-wrap items-center justify-between gap-4 border-t pt-6 pb-8 text-xs"
        style={{ borderColor: "var(--border-color)", color: "var(--text-muted)" }}
      >
        <div className="flex items-center gap-2 font-semibold">
          <span>VOLTZ.</span>
          <span>•</span>
          <span>Solana Perps &amp; Prediction Markets Hackathon</span>
        </div>
        <div className="flex items-center gap-5 font-semibold">
          <Link href="/docs" className="inline-flex items-center gap-1 hover:underline">
            <BookOpen className="h-3.5 w-3.5" /> Documentation
          </Link>
          <a
            href={`https://solscan.io/account/${state.solana.programId}?cluster=${state.solana.cluster}`}
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono hover:underline"
          >
            Program: {state.solana.programId.slice(0, 6)}...{state.solana.programId.slice(-4)}
          </a>
        </div>
      </footer>
    </div>
  );
}
