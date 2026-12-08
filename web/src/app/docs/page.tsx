"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Coins,
  Layers,
  Shield,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet,
  Zap,
} from "lucide-react";
import { MatchVerifierCard } from "@/components/MatchVerifierCard";
import { Badge, Button, Card } from "@/components/ui";

const SECTIONS = [
  { id: "getting-started", num: "01", shortLabel: "Start", label: "Getting Started & Deposits" },
  { id: "predictions", num: "02", shortLabel: "Markets", label: "Predictions & Options Moves" },
  { id: "voltz-shield", num: "03", shortLabel: "Shield", label: "1-Click Voltz Shield" },
  { id: "voltz-combo", num: "04", shortLabel: "Combos", label: "Voltz Combos (Zero-Liq)" },
  { id: "credit-autoexit", num: "05", shortLabel: "Credit & Exit", label: "Borrow 35% & Smart Auto-Exit" },
  { id: "vaults-settlement", num: "06", shortLabel: "Earn & Rules", label: "Hold-to-Earn, APYs & Refunds" },
];

export default function DocsPage() {
  const [activeId, setActiveId] = useState<string>("getting-started");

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
        aria-label="User guide sections"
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
                  ? "bg-[#E8FF00] text-[#0A0A0B]"
                  : "border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              {s.num} · {s.shortLabel}
            </a>
          );
        })}
      </nav>

      {/* Two-Column Editorial User Guide Layout */}
      <div className="grid grid-cols-1 gap-8 lg:gap-10 lg:grid-cols-12">
        {/* Sticky Left TOC Rail */}
        <aside className="hidden lg:block lg:col-span-3">
          <div className="sticky top-24 space-y-5">
            <div className="space-y-1">
              <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                Voltz User Guide
              </div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                Plain-English Handbook
              </div>
            </div>

            <nav
              aria-label="User guide table of contents"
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

            <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2">
              <Link href="/markets" className="block">
                <Button variant="volt" size="md" fullWidth>
                  Open Markets <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.8} />
                </Button>
              </Link>
              <Link href="/perps" className="block">
                <Button variant="secondary" size="sm" fullWidth>
                  Try Voltz Shield
                </Button>
              </Link>
            </div>
          </div>
        </aside>

        {/* Right User-Friendly Content Column */}
        <article className="space-y-8 lg:col-span-9 min-w-0">
          {/* 01. Getting Started & Deposits */}
          <Card id="getting-started" padding="lg" className="scroll-mt-24 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--volt-text-accent)]">
                01 · Getting Started
              </span>
              <Badge variant="yes" dot>
                Syncs Across All Devices
              </Badge>
            </div>

            <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em] leading-tight text-[var(--text-primary)]">
              Welcome to Voltz — simple guide for everyday traders.
            </h1>

            <p className="text-sm sm:text-[15px] leading-relaxed text-[var(--text-secondary)]">
              Voltz lets you trade <strong className="text-[var(--text-primary)]">prediction markets</strong>,{" "}
              <strong className="text-[var(--text-primary)]">zero-liquidation options-style event moves</strong>,{" "}
              <strong className="text-[var(--text-primary)]">2–3 leg combos</strong>, and{" "}
              <strong className="text-[var(--text-primary)]">hedged perpetual futures</strong> from
              one single USD balance on Solana Devnet.
            </p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 space-y-2">
                <div className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                  <Wallet className="h-4 w-4 text-[var(--volt-text-accent)]" />
                  Step 1 · Sign In
                </div>
                <p className="leading-relaxed text-[var(--text-secondary)]">
                  Sign in with <strong>Google, Email, or a Solana wallet</strong> (Phantom, Solflare, Backpack). Your balance and trades stay linked to your account whenever you log out or switch devices.
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 space-y-2">
                <div className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                  <ShieldCheck className="h-4 w-4 text-[var(--yes-color)]" />
                  Step 2 · Deposit
                </div>
                <p className="leading-relaxed text-[var(--text-secondary)]">
                  Click <strong>Deposit</strong> in the top bar to view your personal Solana deposit address. Send <strong>USDC, SOL, or tokenized stocks (NVDAx, TSLAx, AAPLx)</strong> and click Sync.
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 space-y-2">
                <div className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                  <Zap className="h-4 w-4 text-[var(--volt-text-accent)]" />
                  Step 3 · Trade &amp; Earn
                </div>
                <p className="leading-relaxed text-[var(--text-secondary)]">
                  Everything settles automatically into your unified USD balance. Withdraw back to your Solana wallet anytime.
                </p>
              </div>
            </div>
          </Card>

          {/* 02. Prediction Markets & Options-Style Catalysts */}
          <Card id="predictions" padding="lg" className="scroll-mt-24 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--volt-text-accent)]">
                02 · Prediction &amp; Options-Style Markets
              </span>
              <Badge variant="default">0% Maker Limit Fee</Badge>
            </div>

            <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              How YES / NO prices &amp; zero-liquidation event moves work
            </h2>

            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              Every prediction or options-style catalyst market asks a clear Yes/No question (for
              example: <em>&ldquo;Will BTC finish higher in 15 minutes?&rdquo;</em> or{" "}
              <em>&ldquo;Will NVDA move more than +7.5% after earnings?&rdquo;</em>).
            </p>

            <div className="rounded-xl border border-[var(--volt-border)] bg-[var(--volt-soft)] p-4 space-y-2 text-xs sm:text-sm">
              <div className="font-semibold text-[var(--text-primary)]">
                Simple $100 Example
              </div>
              <p className="leading-relaxed text-[var(--text-secondary)]">
                Suppose <strong>YES costs 50¢</strong> (meaning the market thinks there is a 50% chance).
                You put in <strong className="text-[var(--text-primary)]">$100 USDC</strong> and receive{" "}
                <strong className="text-[var(--text-primary)]">200 YES shares</strong>.
              </p>
              <ul className="space-y-1 text-xs text-[var(--text-secondary)] list-disc pl-5">
                <li>
                  <strong className="text-[var(--yes-color)]">If YES wins:</strong> Each share pays{" "}
                  <strong>$1.00</strong>, so you receive <strong>$200 USDC</strong> (+$100 profit).
                </li>
                <li>
                  <strong className="text-[var(--no-color)]">If NO wins:</strong> The most you can ever lose is your <strong>$100 stake</strong>—never liquidated by sudden overnight gaps.
                </li>
                <li>
                  <strong className="text-[var(--text-primary)]">Don&apos;t want to wait?</strong> If YES rises from 50¢ to 75¢ early, hit <strong>Cash Out</strong> to lock in ~$150 (+$50 profit) on the spot.
                </li>
              </ul>
            </div>

            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 flex items-start gap-3 text-xs">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--volt-text-accent)]" />
              <div className="space-y-1">
                <div className="font-semibold text-[var(--text-primary)]">
                  Bonus: Yield-Bearing Shares (Boost Without Paying Extra)
                </div>
                <p className="leading-relaxed text-[var(--text-secondary)]">
                  While you hold open prediction shares, Voltz&apos;s 4.5% annualized outcome boost automatically adds extra free shares to your position—meaning a bigger payout if you win at zero extra cost.
                </p>
              </div>
            </div>
          </Card>

          {/* 03. 1-Click Voltz Shield */}
          <Card id="voltz-shield" padding="lg" className="scroll-mt-24 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--volt-text-accent)]">
                03 · Signature Feature · 1-Click Voltz Shield
              </span>
              <Badge variant="volt" dot>
                Built-In Flash-Wick Insurance
              </Badge>
            </div>

            <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              What is Voltz Shield? Protect your leveraged perp in one click.
            </h2>

            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              Every crypto trader knows the pain of opening a 10x Long only to get stopped out by a sudden 5-minute flash-crash wick right before the price bounces back.{" "}
              <strong className="text-[var(--text-primary)]">1-Click Voltz Shield</strong> solves this by pairing your perpetual trade with an automatic opposite short-window prediction hedge in one single click.
            </p>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 space-y-2">
                <div className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                  <Shield className="h-4 w-4 text-[var(--volt-text-accent)]" />
                  How It Works ($120 Example)
                </div>
                <p className="leading-relaxed text-[var(--text-secondary)]">
                  You want to go <strong>10x LONG on SOL</strong> with <strong>$100 margin</strong> ($1,000 position size). You add a <strong>$20 Voltz Shield</strong> on the <strong>15-minute SOL NO</strong> market:
                </p>
                <ul className="space-y-1.5 text-[var(--text-secondary)]">
                  <li>
                    <strong className="text-[var(--yes-color)]">Scenario A — SOL pumps:</strong> Your 10x Long makes big profits. Your shield expires capped at $20—like a cheap insurance premium.
                  </li>
                  <li>
                    <strong className="text-[var(--volt-text-accent)]">Scenario B — Sudden flash dump:</strong> SOL drops below strike in 15 minutes. Your $20 NO Shield automatically pays out <strong>~$40 USDC</strong> right into your account, cushioning your downside!
                  </li>
                </ul>
              </div>

              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 space-y-2.5">
                <div className="font-semibold text-[var(--text-primary)]">
                  Why Traders Love Voltz Shield
                </div>
                <div className="space-y-2 text-[var(--text-secondary)]">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--yes-color)]" />
                    <span><strong>All-or-nothing execution:</strong> Both legs open atomically. If either leg fails, the whole order rolls back automatically.</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--yes-color)]" />
                    <span><strong>Works both ways:</strong> LONG perps auto-pair with a NO downside shield; SHORT perps auto-pair with a YES squeeze shield.</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--yes-color)]" />
                    <span><strong>Flexible amounts:</strong> Enter any perp margin ($5+) and any shield size ($1+) you want on the <Link href="/perps" className="underline text-[var(--text-primary)]">/perps</Link> page.</span>
                  </div>
                </div>
              </div>
            </div>
          </Card>

          {/* 04. Voltz Combos */}
          <Card id="voltz-combo" padding="lg" className="scroll-mt-24 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--volt-text-accent)]">
                04 · Signature Feature · Voltz Combos
              </span>
              <Badge variant="yes">Zero Liquidation · Max Loss Capped</Badge>
            </div>

            <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              What is a Voltz Combo? Multiply your odds across 2–3 events with zero liquidation.
            </h2>

            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              Want leveraged-style returns without worrying about getting liquidated by a 2-second price wick?{" "}
              <strong className="text-[var(--text-primary)]">Voltz Combos</strong> let you combine{" "}
              <strong className="text-[var(--text-primary)]">2 or 3 different markets</strong> (for example, BTC + ETH + NVDA) onto one ticket. Because the odds multiply together, your payout grows fast—while your maximum possible loss stays locked at your original stake.
            </p>

            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 space-y-3 text-xs">
              <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                <Layers className="h-4 w-4 text-[var(--volt-text-accent)]" />
                Simple 2-Leg Combo Example ($50 Stake)
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 font-mono">
                <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3">
                  <div className="text-[10px] text-[var(--text-muted)]">LEG 1</div>
                  <div className="mt-1 text-[var(--text-primary)]">BTC 15m · YES (50¢)</div>
                </div>
                <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3">
                  <div className="text-[10px] text-[var(--text-muted)]">LEG 2</div>
                  <div className="mt-1 text-[var(--text-primary)]">SOL 15m · YES (50¢)</div>
                </div>
                <div className="rounded-lg bg-[var(--volt-soft)] border border-[var(--volt-border)] p-3">
                  <div className="text-[10px] text-[var(--volt-text-accent)]">COMBINED PAYOUT</div>
                  <div className="mt-1 text-[var(--yes-color)] font-semibold">~3.9x ($195 USDC)</div>
                </div>
              </div>
              <p className="leading-relaxed text-[var(--text-secondary)]">
                <strong>Rule to remember:</strong> All legs on your ticket must win for the Combo to pay out, and each leg must be on a different asset (so you can&apos;t stack two BTC rounds in the same combo). You can never be liquidated mid-round.
              </p>
            </div>
          </Card>

          {/* 05. Prediction Credit & Smart Auto-Exit */}
          <Card id="credit-autoexit" padding="lg" className="scroll-mt-24 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--volt-text-accent)]">
                05 · Capital Efficiency &amp; Risk Automation
              </span>
              <Badge variant="default">Portfolio &amp; Perps Tools</Badge>
            </div>

            <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Borrow 35% against open predictions &amp; set Odds-Armed Auto-Exit
            </h2>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 space-y-2">
                <div className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                  <Coins className="h-4 w-4 text-[var(--volt-text-accent)]" />
                  Prediction Credit (Up to 35% LTV)
                </div>
                <p className="leading-relaxed text-[var(--text-secondary)]">
                  Have $200 locked in an open prediction you don&apos;t want to sell yet? Head to{" "}
                  <Link href="/portfolio" className="underline text-[var(--text-primary)]">/portfolio</Link>{" "}
                  and borrow up to <strong>35% ($70 USDC)</strong> instantly to take another trade—while still keeping 100% of your original prediction upside. Repay anytime before settlement.
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 space-y-2">
                <div className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                  <ShieldCheck className="h-4 w-4 text-[var(--yes-color)]" />
                  Odds-Armed Perp Auto-Exit
                </div>
                <p className="leading-relaxed text-[var(--text-secondary)]">
                  On <Link href="/perps" className="underline text-[var(--text-primary)]">/perps</Link>, you can tell Voltz: <em>&ldquo;Automatically close my SOL Long if SOL-15M NO odds stay above 70% for 2 straight ticks.&rdquo;</em> The multi-tick hold prevents false alarms from 1-second blips.
                </p>
              </div>
            </div>
          </Card>

          {/* 06. Hold-to-Earn Vaults, Honest APYs & Fair Auto-Settlement */}
          <Card id="vaults-settlement" padding="lg" className="scroll-mt-24 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--volt-text-accent)]">
                06 · Passive Yield, Honest APYs &amp; Refund Guarantee
              </span>
              <Badge variant="yes">24h Dispute · 100% Invalid Refund</Badge>
            </div>

            <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              How Hold-to-Earn vaults work &amp; where every APY number comes from
            </h2>

            <div className="space-y-3 text-sm leading-relaxed text-[var(--text-secondary)]">
              <p>
                <strong className="text-[var(--text-primary)]">Delta-Neutral Hold-to-Earn Vaults:</strong>{" "}
                When you deposit USDC (or tokenized stock tokens like NVDAx, TSLAx, AAPLx) into a Hold-to-Earn vault on{" "}
                <Link href="/vault" className="underline text-[var(--text-primary)]">/vault</Link>, the strategy holds 1x spot paired with a 1x short perpetual. Because the long and short cancel out price swings, you earn perpetual funding payments without betting on up or down.
              </p>

              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 space-y-2 text-xs">
                <div className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                  <TrendingUp className="h-4 w-4 text-[var(--volt-text-accent)]" />
                  APY Transparency (No Fake Numbers)
                </div>
                <ul className="space-y-1.5 text-[var(--text-secondary)] list-disc pl-5">
                  <li>
                    <strong className="text-[var(--text-primary)]">Unified pm-AMM LP Vault APY:</strong>{" "}
                    100% real realized fee velocity calculated directly from actual trading fees divided by real TVL (starts at <strong>0.00%</strong> on a fresh pool and grows as real trades execute).
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Crypto Funding Vaults (SOL / ETH / BTC):</strong>{" "}
                    Calculated live from Voltz&apos;s current annualized perpetual funding rate plus realized LP fee velocity.
                  </li>
                  <li>
                    <strong className="text-[var(--text-primary)]">Tokenized Stock Vaults (NVDAx / TSLAx / AAPLx):</strong>{" "}
                    Clearly labeled as Devnet oracle-implied funding parameters while running on Solana Devnet.
                  </li>
                </ul>
              </div>

              <div className="rounded-xl border border-[var(--yes-color)]/30 bg-[var(--yes-bg)] p-4 text-xs space-y-1.5">
                <div className="font-semibold text-[var(--yes-color)]">
                  24-Hour Dispute Window &amp; 100% Automatic Refund Guarantee
                </div>
                <p className="leading-relaxed text-[var(--text-secondary)]">
                  Every structured event market (Equities, IPOs, Macro, Catalysts) includes a transparent oracle source and a 24-hour dispute window. If an event is cancelled, postponed more than 30 days, or an oracle feed is unavailable, Voltz automatically returns <strong>100% of your net USDC collateral</strong>.
                </p>
              </div>
            </div>
          </Card>

          {/* Optional Trade Receipt Verifier */}
          <MatchVerifierCard />
        </article>
      </div>
    </div>
  );
}
