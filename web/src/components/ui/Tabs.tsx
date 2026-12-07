"use client";

import React from "react";

export interface TabItem<T extends string = string> {
  value: T;
  label: React.ReactNode;
  badge?: React.ReactNode;
  disabled?: boolean;
}

export interface TabsProps<T extends string = string> {
  items: TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  variant?: "pill" | "underline";
  size?: "sm" | "md";
  ariaLabel?: string;
  className?: string;
  fullWidth?: boolean;
}

export function Tabs<T extends string = string>({
  items,
  value,
  onChange,
  variant = "pill",
  size = "md",
  ariaLabel = "Tabs",
  className = "",
  fullWidth = false,
}: TabsProps<T>) {
  if (variant === "underline") {
    return (
      <div
        role="tablist"
        aria-label={ariaLabel}
        className={[
          "flex items-center gap-5 border-b border-[var(--border-hairline)] overflow-x-auto",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {items.map((item) => {
          const active = item.value === value;
          return (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={item.disabled}
              onClick={() => onChange(item.value)}
              className={[
                "relative inline-flex items-center gap-1.5 whitespace-nowrap pb-2.5 font-medium transition-colors duration-150 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
                size === "sm" ? "text-xs" : "text-[13px]",
                active
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              {item.label}
              {item.badge}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[var(--volt-text-accent)]"
                />
              )}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={[
        "inline-flex max-w-full flex-wrap sm:flex-nowrap items-center gap-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-color)] p-1",
        fullWidth ? "w-full" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {items.map((item) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={item.disabled}
            onClick={() => onChange(item.value)}
            className={[
              "inline-flex items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
              fullWidth ? "flex-1" : "",
              size === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-[13px]",
              active
                ? "bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-color)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent",
            ].join(" ")}
          >
            {item.label}
            {item.badge}
          </button>
        );
      })}
    </div>
  );
}
