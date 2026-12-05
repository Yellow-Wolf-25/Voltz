import React from "react";

export type BadgeVariant = "default" | "volt" | "yes" | "no" | "warn" | "sage" | "ivory";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  dot?: boolean;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  default:
    "bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-color)]",
  volt: "bg-[var(--volt-soft)] text-[var(--volt-text-accent)] border border-[var(--volt-border)]",
  yes: "bg-[var(--yes-bg)] text-[var(--yes-color)] border border-[var(--yes-color)]/25",
  no: "bg-[var(--no-bg)] text-[var(--no-color)] border border-[var(--no-color)]/25",
  warn: "bg-[var(--warn-bg)] text-[var(--warn-color)] border border-[var(--warn-color)]/25",
  sage: "bg-[var(--accent-sage)]/12 text-[var(--accent-sage)] border border-[var(--accent-sage)]/25",
  ivory: "bg-[var(--cta-bg)] text-[var(--cta-fg)] border border-transparent",
};

const DOT_CLASSES: Record<BadgeVariant, string> = {
  default: "bg-[var(--text-muted)]",
  volt: "bg-[var(--brand-dot)]",
  yes: "bg-[var(--yes-color)]",
  no: "bg-[var(--no-color)]",
  warn: "bg-[var(--warn-color)]",
  sage: "bg-[var(--accent-sage)]",
  ivory: "bg-[var(--brand-dot)]",
};

export function Badge({
  variant = "default",
  dot = false,
  className = "",
  children,
  ...rest
}: BadgeProps) {
  return (
    <span
      className={[
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium tracking-[0.02em] tabular-nums whitespace-nowrap",
        VARIANT_CLASSES[variant],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {dot && (
        <span
          aria-hidden="true"
          className={["h-1.5 w-1.5 rounded-full shrink-0", DOT_CLASSES[variant]].join(" ")}
        />
      )}
      {children}
    </span>
  );
}
