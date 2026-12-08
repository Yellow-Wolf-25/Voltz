"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Coins, Landmark, RefreshCw, ShieldAlert } from "lucide-react";
import { BACKEND_URL, useVolt } from "@/context/VoltContext";
import { Badge, Button, Card, CardHeader, Input } from "@/components/ui";

interface CreditQuote {
  positionId: string;
  seriesId: string;
  side: "YES" | "NO";
  shares: number;
  spotPrice: number;
  emaPrice: number;
  fairPrice: number;
  conservativePrice: number;
  collateralValueUsd: number;
  timeRemainingRatio: number;
  maxLtvPct: number;
  maxBorrowUsd: number;
  existingDebtUsd: number;
  availableBorrowUsd: number;
}

interface CreditLoan {
  id: string;
  positionId: string;
  seriesId: string;
  side: "YES" | "NO";
  sharesPledged: number;
  valuationPrice: number;
  collateralValueUsd: number;
  maxLtvPct: number;
  principalUsd: number;
  interestAprPct: number;
  openedAtMs: number;
  status: "ACTIVE" | "REPAID" | "AUTO_SETTLED";
}

export function PredictionCreditPanel() {
  const { activeWallet, authedPost, refreshState, showToast } = useVolt();
  const [quotes, setQuotes] = useState<CreditQuote[]>([]);
  const [loans, setLoans] = useState<CreditLoan[]>([]);
  const [borrowAmounts, setBorrowAmounts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchCredit = useCallback(async () => {
    if (!activeWallet) return;
    try {
      const res = await fetch(
        `${BACKEND_URL}/api/v2/credit/positions?wallet=${encodeURIComponent(activeWallet)}`
      );
      if (res.ok) {
        const json = await res.json();
        if (json.ok) {
          setQuotes(json.quotes || []);
          setLoans(json.loans || []);
        }
      }
    } catch {
      // ignore offline
    }
  }, [activeWallet]);

  useEffect(() => {
    void fetchCredit();
    const t = setInterval(() => void fetchCredit(), 5000);
    return () => clearInterval(t);
  }, [fetchCredit]);

  const handleBorrow = async (q: CreditQuote) => {
    const rawStr = (borrowAmounts[q.positionId] ?? "").trim();
    const raw = Number(rawStr === "" ? q.availableBorrowUsd.toFixed(2) : rawStr);
    if (!Number.isFinite(raw) || raw < 1) {
      showToast("err", "Minimum borrow is $1.00 USDC");
      return;
    }
    if (raw > q.availableBorrowUsd + 1e-6) {
      showToast("err", `Maximum borrowable against this position is $${q.availableBorrowUsd.toFixed(2)} USDC`);
      return;
    }
    setBusyId(q.positionId);
    try {
      const res = await authedPost<{ loan?: CreditLoan }>("/api/v2/credit/borrow", {
        positionId: q.positionId,
        borrowUsd: raw,
      });
      if (!res.ok) throw new Error(res.error || "Could not borrow against prediction shares");
      await Promise.all([fetchCredit(), refreshState()]);
      showToast("ok", `Borrowed $${raw.toFixed(2)} USDC against ${q.seriesId} ${q.side} shares!`);
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleRepay = async (loan: CreditLoan) => {
    setBusyId(loan.id);
    try {
      const res = await authedPost("/api/v2/credit/repay", { loanId: loan.id });
      if (!res.ok) throw new Error(res.error || "Repayment failed");
      await Promise.all([fetchCredit(), refreshState()]);
      showToast("ok", `Repaid $${loan.principalUsd.toFixed(2)} USDC credit line!`);
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const activeLoans = loans.filter((l) => l.status === "ACTIVE");

  return (
    <Card padding="lg" className="space-y-5">
      <CardHeader
        kicker="PREDICTION CREDIT · UP TO 35% LTV"
        title={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Landmark className="h-4 w-4 text-[var(--volt-text-accent)]" strokeWidth={1.6} />
            Borrow Against Prediction Shares
          </span>
        }
        subtitle="Unlock instant USDC liquidity against open pm-AMM YES/NO shares valued conservatively at min(Spot, EMA, Fair), with LTV tapering linearly to 0% near expiry."
        action={
          <Button variant="secondary" size="sm" onClick={() => void fetchCredit()}>
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.6} />
            Refresh
          </Button>
        }
      />

      {quotes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)]/40 p-5 text-center text-xs text-[var(--text-muted)]">
          Open any active prediction position on <strong className="text-[var(--text-primary)]">/markets</strong> to unlock up to 35% LTV USDC credit against your shares.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {quotes.map((q) => (
            <div
              key={q.positionId}
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/60 p-4 space-y-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-medium text-[var(--text-primary)]">
                    {q.seriesId}
                  </span>
                  <Badge variant={q.side === "YES" ? "yes" : "no"}>{q.side}</Badge>
                </div>
                <Badge variant={q.maxLtvPct > 0 ? "volt" : "default"}>
                  Max LTV {q.maxLtvPct.toFixed(1)}%
                </Badge>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-2.5 font-mono text-[11px] tabular-nums">
                <div>
                  <div className="text-[var(--text-muted)]">min(S,E,F)</div>
                  <div className="text-[var(--text-primary)]">
                    {(q.conservativePrice * 100).toFixed(1)}¢
                  </div>
                </div>
                <div>
                  <div className="text-[var(--text-muted)]">Collat Val</div>
                  <div className="text-[var(--text-primary)]">
                    ${q.collateralValueUsd.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-[var(--text-muted)]">Avail Credit</div>
                  <div className="text-[var(--yes-color)]">
                    ${q.availableBorrowUsd.toFixed(2)}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="flex-1">
                  {(() => {
                    const entered = (borrowAmounts[q.positionId] ?? "").trim();
                    const num = Number(entered);
                    const err =
                      entered !== "" && (!Number.isFinite(num) || num < 1)
                        ? "Minimum borrow is $1.00 USDC"
                        : entered !== "" && num > q.availableBorrowUsd + 1e-6
                        ? `Max borrowable is $${q.availableBorrowUsd.toFixed(2)}`
                        : null;
                    return (
                      <Input
                        type="number"
                        mono
                        prefix="$"
                        placeholder={q.availableBorrowUsd.toFixed(2)}
                        value={borrowAmounts[q.positionId] ?? ""}
                        onChange={(e) =>
                          setBorrowAmounts((prev) => ({ ...prev, [q.positionId]: e.target.value }))
                        }
                        label="Borrow USDC"
                        error={err}
                      />
                    );
                  })()}
                </div>
                <Button
                  variant="volt"
                  size="md"
                  loading={busyId === q.positionId}
                  disabled={q.availableBorrowUsd < 1}
                  onClick={() => void handleBorrow(q)}
                >
                  <Coins className="h-3.5 w-3.5" strokeWidth={1.8} />
                  Borrow
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {activeLoans.length > 0 && (
        <div className="space-y-2.5 pt-2 border-t border-[var(--border-hairline)]">
          <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
            <ShieldAlert className="h-3.5 w-3.5 text-[var(--volt-text-accent)]" />
            Active Prediction Credit Lines ({activeLoans.length})
          </div>
          <div className="space-y-2">
            {activeLoans.map((loan) => (
              <div
                key={loan.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs tabular-nums"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-medium text-[var(--text-primary)]">
                    {loan.seriesId}
                  </span>
                  <Badge variant={loan.side === "YES" ? "yes" : "no"}>{loan.side}</Badge>
                  <span className="text-[var(--text-secondary)]">
                    Debt: <strong className="font-mono text-[var(--text-primary)]">${loan.principalUsd.toFixed(2)}</strong>
                  </span>
                  <span className="text-[var(--text-muted)]">
                    ({loan.interestAprPct}% APR · Val {(loan.valuationPrice * 100).toFixed(1)}¢)
                  </span>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={busyId === loan.id}
                  onClick={() => void handleRepay(loan)}
                >
                  Repay ${loan.principalUsd.toFixed(2)}
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
