"use client";

import React from "react";
import Link from "next/link";
import { ArrowUp, ExternalLink } from "lucide-react";
import { useVolt } from "@/context/VoltContext";

export function Footer() {
  const { state, theme } = useVolt();
  const programId =
    state.solana.programId || "DaTxZgGFGKNhURZTBmYoWbDuqmiFcohWNRAZ4c3GiFf";
  const cluster = state.solana.cluster || "devnet";

  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <footer className="mt-16 border-t border-[var(--border-hairline)] bg-[var(--bg-page)]">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
        {/* Top 3-Column Editorial Directory */}
        <div className="grid grid-cols-1 gap-10 py-12 md:grid-cols-12">
          {/* Column 1: Brand Summary */}
          <div className="space-y-3 md:col-span-5">
            <Link
              href="/"
              className="inline-flex items-baseline gap-0.5 text-[17px] font-semibold tracking-[-0.03em] text-[var(--text-primary)]"
            >
              <span>VOLTZ</span>
              <span
                aria-hidden="true"
                className="ml-0.5 inline-block h-2 w-2 rounded-full bg-[var(--brand-dot)]"
                style={{
                  border: theme === "light" ? "1px solid #0A0A0B" : "none",
                }}
              />
            </Link>
            <p className="max-w-sm text-sm leading-relaxed text-[var(--text-secondary)]">
              Zero-liquidation event markets, IPO &amp; catalyst contracts, and up to 50x
              perpetuals on Solana under one unified share-accounted vault.
            </p>
            <div className="pt-1 font-mono text-xs text-[var(--text-muted)]">
              Program:{" "}
              <a
                href={`https://solscan.io/account/${programId}?cluster=${cluster}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-4"
              >
                {programId.slice(0, 8)}...{programId.slice(-6)}
              </a>
            </div>
          </div>

          {/* Column 2: Product */}
          <div className="space-y-3 md:col-span-3 md:col-start-7">
            <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
              Product
            </div>
            <ul className="space-y-2.5 text-[13px] text-[var(--text-secondary)]">
              <li>
                <Link href="/markets" className="hover:text-[var(--text-primary)] transition-colors">
                  Prediction Markets
                </Link>
              </li>
              <li>
                <Link href="/perps" className="hover:text-[var(--text-primary)] transition-colors">
                  Perpetual Futures
                </Link>
              </li>
              <li>
                <Link href="/vault" className="hover:text-[var(--text-primary)] transition-colors">
                  pm-AMM LP Vault
                </Link>
              </li>
              <li>
                <Link href="/portfolio" className="hover:text-[var(--text-primary)] transition-colors">
                  Portfolio &amp; Custody
                </Link>
              </li>
              <li>
                <Link href="/docs" className="hover:text-[var(--text-primary)] transition-colors">
                  Documentation
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Protocol */}
          <div className="space-y-3 md:col-span-3">
            <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
              Protocol
            </div>
            <ul className="space-y-2.5 text-[13px] text-[var(--text-secondary)]">
              <li>
                <a
                  href={`https://solscan.io/account/${programId}?cluster=${cluster}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 hover:text-[var(--text-primary)] transition-colors"
                >
                  Devnet Explorer <ExternalLink className="h-3 w-3" strokeWidth={1.6} />
                </a>
              </li>
              <li>
                <Link
                  href="/docs#auth-deploy"
                  className="hover:text-[var(--text-primary)] transition-colors"
                >
                  Security Model
                </Link>
              </li>
              <li>
                <Link
                  href="/docs#match-verifier"
                  className="hover:text-[var(--text-primary)] transition-colors"
                >
                  2h Merkle Verifier
                </Link>
              </li>
              <li>
                <Link
                  href="/docs#v2-markets-shield"
                  className="hover:text-[var(--text-primary)] transition-colors"
                >
                  Dispute &amp; Refund Rules
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Signature Full-Width Editorial Display Wordmark */}
        <div
          aria-hidden="true"
          className="select-none overflow-hidden border-t border-[var(--border-hairline)] pt-6 pb-2 text-center"
        >
          <div className="inline-flex items-baseline justify-center font-semibold leading-[0.88] tracking-[-0.055em] text-[clamp(4.25rem,17vw,14rem)] bg-gradient-to-b from-[#E8FF00]/32 via-[var(--text-primary)]/20 to-transparent bg-clip-text text-transparent">
            <span>VOLTZ</span>
            <span className="ml-1 inline-block h-[0.16em] w-[0.16em] rounded-full bg-[var(--brand-dot)] opacity-75" />
          </div>
        </div>

        {/* Bottom Copyright & Back-to-Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-hairline)] py-6 text-xs text-[var(--text-muted)]">
          <div className="flex flex-wrap items-center gap-2">
            <span>© {new Date().getFullYear()} Voltz Protocol</span>
            <span aria-hidden="true">·</span>
            <span>Solana Devnet</span>
          </div>

          <button
            type="button"
            onClick={scrollToTop}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            Back to top <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.6} />
          </button>
        </div>
      </div>
    </footer>
  );
}
