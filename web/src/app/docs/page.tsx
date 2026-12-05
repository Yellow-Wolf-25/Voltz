"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, CheckCircle2, Layers, Lock, Shield, ShieldCheck, Zap } from "lucide-react";
import { MatchVerifierCard } from "@/components/MatchVerifierCard";

const SECTIONS = [
  { id: "overview", shortLabel: "Overview", label: "1. What is Voltz?" },
  { id: "modes", shortLabel: "Modes", label: "2. Real Devnet vs 2.5 SOL Demo Mode" },
  { id: "predictions", shortLabel: "Predictions", label: "3. 5m/15m/1h Boost & Arb-Safe Exits" },
  { id: "perps", shortLabel: "Perps", label: "4. SOL, ETH & BTC Perpetuals" },
  { id: "pm-amm", shortLabel: "pm-AMM & Fees", label: "5. Dynamic pm-AMM & Fee Curve" },
  { id: "auth-deploy", shortLabel: "Auth & Program", label: "6. Ed25519 Auth & Solana Program" },
  { id: "v2-markets-shield", shortLabel: "Catalog & Shield", label: "7. IPO, Catalyst & Voltz Shield" },
  { id: "match-verifier", shortLabel: "2h Merkle Proof", label: "8. Verifiable 2h Matching Engine" },
];

