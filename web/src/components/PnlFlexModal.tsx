"use client";

import React, { useCallback, useState } from "react";
import { Check, Copy, Download, Share2, Sparkles } from "lucide-react";
import { useVolt } from "@/context/VoltContext";
import { Badge, Button, Modal } from "@/components/ui";

export interface FlexCardPayload {
  title: string;
  subtitle?: string;
  badgeText: string;
  side?: "YES" | "NO" | "LONG" | "SHORT" | "COMBO" | "LP";
  headlineValue: string;
  headlinePositive?: boolean;
  subMetricLeftLabel: string;
  subMetricLeftValue: string;
  subMetricRightLabel: string;
  subMetricRightValue: string;
  referralCode?: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function truncateText(text: string, maxLen: number): string {
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

export function PnlFlexModal({
  open,
  onClose,
  data,
}: {
  open: boolean;
  onClose: () => void;
  data: FlexCardPayload | null;
}) {
  const { state, showToast } = useVolt();
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const inviteCode =
    data?.referralCode || state.user?.account.ownReferralCode || "VOLTZ";

  const positive = data?.headlinePositive ?? true;

  const sideAccentHex = (() => {
    if (!data?.side) return "#E8FF00";
    if (data.side === "YES" || data.side === "LONG") return "#34D399";
    if (data.side === "NO" || data.side === "SHORT") return "#F87171";
    return "#E8FF00";
  })();

  const handleDownloadPng = useCallback(() => {
    if (!data) return;
    setDownloading(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 675;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas context unavailable");

      // 1. Deep Obsidian Base (#0A0A0B)
      ctx.fillStyle = "#0A0A0B";
      ctx.fillRect(0, 0, 1200, 675);

      // 2. Subtle Atmospheric Radial Glows (#E8FF00 & Sage)
      const voltGlow = ctx.createRadialGradient(1020, 110, 20, 1020, 110, 520);
      voltGlow.addColorStop(0, "rgba(232, 255, 0, 0.14)");
      voltGlow.addColorStop(1, "rgba(232, 255, 0, 0)");
      ctx.fillStyle = voltGlow;
      ctx.fillRect(0, 0, 1200, 675);

      const accentGlow = ctx.createRadialGradient(180, 560, 20, 180, 560, 480);
      accentGlow.addColorStop(
        0,
        positive ? "rgba(52, 211, 153, 0.12)" : "rgba(248, 113, 113, 0.12)"
      );
      accentGlow.addColorStop(1, "rgba(10, 10, 11, 0)");
      ctx.fillStyle = accentGlow;
      ctx.fillRect(0, 0, 1200, 675);

      // 3. Subtle Halftone Dot Grid
      ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
      for (let x = 48; x < 1160; x += 28) {
        for (let y = 48; y < 635; y += 28) {
          ctx.beginPath();
          ctx.arc(x, y, 1, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 4. Architectural Frame (1px Hairline)
      drawRoundedRect(ctx, 36, 36, 1128, 603, 24);
      ctx.fillStyle = "rgba(17, 17, 19, 0.78)";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
      ctx.stroke();

      // Top Header: VOLTZ. + Circular #E8FF00 Dot
      ctx.font = "700 34px Inter, system-ui, sans-serif";
      ctx.fillStyle = "#F5F3EC";
      ctx.fillText("VOLTZ", 84, 106);
      const wordWidth = ctx.measureText("VOLTZ").width;
      ctx.beginPath();
      ctx.arc(84 + wordWidth + 10, 97, 6, 0, Math.PI * 2);
      ctx.fillStyle = "#E8FF00";
      ctx.fill();

      ctx.font = "500 15px 'JetBrains Mono', monospace";
      ctx.fillStyle = "#8E8E93";
      ctx.fillText("SOLANA PREDICTION MARKETS & PERPS", 84, 134);

      // Top-Right Badge Pill
      const badgeLabel = data.badgeText.toUpperCase();
      ctx.font = "700 16px 'JetBrains Mono', monospace";
      const badgeW = ctx.measureText(badgeLabel).width + 36;
      const badgeX = 1116 - badgeW;
      drawRoundedRect(ctx, badgeX, 76, badgeW, 38, 19);
      ctx.fillStyle = "rgba(232, 255, 0, 0.12)";
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(232, 255, 0, 0.42)";
      ctx.stroke();
      ctx.fillStyle = "#E8FF00";
      ctx.fillText(badgeLabel, badgeX + 18, 101);

      // Market / Position Title & Subtitle
      ctx.font = "600 30px Inter, system-ui, sans-serif";
      ctx.fillStyle = "#F5F3EC";
      ctx.fillText(truncateText(data.title, 54), 84, 212);

      if (data.subtitle) {
        ctx.font = "400 19px Inter, system-ui, sans-serif";
        ctx.fillStyle = "#8E8E93";
        ctx.fillText(truncateText(data.subtitle, 72), 84, 246);
      }

      // Giant Tabular Headline Value (ROI / PnL / Multiplier)
      ctx.font = "700 96px 'JetBrains Mono', monospace";
      ctx.fillStyle =
        data.side === "COMBO"
          ? "#E8FF00"
          : positive
          ? "#34D399"
          : "#F87171";
      ctx.fillText(truncateText(data.headlineValue, 18), 84, 368);

      // Accent Side Bar next to Sub-Metrics
      drawRoundedRect(ctx, 84, 412, 504, 108, 16);
      ctx.fillStyle = "#161619";
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
      ctx.stroke();

      drawRoundedRect(ctx, 612, 412, 504, 108, 16);
      ctx.fillStyle = "#161619";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
      ctx.stroke();

      // Left Sub-Metric
      ctx.font = "500 14px Inter, system-ui, sans-serif";
      ctx.fillStyle = "#8E8E93";
      ctx.fillText(data.subMetricLeftLabel.toUpperCase(), 112, 448);
      ctx.font = "600 28px 'JetBrains Mono', monospace";
      ctx.fillStyle = "#F5F3EC";
      ctx.fillText(truncateText(data.subMetricLeftValue, 24), 112, 492);

      // Right Sub-Metric
      ctx.font = "500 14px Inter, system-ui, sans-serif";
      ctx.fillStyle = "#8E8E93";
      ctx.fillText(data.subMetricRightLabel.toUpperCase(), 640, 448);
      ctx.font = "600 28px 'JetBrains Mono', monospace";
      ctx.fillStyle = sideAccentHex;
      ctx.fillText(truncateText(data.subMetricRightValue, 24), 640, 492);

      // Bottom Hairline Footer + 10% Fee Discount Code
      ctx.beginPath();
      ctx.moveTo(84, 554);
      ctx.lineTo(1116, 554);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = "500 16px Inter, system-ui, sans-serif";
      ctx.fillStyle = "#8E8E93";
      ctx.fillText(
        "Zero-Liquidation Prediction Markets · 50x Perps · Verifiable 2h Merkle Proofs",
        84,
        596
      );

      const codeText = `10% FEE DISCOUNT CODE: ${inviteCode}`;
      ctx.font = "700 16px 'JetBrains Mono', monospace";
      const codeBoxW = ctx.measureText(codeText).width + 36;
      const codeBoxX = 1116 - codeBoxW;
      drawRoundedRect(ctx, codeBoxX, 570, codeBoxW, 40, 10);
      ctx.fillStyle = "#E8FF00";
      ctx.fill();
      ctx.fillStyle = "#0A0A0B";
      ctx.fillText(codeText, codeBoxX + 18, 596);

      const dataUrl = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.download = `voltz-flex-${Date.now()}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showToast("ok", "Downloaded 1200×675 Voltz Flex PNG card.");
    } catch (err) {
      showToast("err", (err as Error).message || "Could not generate PNG");
    } finally {
      setDownloading(false);
    }
  }, [data, inviteCode, positive, showToast, sideAccentHex]);

  const getShareUrl = () => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://voltz.app";
    return `${origin}/markets?ref=${encodeURIComponent(inviteCode)}`;
  };

  const handleCopyInvite = async () => {
    const url = getShareUrl();
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      showToast("ok", `Copied Voltz invite link (${inviteCode}) — 10% fee discount!`);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast("err", "Clipboard access unavailable");
    }
  };

  const handleShareOnX = () => {
    if (!data) return;
    const url = getShareUrl();
    const tweetText = `${data.headlineValue} on ${data.title} (${data.badgeText}) via VOLTZ. ⚡\n\nZero-liquidation Solana prediction markets & 50x perps.\n10% fee discount code: ${inviteCode}\n${url}`;
    const intentUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(tweetText)}`;
    window.open(intentUrl, "_blank", "noopener,noreferrer");
  };

  const badgeVariant = (() => {
    if (!data?.side) return "volt" as const;
    if (data.side === "YES" || data.side === "LONG") return "yes" as const;
    if (data.side === "NO" || data.side === "SHORT") return "no" as const;
    return "volt" as const;
  })();

  return (
    <Modal
      open={open && Boolean(data)}
      onClose={onClose}
      size="lg"
      title="Share Voltz Flex Card"
      subtitle="Export a crisp 1200×675 PNG or share directly with your 10% fee discount code."
      icon={<Sparkles className="h-4 w-4 text-[var(--volt-text-accent)]" strokeWidth={1.6} />}
    >
      {data && (
        <div className="space-y-4">
          {/* Obsidian + Ivory + #E8FF00 Visual Preview Card */}
          <div
            className="relative overflow-hidden rounded-xl border border-[rgba(255,255,255,0.14)] p-5 sm:p-6 shadow-[0_20px_50px_rgba(0,0,0,0.6)]"
            style={{
              backgroundColor: "#0A0A0B",
              color: "#F5F3EC",
              backgroundImage:
                "radial-gradient(circle at 88% 14%, rgba(232,255,0,0.14), transparent 48%), radial-gradient(circle at 12% 88%, rgba(52,211,153,0.10), transparent 45%)",
            }}
          >
            {/* Top Brand Bar */}
            <div className="flex items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1.5">
                <span className="text-base font-bold tracking-[-0.03em] text-[#F5F3EC]">
                  VOLTZ
                </span>
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-[#E8FF00]"
                />
                <span className="ml-1.5 hidden sm:inline font-mono text-[10px] uppercase tracking-[0.12em] text-[#8E8E93]">
                  Solana Devnet
                </span>
              </div>
              <Badge variant={badgeVariant}>{data.badgeText}</Badge>
            </div>

            {/* Position Title & Subtitle */}
            <div className="mt-4 space-y-0.5">
              <div className="text-sm sm:text-base font-medium text-[#F5F3EC] leading-snug">
                {data.title}
              </div>
              {data.subtitle && (
                <div className="text-xs text-[#8E8E93]">{data.subtitle}</div>
              )}
            </div>

            {/* Big Tabular Headline Stat */}
            <div
              className="mt-4 font-mono text-3xl sm:text-4xl font-bold tracking-[-0.03em] tabular-nums"
              style={{
                color:
                  data.side === "COMBO"
                    ? "#E8FF00"
                    : positive
                    ? "#34D399"
                    : "#F87171",
              }}
            >
              {data.headlineValue}
            </div>

            {/* Sub-Metrics Pair */}
            <div className="mt-4 grid grid-cols-2 gap-2.5 font-mono tabular-nums">
              <div className="rounded-lg border border-[rgba(255,255,255,0.09)] bg-[#161619] p-3">
                <div className="font-sans text-[10px] uppercase tracking-[0.08em] text-[#8E8E93]">
                  {data.subMetricLeftLabel}
                </div>
                <div className="mt-1 text-xs sm:text-sm font-semibold text-[#F5F3EC]">
                  {data.subMetricLeftValue}
                </div>
              </div>
              <div className="rounded-lg border border-[rgba(255,255,255,0.09)] bg-[#161619] p-3">
                <div className="font-sans text-[10px] uppercase tracking-[0.08em] text-[#8E8E93]">
                  {data.subMetricRightLabel}
                </div>
                <div
                  className="mt-1 text-xs sm:text-sm font-semibold"
                  style={{ color: sideAccentHex }}
                >
                  {data.subMetricRightValue}
                </div>
              </div>
            </div>

            {/* Footer Discount Strip */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(255,255,255,0.08)] pt-3">
              <span className="text-[11px] text-[#8E8E93]">
                Zero-Liq Events · 50x Perps · 2h Merkle Proofs
              </span>
              <span className="inline-flex items-center rounded-md bg-[#E8FF00] px-2.5 py-1 font-mono text-[11px] font-bold text-[#0A0A0B]">
                10% FEE DISCOUNT CODE: {inviteCode}
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <Button
              variant="volt"
              size="md"
              fullWidth
              loading={downloading}
              onClick={handleDownloadPng}
            >
              <Download className="h-4 w-4" strokeWidth={1.8} />
              Download PNG
            </Button>

            <Button
              variant="primary"
              size="md"
              fullWidth
              onClick={handleShareOnX}
            >
              <Share2 className="h-4 w-4" strokeWidth={1.8} />
              Share on X
            </Button>

            <Button
              variant="secondary"
              size="md"
              fullWidth
              onClick={() => void handleCopyInvite()}
            >
              {copied ? (
                <Check className="h-4 w-4 text-[var(--yes-color)]" strokeWidth={1.8} />
              ) : (
                <Copy className="h-4 w-4" strokeWidth={1.8} />
              )}
              {copied ? "Copied Link" : "Copy Invite Link"}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
