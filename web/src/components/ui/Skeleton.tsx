import React from "react";

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  className?: string;
}

export function Skeleton({ className = "", ...rest }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={["volt-skeleton", className].filter(Boolean).join(" ")}
      {...rest}
    />
  );
}

export function SkeletonCard({ lines = 3, className = "" }: { lines?: number; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={[
        "rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] p-5 space-y-3",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="flex items-center justify-between">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-4 w-14" />
      </div>
      <Skeleton className="h-6 w-2/3" />
      {Array.from({ length: Math.max(1, lines - 1) }).map((_, i) => (
        <Skeleton key={i} className={i === lines - 2 ? "h-3.5 w-1/2" : "h-3.5 w-full"} />
      ))}
    </div>
  );
}

export function SkeletonTable({
  rows = 4,
  cols = 5,
}: {
  rows?: number;
  cols?: number;
}) {
  return (
    <div
      aria-hidden="true"
      className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] overflow-hidden"
    >
      <div className="border-b border-[var(--border-hairline)] px-4 py-3 grid gap-4" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {Array.from({ length: cols }).map((_, i) => (
          <Skeleton key={i} className="h-3 w-16" />
        ))}
      </div>
      <div className="divide-y divide-[var(--border-hairline)]">
        {Array.from({ length: rows }).map((_, r) => (
          <div
            key={r}
            className="px-4 py-3.5 grid gap-4"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: cols }).map((_, c) => (
              <Skeleton key={c} className="h-4 w-4/5" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
