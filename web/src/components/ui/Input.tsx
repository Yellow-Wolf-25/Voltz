"use client";

import React, { useId } from "react";

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "prefix"> {
  label?: string;
  labelRight?: React.ReactNode;
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
  error?: string | null;
  hint?: string;
  mono?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    id,
    label,
    labelRight,
    prefix,
    suffix,
    error,
    hint,
    mono = false,
    className = "",
    type,
    onChange,
    min: _min,
    max: _max,
    step: _step,
    ...rest
  },
  ref
) {
  const autoId = useId();
  const inputId = id || autoId;
  const errorId = `${inputId}-error`;
  const isNumeric = type === "number";

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isNumeric) {
      onChange?.(e);
      return;
    }
    const raw = e.target.value;
    // Allow clearing the input completely, commas -> dots, strip $, spaces
    const normalized = raw.replace(/,/g, ".").replace(/[\s$]/g, "");
    if (normalized === "" || /^\d*\.?\d*$/.test(normalized)) {
      if (normalized !== raw) {
        const synthetic = {
          ...e,
          target: { ...e.target, value: normalized },
          currentTarget: { ...e.currentTarget, value: normalized },
        } as React.ChangeEvent<HTMLInputElement>;
        onChange?.(synthetic);
      } else {
        onChange?.(e);
      }
    }
  };

  return (
    <div className="space-y-1.5">
      {(label || labelRight) && (
        <div className="flex items-center justify-between gap-2 text-xs">
          {label ? (
            <label htmlFor={inputId} className="font-medium text-[var(--text-secondary)]">
              {label}
            </label>
          ) : (
            <span />
          )}
          {labelRight && <div className="text-[var(--text-muted)] tabular-nums">{labelRight}</div>}
        </div>
      )}

      <div
        className={[
          "flex items-center rounded-lg bg-[var(--bg-elevated)] border transition-colors duration-150 focus-within:border-[var(--border-strong)]",
          error ? "border-[var(--no-color)]" : "border-[var(--border-color)]",
        ].join(" ")}
      >
        {prefix && (
          <span className="pl-3 text-xs font-medium text-[var(--text-muted)] select-none shrink-0">
            {prefix}
          </span>
        )}
        <input
          ref={ref}
          id={inputId}
          type={isNumeric ? "text" : type}
          inputMode={isNumeric ? "decimal" : rest.inputMode}
          autoComplete={isNumeric ? "off" : rest.autoComplete}
          spellCheck={isNumeric ? false : rest.spellCheck}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={handleInputChange}
          className={[
            "w-full min-w-0 bg-transparent px-3 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none",
            mono ? "font-mono tabular-nums" : "",
            className,
          ]
            .filter(Boolean)
            .join(" ")}
          {...rest}
        />
        {suffix && (
          <span className="pr-3 text-xs font-medium text-[var(--text-muted)] select-none shrink-0">
            {suffix}
          </span>
        )}
      </div>

      {error ? (
        <p id={errorId} role="alert" className="text-xs font-medium text-[var(--no-color)] leading-snug">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-[var(--text-muted)]">{hint}</p>
      ) : null}
    </div>
  );
});
