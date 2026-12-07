"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  GitBranch,
  Layers,
  Shield,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useVolt } from "@/context/VoltContext";
import { Badge, Button, Card, Tabs } from "@/components/ui";

type DeskTab = "PREDICTIONS" | "STOCK_YIELD" | "PERP_SHIELD";
type BoardTab = "ROUNDS" | "EVENTS" | "VAULTS";

const CURATED_EVENTS = [
  {
    id: "IPO-STRIPE-VAL",
    category: "IPO",
    ticker: "STRIPE",
    title: "Stripe debut market cap above $85B on IPO day?",
    yesCents: 62,
    meta: "SEC S-1 · 24h Dispute",
  },
  {
    id: "MACRO-FED-RATE",
    category: "MACRO",
    ticker: "FOMC",
    title: "FOMC next meeting cuts target rate by >= 25 bps?",
    yesCents: 58,
    meta: "Federal Reserve · Zero-Liq",
  },
  {
    id: "CAT-NVDA-EARNINGS",
    category: "CATALYST",
    ticker: "NVDA",
    title: "NVDA post-earnings 24h move exceeds +7.5%?",
    yesCents: 47,
    meta: "Hist. Avg ±9.0% · Up 5/8",
  },
  {
    id: "MACRO-SOL-ETF",
    category: "MACRO",
    ticker: "SOL-ETF",
    title: "US Spot Solana ETF receives SEC S-1 effectiveness?",
    yesCents: 64,
    meta: "SEC EDGAR · Auto-USDC",
  },
  {
    id: "EQ-AAPL-AI",
    category: "EQUITIES",
    ticker: "AAPL",
    title: "AAPL post-earnings 24h close exceeds +4.5%?",
    yesCents: 52,
    meta: "Pyth AAPL/USD · 24h Dispute",
  },
  {
    id: "MACRO-GOLD-3200",
    category: "MACRO",
    ticker: "XAU",
    title: "Gold (XAU/USD) Pyth TWAP breaks $3,200/oz?",
    yesCents: 49,
    meta: "Pyth XAU/USD · Max Loss = Stake",
  },
];

const STOCK_VAULTS = [
  { symbol: "NVDAx", name: "NVIDIA Tokenized Equity", apy: "21.6%", funding: "18.4%", fees: "3.2%", tag: "SPL + USDC" },
  { symbol: "TSLAx", name: "Tesla Tokenized Equity", apy: "28.2%", funding: "24.1%", fees: "4.1%", tag: "SPL + USDC" },
  { symbol: "AAPLx", name: "Apple Tokenized Equity", apy: "11.7%", funding: "9.8%", fees: "1.9%", tag: "SPL + USDC" },
  { symbol: "SOL", name: "Solana Delta-Neutral Vault", apy: "19.4%", funding: "15.6%", fees: "3.8%", tag: "1x Spot + Short" },
  { symbol: "ETH", name: "Ethereum Delta-Neutral Vault", apy: "13.7%", funding: "11.2%", fees: "2.5%", tag: "1x Spot + Short" },
  { symbol: "BTC", name: "Bitcoin Delta-Neutral Vault", apy: "12.5%", funding: "10.4%", fees: "2.1%", tag: "1x Spot + Short" },
];

