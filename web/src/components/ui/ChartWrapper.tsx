"use client";

import React from "react";
import { Card } from "./Card";
import { Badge } from "./Badge";
import { Tabs, TabItem } from "./Tabs";
import { Skeleton } from "./Skeleton";

export interface ChartWrapperProps<T extends string = string> {
  kicker?: string;
  title: React.ReactNode;
  price?: React.ReactNode;
  delta?: string;
  deltaPositive?: boolean;
  timeframes?: TabItem<T>[];
  activeTimeframe?: T;
  onTimeframeChange?: (tf: T) => void;
  headerRight?: React.ReactNode;
  loading?: boolean;
  empty?: boolean;
  emptyMessage?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function ChartWrapper<T extends string = string>({
  kicker,
  title,
  price,
  delta,
  deltaPositive = true,
  timeframes,
  activeTimeframe,
  onTimeframeChange,
  headerRight,
  loading = false,
  empty = false,
  emptyMessage = "No chart data available yet.",
  footer,
  children,
  className = "",
}: ChartWrapperProps<T>) {
  return (
    <Card padding="md" className={["space-y-4", className].filter(Boolean).join(" ")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          {kicker && (
            <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
              {kicker}
            </div>
          )}
          <div className="text-xs font-medium text-[var(--text-secondary)]">{title}</div>
          {price !== undefined && (
            <div className="flex flex-wrap items-baseline gap-2.5 pt-0.5">
              <span className="font-mono text-2xl sm:text-3xl font-medium tracking-[-0.03em] text-[var(--text-primary)] tabular-nums">
                {price}
              </span>
              {delta && <Badge variant={deltaPositive ? "yes" : "no"}>{delta}</Badge>}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {headerRight}
          {timeframes && activeTimeframe && onTimeframeChange && (
            <Tabs
              items={timeframes}
              value={activeTimeframe}
              onChange={onTimeframeChange}
              size="sm"
              ariaLabel="Chart view"
            />
          )}
        </div>
      </div>

      <div className="relative min-h-[190px] w-full">
        {loading ? (
          <Skeleton className="h-[210px] w-full" />
        ) : empty ? (
          <div className="flex h-[210px] items-center justify-center rounded-lg border border-dashed border-[var(--border-color)] text-xs text-[var(--text-muted)]">
            {emptyMessage}
          </div>
        ) : (
          children
        )}
      </div>

      {footer && (
        <div className="border-t border-[var(--border-hairline)] pt-3 text-xs text-[var(--text-secondary)] tabular-nums">
          {footer}
        </div>
      )}
    </Card>
  );
}
