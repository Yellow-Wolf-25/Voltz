"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Layers,
  Plus,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import { BACKEND_URL, useVolt } from "@/context/VoltContext";
import { CatalogMarket } from "@/lib/types";
import { FlexCardPayload, PnlFlexModal } from "@/components/PnlFlexModal";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tabs,
} from "@/components/ui";

export interface ComboLeg {
  marketId: string;
  title: string;
  assetOrGroup: string;
  side: "YES" | "NO";
  prob: number;
}

export interface ComboTicket {
  id: string;
  wallet: string;
  legs: ComboLeg[];
  stakeUsd: number;
  maxLossUsd: number;
  combinedProb: number;
  multiplier: number;
  feeUsd: number;
  potentialPayoutUsd: number;
  zeroLiquidation: true;
  status: "OPEN" | "WON" | "LOST" | "REFUNDED";
  openedAtMs: number;
}

interface CandidateMarket {
  marketId: string;
  title: string;
  shortTag: string;
  assetOrGroup: string;
  yesProb: number;
  noProb: number;
  pool: "ROUNDS" | "EVENTS";
}

const FALLBACK_EVENT_CANDIDATES: CandidateMarket[] = [
  {
    marketId: "IPO-STRIPE-VAL",
    title: "Stripe debut market cap above $85B on IPO day?",
    shortTag: "IPO · STRIPE",
    assetOrGroup: "STRIPE",
    yesProb: 0.62,
    noProb: 0.38,
    pool: "EVENTS",
  },
  {
    marketId: "MACRO-FED-RATE",
    title: "FOMC next meeting cuts target rate by >= 25 bps?",
    shortTag: "MACRO · FOMC",
    assetOrGroup: "FOMC",
    yesProb: 0.58,
    noProb: 0.42,
    pool: "EVENTS",
  },
  {
    marketId: "CAT-NVDA-EARNINGS",
    title: "NVDA post-earnings 24h move exceeds +7.5%?",
    shortTag: "CATALYST · NVDA",
    assetOrGroup: "NVDA",
    yesProb: 0.47,
    noProb: 0.53,
    pool: "EVENTS",
  },
  {
    marketId: "CAT-TSLA-EARNINGS",
    title: "TSLA post-earnings 24h move exceeds +6.0%?",
    shortTag: "CATALYST · TSLA",
    assetOrGroup: "TSLA",
    yesProb: 0.51,
    noProb: 0.49,
    pool: "EVENTS",
  },
];