export default function HomePage() {
  const { state, backendLive } = useVolt();
  const [deskTab, setDeskTab] = useState<DeskTab>("PREDICTIONS");
  const [boardTab, setBoardTab] = useState<BoardTab>("ROUNDS");
  const [ticketStake, setTicketStake] = useState<number>(100);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const primaryRound = state.markets[0];
  const primarySpot = primaryRound ? state.oracles[primaryRound.config.symbol]?.price ?? 0 : 0;
  const primaryYes = primaryRound ? primaryRound.yesPrice : 0.54;
  const primaryYesCents = Math.round(primaryYes * 100);
  const estShares = ticketStake / Math.max(0.05, primaryYes);
  const bonusShares30d = (ticketStake * 0.045 * (30 / 365)) / Math.max(0.05, primaryYes);
  const solSpot = state.oracles.SOL?.price ?? 72.01;
  const featuredRounds = state.markets.slice(0, 6);

  return (
    <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
      <div className="editorial-rail">
        {/* ================================================================
            1. ASYMMETRIC 12-COLUMN EDITORIAL HERO + LIVE DESK PREVIEW
            ================================================================ */}
        <section
          aria-labelledby="voltz-hero-heading"
          className="relative px-5 py-14 sm:px-10 sm:py-20 lg:px-12 lg:py-24"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-halftone-grid opacity-20"
          />

          <div className="relative grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
            {/* Left 7 Cols: Editorial Typography & Launch App CTA */}
            <div className="space-y-7 lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--text-muted)]">
                  SOLANA DEVNET · UNIFIED MARGIN PROTOCOL
                </span>
                <Badge variant={backendLive ? "yes" : "default"} dot>
                  {backendLive ? "Pyth Oracle Live" : "Standby Feed"}
                </Badge>
              </div>

              <h1
                id="voltz-hero-heading"
                className="text-[clamp(2.45rem,4.9vw,4.15rem)] font-medium leading-[1.04] tracking-[-0.035em]"
              >
                <span className="text-[var(--text-primary)]">
                  Event predictions, stock funding yield, and 50x perps.{" "}
                </span>
                <span className="text-[var(--text-secondary)]">
                  One unified margin account.
                </span>
              </h1>

              <p className="max-w-xl text-[15px] leading-[1.6] text-[var(--text-secondary)]">
                Deposit <strong className="font-medium text-[var(--text-primary)]">USDC, SOL, or tokenized equity SPL mints</strong>{" "}
                into your personal seed-derived Solana sub-account. Trade zero-liquidation event
                markets, delta-neutral stock vaults, and hedged perpetuals with 0% maker fees.
              </p>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link href="/markets" className="w-full sm:w-auto">
                  <Button variant="volt" size="lg" fullWidth>
                    Launch App <ArrowRight className="h-4 w-4" strokeWidth={2} />
                  </Button>
                </Link>
                <Link href="/vault#earn-stocks" className="w-full sm:w-auto">
                  <Button variant="secondary" size="lg" fullWidth>
                    Explore Stock Yield
                  </Button>
                </Link>
              </div>

              {/* Architectural Spec Strip */}
              <div className="grid grid-cols-2 gap-4 border-t border-[var(--border-hairline)] pt-6 sm:grid-cols-4 text-xs">
                {[
                  { label: "Maker Fee", value: "0.00%" },
                  { label: "Stock Vaults", value: "Up to 28.2%" },
                  { label: "Credit LTV", value: "Up to 35%" },
                  { label: "Finality", value: `~${state.solana.avgConfirmMs}ms` },
                ].map((spec) => (
                  <div key={spec.label} className="space-y-0.5 tabular-nums">
                    <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                      {spec.label}
                    </div>
                    <div className="font-mono text-sm font-medium text-[var(--text-primary)]">
                      {spec.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right 5 Cols: Clean Matte Interactive Terminal Preview */}
            <div id="interactive-preview" className="lg:col-span-5 scroll-mt-20">
              <Card padding="md" className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    LIVE DESK PREVIEW
                  </span>
                  <Badge variant="default">Solana Devnet</Badge>
                </div>

                <Tabs<DeskTab>
                  fullWidth
                  size="sm"
                  ariaLabel="Preview desk module"
                  value={deskTab}
                  onChange={setDeskTab}
                  items={[
                    { value: "PREDICTIONS", label: "Predictions" },
                    { value: "STOCK_YIELD", label: "Stock Yield" },
                    { value: "PERP_SHIELD", label: "Perp + Shield" },
                  ]}
                />

                {deskTab === "PREDICTIONS" && (
                  <div className="space-y-4 text-xs tabular-nums">
                    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-medium text-[var(--text-primary)]">
                          {primaryRound?.seriesId ?? "BTC-5M"}
                        </span>
                        <span className="font-mono text-[var(--text-secondary)]">
                          Spot ${primarySpot.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div className="text-[13px] font-medium text-[var(--text-primary)]">
                        {primaryRound?.config.title ?? "Bitcoin above strike in 5m?"}
                      </div>
                      <div className="space-y-1.5 pt-0.5">
                        <div className="flex justify-between font-mono text-[11px]">
                          <span className="text-[var(--yes-color)]">YES {primaryYesCents}¢</span>
                          <span className="text-[var(--no-color)]">NO {100 - primaryYesCents}¢</span>
                        </div>
                        <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                          <div
                            className="bg-[var(--yes-color)] transition-all duration-300"
                            style={{ width: `${primaryYesCents}%` }}
                          />
                          <div
                            className="bg-[var(--no-color)] transition-all duration-300"
                            style={{ width: `${100 - primaryYesCents}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      {[50, 100, 250, 500].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setTicketStake(amt)}
                          className={[
                            "rounded-lg border py-1.5 font-mono text-[11px] font-medium transition-colors cursor-pointer",
                            ticketStake === amt
                              ? "border-[var(--volt-border)] bg-[var(--volt-soft)] text-[var(--volt-text-accent)]"
                              : "border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                          ].join(" ")}
                        >
                          ${amt}
                        </button>
                      ))}
                    </div>

                    <div className="space-y-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)] p-3 font-mono text-[11px]">
                      <div className="flex justify-between">
                        <span className="font-sans text-[var(--text-muted)]">Est. YES Shares</span>
                        <span className="text-[var(--text-primary)]">{estShares.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="font-sans text-[var(--text-muted)]">
                          Bonus Yield Shares (4.5% APY)
                        </span>
                        <span className="text-[var(--yes-color)]">+{bonusShares30d.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between border-t border-[var(--border-hairline)] pt-1.5">
                        <span className="font-sans font-medium text-[var(--text-primary)]">
                          Payout if YES Wins
                        </span>
                        <span className="font-semibold text-[var(--yes-color)]">
                          ${(estShares + bonusShares30d).toFixed(2)} USDC
                        </span>
                      </div>
                    </div>

                    <Link href="/markets" className="block">
                      <Button variant="primary" size="md" fullWidth>
                        Open Markets Desk <ArrowUpRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  </div>
                )}

                {deskTab === "STOCK_YIELD" && (
                  <div className="space-y-3.5 text-xs tabular-nums">
                    <div className="divide-y divide-[var(--border-hairline)] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
                      {STOCK_VAULTS.slice(0, 4).map((v) => (
                        <div
                          key={v.symbol}
                          className="flex items-center justify-between px-3.5 py-2.5"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-medium text-[var(--text-primary)]">
                                {v.symbol}
                              </span>
                              <span className="text-[10px] text-[var(--text-muted)]">{v.tag}</span>
                            </div>
                            <div className="text-[11px] text-[var(--text-secondary)]">
                              1x Spot + 1x Short Perp
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-mono font-semibold text-[var(--yes-color)]">
                              {v.apy}
                            </div>
                            <div className="text-[10px] text-[var(--text-muted)]">Est. APY</div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <Link href="/vault#earn-stocks" className="block">
                      <Button variant="primary" size="md" fullWidth>
                        Deposit USDC or SPL Mint <ArrowUpRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  </div>
                )}

                {deskTab === "PERP_SHIELD" && (
                  <div className="space-y-3.5 text-xs tabular-nums">
                    <div className="space-y-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-medium text-[var(--text-primary)]">
                          Leg 1 · SOL-PERP
                        </span>
                        <Badge variant="yes">LONG 10x · ${solSpot.toFixed(2)}</Badge>
                      </div>
                      <div className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-2">
                        <span className="font-mono font-medium text-[var(--text-primary)]">
                          Leg 2 · SOL-15M Shield
                        </span>
                        <Badge variant="no">NO Wick Hedge</Badge>
                      </div>
                      <div className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-2 text-[11px]">
                        <span className="text-[var(--text-muted)]">Odds-Armed Auto-Exit</span>
                        <span className="font-mono text-[var(--text-primary)]">
                          2-Tick Anti-Whipsaw
                        </span>
                      </div>
                    </div>

                    <Link href="/perps" className="block">
                      <Button variant="primary" size="md" fullWidth>
                        Open 50x Perps Desk <ArrowUpRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  </div>
                )}
              </Card>
            </div>
          </div>
        </section>

        {/* ================================================================
            2. 3-COLUMN ARCHITECTURAL HAIRLINE MATRIX (DESIGN.md)
            ================================================================ */}
        <section aria-label="Core protocol primitives" className="editorial-divider">
          <div className="grid grid-cols-1 divide-y lg:divide-y-0 lg:grid-cols-3 divide-[var(--border-hairline)] lg:divide-x">
            {/* Column 01: Smart Liquidity Router & Orderbook */}
            <div className="flex flex-col justify-between gap-7 px-5 py-10 sm:px-8 lg:px-10">
              <div className="space-y-2.5">
                <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  01 · SMART LIQUIDITY ROUTER
                </div>
                <h2 className="text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                  0% maker CLOB + Dynamic Gaussian pm-AMM.
                </h2>
                <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  Splits execution across Voltz CLOB, Voltz Dynamic pm-AMM, and Spark Devnet pm-AMM
                  to cut LVR by 72.8% vs standard CPMM pools.
                </p>
              </div>

              {/* Crisp Matte Micro-Orderbook */}
              <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] p-3 space-y-2 font-mono text-[11px] tabular-nums">
                <div className="flex items-center justify-between text-[10px] font-sans uppercase tracking-wider text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1">
                    <GitBranch className="h-3 w-3 text-[var(--volt-text-accent)]" />
                    3-Venue Split
                  </span>
                  <span className="text-[var(--yes-color)]">+40 bps vs CPMM</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    {[
                      { p: "53¢", s: "420", w: 82 },
                      { p: "52¢", s: "680", w: 100 },
                    ].map((b) => (
                      <div
                        key={b.p}
                        className="relative flex justify-between overflow-hidden rounded bg-[var(--bg-elevated)] px-2 py-1"
                      >
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-0 left-0 bg-[var(--yes-bg)]"
                          style={{ width: `${b.w}%` }}
                        />
                        <span className="relative text-[var(--yes-color)]">{b.p}</span>
                        <span className="relative text-[var(--text-primary)]">{b.s}</span>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-1">
                    {[
                      { p: "55¢", s: "390", w: 74 },
                      { p: "56¢", s: "610", w: 94 },
                    ].map((a) => (
                      <div
                        key={a.p}
                        className="relative flex justify-between overflow-hidden rounded bg-[var(--bg-elevated)] px-2 py-1"
                      >
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-0 right-0 bg-[var(--no-bg)]"
                          style={{ width: `${a.w}%` }}
                        />
                        <span className="relative text-[var(--no-color)]">{a.p}</span>
                        <span className="relative text-[var(--text-primary)]">{a.s}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <Link
                href="/markets"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] hover:underline underline-offset-4"
              >
                Explore Markets Terminal <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {/* Column 02: Zero-Liquidation & Prediction Credit */}
            <div className="flex flex-col justify-between gap-7 px-5 py-10 sm:px-8 lg:px-10">
              <div className="space-y-2.5">
                <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  02 · CAPITAL EFFICIENCY
                </div>
                <h2 className="text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                  Zero-liquidation caps &amp; 35% LTV credit.
                </h2>
                <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  Hold through earnings gaps without stop-outs, borrow instant USDC against open
                  YES/NO shares, or stack 2–3 uncorrelated Combo legs.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] p-3 text-xs tabular-nums">
                <div className="rounded-md bg-[var(--bg-elevated)] p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    Max Loss
                  </div>
                  <div className="mt-0.5 font-mono font-medium text-[var(--text-primary)]">
                    Posted Stake
                  </div>
                </div>
                <div className="rounded-md bg-[var(--bg-elevated)] p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    Liquidation
                  </div>
                  <div className="mt-0.5 font-mono font-medium text-[var(--yes-color)]">None</div>
                </div>
                <div className="rounded-md bg-[var(--bg-elevated)] p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    Credit Line
                  </div>
                  <div className="mt-0.5 font-mono font-medium text-[var(--text-primary)]">
                    Up to 35% LTV
                  </div>
                </div>
                <div className="rounded-md bg-[var(--bg-elevated)] p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    Valuation
                  </div>
                  <div className="mt-0.5 font-mono font-medium text-[var(--text-secondary)]">
                    min(S, E, F)
                  </div>
                </div>
              </div>

              <Link
                href="/portfolio"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] hover:underline underline-offset-4"
              >
                Open Portfolio &amp; Credit <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {/* Column 03: Signature Warm-Ivory Auto-Settlement Receipt */}
            <div className="flex flex-col justify-between gap-7 px-5 py-10 sm:px-8 lg:px-10">
              <div className="space-y-2.5">
                <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  03 · VERIFIABLE SETTLEMENT
                </div>
                <h2 className="text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                  Pyth TWAP payouts &amp; 2-hour Merkle roots.
                </h2>
                <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  Every market publishes its primary oracle, 5-stage settlement pipeline, 24h
                  dispute safety, 100% invalid refund, and SHA-256 match proofs.
                </p>
              </div>

              <div className="px-1 py-1">
                <div className="-rotate-1 rounded-xl bg-[var(--receipt-bg)] text-[var(--receipt-fg)] p-4 shadow-[0_24px_64px_rgba(0,0,0,0.45)] space-y-2 tabular-nums">
                  <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.12em] opacity-70">
                    <span>Auto-Settlement Receipt</span>
                    <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
                  </div>
                  <div className="font-mono text-2xl font-semibold tracking-[-0.03em]">
                    +184.50 USDC
                  </div>
                  <div className="flex items-center justify-between border-t border-current/15 pt-2 font-mono text-[11px] opacity-80">
                    <span>Pyth 5-Tick TWAP</span>
                    <span>Merkle ✓</span>
                  </div>
                </div>
              </div>

              <Link
                href="/docs#match-verifier"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] hover:underline underline-offset-4"
              >
                Verify 2h Merkle Proofs <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </section>

        {/* ================================================================
            3. TABBED MATTE INSTITUTIONAL MARKET DIRECTORY
            ================================================================ */}
        <section
          id="gradient-markets"
          aria-labelledby="market-directory-heading"
          className="editorial-divider scroll-mt-16 px-5 py-14 sm:px-10 sm:py-18 lg:px-12 space-y-8"
        >
          <div id="stock-earn" className="scroll-mt-20 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                UNIFIED MARKET DIRECTORY
              </div>
              <h2
                id="market-directory-heading"
                className="text-[clamp(1.75rem,3.2vw,2.45rem)] font-medium leading-[1.12] tracking-[-0.03em]"
              >
                <span className="text-[var(--text-primary)]">Live markets &amp; vaults. </span>
                <span className="text-[var(--text-secondary)]">Zero fake TVL or volume.</span>
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Tabs<BoardTab>
                size="sm"
                ariaLabel="Market directory view"
                value={boardTab}
                onChange={setBoardTab}
                items={[
                  { value: "ROUNDS", label: "5m–1h Rounds" },
                  { value: "EVENTS", label: "IPO, Macro & Equities" },
                  { value: "VAULTS", label: "Stock Yield Vaults" },
                ]}
              />
            </div>
          </div>

          {boardTab === "ROUNDS" && (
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
                      interactive
                      className="flex h-full flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Badge variant="ivory">
                              {mkt.config.symbol} · {mkt.config.timeframe}
                            </Badge>
                            <Badge variant="default">Up to {mkt.config.maxLeverage}x</Badge>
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

                        <div className="flex items-center justify-between font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                          <span>
                            Strike{" "}
                            <strong className="text-[var(--text-primary)]">
                              ${mkt.strikePrice.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                            </strong>
                          </span>
                          <span>
                            Spot{" "}
                            <strong className="text-[var(--text-primary)]">
                              ${spot.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                            </strong>
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 font-mono text-xs font-medium tabular-nums">
                        <div className="rounded-lg border border-[var(--yes-color)]/25 bg-[var(--yes-bg)] py-2 text-center text-[var(--yes-color)]">
                          YES {yesCents}¢
                        </div>
                        <div className="rounded-lg border border-[var(--no-color)]/25 bg-[var(--no-bg)] py-2 text-center text-[var(--no-color)]">
                          NO {noCents}¢
                        </div>
                      </div>
                    </Card>
                  </Link>
                );
              })}
            </div>
          )}

          {boardTab === "EVENTS" && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {CURATED_EVENTS.map((ev) => (
                <Link key={ev.id} href="/markets" className="block group">
                  <Card
                    padding="md"
                    interactive
                    className="flex h-full flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant={ev.category === "IPO" ? "ivory" : "default"}>
                          {ev.category}
                        </Badge>
                        <span className="font-mono text-xs text-[var(--text-muted)]">
                          {ev.ticker}
                        </span>
                      </div>
                      <h3 className="text-[15px] font-medium leading-snug text-[var(--text-primary)] group-hover:underline underline-offset-4">
                        {ev.title}
                      </h3>
                      <div className="text-xs text-[var(--text-secondary)]">{ev.meta}</div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 font-mono text-xs font-medium tabular-nums">
                      <div className="rounded-lg border border-[var(--yes-color)]/25 bg-[var(--yes-bg)] py-2 text-center text-[var(--yes-color)]">
                        YES {ev.yesCents}¢
                      </div>
                      <div className="rounded-lg border border-[var(--no-color)]/25 bg-[var(--no-bg)] py-2 text-center text-[var(--no-color)]">
                        NO {100 - ev.yesCents}¢
                      </div>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          )}

          {boardTab === "VAULTS" && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {STOCK_VAULTS.map((v) => (
                <Link key={v.symbol} href="/vault#earn-stocks" className="block group">
                  <Card
                    padding="md"
                    interactive
                    className="flex h-full flex-col justify-between gap-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-[var(--text-primary)]">
                            {v.symbol}
                          </span>
                          <Badge variant="default">{v.tag}</Badge>
                        </div>
                        <div className="mt-1 text-xs text-[var(--text-secondary)]">{v.name}</div>
                      </div>
                      <div className="text-right tabular-nums">
                        <div className="font-mono text-xl font-medium text-[var(--yes-color)]">
                          {v.apy}
                        </div>
                        <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                          Est. APY
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-3 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                      <span>Funding {v.funding} · Fees {v.fees}</span>
                      <span className="font-sans font-medium text-[var(--text-primary)] group-hover:underline">
                        Deposit →
                      </span>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* ================================================================
            4. 4-COLUMN CUSTODY & INFRASTRUCTURE RAIL + CLEAN CLOSING BAND
            ================================================================ */}
        <section aria-label="Custody and infrastructure" className="editorial-divider">
          <div className="grid grid-cols-1 divide-y sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 divide-[var(--border-hairline)] sm:divide-x">
            {[
              {
                icon: Wallet,
                title: "Seed-Derived Sub-Accounts",
                desc: "Direct Devnet SOL, USDC & SPL stock custody verified purely on-chain.",
              },
              {
                icon: Layers,
                title: "Permissionless Listing",
                desc: "List any Pyth or DEX 30m TWAP token with auto-sunset 100% LP refund.",
              },
              {
                icon: ShieldCheck,
                title: "Privy + WalletConnect",
                desc: "Verified Google OAuth, Email OTP, WalletConnect QR, Phantom & Solflare.",
              },
              {
                icon: Shield,
                title: "Anchor Devnet PDAs",
                desc: "2-hour SHA-256 Merkle batch roots, dispute windows & $0.000000 drift.",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="px-5 py-7 sm:px-6 space-y-2">
                  <Icon className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.6} />
                  <div className="text-sm font-medium text-[var(--text-primary)]">{item.title}</div>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        <section
          aria-label="Launch Voltz App"
          className="editorial-divider bg-[var(--bg-surface)] px-5 py-12 sm:px-10 lg:px-12"
        >
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1.5 max-w-xl">
              <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                SOLANA DEVNET LIVE
              </div>
              <h2 className="text-2xl sm:text-3xl font-medium tracking-[-0.03em]">
                <span className="text-[var(--text-primary)]">Enter the Voltz terminal. </span>
                <span className="text-[var(--text-secondary)]">Trade with unified margin.</span>
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link href="/markets">
                <Button variant="volt" size="lg">
                  Launch Voltz App <ArrowRight className="h-4 w-4" strokeWidth={2} />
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
  );
}
