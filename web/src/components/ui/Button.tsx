"use client";

import React from "react";
import { Loader2 } from "lucide-react";

export type ButtonVariant = "primary" | "volt" | "secondary" | "ghost" | "yes" | "no" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs gap-1.5",
  md: "h-9 px-4 text-[13px] gap-2",
  lg: "h-11 px-5 text-sm gap-2",
};

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--cta-bg)] text-[var(--cta-fg)] hover:bg-[var(--cta-hover)] border border-transparent font-semibold",
  volt: "bg-[#E8FF00] text-[#0A0A0B] hover:bg-[#f2ff4d] border border-[#0A0A0B]/10 font-semibold",
  secondary:
    "bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-color)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] font-medium",
  ghost:
    "bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] border border-transparent font-medium",
  yes: "bg-[var(--yes-color)] text-[#0A0A0B] hover:opacity-90 border border-transparent font-semibold",
  no: "bg-[var(--no-color)] text-[#0A0A0B] hover:opacity-90 border border-transparent font-semibold",
  danger:
    "bg-[var(--no-bg)] text-[var(--no-color)] border border-[var(--no-color)]/30 hover:border-[var(--no-color)]/60 font-medium",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "primary",
    size = "md",
    loading = false,
    fullWidth = false,
    disabled,
    type = "button",
    className = "",
    children,
    ...rest
  },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={[
        "inline-flex items-center justify-center rounded-lg whitespace-nowrap transition-[background-color,border-color,color,transform,opacity] duration-150 ease-out cursor-pointer active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed",
        SIZE_CLASSES[size],
        VARIANT_CLASSES[variant],
        fullWidth ? "w-full" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" strokeWidth={1.8} />}
      {children}
    </button>
  );
});
