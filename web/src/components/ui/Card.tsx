import React from "react";

export type CardPadding = "none" | "sm" | "md" | "lg";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: CardPadding;
  interactive?: boolean;
}

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: "",
  sm: "p-4",
  md: "p-5",
  lg: "p-6 sm:p-7",
};

export function Card({
  padding = "md",
  interactive = false,
  className = "",
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={[
        "rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]",
        interactive
          ? "transition-colors duration-150 ease-out hover:border-[var(--border-strong)]"
          : "",
        PADDING_CLASSES[padding],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface CardHeaderProps {
  kicker?: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export function CardHeader({
  kicker,
  title,
  subtitle,
  action,
  className = "",
}: CardHeaderProps) {
  return (
    <div
      className={[
        "flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="min-w-0 space-y-1">
        {kicker && (
          <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)] break-words">
            {kicker}
          </div>
        )}
        <h3 className="text-base sm:text-[18px] font-medium tracking-[-0.02em] text-[var(--text-primary)] leading-snug break-words">
          {title}
        </h3>
        {subtitle && (
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed break-words">
            {subtitle}
          </p>
        )}
      </div>
      {action && <div className="shrink-0 max-w-full">{action}</div>}
    </div>
  );
}
