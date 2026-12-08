"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, ShieldCheck, TrendingUp } from "lucide-react";
import { BACKEND_URL, useVolt } from "@/context/VoltContext";
import { Badge, Button, Card, CardHeader, Input, Tabs } from "@/components/ui";

interface HedgedEarnVault {
  id: string;
  symbol: string;
  name: string;
  sector: "EQUITIES" | "CRYPTO";
  strategyLabel: string;
  fundingApyPct: number;
  feeApyPct: number;
  totalApyPct: number;
  hedgeRatio: string;
  riskTier: "Low" | "Moderate";
  apyKind?: "LIVE_ENGINE" | "SIMULATED_DEVNET";
  apyBasisNote?: string;
  realTvlUsd: number;
  userDepositedUsd: number;
  userAccruedYieldUsd: number;
}

function earnTileGradient(symbol: string): React.CSSProperties {
  const s = symbol.toUpperCase();
  if (s.includes("NVDA")) {
    return { background: "radial-gradient(125% 95% at 100% 0%, rgba(52, 211, 153, 0.18) 0%, rgba(17, 17, 19, 0.96) 65%)" };
  }
  if (s.includes("TSLA")) {
    return { background: "radial-gradient(125% 95% at 100% 0%, rgba(248, 113, 113, 0.17) 0%, rgba(17, 17, 19, 0.96) 65%)" };
  }
  if (s.includes("AAPL")) {
    return { background: "radial-gradient(125% 95% at 100% 0%, rgba(148, 163, 184, 0.17) 0%, rgba(17, 17, 19, 0.96) 65%)" };
  }
  if (s.includes("SOL")) {
    return { background: "radial-gradient(125% 95% at 100% 0%, rgba(232, 255, 0, 0.13) 0%, rgba(17, 17, 19, 0.96) 65%)" };
  }
  if (s.includes("ETH")) {
    return { background: "radial-gradient(125% 95% at 100% 0%, rgba(129, 140, 248, 0.17) 0%, rgba(17, 17, 19, 0.96) 65%)" };
  }
  return { background: "radial-gradient(125% 95% at 100% 0%, rgba(245, 158, 11, 0.16) 0%, rgba(17, 17, 19, 0.96) 65%)" };
}

