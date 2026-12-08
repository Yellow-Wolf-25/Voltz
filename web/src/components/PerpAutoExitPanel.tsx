"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Activity, ShieldAlert, Trash2, Zap } from "lucide-react";
import { BACKEND_URL, useVolt } from "@/context/VoltContext";
import { Badge, Button, Card, CardHeader, Input } from "@/components/ui";

interface AutoExitRule {
  id: string;
  perpPositionId: string;
  perpMarketId: string;
  watchSeriesId: string;
  watchSide: "YES" | "NO";
  direction: "ABOVE" | "BELOW";
  thresholdPct: number;
  holdTicks: number;
  minDepthUsd: number;
  consecutiveHits: number;
  status: "ARMED" | "TRIGGERED" | "CANCELLED";
  lastObservedPct: number | null;
  triggerSummary: string | null;
}

export function PerpAutoExitPanel() {
  const { state, activeWallet, authedPost, showToast } = useVolt();
  const openPerps = (state.user?.perpPositions || []).filter((p) => !p.closed);

  const [perpPositionId, setPerpPositionId] = useState("");
  const [watchSeriesId, setWatchSeriesId] = useState("SOL-15M");
  const [watchSide, setWatchSide] = useState<"YES" | "NO">("NO");
  const [direction, setDirection] = useState<"ABOVE" | "BELOW">("ABOVE");
  const [thresholdPct, setThresholdPct] = useState("65");
  const [holdTicks, setHoldTicks] = useState("2");
  const [minDepthUsd, setMinDepthUsd] = useState("5000");
  const [busy, setBusy] = useState(false);
  const [rules, setRules] = useState<AutoExitRule[]>([]);

  useEffect(() => {
    if (!perpPositionId && openPerps.length > 0) {
      setPerpPositionId(openPerps[0].id);
    }
  }, [perpPositionId, openPerps]);

  const fetchRules = useCallback(async () => {
    if (!activeWallet) return;
    try {
      const res = await fetch(
        `${BACKEND_URL}/api/v2/perps/auto-exit?wallet=${encodeURIComponent(activeWallet)}`
      );
      if (res.ok) {
        const json = await res.json();
        if (json.ok && Array.isArray(json.rules)) {
          setRules(json.rules);
        }
      }
    } catch {
      // ignore offline
    }
  }, [activeWallet]);

  useEffect(() => {
    void fetchRules();
    const t = setInterval(() => void fetchRules(), 4000);
    return () => clearInterval(t);
  }, [fetchRules]);

  const armRule = async () => {
    if (!perpPositionId) {
      showToast("err", "Open a perpetual position first to arm an Odds-Armed Auto-Exit.");
      return;
    }
    setBusy(true);
    try {
      const res = await authedPost<{ rule?: AutoExitRule }>("/api/v2/perps/auto-exit", {
        perpPositionId,
        watchSeriesId,
        watchSide,
        direction,
        thresholdPct: Number(thresholdPct),
        holdTicks: Number(holdTicks),
        minDepthUsd: Number(minDepthUsd),
      });
      if (!res.ok) throw new Error(res.error || "Could not arm auto-exit rule");
      await fetchRules();
      showToast("ok", `Odds-Armed Auto-Exit active on ${watchSeriesId} (${holdTicks}-tick hold)`);
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const cancelRule = async (id: string) => {
    try {
      await fetch(`${BACKEND_URL}/api/v2/perps/auto-exit/${id}`, { method: "DELETE" });
      await fetchRules();
    } catch {
      // ignore
    }
  };

  const activeRules = rules.filter((r) => r.status !== "CANCELLED");

  return (
    <Card padding="lg" className="space-y-5">
      <CardHeader
        kicker="ANTI-WHIPSAW EVENT STOP-LOSS"
        title={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Activity className="h-4 w-4 text-[var(--volt-text-accent)]" strokeWidth={1.6} />
            Odds-Armed Perp Auto-Exit
          </span>
        }
        subtitle="Automatically close your open Perp when a Voltz pm-AMM market's implied odds cross your threshold for N consecutive ticks with minimum depth verification."
        action={
          <Badge variant="volt" dot>
            N-Tick Hold + Depth Guard
          </Badge>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            Target Open Perp
          </label>
          <select
            value={perpPositionId}
            onChange={(e) => setPerpPositionId(e.target.value)}
            className="h-[42px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-mono text-[var(--text-primary)]"
          >
            {openPerps.length === 0 ? (
              <option value="">No open perp positions</option>
            ) : (
              openPerps.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.marketId} · {p.side} {p.leverage}x (${p.notionalUsd.toFixed(0)})
                </option>
              ))
            )}
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            Watched pm-AMM Series
          </label>
          <select
            value={watchSeriesId}
            onChange={(e) => setWatchSeriesId(e.target.value)}
            className="h-[42px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-mono text-[var(--text-primary)]"
          >
            {state.markets.map((m) => (
              <option key={m.seriesId} value={m.seriesId}>
                {m.seriesId} (YES {Math.round(m.yesPrice * 100)}¢)
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Watch Side
            </label>
            <button
              type="button"
              onClick={() => setWatchSide(watchSide === "YES" ? "NO" : "YES")}
              className="h-[42px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-mono font-medium text-[var(--text-primary)] cursor-pointer"
            >
              {watchSide}
            </button>
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Condition
            </label>
            <button
              type="button"
              onClick={() => setDirection(direction === "ABOVE" ? "BELOW" : "ABOVE")}
              className="h-[42px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
            >
              {direction === "ABOVE" ? "≥ Above" : "≤ Below"}
            </button>
          </div>
        </div>

        <Input
          label="Trigger Odds (%)"
          type="number"
          suffix="%"
          mono
          value={thresholdPct}
          onChange={(e) => setThresholdPct(e.target.value)}
          error={
            thresholdPct.trim() === "" || Number(thresholdPct) < 5 || Number(thresholdPct) > 95
              ? "Enter odds between 5% and 95%"
              : null
          }
        />
        <Input
          label="Anti-Whipsaw Hold (Ticks)"
          type="number"
          suffix="ticks"
          mono
          value={holdTicks}
          onChange={(e) => setHoldTicks(e.target.value)}
          error={
            holdTicks.trim() === "" || Number(holdTicks) < 1 || Number(holdTicks) > 10
              ? "Enter 1 to 10 ticks"
              : null
          }
        />
        <Input
          label="Min Depth Guard ($)"
          type="number"
          prefix="$"
          mono
          value={minDepthUsd}
          onChange={(e) => setMinDepthUsd(e.target.value)}
        />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/60 px-4 py-3 text-xs">
        <div className="flex items-start gap-2 text-[var(--text-secondary)] leading-relaxed">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--volt-text-accent)]" />
          <span>
            Auto-closes perp if <strong className="text-[var(--text-primary)]">{watchSeriesId} {watchSide}</strong>{" "}
            holds <strong className="text-[var(--text-primary)]">{direction === "ABOVE" ? "≥" : "≤"} {thresholdPct}%</strong>{" "}
            for <strong className="text-[var(--text-primary)]">{holdTicks}</strong> consecutive ticks with depth ≥ ${Number(minDepthUsd).toLocaleString("en-US")}.
          </span>
        </div>
        <Button
          variant="volt"
          size="md"
          loading={busy}
          disabled={openPerps.length === 0}
          onClick={() => void armRule()}
          className="shrink-0"
        >
          <Zap className="h-3.5 w-3.5" strokeWidth={1.8} />
          Arm Auto-Exit
        </Button>
      </div>

      {activeRules.length > 0 && (
        <div className="space-y-2">
          {activeRules.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs tabular-nums"
            >
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={r.status === "TRIGGERED" ? "yes" : "volt"}>{r.status}</Badge>
                <span className="font-mono font-medium text-[var(--text-primary)]">
                  {r.perpMarketId}
                </span>
                <span className="text-[var(--text-secondary)]">
                  Exit if {r.watchSeriesId} {r.watchSide} {r.direction === "ABOVE" ? "≥" : "≤"}{" "}
                  {r.thresholdPct}%
                </span>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  ({r.consecutiveHits}/{r.holdTicks} ticks · Now {r.lastObservedPct ?? "--"}%)
                </span>
              </div>
              {r.status === "ARMED" && (
                <button
                  type="button"
                  onClick={() => void cancelRule(r.id)}
                  className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--no-color)] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Cancel
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
