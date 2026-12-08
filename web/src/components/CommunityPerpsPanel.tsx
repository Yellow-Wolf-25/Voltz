"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Clock, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { BACKEND_URL, useVolt } from "@/context/VoltContext";
import { CreateCommunityMarketModal } from "@/components/CreateCommunityMarketModal";
import { Badge, Button, Card, CardHeader, Input } from "@/components/ui";

interface CommunityPerpMarket {
  id: string;
  creatorWallet: string;
  symbol: string;
  marketLabel: string;
  oracleType: "PYTH_HERMES" | "SOLANA_DEX_TWAP";
  markPrice: number;
  maxLeverage: number;
  seededLiquidityUsd: number;
  remainingLiquidityUsd: number;
  volumeUsd: number;
  openInterestLongUsd: number;
  openInterestShortUsd: number;
  minVolumeToKeepUsd: number;
  sunsetAfterHours: number;
  status: string;
}

interface CommunityPerpPosition {
  id: string;
  marketId: string;
  symbol: string;
  side: "LONG" | "SHORT";
  marginUsd: number;
  leverage: number;
  notionalUsd: number;
  entryPrice: number;
  liquidationPrice: number;
  closed: boolean;
  payoutUsd: number | null;
  realizedPnlUsd: number | null;
}

export function CommunityPerpsPanel() {
  const { activeWallet, authedPost, refreshState, showToast } = useVolt();
  const [perps, setPerps] = useState<CommunityPerpMarket[]>([]);
  const [positions, setPositions] = useState<CommunityPerpPosition[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [margins, setMargins] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchCommunity = useCallback(async () => {
    try {
      const qs = activeWallet ? `?wallet=${encodeURIComponent(activeWallet)}` : "";
      const res = await fetch(`${BACKEND_URL}/api/v2/community/overview${qs}`);
      if (res.ok) {
        const json = await res.json();
        if (json.ok) {
          setPerps(json.communityPerps || []);
          setPositions((json.communityPerpPositions || []).filter((p: CommunityPerpPosition) => !p.closed));
        }
      }
    } catch {
      // ignore offline
    }
  }, [activeWallet]);

  useEffect(() => {
    void fetchCommunity();
    const t = setInterval(() => void fetchCommunity(), 6000);
    return () => clearInterval(t);
  }, [fetchCommunity]);

  const openTrade = async (m: CommunityPerpMarket, side: "LONG" | "SHORT") => {
    const marginUsd = Number(margins[m.id] || "20");
    setBusyId(`${side}:${m.id}`);
    try {
      const res = await authedPost("/api/v2/community/perp/open", {
        marketId: m.id,
        side,
        marginUsd,
        leverage: Math.min(5, m.maxLeverage),
      });
      if (!res.ok) throw new Error(res.error || "Could not open community perp");
      await Promise.all([fetchCommunity(), refreshState()]);
      showToast("ok", `Opened ${side} 5x on ${m.symbol}-PERP ($${marginUsd} margin)`);
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const closePos = async (pos: CommunityPerpPosition) => {
    setBusyId(pos.id);
    try {
      const res = await authedPost<{ payoutUsd?: number }>("/api/v2/community/perp/close", {
        positionId: pos.id,
      });
      if (!res.ok) throw new Error(res.error || "Could not close position");
      await Promise.all([fetchCommunity(), refreshState()]);
      showToast("ok", `Closed ${pos.symbol}-PERP · Payout $${Number(res.payoutUsd || 0).toFixed(2)}`);
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const delistMarket = async (id: string) => {
    setBusyId(`delist:${id}`);
    try {
      const res = await authedPost<{ refundedUsd?: number }>(`/api/v2/community/${id}/delist`, {});
      if (!res.ok) throw new Error(res.error || "Could not delist market");
      await Promise.all([fetchCommunity(), refreshState()]);
      showToast("ok", `Delisted ${id} & refunded $${Number(res.refundedUsd || 0).toFixed(2)} LP bond!`);
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section aria-label="Permissionless Community Token Perpetuals">
      <Card padding="lg" className="space-y-5">
        <CardHeader
          kicker="PERMISSIONLESS ISOLATED POOLS · VERIFIED ORACLES"
          title="Community Token Perpetuals"
          subtitle="List any Pyth-verified or Solana DEX 30m TWAP token as a 10x isolated perp by seeding LP liquidity. Low-activity pools auto-delete and refund 100% of remaining LP."
          action={
            <Button variant="volt" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              List Any Token Perp
            </Button>
          }
        />

        {perps.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)]/40 p-6 text-center space-y-3">
            <p className="text-xs text-[var(--text-secondary)]">
              No community token perps listed yet. Seed a $100+ LP bond on verified tokens like{" "}
              <strong className="font-mono text-[var(--text-primary)]">BONK, WIF, JTO, RAY, RENDER</strong>{" "}
              or any verified SPL mint to launch an isolated perp pool.
            </p>
            <Button variant="secondary" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Create First Community Perp
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {perps.map((m) => (
              <div
                key={m.id}
                style={{
                  background:
                    "radial-gradient(125% 95% at 100% 0%, rgba(232, 255, 0, 0.14) 0%, rgba(17, 17, 19, 0.96) 66%)",
                }}
                className="rounded-xl border border-[var(--border-color)] p-4 space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-[var(--text-primary)]">
                      {m.symbol}-PERP
                    </span>
                    <Badge variant="volt">{m.maxLeverage}x Max</Badge>
                  </div>
                  <Badge variant="default">
                    <ShieldCheck className="h-3 w-3 text-[var(--yes-color)]" />
                    {m.oracleType === "PYTH_HERMES" ? "Pyth" : "DEX TWAP"}
                  </Badge>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-2.5 font-mono text-[11px] tabular-nums">
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)]">Mark</div>
                    <div className="text-[var(--text-primary)]">
                      ${m.markPrice < 0.01 ? m.markPrice.toFixed(6) : m.markPrice.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)]">Pool LP</div>
                    <div className="text-[var(--yes-color)]">${m.remainingLiquidityUsd.toFixed(0)}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-[var(--text-muted)]">Volume</div>
                    <div className="text-[var(--text-primary)]">${m.volumeUsd.toFixed(0)}</div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
                  <Clock className="h-3 w-3" />
                  Auto-deletes &amp; refunds LP if vol &lt; ${m.minVolumeToKeepUsd} after {m.sunsetAfterHours}h
                </div>

                <Input
                  type="number"
                  prefix="$"
                  suffix="USD"
                  mono
                  placeholder="20"
                  value={margins[m.id] ?? ""}
                  onChange={(e) => setMargins((prev) => ({ ...prev, [m.id]: e.target.value }))}
                  error={
                    (margins[m.id] ?? "").trim() !== "" && Number(margins[m.id]) < 5
                      ? "Minimum margin is $5.00 USD"
                      : null
                  }
                  aria-label={`Margin for ${m.symbol}-PERP`}
                />

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="yes"
                    size="sm"
                    fullWidth
                    loading={busyId === `LONG:${m.id}`}
                    onClick={() => void openTrade(m, "LONG")}
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" />
                    Long 5x
                  </Button>
                  <Button
                    variant="no"
                    size="sm"
                    fullWidth
                    loading={busyId === `SHORT:${m.id}`}
                    onClick={() => void openTrade(m, "SHORT")}
                  >
                    <ArrowDownRight className="h-3.5 w-3.5" />
                    Short 5x
                  </Button>
                </div>

                {activeWallet === m.creatorWallet && (
                  <Button
                    variant="secondary"
                    size="sm"
                    fullWidth
                    loading={busyId === `delist:${m.id}`}
                    onClick={() => void delistMarket(m.id)}
                  >
                    <Trash2 className="h-3 w-3" />
                    Delist &amp; Reclaim ${m.remainingLiquidityUsd.toFixed(2)} LP
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}

        {positions.length > 0 && (
          <div className="space-y-2 border-t border-[var(--border-hairline)] pt-4">
            <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
              Your Open Community Perp Positions ({positions.length})
            </div>
            {positions.map((pos) => (
              <div
                key={pos.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs tabular-nums"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {pos.symbol}-PERP
                  </span>
                  <Badge variant={pos.side === "LONG" ? "yes" : "no"}>
                    {pos.side} {pos.leverage}x
                  </Badge>
                  <span className="text-[var(--text-secondary)]">
                    Margin ${pos.marginUsd.toFixed(2)} · Entry $
                    {pos.entryPrice < 0.01 ? pos.entryPrice.toFixed(6) : pos.entryPrice.toFixed(2)}
                  </span>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={busyId === pos.id}
                  onClick={() => void closePos(pos)}
                >
                  Close Position
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <CreateCommunityMarketModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        defaultProductType="PERP"
        onCreated={() => void fetchCommunity()}
      />
    </section>
  );
}
