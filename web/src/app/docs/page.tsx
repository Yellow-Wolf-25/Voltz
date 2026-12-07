"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Bot, Check, CheckCircle2, Copy, ExternalLink, GitBranch } from "lucide-react";
import { MatchVerifierCard } from "@/components/MatchVerifierCard";
import { Badge, Button, Card } from "@/components/ui";

const SECTIONS = [
  { id: "overview", num: "01", shortLabel: "Overview", label: "What is Voltz?" },
  { id: "modes", num: "02", shortLabel: "Modes", label: "Real Devnet vs. Demo" },
  { id: "predictions", num: "03", shortLabel: "Predictions", label: "5m/15m/1h Boost & Exits" },
  { id: "perps", num: "04", shortLabel: "Perps", label: "SOL, ETH & BTC Perps" },
  { id: "pm-amm", num: "05", shortLabel: "pm-AMM", label: "Dynamic pm-AMM & Fees" },
  { id: "auth-deploy", num: "06", shortLabel: "Auth & PDA", label: "Ed25519 Auth & Program" },
  { id: "v2-markets-shield", num: "07", shortLabel: "Catalyst & Shield", label: "IPO, Catalyst & Shield" },
  { id: "match-verifier", num: "08", shortLabel: "2h Verifier", label: "Verifiable 2h Matching" },
  { id: "router-agents", num: "09", shortLabel: "Router & Agents", label: "Smart Router & Agent SDK" },
];

const AGENT_BOT_CMD = "DRY_RUN=true npx tsx scripts/voltz-agent-bot.ts";