export function ComboTicketPanel() {
  const {
    state,
    backendLive,
    activeWallet,
    isAuthenticated,
    setCollateralModalOpen,
    authedPost,
    refreshState,
    showToast,
  } = useVolt();

  const [poolTab, setPoolTab] = useState<"ROUNDS" | "EVENTS">("ROUNDS");
  const [eventCandidates, setEventCandidates] = useState<CandidateMarket[]>(
    FALLBACK_EVENT_CANDIDATES
  );
  const [selectedLegs, setSelectedLegs] = useState<
    Array<{ marketId: string; side: "YES" | "NO" }>
  >([]);
  const [initializedDefault, setInitializedDefault] = useState(false);
  const [stakeInput, setStakeInput] = useState("25");
  const [submitting, setSubmitting] = useState(false);
  const [combos, setCombos] = useState<ComboTicket[]>([]);
  const [flexData, setFlexData] = useState<FlexCardPayload | null>(null);

  // Load catalog markets for the Events pool
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`${BACKEND_URL}/api/v2/markets`);
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled && json.ok && Array.isArray(json.markets) && json.markets.length > 0) {
          const mapped: CandidateMarket[] = (json.markets as CatalogMarket[])
            .filter((m) => m.status === "OPEN")
            .map((m) => ({
              marketId: m.id,
              title: m.title,
              shortTag: `${m.category} · ${m.ticker}`,
              assetOrGroup: m.catalystMeta?.underlyingTicker || m.ticker,
              yesProb: m.yesPrice,
              noProb: m.noPrice,
              pool: "EVENTS",
            }));
          if (mapped.length > 0) setEventCandidates(mapped);
        }
      } catch {
        // keep offline fallback candidates
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load user's active combos
  const fetchCombos = useCallback(async () => {
    if (!activeWallet) return;
    try {
      const res = await fetch(
        `${BACKEND_URL}/api/v2/combo/positions?wallet=${encodeURIComponent(activeWallet)}`
      );
      if (res.ok) {
        const json = await res.json();
        if (json.ok && Array.isArray(json.combos)) {
          setCombos(json.combos);
        }
      }
    } catch {
      // offline fallback
    }
  }, [activeWallet]);

  useEffect(() => {
    void fetchCombos();
  }, [fetchCombos]);

  const roundCandidates: CandidateMarket[] = useMemo(() => {
    return state.markets.map((m) => ({
      marketId: m.seriesId,
      title: m.config.title,
      shortTag: `${m.config.symbol} · ${m.config.timeframe}`,
      assetOrGroup: m.config.symbol,
      yesProb: m.yesPrice,
      noProb: m.noPrice,
      pool: "ROUNDS",
    }));
  }, [state.markets]);

  const allCandidatesMap = useMemo(() => {
    const map = new Map<string, CandidateMarket>();
    for (const c of roundCandidates) map.set(c.marketId, c);
    for (const c of eventCandidates) map.set(c.marketId, c);
    return map;
  }, [roundCandidates, eventCandidates]);

  // Seed a sensible 2-leg uncorrelated default once markets exist
  useEffect(() => {
    if (initializedDefault || roundCandidates.length === 0) return;
    const picked: Array<{ marketId: string; side: "YES" | "NO" }> = [];
    const usedAssets = new Set<string>();
    for (const c of roundCandidates) {
      if (!usedAssets.has(c.assetOrGroup)) {
        picked.push({ marketId: c.marketId, side: "YES" });
        usedAssets.add(c.assetOrGroup);
      }
      if (picked.length === 2) break;
    }
    if (picked.length >= 2) {
      setSelectedLegs(picked);
      setInitializedDefault(true);
    }
  }, [initializedDefault, roundCandidates]);

  const resolvedLegs: ComboLeg[] = useMemo(() => {
    return selectedLegs
      .map((sel) => {
        const cand = allCandidatesMap.get(sel.marketId);
        if (!cand) return null;
        const prob = sel.side === "YES" ? cand.yesProb : cand.noProb;
        return {
          marketId: cand.marketId,
          title: cand.title,
          assetOrGroup: cand.assetOrGroup,
          side: sel.side,
          prob: Math.max(0.02, Math.min(0.98, prob)),
        };
      })
      .filter((x): x is ComboLeg => x !== null);
  }, [selectedLegs, allCandidatesMap]);

  const usedAssetGroups = useMemo(() => {
    const map = new Map<string, string>(); // assetOrGroup -> marketId
    for (const leg of resolvedLegs) {
      map.set(leg.assetOrGroup, leg.marketId);
    }
    return map;
  }, [resolvedLegs]);

  const availableBalance = state.user?.account.balanceUsd ?? 0;
  const parsedStake = stakeInput.trim() === "" ? NaN : Number(stakeInput);
  const stakeNum = Number.isFinite(parsedStake) ? Math.max(0, parsedStake) : 0;
  const stakeError =
    stakeInput.trim() === ""
      ? "Enter a stake amount (min $2.00)"
      : !Number.isFinite(parsedStake) || parsedStake < 2 || parsedStake > 10_000
      ? "Stake must be between $2.00 and $10,000 USDC."
      : isAuthenticated && backendLive && parsedStake > availableBalance + 1e-6
      ? `Exceeds available balance ($${availableBalance.toFixed(2)} — click Deposit)`
      : null;

  const comboPreview = useMemo(() => {
    if (resolvedLegs.length < 2) {
      return {
        combinedProb: 0,
        feeUsd: 0,
        multiplier: 0,
        potentialPayoutUsd: 0,
      };
    }
    const combinedProb = resolvedLegs.reduce((acc, l) => acc * l.prob, 1);
    const baseRate = (state.feeConfig.baseTakerFeeBps || 200) / 10_000;
    const feeRate = baseRate * Math.min(combinedProb, 1 - combinedProb);
    const feeUsd = stakeNum * feeRate;
    const netStake = Math.max(0, stakeNum - feeUsd);
    const rawPayout = combinedProb > 0 ? netStake / combinedProb : 0;
    const vaultCap = (state.lpVault.tvlUsd || 250_000) * 0.05;
    const potentialPayoutUsd = Math.min(rawPayout, vaultCap);
    const multiplier = stakeNum > 0 ? potentialPayoutUsd / stakeNum : 0;
    return {
      combinedProb,
      feeUsd,
      multiplier,
      potentialPayoutUsd,
    };
  }, [resolvedLegs, stakeNum, state.feeConfig.baseTakerFeeBps, state.lpVault.tvlUsd]);

  const toggleLeg = (cand: CandidateMarket, side: "YES" | "NO") => {
    const existingIdx = selectedLegs.findIndex((l) => l.marketId === cand.marketId);
    if (existingIdx >= 0) {
      const existing = selectedLegs[existingIdx];
      if (existing.side === side) {
        setSelectedLegs((prev) => prev.filter((l) => l.marketId !== cand.marketId));
      } else {
        setSelectedLegs((prev) =>
          prev.map((l) => (l.marketId === cand.marketId ? { ...l, side } : l))
        );
      }
      return;
    }

    const conflictingMarketId = usedAssetGroups.get(cand.assetOrGroup);
    if (conflictingMarketId) {
      showToast(
        "err",
        `Duplicate underlying (${cand.assetOrGroup}) blocked — combos require uncorrelated legs.`
      );
      return;
    }

    if (selectedLegs.length >= 3) {
      showToast("err", "Voltz Combo supports 2 or 3 legs maximum.");
      return;
    }

    setSelectedLegs((prev) => [...prev, { marketId: cand.marketId, side }]);
  };

  const handleSubmitCombo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (resolvedLegs.length < 2 || resolvedLegs.length > 3) {
      showToast("err", "Select 2 or 3 uncorrelated legs to build a Voltz Combo.");
      return;
    }
    if (stakeError) {
      showToast("err", stakeError);
      return;
    }
    const avail = state.user?.account.balanceUsd ?? 0;
    if (backendLive && isAuthenticated && avail < stakeNum) {
      setCollateralModalOpen(true);
      showToast("err", `Insufficient balance ($${avail.toFixed(2)} available, $${stakeNum.toFixed(2)} required).`);
      return;
    }

    setSubmitting(true);
    try {
      if (backendLive) {
        const res = await authedPost<{ combo?: ComboTicket }>("/api/v2/combo/open", {
          stakeUsd: stakeNum,
          legs: resolvedLegs,
        });
        if (!res.ok || !res.combo) {
          throw new Error(res.error || "Could not open Voltz Combo");
        }
        setCombos((prev) => [res.combo!, ...prev]);
        await refreshState();
        showToast(
          "ok",
          `Opened ${res.combo.legs.length}-Leg Voltz Combo (${res.combo.multiplier.toFixed(2)}x) — Max loss capped at $${res.combo.maxLossUsd.toFixed(2)} USDC.`
        );
      } else {
        const localCombo: ComboTicket = {
          id: `cmb_${Date.now().toString(36)}`,
          wallet: activeWallet,
          legs: resolvedLegs,
          stakeUsd: stakeNum,
          maxLossUsd: stakeNum,
          combinedProb: comboPreview.combinedProb,
          multiplier: comboPreview.multiplier,
          feeUsd: comboPreview.feeUsd,
          potentialPayoutUsd: comboPreview.potentialPayoutUsd,
          zeroLiquidation: true,
          status: "OPEN",
          openedAtMs: Date.now(),
        };
        setCombos((prev) => [localCombo, ...prev]);
        showToast(
          "ok",
          `Opened ${localCombo.legs.length}-Leg Voltz Combo (${localCombo.multiplier.toFixed(2)}x)`
        );
      }
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const visibleCandidates = poolTab === "ROUNDS" ? roundCandidates : eventCandidates;

  const openComboFlex = (combo: ComboTicket) => {
    const summary = combo.legs.map((l) => `${l.assetOrGroup} ${l.side}`).join(" + ");
    setFlexData({
      title: `${combo.legs.length}-Leg Voltz Combo (${summary})`,
      subtitle: "Zero-Liquidation Multi-Outcome Parlay · Max Loss = Stake",
      badgeText: `COMBO · ${combo.legs.length} LEGS`,
      side: "COMBO",
      headlineValue: `${combo.multiplier.toFixed(2)}x`,
      headlinePositive: true,
      subMetricLeftLabel: "Max-Loss Stake",
      subMetricLeftValue: `$${combo.stakeUsd.toFixed(2)} USDC`,
      subMetricRightLabel: "Potential Payout",
      subMetricRightValue: `$${combo.potentialPayoutUsd.toFixed(2)} USDC`,
    });
  };

  return (
    <section
      aria-label="Voltz Combo 2 to 3 Leg Zero-Liquidation Parlay Builder"
      className="pt-8 border-t border-[var(--border-hairline)]"
    >
      <Card padding="lg" className="space-y-6">
        <CardHeader
          kicker="MULTI-OUTCOME PARLAY · ZERO LIQUIDATION"
          title={
            <span className="inline-flex items-center gap-2">
              <Layers className="h-4 w-4 text-[var(--volt-text-accent)]" strokeWidth={1.6} />
              Voltz Combo Builder (2–3 Legs)
            </span>
          }
          subtitle="Combine 2 or 3 uncorrelated crypto rounds, IPO, Macro, Equities, or Catalyst outcomes for compounded payout multipliers—with max loss strictly capped at your stake."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="volt" dot>
                Max Loss = Stake
              </Badge>
              <Badge variant="default">{resolvedLegs.length}/3 Legs</Badge>
            </div>
          }
        />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left 7 Cols: Uncorrelated Leg Picker */}
          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <Tabs<"ROUNDS" | "EVENTS">
                size="sm"
                ariaLabel="Combo leg market source"
                value={poolTab}
                onChange={setPoolTab}
                items={[
                  { value: "ROUNDS", label: "Live Crypto Rounds" },
                  { value: "EVENTS", label: "IPO & Catalysts" },
                ]}
              />
              <span className="text-[11px] text-[var(--text-muted)]">
                1 leg per underlying asset
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {visibleCandidates.map((cand) => {
                const activeSel = selectedLegs.find((l) => l.marketId === cand.marketId);
                const lockedByOther =
                  usedAssetGroups.has(cand.assetOrGroup) &&
                  usedAssetGroups.get(cand.assetOrGroup) !== cand.marketId;
                const yesCents = Math.round(cand.yesProb * 100);
                const noCents = Math.round(cand.noProb * 100);

                return (
                  <div
                    key={cand.marketId}
                    className={[
                      "rounded-xl border p-3.5 transition-colors space-y-2.5",
                      activeSel
                        ? "border-[#E8FF00]/60 bg-[var(--bg-elevated)]"
                        : lockedByOther
                        ? "border-[var(--border-hairline)] bg-[var(--bg-surface)] opacity-55"
                        : "border-[var(--border-color)] bg-[var(--bg-elevated)]/50 hover:border-[var(--border-strong)]",
                    ].join(" ")}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant={activeSel ? "volt" : "default"}>{cand.shortTag}</Badge>
                      {lockedByOther && (
                        <span className="font-mono text-[10px] text-[var(--text-muted)]">
                          {cand.assetOrGroup} in slip
                        </span>
                      )}
                    </div>

                    <div className="text-xs font-medium leading-snug text-[var(--text-primary)] line-clamp-2">
                      {cand.title}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 font-mono text-xs tabular-nums">
                      <button
                        type="button"
                        disabled={lockedByOther}
                        aria-pressed={activeSel?.side === "YES"}
                        onClick={() => toggleLeg(cand, "YES")}
                        className={[
                          "inline-flex items-center justify-center gap-1 rounded-lg border py-1.5 font-medium transition-colors cursor-pointer disabled:cursor-not-allowed",
                          activeSel?.side === "YES"
                            ? "border-[var(--yes-color)] bg-[var(--yes-bg)] text-[var(--yes-color)]"
                            : "border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                        ].join(" ")}
                      >
                        <Plus className="h-3 w-3" strokeWidth={1.8} />
                        YES {yesCents}¢
                      </button>

                      <button
                        type="button"
                        disabled={lockedByOther}
                        aria-pressed={activeSel?.side === "NO"}
                        onClick={() => toggleLeg(cand, "NO")}
                        className={[
                          "inline-flex items-center justify-center gap-1 rounded-lg border py-1.5 font-medium transition-colors cursor-pointer disabled:cursor-not-allowed",
                          activeSel?.side === "NO"
                            ? "border-[var(--no-color)] bg-[var(--no-bg)] text-[var(--no-color)]"
                            : "border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                        ].join(" ")}
                      >
                        <Plus className="h-3 w-3" strokeWidth={1.8} />
                        NO {noCents}¢
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right 5 Cols: Active Combo Slip & Multiplier Ticket */}
          <form
            noValidate
            onSubmit={handleSubmitCombo}
            className="lg:col-span-5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]/70 p-4 sm:p-5 space-y-4 flex flex-col justify-between"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
                <span className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--text-primary)]">
                  Combo Ticket ({resolvedLegs.length} Legs)
                </span>
                {resolvedLegs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedLegs([])}
                    className="text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Clear All
                  </button>
                )}
              </div>

              {resolvedLegs.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[var(--border-color)] py-8 px-4 text-center text-xs text-[var(--text-muted)]">
                  Pick 2 or 3 outcomes from distinct assets on the left to compute your compounded Voltz Combo payout.
                </div>
              ) : (
                <div className="space-y-2">
                  {resolvedLegs.map((leg, idx) => (
                    <div
                      key={leg.marketId}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2 text-xs tabular-nums"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] text-[var(--text-muted)]">
                            #{idx + 1} · {leg.assetOrGroup}
                          </span>
                          <Badge variant={leg.side === "YES" ? "yes" : "no"}>
                            {leg.side} {Math.round(leg.prob * 100)}¢
                          </Badge>
                        </div>
                        <div className="mt-0.5 truncate text-[var(--text-primary)] font-medium">
                          {leg.title}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${leg.marketId} from combo`}
                        onClick={() =>
                          setSelectedLegs((prev) =>
                            prev.filter((l) => l.marketId !== leg.marketId)
                          )
                        }
                        className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--no-color)] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <Input
                id="combo-stake-input"
                type="number"
                label="Combo Stake (Any amount ≥ $2)"
                labelRight={
                  <span className="inline-flex items-center gap-1 text-[var(--yes-color)]">
                    <ShieldCheck className="h-3 w-3" strokeWidth={1.8} />
                    Zero Liquidation
                  </span>
                }
                prefix="$"
                suffix="USDC"
                mono
                value={stakeInput}
                onChange={(e) => setStakeInput(e.target.value)}
                error={stakeError}
              />

              <div className="grid grid-cols-4 gap-1.5">
                {[10, 25, 50, 100].map((preset) => (
                  <Button
                    key={preset}
                    variant={stakeNum === preset ? "volt" : "secondary"}
                    size="sm"
                    onClick={() => setStakeInput(String(preset))}
                    className="font-mono"
                  >
                    ${preset}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-3 border-t border-[var(--border-hairline)] pt-4">
              <div className="space-y-1.5 text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">Combined Implied Odds</span>
                  <span className="font-mono font-medium text-[var(--text-primary)]">
                    {resolvedLegs.length >= 2
                      ? `${(comboPreview.combinedProb * 100).toFixed(1)}%`
                      : "--"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">Compounded Multiplier</span>
                  <span className="font-mono font-bold text-[var(--volt-text-accent)]">
                    {resolvedLegs.length >= 2 ? `${comboPreview.multiplier.toFixed(2)}x` : "--"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">Max Loss (No Liq)</span>
                  <span className="font-mono font-medium text-[var(--text-primary)]">
                    ${stakeNum.toFixed(2)} USDC
                  </span>
                </div>
                <div className="flex justify-between pt-1 text-sm font-semibold">
                  <span className="text-[var(--text-primary)]">Potential Payout</span>
                  <span className="font-mono text-[var(--yes-color)]">
                    $
                    {resolvedLegs.length >= 2
                      ? comboPreview.potentialPayoutUsd.toFixed(2)
                      : "0.00"}{" "}
                    USDC
                  </span>
                </div>
              </div>

              <Button
                type="submit"
                variant="volt"
                size="lg"
                fullWidth
                loading={submitting}
                disabled={resolvedLegs.length < 2 || Boolean(stakeError)}
              >
                <Zap className="h-4 w-4" strokeWidth={1.8} />
                {submitting
                  ? "Submitting Voltz Combo..."
                  : resolvedLegs.length < 2
                  ? "Select at least 2 Legs"
                  : `Place ${resolvedLegs.length}-Leg Combo (${comboPreview.multiplier.toFixed(2)}x)`}
              </Button>
            </div>
          </form>
        </div>

        {/* Active User Combo Tickets */}
        {combos.length > 0 && (
          <div className="border-t border-[var(--border-hairline)] pt-5 space-y-3">
            <div className="inline-flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--yes-color)]" strokeWidth={1.8} />
              Your Active Voltz Combos ({combos.length})
            </div>

            <div className="hidden md:block">
              <Table>
                <TableHead>
                  <tr>
                    <TableHeaderCell>Legs</TableHeaderCell>
                    <TableHeaderCell>Max-Loss Stake</TableHeaderCell>
                    <TableHeaderCell>Multiplier</TableHeaderCell>
                    <TableHeaderCell>Potential Payout</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell className="text-right">Share</TableHeaderCell>
                  </tr>
                </TableHead>
                <TableBody>
                  {combos.slice(0, 6).map((c) => (
                    <TableRow key={c.id} interactive>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {c.legs.map((l) => (
                            <Badge
                              key={l.marketId}
                              variant={l.side === "YES" ? "yes" : "no"}
                            >
                              {l.assetOrGroup} {l.side}
                            </Badge>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-[var(--text-primary)]">
                        ${c.stakeUsd.toFixed(2)}
                      </TableCell>
                      <TableCell className="font-mono font-bold text-[var(--volt-text-accent)]">
                        {c.multiplier.toFixed(2)}x
                      </TableCell>
                      <TableCell className="font-mono font-semibold text-[var(--yes-color)]">
                        ${c.potentialPayoutUsd.toFixed(2)}
                      </TableCell>
                      <TableCell>
                        <Badge variant="volt">{c.status}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => openComboFlex(c)}
                        >
                          <Share2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                          Share Flex
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="space-y-2.5 md:hidden">
              {combos.slice(0, 6).map((c) => (
                <div
                  key={c.id}
                  className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5 text-xs tabular-nums"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1">
                      {c.legs.map((l) => (
                        <Badge key={l.marketId} variant={l.side === "YES" ? "yes" : "no"}>
                          {l.assetOrGroup} {l.side}
                        </Badge>
                      ))}
                    </div>
                    <span className="font-mono font-bold text-[var(--volt-text-accent)]">
                      {c.multiplier.toFixed(2)}x
                    </span>
                  </div>
                  <div className="flex items-center justify-between font-mono text-[11px] text-[var(--text-secondary)]">
                    <span>Stake ${c.stakeUsd.toFixed(2)}</span>
                    <span className="text-[var(--yes-color)] font-semibold">
                      Payout ${c.potentialPayoutUsd.toFixed(2)}
                    </span>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    fullWidth
                    onClick={() => openComboFlex(c)}
                  >
                    <Sparkles className="h-3.5 w-3.5" strokeWidth={1.6} />
                    Share Flex
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      <PnlFlexModal
        open={Boolean(flexData)}
        onClose={() => setFlexData(null)}
        data={flexData}
      />
    </section>
  );
}
