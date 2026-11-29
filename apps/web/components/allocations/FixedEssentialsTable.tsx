"use client";

import React from "react";
import { formatRupiah } from "@/lib/utils";
import { usePerspective } from "@/context/PerspectiveContext";
import { useLanguage } from "@/context/LanguageContext";

interface FixedEssentialsTableProps {
  transport: number;
  internet: number;
  vape: number;
  haircut: number;
  dailyOperational: number;
  actualDailyOperational?: number | null;
  deficitUncovered?: number;
}

export function FixedEssentialsTable({
  transport,
  internet,
  vape,
  haircut,
  dailyOperational,
  actualDailyOperational,
  deficitUncovered = 0,
}: FixedEssentialsTableProps) {
  const { profileMode, getRoutineLabel } = usePerspective();
  const { locale } = useLanguage();
  const isStandard = profileMode === "STANDARD_GENERAL";

  const fixedTotal = transport + internet + vape + haircut;
  const isDeficit = deficitUncovered > 0;
  const operationalBudget = dailyOperational;
  const combinedSurvivalBase = fixedTotal + operationalBudget;

  const items = [
    {
      label: isStandard ? getRoutineLabel("transport") : "Transport",
      amount: transport,
      note: isStandard ? "Transit, commute & fuel envelope" : "Fuel & transit baseline",
    },
    {
      label: isStandard ? getRoutineLabel("internet") : "Internet & Telecom",
      amount: internet,
      note: isStandard ? "Broadband, cellular & essential utilities" : "Fiber broadband & cellular",
    },
    {
      label: isStandard ? getRoutineLabel("vape") : "Vape / Consumables",
      amount: vape,
      note: isStandard ? "Recurring lifestyle & digital subscriptions" : "Discretionary routine items",
    },
    {
      label: isStandard ? getRoutineLabel("haircut") : "Personal Care & Grooming",
      amount: haircut,
      note: isStandard ? "Personal grooming, health & wellness" : "Routine haircut",
    },
  ];

  return (
    <div className="bg-surface border border-border-subtle rounded-lg p-5 space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
        <div>
          <h3 className="text-sm font-semibold font-sans text-text-primary tracking-tight">
            {locale === "id"
              ? "Kebutuhan Rutin & Dasar Hidup"
              : locale === "zh"
                ? "固定开支与基本生活预算"
                : "Fixed Essentials & Living Baseline"}
          </h3>
          <p className="text-xs font-sans text-text-tertiary mt-0.5">
            {locale === "id"
              ? "Pengeluaran wajib bulanan yang membentuk dasar kebutuhan hidup Anda."
              : locale === "zh"
                ? "构成每月基本生活基线的刚性支出目标。"
                : "Essential monthly costs forming your core living baseline."}
          </p>
        </div>
        <span className="text-[10px] font-sans text-text-tertiary px-2 py-0.5 rounded bg-surface-subtle border border-border-subtle">
          {locale === "id" ? "Prioritas Utama" : locale === "zh" ? "优先覆盖" : "Upfront Essential"}
        </span>
      </div>

      <div className="space-y-1.5">
        {items.map((item) => (
          <div
            key={item.label}
            className="flex items-center justify-between py-2 px-2 border-b border-border-subtle/70 text-xs font-sans"
          >
            <div>
              <span className="font-medium text-text-secondary block">
                {item.label}
              </span>
              <span className="text-[10px] text-text-tertiary block">
                {item.note}
              </span>
            </div>
            <span className="font-mono text-text-primary tabular-nums font-medium">
              {formatRupiah(item.amount)}
            </span>
          </div>
        ))}

        {/* Subtotal: Fixed Essentials */}
        <div className="flex items-center justify-between py-2 px-2.5 rounded bg-surface-subtle border border-border-subtle my-1">
          <span className="text-xs font-sans font-semibold text-text-primary">
            Total Fixed Essentials
          </span>
          <span className="text-xs font-mono font-bold text-text-primary">
            {formatRupiah(fixedTotal)}
          </span>
        </div>

        {/* Daily Operational Allocation */}
        <div className="flex items-center justify-between py-2 px-2 border-b border-border-subtle/70 text-xs font-sans">
          <div>
            <span className="font-medium text-text-secondary block">
              Daily Operational Living Budget
            </span>
            <span className="text-[10px] text-text-tertiary block">
              {isDeficit
                ? "Target need (Rp 0 funded in deficit)"
                : "Pacing consumption pool for everyday meals & transit"}
            </span>
          </div>
          <span className="font-mono text-text-primary tabular-nums font-medium">
            {formatRupiah(operationalBudget)}
          </span>
        </div>

        {/* Core Living Baseline Total */}
        <div className="pt-2">
          <div className="flex items-center justify-between py-2.5 px-3 rounded bg-[rgba(16,183,141,0.06)] border border-[rgba(16,183,141,0.2)]">
            <div>
              <span className="text-xs font-sans font-semibold text-text-primary block">
                {isDeficit
                  ? locale === "id"
                    ? "Total Kebutuhan Dasar Hidup"
                    : locale === "zh"
                      ? "基本生活基线总额"
                      : "Core Living Baseline Need"
                  : locale === "id"
                    ? "Total Dasar Kebutuhan Pokok"
                    : locale === "zh"
                      ? "基本生活与固定开支总额"
                      : "Core Living Base"}
              </span>
              <span className="text-[10px] font-sans text-text-tertiary">
                {locale === "id"
                  ? "Kebutuhan rutin wajib + anggaran hidup harian"
                  : locale === "zh"
                    ? "固定必需开支 + 日常生活预算"
                    : isDeficit
                      ? "Fixed essentials + daily living baseline need"
                      : "Fixed essentials + daily living budget"}
              </span>
            </div>
            <span className="text-xs font-mono font-bold text-delta-positive">
              {formatRupiah(combinedSurvivalBase)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
