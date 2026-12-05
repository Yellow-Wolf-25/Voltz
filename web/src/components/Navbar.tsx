"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import {
  AlertCircle,
  ArrowDownToLine,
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

const NAV_ITEMS = [
  { href: "/", label: "Home" },
  { href: "/markets", label: "Predictions" },
  { href: "/perps", label: "Perps" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/docs", label: "Docs" },
];

export function Navbar() {
  const pathname = usePathname();
  const { setVisible: openSolanaWalletModal } = useWalletModal();
  const {
    theme,
    toggleTheme,
    state,
    activeWallet,
    walletSolBalance,
    activeMode,
    demoUnlocked,
    switchMode,
    unlockDemoWithWallet,
    unlockDemoWithTxSig,
    depositDevnetWithWallet,
    depositDevnetWithTxSig,
    withdrawDevnetUsd,
    demoModalOpen,
    setDemoModalOpen,
    collateralModalOpen,
    setCollateralModalOpen,
    authLabel,
    isAuthenticated,
    loginWithWeb2Email,
    logoutWeb2,
    authModalOpen,
    setAuthModalOpen,
    privyTriggerLogin,
    faucetTopUp,
    toast,
    showToast,
  } = useVolt();

  const [emailInput, setEmailInput] = useState("");
  const [gmailQuickOpen, setGmailQuickOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [demoTxSigInput, setDemoTxSigInput] = useState("");
  const [demoBusy, setDemoBusy] = useState(false);

  const [colTab, setColTab] = useState<"DEPOSIT" | "WITHDRAW">("DEPOSIT");
  const [solDepositInput, setSolDepositInput] = useState("0.5");
  const [depositTxSigInput, setDepositTxSigInput] = useState("");
  const [usdWithdrawInput, setUsdWithdrawInput] = useState("25");
  const [colBusy, setColBusy] = useState(false);

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  // Global Escape key handler for open modals and mobile drawer
  useEffect(() => {
    if (!demoModalOpen && !collateralModalOpen && !authModalOpen && !mobileMenuOpen) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (demoModalOpen) setDemoModalOpen(false);
        else if (collateralModalOpen) setCollateralModalOpen(false);
        else if (authModalOpen) setAuthModalOpen(false);
        else if (mobileMenuOpen) setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    demoModalOpen,
    collateralModalOpen,
    authModalOpen,
    mobileMenuOpen,
    setDemoModalOpen,
    setCollateralModalOpen,
    setAuthModalOpen,
  ]);

  const balance = state.user?.account.balanceUsd ?? 0;
  const points = state.user?.account.predictPoints ?? 0;
  const solSpot = state.oracles.SOL?.price || 72;
  const treasuryAddress =
    state.solana.treasuryWallet ||
    state.solana.keeperPubkey ||
    "8PuxKTKCugqADTCEnPEMJzTP5Qmfs4CRGY61SUWXTEBr";

  function handleSignInClick() {
    if (privyTriggerLogin) {
      privyTriggerLogin();
    } else {
      setAuthModalOpen(true);
    }
  }

  function copyAddress(addr: string) {
    void navigator.clipboard?.writeText(addr);
    showToast("ok", "Solana Devnet Vault address copied!");
  }

  return (
    <>
      <header
        className="sticky top-0 z-40 border-b backdrop-blur-md"
        style={{
          backgroundColor:
            theme === "dark" ? "rgba(9, 9, 11, 0.88)" : "rgba(255, 255, 255, 0.90)",
          borderColor: "var(--border-color)",
        }}
      >
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-2 px-4 py-3">
          {/* Brand + Signature Optimal-Big Neon Dot + Desktop Nav Links */}
          <div className="flex items-center gap-6 min-w-0">
            <Link
              href="/"
              className="flex shrink-0 items-center gap-2.5 rounded-xl"
              aria-label="Voltz Home"
            >
              <div
                className="flex h-9 w-9 items-center justify-center rounded-xl shadow-sm"
                style={{ backgroundColor: "var(--volt)", color: "#09090B" }}
              >
                <Zap className="h-5 w-5 fill-current stroke-[2.2]" />
              </div>
              <span className="inline-flex items-baseline text-lg font-black tracking-tight">
                VOLTZ
                <span
                  aria-hidden="true"
                  className="ml-0.5 inline-block h-2.5 w-2.5 rounded-full"
                  style={{
                    backgroundColor: "#E8FF00",
                    border: theme === "light" ? "1.5px solid #09090B" : "none",
                    boxShadow:
                      theme === "dark" ? "0 0 10px rgba(232, 255, 0, 0.55)" : "none",
                  }}
                />
              </span>
            </Link>

            <nav
              aria-label="Primary navigation"
              className="hidden lg:flex items-center gap-1 text-sm font-semibold"
            >
              {NAV_ITEMS.map((item) => {
                const active =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname?.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className="rounded-xl px-3.5 py-1.5 transition hover:opacity-90"
                    style={
                      active
                        ? {
                            backgroundColor: "var(--volt)",
                            color: "#09090B",
                            fontWeight: 700,
                          }
                        : { color: "var(--text-secondary)" }
                    }
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right Controls: Dual-Mode Switcher, Balance, Deposit/Faucet, Theme, Auth, Mobile Menu */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Dual-Mode Toggle: Real Devnet vs Demo Mode (Desktop & Tablet) */}
            <div
              role="group"
              aria-label="Trading mode"
              className="hidden md:flex items-center rounded-xl p-1 text-xs font-bold"
              style={{
                backgroundColor: "var(--bg-elevated)",
                border: "1px solid var(--border-color)",
              }}
            >
              <button
                type="button"
                aria-pressed={activeMode === "DEVNET_LIVE"}
                onClick={() => void switchMode("DEVNET_LIVE")}
                className="flex items-center gap-1 rounded-lg px-2.5 py-1 transition cursor-pointer"
                style={
                  activeMode === "DEVNET_LIVE"
                    ? { backgroundColor: "var(--volt)", color: "#09090B" }
                    : { color: "var(--text-secondary)" }
                }
                title="Real Devnet Mode: production Solana Devnet collateral & custody"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Real Devnet
              </button>
              <button
                type="button"
                aria-pressed={activeMode === "DEMO"}
                onClick={() => void switchMode("DEMO")}
                className="flex items-center gap-1 rounded-lg px-2.5 py-1 transition cursor-pointer"
                style={
                  activeMode === "DEMO"
                    ? { backgroundColor: "var(--volt)", color: "#09090B" }
                    : { color: "var(--text-secondary)" }
                }
                title={
                  demoUnlocked
                    ? "Counterpart Demo Mode Unlocked"
                    : "Unlock Counterpart Demo Mode (2.5 Devnet SOL)"
                }
              >
                {!demoUnlocked && <Lock className="h-3 w-3" />}
                Demo
              </button>
            </div>

            <div
              className="hidden xl:flex items-center gap-3 rounded-xl px-3.5 py-1.5 text-xs"
              style={{
                backgroundColor: "var(--bg-elevated)",
                border: "1px solid var(--border-color)",
              }}
            >
              <div>
                <span style={{ color: "var(--text-muted)" }}>
                  {activeMode === "DEMO" ? "Demo " : "Devnet "}
                </span>
                <strong className="font-mono text-sm">
                  $
                  {balance.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </strong>
              </div>
              <span className="h-3.5 w-px" style={{ backgroundColor: "var(--border-color)" }} />
              <div className="font-mono font-bold">
                {points.toLocaleString()} <span style={{ color: "var(--text-muted)" }}>VP</span>
              </div>
            </div>

            {activeMode === "DEVNET_LIVE" ? (
              <button
                type="button"
                onClick={() => setCollateralModalOpen(true)}
                className="hidden sm:flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold transition cursor-pointer hover:opacity-90"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  border: "1px solid var(--border-strong)",
                }}
                title="Deposit or Withdraw Real Devnet SOL Collateral"
              >
                <ArrowDownToLine className="h-3.5 w-3.5" />
                Deposit
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void faucetTopUp()}
                className="hidden sm:flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold transition cursor-pointer hover:opacity-90"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  border: "1px solid var(--border-color)",
                }}
                title="Claim +$1,000 Demo Counterpart Funds (1 claim / 24h)"
              >
                <Plus className="h-3.5 w-3.5" />
                +$1k Demo
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              className="flex h-9 w-9 items-center justify-center rounded-xl transition cursor-pointer hover:opacity-90"
              style={{
                backgroundColor: "var(--bg-elevated)",
                border: "1px solid var(--border-color)",
              }}
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4 text-[#E8FF00]" />
              ) : (
                <Moon className="h-4 w-4 text-[#09090B]" />
              )}
            </button>

            {isAuthenticated ? (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/portfolio"
                  className="volt-btn flex items-center gap-2 px-3 py-2 text-xs max-w-[130px] sm:max-w-none truncate"
                >
                  <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-600" />
                  <span className="truncate">{authLabel}</span>
                </Link>
                <button
                  type="button"
                  onClick={logoutWeb2}
                  title="Sign out"
                  aria-label="Sign out"
                  className="hidden sm:flex h-9 w-9 items-center justify-center rounded-xl cursor-pointer hover:opacity-90"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    border: "1px solid var(--border-color)",
                  }}
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleSignInClick}
                className="volt-btn px-3 sm:px-4 py-2 text-xs shadow-sm whitespace-nowrap"
              >
                <span className="sm:hidden">Sign In</span>
                <span className="hidden sm:inline">Sign In / Connect</span>
              </button>
            )}

            {/* Mobile Drawer Trigger */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              className="flex lg:hidden h-9 w-9 items-center justify-center rounded-xl transition cursor-pointer"
              style={{
                backgroundColor: "var(--bg-elevated)",
                border: "1px solid var(--border-color)",
              }}
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div
            id="mobile-nav-drawer"
            className="lg:hidden border-t px-4 py-4 space-y-4"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-color)",
            }}
          >
            <nav aria-label="Mobile navigation" className="grid grid-cols-2 gap-1.5 text-sm font-semibold">
              {NAV_ITEMS.map((item) => {
                const active =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname?.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-xl px-3.5 py-2.5 text-center transition"
                    style={
                      active
                        ? {
                            backgroundColor: "var(--volt)",
                            color: "#09090B",
                            fontWeight: 700,
                          }
                        : {
                            backgroundColor: "var(--bg-elevated)",
                            color: "var(--text-secondary)",
                          }
                    }
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div
              className="flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs"
              style={{
                backgroundColor: "var(--bg-elevated)",
                border: "1px solid var(--border-color)",
              }}
            >
              <div>
                <span style={{ color: "var(--text-muted)" }}>
                  {activeMode === "DEMO" ? "Demo Balance: " : "Devnet Balance: "}
                </span>
                <strong className="font-mono text-sm">
                  $
                  {balance.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </strong>
              </div>
              <div className="font-mono font-bold">
                {points.toLocaleString()} <span style={{ color: "var(--text-muted)" }}>VP</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Mobile trading mode"
                className="flex flex-1 items-center rounded-xl p-1 text-xs font-bold"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  border: "1px solid var(--border-color)",
                }}
              >
                <button
                  type="button"
                  aria-pressed={activeMode === "DEVNET_LIVE"}
                  onClick={() => {
                    void switchMode("DEVNET_LIVE");
                    setMobileMenuOpen(false);
                  }}
                  className="flex flex-1 items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 transition"
                  style={
                    activeMode === "DEVNET_LIVE"
                      ? { backgroundColor: "var(--volt)", color: "#09090B" }
                      : { color: "var(--text-secondary)" }
                  }
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Real Devnet
                </button>
                <button
                  type="button"
                  aria-pressed={activeMode === "DEMO"}
                  onClick={() => {
                    void switchMode("DEMO");
                    setMobileMenuOpen(false);
                  }}
                  className="flex flex-1 items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 transition"
                  style={
                    activeMode === "DEMO"
                      ? { backgroundColor: "var(--volt)", color: "#09090B" }
                      : { color: "var(--text-secondary)" }
                  }
                >
                  {!demoUnlocked && <Lock className="h-3 w-3" />}
                  Demo
                </button>
              </div>

              {activeMode === "DEVNET_LIVE" ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setCollateralModalOpen(true);
                  }}
                  className="volt-btn flex items-center gap-1 px-3.5 py-2 text-xs"
                >
                  <ArrowDownToLine className="h-3.5 w-3.5" />
                  Deposit
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void faucetTopUp();
                  }}
                  className="volt-btn flex items-center gap-1 px-3.5 py-2 text-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  +$1k Demo
                </button>
              )}

              {isAuthenticated && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    logoutWeb2();
                  }}
                  className="flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    border: "1px solid var(--border-color)",
                    color: "var(--text-secondary)",
                  }}
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Modal 1: Unlock Counterpart Demo Mode (2.5 Devnet SOL Access Gate) */}
      {demoModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="demo-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDemoModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div
            className="w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
            style={{
              backgroundColor: "var(--bg-surface)",
              border: "1px solid var(--border-strong)",
            }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className="flex h-8 w-8 items-center justify-center rounded-lg"
                  style={{ backgroundColor: "var(--volt)", color: "#09090B" }}
                >
                  <Lock className="h-4 w-4" />
                </div>
                <div>
                  <h2 id="demo-modal-title" className="text-base font-extrabold">
                    Unlock Counterpart Demo Mode
                  </h2>
                  <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                    One-time 2.5 Devnet SOL anti-sybil access fee
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close demo unlock modal"
                onClick={() => setDemoModalOpen(false)}
                className="rounded-lg p-1 cursor-pointer"
                style={{ color: "var(--text-secondary)" }}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Demo Mode grants <strong>$2,500.00 Counterpart Funds</strong> (plus +$1k / 24h top-ups) in an isolated pool so bots cannot farm Real Devnet liquidity. Send{" "}
              <strong>2.5 Devnet SOL</strong> on Solana Devnet to unlock permanently for{" "}
              <span className="font-mono">
                {activeWallet.slice(0, 6)}..{activeWallet.slice(-4)}
              </span>
              .
            </p>

            <div
              className="rounded-xl p-3 text-xs space-y-2"
              style={{
                backgroundColor: "var(--bg-elevated)",
                border: "1px solid var(--border-color)",
              }}
            >
              <div className="flex items-center justify-between">
                <span style={{ color: "var(--text-muted)" }}>Your Wallet Devnet SOL</span>
                <strong className="font-mono">{walletSolBalance.toFixed(3)} SOL</strong>
              </div>
              <div className="flex items-center justify-between">
                <span style={{ color: "var(--text-muted)" }}>Required Access Fee</span>
                <strong className="font-mono" style={{ color: "var(--volt-text-accent)" }}>
                  2.500 Devnet SOL
                </strong>
              </div>
            </div>

            <button
              type="button"
              disabled={demoBusy}
              onClick={async () => {
                setDemoBusy(true);
                try {
                  await unlockDemoWithWallet();
                } finally {
                  setDemoBusy(false);
                }
              }}
              className="volt-btn flex w-full items-center justify-center gap-2 py-3 text-xs shadow-sm disabled:opacity-50"
            >
              <Zap className="h-4 w-4 fill-current" />
              {demoBusy
                ? "Verifying on Solana Devnet..."
                : "2.5 SOL on Devnet — Unlock $2,500 Demo"}
            </button>

            <div
              className="rounded-xl p-3.5 space-y-2 text-xs"
              style={{
                backgroundColor: "var(--bg-elevated)",
                border: "1px solid var(--border-color)",
              }}
            >
              <div className="font-semibold">
                Using Gmail login or an external Devnet wallet?
              </div>
              <div className="flex items-center justify-between gap-2 rounded-lg p-2 font-mono text-[11px]" style={{ backgroundColor: "var(--bg-surface)" }}>
                <span className="truncate">{treasuryAddress}</span>
                <button
                  type="button"
                  onClick={() => copyAddress(treasuryAddress)}
                  className="shrink-0 rounded px-2 py-1 font-sans font-bold"
                  style={{ backgroundColor: "var(--volt)", color: "#09090B" }}
                >
                  <Copy className="inline h-3 w-3 mr-1" />
                  Copy
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={demoTxSigInput}
                  onChange={(e) => setDemoTxSigInput(e.target.value)}
                  placeholder="Paste confirmed 2.5 SOL Devnet Tx signature..."
                  className="w-full rounded-lg px-3 py-2 font-mono text-xs focus:outline-none"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    border: "1px solid var(--border-color)",
                  }}
                />
                <button
                  type="button"
                  disabled={demoBusy || !demoTxSigInput.trim()}
                  onClick={async () => {
                    setDemoBusy(true);
                    try {
                      await unlockDemoWithTxSig(demoTxSigInput);
                    } finally {
                      setDemoBusy(false);
                    }
                  }}
                  className="volt-btn shrink-0 px-3.5 py-2 text-xs disabled:opacity-50"
                >
                  Verify Tx
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Real Devnet Mode Collateral Deposit & Withdrawal */}
      {collateralModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="collateral-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCollateralModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div
            className="w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
            style={{
              backgroundColor: "var(--bg-surface)",
              border: "1px solid var(--border-strong)",
            }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className="flex h-8 w-8 items-center justify-center rounded-lg"
                  style={{ backgroundColor: "var(--volt)", color: "#09090B" }}
                >
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <h2 id="collateral-modal-title" className="text-base font-extrabold">
                    Real Devnet Collateral Vault
                  </h2>
                  <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                    On-chain Solana Devnet custody • Live SOL/USD = ${solSpot.toFixed(2)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close collateral vault modal"
                onClick={() => setCollateralModalOpen(false)}
                className="rounded-lg p-1 cursor-pointer"
                style={{ color: "var(--text-secondary)" }}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div
              className="grid grid-cols-2 gap-1 rounded-xl p-1 text-xs font-bold"
              style={{ backgroundColor: "var(--bg-elevated)" }}
            >
              <button
                type="button"
                onClick={() => setColTab("DEPOSIT")}
                className="flex items-center justify-center gap-1.5 rounded-lg py-2 transition"
                style={
                  colTab === "DEPOSIT"
                    ? { backgroundColor: "var(--volt)", color: "#09090B" }
                    : { color: "var(--text-secondary)" }
                }
              >
                <ArrowDownToLine className="h-3.5 w-3.5" /> Deposit SOL
              </button>
              <button
                type="button"
                onClick={() => setColTab("WITHDRAW")}
                className="flex items-center justify-center gap-1.5 rounded-lg py-2 transition"
                style={
                  colTab === "WITHDRAW"
                    ? { backgroundColor: "var(--volt)", color: "#09090B" }
                    : { color: "var(--text-secondary)" }
                }
              >
                <ArrowUpFromLine className="h-3.5 w-3.5" /> Withdraw SOL
              </button>
            </div>

            {colTab === "DEPOSIT" ? (
              <div className="space-y-3.5 text-xs">
                <div className="flex justify-between" style={{ color: "var(--text-secondary)" }}>
                  <span>Amount (Devnet SOL)</span>
                  <span>Wallet: {walletSolBalance.toFixed(3)} SOL</span>
                </div>
                <input
                  type="number"
                  step="0.1"
                  min="0.01"
                  value={solDepositInput}
                  onChange={(e) => setSolDepositInput(e.target.value)}
                  className="w-full rounded-xl px-4 py-3 font-mono text-base font-extrabold focus:outline-none"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    border: "1px solid var(--border-color)",
                  }}
                />
                <div className="grid grid-cols-4 gap-2 font-bold">
                  {["0.1", "0.5", "1", "2"].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setSolDepositInput(v)}
                      className="rounded-lg py-1.5"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        border: "1px solid var(--border-color)",
                      }}
                    >
                      {v} SOL
                    </button>
                  ))}
                </div>
                <div className="flex justify-between" style={{ color: "var(--text-muted)" }}>
                  <span>Estimated Margin Credit</span>
                  <strong className="font-mono text-sm" style={{ color: "var(--text-primary)" }}>
                    ~${((Number(solDepositInput) || 0) * solSpot).toFixed(2)} USD
                  </strong>
                </div>

                <button
                  type="button"
                  disabled={colBusy}
                  onClick={async () => {
                    setColBusy(true);
                    try {
                      await depositDevnetWithWallet(Number(solDepositInput));
                    } finally {
                      setColBusy(false);
                    }
                  }}
                  className="volt-btn flex w-full items-center justify-center gap-2 py-3 text-xs disabled:opacity-50"
                >
                  <Zap className="h-4 w-4 fill-current" />
                  {colBusy ? "Confirming on Solana Devnet..." : "Deposit Devnet SOL Collateral"}
                </button>

                <div
                  className="rounded-xl p-3 space-y-2"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    border: "1px solid var(--border-color)",
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">Or send SOL &amp; verify Tx signature:</span>
                    <button
                      type="button"
                      onClick={() => copyAddress(treasuryAddress)}
                      className="underline font-bold"
                    >
                      Copy Vault
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={depositTxSigInput}
                      onChange={(e) => setDepositTxSigInput(e.target.value)}
                      placeholder="Confirmed Devnet Tx signature..."
                      className="w-full rounded-lg px-3 py-1.5 font-mono text-xs focus:outline-none"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        border: "1px solid var(--border-color)",
                      }}
                    />
                    <button
                      type="button"
                      disabled={colBusy || !depositTxSigInput.trim()}
                      onClick={async () => {
                        setColBusy(true);
                        try {
                          await depositDevnetWithTxSig(depositTxSigInput);
                        } finally {
                          setColBusy(false);
                        }
                      }}
                      className="volt-btn shrink-0 px-3 py-1.5 text-xs disabled:opacity-50"
                    >
                      Credit
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3.5 text-xs">
                <div className="flex justify-between" style={{ color: "var(--text-secondary)" }}>
                  <span>Withdraw Amount (USD)</span>
                  <span>
                    Available: ${(state.user?.account.liveBalanceUsd ?? 0).toFixed(2)}
                  </span>
                </div>
                <input
                  type="number"
                  min="2"
                  value={usdWithdrawInput}
                  onChange={(e) => setUsdWithdrawInput(e.target.value)}
                  className="w-full rounded-xl px-4 py-3 font-mono text-base font-extrabold focus:outline-none"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    border: "1px solid var(--border-color)",
                  }}
                />
                <div className="flex justify-between" style={{ color: "var(--text-muted)" }}>
                  <span>Est. Devnet SOL Sent to {activeWallet.slice(0, 4)}..{activeWallet.slice(-4)}</span>
                  <strong className="font-mono text-sm" style={{ color: "var(--text-primary)" }}>
                    ~{((Number(usdWithdrawInput) || 0) / solSpot).toFixed(4)} SOL
                  </strong>
                </div>
                <button
                  type="button"
                  disabled={colBusy}
                  onClick={async () => {
                    setColBusy(true);
                    try {
                      await withdrawDevnetUsd(Number(usdWithdrawInput));
                    } finally {
                      setColBusy(false);
                    }
                  }}
                  className="volt-btn flex w-full items-center justify-center gap-2 py-3 text-xs disabled:opacity-50"
                >
                  <ArrowUpFromLine className="h-4 w-4" />
                  {colBusy ? "Executing Devnet Payout..." : "Withdraw to Solana Devnet Wallet"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal 3: Sign-In Modal (Gmail, Email, or Solana Wallet) */}
      {authModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAuthModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div
            className="w-full max-w-md rounded-2xl p-6 shadow-2xl max-h-[90vh] overflow-y-auto"
            style={{
              backgroundColor: "var(--bg-surface)",
              border: "1px solid var(--border-strong)",
            }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className="flex h-8 w-8 items-center justify-center rounded-lg"
                  style={{ backgroundColor: "var(--volt)", color: "#09090B" }}
                >
                  <Zap className="h-4 w-4 fill-current" />
                </div>
                <h2 id="auth-modal-title" className="text-lg font-extrabold">
                  Sign in to Voltz
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close sign in modal"
                onClick={() => setAuthModalOpen(false)}
                className="rounded-lg p-1 cursor-pointer"
                style={{ color: "var(--text-secondary)" }}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-1.5 text-xs" style={{ color: "var(--text-secondary)" }}>
              Sign in with Google or Email for an Ed25519-authenticated embedded Solana wallet (powered by Privy), or connect Phantom / Solflare on Solana Devnet.
            </p>

            <div className="mt-5 space-y-2.5">
              {!gmailQuickOpen ? (
                <button
                  type="button"
                  onClick={() => setGmailQuickOpen(true)}
                  className="volt-btn flex w-full items-center justify-center gap-2.5 py-3 text-sm"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                    />
                  </svg>
                  Continue with Google (Gmail)
                </button>
              ) : (
                <div
                  className="rounded-xl p-3 space-y-2"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    border: "1px solid var(--border-color)",
                  }}
                >
                  <div className="text-xs font-semibold">Select or enter Gmail account:</div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void loginWithWeb2Email("trader@gmail.com", "google")}
                      className="volt-btn flex-1 py-2 text-xs"
                    >
                      Continue as trader@gmail.com
                    </button>
                  </div>
                </div>
              )}

              <div
                className="rounded-xl p-3"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  border: "1px solid var(--border-color)",
                }}
              >
                <label
                  className="block text-[11px] font-semibold mb-1.5"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Or sign in with any Gmail / Email address
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Mail
                      className="absolute left-3 top-2.5 h-4 w-4"
                      style={{ color: "var(--text-muted)" }}
                    />
                    <input
                      type="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="you@gmail.com"
                      className="w-full rounded-lg py-2 pl-9 pr-3 text-sm focus:outline-none"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        border: "1px solid var(--border-color)",
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void loginWithWeb2Email(emailInput || "alex@gmail.com", "email")
                    }
                    className="rounded-lg px-4 py-2 text-xs font-bold"
                    style={{
                      backgroundColor: "var(--text-primary)",
                      color: "var(--bg-page)",
                    }}
                  >
                    Continue
                  </button>
                </div>
              </div>

              <div
                className="relative py-1 text-center text-[11px]"
                style={{ color: "var(--text-muted)" }}
              >
                <span>OR WEB3 SOLANA WALLET</span>
              </div>

              <button
                type="button"
                onClick={() => {
                  setAuthModalOpen(false);
                  openSolanaWalletModal(true);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold transition"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  border: "1px solid var(--border-strong)",
                }}
              >
                <Wallet className="h-4 w-4" />
                Connect Phantom / Solflare
              </button>
            </div>

            <div className="mt-4 text-center text-[11px]" style={{ color: "var(--text-muted)" }}>
              Active Local Keypair: {activeWallet.slice(0, 6)}...{activeWallet.slice(-4)}
            </div>
          </div>
        </div>
      )}

      {/* Global Toast */}
      {toast && (
        <div
          role={toast.type === "err" ? "alert" : "status"}
          aria-live="polite"
          className="fixed right-4 bottom-4 left-4 sm:left-auto sm:right-5 sm:bottom-5 z-50 sm:max-w-sm rounded-2xl p-4 shadow-2xl"
          style={{
            backgroundColor: "var(--bg-surface)",
            border:
              toast.type === "err"
                ? "1px solid var(--no-color)"
                : "1px solid var(--border-strong)",
          }}
        >
          <div className="flex items-start gap-2.5 text-xs">
            {toast.type === "ok" ? (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0"
                style={{ color: "var(--yes-color)" }}
              />
            ) : (
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                style={{ color: "var(--no-color)" }}
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-semibold leading-snug">{toast.text}</p>
              {toast.url && (
                <a
                  href={toast.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex items-center gap-1 font-bold underline"
                >
                  View on Solscan <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
