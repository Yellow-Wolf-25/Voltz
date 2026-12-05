"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Layers, Zap } from "lucide-react";
import { useVolt } from "@/context/VoltContext";
import { PerpMarketState } from "@/lib/types";
import { PerpShieldPanel } from "@/components/PerpShieldPanel";

function PerpChart({ perp }: { perp: PerpMarketState }) {
  const pts = perp.priceHistory.length > 1
    ? perp.priceHistory
    : [
        { ts: Date.now() - 2000, price: perp.markPrice },
        { ts: Date.now(), price: perp.markPrice },
      ];
  const w = 680;
  const h = 225;
  const pad = 18;
  const vals = pts.map((p) => p.price);
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const span = Math.max(perp.markPrice * 0.0008, (maxV - minV) * 1.2);
  const low = (minV + maxV) / 2 - span / 2;

  const pathD = pts
    .map((p, i) => {
      const x = pad + (i / Math.max(1, pts.length - 1)) * (w - 2 * pad);
      const y = pad + (1 - Math.max(0, Math.min(1, (p.price - low) / span))) * (h - 2 * pad);
      return `${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");

  const up = perp.change24hPct >= 0;

  return (
    <div className="volt-card p-5 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <div className="text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
            {perp.title} • Live Mark Price
          </div>
          <div className="mt-0.5 flex items-baseline gap-2.5">
            <span className="font-mono text-3xl font-extrabold">
              ${perp.markPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span
              className="rounded-md px-2 py-0.5 font-mono text-xs font-bold"
              style={{
                backgroundColor: up ? "var(--yes-soft)" : "var(--no-soft)",
                color: up ? "var(--yes-color)" : "var(--no-color)",
              }}
            >
              {up ? "+" : ""}
              {perp.change24hPct.toFixed(2)}%
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-4 sm:gap-5 text-xs tabular-nums">
          <div>
            <div style={{ color: "var(--text-muted)" }}>Index Price</div>
            <div className="font-mono font-bold">${perp.indexPrice.toFixed(2)}</div>
          </div>
          <div>
            <div style={{ color: "var(--text-muted)" }}>1h Funding</div>
            <div className="font-mono font-bold">
              {perp.fundingRateHourlyPct >= 0 ? "+" : ""}
              {perp.fundingRateHourlyPct}%
            </div>
          </div>
          <div>
            <div style={{ color: "var(--text-muted)" }}>Open Interest</div>
            <div className="font-mono font-bold">
              ${((perp.openInterestLongUsd + perp.openInterestShortUsd) / 1_000_000).toFixed(2)}M
            </div>
          </div>
        </div>
      </div>

      <svg
        role="img"
        aria-label={`${perp.marketId} live mark price chart currently $${perp.markPrice.toFixed(2)}`}
        viewBox={`0 0 ${w} ${h}`}
        className="h-[195px] sm:h-[210px] w-full"
      >
        <path
          d={pathD}
          fill="none"
          stroke={up ? "var(--yes-color)" : "var(--no-color)"}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

function PerpsContent() {
  const searchParams = useSearchParams();
  const initialMkt =
    (searchParams.get("m") as "SOL-PERP" | "BTC-PERP" | "ETH-PERP") || "SOL-PERP";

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

  const [marketId, setMarketId] = useState<"SOL-PERP" | "BTC-PERP" | "ETH-PERP">(initialMkt);
  const [side, setSide] = useState<"LONG" | "SHORT">("LONG");
  const [marginUsd, setMarginUsd] = useState<string>("50");
  const [leverage, setLeverage] = useState<number>(10);
  const [tpPrice, setTpPrice] = useState<string>("");
  const [slPrice, setSlPrice] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [closingPerpId, setClosingPerpId] = useState<string | null>(null);

  useEffect(() => {
    const q = searchParams.get("m");
    if (q === "SOL-PERP" || q === "BTC-PERP" || q === "ETH-PERP") {
      setMarketId(q);
    }
  }, [searchParams]);

  const perp = useMemo(() => {
    return state.perpMarkets.find((p) => p.marketId === marketId) || state.perpMarkets[0];
  }, [state.perpMarkets, marketId]);

  const marginNum = Number(marginUsd) || 0;
  const notionalUsd = marginNum * leverage;
  const sizeAsset = notionalUsd / Math.max(0.01, perp.markPrice);
  const feeUsd = notionalUsd * (perp.takerFeeBps / 10000);
  const liqMove = Math.max(0.008, 1 / leverage - 0.025);
  const estLiqPrice =
    side === "LONG"
      ? perp.markPrice * (1 - liqMove)
      : perp.markPrice * (1 + liqMove);

  async function handleOpenPerp() {
    if (!Number.isFinite(marginNum) || marginNum < 5) {
      showToast("err", "Minimum perpetual margin is $5.00 USDC");
      return;
    }
    if (activeMode === "DEMO" && !demoUnlocked) {
      setDemoModalOpen(true);
      return;
    }
    const curBal = state.user?.account.balanceUsd ?? 0;
    if (backendLive && activeMode === "DEVNET_LIVE" && curBal < marginNum) {
      setCollateralModalOpen(true);
      showToast("err", "Deposit Devnet SOL collateral first to open a Real Devnet perp");
      return;
    }
    setBusy(true);
    try {
      if (backendLive) {
        const json = await authedPost("/api/perp/open", {
          emailOrSocial: web2User?.email,
          marketId: perp.marketId,
          side,
          marginUsd: marginNum,
          leverage,
          tpPrice: tpPrice ? Number(tpPrice) : null,
          slPrice: slPrice ? Number(slPrice) : null,
        });
        if (!json.ok) throw new Error(json.error);
        await refreshState();
        showToast(
          "ok",
          `Opened ${leverage}x ${side} on ${perp.marketId} ($${notionalUsd.toLocaleString()} size)`
        );
      } else {
        setState((prev) => ({
          ...prev,
          user: prev.user
            ? {
                ...prev.user,
                account: {
                  ...prev.user.account,
                  balanceUsd: Math.max(0, prev.user.account.balanceUsd - marginNum - feeUsd),
                },
                perpPositions: [
                  {
                    id: `perp-${Date.now()}`,
                    wallet: activeWallet,
                    marketId: perp.marketId,
                    symbol: perp.symbol,
                    side,
                    marginUsd: marginNum,
                    leverage,
                    notionalUsd,
                    sizeAsset,
                    entryPrice: perp.markPrice,
                    markPrice: perp.markPrice,
                    liquidationPrice: estLiqPrice,
                    tpPrice: tpPrice ? Number(tpPrice) : null,
                    slPrice: slPrice ? Number(slPrice) : null,
                    unrealizedPnlUsd: 0,
                    roePct: 0,
                    fundingAccruedUsd: 0,
                    feesPaidUsd: feeUsd,
                    openedAtMs: Date.now(),
                    closed: false,
                  },
                  ...prev.user.perpPositions,
                ],
              }
            : null,
        }));
        showToast("ok", `Opened ${leverage}x ${side} on ${perp.marketId}`);
      }
    } catch (e) {
      showToast("err", (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleClosePerp(id: string) {
    setClosingPerpId(id);
    try {
      if (backendLive) {
        const json = await authedPost<{ payoutUsd: number }>("/api/perp/close", {
          perpPositionId: id,
        });
        if (!json.ok) {
          showToast("err", json.error || "Close failed");
          return;
        }
        await refreshState();
        showToast("ok", `Closed Perp — $${json.payoutUsd.toFixed(2)} returned to balance!`);
      } else {
        setState((prev) => ({
          ...prev,
          user: prev.user
            ? {
                ...prev.user,
                perpPositions: prev.user.perpPositions.map((p) =>
                  p.id === id ? { ...p, closed: true, closeReason: "MANUAL" } : p
                ),
              }
            : null,
        }));
        showToast("ok", "Perp position closed");
      }
    } catch (e) {
      showToast("err", (e as Error).message);
    } finally {
      setClosingPerpId(null);
    }
  }

  const openPerps = (state.user?.perpPositions || []).filter((p) => !p.closed);
  const availableBalance = state.user?.account.balanceUsd ?? 0;
  const marginInvalid = !Number.isFinite(marginNum) || marginNum < 5;
  const tpNum = tpPrice ? Number(tpPrice) : null;
  const slNum = slPrice ? Number(slPrice) : null;
  const tpWarning =
    tpNum !== null &&
    Number.isFinite(tpNum) &&
    ((side === "LONG" && tpNum <= perp.markPrice) || (side === "SHORT" && tpNum >= perp.markPrice));
  const slWarning =
    slNum !== null &&
    Number.isFinite(slNum) &&
    ((side === "LONG" && slNum >= perp.markPrice) || (side === "SHORT" && slNum <= perp.markPrice));
  const needsDemoUnlock = activeMode === "DEMO" && !demoUnlocked;
  const needsDeposit =
    backendLive && activeMode === "DEVNET_LIVE" && !marginInvalid && availableBalance < marginNum;

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 space-y-6">
      {/* Top Market Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Perpetual Futures</h1>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            SOL, BTC &amp; ETH Perpetuals up to 50x • 0% Maker / 0.02% Taker • Unified Solana Vault
          </p>
        </div>

        <div
          role="group"
          aria-label="Select perpetual market"
          className="flex gap-1 rounded-xl p-1 text-xs font-extrabold"
          style={{ backgroundColor: "var(--bg-surface)", border: "1px solid var(--border-color)" }}
        >
          {(["SOL-PERP", "BTC-PERP", "ETH-PERP"] as const).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={marketId === id}
              onClick={() => setMarketId(id)}
              className="rounded-lg px-3.5 sm:px-4 py-2 transition cursor-pointer"
              style={
                marketId === id
                  ? { backgroundColor: "var(--volt)", color: "#09090B" }
                  : { color: "var(--text-secondary)" }
              }
            >
              {id}
            </button>
          ))}
        </div>
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 8 Cols: Chart + Orderbook + Open Positions */}
        <div className="space-y-5 lg:col-span-8">
          <PerpChart perp={perp} />

          {/* Clean Perp Orderbook */}
          <div className="volt-card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-extrabold">{perp.marketId} Orderbook</h3>
              <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                0% Maker Limit • Deep Vault Liquidity
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs font-mono">
              <div>
                <div className="mb-1.5 flex justify-between font-sans font-bold" style={{ color: "var(--yes-color)" }}>
                  <span>Bid Price</span>
                  <span>Size ({perp.symbol})</span>
                </div>
                <div className="space-y-1">
                  {perp.orderbook.bids.slice(0, 6).map((b, i) => (
                    <div
                      key={i}
                      className="flex justify-between rounded-lg px-2.5 py-1"
                      style={{ backgroundColor: "var(--bg-elevated)" }}
                    >
                      <span style={{ color: "var(--yes-color)" }}>${b.price.toLocaleString()}</span>
                      <span>{b.sizeAsset}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex justify-between font-sans font-bold" style={{ color: "var(--no-color)" }}>
                  <span>Ask Price</span>
                  <span>Size ({perp.symbol})</span>
                </div>
                <div className="space-y-1">
                  {perp.orderbook.asks.slice(0, 6).map((a, i) => (
                    <div
                      key={i}
                      className="flex justify-between rounded-lg px-2.5 py-1"
                      style={{ backgroundColor: "var(--bg-elevated)" }}
                    >
                      <span style={{ color: "var(--no-color)" }}>${a.price.toLocaleString()}</span>
                      <span>{a.sizeAsset}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Open Perp Positions */}
          <div className="volt-card p-5 space-y-3">
            <h3 className="text-sm font-extrabold">Open Perpetual Positions ({openPerps.length})</h3>
            {openPerps.length === 0 ? (
              <div
                className="flex flex-col items-center justify-center gap-2 rounded-xl py-7 px-4 text-center"
                style={{ backgroundColor: "var(--bg-elevated)" }}
              >
                <Layers className="h-5 w-5" style={{ color: "var(--text-muted)" }} />
                <p className="text-xs font-semibold">No open perpetual positions yet</p>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Choose Long or Short on the order ticket to open a position up to 50x.
                </p>
              </div>
            ) : (
              <>
                {/* Mobile Card Layout */}
                <div className="space-y-2.5 md:hidden">
                  {openPerps.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-xl p-3.5 space-y-2.5 text-xs"
                      style={{ backgroundColor: "var(--bg-elevated)", border: "1px solid var(--border-color)" }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold">
                          <span
                            className="mr-1.5 rounded px-1.5 py-0.5 text-[10px]"
                            style={{
                              backgroundColor: p.side === "LONG" ? "var(--yes-soft)" : "var(--no-soft)",
                              color: p.side === "LONG" ? "var(--yes-color)" : "var(--no-color)",
                            }}
                          >
                            {p.side} {p.leverage}x
                          </span>
                          {p.marketId}
                        </div>
                        <span
                          className="font-mono font-bold tabular-nums"
                          style={{
                            color: p.unrealizedPnlUsd >= 0 ? "var(--yes-color)" : "var(--no-color)",
                          }}
                        >
                          {p.unrealizedPnlUsd >= 0 ? "+" : ""}${p.unrealizedPnlUsd.toFixed(2)} ({p.roePct.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
                        <div>
                          <div style={{ color: "var(--text-muted)" }}>Size</div>
                          <strong>${p.notionalUsd.toFixed(0)}</strong>
                        </div>
                        <div>
                          <div style={{ color: "var(--text-muted)" }}>Entry / Mark</div>
                          <strong>${p.entryPrice.toFixed(2)}</strong>
                        </div>
                        <div>
                          <div style={{ color: "var(--text-muted)" }}>Liq. Price</div>
                          <strong style={{ color: "var(--no-color)" }}>${p.liquidationPrice.toFixed(2)}</strong>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={closingPerpId === p.id}
                        onClick={() => void handleClosePerp(p.id)}
                        className="volt-btn w-full py-2 text-xs disabled:opacity-50"
                      >
                        {closingPerpId === p.id ? "Closing..." : "Close Position"}
                      </button>
                    </div>
                  ))}
                </div>

                {/* Desktop Table Layout */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs tabular-nums">
                    <thead>
                      <tr className="border-b" style={{ borderColor: "var(--border-color)", color: "var(--text-muted)" }}>
                        <th className="pb-2">Market</th>
                        <th className="pb-2">Size</th>
                        <th className="pb-2">Entry / Mark</th>
                        <th className="pb-2">Liq. Price</th>
                        <th className="pb-2">PnL (ROE)</th>
                        <th className="pb-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: "var(--border-color)" }}>
                      {openPerps.map((p) => (
                        <tr key={p.id}>
                          <td className="py-3 font-bold">
                            <span
                              className="mr-1.5 rounded px-1.5 py-0.5 text-[10px]"
                              style={{
                                backgroundColor: p.side === "LONG" ? "var(--yes-soft)" : "var(--no-soft)",
                                color: p.side === "LONG" ? "var(--yes-color)" : "var(--no-color)",
                              }}
                            >
                              {p.side} {p.leverage}x
                            </span>
                            {p.marketId}
                          </td>
                          <td className="py-3 font-mono">${p.notionalUsd.toFixed(0)}</td>
                          <td className="py-3 font-mono">
                            ${p.entryPrice.toFixed(2)} / ${p.markPrice.toFixed(2)}
                          </td>
                          <td className="py-3 font-mono font-semibold" style={{ color: "var(--no-color)" }}>
                            ${p.liquidationPrice.toFixed(2)}
                          </td>
                          <td
                            className="py-3 font-mono font-bold"
                            style={{
                              color: p.unrealizedPnlUsd >= 0 ? "var(--yes-color)" : "var(--no-color)",
                            }}
                          >
                            {p.unrealizedPnlUsd >= 0 ? "+" : ""}${p.unrealizedPnlUsd.toFixed(2)} (
                            {p.roePct.toFixed(1)}%)
                          </td>
                          <td className="py-3 text-right">
                            <button
                              type="button"
                              disabled={closingPerpId === p.id}
                              onClick={() => void handleClosePerp(p.id)}
                              className="volt-btn px-3 py-1 text-xs disabled:opacity-50"
                            >
                              {closingPerpId === p.id ? "Closing..." : "Close"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Right 4 Cols: Clean Long / Short Ticket */}
        <div className="lg:col-span-4">
          <div className="volt-card sticky top-20 p-6 space-y-5">
            <div role="group" aria-label="Position direction" className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                aria-pressed={side === "LONG"}
                onClick={() => setSide("LONG")}
                className="flex items-center justify-center gap-1.5 rounded-xl py-3 text-sm font-extrabold transition cursor-pointer"
                style={{
                  backgroundColor: side === "LONG" ? "var(--yes-color)" : "var(--bg-elevated)",
                  color: side === "LONG" ? "#FFFFFF" : "var(--text-secondary)",
                }}
              >
                <ArrowUpRight className="h-4 w-4" /> Long
              </button>
              <button
                type="button"
                aria-pressed={side === "SHORT"}
                onClick={() => setSide("SHORT")}
                className="flex items-center justify-center gap-1.5 rounded-xl py-3 text-sm font-extrabold transition cursor-pointer"
                style={{
                  backgroundColor: side === "SHORT" ? "var(--no-color)" : "var(--bg-elevated)",
                  color: side === "SHORT" ? "#FFFFFF" : "var(--text-secondary)",
                }}
              >
                <ArrowDownRight className="h-4 w-4" /> Short
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                <label htmlFor="perp-margin-input">Collateral Margin (USDC)</label>
                <span className="font-mono">Notional: ${notionalUsd.toLocaleString()}</span>
              </div>
              <input
                id="perp-margin-input"
                type="number"
                min={5}
                value={marginUsd}
                onChange={(e) => setMarginUsd(e.target.value)}
                aria-invalid={marginInvalid}
                className="volt-input w-full rounded-xl px-4 py-3 font-mono text-lg font-extrabold"
              />
              {marginInvalid && (
                <p role="alert" className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: "var(--no-color)" }}>
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  Minimum perpetual margin is $5.00 USDC.
                </p>
              )}
              <div className="grid grid-cols-4 gap-2 text-xs font-bold">
                {[25, 50, 100, 250].map((v) => (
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

            {/* Leverage Slider 1x-50x */}
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-bold">
                <span>Leverage</span>
                <span
                  className="rounded px-2 py-0.5 font-mono"
                  style={{ backgroundColor: "var(--volt)", color: "#09090B" }}
                >
                  {leverage}x
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={50}
                value={leverage}
                onChange={(e) => setLeverage(Number(e.target.value))}
                className="w-full accent-[#E8FF00]"
              />
              <div className="grid grid-cols-5 gap-1.5 text-xs font-bold">
                {[2, 5, 10, 25, 50].map((lv) => (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => setLeverage(lv)}
                    className="rounded-lg py-1"
                    style={{
                      backgroundColor: leverage === lv ? "var(--volt)" : "var(--bg-elevated)",
                      color: leverage === lv ? "#09090B" : "var(--text-secondary)",
                    }}
                  >
                    {lv}x
                  </button>
                ))}
              </div>
            </div>

            {/* Optional TP / SL */}
            <div className="space-y-2 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="perp-tp-input"
                    className="block mb-1 font-semibold"
                    style={{ color: "var(--text-muted)" }}
                  >
                    Take Profit ($)
                  </label>
                  <input
                    id="perp-tp-input"
                    type="number"
                    placeholder="Optional"
                    value={tpPrice}
                    onChange={(e) => setTpPrice(e.target.value)}
                    aria-invalid={tpWarning}
                    className="volt-input w-full rounded-lg px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label
                    htmlFor="perp-sl-input"
                    className="block mb-1 font-semibold"
                    style={{ color: "var(--text-muted)" }}
                  >
                    Stop Loss ($)
                  </label>
                  <input
                    id="perp-sl-input"
                    type="number"
                    placeholder="Optional"
                    value={slPrice}
                    onChange={(e) => setSlPrice(e.target.value)}
                    aria-invalid={slWarning}
                    className="volt-input w-full rounded-lg px-3 py-2 font-mono"
                  />
                </div>
              </div>
              {(tpWarning || slWarning) && (
                <p role="alert" className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: "var(--no-color)" }}>
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  {tpWarning
                    ? `${side} Take Profit should be ${side === "LONG" ? "above" : "below"} mark ($${perp.markPrice.toFixed(2)}).`
                    : `${side} Stop Loss should be ${side === "LONG" ? "below" : "above"} mark ($${perp.markPrice.toFixed(2)}).`}
                </p>
              )}
            </div>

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
                  Balance (${availableBalance.toFixed(2)}) is below ${marginNum.toFixed(2)} margin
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

            <button
              type="button"
              disabled={busy || marginInvalid}
              onClick={() => void handleOpenPerp()}
              className="volt-btn flex w-full items-center justify-center gap-2 py-3.5 text-sm shadow-md disabled:opacity-50"
            >
              <Zap className="h-4 w-4 fill-current" />
              {busy ? "Executing..." : `${side} ${perp.symbol} • ${leverage}x`}
            </button>

            <div
              className="space-y-1.5 border-t pt-3.5 text-xs tabular-nums"
              style={{ borderColor: "var(--border-color)" }}
            >
              <div className="flex justify-between">
                <span style={{ color: "var(--text-secondary)" }}>Position Size</span>
                <strong className="font-mono">
                  {sizeAsset.toFixed(3)} {perp.symbol} (${notionalUsd.toLocaleString()})
                </strong>
              </div>
              <div className="flex justify-between">
                <span style={{ color: "var(--text-secondary)" }}>Entry Price</span>
                <strong className="font-mono">${perp.markPrice.toFixed(2)}</strong>
              </div>
              <div className="flex justify-between">
                <span style={{ color: "var(--text-secondary)" }}>Est. Liquidation Price</span>
                <strong className="font-mono" style={{ color: "var(--no-color)" }}>
                  ${estLiqPrice.toFixed(2)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span style={{ color: "var(--text-secondary)" }}>Taker Fee (2 bps)</span>
                <strong className="font-mono">${feeUsd.toFixed(3)}</strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 1-Click Voltz Shield Atomic Perp + Prediction Hedge */}
      <PerpShieldPanel />
    </div>
  );
}

function PerpsSkeleton() {
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 space-y-6" aria-busy="true" aria-label="Loading perpetual futures">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="volt-skeleton h-7 w-48" />
          <div className="volt-skeleton h-4 w-72" />
        </div>
        <div className="volt-skeleton h-10 w-64" />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-8">
          <div className="volt-card p-5 space-y-4">
            <div className="volt-skeleton h-8 w-40" />
            <div className="volt-skeleton h-[210px] w-full" />
          </div>
          <div className="volt-card p-5">
            <div className="volt-skeleton h-40 w-full" />
          </div>
        </div>
        <div className="lg:col-span-4">
          <div className="volt-card p-6 space-y-4">
            <div className="volt-skeleton h-11 w-full" />
            <div className="volt-skeleton h-12 w-full" />
            <div className="volt-skeleton h-12 w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PerpsPage() {
  return (
    <Suspense fallback={<PerpsSkeleton />}>
      <PerpsContent />
    </Suspense>
  );
}
