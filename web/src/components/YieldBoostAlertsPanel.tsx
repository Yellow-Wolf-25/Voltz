"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, BellRing, Sparkles, Trash2, TrendingUp } from "lucide-react";
import { BACKEND_URL, useVolt } from "@/context/VoltContext";
import { Badge, Button, Card, CardHeader, Input } from "@/components/ui";

interface OddsAlertRule {
  id: string;
  seriesId: string;
  side: "YES" | "NO";
  direction: "ABOVE" | "BELOW";
  thresholdPct: number;
  triggered: boolean;
  triggeredAtMs: number | null;
  triggeredPricePct: number | null;
}

export function YieldBoostAlertsPanel({ selectedSeriesId }: { selectedSeriesId: string }) {
  const { state, activeWallet, authedPost, showToast } = useVolt();

  // Yield-Bearing Outcome Shares ("Boost Without Paying Extra") calculator state
  const [stakeUsd, setStakeUsd] = useState("250");
  const [entryProbPct, setEntryProbPct] = useState("42");
  const [daysHeld, setDaysHeld] = useState("30");

  // Odds Threshold Alerts state
  const [alerts, setAlerts] = useState<OddsAlertRule[]>([]);
  const [alertSide, setAlertSide] = useState<"YES" | "NO">("YES");
  const [alertDir, setAlertDir] = useState<"ABOVE" | "BELOW">("ABOVE");
  const [alertThreshold, setAlertThreshold] = useState("65");
  const [alertBusy, setAlertBusy] = useState(false);

  const boostMath = useMemo(() => {
    const stake = Math.max(1, Number(stakeUsd) || 100);
    const prob = Math.max(0.05, Math.min(0.95, (Number(entryProbPct) || 50) / 100));
    const days = Math.max(1, Math.min(365, Number(daysHeld) || 30));
    const simpleApy = 4.5;
    const baseShares = stake / prob;
    const yieldUsd = stake * (simpleApy / 100) * (days / 365);
    const bonusShares = yieldUsd / prob;
    const effectiveApyIfWin = simpleApy / prob;
    return {
      simpleApy,
      effectiveApyIfWin,
      baseShares,
      bonusShares,
      totalShares: baseShares + bonusShares,
      extraPayoutIfWin: bonusShares,
    };
  }, [stakeUsd, entryProbPct, daysHeld]);

  const fetchAlerts = useCallback(async () => {
    if (!activeWallet) return;
    try {
      const res = await fetch(
        `${BACKEND_URL}/api/v2/alerts?wallet=${encodeURIComponent(activeWallet)}`
      );
      if (res.ok) {
        const json = await res.json();
        if (json.ok && Array.isArray(json.alerts)) {
          setAlerts(json.alerts);
        }
      }
    } catch {
      // offline fallback
    }
  }, [activeWallet]);

  useEffect(() => {
    void fetchAlerts();
    const t = setInterval(() => void fetchAlerts(), 5000);
    return () => clearInterval(t);
  }, [fetchAlerts]);

  const createAlert = async () => {
    setAlertBusy(true);
    try {
      const res = await authedPost<{ alert?: OddsAlertRule }>("/api/v2/alerts", {
        seriesId: selectedSeriesId,
        side: alertSide,
        direction: alertDir,
        thresholdPct: Number(alertThreshold),
      });
      if (!res.ok) throw new Error(res.error || "Could not create odds alert");
      await fetchAlerts();
      showToast(
        "ok",
        `Alert armed: ${selectedSeriesId} ${alertSide} ${alertDir.toLowerCase()} ${alertThreshold}%`
      );
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setAlertBusy(false);
    }
  };

  const deleteAlert = async (id: string) => {
    try {
      await fetch(`${BACKEND_URL}/api/v2/alerts/${id}`, { method: "DELETE" });
      setAlerts((prev) => prev.filter((a) => a.id !== id));
    } catch {
      // ignore
    }
  };

  const activeRound = state.markets.find((m) => m.seriesId === selectedSeriesId);
  const currentYesPct = activeRound ? Math.round(activeRound.yesPrice * 100) : 50;

  return (
    <section
      aria-label="Yield-Bearing Outcome Shares and Odds Threshold Alerts"
      className="grid grid-cols-1 gap-4 lg:grid-cols-2"
    >
      {/* Left: Yield-Bearing Outcome Shares ("Boost Without Paying Extra") */}
      <Card padding="lg" className="space-y-4">
        <CardHeader
          kicker="YIELD-BEARING OUTCOME SHARES · 0 EXTRA COST"
          title={
            <span className="inline-flex flex-wrap items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--volt-text-accent)]" strokeWidth={1.6} />
              Boost Position Without Paying Extra
            </span>
          }
          subtitle="Idle paired YES/NO vault collateral earns 4.5% APY automatically paid in extra outcome shares—magnifying winning payout without adding margin."
          action={<Badge variant="volt">4.5% Base APY</Badge>}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Input
            label="Position Stake"
            type="number"
            prefix="$"
            mono
            value={stakeUsd}
            onChange={(e) => setStakeUsd(e.target.value)}
            error={stakeUsd.trim() !== "" && Number(stakeUsd) < 1 ? "Minimum $1.00" : null}
          />
          <Input
            label="Entry Odds (%)"
            type="number"
            suffix="¢"
            mono
            value={entryProbPct}
            onChange={(e) => setEntryProbPct(e.target.value)}
            error={
              entryProbPct.trim() !== "" && (Number(entryProbPct) < 5 || Number(entryProbPct) > 95)
                ? "5¢ – 95¢"
                : null
            }
          />
          <Input
            label="Hold Window"
            type="number"
            suffix="d"
            mono
            value={daysHeld}
            onChange={(e) => setDaysHeld(e.target.value)}
            error={
              daysHeld.trim() !== "" && (Number(daysHeld) < 1 || Number(daysHeld) > 365)
                ? "1 – 365 days"
                : null
            }
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/70 p-3.5 text-xs tabular-nums">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Simple APY
            </div>
            <div className="mt-1 font-mono text-sm font-medium text-[var(--text-primary)]">
              {boostMath.simpleApy.toFixed(1)}%
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Effective APY (Win)
            </div>
            <div className="mt-1 font-mono text-sm font-semibold text-[var(--volt-text-accent)]">
              {boostMath.effectiveApyIfWin.toFixed(1)}%
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Free Bonus Shares
            </div>
            <div className="mt-1 font-mono text-sm font-medium text-[var(--yes-color)]">
              +{boostMath.bonusShares.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Extra Win Payout
            </div>
            <div className="mt-1 font-mono text-sm font-medium text-[var(--yes-color)]">
              +${boostMath.extraPayoutIfWin.toFixed(2)}
            </div>
          </div>
        </div>
      </Card>

      {/* Right: Odds Threshold Alerts */}
      <Card padding="lg" className="space-y-4">
        <CardHeader
          kicker="REAL-TIME PM-AMM WATCHER"
          title={
            <span className="inline-flex flex-wrap items-center gap-2">
              <Bell className="h-4 w-4 text-[var(--volt-text-accent)]" strokeWidth={1.6} />
              Odds Threshold Alerts
            </span>
          }
          subtitle={`Watching ${selectedSeriesId} (Live YES: ${currentYesPct}¢). Trigger instant alerts when pm-AMM implied odds cross your target.`}
          action={<Badge variant="default">{alerts.length} Rules</Badge>}
        />

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => setAlertSide(alertSide === "YES" ? "NO" : "YES")}
            className="h-10 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
          >
            Side: <span className="font-mono">{alertSide}</span>
          </button>
          <button
            type="button"
            onClick={() => setAlertDir(alertDir === "ABOVE" ? "BELOW" : "ABOVE")}
            className="h-10 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
          >
            {alertDir === "ABOVE" ? "Crosses ≥" : "Drops ≤"}
          </button>
          <Input
            type="number"
            suffix="%"
            mono
            value={alertThreshold}
            onChange={(e) => setAlertThreshold(e.target.value)}
            error={
              alertThreshold.trim() !== "" && (Number(alertThreshold) < 2 || Number(alertThreshold) > 98)
                ? "2% – 98%"
                : null
            }
            aria-label="Alert threshold percent"
          />
          <Button variant="primary" size="md" loading={alertBusy} onClick={() => void createAlert()}>
            <TrendingUp className="h-3.5 w-3.5" strokeWidth={1.8} />
            Set Alert
          </Button>
        </div>

        <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
          {alerts.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[var(--border-color)] p-3 text-center text-xs text-[var(--text-muted)]">
              No odds alerts armed yet. Set a YES/NO threshold above.
            </div>
          ) : (
            alerts.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 text-xs tabular-nums"
              >
                <div className="flex flex-wrap items-center gap-2">
                  {a.triggered ? (
                    <BellRing className="h-3.5 w-3.5 text-[var(--volt-text-accent)]" />
                  ) : (
                    <Bell className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  )}
                  <span className="font-mono font-medium text-[var(--text-primary)]">
                    {a.seriesId}
                  </span>
                  <Badge variant={a.side === "YES" ? "yes" : "no"}>{a.side}</Badge>
                  <span className="text-[var(--text-secondary)]">
                    {a.direction === "ABOVE" ? "≥" : "≤"} {a.thresholdPct}%
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={a.triggered ? "volt" : "default"}>
                    {a.triggered ? `HIT @ ${a.triggeredPricePct}%` : "ARMED"}
                  </Badge>
                  <button
                    type="button"
                    aria-label="Remove alert"
                    onClick={() => void deleteAlert(a.id)}
                    className="text-[var(--text-muted)] hover:text-[var(--no-color)] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>
    </section>
  );
}
