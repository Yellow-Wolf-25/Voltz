"use client";

import React, { useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Award,
  Coins,
  Gift,
  Layers,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { useVolt } from "@/context/VoltContext";

export default function PortfolioPage() {
  const {
    state,
    setState,
    backendLive,
    activeWallet,
    walletSolBalance,
    activeMode,
    demoUnlocked,
    switchMode,
    setDemoModalOpen,
    setCollateralModalOpen,
    authedPost,
    showToast,
    refreshState,
  } = useVolt();

  const [lpAmount, setLpAmount] = useState("100");
  const [inviteCode, setInviteCode] = useState("VOLTZ");

  const acc = state.user?.account;
  const predPositions = state.user?.positions || [];
  const perpPositions = state.user?.perpPositions || [];
  const restingOrders = state.user?.restingOrders || [];

  async function handleDepositLp() {
    const amt = Number(lpAmount);
    if (!Number.isFinite(amt) || amt < 10) {
      showToast("err", "Minimum LP vault deposit is $10.00");
      return;
    }
    if (backendLive) {
      try {
        const json = await authedPost("/api/lp/deposit", { amountUsd: amt });
        if (!json.ok) {
          showToast("err", json.error || "LP deposit failed");
          return;
        }
        await refreshState();
        showToast("ok", `Minted LP shares for $${amt.toFixed(2)} in ${activeMode} Vault!`);
      } catch (e) {
        showToast("err", (e as Error).message);
      }
    } else {
      setState((prev) => ({
        ...prev,
        lpVault: {
          ...prev.lpVault,
          tvlUsd: prev.lpVault.tvlUsd + amt,
          userLpDepositUsd: prev.lpVault.userLpDepositUsd + amt,
        },
      }));
      showToast("ok", `Deposited $${amt.toFixed(2)} into Unified Vault!`);
    }
  }

  async function handleWithdrawLp() {
    const amt = Number(lpAmount);
    if (!Number.isFinite(amt) || amt < 1) {
      showToast("err", "Minimum LP vault withdrawal is $1.00");
      return;
    }
    if (backendLive) {
      try {
        const json = await authedPost<{ withdrawnUsd?: number }>("/api/lp/withdraw", {
          amountUsd: amt,
        });
        if (!json.ok) {
          showToast("err", json.error || "LP withdrawal failed");
          return;
        }
        await refreshState();
        showToast(
          "ok",
          `Withdrew $${(json.withdrawnUsd ?? amt).toFixed(2)} from Unified Vault!`
        );
      } catch (e) {
        showToast("err", (e as Error).message);
      }
    }
  }

  async function handleApplyCode(code: string) {
    if (backendLive) {
      try {
        const json = await authedPost("/api/referral", { code });
        if (!json.ok) {
          showToast("err", json.error || "Invalid invite code");
          return;
        }
        await refreshState();
        showToast(
          "ok",
          `Invite '${code.toUpperCase()}' active — 10% taker fee discount unlocked!`
        );
      } catch (e) {
        showToast("err", (e as Error).message);
      }
    } else {
      showToast("ok", `Invite '${code.toUpperCase()}' applied!`);
    }
  }

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Portfolio, Custody &amp; Vault</h1>
          <p className="text-xs font-mono mt-1" style={{ color: "var(--text-secondary)" }}>
            Wallet: {activeWallet} • On-Chain Devnet SOL: {walletSolBalance.toFixed(3)} SOL
          </p>
        </div>

        {/* Mode & Custody Action Bar */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void switchMode("DEVNET_LIVE")}
            className="rounded-xl px-3.5 py-2 text-xs font-extrabold transition"
            style={
              activeMode === "DEVNET_LIVE"
                ? { backgroundColor: "var(--volt)", color: "#09090B" }
                : {
                    backgroundColor: "var(--bg-surface)",
                    border: "1px solid var(--border-color)",
                  }
            }
          >
            Real Devnet Mode
          </button>

          <button
            type="button"
            onClick={() => (demoUnlocked ? void switchMode("DEMO") : setDemoModalOpen(true))}
            className="flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition"
            style={
              activeMode === "DEMO"
                ? { backgroundColor: "var(--volt)", color: "#09090B" }
                : {
                    backgroundColor: "var(--bg-surface)",
                    border: "1px solid var(--border-color)",
                  }
            }
          >
            {!demoUnlocked && <Lock className="h-3.5 w-3.5" />}
            {demoUnlocked ? "Counterpart Demo Mode" : "Unlock Demo (2.5 SOL on Devnet)"}
          </button>

          <button
            type="button"
            onClick={() => setCollateralModalOpen(true)}
            className="volt-btn flex items-center gap-1.5 px-4 py-2 text-xs"
          >
            <ArrowDownToLine className="h-3.5 w-3.5" />
            Deposit / Withdraw SOL
          </button>
        </div>
      </div>

      {/* Top Clean Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="volt-card p-5">
          <div
            className="flex items-center justify-between text-xs"
            style={{ color: "var(--text-secondary)" }}
          >
            <span>
              {activeMode === "DEMO"
                ? "Counterpart Demo Balance"
                : "Real Devnet Margin Balance"}
            </span>
            <Coins className="h-4 w-4" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-extrabold">
            $
            {(acc?.balanceUsd ?? 0).toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </div>
          <div className="mt-1 text-xs" style={{ color: "var(--yes-color)" }}>
            Earning {state.feeConfig.collateralYieldApyPct.toFixed(2)}% APY from vault yield
          </div>
        </div>

        <div className="volt-card p-5">
          <div
            className="flex items-center justify-between text-xs"
            style={{ color: "var(--text-secondary)" }}
          >
            <span>Yield &amp; Maker Rebates</span>
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-extrabold">
            +${((acc?.yieldEarnedUsd ?? 0) + (acc?.makerRebatesEarnedUsd ?? 0)).toFixed(4)}
          </div>
          <div className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
            Funded strictly from taker fee pool &amp; vault
          </div>
        </div>

        <div className="volt-card p-5">
          <div
            className="flex items-center justify-between text-xs"
            style={{ color: "var(--text-secondary)" }}
          >
            <span>Voltz Points (VP)</span>
            <Award className="h-4 w-4" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-extrabold">
            {(acc?.predictPoints ?? 0).toLocaleString()} VP
          </div>
          <div className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
            Win Streak: {acc?.winStreak ?? 0} • Your Code:{" "}
            <strong className="font-mono">{acc?.ownReferralCode || "VOLT"}</strong>
          </div>
        </div>

        <div className="volt-card p-5">
          <div
            className="flex items-center justify-between text-xs"
            style={{ color: "var(--text-secondary)" }}
          >
            <span>Your LP Vault Stake ({activeMode === "DEMO" ? "Demo" : "Devnet"})</span>
            <Layers className="h-4 w-4" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-extrabold">
            $
            {state.lpVault.userLpDepositUsd.toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </div>
          <div className="mt-1 text-xs" style={{ color: "var(--yes-color)" }}>
            Realized Fee APR: {state.lpVault.estimatedAprPct.toFixed(2)}% • Share-Accounted
          </div>
        </div>
      </div>

      {/* Positions History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="volt-card p-5 space-y-3">
          <h2 className="text-base font-extrabold">
            Prediction Positions ({predPositions.length}) &amp; Maker Orders ({restingOrders.length})
          </h2>
          {predPositions.length === 0 && restingOrders.length === 0 ? (
            <p className="py-6 text-center text-xs" style={{ color: "var(--text-muted)" }}>
              No prediction positions in {activeMode} mode yet. Visit Predictions to trade 5m, 15m, or 1h markets.
            </p>
          ) : (
            <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
              {predPositions.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-xl p-3 text-xs"
                  style={{ backgroundColor: "var(--bg-elevated)" }}
                >
                  <div>
                    <span className="font-bold">{p.seriesId}</span>{" "}
                    <span className="font-mono">
                      • {p.side} ({p.leverage}x) • {p.shares.toFixed(1)} sh
                    </span>
                  </div>
                  <div className="font-mono font-bold">
                    {p.settled
                      ? `${p.closeReason} ($${(p.payoutUsd ?? 0).toFixed(2)})`
                      : `Margin $${p.marginUsd.toFixed(2)}`}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="volt-card p-5 space-y-3">
          <h2 className="text-base font-extrabold">Perpetual Positions ({perpPositions.length})</h2>
          {perpPositions.length === 0 ? (
            <p className="py-6 text-center text-xs" style={{ color: "var(--text-muted)" }}>
              No perpetual positions in {activeMode} mode yet. Visit Perps to trade SOL, BTC, or ETH up to 50x.
            </p>
          ) : (
            <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
              {perpPositions.map((pp) => (
                <div
                  key={pp.id}
                  className="flex items-center justify-between rounded-xl p-3 text-xs"
                  style={{ backgroundColor: "var(--bg-elevated)" }}
                >
                  <div>
                    <span className="font-bold">{pp.marketId}</span>{" "}
                    <span className="font-mono">
                      • {pp.side} {pp.leverage}x (${pp.notionalUsd.toFixed(0)})
                    </span>
                  </div>
                  <div className="font-mono font-bold">
                    {pp.closed
                      ? `${pp.closeReason || "Closed"} ($${(pp.payoutUsd ?? 0).toFixed(2)})`
                      : `PnL ${pp.unrealizedPnlUsd >= 0 ? "+" : ""}$${pp.unrealizedPnlUsd.toFixed(2)}`}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* LP Vault + Invite Discount + Leaderboard */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="volt-card p-6 space-y-4">
          <h3 className="text-base font-extrabold">Unified pm-AMM Liquidity Vault</h3>
          <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Share-based vault backing all 5m/15m/1h prediction markets and SOL/BTC/ETH perpetuals. Cumulative fees earned:{" "}
            <strong>${state.lpVault.cumulativeLpFeesUsd.toFixed(2)}</strong>.
          </p>
          <input
            type="number"
            value={lpAmount}
            onChange={(e) => setLpAmount(e.target.value)}
            className="w-full rounded-xl px-3.5 py-2.5 font-mono text-sm font-bold focus:outline-none"
            style={{
              backgroundColor: "var(--bg-elevated)",
              border: "1px solid var(--border-color)",
            }}
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleDepositLp()}
              className="volt-btn flex items-center justify-center gap-1 py-2.5 text-xs"
            >
              <ArrowDownToLine className="h-3.5 w-3.5" /> Deposit LP
            </button>
            <button
              type="button"
              onClick={() => void handleWithdrawLp()}
              className="flex items-center justify-center gap-1 rounded-xl py-2.5 text-xs font-bold"
              style={{
                backgroundColor: "var(--bg-elevated)",
                border: "1px solid var(--border-strong)",
              }}
            >
              <ArrowUpFromLine className="h-3.5 w-3.5" /> Withdraw LP
            </button>
          </div>
        </div>

        <div className="volt-card p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Gift className="h-4 w-4" />
            <h3 className="text-base font-extrabold">10% Taker Fee Discount</h3>
          </div>
          <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Apply an existing trader&apos;s invite code once to permanently reduce taker fees by 10% (<code className="font-mono">0.90x</code>) and unlock +200 VP after $50 volume.
          </p>
          <div className="flex gap-2">
            {["VOLTZ", "SPARK", "SOLANA"].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setInviteCode(c);
                  void handleApplyCode(c);
                }}
                className="rounded-lg px-2.5 py-1 text-xs font-bold"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  border: "1px solid var(--border-color)",
                }}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              className="w-full rounded-xl px-3.5 py-2 text-sm font-bold uppercase focus:outline-none"
              style={{
                backgroundColor: "var(--bg-elevated)",
                border: "1px solid var(--border-color)",
              }}
            />
            <button
              type="button"
              onClick={() => void handleApplyCode(inviteCode)}
              className="volt-btn shrink-0 px-4 py-2 text-xs"
            >
              Apply
            </button>
          </div>
        </div>

        <div className="volt-card p-6 space-y-3">
          <h3 className="text-base font-extrabold">Verified Traders (VP Leaderboard)</h3>
          <div className="space-y-2">
            {state.leaderboard.slice(0, 5).map((r) => (
              <div
                key={r.wallet}
                className="flex items-center justify-between rounded-xl px-3 py-2 text-xs"
                style={{ backgroundColor: "var(--bg-elevated)" }}
              >
                <span className="font-mono font-semibold">
                  #{r.rank} {r.wallet.slice(0, 5)}...{r.wallet.slice(-4)}
                </span>
                <span className="font-mono font-extrabold">
                  {r.predictPoints.toLocaleString()} VP
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