export default function DocsPage() {
  const [activeId, setActiveId] = useState<string>("overview");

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
    <div className="mx-auto max-w-[1280px] px-4 py-8 sm:py-10 space-y-6">
      {/* Mobile Quick Section Jump Bar */}
      <nav
        aria-label="Documentation sections"
        className="flex lg:hidden items-center gap-2 overflow-x-auto pb-1"
      >
        {SECTIONS.map((s) => {
          const isActive = activeId === s.id;
          return (
            <a
              key={s.id}
              href={`#${s.id}`}
              onClick={() => setActiveId(s.id)}
              aria-current={isActive ? "location" : undefined}
              className="shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold transition"
              style={
                isActive
                  ? { backgroundColor: "var(--volt)", color: "#09090B" }
                  : {
                      backgroundColor: "var(--bg-surface)",
                      border: "1px solid var(--border-color)",
                      color: "var(--text-secondary)",
                    }
              }
            >
              {s.shortLabel}
            </a>
          );
        })}
      </nav>

      <div className="grid grid-cols-1 gap-8 lg:gap-10 lg:grid-cols-12">
        <aside className="hidden lg:block lg:col-span-3">
          <div className="volt-card sticky top-20 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-extrabold">
              <BookOpen className="h-4 w-4" />
              <span>Voltz Documentation</span>
            </div>
            <nav aria-label="Documentation table of contents" className="space-y-1 text-xs font-semibold">
              {SECTIONS.map((s) => {
                const isActive = activeId === s.id;
                return (
                  <a
                    key={s.id}
                    href={`#${s.id}`}
                    onClick={() => setActiveId(s.id)}
                    aria-current={isActive ? "location" : undefined}
                    className="block rounded-lg px-3 py-2 transition"
                    style={
                      isActive
                        ? { backgroundColor: "var(--volt)", color: "#09090B", fontWeight: 700 }
                        : { color: "var(--text-secondary)" }
                    }
                  >
                    {s.label}
                  </a>
                );
              })}
            </nav>
            <div className="pt-2 border-t" style={{ borderColor: "var(--border-color)" }}>
              <Link
                href="/markets"
                className="volt-btn flex w-full items-center justify-center gap-1.5 py-2.5 text-xs"
              >
                Start Trading <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </aside>

        <article className="space-y-8 sm:space-y-10 lg:col-span-9 min-w-0">
          {/* Section 1 */}
          <section id="overview" className="volt-card scroll-mt-24 p-5 sm:p-7 space-y-5">
            <div
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-extrabold"
              style={{ backgroundColor: "var(--volt)", color: "#09090B" }}
            >
              <Zap className="h-3.5 w-3.5 fill-current" /> PROTOCOL OVERVIEW
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">What is Voltz?</h1>
            <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              <strong>Voltz</strong> is a unified decentralized trading protocol on{" "}
              <strong>Solana Devnet</strong> combining{" "}
              <strong>short-horizon Leveraged Prediction Markets</strong> (BTC, ETH, and SOL across 5-minute, 15-minute, and 1-hour windows) with{" "}
              <strong>Crypto Perpetual Futures</strong> (up to 50x leverage) under a single share-accounted liquidity vault.
            </p>

            <div className="overflow-hidden rounded-2xl border" style={{ borderColor: "var(--border-color)" }}>
              <img
                src="/images/docs-architecture.svg"
                alt="Voltz Unified Solana Architecture Diagram"
                className="w-full"
              />
            </div>
          </section>

          {/* Section 2: Dual Mode */}
          <section id="modes" className="volt-card scroll-mt-24 p-5 sm:p-7 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 shrink-0" />
              <h2 className="text-xl sm:text-2xl font-extrabold">
                2. Dual Operating Modes: Real Devnet vs. Counterpart Demo
              </h2>
            </div>
            <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Voltz runs two strictly segregated accounting environments so sybil bots can never mix simulated funds with on-chain collateral:
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
              <div className="rounded-xl p-4 space-y-1.5" style={{ backgroundColor: "var(--bg-elevated)", border: "1px solid var(--border-color)" }}>
                <div className="font-extrabold text-sm">Real Devnet Mode (Default)</div>
                <p className="leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  Production custody running on Solana Devnet. Balances start at $0.00 — deposit real Devnet SOL into the Voltz Escrow Vault to credit USD margin, and withdraw profits back to your Solana Devnet wallet anytime with verifiable Solscan signatures.
                </p>
              </div>
              <div className="rounded-xl p-4 space-y-1.5" style={{ backgroundColor: "var(--bg-elevated)", border: "1px solid var(--border-color)" }}>
                <div className="font-extrabold text-sm">Counterpart Demo Mode (2.5 Devnet SOL Gate)</div>
                <p className="leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  Requires a one-time on-chain transfer of <strong>2.5 Devnet SOL</strong> (<code className="font-mono">unlock_demo_mode</code>) to prevent automated sybil farming. Once verified on-chain, unlocks $2,500.00 in isolated counterpart demo funds (+ $1k / 24h faucet).
                </p>
              </div>
            </div>
          </section>

          {/* Section 3 */}
          <section id="predictions" className="volt-card scroll-mt-24 p-5 sm:p-7 space-y-5">
            <h2 className="text-xl sm:text-2xl font-extrabold">
              3. 5m, 15m &amp; 1h Prediction Markets + Arb-Proof Early Exits
            </h2>
            <div className="overflow-hidden rounded-2xl border" style={{ borderColor: "var(--border-color)" }}>
              <img
                src="/images/docs-leverage.svg"
                alt="1x Standard Outcomes vs 2x-10x Voltz Boost vs 50x Perps"
                className="w-full"
              />
            </div>

            <ul className="space-y-2.5 text-sm" style={{ color: "var(--text-secondary)" }}>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" style={{ color: "var(--yes-color)" }} />
                <span>
                  <strong>5-Tick TWAP Settlement &amp; Entry Cutoffs:</strong> Rounds resolve deterministically against a 5-tick cross-checked TWAP (Kraken + Coinbase + Pyth), with entry cutoffs 10s–30s before expiry to block latency sniping.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" style={{ color: "var(--yes-color)" }} />
                <span>
                  <strong>Arb-Protected Early Cash-Out:</strong> Early exits execute a symmetric reverse swap (<code className="font-mono">quote_pm_amm_sell</code>) moving pool reserves, cap the exit price at <code className="font-mono">min(ammSellPrice, fairProb - 0.01)</code>, enforce a 5-second minimum hold and 15-second pre-expiry freeze, and charge full taker exit fees so round-trip arbitrage bots cannot drain LP stakers.
                </span>
              </li>
            </ul>
          </section>

          {/* Section 4 */}
          <section id="perps" className="volt-card scroll-mt-24 p-5 sm:p-7 space-y-4">
            <h2 className="text-xl sm:text-2xl font-extrabold">
              4. SOL, ETH &amp; BTC Perpetual Futures (Up to 50x)
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
              <div className="rounded-xl p-4" style={{ backgroundColor: "var(--bg-elevated)", border: "1px solid var(--border-color)" }}>
                <div className="font-bold text-sm mb-1">Index-Price Liquidations &amp; Tiered Leverage</div>
                <p className="leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  Liquidations trigger strictly on the manipulation-resistant Oracle Index Price (2.5% maintenance margin) rather than OI-skewed mark prices, with tiered leverage caps (50x up to $5k, 20x up to $50k, 10x above) and bad-debt vault insurance.
                </p>
              </div>
              <div className="rounded-xl p-4" style={{ backgroundColor: "var(--bg-elevated)", border: "1px solid var(--border-color)" }}>
                <div className="font-bold text-sm mb-1">Validated TP/SL &amp; Hourly Funding</div>
                <p className="leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  Take-Profit and Stop-Loss bounds are strictly validated against entry and liquidation prices both in the engine and on-chain Anchor program.
                </p>
              </div>
            </div>
          </section>

          {/* Section 5 */}
          <section id="pm-amm" className="volt-card scroll-mt-24 p-5 sm:p-7 space-y-5">
            <div className="flex items-center gap-2">
              <Layers className="h-5 w-5 shrink-0" />
              <h2 className="text-xl sm:text-2xl font-extrabold">
                5. Dynamic Gaussian pm-AMM &amp; Boundary-Safe Fee System
              </h2>
            </div>
            <div className="overflow-hidden rounded-2xl border" style={{ borderColor: "var(--border-color)" }}>
              <img
                src="/images/docs-amm-fees.svg"
                alt="Dynamic pm-AMM Gaussian Curve and Voltz Boundary-Safe Fee Curve"
                className="w-full"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs pt-2">
              <div className="rounded-xl p-4 space-y-2" style={{ backgroundColor: "var(--bg-elevated)", border: "1px solid var(--border-color)" }}>
                <div className="text-sm font-extrabold">Closed-Form Dynamic pm-AMM</div>
                <code
                  className="block overflow-x-auto rounded-lg px-2.5 py-2 font-mono text-[11px]"
                  style={{ backgroundColor: "var(--bg-surface)", border: "1px solid var(--border-color)" }}
                >
                  (y - x)·Φ((y - x)/L_eff) + L_eff·φ((y - x)/L_eff) - y = 0
                </code>
                <p className="leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  Liquidity scales with remaining time <code className="font-mono">L_eff(t) = L₀·√((T-t)/T)</code>, keeping LP Loss-Versus-Rebalancing uniform until settlement.
                </p>
              </div>

              <div className="rounded-xl p-4 space-y-2" style={{ backgroundColor: "var(--bg-elevated)", border: "1px solid var(--border-color)" }}>
                <div className="text-sm font-extrabold">Voltz Fee Curve + Vault Conservation</div>
                <code
                  className="block overflow-x-auto rounded-lg px-2.5 py-2 font-mono text-[11px]"
                  style={{ backgroundColor: "var(--bg-surface)", border: "1px solid var(--border-color)" }}
                >
                  Taker Fee = BaseRate × min(p, 1 - p) × Shares
                </code>
                <p className="leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  <strong>Makers pay 0.00%</strong> and receive rebates funded directly from matched taker fees. Every payout, rebate, and yield distribution obeys strict double-entry conservation with the LP Vault.
                </p>
              </div>
            </div>
          </section>

          {/* Section 6 */}
          <section id="auth-deploy" className="volt-card scroll-mt-24 p-5 sm:p-7 space-y-4">
            <div className="flex items-center gap-2">
              <Lock className="h-5 w-5 shrink-0" />
              <h2 className="text-xl sm:text-2xl font-extrabold">
                6. Ed25519 Signature Auth &amp; Keeper-Attested Solana Program
              </h2>
            </div>
            <p className="text-sm leading-relaxed break-words" style={{ color: "var(--text-secondary)" }}>
              Every state-mutating request requires an Ed25519 wallet signature (<code className="font-mono">voltz-login:&lt;wallet&gt;:&lt;expiryMs&gt;</code>) exchanged for an HMAC bearer token. On Solana Devnet (<code className="font-mono break-all">DaTxZgGFGKNhURZTBmYoWbDuqmiFcohWNRAZ4c3GiFf</code>), round strikes, settlements, and <code className="font-mono">OracleFeedState</code> prices are strictly gated to the authorized Keeper authority PDA.
            </p>
          </section>

          {/* Section 7: IPO, Hackathon, Max-Loss Catalysts & 1-Click Voltz Shield */}
          <section id="v2-markets-shield" className="volt-card scroll-mt-24 p-5 sm:p-7 space-y-5">
            <div className="flex items-center gap-2">
              <Shield className="h-5 w-5 shrink-0" />
              <h2 className="text-xl sm:text-2xl font-extrabold">
                7. IPO, Hackathon, Max-Loss Catalyst Markets &amp; 1-Click Voltz Shield
              </h2>
            </div>
            <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Beyond 5m/15m/1h crypto rounds, Voltz supports structured event markets and atomic cross-product hedging backed by deterministic resolution metadata and on-chain safety invariants:
            </p>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
              <div
                className="rounded-xl p-4 space-y-2"
                style={{ backgroundColor: "var(--bg-elevated)", border: "1px solid var(--border-color)" }}
              >
                <div className="text-sm font-extrabold">IPO, Hackathon &amp; Zero-Liq Catalyst Markets</div>
                <p className="leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  Trade IPO debut valuation/close brackets, Solana Hackathon milestones, and earnings catalyst moves (NVDA, TSLA, SOL) with <strong>zero mid-event liquidation</strong> and <strong>max loss strictly capped at posted USDC collateral</strong>.
                </p>
                <ul className="space-y-1.5 pt-1" style={{ color: "var(--text-secondary)" }}>
                  <li className="flex items-start gap-1.5">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: "var(--yes-color)" }} />
                    <span>Explicit primary <code className="font-mono">resolutionSource</code> &amp; ISO UTC <code className="font-mono">resolutionTime</code> on every contract.</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: "var(--yes-color)" }} />
                    <span><strong>24h Dispute Window &amp; 100% Invalid Refund:</strong> Cancelled, postponed (&gt;30d), or ambiguous markets return 100% net collateral in USDC with strict double-claim prevention (<code className="font-mono">claim_invalid_refund</code>).</span>
                  </li>
                </ul>
              </div>

              <div
                className="rounded-xl p-4 space-y-2"
                style={{ backgroundColor: "var(--bg-elevated)", border: "1px solid var(--border-color)" }}
              >
                <div className="text-sm font-extrabold">1-Click Voltz Shield (Atomic Perp Hedge)</div>
                <p className="leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  Pair any leveraged <code className="font-mono">SOL-PERP</code>, <code className="font-mono">ETH-PERP</code>, or <code className="font-mono">BTC-PERP</code> position with an opposite short-window (<code className="font-mono">5m</code>/<code className="font-mono">15m</code>/<code className="font-mono">1h</code>) prediction shield in one atomic order:
                </p>
                <ul className="space-y-1.5 pt-1" style={{ color: "var(--text-secondary)" }}>
                  <li className="flex items-start gap-1.5">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: "var(--yes-color)" }} />
                    <span><strong>LONG Perp + NO Shield</strong> cushions sudden downside wicks; <strong>SHORT Perp + YES Shield</strong> cushions short squeezes.</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: "var(--yes-color)" }} />
                    <span>Pre-flight margin check + automatic rollback of the perp leg if the shield leg fails, keeping LP vault conservation exact.</span>
                  </li>
                </ul>
              </div>
            </div>
          </section>

          {/* Section 8: Verifiable 2h Matching Engine */}
          <section id="match-verifier" className="scroll-mt-24">
            <MatchVerifierCard />
          </section>
        </article>
      </div>
    </div>
  );
}
