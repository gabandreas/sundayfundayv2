"use client";

import React, { useState } from "react";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { formatRupiah } from "@/lib/utils";

export interface DotMatrixPoint {
  label: string;
  value: number;
  secondaryValue?: number;
}

interface DotMatrixChartProps {
  title: string;
  legendLabel: string;
  secondaryLegendLabel?: string;
  points: DotMatrixPoint[];
  maxValue?: number;
  rows?: number;
  heightClass?: string;
  onPointFormat?: (value: number) => string;
}

export function DotMatrixChart({
  title,
  legendLabel,
  secondaryLegendLabel,
  points,
  maxValue,
  rows = 10,
  onPointFormat,
}: DotMatrixChartProps) {
  const { isAmountsMasked } = usePrivacyMask();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const computedMax = Math.max(
    1,
    maxValue ?? 0,
    ...points.map((p) => Math.max(p.value, p.secondaryValue ?? 0)),
  );

  const fmt = (n: number) =>
    onPointFormat ? onPointFormat(n) : formatRupiah(n, isAmountsMasked);

  const activeIdx =
    hoverIdx !== null && hoverIdx >= 0 && hoverIdx < points.length
      ? hoverIdx
      : points.length - 1;
  const activePoint = points[activeIdx];

  const yTopLabel = fmt(computedMax);
  const yMidLabel = fmt(Math.round(computedMax * 0.5));
  const yZeroLabel = fmt(0);

  return (
    <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-sans font-semibold text-text-primary">{title}</div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-sans text-text-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-accent inline-block" />
            <span>{legendLabel}</span>
          </span>
          {secondaryLegendLabel && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px] border border-text-tertiary bg-transparent inline-block" />
              <span>{secondaryLegendLabel}</span>
            </span>
          )}
          {activePoint && (
            <span className="font-mono tabular-nums text-text-primary border-l border-border-subtle pl-3">
              {activePoint.label}: {fmt(activePoint.value)}
            </span>
          )}
        </div>
      </div>

      {points.length === 0 ? (
        <div className="py-8 text-center text-xs font-sans text-text-tertiary">
          No points to plot.
        </div>
      ) : (
        <div className="flex items-stretch gap-3">
          <div className="flex flex-col justify-between text-right text-[10px] font-mono tabular-nums text-text-tertiary py-0.5 shrink-0 select-none">
            <span>{yTopLabel}</span>
            <span>{yMidLabel}</span>
            <span>{yZeroLabel}</span>
          </div>

          <div className="flex-1 min-w-0">
            <div
              className="grid gap-1 items-end"
              style={{
                gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))`,
              }}
              onMouseLeave={() => setHoverIdx(null)}
            >
              {points.map((pt, colIdx) => {
                const filledDots = Math.max(
                  0,
                  Math.min(rows, Math.round((pt.value / computedMax) * rows)),
                );
                const secDots =
                  pt.secondaryValue !== undefined
                    ? Math.max(
                        0,
                        Math.min(rows, Math.round((pt.secondaryValue / computedMax) * rows)),
                      )
                    : null;
                const isHovered = hoverIdx === colIdx;
                return (
                  <button
                    key={`${pt.label}-${colIdx}`}
                    type="button"
                    data-compact="true"
                    onMouseEnter={() => setHoverIdx(colIdx)}
                    onFocus={() => setHoverIdx(colIdx)}
                    aria-label={`${pt.label}: ${fmt(pt.value)}`}
                    className={`flex flex-col-reverse gap-[3px] p-0.5 rounded cursor-pointer transition-colors ${
                      isHovered ? "bg-surface-hover/60" : ""
                    }`}
                  >
                    {Array.from({ length: rows }).map((_, rowIdx) => {
                      const isFilled = rowIdx < filledDots;
                      const isSecMarker = secDots !== null && rowIdx + 1 === secDots;
                      return (
                        <span
                          key={rowIdx}
                          className={`block w-full h-2.5 rounded-[2px] ${
                            isFilled
                              ? "bg-accent"
                              : isSecMarker
                                ? "border border-text-tertiary bg-surface-subtle"
                                : "bg-surface-subtle/75"
                          }`}
                        />
                      );
                    })}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-text-tertiary mt-2">
              <span>{points[0]?.label}</span>
              {points.length > 2 && (
                <span>{points[Math.floor(points.length / 2)]?.label}</span>
              )}
              <span>{points[points.length - 1]?.label}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Compact quantized dot-matrix sparkline inspired by editorial balance overviews.
 * Renders up to 24 period columns without axis clutter.
 */
export function MiniDotMatrixSpark({
  values,
  labels,
  rows = 5,
  className = "",
}: {
  values: number[];
  labels?: string[];
  rows?: number;
  className?: string;
}) {
  if (!values || values.length < 3) return null;
  const maxVal = Math.max(1, ...values);

  return (
    <div
      className={`flex items-end gap-[5px] select-none overflow-hidden ${className}`}
      aria-hidden="true"
    >
      {values.map((val, colIdx) => {
        const filled = Math.max(1, Math.min(rows, Math.round((Math.max(0, val) / maxVal) * rows)));
        const isPeakOrLatest = colIdx === values.length - 1 || val === maxVal;
        return (
          <div
            key={`${labels?.[colIdx] ?? colIdx}`}
            title={labels?.[colIdx] ? `${labels[colIdx]}: ${val.toLocaleString("id-ID")}` : undefined}
            className="flex flex-col-reverse gap-[3.5px] shrink-0"
          >
            {Array.from({ length: rows }).map((_, rowIdx) => {
              const lit = rowIdx < filled;
              return (
                <span
                  key={rowIdx}
                  className={`block w-[5px] h-[5px] rounded-full ${
                    lit
                      ? isPeakOrLatest
                        ? "bg-delta-positive"
                        : "bg-delta-positive/65"
                      : "bg-surface-subtle"
                  }`}
                />
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