export default function DocsPage() {
  const [activeId, setActiveId] = useState<string>("overview");
  const [copiedBotCmd, setCopiedBotCmd] = useState(false);

  const handleCopyBotCmd = async () => {
    try {
      await navigator.clipboard.writeText(AGENT_BOT_CMD);
      setCopiedBotCmd(true);
      setTimeout(() => setCopiedBotCmd(false), 1800);
    } catch {
      // ignore clipboard error
    }
  };

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting);
        if (visible?.target?.id) {
          setActiveId(visible.target.id);
        }
      },
      { rootMargin: "-20% 0px -65% 0px", threshold: 0 }
    );

    SECTIONS.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, []);

  return (
    <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      {/* Mobile Quick Section Jump Bar */}
      <nav
        aria-label="Documentation sections"
        className="flex lg:hidden items-center gap-2 overflow-x-auto pb-2 border-b border-[var(--border-hairline)]"
      >
        {SECTIONS.map((s) => {
          const isActive = activeId === s.id;
          return (
            <a
              key={s.id}
              href={`#${s.id}`}
              onClick={() => setActiveId(s.id)}
              aria-current={isActive ? "location" : undefined}
              className={[
                "shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                isActive
                  ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                  : "border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              {s.num} · {s.shortLabel}
            </a>
          );
        })}
      </nav>

      {/* Two-Column Editorial Layout */}
      <div className="grid grid-cols-1 gap-8 lg:gap-10 lg:grid-cols-12">
        {/* Sticky Left TOC Rail */}
        <aside className="hidden lg:block lg:col-span-3">
          <div className="sticky top-24 space-y-5">
            <div className="space-y-1">
              <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Protocol Reference
              </div>
              <div className="text-sm font-medium text-[var(--text-primary)]">
                Voltz Architecture
              </div>
            </div>

            <nav
              aria-label="Documentation table of contents"
              className="border-l border-[var(--border-hairline)] space-y-0.5"
            >
              {SECTIONS.map((s) => {
                const isActive = activeId === s.id;
                return (
                  <a
                    key={s.id}
                    href={`#${s.id}`}
                    onClick={() => setActiveId(s.id)}
                    aria-current={isActive ? "location" : undefined}
                    className={[
                      "flex items-center gap-2.5 pl-3.5 py-2 text-[13px] transition-colors -ml-px border-l-[1.5px]",
                      isActive
                        ? "border-[var(--volt-text-accent)] text-[var(--text-primary)] font-medium"
                        : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]",
                    ].join(" ")}
                  >
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">{s.num}</span>
                    <span className="truncate">{s.label}</span>
                  </a>
                );
              })}
            </nav>

            <div className="pt-3 border-t border-[var(--border-hairline)]">
              <Link href="/markets" className="block">
                <Button variant="volt" size="md" fullWidth>
                  Start Trading <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
                </Button>
              </Link>
            </div>
          </div>
        </aside>

        {/* Right Editorial Content Column */}
        <article className="space-y-8 lg:col-span-9 min-w-0">
          {/* Section 1: Overview */}
          <Card id="overview" padding="lg" className="scroll-mt-24 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                01 · Protocol Overview
              </span>
              <Badge variant="sage" dot>
                Solana Devnet Live
              </Badge>
            </div>
            <h1 className="text-2xl sm:text-3xl font-medium tracking-[-0.03em] leading-tight">
              <span className="text-[var(--text-primary)]">What is Voltz? </span>
              <span className="text-[var(--text-secondary)]">Unified event &amp; perp liquidity.</span>
            </h1>
            <p className="text-[15px] leading-relaxed text-[var(--text-secondary)]">
              <strong className="font-medium text-[var(--text-primary)]">Voltz</strong> is a decentralized trading protocol on{" "}
              <strong className="font-medium text-[var(--text-primary)]">Solana Devnet</strong> combining{" "}
              <strong className="font-medium text-[var(--text-primary)]">short-horizon Leveraged Prediction Markets</strong> (BTC, ETH, and SOL across 5m, 15m, and 1h windows),{" "}
              <strong className="font-medium text-[var(--text-primary)]">zero-liquidation catalyst markets</strong>, and{" "}
              <strong className="font-medium text-[var(--text-primary)]">Crypto Perpetual Futures</strong> (up to 50x) under a single share-accounted liquidity vault.
            </p>
            <div className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)]">
              <img
                src="/images/docs-architecture.svg"
                alt="Voltz Unified Solana Architecture Diagram"
                className="w-full"
              />
            </div>
          </Card>

          {/* Section 2: Dual Mode */}
          <Card id="modes" padding="lg" className="scroll-mt-24 space-y-5">
            <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
              02 · Segregated Accounting
            </div>
            <h2 className="text-xl sm:text-2xl font-medium tracking-[-0.025em]">
              <span className="text-[var(--text-primary)]">Dual Operating Modes: </span>
              <span className="text-[var(--text-secondary)]">Real Devnet vs. Counterpart Demo</span>
            </h2>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              Voltz enforces strict double-entry isolation between real on-chain custody and counterpart demo pools so simulated funds can never leak into live collateral.
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[var(--text-primary)]">Real Devnet Mode</span>
                  <Badge variant="yes">Default</Badge>
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Production custody running on Solana Devnet. Balances start at $0.00 — deposit real Devnet SOL into the Voltz Escrow Vault to credit USD margin, and withdraw profits back to your wallet anytime with verifiable Solscan signatures.
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[var(--text-primary)]">Counterpart Demo Mode</span>
                  <Badge variant="warn">2.5 SOL Gate</Badge>
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Requires a one-time on-chain transfer of <strong className="text-[var(--text-primary)]">2.5 Devnet SOL</strong> (<code className="font-mono text-[var(--text-primary)]">unlock_demo_mode</code>) to block sybil farming. Once verified on-chain, unlocks $2,500.00 in isolated demo funds (+ $1k / 24h faucet).
                </p>
              </div>
            </div>
          </Card>

          {/* Section 3: Predictions */}
          <Card id="predictions" padding="lg" className="scroll-mt-24 space-y-5">
            <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
              03 · Short-Horizon Markets
            </div>
            <h2 className="text-xl sm:text-2xl font-medium tracking-[-0.025em]">
              <span className="text-[var(--text-primary)]">5m, 15m &amp; 1h Predictions </span>
              <span className="text-[var(--text-secondary)]">+ Arb-Proof Early Exits</span>
            </h2>
            <div className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)]">
              <img
                src="/images/docs-leverage.svg"
                alt="1x Standard Outcomes vs 2x-10x Voltz Boost vs 50x Perps"
                className="w-full"
              />
            </div>
            <ul className="space-y-3 text-sm text-[var(--text-secondary)]">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--yes-color)]" strokeWidth={1.6} />
                <span>
                  <strong className="font-medium text-[var(--text-primary)]">5-Tick TWAP Settlement &amp; Entry Cutoffs:</strong> Rounds resolve deterministically against a 5-tick cross-checked TWAP (Kraken + Coinbase + Pyth), with entry cutoffs 10s–30s before expiry to eliminate latency sniping.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--yes-color)]" strokeWidth={1.6} />
                <span>
                  <strong className="font-medium text-[var(--text-primary)]">Arb-Protected Early Cash-Out:</strong> Early exits execute a symmetric reverse swap (<code className="font-mono text-xs text-[var(--text-primary)]">quote_pm_amm_sell</code>), cap exit price at <code className="font-mono text-xs text-[var(--text-primary)]">min(ammSellPrice, fairProb - 0.01)</code>, enforce a 5s minimum hold and 15s pre-expiry freeze, and charge full taker exit fees.
                </span>
              </li>
            </ul>
          </Card>

          {/* Section 4: Perps */}
          <Card id="perps" padding="lg" className="scroll-mt-24 space-y-5">
            <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
              04 · Perpetual Futures
            </div>
            <h2 className="text-xl sm:text-2xl font-medium tracking-[-0.025em]">
              <span className="text-[var(--text-primary)]">SOL, ETH &amp; BTC Perpetuals </span>
              <span className="text-[var(--text-secondary)]">up to 50x leverage</span>
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-4 space-y-1.5">
                <div className="text-sm font-medium text-[var(--text-primary)]">
                  Index-Price Liquidations &amp; Tiered Leverage
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Liquidations trigger strictly on the manipulation-resistant Oracle Index Price (2.5% maintenance margin) rather than OI-skewed mark prices, with tiered leverage caps (50x up to $5k, 20x up to $50k, 10x above) and bad-debt vault insurance.
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-4 space-y-1.5">
                <div className="text-sm font-medium text-[var(--text-primary)]">
                  Validated TP/SL &amp; Hourly Funding
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Take-Profit and Stop-Loss bounds are strictly validated against entry and liquidation prices both in the offchain engine and the on-chain Anchor program.
                </p>
              </div>
            </div>
          </Card>

          {/* Section 5: pm-AMM & Fees */}
          <Card id="pm-amm" padding="lg" className="scroll-mt-24 space-y-5">
            <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
              05 · Quantitative Pricing
            </div>
            <h2 className="text-xl sm:text-2xl font-medium tracking-[-0.025em]">
              <span className="text-[var(--text-primary)]">Dynamic Gaussian pm-AMM </span>
              <span className="text-[var(--text-secondary)]">&amp; Boundary-Safe Fees</span>
            </h2>
            <div className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)]">
              <img
                src="/images/docs-amm-fees.svg"
                alt="Dynamic pm-AMM Gaussian Curve and Voltz Boundary-Safe Fee Curve"
                className="w-full"
              />
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-4 space-y-3">
                <div className="text-sm font-medium text-[var(--text-primary)]">
                  Closed-Form Dynamic pm-AMM
                </div>
                <pre className="overflow-x-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 font-mono text-xs text-[var(--text-primary)]">
                  (y - x)·Φ((y - x)/L_eff) + L_eff·φ((y - x)/L_eff) - y = 0
                </pre>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Liquidity scales with remaining time{" "}
                  <code className="font-mono text-[var(--text-primary)]">L_eff(t) = L₀·√((T-t)/T)</code>, keeping LP Loss-Versus-Rebalancing uniform until settlement.
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-4 space-y-3">
                <div className="text-sm font-medium text-[var(--text-primary)]">
                  Voltz Fee Curve + Conservation
                </div>
                <pre className="overflow-x-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 font-mono text-xs text-[var(--text-primary)]">
                  Taker Fee = BaseRate × min(p, 1 - p) × Shares
                </pre>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  <strong className="font-medium text-[var(--text-primary)]">Makers pay 0.00%</strong> and receive rebates funded directly from matched taker fees. Every payout, rebate, and yield distribution obeys strict double-entry conservation with the LP Vault.
                </p>
              </div>
            </div>
          </Card>

          {/* Section 6: Auth & Solana Program */}
          <Card id="auth-deploy" padding="lg" className="scroll-mt-24 space-y-4">
            <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
              06 · Security &amp; Custody
            </div>
            <h2 className="text-xl sm:text-2xl font-medium tracking-[-0.025em]">
              <span className="text-[var(--text-primary)]">Ed25519 Signature Auth </span>
              <span className="text-[var(--text-secondary)]">&amp; Solana Anchor Program</span>
            </h2>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              Every state-mutating API call requires an Ed25519 wallet signature exchanged for an HMAC bearer token. On Solana Devnet, round strikes, settlements, and <code className="font-mono text-xs text-[var(--text-primary)]">OracleFeedState</code> updates are strictly gated to the authorized Keeper authority PDA.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-xs">
              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)] p-3">
                <div className="text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)] mb-1">
                  Login Challenge Format
                </div>
                <div className="text-[var(--text-primary)] break-all">
                  voltz-login:&lt;wallet&gt;:&lt;expiryMs&gt;
                </div>
              </div>
              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-page)] p-3">
                <div className="text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)] mb-1">
                  Devnet Program ID
                </div>
                <div className="text-[var(--text-primary)] break-all">
                  DaTxZgGFGKNhURZTBmYoWbDuqmiFcohWNRAZ4c3GiFf
                </div>
              </div>
            </div>
          </Card>

          {/* Section 7: IPO, Macro, Equities, Max-Loss Catalysts & 1-Click Voltz Shield */}
          <Card id="v2-markets-shield" padding="lg" className="scroll-mt-24 space-y-5">
            <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
              07 · Structured Event Markets &amp; Hedging
            </div>
            <h2 className="text-xl sm:text-2xl font-medium tracking-[-0.025em]">
              <span className="text-[var(--text-primary)]">IPO, Catalyst Markets </span>
              <span className="text-[var(--text-secondary)]">&amp; 1-Click Voltz Shield</span>
            </h2>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              Beyond 5m/15m/1h crypto rounds, Voltz supports structured event markets and atomic cross-product hedging backed by deterministic resolution metadata and on-chain safety invariants:
            </p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-4 space-y-2.5">
                <div className="text-sm font-medium text-[var(--text-primary)]">
                  IPO, Macro, Equities &amp; Zero-Liq Catalyst Markets
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Trade IPO debut valuation/close brackets, FOMC/CPI macro events, and earnings catalyst moves (NVDA, TSLA, AAPL, SOL) with <strong className="font-medium text-[var(--text-primary)]">zero mid-event liquidation</strong> and <strong className="font-medium text-[var(--text-primary)]">max loss strictly capped at posted USDC collateral</strong>.
                </p>
                <ul className="space-y-1.5 pt-1 text-xs text-[var(--text-secondary)]">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--yes-color)]" strokeWidth={1.6} />
                    <span>
                      Explicit primary <code className="font-mono text-[var(--text-primary)]">resolutionSource</code> &amp; ISO UTC <code className="font-mono text-[var(--text-primary)]">resolutionTime</code> on every contract.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--yes-color)]" strokeWidth={1.6} />
                    <span>
                      <strong className="font-medium text-[var(--text-primary)]">24h Dispute Window &amp; 100% Invalid Refund:</strong> Cancelled, postponed (&gt;30d), or ambiguous markets return 100% net collateral with strict double-claim prevention (<code className="font-mono text-[var(--text-primary)]">claim_invalid_refund</code>).
                    </span>
                  </li>
                </ul>
              </div>

              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-4 space-y-2.5">
                <div className="text-sm font-medium text-[var(--text-primary)]">
                  1-Click Voltz Shield (Atomic Perp Hedge)
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Pair any leveraged <code className="font-mono text-[var(--text-primary)]">SOL-PERP</code>, <code className="font-mono text-[var(--text-primary)]">ETH-PERP</code>, or <code className="font-mono text-[var(--text-primary)]">BTC-PERP</code> position with an opposite short-window (<code className="font-mono text-[var(--text-primary)]">5m</code>/<code className="font-mono text-[var(--text-primary)]">15m</code>/<code className="font-mono text-[var(--text-primary)]">1h</code>) prediction shield in one atomic order:
                </p>
                <ul className="space-y-1.5 pt-1 text-xs text-[var(--text-secondary)]">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--yes-color)]" strokeWidth={1.6} />
                    <span>
                      <strong className="font-medium text-[var(--text-primary)]">LONG Perp + NO Shield</strong> cushions sudden downside wicks; <strong className="font-medium text-[var(--text-primary)]">SHORT Perp + YES Shield</strong> cushions short squeezes.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--yes-color)]" strokeWidth={1.6} />
                    <span>
                      Pre-flight margin check + automatic rollback of the perp leg if the shield leg fails, keeping LP vault conservation exact.
                    </span>
                  </li>
                </ul>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-4 space-y-2">
                <div className="text-sm font-medium text-[var(--text-primary)]">
                  2–3 Leg Voltz Combo (Zero-Liquidation Parlays)
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Combine 2 or 3 independent outcomes across distinct underlying assets (<code className="font-mono text-[var(--text-primary)]">SOL</code>, <code className="font-mono text-[var(--text-primary)]">BTC</code>, <code className="font-mono text-[var(--text-primary)]">ETH</code>, IPO, Hackathon, Catalyst) with multiplied odds, <strong className="font-medium text-[var(--text-primary)]">max loss strictly equal to stake</strong>, unified <code className="font-mono text-[var(--text-primary)]">BaseRate × min(p, 1-p)</code> fee, and a 5% LP vault max-payout solvency cap.
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-4 space-y-2">
                <div className="text-sm font-medium text-[var(--text-primary)]">
                  Unified /vault Analytics &amp; LP Attribution
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Every fee inflow, <code className="font-mono text-[var(--text-primary)]">4.5%</code> collateral yield accrual, counterparty MM win, winning trader payout, and <code className="font-mono text-[var(--text-primary)]">25%</code> maker rebate is attributed transparently in <Link href="/vault" className="underline text-[var(--text-primary)]">/vault</Link> and per-staker in <Link href="/portfolio" className="underline text-[var(--text-primary)]">/portfolio</Link>.
                </p>
              </div>
            </div>
          </Card>

          {/* Section 8: Verifiable 2h Matching Engine */}
          <section id="match-verifier" className="scroll-mt-24">
            <MatchVerifierCard />
          </section>

          {/* Section 9: Smart Liquidity Router, Autonomous Agents & Bot SDK */}
          <Card id="router-agents" padding="lg" className="scroll-mt-24 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                09 · Execution Routing &amp; Programmatic Agents
              </span>
              <Badge variant="volt" dot>
                3-Venue Router + Agent SDK
              </Badge>
            </div>
            <h2 className="text-xl sm:text-2xl font-medium tracking-[-0.025em]">
              <span className="text-[var(--text-primary)]">Smart Liquidity Router, </span>
              <span className="text-[var(--text-secondary)]">Autonomous Agents &amp; Bot SDK</span>
            </h2>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              Voltz quotes across three Solana prediction liquidity venues simultaneously and exposes an Ed25519-authenticated REST API so market makers, delta-hedgers, and autonomous agents can trade programmatically with verifiable risk invariants.
            </p>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-primary)]">
                    <GitBranch className="h-4 w-4 text-[var(--volt-text-accent)]" strokeWidth={1.6} />
                    3-Venue Smart Liquidity Router
                  </span>
                  <Badge variant="sage">vs. CPMM</Badge>
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  <code className="font-mono text-[var(--text-primary)]">GET /api/v2/router/quote</code> compares real-time execution across:
                </p>
                <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--yes-color)]" strokeWidth={1.6} />
                    <span><strong className="font-medium text-[var(--text-primary)]">Voltz 0%-Maker CLOB:</strong> FIFO limit matching with 0% maker fee and 25% taker-fee rebates.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--yes-color)]" strokeWidth={1.6} />
                    <span><strong className="font-medium text-[var(--text-primary)]">Voltz Dynamic pm-AMM:</strong> Closed-form Gaussian curve minimizing LVR vs. naive CPMM.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--yes-color)]" strokeWidth={1.6} />
                    <span>
                      <strong className="font-medium text-[var(--text-primary)]">Spark Devnet pm-AMM:</strong> On-chain Devnet pool (
                      <a
                        href="https://explorer.solana.com/address/EvWE8LGzzyZRDASKLnLBy9qZRuL8iaJYiPf2mRZh75yV?cluster=devnet"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 font-mono text-[var(--text-primary)] underline"
                      >
                        EvWE8L…75yV <ExternalLink className="h-2.5 w-2.5" strokeWidth={1.6} />
                      </a>
                      ).
                    </span>
                  </li>
                </ul>
              </div>

              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-primary)]">
                    <Bot className="h-4 w-4 text-[var(--volt-text-accent)]" strokeWidth={1.6} />
                    Risk Telemetry &amp; Programmatic API
                  </span>
                  <Badge variant="default">Ed25519</Badge>
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Agents authenticate via <code className="font-mono text-[var(--text-primary)]">POST /api/auth/login</code> and inspect real-time protocol health before sizing orders:
                </p>
                <ul className="space-y-1.5 text-xs text-[var(--text-secondary)] font-mono">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--yes-color)]" strokeWidth={1.6} />
                    <span><strong className="text-[var(--text-primary)]">GET /api/v2/risk/overview</strong> — solvency, $0.00 drift, oracle health &amp; LVR curve (<Link href="/vault" className="underline text-[var(--text-primary)]">view in /vault</Link>)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--yes-color)]" strokeWidth={1.6} />
                    <span><strong className="text-[var(--text-primary)]">GET /api/v2/agent/overview</strong> — rate limits, auth spec &amp; active bot sessions</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--yes-color)]" strokeWidth={1.6} />
                    <span><strong className="text-[var(--text-primary)]">POST /api/v2/shield/open</strong> &amp; <strong className="text-[var(--text-primary)]">/combo/open</strong> — atomic delta-hedging &amp; parlays</span>
                  </li>
                </ul>
              </div>
            </div>

            {/* Copyable Autonomous Agent Bot Quickstart */}
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-[var(--text-primary)]">
                    Autonomous Agent &amp; Voltz Shield Bot Quickstart
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Polls Smart Router quotes &amp; Risk Overview with Ed25519 auth. Defaults safely to <code className="font-mono text-[var(--text-primary)]">DRY_RUN=true</code>.
                  </div>
                </div>
                <Button variant="secondary" size="sm" onClick={() => void handleCopyBotCmd()}>
                  {copiedBotCmd ? (
                    <Check className="h-3.5 w-3.5 text-[var(--yes-color)]" strokeWidth={1.8} />
                  ) : (
                    <Copy className="h-3.5 w-3.5" strokeWidth={1.6} />
                  )}
                  {copiedBotCmd ? "Copied" : "Copy"}
                </Button>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 font-mono text-xs text-[var(--volt-text-accent)]">
                {AGENT_BOT_CMD}
              </pre>
            </div>
          </Card>
        </article>
      </div>
    </div>
  );
}
