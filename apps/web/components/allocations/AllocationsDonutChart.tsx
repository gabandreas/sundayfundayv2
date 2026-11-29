"use client";

import React, { useState } from "react";
import { formatRupiah } from "@/lib/utils";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";

export interface AllocationSlice {
  id: string;
  label: string;
  amount: number;
  color: string;
  priority: string;
}

interface AllocationsDonutChartProps {
  totalIncome: number;
  slices: AllocationSlice[];
  bufferPocket?: number;
}

export function AllocationsDonutChart({
  totalIncome,
  slices,
  bufferPocket = 0,
}: AllocationsDonutChartProps) {
  const [hoveredSlice, setHoveredSlice] = useState<AllocationSlice | null>(null);
  const { isAmountsMasked } = usePrivacyMask();

  const validTotal = totalIncome > 0 ? totalIncome : 1;
  const activeSlices = slices.filter((s) => s.amount > 0);

  return (
    <div className="space-y-5">
      {/* Open-Canvas Allocation Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-sans text-text-secondary">
            {hoveredSlice ? hoveredSlice.label : "Total monthly allocation"}
          </div>
          <div className="font-display text-3xl sm:text-[40px] font-semibold tracking-[-0.03em] text-text-primary leading-none erp-tabular-currency">
            {hoveredSlice
              ? formatRupiah(hoveredSlice.amount, isAmountsMasked)
              : formatRupiah(totalIncome, isAmountsMasked)}
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs font-sans">
          <span className="text-positive font-medium erp-tabular-currency">
            {hoveredSlice
              ? `${((hoveredSlice.amount / validTotal) * 100).toFixed(1)}% of cycle inflow`
              : "100% allocated"}
          </span>
          {bufferPocket > 0 && (
            <span className="text-text-tertiary border-l border-border-subtle pl-3 erp-tabular-currency">
              Emergency buffer: {formatRupiah(bufferPocket, isAmountsMasked)}
            </span>
          )}
        </div>
      </div>

      {/* Unified Full-Width Gapped Horizontal Segmented Allocation Bar */}
      <div
        data-testid="allocations-segmented-bar"
        className="w-full h-2.5 flex items-stretch gap-1 rounded-full overflow-hidden"
        role="img"
        aria-label="Monthly income allocation bar"
      >
        {activeSlices.length > 0 ? (
          activeSlices.map((slice) => {
            const pct = Math.max(2, (slice.amount / validTotal) * 100);
            const isDimmed = hoveredSlice !== null && hoveredSlice.id !== slice.id;
            return (
              <div
                key={slice.id}
                onMouseEnter={() => setHoveredSlice(slice)}
                onMouseLeave={() => setHoveredSlice(null)}
                style={{
                  width: `${pct}%`,
                  backgroundColor: slice.color,
                  opacity: isDimmed ? 0.38 : 1,
                }}
                className="h-full rounded-full transition-opacity duration-150 cursor-pointer"
                title={`${slice.label}: ${((slice.amount / validTotal) * 100).toFixed(1)}%`}
              />
            );
          })
        ) : (
          <div className="w-full h-full rounded-full bg-surface-active" />
        )}
      </div>

      {/* Borderless Hairline-Separated Breakdown Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 pt-4 border-t border-border-subtle">
        {slices.map((slice) => {
          const percent = totalIncome > 0 ? (slice.amount / totalIncome) * 100 : 0;
          const isHovered = hoveredSlice?.id === slice.id;

          return (
            <div
              key={slice.id}
              onMouseEnter={() => setHoveredSlice(slice)}
              onMouseLeave={() => setHoveredSlice(null)}
              className={`rounded-lg px-2 py-1.5 -mx-2 transition-colors cursor-pointer space-y-1 ${
                isHovered ? "bg-surface-hover/70" : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-sans">
                <span className="inline-flex items-center gap-2 text-text-secondary truncate">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: slice.color }}
                  />
                  <span className="truncate">{slice.label}</span>
                </span>
                <span className="text-text-tertiary font-medium erp-tabular-currency shrink-0">
                  {percent.toFixed(1)}%
                </span>
              </div>

              <div className="font-display text-xl font-semibold tracking-tight text-text-primary erp-tabular-currency">
                {formatRupiah(slice.amount, isAmountsMasked)}
              </div>

              <div className="text-[11px] font-sans text-text-tertiary truncate">
                {slice.priority}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
