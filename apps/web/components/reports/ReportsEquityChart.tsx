"use client";

import React, { useMemo, useState } from "react";
import { TrendingUp } from "lucide-react";
import { ComparativePeriodRow } from "@/lib/api";
import { formatRupiah } from "@/lib/utils";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";

interface ReportsEquityChartProps {
  periods: ComparativePeriodRow[];
  selectedMonth: number;
  selectedYear: number;
}

type ChartMode = "equity" | "cashflow";

/**
 * Generates a smooth SVG path using Fritsch-Carlson monotone cubic Hermite interpolation
 * so financial curves glide cleanly without overshooting flat intervals.
 */
function buildMonotoneCubicPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  if (points.length === 2) {
    return `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)} L${points[1].x.toFixed(1)},${points[1].y.toFixed(1)}`;
  }

  const n = points.length;
  const dx = new Array<number>(n - 1);
  const dy = new Array<number>(n - 1);
  const m = new Array<number>(n - 1);

  for (let i = 0; i < n - 1; i++) {
    dx[i] = points[i + 1].x - points[i].x;
    dy[i] = points[i + 1].y - points[i].y;
    m[i] = Math.abs(dx[i]) < 1e-6 ? 0 : dy[i] / dx[i];
  }

  const tangents = new Array<number>(n);
  tangents[0] = m[0];
  tangents[n - 1] = m[n - 2];

  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (m[i - 1] + m[i]) / 2;
    }
  }

  // Clamp slopes to enforce strict monotonicity
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(m[i]) < 1e-6) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / m[i];
      const b = tangents[i + 1] / m[i];
      const sq = a * a + b * b;
      if (sq > 9) {
        const t = 3 / Math.sqrt(sq);
        tangents[i] = t * a * m[i];
        tangents[i + 1] = t * b * m[i];
      }
    }
  }

  let path = `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const segDx = dx[i] / 3;
    const c1x = points[i].x + segDx;
    const c1y = points[i].y + tangents[i] * segDx;
    const c2x = points[i + 1].x - segDx;
    const c2y = points[i + 1].y - tangents[i + 1] * segDx;
    path += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${points[i + 1].x.toFixed(1)},${points[i + 1].y.toFixed(1)}`;
  }

  return path;
}