export function StockEarnVaultsPanel() {
  const {
    state,
    activeWallet,
    isAuthenticated,
    activeMode,
    authedPost,
    refreshState,
    setCollateralModalOpen,
    showToast,
  } = useVolt();
  const [sector, setSector] = useState<"ALL" | "EQUITIES" | "CRYPTO">("ALL");
  const [vaults, setVaults] = useState<HedgedEarnVault[]>([]);
  const [totalRealTvlUsd, setTotalRealTvlUsd] = useState(0);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const availableBalance = state.user?.account.balanceUsd ?? 0;

  const fetchVaults = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        mode: activeMode,
        ...(activeWallet ? { wallet: activeWallet } : {}),
      });
      const res = await fetch(`${BACKEND_URL}/api/v2/earn/vaults?${qs.toString()}`);
      if (res.ok) {
        const json = await res.json();
        if (json.ok && Array.isArray(json.vaults)) {
          setVaults(json.vaults);
          setTotalRealTvlUsd(Number(json.totalRealTvlUsd || 0));
        }
      }
    } catch {
      // ignore offline
    }
  }, [activeWallet, activeMode]);

  useEffect(() => {
    void fetchVaults();
    const t = setInterval(() => void fetchVaults(), 5000);
    return () => clearInterval(t);
  }, [fetchVaults]);

  const handleAction = async (vaultId: string, action: "deposit" | "withdraw") => {
    const rawStr = (amounts[vaultId] ?? "").trim();
    const amt = Number(rawStr === "" ? "50" : rawStr);
    if (!Number.isFinite(amt) || amt < 1) {
      setFieldErrors((prev) => ({ ...prev, [vaultId]: "Minimum amount is $1.00 USD" }));
      showToast("err", "Minimum amount is $1.00 USD");
      return;
    }
    if (action === "deposit" && isAuthenticated && amt > availableBalance + 1e-6) {
      const msg = `Exceeds available balance ($${availableBalance.toFixed(2)})`;
      setFieldErrors((prev) => ({ ...prev, [vaultId]: msg }));
      showToast("err", msg);
      return;
    }
    setFieldErrors((prev) => ({ ...prev, [vaultId]: null }));
    setBusyId(`${action}:${vaultId}`);
    try {
      const res = await authedPost(`/api/v2/earn/${action}`, { vaultId, amountUsd: amt });
      if (!res.ok) throw new Error(res.error || `Could not ${action}`);
      await Promise.all([fetchVaults(), refreshState()]);
      showToast(
        "ok",
        action === "deposit"
          ? `Deposited $${amt.toFixed(2)} into delta-neutral ${vaultId} vault!`
          : `Withdrew $${amt.toFixed(2)} + accrued funding yield!`
      );
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const filtered =
    sector === "ALL" ? vaults : vaults.filter((v) => v.sector === sector);

  return (
    <section
      id="earn-stocks"
      aria-label="Hold-to-Earn Delta-Neutral Stock and Crypto Vaults"
      className="space-y-5 scroll-mt-20"
    >
      <Card padding="lg" className="space-y-5">
        <CardHeader
          kicker="HOLD-TO-EARN · DELTA-NEUTRAL FUNDING VAULTS"
          title={
            <span className="inline-flex flex-wrap items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[var(--volt-text-accent)]" strokeWidth={1.6} />
              Earn on Tokenized Stocks &amp; Crypto
            </span>
          }
          subtitle="Deposit USDC into 1x Spot + 1x Short Perp delta-neutral vaults on NVDAx, TSLAx, AAPLx, SOL, ETH, and BTC to capture perpetual funding rates + maker fees with zero directional price exposure."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default">
                Real Vault TVL: ${totalRealTvlUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </Badge>
              <Tabs<"ALL" | "EQUITIES" | "CRYPTO">
                size="sm"
                ariaLabel="Filter earn vaults by sector"
                value={sector}
                onChange={setSector}
                items={[
                  { value: "ALL", label: "All" },
                  { value: "EQUITIES", label: "Stocks" },
                  { value: "CRYPTO", label: "Crypto" },
                ]}
              />
            </div>
          }
        />

        <p className="text-[11px] leading-relaxed text-[var(--text-muted)] -mt-2">
          <strong className="text-[var(--text-secondary)]">How stocks earn:</strong> 1x spot tokenized equity + 1x short perpetual offsets price moves (delta-neutral) to collect ~4.3% USD base carry + perp funding from leveraged longs + realized trading fees.
        </p>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((v) => (
            <div
              key={v.id}
              style={earnTileGradient(v.symbol)}
              className="flex flex-col justify-between gap-4 rounded-xl border border-[var(--border-color)] p-4 text-xs transition-colors hover:border-[var(--border-strong)]"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-sm font-semibold text-[var(--text-primary)]">
                        {v.symbol}
                      </span>
                      <Badge variant={v.sector === "EQUITIES" ? "ivory" : "default"}>
                        {v.sector === "EQUITIES" ? "Stock" : "Crypto"}
                      </Badge>
                      {v.sector === "EQUITIES" && (
                        <Badge variant="volt">SPL + USDC</Badge>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">{v.name}</div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="font-mono text-base font-semibold text-[var(--yes-color)]">
                      {v.totalApyPct.toFixed(2)}%
                    </div>
                    <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                      {v.apyKind === "LIVE_ENGINE" ? "Live Engine APY" : "Est. Devnet APY"}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-2.5 space-y-1 text-[11px]">
                  <div className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--yes-color)]" />
                    <span>{v.strategyLabel}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                    <span>Funding {v.fundingApyPct.toFixed(2)}%</span>
                    <span>Realized Fees {v.feeApyPct.toFixed(2)}%</span>
                    <span>{v.hedgeRatio}</span>
                  </div>
                  {v.apyBasisNote && (
                    <div className="pt-0.5 text-[10px] text-[var(--text-muted)] leading-snug">
                      {v.apyBasisNote}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 font-mono text-[11px] tabular-nums">
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)]">Real TVL</div>
                    <div className="text-[var(--text-primary)]">
                      ${v.realTvlUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-[var(--text-muted)]">Your Position</div>
                    <div className="text-[var(--text-primary)]">
                      ${v.userDepositedUsd.toFixed(2)}
                      {v.userAccruedYieldUsd > 0 && (
                        <span className="ml-1 text-[var(--yes-color)]">
                          (+${v.userAccruedYieldUsd.toFixed(4)})
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-2 border-t border-[var(--border-hairline)] pt-3">
                <Input
                  type="number"
                  prefix="$"
                  suffix="USD"
                  mono
                  placeholder="50"
                  value={amounts[v.id] ?? ""}
                  onChange={(e) => {
                    setAmounts((prev) => ({ ...prev, [v.id]: e.target.value }));
                    setFieldErrors((prev) => ({ ...prev, [v.id]: null }));
                  }}
                  error={fieldErrors[v.id] ?? null}
                  aria-label={`Amount for ${v.symbol} vault`}
                />
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="volt"
                    size="sm"
                    fullWidth
                    loading={busyId === `deposit:${v.id}`}
                    onClick={() => void handleAction(v.id, "deposit")}
                  >
                    <ArrowDownToLine className="h-3.5 w-3.5" strokeWidth={1.7} />
                    Deposit
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    fullWidth
                    disabled={v.userDepositedUsd <= 0}
                    loading={busyId === `withdraw:${v.id}`}
                    onClick={() => void handleAction(v.id, "withdraw")}
                  >
                    <ArrowUpFromLine className="h-3.5 w-3.5" strokeWidth={1.7} />
                    Withdraw
                  </Button>
                </div>
                {v.sector === "EQUITIES" && (
                  <button
                    type="button"
                    onClick={() => setCollateralModalOpen(true)}
                    className="w-full text-center text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--volt-text-accent)] underline underline-offset-4 cursor-pointer"
                  >
                    Deposit {v.symbol} or USDC Collateral
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </section>
  );
}
