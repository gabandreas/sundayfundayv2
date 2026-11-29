"use client";

import React from "react";

export interface ErpRangeSliderProps {
  id?: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (value: number) => void;
  tone?: "accent" | "caution" | "negative";
  minLabel?: string;
  maxLabel?: string;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

const TONE_VAR: Record<NonNullable<ErpRangeSliderProps["tone"]>, string> = {
  accent: "var(--erp-accent)",
  caution: "var(--erp-caution)",
  negative: "var(--erp-negative)",
};

/**
 * Custom precision range slider with recessed rail, GPU-smooth filled progress bar,
 * zero-center tick when spanning negative-to-positive ranges, and tactile circular thumb.
 */
export function ErpRangeSlider({
  id,
  min,
  max,
  step = 1,
  value,
  onChange,
  tone = "accent",
  minLabel,
  maxLabel,
  disabled = false,
  ariaLabel,
  className = "",
}: ErpRangeSliderProps) {
  const span = Math.max(1e-9, max - min);
  const clampedValue = Math.max(min, Math.min(max, value));
  const pct = Math.max(0, Math.min(100, ((clampedValue - min) / span) * 100));
  const showZeroMark = min < 0 && max > 0;
  const zeroPct = showZeroMark ? ((0 - min) / span) * 100 : 0;
  const toneColor = TONE_VAR[tone];

  return (
    <div className={`space-y-1 ${disabled ? "opacity-55 pointer-events-none" : ""} ${className}`}>
      <div className="relative flex items-center h-7 select-none">
        {/* Recessed Track + Filled Progress */}
        <div
          aria-hidden="true"
          className="pointer-events-none relative w-full h-1.5 rounded-full bg-surface-active overflow-hidden border border-border-subtle/70"
        >
          <div
            className="h-full rounded-full transition-[width] duration-75"
            style={{ width: `${pct}%`, backgroundColor: toneColor }}
          />
          {showZeroMark && (
            <div
              className="absolute top-0 bottom-0 w-px bg-text-tertiary/60"
              style={{ left: `${zeroPct}%` }}
            />
          )}
        </div>

        {/* Accessible Range Input overlaid cleanly over visual rail */}
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={clampedValue}
          disabled={disabled}
          aria-label={ariaLabel}
          onChange={(e) => onChange(Number(e.target.value))}
          className="erp-range-input absolute inset-0 w-full h-7 m-0"
          style={{ "--slider-accent": toneColor } as React.CSSProperties}
        />
      </div>

      {(minLabel || maxLabel) && (
        <div className="flex items-center justify-between text-[10px] font-sans text-text-tertiary tabular-nums">
          <span>{minLabel ?? ""}</span>
          <span>{maxLabel ?? ""}</span>
        </div>
      )}
    </div>
  );
}
