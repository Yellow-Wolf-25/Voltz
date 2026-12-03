"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, CheckCircle2, Layers, Lock, ShieldCheck, Zap } from "lucide-react";

const SECTIONS = [
  { id: "overview", label: "1. What is Voltz?" },
  { id: "modes", label: "2. Real Devnet vs 2.5 SOL Demo Mode" },
  { id: "predictions", label: "3. 5m/15m/1h Boost & Arb-Safe Exits" },
  { id: "perps", label: "4. SOL, ETH & BTC Perpetuals" },
  { id: "pm-amm", label: "5. Dynamic pm-AMM & Fee Curve" },
  { id: "auth-deploy", label: "6. Ed25519 Auth & Solana Program" },
];

export default function DocsPage() {
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-10">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        <aside className="lg:col-span-3">
          <div className="volt-card sticky top-20 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-extrabold">
              <BookOpen className="h-4 w-4" />
              <span>Voltz Documentation</span>
            </div>
            <nav className="space-y-1 text-xs font-semibold">
              {SECTIONS.map((s) => (
                <a
                  key={s.id}
                  href={`#${s.id}`}
                  className="block rounded-lg px-3 py-2 transition hover:opacity-80"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {s.label}
                </a>
              ))}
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

        <article className="space-y-12 lg:col-span-9">
          {/* Section 1 */}
          <section id="overview" className="volt-card p-7 space-y-5">
            <div
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-extrabold"
              style={{ backgroundColor: "var(--volt)", color: "#09090B" }}
            >
              <Zap className="h-3.5 w-3.5 fill-current" /> PROTOCOL OVERVIEW
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight">What is Voltz?</h1>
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
          <section id="modes" className="volt-card p-7 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5" />
              <h2 className="text-2xl font-extrabold">
                2. Dual Operating Modes: Real Devnet vs. Counterpart Demo
              </h2>
            </div>
            <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Voltz runs two strictly segregated accounting environments so sybil bots can never mix simulated funds with on-chain collateral:
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
              <div className="rounded-xl p-4 space-y-1.5" style={{ backgroundColor: "var(--bg-elevated)" }}>
                <div className="font-extrabold text-sm">Real Devnet Mode (Default)</div>
                <p style={{ color: "var(--text-secondary)" }}>
                  Production custody running on Solana Devnet. Balances start at $0.00 — deposit real Devnet SOL into the Voltz Escrow Vault to credit USD margin, and withdraw profits back to your Solana Devnet wallet anytime with verifiable Solscan signatures.
                </p>
              </div>
              <div className="rounded-xl p-4 space-y-1.5" style={{ backgroundColor: "var(--bg-elevated)" }}>
                <div className="font-extrabold text-sm">Counterpart Demo Mode (2.5 Devnet SOL Gate)</div>
                <p style={{ color: "var(--text-secondary)" }}>
                  Requires a one-time on-chain transfer of <strong>2.5 Devnet SOL</strong> (`unlock_demo_mode`) to prevent automated sybil farming. Once verified on-chain, unlocks $2,500.00 in isolated counterpart demo funds (+ $1k / 24h faucet).
                </p>
              </div>
            </div>
          </section>

          {/* Section 3 */}
          <section id="predictions" className="volt-card p-7 space-y-5">
            <h2 className="text-2xl font-extrabold">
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
          <section id="perps" className="volt-card p-7 space-y-4">
            <h2 className="text-2xl font-extrabold">
              4. SOL, ETH &amp; BTC Perpetual Futures (Up to 50x)
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
              <div className="rounded-xl p-4" style={{ backgroundColor: "var(--bg-elevated)" }}>
                <div className="font-bold text-sm mb-1">Index-Price Liquidations &amp; Tiered Leverage</div>
                <p style={{ color: "var(--text-secondary)" }}>
                  Liquidations trigger strictly on the manipulation-resistant Oracle Index Price (2.5% maintenance margin) rather than OI-skewed mark prices, with tiered leverage caps (50x up to $5k, 20x up to $50k, 10x above) and bad-debt vault insurance.
                </p>
              </div>
              <div className="rounded-xl p-4" style={{ backgroundColor: "var(--bg-elevated)" }}>
                <div className="font-bold text-sm mb-1">Validated TP/SL &amp; Hourly Funding</div>
                <p style={{ color: "var(--text-secondary)" }}>
                  Take-Profit and Stop-Loss bounds are strictly validated against entry and liquidation prices both in the engine and on-chain Anchor program.
                </p>
              </div>
            </div>
          </section>

          {/* Section 5 */}
          <section id="pm-amm" className="volt-card p-7 space-y-5">
            <div className="flex items-center gap-2">
              <Layers className="h-5 w-5" />
              <h2 className="text-2xl font-extrabold">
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
              <div className="rounded-xl p-4 space-y-1.5" style={{ backgroundColor: "var(--bg-elevated)" }}>
                <div className="text-sm font-extrabold">Closed-Form Dynamic pm-AMM</div>
                <code className="block font-mono text-[11px]">
                  (y - x)·Φ((y - x)/L_eff) + L_eff·φ((y - x)/L_eff) - y = 0
                </code>
                <p style={{ color: "var(--text-secondary)" }}>
                  Liquidity scales with remaining time <code className="font-mono">L_eff(t) = L₀·√((T-t)/T)</code>, keeping LP Loss-Versus-Rebalancing uniform until settlement.
                </p>
              </div>

              <div className="rounded-xl p-4 space-y-1.5" style={{ backgroundColor: "var(--bg-elevated)" }}>
                <div className="text-sm font-extrabold">Voltz Fee Curve + Vault Conservation</div>
                <code className="block font-mono text-[11px]">
                  Taker Fee = BaseRate × min(p, 1 - p) × Shares
                </code>
                <p style={{ color: "var(--text-secondary)" }}>
                  <strong>Makers pay 0.00%</strong> and receive rebates funded directly from matched taker fees. Every payout, rebate, and yield distribution obeys strict double-entry conservation with the LP Vault.
                </p>
              </div>
            </div>
          </section>

          {/* Section 6 */}
          <section id="auth-deploy" className="volt-card p-7 space-y-4">
            <div className="flex items-center gap-2">
              <Lock className="h-5 w-5" />
              <h2 className="text-2xl font-extrabold">
                6. Ed25519 Signature Auth &amp; Keeper-Attested Solana Program
              </h2>
            </div>
            <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Every state-mutating request requires an Ed25519 wallet signature (<code className="font-mono">voltz-login:&lt;wallet&gt;:&lt;expiryMs&gt;</code>) exchanged for an HMAC bearer token. On Solana Devnet (<code className="font-mono">DaTxZgGFGKNhURZTBmYoWbDuqmiFcohWNRAZ4c3GiFf</code>), round strikes, settlements, and <code className="font-mono">OracleFeedState</code> prices are strictly gated to the authorized Keeper authority PDA.
            </p>
          </section>
        </article>
      </div>
    </div>
  );
}
