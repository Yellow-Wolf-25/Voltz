"use client";

import React, { useId, useMemo, useState } from "react";

export interface InteractiveChartPoint {
  value: number;
  secondaryValue?: number;
  label?: string;
  subLabel?: string;
  primaryText: string;
  secondaryText?: string;
}

export interface InteractiveChartSvgProps {
  points: InteractiveChartPoint[];
  ariaLabel: string;
  heightClassName?: string;
  /** Primary stroke color (CSS color or var) */
  strokeColor?: string;
  /** Optional secondary comparison line stroke color */
  secondaryStrokeColor?: string;
  /** Optional secondary line dashed style */
  secondaryDashed?: boolean;
  /** Optional fixed Y bounds (e.g. [0, 100] or dynamic auto-zoom) */
  yDomain?: [number, number];
  /** Format right-hand Y-axis tick labels */
  formatYTick: (val: number) => string;
  /** Optional horizontal reference line (e.g., 50 for 50% odds midline) */
  referenceLine?: { value: number; label: string };
  /** Callback when hovered/scrubbed point index changes */
  onHoverIndexChange?: (idx: number | null) => void;
}

export function InteractiveChartSvg({
  points,
  ariaLabel,
  heightClassName = "h-[235px]",
  strokeColor = "var(--volt-text-accent)",
  secondaryStrokeColor = "var(--no-color)",
  secondaryDashed = true,
  yDomain,
  formatYTick,
  referenceLine,
  onHoverIndexChange,
}: InteractiveChartSvgProps) {
  const gradId = useId().replace(/:/g, "");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const safePoints: InteractiveChartPoint[] = useMemo(() => {
    if (points.length >= 2) return points;
    if (points.length === 1) return [points[0], points[0]];
    return [
      { value: 0, primaryText: "0" },
      { value: 0, primaryText: "0" },
    ];
  }, [points]);

  const w = 720;
  const h = 240;
  const padLeft = 14;
  const padRight = 68;
  const padTop = 20;
  const padBottom = 26;
  const plotW = w - padLeft - padRight;
  const plotH = h - padTop - padBottom;

  const { low, high, span } = useMemo(() => {
    if (yDomain) {
      const lo = yDomain[0];
      const hi = Math.max(lo + 1e-6, yDomain[1]);
      return { low: lo, high: hi, span: hi - lo };
    }
    const vals: number[] = [];
    for (const p of safePoints) {
      vals.push(p.value);
      if (typeof p.secondaryValue === "number" && Number.isFinite(p.secondaryValue)) {
        vals.push(p.secondaryValue);
      }
    }
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const rawSpan = maxV - minV;
    const padSpan = Math.max(Math.abs(maxV) * 0.002, rawSpan * 0.16, 0.01);
    const lo = minV - padSpan;
    const hi = maxV + padSpan;
    return { low: lo, high: hi, span: Math.max(1e-6, hi - lo) };
  }, [safePoints, yDomain]);

  const mapped = useMemo(() => {
    const n = Math.max(1, safePoints.length - 1);
    return safePoints.map((pt, idx) => {
      const x = padLeft + (idx / n) * plotW;
      const norm = Math.max(0, Math.min(1, (pt.value - low) / span));
      const y = padTop + (1 - norm) * plotH;
      let ySecondary: number | null = null;
      if (typeof pt.secondaryValue === "number" && Number.isFinite(pt.secondaryValue)) {
        const sNorm = Math.max(0, Math.min(1, (pt.secondaryValue - low) / span));
        ySecondary = padTop + (1 - sNorm) * plotH;
      }
      return { x, y, ySecondary, pt };
    });
  }, [safePoints, plotW, plotH, low, span]);

  const pathD = useMemo(
    () =>
      mapped
        .map((m, i) => `${i === 0 ? "M" : "L"} ${m.x.toFixed(1)} ${m.y.toFixed(1)}`)
        .join(" "),
    [mapped]
  );

  const areaD = useMemo(() => {
    if (mapped.length < 2) return "";
    return `${pathD} L ${mapped[mapped.length - 1].x.toFixed(1)} ${(h - padBottom).toFixed(
      1
    )} L ${mapped[0].x.toFixed(1)} ${(h - padBottom).toFixed(1)} Z`;
  }, [pathD, mapped]);

  const secondaryPathD = useMemo(() => {
    const hasSec = mapped.some((m) => m.ySecondary !== null);
    if (!hasSec) return "";
    return mapped
      .map(
        (m, i) =>
          `${i === 0 ? "M" : "L"} ${m.x.toFixed(1)} ${(m.ySecondary ?? m.y).toFixed(1)}`
      )
      .join(" ");
  }, [mapped]);

  const gridLevels = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
    y: padTop + t * plotH,
    value: high - t * span,
  }));

  const refY = useMemo(() => {
    if (!referenceLine) return null;
    if (referenceLine.value < low || referenceLine.value > high) return null;
    const norm = (referenceLine.value - low) / span;
    return padTop + (1 - norm) * plotH;
  }, [referenceLine, low, high, span]);

  const handlePointerUpdate = (clientX: number, el: SVGSVGElement) => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const leftPx = (padLeft / w) * rect.width;
    const plotPx = (plotW / w) * rect.width;
    const rel = (clientX - rect.left - leftPx) / Math.max(1, plotPx);
    const clamped = Math.max(0, Math.min(1, rel));
    const idx = Math.round(clamped * (mapped.length - 1));
    setHoverIdx(idx);
    onHoverIndexChange?.(idx);
  };

  const clearHover = () => {
    setHoverIdx(null);
    onHoverIndexChange?.(null);
  };

  const active = hoverIdx !== null ? mapped[hoverIdx] ?? null : null;
  const last = mapped[mapped.length - 1];
  const midIdx = Math.floor(mapped.length / 2);

  // Floating tooltip pill geometry
  const tooltipW = 192;
  const tooltipH = active?.pt.secondaryText || active?.pt.subLabel ? 50 : 34;
  const tooltipX = active
    ? active.x > padLeft + plotW * 0.62
      ? Math.max(padLeft + 4, active.x - tooltipW - 12)
      : Math.min(w - padRight - tooltipW - 4, active.x + 12)
    : 0;
  const tooltipY = active
    ? Math.max(padTop + 2, Math.min(h - padBottom - tooltipH - 4, active.y - tooltipH / 2))
    : 0;

  return (
    <svg
      role="img"
      aria-label={ariaLabel}
      viewBox={`0 0 ${w} ${h}`}
      style={{ touchAction: "none" }}
      className={`${heightClassName} w-full cursor-crosshair select-none overflow-visible`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        handlePointerUpdate(e.clientX, e.currentTarget);
      }}
      onPointerMove={(e) => {
        handlePointerUpdate(e.clientX, e.currentTarget);
      }}
      onPointerUp={(e) => {
        if (e.pointerType !== "mouse") {
          clearHover();
        }
      }}
      onPointerCancel={clearHover}
      onPointerLeave={clearHover}
    >
      <defs>
        <linearGradient id={`grad-${gradId}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.24" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
        </linearGradient>
      </defs>

      {/* Horizontal Gridlines & Right-Side Y-Axis Labels */}
      {gridLevels.map((g, idx) => (
        <g key={idx}>
          <line
            x1={padLeft}
            y1={g.y}
            x2={w - padRight}
            y2={g.y}
            stroke="var(--border-hairline)"
            strokeWidth="1"
          />
          <text
            x={w - padRight + 8}
            y={g.y + 3.5}
            fill="var(--text-secondary)"
            fontSize="10.5"
            fontFamily="var(--font-mono)"
          >
            {formatYTick(g.value)}
          </text>
        </g>
      ))}

      {/* Optional Reference Midline (e.g. 50% Odds) */}
      {refY !== null && referenceLine && (
        <g>
          <line
            x1={padLeft}
            y1={refY}
            x2={w - padRight}
            y2={refY}
            stroke="var(--border-strong)"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          <text
            x={padLeft + 4}
            y={refY - 5}
            fill="var(--text-muted)"
            fontSize="9.5"
            fontFamily="var(--font-mono)"
          >
            {referenceLine.label}
          </text>
        </g>
      )}

      {/* Subtle Area Gradient Fill */}
      {areaD && <path d={areaD} fill={`url(#grad-${gradId})`} />}

      {/* Optional Secondary Comparison Line */}
      {secondaryPathD && (
        <path
          d={secondaryPathD}
          fill="none"
          stroke={secondaryStrokeColor}
          strokeWidth="2.1"
          strokeDasharray={secondaryDashed ? "5 4" : undefined}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {/* Primary High-Contrast Vector Line + Halo */}
      <path
        d={pathD}
        fill="none"
        stroke={strokeColor}
        strokeWidth="6"
        strokeOpacity="0.14"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={pathD}
        fill="none"
        stroke={strokeColor}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Live Endpoint Indicator */}
      {last && !active && (
        <g>
          <circle cx={last.x} cy={last.y} r="7.5" fill={strokeColor} opacity="0.22" />
          <circle
            cx={last.x}
            cy={last.y}
            r="3.8"
            fill={strokeColor}
            stroke="var(--bg-surface)"
            strokeWidth="1.8"
          />
        </g>
      )}

      {/* Bottom X-Axis Labels */}
      {mapped[0]?.pt.label && (
        <text
          x={padLeft}
          y={h - 6}
          fill="var(--text-muted)"
          fontSize="10"
          fontFamily="var(--font-mono)"
        >
          {mapped[0].pt.label}
        </text>
      )}
      {mapped[midIdx]?.pt.label && (
        <text
          x={mapped[midIdx].x}
          y={h - 6}
          textAnchor="middle"
          fill="var(--text-muted)"
          fontSize="10"
          fontFamily="var(--font-mono)"
        >
          {mapped[midIdx].pt.label}
        </text>
      )}
      {last?.pt.label && (
        <text
          x={w - padRight}
          y={h - 6}
          textAnchor="end"
          fill="var(--text-muted)"
          fontSize="10"
          fontFamily="var(--font-mono)"
        >
          {last.pt.label}
        </text>
      )}

      {/* Active Scrubbing Crosshair + Floating Readout Pill */}
      {active && (
        <g>
          <line
            x1={active.x}
            y1={padTop}
            x2={active.x}
            y2={h - padBottom}
            stroke="var(--border-strong)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <line
            x1={padLeft}
            y1={active.y}
            x2={w - padRight}
            y2={active.y}
            stroke="var(--border-strong)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          {active.ySecondary !== null && (
            <circle
              cx={active.x}
              cy={active.ySecondary}
              r="4.2"
              fill={secondaryStrokeColor}
              stroke="var(--bg-surface)"
              strokeWidth="1.8"
            />
          )}
          <circle cx={active.x} cy={active.y} r="9" fill={strokeColor} opacity="0.24" />
          <circle
            cx={active.x}
            cy={active.y}
            r="4.6"
            fill={strokeColor}
            stroke="var(--bg-surface)"
            strokeWidth="2"
          />

          {/* Floating Tooltip Pill */}
          <g transform={`translate(${tooltipX.toFixed(1)}, ${tooltipY.toFixed(1)})`}>
            <rect
              width={tooltipW}
              height={tooltipH}
              rx="8"
              fill="var(--bg-surface)"
              stroke="var(--border-strong)"
              strokeWidth="1"
            />
            <text
              x="10"
              y="18"
              fill="var(--text-primary)"
              fontSize="11"
              fontWeight="600"
              fontFamily="var(--font-mono)"
            >
              {active.pt.primaryText}
            </text>
            {(active.pt.secondaryText || active.pt.subLabel) && (
              <text
                x="10"
                y="36"
                fill="var(--text-secondary)"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {active.pt.secondaryText || active.pt.subLabel}
              </text>
            )}
          </g>
        </g>
      )}
    </svg>
  );
}
