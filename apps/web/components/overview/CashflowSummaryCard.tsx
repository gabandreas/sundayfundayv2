"use client";

import React from "react";
import { MonthlySnapshot, DailyPacing, resolvePriorityTierLabel } from "@/lib/api";
import { formatRupiah } from "@/lib/utils";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { useLanguage } from "@/context/LanguageContext";
import { usePerspective } from "@/context/PerspectiveContext";

interface CashflowSummaryCardProps {
  snapshot: MonthlySnapshot;
  pacing: DailyPacing | null;
}

export function CashflowSummaryCard({ snapshot, pacing }: CashflowSummaryCardProps) {
  const { isAmountsMasked } = usePrivacyMask();
  const { t, locale } = useLanguage();
  const { studioConfig } = usePerspective();
  const savingsTierLabel = resolvePriorityTierLabel(
    studioConfig,
    "SAVINGS",
    locale === "id" ? "Tabungan Inti" : locale === "zh" ? "核心储蓄" : "Core Savings",
  );
  const surplusTierLabel = resolvePriorityTierLabel(
    studioConfig,
    "DISCRETIONARY",
    locale === "id" ? "Dana Fleksibel" : locale === "zh" ? "灵活预算" : "Flexible Spend",
  );
  const totalIncome = snapshot.finalTotalIncome ?? snapshot.netSalaryIncome ?? 0;
  const totalDeductions = snapshot.totalDeductions ?? 0;
  const dailySpent = pacing?.totalDailySpent ?? 0;
  const netSurplus = totalIncome - totalDeductions;

  return (
    <div className="rounded-xl erp-card p-5 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-2 mb-4 pb-3 border-b border-border-subtle">
          <span className="text-[11px] font-semibold text-text-tertiary font-sans">
            {t("overview.cashflowSummary")}
          </span>
          <span className="text-[11px] font-sans text-text-tertiary">
            {locale === "id" ? "Periode" : locale === "zh" ? "账期" : "Period"}{" "}
            <span className="font-mono tabular-nums">
              {snapshot.month}/{snapshot.year}
            </span>
          </span>
        </div>

        {/* Ledger-like Cashflow Breakdown */}
        <div className="space-y-2.5 text-xs font-sans">
          {/* Total Income */}
          <div className="flex items-center justify-between py-1">
            <span className="text-text-secondary">{t("overview.totalNetIncome")}</span>
            <span className="erp-tabular-currency text-[13px] font-medium text-delta-positive">
              +{formatRupiah(totalIncome, isAmountsMasked)}
            </span>
          </div>

          {/* Total Liabilities & Deductions */}
          <div className="flex items-center justify-between py-1 border-t border-border-subtle">
            <span className="text-text-secondary">{t("overview.materializedDebt")}</span>
            <span className="erp-tabular-currency text-[13px] font-medium text-text-primary">
              -{formatRupiah(totalDeductions, isAmountsMasked)}
            </span>
          </div>

          {/* Net Remaining Cashflow */}
          <div className="flex items-center justify-between py-2 border-t border-border mt-2">
            <span className="font-medium text-text-primary">{t("overview.netBaseline")}</span>
            <div className="flex items-center gap-2">
              <span
                className={`erp-tabular-currency text-sm font-semibold ${
                  netSurplus >= 0 ? "text-text-primary" : "text-urgency"
                }`}
              >
                {formatRupiah(netSurplus, isAmountsMasked)}
              </span>
            </div>
          </div>

          {/* Consumption Cycle Daily Spending (tracked against Operational Budget) */}
          {pacing && (
            <div className="flex items-center justify-between pt-1 border-t border-border-subtle/60 text-[11px] text-text-tertiary">
              <span>
                {locale === "id"
                  ? `Belanja harian siklus ini (${pacing.cycleDateLabel})`
                  : locale === "zh"
                    ? `本周期日常支出 (${pacing.cycleDateLabel})`
                    : `Daily spend this cycle (${pacing.cycleDateLabel})`}
              </span>
              <span className="erp-tabular-currency text-text-secondary">
                {formatRupiah(dailySpent, isAmountsMasked)}
              </span>
            </div>
          )}
        </div>

        {/* Allocation Split Breakdown */}
        <div className="mt-4 pt-3 border-t border-border-subtle">
          <div className="text-[11px] font-sans text-text-tertiary mb-2">
            {locale === "id"
              ? "Pembagian Alokasi"
              : locale === "zh"
                ? "资金分配去向"
                : "Allocation Split"}
          </div>
          <div className="grid grid-cols-3 divide-x divide-border-subtle border-y border-border-subtle py-2.5 text-center">
            <div className="px-2 min-w-0">
              <div className="text-[10px] text-text-tertiary font-sans truncate">{savingsTierLabel}</div>
              <div className="erp-tabular-currency text-xs font-medium text-text-primary mt-0.5">
                {formatRupiah(snapshot.actualSavings ?? 0, isAmountsMasked)}
              </div>
            </div>
            <div className="px-2 min-w-0">
              <div className="text-[10px] text-text-tertiary font-sans truncate">{surplusTierLabel}</div>
              <div className="erp-tabular-currency text-xs font-medium text-text-primary mt-0.5 flex items-center justify-center gap-1">
                <span>{formatRupiah(snapshot.selfReward ?? 0, isAmountsMasked)}</span>
                {(snapshot.selfReward ?? 0) === 0 && (snapshot.selfRewardTarget ?? 0) > 0 && (
                  <span
                    title={`Target ${formatRupiah(snapshot.selfRewardTarget, isAmountsMasked)} was covered by higher-priority bills`}
                    className="text-[10px] font-sans text-caution"
                  >
                    ({locale === "id" ? "terpangkas" : locale === "zh" ? "已压缩" : "reduced"})
                  </span>
                )}
              </div>
            </div>
            <div className="px-2 min-w-0">
              <div className="text-[10px] text-text-tertiary font-sans truncate">
                {locale === "id"
                  ? "Dana Cadangan"
                  : locale === "zh"
                    ? "应急缓冲"
                    : "Emergency Reserve"}
              </div>
              <div className="erp-tabular-currency text-xs font-medium text-text-primary mt-0.5">
                {formatRupiah(snapshot.bufferPocket ?? 0, isAmountsMasked)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
