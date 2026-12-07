"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  CheckCircle2,
  Copy,
  ExternalLink,
  Lock,
  LogOut,
  Mail,
  Menu,
  Moon,
  Plus,
  ShieldCheck,
  Sun,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { useVolt } from "@/context/VoltContext";
import { Badge, Button, Input, Modal, Tabs } from "@/components/ui";

const NAV_ITEMS = [
  { href: "/markets", label: "Markets" },
  { href: "/perps", label: "Perps" },
  { href: "/vault", label: "Vault" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/docs", label: "Docs" },
];

const LANDING_NAV_ITEMS = [
  { href: "#interactive-preview", label: "Platform" },
  { href: "#stock-earn", label: "Earn on Stocks" },
  { href: "#gradient-markets", label: "Live Markets" },
  { href: "/docs", label: "Docs" },
];

type DepositAssetTab = "USDC" | "SOL" | "NVDAx" | "TSLAx" | "AAPLx";

const OFFICIAL_DEVNET_USDC_MINT = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
const DEFAULT_EQUITY_PRICES: Record<string, number> = {
  USDC: 1,
  NVDAx: 138.5,
  TSLAx: 342.0,
  AAPLx: 228.0,
};

export function Navbar() {
  const pathname = usePathname();
  const { setVisible: openSolanaWalletModal } = useWalletModal();
  const {
    theme,
    toggleTheme,
    state,
    activeWallet,
    walletSolBalance,
    subAccount,
    refreshSubAccount,
    activeMode,
    demoUnlocked,
    switchMode,
    unlockDemoWithWallet,
    syncSubAccountDemoUnlock,
    depositDevnetWithWallet,
    depositSplWithWallet,
    mintDevnetTestSpl,
    syncSubAccountDeposit,
    withdrawDevnetUsd,
    demoModalOpen,
    setDemoModalOpen,
    collateralModalOpen,
    setCollateralModalOpen,
    authLabel,
    isAuthenticated,
    logoutWeb2,
    authModalOpen,
    setAuthModalOpen,
    privyTriggerLogin,
    faucetTopUp,
    toast,
    showToast,
  } = useVolt();

  const isLanding = pathname === "/";
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [demoBusy, setDemoBusy] = useState(false);

  const [colTab, setColTab] = useState<"DEPOSIT" | "WITHDRAW">("DEPOSIT");
  const [depositAsset, setDepositAsset] = useState<DepositAssetTab>("USDC");
  const [solDepositInput, setSolDepositInput] = useState("0.5");
  const [splDepositInput, setSplDepositInput] = useState("50");
  const [usdWithdrawInput, setUsdWithdrawInput] = useState("25");
  const [colBusy, setColBusy] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  const balance = state.user?.account.balanceUsd ?? 0;
  const points = state.user?.account.predictPoints ?? 0;
  const solSpot = state.oracles.SOL?.price || 72;
  const subAccountAddr = subAccount?.subAccountAddress || "";

  function handleSignInClick() {
    if (privyTriggerLogin) {
      privyTriggerLogin();
    } else {
      setAuthModalOpen(true);
    }
  }

  function copyAddress(addr: string) {
    if (!addr) return;
    void navigator.clipboard?.writeText(addr);
    showToast("ok", "Personal Devnet Sub-Account address copied!");
  }

  return (
    <>
      <header className="sticky top-0 z-40 h-16 border-b border-[var(--border-hairline)] bg-[var(--bg-page)]/80 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-[1240px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          {/* Left: VOLTZ. Editorial Wordmark + Circular Brand Dot */}
          <Link
            href="/"
            aria-label="Voltz Home"
            className="inline-flex shrink-0 items-baseline gap-0.5 rounded-md py-1 text-[17px] font-semibold tracking-[-0.03em] text-[var(--text-primary)]"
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

          {/* Center: Landing Anchors on "/" OR Trading Terminal Nav Links on App Routes */}
          {isLanding ? (
            <nav
              aria-label="Landing navigation"
              className="hidden lg:flex h-full items-center gap-7"
            >
              {LANDING_NAV_ITEMS.map((item) =>
                item.href.startsWith("#") ? (
                  <a
                    key={item.href}
                    href={item.href}
                    className="relative flex h-full items-center text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors duration-150"
                  >
                    {item.label}
                  </a>
                ) : (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="relative flex h-full items-center text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors duration-150"
                  >
                    {item.label}
                  </Link>
                )
              )}
            </nav>
          ) : (
            <nav
              aria-label="Primary navigation"
              className="hidden lg:flex h-full items-center gap-7"
            >
              {NAV_ITEMS.map((item) => {
                const active = pathname?.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={[
                      "relative flex h-full items-center text-[13px] font-medium transition-colors duration-150",
                      active
                        ? "text-[var(--text-primary)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                    ].join(" ")}
                  >
                    {item.label}
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[var(--volt-text-accent)]"
                      />
                    )}
                  </Link>
                );
              })}
            </nav>
          )}

          {/* Right: Landing Launch App CTA on "/" OR Trading Terminal Controls on App Routes */}
          <div className="flex shrink-0 items-center gap-2">
            {isLanding ? (
              <>
                <a
                  href="https://jup.ag/swap/SOL-USDC"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition-colors"
                >
                  Swap SOL → USDC
                  <ExternalLink className="h-3 w-3" strokeWidth={1.6} />
                </a>

                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors duration-150 cursor-pointer"
                >
                  {theme === "dark" ? (
                    <Sun className="h-4 w-4" strokeWidth={1.6} />
                  ) : (
                    <Moon className="h-4 w-4" strokeWidth={1.6} />
                  )}
                </button>

                <Link href="/markets">
                  <Button variant="volt" size="md">
                    Launch App <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.8} />
                  </Button>
                </Link>
              </>
            ) : (
              <>
            {/* Compact Mode Switcher Pill (Desktop & Tablet) */}
            <div
              role="group"
              aria-label="Trading mode"
              className="hidden md:flex items-center rounded-full bg-[var(--bg-elevated)] border border-[var(--border-color)] p-0.5 text-[11px] font-medium"
            >
              <button
                type="button"
                aria-pressed={activeMode === "DEVNET_LIVE"}
                onClick={() => void switchMode("DEVNET_LIVE")}
                className={[
                  "inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition-colors duration-150 cursor-pointer",
                  activeMode === "DEVNET_LIVE"
                    ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                ].join(" ")}
                title="Real Devnet Mode: production Solana Devnet collateral & custody"
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[var(--yes-color)]"
                />
                Devnet
              </button>
              <button
                type="button"
                aria-pressed={activeMode === "DEMO"}
                onClick={() => void switchMode("DEMO")}
                className={[
                  "inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition-colors duration-150 cursor-pointer",
                  activeMode === "DEMO"
                    ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                ].join(" ")}
                title={
                  demoUnlocked
                    ? "Counterpart Demo Mode Unlocked"
                    : "Unlock Counterpart Demo Mode (2.5 Devnet SOL)"
                }
              >
                {!demoUnlocked && <Lock className="h-3 w-3" strokeWidth={1.6} />}
                Demo
              </button>
            </div>

            {/* Balance & Deposit Trigger (Desktop) */}
            {activeMode === "DEVNET_LIVE" ? (
              <button
                type="button"
                onClick={() => setCollateralModalOpen(true)}
                className="hidden xl:inline-flex items-center gap-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] hover:border-[var(--border-strong)] px-3 h-9 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 cursor-pointer tabular-nums"
                title="Deposit or Withdraw Real Devnet SOL Collateral"
              >
                <span className="font-mono">
                  $
                  {balance.toLocaleString("en-US", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </span>
                <span className="h-3 w-px bg-[var(--border-color)]" />
                <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                  <ArrowDownToLine className="h-3.5 w-3.5" strokeWidth={1.6} />
                  Deposit
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void faucetTopUp()}
                className="hidden xl:inline-flex items-center gap-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] hover:border-[var(--border-strong)] px-3 h-9 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 cursor-pointer tabular-nums"
                title="Claim +$1,000 Demo Counterpart Funds (1 claim / 24h)"
              >
                <span className="font-mono">
                  $
                  {balance.toLocaleString("en-US", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </span>
                <span className="h-3 w-px bg-[var(--border-color)]" />
                <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.6} />
                  +$1k
                </span>
              </button>
            )}

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors duration-150 cursor-pointer"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" strokeWidth={1.6} />
              ) : (
                <Moon className="h-4 w-4" strokeWidth={1.6} />
              )}
            </button>

            {/* Primary CTA or Authenticated Wallet Chip */}
            {isAuthenticated ? (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/portfolio"
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] hover:border-[var(--border-strong)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 max-w-[132px] sm:max-w-[168px]"
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--yes-color)]" />
                  <span className="truncate font-mono">{authLabel}</span>
                </Link>
                <button
                  type="button"
                  onClick={logoutWeb2}
                  title="Sign out"
                  aria-label="Sign out"
                  className="hidden sm:flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors duration-150 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" strokeWidth={1.6} />
                </button>
              </div>
            ) : (
              <Button variant="volt" size="md" onClick={handleSignInClick}>
                <span className="sm:hidden">Connect</span>
                <span className="hidden sm:inline-flex items-center gap-1.5">
                  Connect Wallet <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.8} />
                </span>
              </Button>
            )}

            {/* Mobile Drawer Trigger */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              className="flex lg:hidden h-9 w-9 items-center justify-center rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] text-[var(--text-primary)] transition-colors duration-150 cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" strokeWidth={1.6} />
              ) : (
                <Menu className="h-4 w-4" strokeWidth={1.6} />
              )}
            </button>
              </>
            )}
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {!isLanding && mobileMenuOpen && (
          <div
            id="mobile-nav-drawer"
            className="lg:hidden border-b border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-4 space-y-4 shadow-[0_24px_64px_rgba(0,0,0,0.55)]"
          >
            <nav aria-label="Mobile navigation" className="grid grid-cols-2 gap-2">
              {NAV_ITEMS.map((item) => {
                const active = pathname?.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMobileMenuOpen(false)}
                    className={[
                      "rounded-lg px-3 py-2.5 text-center text-[13px] font-medium transition-colors duration-150",
                      active
                        ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                        : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-color)]",
                    ].join(" ")}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="flex items-center justify-between rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] px-3.5 py-2.5 text-xs tabular-nums">
              <div>
                <span className="text-[var(--text-muted)]">
                  {activeMode === "DEMO" ? "Demo Balance: " : "Devnet Balance: "}
                </span>
                <strong className="font-mono text-sm text-[var(--text-primary)]">
                  $
                  {balance.toLocaleString("en-US", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </strong>
              </div>
              <div className="font-mono font-medium text-[var(--text-primary)]">
                {points.toLocaleString()} <span className="text-[var(--text-muted)]">VP</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Mobile trading mode"
                className="flex flex-1 items-center rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] p-1 text-xs font-medium"
              >
                <button
                  type="button"
                  aria-pressed={activeMode === "DEVNET_LIVE"}
                  onClick={() => {
                    void switchMode("DEVNET_LIVE");
                    setMobileMenuOpen(false);
                  }}
                  className={[
                    "flex flex-1 items-center justify-center gap-1 rounded-md py-1.5 transition-colors",
                    activeMode === "DEVNET_LIVE"
                      ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)]",
                  ].join(" ")}
                >
                  <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.6} />
                  Devnet
                </button>
                <button
                  type="button"
                  aria-pressed={activeMode === "DEMO"}
                  onClick={() => {
                    void switchMode("DEMO");
                    setMobileMenuOpen(false);
                  }}
                  className={[
                    "flex flex-1 items-center justify-center gap-1 rounded-md py-1.5 transition-colors",
                    activeMode === "DEMO"
                      ? "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)]",
                  ].join(" ")}
                >
                  {!demoUnlocked && <Lock className="h-3 w-3" strokeWidth={1.6} />}
                  Demo
                </button>
              </div>

              {activeMode === "DEVNET_LIVE" ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setCollateralModalOpen(true);
                  }}
                >
                  <ArrowDownToLine className="h-3.5 w-3.5" strokeWidth={1.6} />
                  Deposit
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void faucetTopUp();
                  }}
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.6} />
                  +$1k Demo
                </Button>
              )}

              {isAuthenticated && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    logoutWeb2();
                  }}
                >
                  <LogOut className="h-3.5 w-3.5" strokeWidth={1.6} />
                  Sign Out
                </Button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Modal 1: Unlock Counterpart Demo Mode (2.5 Devnet SOL Access Gate) */}
      <Modal
        open={demoModalOpen}
        onClose={() => setDemoModalOpen(false)}
        title="Unlock Counterpart Demo Mode"
        subtitle="One-time 2.5 Devnet SOL anti-sybil access fee"
        icon={<Lock className="h-4 w-4" strokeWidth={1.6} />}
      >
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          Demo Mode grants{" "}
          <strong className="text-[var(--text-primary)]">$2,500.00 Counterpart Funds</strong> (plus
          +$1k / 24h top-ups) in an isolated pool so bots cannot farm Real Devnet liquidity. Send{" "}
          <strong className="text-[var(--text-primary)]">2.5 Devnet SOL</strong> on Solana Devnet
          to unlock permanently for{" "}
          <span className="font-mono text-[var(--text-primary)]">
            {activeWallet.slice(0, 6)}..{activeWallet.slice(-4)}
          </span>
          .
        </p>

        <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] p-3.5 text-xs space-y-2 tabular-nums">
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">Your Wallet Devnet SOL</span>
            <strong className="font-mono text-[var(--text-primary)]">
              {walletSolBalance.toFixed(3)} SOL
            </strong>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">Required Access Fee</span>
            <Badge variant="ivory">2.500 Devnet SOL</Badge>
          </div>
        </div>

        <Button
          variant="primary"
          size="lg"
          fullWidth
          loading={demoBusy}
          onClick={async () => {
            setDemoBusy(true);
            try {
              await unlockDemoWithWallet();
            } finally {
              setDemoBusy(false);
            }
          }}
        >
          <Zap className="h-4 w-4" strokeWidth={1.8} />
          {demoBusy
            ? "Verifying on Solana Devnet..."
            : "2.5 SOL on Devnet — Unlock $2,500 Demo"}
        </Button>

        <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] p-3.5 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-[var(--text-primary)]">
              Your Seed-Derived Devnet Sub-Account
            </span>
            <Badge variant="default">voltz:subaccount:v1</Badge>
          </div>
          <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
            Send 2.5 Devnet SOL directly to your personal deterministic sub-account below, then click{" "}
            <strong className="text-[var(--text-primary)]">Sync Sub-Account</strong>. No tx-signature paste required.
          </p>
          <div className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-2 font-mono text-[11px]">
            <span className="truncate text-[var(--text-secondary)]">
              {subAccountAddr || "Deriving sub-account..."}
            </span>
            <Button variant="secondary" size="sm" onClick={() => copyAddress(subAccountAddr)}>
              <Copy className="h-3 w-3" strokeWidth={1.6} />
              Copy
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
            <span className="text-[var(--text-muted)]">
              Uncredited Sub-Account Balance:{" "}
              <strong className="font-mono text-[var(--text-primary)]">
                {(subAccount?.uncreditedSol ?? 0).toFixed(3)} SOL
              </strong>
            </span>
            <Button
              variant="secondary"
              size="sm"
              loading={demoBusy}
              onClick={async () => {
                setDemoBusy(true);
                try {
                  await refreshSubAccount();
                  await syncSubAccountDemoUnlock();
                } finally {
                  setDemoBusy(false);
                }
              }}
            >
              Sync Sub-Account &amp; Unlock
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal 2: Real Devnet Mode Collateral Deposit & Withdrawal */}
      <Modal
        open={collateralModalOpen}
        onClose={() => setCollateralModalOpen(false)}
        title="Real Devnet Collateral Vault"
        subtitle={`On-chain Solana Devnet custody · Live SOL/USD = $${solSpot.toFixed(2)}`}
        icon={<ShieldCheck className="h-4 w-4" strokeWidth={1.6} />}
      >
        <Tabs
          fullWidth
          ariaLabel="Collateral action"
          value={colTab}
          onChange={setColTab}
          items={[
            {
              value: "DEPOSIT",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <ArrowDownToLine className="h-3.5 w-3.5" strokeWidth={1.6} /> Deposit USDC / SOL / SPL
                </span>
              ),
            },
            {
              value: "WITHDRAW",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <ArrowUpFromLine className="h-3.5 w-3.5" strokeWidth={1.6} /> Withdraw
                </span>
              ),
            },
          ]}
        />

        {colTab === "DEPOSIT" ? (
          <div className="space-y-4 text-xs">
            {/* Asset Selector: USDC, SOL, NVDAx, TSLAx, AAPLx */}
            <div className="flex flex-wrap gap-1.5">
              {(["USDC", "SOL", "NVDAx", "TSLAx", "AAPLx"] as const).map((asset) => {
                const active = depositAsset === asset;
                return (
                  <button
                    key={asset}
                    type="button"
                    onClick={() => {
                      setDepositAsset(asset);
                      setSplDepositInput(asset === "USDC" ? "50" : "1");
                    }}
                    className={[
                      "rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-medium transition-colors cursor-pointer",
                      active
                        ? "border-[var(--volt-border)] bg-[var(--volt-soft)] text-[var(--volt-text-accent)]"
                        : "border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                    ].join(" ")}
                  >
                    {asset}
                  </button>
                );
              })}
            </div>

            {depositAsset === "SOL" ? (
              <>
                <Input
                  label="Amount (Devnet SOL)"
                  labelRight={`Wallet: ${walletSolBalance.toFixed(3)} SOL`}
                  type="number"
                  step="0.1"
                  min="0.01"
                  mono
                  value={solDepositInput}
                  onChange={(e) => setSolDepositInput(e.target.value)}
                />

                <div className="grid grid-cols-4 gap-2">
                  {["0.1", "0.5", "1", "2"].map((v) => (
                    <Button
                      key={v}
                      variant="secondary"
                      size="sm"
                      onClick={() => setSolDepositInput(v)}
                    >
                      {v} SOL
                    </Button>
                  ))}
                </div>

                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-[var(--text-muted)]">Estimated Margin Credit</span>
                  <strong className="font-mono text-sm text-[var(--text-primary)]">
                    ~${((Number(solDepositInput) || 0) * solSpot).toFixed(2)} USD
                  </strong>
                </div>

                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={colBusy}
                  onClick={async () => {
                    setColBusy(true);
                    try {
                      await depositDevnetWithWallet(Number(solDepositInput));
                    } finally {
                      setColBusy(false);
                    }
                  }}
                >
                  <Zap className="h-4 w-4" strokeWidth={1.8} />
                  {colBusy ? "Confirming on Solana Devnet..." : "Deposit Devnet SOL Collateral"}
                </Button>
              </>
            ) : (
              (() => {
                const matchedSpl = subAccount?.splTokens?.find((t) => t.symbol === depositAsset);
                const mintAddress =
                  matchedSpl?.mint ||
                  (depositAsset === "USDC" ? OFFICIAL_DEVNET_USDC_MINT : "");
                const unitPrice = matchedSpl?.priceUsd ?? DEFAULT_EQUITY_PRICES[depositAsset] ?? 1;
                const estUsd = (Number(splDepositInput) || 0) * unitPrice;
                const presets =
                  depositAsset === "USDC" ? ["10", "50", "100", "250"] : ["0.5", "1", "2", "5"];

                return (
                  <>
                    <Input
                      label={`Amount (${depositAsset} SPL · Solana Devnet)`}
                      labelRight={`Ref: $${unitPrice.toFixed(2)} / ${depositAsset}`}
                      type="number"
                      step={depositAsset === "USDC" ? "10" : "0.5"}
                      min="0.1"
                      mono
                      value={splDepositInput}
                      onChange={(e) => setSplDepositInput(e.target.value)}
                    />

                    <div className="grid grid-cols-4 gap-2">
                      {presets.map((v) => (
                        <Button
                          key={v}
                          variant="secondary"
                          size="sm"
                          onClick={() => setSplDepositInput(v)}
                        >
                          {v} {depositAsset}
                        </Button>
                      ))}
                    </div>

                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="text-[var(--text-muted)]">Estimated USD Margin Credit</span>
                      <strong className="font-mono text-sm text-[var(--yes-color)]">
                        ~${estUsd.toFixed(2)} USD
                      </strong>
                    </div>

                    {mintAddress && (
                      <div className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-2.5 py-1.5 font-mono text-[10px]">
                        <span className="truncate text-[var(--text-muted)]">
                          Mint: <span className="text-[var(--text-secondary)]">{mintAddress}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => copyAddress(mintAddress)}
                          className="shrink-0 font-sans font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          Copy
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <Button
                        variant="primary"
                        size="md"
                        fullWidth
                        loading={colBusy}
                        disabled={!mintAddress}
                        onClick={async () => {
                          setColBusy(true);
                          try {
                            await depositSplWithWallet({
                              mint: mintAddress,
                              decimals: matchedSpl?.decimals ?? 6,
                              uiAmount: Number(splDepositInput),
                              symbol: depositAsset,
                            });
                          } finally {
                            setColBusy(false);
                          }
                        }}
                      >
                        <Zap className="h-3.5 w-3.5" strokeWidth={1.8} />
                        Deposit {depositAsset}
                      </Button>

                      <Button
                        variant="secondary"
                        size="md"
                        fullWidth
                        loading={colBusy}
                        onClick={async () => {
                          setColBusy(true);
                          try {
                            const testSym =
                              depositAsset === "USDC" ? "vUSDC" : depositAsset;
                            await mintDevnetTestSpl(
                              testSym,
                              depositAsset === "USDC" ? 100 : 1
                            );
                          } finally {
                            setColBusy(false);
                          }
                        }}
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={1.8} />
                        Mint Devnet {depositAsset === "USDC" ? "100 vUSDC" : `1 ${depositAsset}`}
                      </Button>
                    </div>

                    {/* 3rd-Party Swap & Devnet Faucet Strip */}
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)]/70 p-2.5 text-[11px]">
                      <span className="text-[var(--text-muted)]">Need USDC?</span>
                      <a
                        href="https://jup.ag/swap/SOL-USDC"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-1 font-medium text-[var(--text-primary)] hover:border-[var(--volt-border)]"
                      >
                        Jupiter Swap <ExternalLink className="h-3 w-3" />
                      </a>
                      <a
                        href="https://raydium.io/swap/?inputMint=sol&outputMint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-1 font-medium text-[var(--text-primary)] hover:border-[var(--volt-border)]"
                      >
                        Raydium <ExternalLink className="h-3 w-3" />
                      </a>
                      <a
                        href="https://faucet.circle.com"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-1 font-medium text-[var(--volt-text-accent)] hover:border-[var(--volt-border)]"
                      >
                        Circle Devnet USDC <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </>
                );
              })()
            )}

            <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-[var(--text-primary)]">
                  Your Personal Seed-Derived Sub-Account
                </span>
                {subAccount?.explorerUrl && (
                  <a
                    href={subAccount.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] underline text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Solscan <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                Send Devnet <strong>SOL, USDC, vUSDC, NVDAx, TSLAx, or AAPLx</strong> directly to
                your seed-derived sub-account, then click Sync to credit USD margin automatically.
              </p>
              <div className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] p-2 font-mono text-[11px]">
                <span className="truncate text-[var(--text-secondary)]">
                  {subAccountAddr || "Deriving your Devnet sub-account..."}
                </span>
                <Button variant="secondary" size="sm" onClick={() => copyAddress(subAccountAddr)}>
                  <Copy className="h-3 w-3" strokeWidth={1.6} />
                  Copy
                </Button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 tabular-nums text-[11px]">
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[var(--text-muted)]">
                  <span>
                    SOL:{" "}
                    <strong className="font-mono text-[var(--text-primary)]">
                      {(subAccount?.onChainSol ?? 0).toFixed(3)}
                    </strong>
                  </span>
                  {(subAccount?.splTokens || [])
                    .filter((t) => t.onChainUi > 0 || t.symbol === "USDC")
                    .slice(0, 3)
                    .map((t) => (
                      <span key={t.symbol}>
                        {t.symbol}:{" "}
                        <strong className="font-mono text-[var(--text-primary)]">
                          {t.onChainUi.toFixed(2)}
                        </strong>
                      </span>
                    ))}
                  <span>
                    Ready:{" "}
                    <strong className="font-mono text-[var(--yes-color)]">
                      ${(subAccount?.totalUncreditedUsd ?? 0).toFixed(2)}
                    </strong>
                  </span>
                </div>
                <Button
                  variant="volt"
                  size="sm"
                  loading={colBusy}
                  onClick={async () => {
                    setColBusy(true);
                    try {
                      await refreshSubAccount();
                      await syncSubAccountDeposit();
                    } finally {
                      setColBusy(false);
                    }
                  }}
                >
                  Sync All Deposits
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            <Input
              label="Withdraw Amount (USD)"
              labelRight={`Available: $${(state.user?.account.liveBalanceUsd ?? 0).toFixed(2)}`}
              type="number"
              min="2"
              mono
              value={usdWithdrawInput}
              onChange={(e) => setUsdWithdrawInput(e.target.value)}
            />
            <div className="flex items-center justify-between tabular-nums">
              <span className="text-[var(--text-muted)]">
                Est. Devnet SOL Sent to {activeWallet.slice(0, 4)}..{activeWallet.slice(-4)}
              </span>
              <strong className="font-mono text-sm text-[var(--text-primary)]">
                ~{((Number(usdWithdrawInput) || 0) / solSpot).toFixed(4)} SOL
              </strong>
            </div>
            <Button
              variant="primary"
              size="lg"
              fullWidth
              loading={colBusy}
              onClick={async () => {
                setColBusy(true);
                try {
                  await withdrawDevnetUsd(Number(usdWithdrawInput));
                } finally {
                  setColBusy(false);
                }
              }}
            >
              <ArrowUpFromLine className="h-4 w-4" strokeWidth={1.8} />
              {colBusy ? "Executing Devnet Payout..." : "Withdraw to Solana Devnet Wallet"}
            </Button>
          </div>
        )}
      </Modal>

      {/* Modal 3: Sign-In Modal (Verified Privy Google/Email OTP, WalletConnect, or Solana Wallet) */}
      <Modal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        title="Sign in to Voltz"
        subtitle="Verified authentication only — sign in via Privy (Google OAuth, Email OTP, or WalletConnect QR) or connect a Solana Devnet wallet."
        icon={<Wallet className="h-4 w-4" strokeWidth={1.6} />}
      >
        <div className="space-y-3">
          {privyTriggerLogin ? (
            <Button
              variant="volt"
              size="lg"
              fullWidth
              onClick={() => {
                setAuthModalOpen(false);
                privyTriggerLogin();
              }}
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                />
              </svg>
              Google · Verified Email OTP · WalletConnect
            </Button>
          ) : (
            <div className="rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] p-3.5 text-xs text-[var(--text-secondary)] space-y-1.5">
              <div className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                <ShieldCheck className="h-4 w-4 text-[var(--volt-text-accent)]" strokeWidth={1.6} />
                Verified Google &amp; Email OTP Login (Privy)
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                Unverified email entry is disabled for security. Configure{" "}
                <code className="font-mono text-[var(--text-primary)]">NEXT_PUBLIC_PRIVY_APP_ID</code>{" "}
                in Vercel Environment Variables and whitelist this domain in Privy Allowed Origins
                to enable verified Google OAuth, Email OTP codes, and WalletConnect QR.
              </p>
            </div>
          )}

          <div className="py-1 text-center text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Or Cryptographic Solana Wallet
          </div>

          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={() => {
              setAuthModalOpen(false);
              openSolanaWalletModal(true);
            }}
          >
            <Wallet className="h-4 w-4" strokeWidth={1.6} />
            Connect Phantom / Solflare / Backpack
          </Button>
        </div>

        <div className="text-center font-mono text-[11px] text-[var(--text-muted)]">
          Session Keypair: {activeWallet.slice(0, 6)}...{activeWallet.slice(-4)}
        </div>
      </Modal>

      {/* Global Toast */}
      {toast && (
        <div
          role={toast.type === "err" ? "alert" : "status"}
          aria-live="polite"
          className={[
            "fixed right-4 bottom-4 left-4 sm:left-auto sm:right-6 sm:bottom-6 z-50 sm:max-w-sm rounded-xl bg-[var(--bg-surface)] p-4 shadow-[0_24px_64px_rgba(0,0,0,0.55)] border",
            toast.type === "err"
              ? "border-[var(--no-color)]/60"
              : "border-[var(--border-strong)]",
          ].join(" ")}
        >
          <div className="flex items-start gap-2.5 text-xs">
            {toast.type === "ok" ? (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--yes-color)]"
                strokeWidth={1.8}
              />
            ) : (
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--no-color)]"
                strokeWidth={1.8}
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-medium leading-snug text-[var(--text-primary)]">{toast.text}</p>
              {toast.url && (
                <a
                  href={toast.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex items-center gap-1 font-medium underline text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  View on Solscan <ExternalLink className="h-3 w-3" strokeWidth={1.6} />
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
