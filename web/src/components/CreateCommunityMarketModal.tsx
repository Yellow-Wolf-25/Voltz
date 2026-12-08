"use client";

import React, { useState } from "react";
import { CheckCircle2, Clock, Plus, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { BACKEND_URL, useVolt } from "@/context/VoltContext";
import { Badge, Button, Input, Modal, Tabs } from "@/components/ui";

const QUICK_VERIFIED_TOKENS = [
  "BONK",
  "WIF",
  "JTO",
  "PYTH",
  "LINK",
  "RENDER",
  "DOGE",
  "SUI",
  "XAU",
  "NVDA",
];

interface VerifiedOraclePreview {
  symbol: string;
  oracleType: "PYTH_HERMES" | "SOLANA_DEX_TWAP";
  feedOrMint: string;
  priceUsd: number;
  confBps: number;
  sourceLabel: string;
  poolLiquidityUsd?: number;
}

export function CreateCommunityMarketModal({
  open,
  onClose,
  defaultProductType = "PREDICTION",
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  defaultProductType?: "PREDICTION" | "PERP";
  onCreated?: () => void;
}) {
  const { authedPost, refreshState, showToast } = useVolt();

  const [productType, setProductType] = useState<"PREDICTION" | "PERP">(defaultProductType);
  const [oracleType, setOracleType] = useState<"PYTH_HERMES" | "SOLANA_DEX_TWAP">("PYTH_HERMES");
  const [symbol, setSymbol] = useState("WIF");
  const [feedOrMint, setFeedOrMint] = useState("");
  const [customTitle, setCustomTitle] = useState("");
  const [strikePriceUsd, setStrikePriceUsd] = useState("");
  const [durationHours, setDurationHours] = useState("24");
  const [maxLeverage, setMaxLeverage] = useState("10");
  const [seedLiquidityUsd, setSeedLiquidityUsd] = useState(
    defaultProductType === "PERP" ? "100" : "50"
  );
  const [sunsetAfterHours, setSunsetAfterHours] = useState("24");

  const [verifiedOracle, setVerifiedOracle] = useState<VerifiedOraclePreview | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleVerify = async (overrideSym?: string) => {
    const targetSym = (overrideSym ?? symbol).trim().toUpperCase();
    if (!targetSym) return;
    setVerifying(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/v2/community/verify-oracle`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: targetSym,
          oracleType,
          feedOrMint: feedOrMint.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Could not verify price feed");
      }
      setVerifiedOracle({
        symbol: json.symbol,
        oracleType: json.oracleType,
        feedOrMint: json.feedOrMint,
        priceUsd: Number(json.priceUsd),
        confBps: Number(json.confBps),
        sourceLabel: json.sourceLabel,
        poolLiquidityUsd: json.poolLiquidityUsd,
      });
      if (!strikePriceUsd) {
        const defaultStrike = Number((Number(json.priceUsd) * 1.05).toPrecision(4));
        setStrikePriceUsd(String(defaultStrike));
      }
      showToast("ok", `Verified ${json.sourceLabel}: $${Number(json.priceUsd).toPrecision(5)}`);
    } catch (err) {
      setVerifiedOracle(null);
      showToast("err", (err as Error).message);
    } finally {
      setVerifying(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await authedPost("/api/v2/community/create", {
        productType,
        symbol: symbol.trim().toUpperCase(),
        oracleType,
        feedOrMint: feedOrMint.trim() || undefined,
        title: customTitle.trim() || undefined,
        strikePriceUsd: strikePriceUsd ? Number(strikePriceUsd) : undefined,
        durationHours: Number(durationHours || 24),
        maxLeverage: Number(maxLeverage || 10),
        seedLiquidityUsd: Number(seedLiquidityUsd),
        sunsetAfterHours: Number(sunsetAfterHours || 24),
        minVolumeToKeepUsd: 50,
      });
      if (!res.ok) throw new Error(res.error || "Could not list market");
      await refreshState();
      onCreated?.();
      showToast(
        "ok",
        productType === "PERP"
          ? `Listed ${symbol.toUpperCase()}-PERP with $${Number(seedLiquidityUsd).toFixed(0)} isolated LP bond!`
          : `Listed ${symbol.toUpperCase()} prediction market with $${Number(seedLiquidityUsd).toFixed(0)} LP bond!`
      );
      onClose();
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const minSeed = productType === "PERP" ? 100 : 50;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Verified Market or Token Perp"
      subtitle="Permissionless listing backed by verified Pyth Hermes or Solana DEX 30m TWAP + auto-sunset LP refund if inactive."
      icon={<Plus className="h-4 w-4 text-[var(--volt-text-accent)]" strokeWidth={2} />}
    >
      <form noValidate onSubmit={handleCreate} className="space-y-4 text-xs">
        <Tabs<"PREDICTION" | "PERP">
          fullWidth
          size="sm"
          ariaLabel="Market product type"
          value={productType}
          onChange={(v) => {
            setProductType(v);
            setSeedLiquidityUsd(v === "PERP" ? "100" : "50");
          }}
          items={[
            { value: "PREDICTION", label: "Prediction Market ($50+ LP)" },
            { value: "PERP", label: "Token Perp 10x ($100+ LP)" },
          ]}
        />

        <Tabs<"PYTH_HERMES" | "SOLANA_DEX_TWAP">
          fullWidth
          size="sm"
          ariaLabel="Verified oracle source"
          value={oracleType}
          onChange={(v) => {
            setOracleType(v);
            setVerifiedOracle(null);
          }}
          items={[
            { value: "PYTH_HERMES", label: "Pyth Hermes Verified Feed" },
            { value: "SOLANA_DEX_TWAP", label: "Solana DEX 30m TWAP (SPL Mint)" },
          ]}
        />

        {/* Quick Verified Token Pills */}
        {oracleType === "PYTH_HERMES" && (
          <div className="space-y-1.5">
            <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
              Verified Pyth Tokens (Click to Select)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_VERIFIED_TOKENS.map((tok) => (
                <button
                  key={tok}
                  type="button"
                  onClick={() => {
                    setSymbol(tok);
                    setStrikePriceUsd("");
                    void handleVerify(tok);
                  }}
                  className={[
                    "rounded-md border px-2 py-1 font-mono text-[11px] font-medium transition-colors cursor-pointer",
                    symbol.toUpperCase() === tok
                      ? "border-[var(--volt-border)] bg-[var(--volt-soft)] text-[var(--volt-text-accent)]"
                      : "border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                  ].join(" ")}
                >
                  {tok}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-4">
            <Input
              label="Token Symbol"
              mono
              value={symbol}
              onChange={(e) => {
                setSymbol(e.target.value.toUpperCase());
                setVerifiedOracle(null);
              }}
              placeholder="WIF"
            />
          </div>
          <div className="sm:col-span-5">
            <Input
              label={oracleType === "PYTH_HERMES" ? "Custom Pyth Feed ID (Optional)" : "Solana SPL Mint Address"}
              mono
              value={feedOrMint}
              onChange={(e) => {
                setFeedOrMint(e.target.value);
                setVerifiedOracle(null);
              }}
              placeholder={oracleType === "PYTH_HERMES" ? "Auto-resolved for verified" : "Base58 SPL Mint..."}
            />
          </div>
          <div className="sm:col-span-3">
            <Button
              type="button"
              variant="secondary"
              size="md"
              fullWidth
              loading={verifying}
              onClick={() => void handleVerify()}
            >
              Verify Feed
            </Button>
          </div>
        </div>

        {verifiedOracle && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--yes-color)]/35 bg-[var(--yes-bg)] px-3 py-2 text-[11px] tabular-nums">
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--yes-color)]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {verifiedOracle.sourceLabel}
            </span>
            <span className="font-mono font-semibold text-[var(--text-primary)]">
              Spot ${verifiedOracle.priceUsd < 0.01 ? verifiedOracle.priceUsd.toFixed(6) : verifiedOracle.priceUsd.toFixed(2)} · ±{verifiedOracle.confBps} bps
            </span>
          </div>
        )}

        {productType === "PREDICTION" ? (
          <div className="space-y-3">
            <Input
              label="Custom Question (Optional)"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder={`Will ${symbol || "TOKEN"} trade above $${strikePriceUsd || "target"} within ${durationHours}h?`}
            />
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Target Strike Price ($)"
                type="number"
                step="any"
                mono
                prefix="$"
                value={strikePriceUsd}
                onChange={(e) => setStrikePriceUsd(e.target.value)}
                placeholder="Auto +5%"
              />
              <Input
                label="Market Window (Hours)"
                type="number"
                min={1}
                max={168}
                mono
                suffix="h"
                value={durationHours}
                onChange={(e) => setDurationHours(e.target.value)}
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Max Leverage (Capped)"
              type="number"
              min={2}
              max={10}
              mono
              suffix="x"
              value={maxLeverage}
              onChange={(e) => setMaxLeverage(e.target.value)}
            />
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 flex flex-col justify-center">
              <span className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Pool Isolation
              </span>
              <span className="mt-0.5 font-medium text-[var(--yes-color)]">
                Zero Bad Debt · 10 bps Fee
              </span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Input
            label={`Seed LP Liquidity (Min $${minSeed})`}
            type="number"
            mono
            prefix="$"
            suffix="USDC"
            value={seedLiquidityUsd}
            onChange={(e) => setSeedLiquidityUsd(e.target.value)}
            error={
              seedLiquidityUsd.trim() === ""
                ? `Enter LP bond (min $${minSeed})`
                : Number(seedLiquidityUsd) < minSeed
                ? `Minimum LP bond is $${minSeed} USDC`
                : null
            }
          />
          <Input
            label="Auto-Delete If Inactive After"
            type="number"
            mono
            suffix="h"
            value={sunsetAfterHours}
            onChange={(e) => setSunsetAfterHours(e.target.value)}
            error={
              sunsetAfterHours.trim() === "" || Number(sunsetAfterHours) < 1 || Number(sunsetAfterHours) > 72
                ? "Enter 1 to 72 hours"
                : null
            }
          />
        </div>

        <div className="flex items-start gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)]/70 p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
          <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--volt-text-accent)]" />
          <span>
            <strong className="text-[var(--text-primary)]">Auto-Sunset Protection:</strong> If total
            volume stays under <strong className="font-mono">$50</strong> after{" "}
            <strong className="font-mono">{sunsetAfterHours}h</strong>, Voltz automatically delists
            this market and refunds <strong className="text-[var(--yes-color)]">100%</strong> of
            your remaining seeded LP bond.
          </span>
        </div>

        <Button
          type="submit"
          variant="volt"
          size="lg"
          fullWidth
          loading={submitting}
          disabled={!symbol.trim() || Number(seedLiquidityUsd) < minSeed}
        >
          <Zap className="h-4 w-4" strokeWidth={2} />
          {submitting
            ? "Verifying & Deploying Pool..."
            : productType === "PERP"
            ? `List ${symbol || "TOKEN"}-PERP & Seed $${Number(seedLiquidityUsd || 0).toFixed(0)} LP`
            : `Launch ${symbol || "TOKEN"} Prediction & Seed $${Number(seedLiquidityUsd || 0).toFixed(0)} LP`}
        </Button>

        <div className="flex flex-wrap items-center justify-center gap-2 text-[10px] text-[var(--text-muted)]">
          <Badge variant="default">
            <ShieldCheck className="h-3 w-3 text-[var(--yes-color)]" /> Verified Oracle Only
          </Badge>
          <Badge variant="default">
            <Sparkles className="h-3 w-3 text-[var(--volt-text-accent)]" /> $0.000000 Conservation Drift
          </Badge>
        </div>
      </form>
    </Modal>
  );
}
