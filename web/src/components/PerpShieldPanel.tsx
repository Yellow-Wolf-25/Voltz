"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Shield, ShieldCheck, Zap } from "lucide-react";
import { BACKEND_URL, useVolt } from "@/context/VoltContext";
import { VoltzShieldPosition } from "@/lib/types";

type PerpMarketId = "SOL-PERP" | "ETH-PERP" | "BTC-PERP";
type ShieldWindow = "5M" | "15M" | "1H";

export function PerpShieldPanel() {
  const { state, activeWallet, authedPost, refreshState, showToast } = useVolt();

  const [perpMarketId, setPerpMarketId] = useState<PerpMarketId>("SOL-PERP");
  const [perpSide, setPerpSide] = useState<"LONG" | "SHORT">("LONG");
  const [perpMarginUsd, setPerpMarginUsd] = useState("100");
  const [perpLeverage, setPerpLeverage] = useState(10);
  const [shieldWindow, setShieldWindow] = useState<ShieldWindow>("15M");
  const [shieldMarginUsd, setShieldMarginUsd] = useState("25");
  const [submitting, setSubmitting] = useState(false);
  const [shields, setShields] = useState<VoltzShieldPosition[]>([]);

  const assetPrefix = perpMarketId.split("-")[0];
  const shieldSeriesId = `${assetPrefix}-${shieldWindow}`;
  const shieldSide: "YES" | "NO" = perpSide === "LONG" ? "NO" : "YES";

  const selectedPerp = useMemo(
    () => state.perpMarkets.find((m) => m.marketId === perpMarketId) ?? state.perpMarkets[0],
    [state.perpMarkets, perpMarketId]
  );

  const selectedRound = useMemo(
    () => state.markets.find((m) => m.seriesId === shieldSeriesId),
    [state.markets, shieldSeriesId]
  );

  const fetchShields = useCallback(async () => {
    if (!activeWallet) return;
    try {
      const res = await fetch(
        `${BACKEND_URL}/api/v2/shield/positions?wallet=${encodeURIComponent(activeWallet)}`
      );
      if (res.ok) {
        const json = await res.json();
        if (json.ok && Array.isArray(json.shields)) {
          setShields(json.shields);
        }
      }
    } catch {
      // offline fallback
    }
  }, [activeWallet]);

  useEffect(() => {
    void fetchShields();
  }, [fetchShields]);

  const parsedPerpMargin = Math.max(0, Number(perpMarginUsd) || 0);
  const parsedShieldMargin = Math.max(0, Number(shieldMarginUsd) || 0);
  const totalMargin = parsedPerpMargin + parsedShieldMargin;
  const notionalUsd = parsedPerpMargin * perpLeverage;
  const shieldPrice = selectedRound
    ? shieldSide === "YES"
      ? selectedRound.yesPrice
      : selectedRound.noPrice
    : 0.5;
  const estShieldPayout = shieldPrice > 0 ? parsedShieldMargin / shieldPrice : 0;

  const handleOpenShield = async (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedPerpMargin < 5 || parsedShieldMargin < 1) {
      showToast("err", "Minimum $5 perp margin and $1 Voltz Shield hedge margin required.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await authedPost<{ shield?: VoltzShieldPosition }>("/api/v2/shield/open", {
        perpMarketId,
        perpSide,
        perpMarginUsd: parsedPerpMargin,
        perpLeverage,
        shieldSeriesId,
        shieldMarginUsd: parsedShieldMargin,
      });
      if (!res.ok || !res.shield) {
        throw new Error(res.error || "Could not execute 1-Click Voltz Shield");
      }
      setShields((prev) => [res.shield!, ...prev]);
      await refreshState();
      showToast("ok", `Voltz Shield active: ${res.shield.protectedDownsideSummary}`);
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="1-Click Voltz Shield Perp Hedge"
      className="volt-card p-5 sm:p-6"
    >
      {/* Header */}
      <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="mb-1 inline-flex items-center gap-1.5 rounded-full border border-[var(--volt-border)] bg-[var(--volt-soft)] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[var(--volt-text-accent)]">
            <Shield className="h-3.5 w-3.5" />
            1-Click Voltz Shield
          </div>
          <h2 className="text-lg font-bold text-[var(--text-primary)] sm:text-xl">
            Atomic Perp + Short-Window Prediction Hedge
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Pair any leveraged perpetual with an opposite 5m/15m/1h prediction shield in one atomic order to buffer sudden wicks.
          </p>
        </div>
        {selectedPerp && (
          <div className="volt-surface-elevated rounded-xl px-3.5 py-2 text-right">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {selectedPerp.marketId} Mark
            </div>
            <div className="font-mono text-base font-bold text-[var(--text-primary)]">
              ${selectedPerp.markPrice.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </div>
          </div>
        )}
      </div>

      <form onSubmit={handleOpenShield} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Leg 1: Perpetual Position */}
          <div className="volt-surface-elevated space-y-3 rounded-2xl p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                Leg 1 · Perpetual Position
              </span>
              <span className="font-mono text-xs text-[var(--text-muted)]">
                Notional ${notionalUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(["SOL-PERP", "ETH-PERP", "BTC-PERP"] as const).map((mkt) => (
                <button
                  key={mkt}
                  type="button"
                  onClick={() => setPerpMarketId(mkt)}
                  className={`rounded-lg border py-1.5 text-xs font-bold transition focus-visible:outline-2 focus-visible:outline-[var(--volt)] ${
                    perpMarketId === mkt
                      ? "border-[var(--volt-border)] bg-[var(--volt-soft)] text-[var(--volt-text-accent)]"
                      : "border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                  }`}
                >
                  {mkt.replace("-PERP", "")}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPerpSide("LONG")}
                className={`inline-flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-bold transition ${
                  perpSide === "LONG"
                    ? "border-[var(--yes-color)] bg-[var(--yes-soft)] text-[var(--yes-color)]"
                    : "border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                }`}
              >
                <ArrowUpRight className="h-4 w-4" />
                LONG
              </button>
              <button
                type="button"
                onClick={() => setPerpSide("SHORT")}
                className={`inline-flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-bold transition ${
                  perpSide === "SHORT"
                    ? "border-[var(--no-color)] bg-[var(--no-soft)] text-[var(--no-color)]"
                    : "border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                }`}
              >
                <ArrowDownRight className="h-4 w-4" />
                SHORT
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="shield-perp-margin"
                  className="mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]"
                >
                  Perp Margin (USD)
                </label>
                <input
                  id="shield-perp-margin"
                  type="number"
                  min={5}
                  max={50000}
                  step="5"
                  value={perpMarginUsd}
                  onChange={(e) => setPerpMarginUsd(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--volt)] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="shield-perp-leverage"
                  className="mb-1 flex justify-between text-[11px] font-semibold text-[var(--text-secondary)]"
                >
                  <span>Leverage</span>
                  <span className="font-mono text-[var(--volt-text-accent)]">{perpLeverage}x</span>
                </label>
                <input
                  id="shield-perp-leverage"
                  type="range"
                  min={1}
                  max={50}
                  value={perpLeverage}
                  onChange={(e) => setPerpLeverage(Number(e.target.value))}
                  className="mt-2 w-full accent-[var(--volt)]"
                />
              </div>
            </div>
          </div>

          {/* Leg 2: Opposite Prediction Shield */}
          <div className="volt-surface-elevated space-y-3 rounded-2xl p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                Leg 2 · Auto-Opposite Shield
              </span>
              <span
                className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                  shieldSide === "NO"
                    ? "bg-[var(--no-soft)] text-[var(--no-color)]"
                    : "bg-[var(--yes-soft)] text-[var(--yes-color)]"
                }`}
              >
                {shieldSeriesId} · {shieldSide}
              </span>
            </div>

            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {perpSide === "LONG"
                ? `Protects your ${perpMarketId} LONG against sudden drops: pays out if ${assetPrefix} closes below strike at ${shieldWindow} expiry.`
                : `Protects your ${perpMarketId} SHORT against squeezes: pays out if ${assetPrefix} closes above strike at ${shieldWindow} expiry.`}
            </p>

            <div>
              <span className="mb-1.5 block text-[11px] font-semibold text-[var(--text-secondary)]">
                Shield Window
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(["5M", "15M", "1H"] as const).map((win) => (
                  <button
                    key={win}
                    type="button"
                    onClick={() => setShieldWindow(win)}
                    className={`rounded-lg border py-1.5 text-xs font-bold transition ${
                      shieldWindow === win
                        ? "border-[var(--volt-border)] bg-[var(--volt-soft)] text-[var(--volt-text-accent)]"
                        : "border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {win}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="shield-hedge-margin"
                className="mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]"
              >
                Shield Hedge Collateral (USD)
              </label>
              <input
                id="shield-hedge-margin"
                type="number"
                min={1}
                max={25000}
                step="5"
                value={shieldMarginUsd}
                onChange={(e) => setShieldMarginUsd(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--volt)] focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between rounded-xl bg-[var(--bg-surface)] px-3 py-2 text-xs">
              <span className="text-[var(--text-secondary)]">Est. Shield Payout on Wick</span>
              <span className="font-mono font-bold text-[var(--yes-color)]">
                +${estShieldPayout.toFixed(2)} USDC
              </span>
            </div>
          </div>
        </div>

        {/* Execution Footer */}
        <div className="flex flex-col items-stretch justify-between gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 sm:flex-row sm:items-center">
          <div className="space-y-0.5 text-xs">
            <div className="font-semibold text-[var(--text-primary)]">
              Combined Atomic Margin:{" "}
              <span className="font-mono text-[var(--volt-text-accent)]">
                ${totalMargin.toFixed(2)} USD
              </span>
            </div>
            <div className="text-[var(--text-secondary)]">
              Atomic execution with automatic rollback if either leg fails.
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="volt-btn inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm disabled:opacity-60"
          >
            <Zap className="h-4 w-4" />
            {submitting ? "Executing Voltz Shield..." : "Activate 1-Click Voltz Shield"}
          </button>
        </div>
      </form>

      {/* Recently Activated Shields */}
      {shields.length > 0 && (
        <div className="mt-5 border-t border-[var(--border-color)] pt-4">
          <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            <ShieldCheck className="h-4 w-4 text-[var(--yes-color)]" />
            Active Voltz Shields ({shields.length})
          </div>
          <div className="space-y-2">
            {shields.slice(0, 4).map((sh) => (
              <div
                key={sh.shieldId}
                className="volt-surface-elevated flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs"
              >
                <span className="font-medium text-[var(--text-primary)]">
                  {sh.protectedDownsideSummary}
                </span>
                <span className="font-mono font-semibold text-[var(--volt-text-accent)]">
                  Total ${sh.totalMarginUsd.toFixed(2)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
