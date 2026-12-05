"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, ChevronDown, ChevronUp, Clock, Flame, RotateCcw, Zap } from "lucide-react";
import { useVolt } from "@/context/VoltContext";
import { AssetSymbol, MarketRoundState, TimeframeLabel } from "@/lib/types";
import { computeClientOrderPreview } from "@/lib/mathClient";
import { NewMarketsSection } from "@/components/NewMarketsSection";

function CleanMarketChart({ market, liveSpot }: { market: MarketRoundState; liveSpot: number }) {
  const [chartType, setChartType] = useState<"ODDS" | "PRICE">("ODDS");
  const pts = market.chartHistory.length > 1
    ? market.chartHistory
    : [
        { ts: Date.now() - 1000, spot: liveSpot, yesProb: market.yesPrice, lEff: market.lEff },
        { ts: Date.now(), spot: liveSpot, yesProb: market.yesPrice, lEff: market.lEff },
      ];

  const w = 680;
  const h = 210;
  const pad = 16;

  let pathD = "";
  let refY = h / 2;

  if (chartType === "ODDS") {
    pathD = pts
      .map((p, i) => {
        const x = pad + (i / Math.max(1, pts.length - 1)) * (w - 2 * pad);
        const y = pad + (1 - Math.max(0.02, Math.min(0.98, p.yesProb))) * (h - 2 * pad);
        return `${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(" ");
    refY = pad + 0.5 * (h - 2 * pad);
  } else {
    const vals = [...pts.map((p) => p.spot), market.strikePrice, liveSpot];
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(liveSpot * 0.0007, (maxV - minV) * 1.25);
    const low = (minV + maxV) / 2 - span / 2;
    const toY = (v: number) => pad + (1 - Math.max(0, Math.min(1, (v - low) / span))) * (h - 2 * pad);
    pathD = pts
      .map((p, i) => {
        const x = pad + (i / Math.max(1, pts.length - 1)) * (w - 2 * pad);
        return `${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${toY(p.spot).toFixed(1)}`;
      })
      .join(" ");
    refY = toY(market.strikePrice);
  }

  return (
    <div className="volt-card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
            {chartType === "ODDS"
              ? "Implied YES Probability (pm-AMM)"
              : `Live ${market.config.symbol}/USD vs Strike ($${market.strikePrice.toFixed(2)})`}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2.5">
            <span className="font-mono text-3xl font-extrabold">
              {chartType === "ODDS"
                ? `${(market.yesPrice * 100).toFixed(1)}%`
                : `$${liveSpot.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            </span>
            <span
              className="rounded-md px-2 py-0.5 text-xs font-bold"
              style={{
                backgroundColor:
                  liveSpot >= market.strikePrice ? "var(--yes-soft)" : "var(--no-soft)",
                color: liveSpot >= market.strikePrice ? "var(--yes-color)" : "var(--no-color)",
              }}
            >
              {liveSpot >= market.strikePrice ? "Above Strike" : "Below Strike"}
            </span>
          </div>
        </div>

        <div
          role="group"
          aria-label="Chart mode"
          className="flex rounded-xl p-1 text-xs font-bold"
          style={{ backgroundColor: "var(--bg-elevated)" }}
        >
          <button
            type="button"
            aria-pressed={chartType === "ODDS"}
            onClick={() => setChartType("ODDS")}
            className="rounded-lg px-3 py-1.5 transition cursor-pointer"
            style={
              chartType === "ODDS"
                ? { backgroundColor: "var(--volt)", color: "#09090B" }
                : { color: "var(--text-secondary)" }
            }
          >
            Odds (%)
          </button>
          <button
            type="button"
            aria-pressed={chartType === "PRICE"}
            onClick={() => setChartType("PRICE")}
            className="rounded-lg px-3 py-1.5 transition cursor-pointer"
            style={
              chartType === "PRICE"
                ? { backgroundColor: "var(--volt)", color: "#09090B" }
                : { color: "var(--text-secondary)" }
            }
          >
            Spot ($)
          </button>
        </div>
      </div>

      <svg
        role="img"
        aria-label={
          chartType === "ODDS"
            ? `${market.config.title} implied YES probability chart currently ${(market.yesPrice * 100).toFixed(1)} percent`
            : `${market.config.symbol} spot price chart currently $${liveSpot.toFixed(2)} versus strike $${market.strikePrice.toFixed(2)}`
        }
        viewBox={`0 0 ${w} ${h}`}
        className="h-[190px] sm:h-[205px] w-full"
      >
        <line
          x1={pad}
          y1={refY}
          x2={w - pad}
          y2={refY}
          stroke="var(--border-strong)"
          strokeWidth="1.2"
          strokeDasharray="5 4"
        />
        <path
          d={pathD}
          fill="none"
          stroke={liveSpot >= market.strikePrice ? "var(--yes-color)" : "var(--no-color)"}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      <div
        className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs"
        style={{ borderColor: "var(--border-color)", color: "var(--text-secondary)" }}
      >
        <span>Round #{market.roundNumber}</span>
        <span>Vol ${market.volumeUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}</span>
        <span>
          Dynamic Liquidity L_eff: <strong>${market.lEff.toLocaleString(undefined, { maximumFractionDigits: 0 })}</strong>
        </span>
      </div>
    </div>
  );
}

function MarketsContent() {
  const searchParams = useSearchParams();
  const initialMkt = searchParams.get("m") || "BTC-5M";

  const {
    state,
    setState,
    backendLive,
    activeWallet,
    activeMode,
    demoUnlocked,
    setDemoModalOpen,
    setCollateralModalOpen,
    authedPost,
    web2User,
    showToast,
    refreshState,
  } = useVolt();

  const [assetFilter, setAssetFilter] = useState<"ALL" | AssetSymbol>("ALL");
  const [tfFilter, setTfFilter] = useState<"ALL" | TimeframeLabel>("ALL");
  const [selectedId, setSelectedId] = useState<string>(initialMkt);

  // Voltz Order Ticket State
  const [side, setSide] = useState<"YES" | "NO">("YES");
  const [orderType, setOrderType] = useState<"MARKET" | "LIMIT">("MARKET");
  const [marginUsd, setMarginUsd] = useState<string>("25");
  const [leverage, setLeverage] = useState<number>(1);
  const [limitCents, setLimitCents] = useState<number>(48);
  const [autoRoll, setAutoRoll] = useState<boolean>(false);
  const [showBook, setShowBook] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [closingPosId, setClosingPosId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const q = searchParams.get("m");
    if (q) setSelectedId(q);
  }, [searchParams]);

  const filteredMarkets = useMemo(() => {
    return state.markets.filter((m) => {
      if (assetFilter !== "ALL" && m.config.symbol !== assetFilter) return false;
      if (tfFilter !== "ALL" && m.config.timeframe !== tfFilter) return false;
      return true;
    });
  }, [state.markets, assetFilter, tfFilter]);

  const selectedMarket = useMemo(() => {
    return (
      state.markets.find((m) => m.seriesId === selectedId) ||
      filteredMarkets[0] ||
      state.markets[0]
    );
  }, [state.markets, filteredMarkets, selectedId]);

  const liveOracle = state.oracles[selectedMarket.config.symbol];
  const secsRemaining = Math.max(0, Math.floor((selectedMarket.expiryMs - nowMs) / 1000));
  const minsLeft = Math.floor(secsRemaining / 60);
  const secsLeft = secsRemaining % 60;

  const notionalUsd = (Number(marginUsd) || 0) * leverage;
  const preview = useMemo(() => {
    return computeClientOrderPreview({
      xYes: selectedMarket.xYes,
      yNo: selectedMarket.yNo,
      lEff: selectedMarket.lEff,
      l0: selectedMarket.l0,
      yesPrice: selectedMarket.yesPrice,
      side,
      amountUsd: notionalUsd,
      orderType,
      limitPrice: limitCents / 100,
      feeMode: "voltz",
      hasReferral: Boolean(state.user?.account.referralCodeUsed),
      secsLeft: secsRemaining,
      windowDurationSec: selectedMarket.config.durationSec,
      pythConfBps: liveOracle.confBps,
      baseTakerFeeBps: state.feeConfig.baseTakerFeeBps,
    });
  }, [
    selectedMarket,
    side,
    notionalUsd,
    orderType,
    limitCents,
    state.user?.account.referralCodeUsed,
    secsRemaining,
    liveOracle.confBps,
    state.feeConfig.baseTakerFeeBps,
  ]);

  const liqShareCents =
    leverage <= 1
      ? null
      : Math.max(1, Math.round(preview.execSharePrice * 100 * (1 - 0.88 / leverage)));

  const borrowedUsd = notionalUsd - (Number(marginUsd) || 0);
  const netWinPayout = Math.max(0, preview.contracts - borrowedUsd);

  async function handleTrade() {
    const mVal = Number(marginUsd);
    if (!Number.isFinite(mVal) || mVal < 1) {
      showToast("err", "Minimum margin is $1.00 USDC");
      return;
    }
    if (activeMode === "DEMO" && !demoUnlocked) {
      setDemoModalOpen(true);
      return;
    }
    const curBal = state.user?.account.balanceUsd ?? 0;
    if (backendLive && activeMode === "DEVNET_LIVE" && curBal < mVal) {
      setCollateralModalOpen(true);
      showToast("err", "Deposit Devnet SOL collateral first to trade in Real Devnet Mode");
      return;
    }
    setBusy(true);
    try {
      if (backendLive) {
        const json = await authedPost<{
          status?: string;
          restingOrder?: { contracts: number };
          fill?: { contracts: number; execPrice: number };
        }>("/api/trade", {
          emailOrSocial: web2User?.email,
          seriesId: selectedMarket.seriesId,
          side,
          marginUsd: mVal,
          leverage,
          orderType,
          limitPrice: orderType === "LIMIT" ? limitCents / 100 : undefined,
          autoRoll,
        });
        if (!json.ok) throw new Error(json.error);

        if (json.status === "RESTING_MAKER_LIMIT" && json.restingOrder) {
          showToast(
            "ok",
            `Maker Limit Placed (0% Fee): ${json.restingOrder.contracts.toFixed(1)} ${side} @ ${limitCents}¢ (${leverage}x)`
          );
        } else if (json.fill) {
          showToast(
            "ok",
            `Bought ${json.fill.contracts.toFixed(1)} ${side} (${leverage}x) @ ${(json.fill.execPrice * 100).toFixed(1)}¢`
          );
        }
        await refreshState();
      } else {
        // Client fallback instant fill
        setState((prev) => ({
          ...prev,
          user: prev.user
            ? {
                ...prev.user,
                account: {
                  ...prev.user.account,
                  balanceUsd: Math.max(0, prev.user.account.balanceUsd - mVal - preview.totalFeeUsd),
                },
                positions: [
                  {
                    id: `pred-${Date.now()}`,
                    wallet: activeWallet,
                    seriesId: selectedMarket.seriesId,
                    roundNumber: selectedMarket.roundNumber,
                    strikePrice: selectedMarket.strikePrice,
                    side,
                    shares: preview.contracts,
                    entrySharePrice: preview.execSharePrice,
                    marginUsd: mVal,
                    notionalUsd,
                    leverage,
                    liqSharePrice: liqShareCents ? liqShareCents / 100 : null,
                    feesPaidUsd: preview.totalFeeUsd,
                    autoRoll,
                    openedAtMs: Date.now(),
                    accruedYieldUsd: 0,
                    settled: false,
                  },
                  ...prev.user.positions,
                ],
              }
            : null,
        }));
        showToast(
          "ok",
          `Bought ${preview.contracts.toFixed(1)} ${side} (${leverage}x) @ ${(preview.execSharePrice * 100).toFixed(1)}¢`
        );
      }
    } catch (e) {
      showToast("err", (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleEarlyClose(posId: string) {
    setClosingPosId(posId);
    try {
      if (backendLive) {
        const json = await authedPost<{ payoutUsd: number }>("/api/prediction/close", {
          positionId: posId,
        });
        if (!json.ok) {
          showToast("err", json.error || "Early cash-out rejected");
          return;
        }
        await refreshState();
        showToast("ok", `Closed early — $${json.payoutUsd.toFixed(2)} credited to balance!`);
      } else {
        setState((prev) => ({
          ...prev,
          user: prev.user
            ? {
                ...prev.user,
                positions: prev.user.positions.map((p) =>
                  p.id === posId ? { ...p, settled: true, closeReason: "EARLY_EXIT" } : p
                ),
              }
            : null,
        }));
        showToast("ok", "Position cashed out early!");
      }
    } catch (e) {
      showToast("err", (e as Error).message);
    } finally {
      setClosingPosId(null);
    }
  }

  const activePositionsHere = (state.user?.positions || []).filter(
    (p) => !p.settled && p.seriesId === selectedMarket.seriesId
  );
  const availableBalance = state.user?.account.balanceUsd ?? 0;
  const parsedMargin = Number(marginUsd);
  const marginInvalid = !Number.isFinite(parsedMargin) || parsedMargin < 1;
  const needsDeposit =
    backendLive && activeMode === "DEVNET_LIVE" && !marginInvalid && availableBalance < parsedMargin;
  const needsDemoUnlock = activeMode === "DEMO" && !demoUnlocked;

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 space-y-6">
      {/* Clean Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Prediction Markets</h1>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            BTC, ETH &amp; SOL across 5m, 15m, and 1h windows • 1x Standard or up to 10x Voltz Boost
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filter by asset"
            className="flex rounded-xl p-1 text-xs font-bold"
            style={{ backgroundColor: "var(--bg-surface)", border: "1px solid var(--border-color)" }}
          >
            {(["ALL", "BTC", "ETH", "SOL"] as const).map((a) => (
              <button
                key={a}
                type="button"
                aria-pressed={assetFilter === a}
                onClick={() => setAssetFilter(a)}
                className="rounded-lg px-3 py-1.5 transition cursor-pointer"
                style={
                  assetFilter === a
                    ? { backgroundColor: "var(--volt)", color: "#09090B" }
                    : { color: "var(--text-secondary)" }
                }
              >
                {a}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Filter by timeframe"
            className="flex rounded-xl p-1 text-xs font-bold"
            style={{ backgroundColor: "var(--bg-surface)", border: "1px solid var(--border-color)" }}
          >
            {(["ALL", "5m", "15m", "1h"] as const).map((tf) => (
              <button
                key={tf}
                type="button"
                aria-pressed={tfFilter === tf}
                onClick={() => setTfFilter(tf)}
                className="rounded-lg px-3 py-1.5 transition cursor-pointer"
                style={
                  tfFilter === tf
                    ? { backgroundColor: "var(--volt)", color: "#09090B" }
                    : { color: "var(--text-secondary)" }
                }
              >
                {tf}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Market Selector Cards Strip */}
      {filteredMarkets.length === 0 ? (
        <div className="volt-card flex flex-col items-center justify-center gap-3 p-8 text-center">
          <p className="text-sm font-bold">No prediction markets match your current filters.</p>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Try clearing the asset or timeframe filter to view all live rounds.
          </p>
          <button
            type="button"
            onClick={() => {
              setAssetFilter("ALL");
              setTfFilter("ALL");
            }}
            className="volt-btn inline-flex items-center gap-1.5 px-4 py-2 text-xs"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredMarkets.map((m) => {
            const isSel = m.seriesId === selectedMarket.seriesId;
            const rem = Math.max(0, Math.floor((m.expiryMs - nowMs) / 1000));
            const yesCents = Math.round(m.yesPrice * 100);
            return (
              <button
                key={m.seriesId}
                type="button"
                aria-pressed={isSel}
                onClick={() => setSelectedId(m.seriesId)}
                className="rounded-2xl p-4 text-left transition cursor-pointer hover:opacity-95"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  border: isSel ? "2px solid var(--volt)" : "1px solid var(--border-color)",
                }}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span
                    className="rounded-md px-2 py-0.5 font-extrabold"
                    style={
                      isSel
                        ? { backgroundColor: "var(--volt)", color: "#09090B" }
                        : { backgroundColor: "var(--bg-elevated)" }
                    }
                  >
                    {m.config.symbol} • {m.config.timeframe}
                  </span>
                  <span
                    className="flex items-center gap-1 font-mono tabular-nums"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <Clock className="h-3 w-3" />
                    {Math.floor(rem / 60)}m {String(rem % 60).padStart(2, "0")}s
                  </span>
                </div>
                <div className="mt-2 font-bold text-sm">{m.config.title}</div>
                <div className="mt-2.5 flex items-center justify-between text-xs font-extrabold tabular-nums">
                  <span style={{ color: "var(--yes-color)" }}>Yes {yesCents}¢</span>
                  <span style={{ color: "var(--no-color)" }}>No {100 - yesCents}¢</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Focused Trading Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 7 Cols: Market Header + Chart + Collapsible Orderbook + Active Positions */}
        <div className="space-y-5 lg:col-span-7">
          <div className="volt-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className="rounded-lg px-2.5 py-0.5 text-xs font-extrabold"
                    style={{ backgroundColor: "var(--volt)", color: "#09090B" }}
                  >
                    {selectedMarket.seriesId}
                  </span>
                  <span className="text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                    Up to 10x Voltz Boost
                  </span>
                </div>
                <h2 className="mt-1.5 text-xl font-extrabold">{selectedMarket.config.title}</h2>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Strike: <strong className="font-mono">${selectedMarket.strikePrice.toFixed(2)}</strong> • Live:{" "}
                  <strong className="font-mono">${liveOracle.price.toFixed(2)}</strong>
                </p>
              </div>

              <div className="text-right">
                <div className="text-[11px] font-semibold" style={{ color: "var(--text-muted)" }}>
                  Closes In
                </div>
                <div className="font-mono text-2xl font-extrabold">
                  {minsLeft}:{String(secsLeft).padStart(2, "0")}
                </div>
              </div>
            </div>
          </div>

          <CleanMarketChart market={selectedMarket} liveSpot={liveOracle.price} />

          {/* Clean Collapsible Orderbook (Keeps UI Simple!) */}
          <div className="volt-card p-4">
            <button
              type="button"
              aria-expanded={showBook}
              onClick={() => setShowBook((v) => !v)}
              className="flex w-full items-center justify-between text-sm font-bold cursor-pointer"
            >
              <span>Orderbook &amp; Liquidity Depth (0% Maker CLOB + pm-AMM)</span>
              {showBook ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
            </button>

            {showBook && (
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                <div>
                  <div className="mb-1.5 font-bold" style={{ color: "var(--yes-color)" }}>
                    YES Bids (Click to set Limit)
                  </div>
                  <div className="space-y-1">
                    {selectedMarket.orderbook.yesBids.map((b, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setOrderType("LIMIT");
                          setSide("YES");
                          setLimitCents(Math.round(b.price * 100));
                        }}
                        className="flex w-full justify-between rounded-lg px-2.5 py-1.5 font-mono"
                        style={{ backgroundColor: "var(--bg-elevated)" }}
                      >
                        <span style={{ color: "var(--yes-color)" }}>{(b.price * 100).toFixed(0)}¢</span>
                        <span>{b.shares.toFixed(0)} sh</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 font-bold" style={{ color: "var(--no-color)" }}>
                    YES Asks
                  </div>
                  <div className="space-y-1">
                    {selectedMarket.orderbook.yesAsks.map((a, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setOrderType("LIMIT");
                          setSide("YES");
                          setLimitCents(Math.round(a.price * 100));
                        }}
                        className="flex w-full justify-between rounded-lg px-2.5 py-1.5 font-mono"
                        style={{ backgroundColor: "var(--bg-elevated)" }}
                      >
                        <span style={{ color: "var(--no-color)" }}>{(a.price * 100).toFixed(0)}¢</span>
                        <span>{a.shares.toFixed(0)} sh</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Open Positions in Current Market with Arb-Protected Early Cash-Out */}
          {activePositionsHere.length > 0 && (
            <div className="volt-card p-5 space-y-3">
              <h3 className="text-sm font-extrabold">Your Active Positions in {selectedMarket.seriesId}</h3>
              <div className="space-y-2.5">
                {activePositionsHere.map((pos) => {
                  const curShare = pos.side === "YES" ? selectedMarket.yesPrice : selectedMarket.noPrice;
                  const estPnl = pos.shares * curShare - pos.notionalUsd;
                  return (
                    <div
                      key={pos.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl p-3.5 text-xs"
                      style={{ backgroundColor: "var(--bg-elevated)" }}
                    >
                      <div>
                        <span
                          className="rounded px-2 py-0.5 font-extrabold mr-2"
                          style={{
                            backgroundColor: pos.side === "YES" ? "var(--yes-soft)" : "var(--no-soft)",
                            color: pos.side === "YES" ? "var(--yes-color)" : "var(--no-color)",
                          }}
                        >
                          {pos.side} • {pos.leverage}x
                        </span>
                        <span className="font-mono font-bold">
                          {pos.shares.toFixed(1)} sh @ {(pos.entrySharePrice * 100).toFixed(1)}¢
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <span
                          className="font-mono font-bold"
                          style={{ color: estPnl >= 0 ? "var(--yes-color)" : "var(--no-color)" }}
                        >
                          {estPnl >= 0 ? "+" : ""}${estPnl.toFixed(2)}
                        </span>
                        <button
                          type="button"
                          disabled={closingPosId === pos.id}
                          onClick={() => void handleEarlyClose(pos.id)}
                          className="volt-btn px-3 py-1.5 text-xs disabled:opacity-50"
                        >
                          {closingPosId === pos.id ? "Closing..." : "Cash Out Early"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right 5 Cols: Voltz Boost Order Ticket */}
        <div className="lg:col-span-5">
          <div className="volt-card sticky top-20 p-6 space-y-5">
            {/* Market vs 0% Maker Limit */}
            <div
              className="grid grid-cols-2 gap-1 rounded-xl p-1 text-xs font-bold"
              style={{ backgroundColor: "var(--bg-elevated)" }}
            >
              <button
                type="button"
                onClick={() => setOrderType("MARKET")}
                className="rounded-lg py-2 transition"
                style={
                  orderType === "MARKET"
                    ? { backgroundColor: "var(--volt)", color: "#09090B" }
                    : { color: "var(--text-secondary)" }
                }
              >
                Market
              </button>
              <button
                type="button"
                onClick={() => setOrderType("LIMIT")}
                className="rounded-lg py-2 transition"
                style={
                  orderType === "LIMIT"
                    ? { backgroundColor: "var(--volt)", color: "#09090B" }
                    : { color: "var(--text-secondary)" }
                }
              >
                Limit (0% Fee)
              </button>
            </div>

            {/* Clean Yes / No Buttons */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setSide("YES")}
                className="rounded-2xl p-4 text-left transition"
                style={{
                  backgroundColor: side === "YES" ? "var(--yes-soft)" : "var(--bg-elevated)",
                  border:
                    side === "YES"
                      ? "2px solid var(--yes-color)"
                      : "1px solid var(--border-color)",
                }}
              >
                <div className="text-xs font-bold" style={{ color: "var(--yes-color)" }}>
                  YES
                </div>
                <div className="mt-1 font-mono text-2xl font-extrabold">
                  {(selectedMarket.yesPrice * 100).toFixed(0)}¢
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSide("NO")}
                className="rounded-2xl p-4 text-left transition"
                style={{
                  backgroundColor: side === "NO" ? "var(--no-soft)" : "var(--bg-elevated)",
                  border:
                    side === "NO"
                      ? "2px solid var(--no-color)"
                      : "1px solid var(--border-color)",
                }}
              >
                <div className="text-xs font-bold" style={{ color: "var(--no-color)" }}>
                  NO
                </div>
                <div className="mt-1 font-mono text-2xl font-extrabold">
                  {(selectedMarket.noPrice * 100).toFixed(0)}¢
                </div>
              </button>
            </div>

            {orderType === "LIMIT" && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-semibold">
                  <span>Limit Price: {limitCents}¢</span>
                  <span style={{ color: "var(--yes-color)" }}>0.00% Maker Fee + Rebate</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={98}
                  value={limitCents}
                  onChange={(e) => setLimitCents(Number(e.target.value))}
                  className="w-full accent-[#E8FF00]"
                />
              </div>
            )}

            {/* Amount Input */}
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                <label htmlFor="market-margin-input">Margin (USDC)</label>
                <span className="font-mono">Buying Power: ${notionalUsd.toFixed(0)}</span>
              </div>
              <input
                id="market-margin-input"
                type="number"
                min={1}
                value={marginUsd}
                onChange={(e) => setMarginUsd(e.target.value)}
                aria-invalid={marginInvalid}
                className="volt-input w-full rounded-xl px-4 py-3 font-mono text-lg font-extrabold"
              />
              {marginInvalid && (
                <p role="alert" className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: "var(--no-color)" }}>
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  Minimum margin is $1.00 USDC.
                </p>
              )}
              <div className="grid grid-cols-4 gap-2 text-xs font-bold">
                {[10, 25, 50, 100].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setMarginUsd(String(v))}
                    className="rounded-lg py-1.5 transition cursor-pointer hover:opacity-85"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      border: "1px solid var(--border-color)",
                    }}
                  >
                    ${v}
                  </button>
                ))}
              </div>
            </div>

            {/* Voltz Leverage Boost Selector (1x, 2x, 5x, 10x) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="flex items-center gap-1">
                  <Flame className="h-3.5 w-3.5 text-amber-400" />
                  Voltz Boost (Leverage)
                </span>
                <span style={{ color: "var(--text-muted)" }}>
                  {leverage === 1 ? "Zero Liquidation" : `Liq @ ${liqShareCents}¢`}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2 text-xs font-extrabold">
                {[1, 2, 5, 10].map((lev) => (
                  <button
                    key={lev}
                    type="button"
                    onClick={() => setLeverage(lev)}
                    className="rounded-xl py-2 transition"
                    style={
                      leverage === lev
                        ? { backgroundColor: "var(--volt)", color: "#09090B" }
                        : {
                            backgroundColor: "var(--bg-elevated)",
                            border: "1px solid var(--border-color)",
                          }
                    }
                  >
                    {lev}x
                  </button>
                ))}
              </div>
            </div>

            {/* Auto-Roll Option */}
            <label className="flex cursor-pointer items-center justify-between text-xs">
              <span style={{ color: "var(--text-secondary)" }}>
                Auto-roll winnings into next {selectedMarket.config.timeframe} window
              </span>
              <input
                type="checkbox"
                checked={autoRoll}
                onChange={(e) => setAutoRoll(e.target.checked)}
                className="h-4 w-4 accent-[#E8FF00]"
              />
            </label>

            {/* Contextual Funding / Mode Callout */}
            {needsDemoUnlock ? (
              <div
                className="flex items-center justify-between gap-2 rounded-xl p-3 text-xs"
                style={{ backgroundColor: "var(--volt-soft)", border: "1px solid var(--volt-border)" }}
              >
                <span className="font-semibold">Demo Mode locked (2.5 Devnet SOL gate)</span>
                <button
                  type="button"
                  onClick={() => setDemoModalOpen(true)}
                  className="volt-btn shrink-0 px-2.5 py-1 text-[11px]"
                >
                  Unlock
                </button>
              </div>
            ) : needsDeposit ? (
              <div
                className="flex items-center justify-between gap-2 rounded-xl p-3 text-xs"
                style={{ backgroundColor: "var(--no-soft)", border: "1px solid var(--no-color)" }}
              >
                <span className="font-semibold">
                  Balance (${availableBalance.toFixed(2)}) is below ${parsedMargin.toFixed(2)} margin
                </span>
                <button
                  type="button"
                  onClick={() => setCollateralModalOpen(true)}
                  className="volt-btn shrink-0 px-2.5 py-1 text-[11px]"
                >
                  Deposit
                </button>
              </div>
            ) : null}

            {/* Primary CTA */}
            <button
              type="button"
              disabled={busy || marginInvalid}
              onClick={() => void handleTrade()}
              className="volt-btn flex w-full items-center justify-center gap-2 py-3.5 text-sm shadow-md disabled:opacity-50"
            >
              <Zap className="h-4 w-4 fill-current" />
              {busy
                ? "Submitting..."
                : orderType === "LIMIT"
                ? `Post 0%-Fee ${side} Limit (${leverage}x)`
                : `Buy ${side} • ${leverage}x ($${Number(marginUsd || 0).toFixed(0)})`}
            </button>

            {/* Execution Receipt */}
            <div
              className="space-y-1.5 border-t pt-3.5 text-xs"
              style={{ borderColor: "var(--border-color)" }}
            >
              <div className="flex justify-between">
                <span style={{ color: "var(--text-secondary)" }}>Shares Controlled</span>
                <strong className="font-mono">{preview.contracts.toFixed(2)}</strong>
              </div>
              <div className="flex justify-between">
                <span style={{ color: "var(--text-secondary)" }}>Avg Price</span>
                <strong className="font-mono">{(preview.execSharePrice * 100).toFixed(1)}¢</strong>
              </div>
              <div className="flex justify-between">
                <span style={{ color: "var(--text-secondary)" }}>
                  {orderType === "LIMIT" ? "Maker Fee" : "Taker Fee"}
                </span>
                <strong className="font-mono">
                  {orderType === "LIMIT" ? "$0.00 (0%)" : `$${preview.totalFeeUsd.toFixed(3)}`}
                </strong>
              </div>
              <div className="flex justify-between font-bold pt-1">
                <span>Net Payout if {side} Wins</span>
                <span className="font-mono" style={{ color: "var(--yes-color)" }}>
                  ${netWinPayout.toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* IPO, Hackathon & Zero-Liquidation Max-Loss Catalyst Markets */}
      <NewMarketsSection />
    </div>
  );
}

function MarketsSkeleton() {
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 space-y-6" aria-busy="true" aria-label="Loading prediction markets">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="volt-skeleton h-7 w-52" />
          <div className="volt-skeleton h-4 w-72" />
        </div>
        <div className="volt-skeleton h-10 w-64" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="volt-card p-4 space-y-3">
            <div className="flex justify-between">
              <div className="volt-skeleton h-5 w-20" />
              <div className="volt-skeleton h-4 w-14" />
            </div>
            <div className="volt-skeleton h-5 w-3/4" />
            <div className="flex justify-between">
              <div className="volt-skeleton h-4 w-14" />
              <div className="volt-skeleton h-4 w-14" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function MarketsPage() {
  return (
    <Suspense fallback={<MarketsSkeleton />}>
      <MarketsContent />
    </Suspense>
  );
}