export function ReportsEquityChart({
  periods,
  selectedMonth,
  selectedYear,
}: ReportsEquityChartProps) {
  const { isAmountsMasked } = usePrivacyMask();
  const [mode, setMode] = useState<ChartMode>("equity");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const ordered = useMemo(() => {
    const sorted = [...periods].sort((a, b) =>
      a.year !== b.year ? a.year - b.year : a.month - b.month,
    );
    let runningNet = 0;
    return sorted.map((p) => {
      const cycleRetained = (p.actualSavings ?? 0) + (p.selfReward ?? 0);
      runningNet += cycleRetained;
      const totalOutflow =
        (p.creditBillsAmount ?? 0) + (p.routineAndDailyLivingAmount ?? 0);
      return {
        ...p,
        cycleRetained,
        runningNet,
        totalOutflow,
      };
    });
  }, [periods]);

  if (ordered.length === 0) {
    return null;
  }

  const defaultIdx = Math.max(
    0,
    ordered.findIndex((p) => p.month === selectedMonth && p.year === selectedYear),
  );
  const activeIdx =
    hoverIdx !== null && ordered[hoverIdx]
      ? hoverIdx
      : defaultIdx >= 0
        ? defaultIdx
        : ordered.length - 1;
  const active = ordered[activeIdx];

  const svgW = 920;
  const svgH = 248;
  const padL = 68;
  const padR = 26;
  const padT = 22;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const seriesValues = ordered.flatMap((p) =>
    mode === "equity"
      ? [p.runningNet, p.cycleRetained, 0]
      : [p.finalTotalIncome, p.totalOutflow, p.cycleRetained, 0],
  );
  const maxVal = Math.max(...seriesValues, 1000000);
  const minVal = Math.min(...seriesValues, 0);
  const span = Math.max(1, maxVal - minVal);

  const toX = (i: number) =>
    ordered.length <= 1 ? padL + plotW / 2 : padL + (i / (ordered.length - 1)) * plotW;
  const toY = (v: number) => padT + (1 - (v - minVal) / span) * plotH;

  const equityPoints = ordered.map((p, i) => ({ x: toX(i), y: toY(p.runningNet) }));
  const equityPath = buildMonotoneCubicPath(equityPoints);
  const equityAreaPath =
    ordered.length > 1
      ? `${equityPath} L${toX(ordered.length - 1).toFixed(1)},${toY(0).toFixed(1)} L${toX(0).toFixed(1)},${toY(0).toFixed(1)} Z`
      : "";

  const incomePath = buildMonotoneCubicPath(
    ordered.map((p, i) => ({ x: toX(i), y: toY(p.finalTotalIncome) })),
  );
  const outflowPath = buildMonotoneCubicPath(
    ordered.map((p, i) => ({ x: toX(i), y: toY(p.totalOutflow) })),
  );
  const savedPath = buildMonotoneCubicPath(
    ordered.map((p, i) => ({ x: toX(i), y: toY(p.cycleRetained) })),
  );

  const firstNet = ordered[0].runningNet;
  const lastNet = ordered[ordered.length - 1].runningNet;
  const netDelta = lastNet - firstNet;

  return (
    <section className="rounded-xl erp-card p-5 sm:p-6 space-y-4 print-avoid-break">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-subtle pb-3.5">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <TrendingUp className="w-4 h-4 text-delta-positive shrink-0" />
            <h3 className="text-sm font-sans font-semibold text-text-primary">
              {mode === "equity"
                ? "Cumulative Retained Capital Curve"
                : "Cycle-by-Cycle Cashflow Trajectory"}
            </h3>
            <span
              className={`font-mono text-xs font-semibold erp-tabular-currency ${
                netDelta >= 0 ? "text-delta-positive" : "text-delta-negative"
              }`}
            >
              {netDelta >= 0 ? "+" : ""}
              {formatRupiah(netDelta, isAmountsMasked)} across {ordered.length} periods
            </span>
          </div>
          <p className="text-xs font-sans text-text-tertiary">
            Track cumulative capital retained across closed and active cycles, or switch to income vs. total outflow curves.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {mode === "cashflow" && (
            <div className="flex items-center gap-3 text-[11px] font-sans text-text-secondary">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 bg-[#8A94A6] inline-block" />
                Inflow
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 bg-delta-negative inline-block" />
                Outflow
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-0.5 bg-delta-positive inline-block" />
                Saved
              </span>
            </div>
          )}

          <div className="inline-flex rounded-md border border-border bg-canvas p-0.5 text-xs font-sans">
            <button
              type="button"
              onClick={() => setMode("equity")}
              className={`px-3 py-1 rounded transition-colors cursor-pointer whitespace-nowrap ${
                mode === "equity"
                  ? "bg-surface-active text-text-primary font-medium"
                  : "text-text-tertiary hover:text-text-secondary"
              }`}
            >
              Equity Curve
            </button>
            <button
              type="button"
              onClick={() => setMode("cashflow")}
              className={`px-3 py-1 rounded transition-colors cursor-pointer whitespace-nowrap ${
                mode === "cashflow"
                  ? "bg-surface-active text-text-primary font-medium"
                  : "text-text-tertiary hover:text-text-secondary"
              }`}
            >
              Income vs Outflow
            </button>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full h-56 sm:h-64 select-none min-w-[540px]"
          role="img"
          aria-label="Financial cashflow and cumulative capital curve"
        >
          <defs>
            <linearGradient id="erpEquityFill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--erp-accent)" stopOpacity="0.24" />
              <stop offset="100%" stopColor="var(--erp-accent)" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const y = padT + frac * plotH;
            const tick = maxVal - frac * span;
            return (
              <g key={frac}>
                <line
                  x1={padL}
                  x2={svgW - padR}
                  y1={y}
                  y2={y}
                  stroke="var(--erp-border-subtle)"
                  strokeWidth="1"
                  strokeDasharray={frac === 1 ? undefined : "3 3"}
                />
                <text
                  x={padL - 10}
                  y={y + 3}
                  textAnchor="end"
                  style={{ fill: "var(--erp-text-tertiary)" }}
                  className="text-[10px] font-mono tabular-nums"
                >
                  {isAmountsMasked ? "•••" : `${(tick / 1000000).toFixed(1)}M`}
                </text>
              </g>
            );
          })}

          {mode === "equity" ? (
            <>
              {equityAreaPath && <path d={equityAreaPath} fill="url(#erpEquityFill)" />}
              <path
                d={equityPath}
                fill="none"
                stroke="var(--erp-accent)"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          ) : (
            <>
              <path
                d={incomePath}
                fill="none"
                stroke="#8A94A6"
                strokeWidth="2"
                strokeDasharray="4 3"
                strokeLinecap="round"
              />
              <path
                d={outflowPath}
                fill="none"
                stroke="var(--erp-negative)"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d={savedPath}
                fill="none"
                stroke="var(--erp-accent)"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </>
          )}

          {ordered.map((pt, idx) => {
            const cx = toX(idx);
            const isSelected = idx === activeIdx;
            const primaryVal = mode === "equity" ? pt.runningNet : pt.cycleRetained;
            const cy = toY(primaryVal);
            const compactAxis = ordered.length > 8;
            const stride = Math.max(1, Math.ceil(ordered.length / 7));
            const showAxisTick =
              !compactAxis ||
              isSelected ||
              idx === ordered.length - 1 ||
              (idx === 0 && Math.abs(activeIdx) >= 2) ||
              (idx % stride === 0 && Math.abs(idx - activeIdx) >= 2 && ordered.length - 1 - idx >= 2);
            const axisLabel = compactAxis
              ? pt.periodLabel.replace(/\s20(\d{2})$/, " '$1")
              : pt.periodLabel;
            return (
              <g
                key={`${pt.year}-${pt.month}`}
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
                className="cursor-pointer"
              >
                <rect
                  x={cx - 24}
                  y={padT}
                  width={48}
                  height={plotH}
                  fill="transparent"
                />
                {isSelected && (
                  <line
                    x1={cx}
                    x2={cx}
                    y1={padT}
                    y2={padT + plotH}
                    stroke="var(--erp-border-strong)"
                    strokeDasharray="2 2"
                  />
                )}
                {mode === "cashflow" && (
                  <>
                    <circle cx={cx} cy={toY(pt.finalTotalIncome)} r={3} fill="#8A94A6" />
                    <circle cx={cx} cy={toY(pt.totalOutflow)} r={3} fill="var(--erp-negative)" />
                  </>
                )}
                {isSelected && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={9}
                    fill="var(--erp-accent)"
                    fillOpacity="0.16"
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={isSelected ? 4.5 : 3}
                  fill="var(--erp-accent)"
                  stroke="var(--erp-surface)"
                  strokeWidth="1.75"
                />
                {showAxisTick && (
                  <text
                    x={cx}
                    y={svgH - 10}
                    textAnchor="middle"
                    style={{
                      fill: isSelected ? "var(--erp-text-primary)" : "var(--erp-text-tertiary)",
                    }}
                    className={`text-[10px] font-sans ${isSelected ? "font-semibold" : "font-normal"}`}
                  >
                    {axisLabel}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Crosshair Readout Bar */}
      {active && (
        <div className="pt-3.5 border-t border-border-subtle flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 shrink-0">
            <span className="font-sans font-semibold text-text-primary">{active.periodLabel}</span>
            <span className="text-[11px] font-sans text-text-tertiary">
              ({active.status === "LOCKED" ? "Closed" : "Draft"})
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-6">
            <div className="min-w-0">
              <div className="text-[11px] font-sans text-text-tertiary">Inflow</div>
              <div className="font-mono font-semibold text-text-primary erp-tabular-currency mt-0.5">
                {formatRupiah(active.finalTotalIncome, isAmountsMasked)}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-sans text-text-tertiary">Debt + Living</div>
              <div className="font-mono font-semibold text-delta-negative erp-tabular-currency mt-0.5">
                {formatRupiah(active.totalOutflow, isAmountsMasked)}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-sans text-text-tertiary">Cycle Saved</div>
              <div className="font-mono font-semibold text-delta-positive erp-tabular-currency mt-0.5">
                {formatRupiah(active.cycleRetained, isAmountsMasked)}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-sans text-text-tertiary">Cumulative</div>
              <div className="font-mono font-semibold text-text-primary erp-tabular-currency mt-0.5">
                {formatRupiah(active.runningNet, isAmountsMasked)}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
