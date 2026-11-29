"use client";

import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  BudgetRevision,
  IntelligenceBundleResponse,
  MonthlySnapshot,
  createBudgetRevision,
  fetchBudgetRevisions,
  fetchIntelligenceBundle,
  fetchSnapshot,
  getCached,
  resolvePriorityTierLabel,
  setCached,
} from "@/lib/api";
import { usePeriodSlice } from "@/hooks/usePeriodSlice";
import { useIntelligenceBundle } from "@/hooks/useIntelligenceBundle";
import { useSubModule } from "@/hooks/useSubModule";
import { ALLOCATIONS_SUB_KEYS, AllocationsSubKey } from "@/lib/tabs";
import { useLanguage } from "@/context/LanguageContext";
import { usePerspective } from "@/context/PerspectiveContext";
import { PageHeader } from "@/components/primitives/PageHeader";
import { ProgressiveSection } from "@/components/primitives/ProgressiveSection";
import { SubModuleNav } from "@/components/primitives/SubModuleNav";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { SinkingFundsPanel } from "@/components/allocations/SinkingFundsPanel";
import { TripEventsPlannerPanel } from "@/components/events/TripEventsPlannerPanel";
import { ScenarioLabClient } from "@/components/scenarios/ScenarioLabClient";
import { CreditWishlistEmbed } from "@/components/credit/CreditWishlistEmbed";
import { MetricCard } from "@/components/primitives/MetricCard";
import {
  AllocationsDonutChart,
  AllocationSlice,
} from "@/components/allocations/AllocationsDonutChart";
import { FixedEssentialsTable } from "@/components/allocations/FixedEssentialsTable";
import { FormulaEngineSelectorCard } from "@/components/allocations/FormulaEngineSelectorCard";
import { CategoryBudgetsCard } from "@/components/allocations/CategoryBudgetsCard";
import { DeficitAlert } from "@/components/overview/DeficitAlert";
import { PreBoundaryNotice } from "@/components/shell/PreBoundaryNotice";
import { formatAuditCategoryLabel } from "@/lib/format-labels";
import { formatCurrencyInput, formatRupiah, parseCurrencyInput } from "@/lib/utils";
import { ErpRangeSlider } from "@/components/primitives/ErpRangeSlider";

export interface AllocationsPeriodData {
  snapshot: MonthlySnapshot | null;
  next1Snapshot: MonthlySnapshot | null;
  next2Snapshot: MonthlySnapshot | null;
}

interface AllocationsClientViewProps {
  initialMonth: number;
  initialYear: number;
  initialData: AllocationsPeriodData;
}

function getNextPeriod(m: number, y: number) {
  return m === 12 ? { month: 1, year: y + 1 } : { month: m + 1, year: y };
}

export function AllocationsClientView({
  initialMonth,
  initialYear,
  initialData,
}: AllocationsClientViewProps) {
  const { locale, t } = useLanguage();
  const { isAmountsMasked } = usePrivacyMask();
  const { studioConfig } = usePerspective();
  const savingsLabel = resolvePriorityTierLabel(studioConfig, "SAVINGS", "Core Savings");
  const surplusLabel = resolvePriorityTierLabel(studioConfig, "DISCRETIONARY", "Discretionary");
  const activeInstruments = (studioConfig?.instrumentsTable ?? []).filter((i) => i.active);
  const cutoffSummaryText =
    activeInstruments.length > 0
      ? `Cutoffs: ${activeInstruments
          .slice(0, 4)
          .map((inst) => `${inst.name} (${inst.cutoffDay > 0 ? `${inst.cutoffDay}th` : "exact"}/${inst.dueDay}th)`)
          .join(" · ")}`
      : "Cutoffs driven dynamically by your configured payment instruments";
  const [activeSub, selectSub] = useSubModule<AllocationsSubKey>(
    ALLOCATIONS_SUB_KEYS,
    "plan",
    {
      waterfall: "plan",
      envelopes: "plan",
      revisions: "plan",
      trips: "events",
      outing: "events",
      whatif: "scenarios",
      wishlist: "scenarios",
    },
  );
  const [revisions, setRevisions] = useState<BudgetRevision[]>([]);
  const [liveSnapshotOverride, setLiveSnapshotOverride] = useState<MonthlySnapshot | null>(null);
  const [quotaDraft, setQuotaDraft] = useState<number>(0);
  const [quotaReason, setQuotaReason] = useState<string>("Rebalancing cycle daily living quota");
  const [quotaSaving, setQuotaSaving] = useState<boolean>(false);
  const [quotaMsg, setQuotaMsg] = useState<string | null>(null);
  const [quotaError, setQuotaError] = useState<string | null>(null);
  const [scenarioTool, setScenarioTool] = useState<"cashflow" | "wishlist">("cashflow");

  useEffect(() => {
    const syncTool = () => {
      if (typeof window === "undefined") return;
      const params = new URLSearchParams(window.location.search);
      const toolParam = params.get("tool");
      const subParam = params.get("sub");
      if (toolParam === "wishlist" || subParam === "wishlist") {
        setScenarioTool("wishlist");
      } else if (toolParam === "cashflow" || toolParam === "whatif") {
        setScenarioTool("cashflow");
      }
    };
    syncTool();
    window.addEventListener("popstate", syncTool);
    window.addEventListener("erp:sub-change", syncTool);
    return () => {
      window.removeEventListener("popstate", syncTool);
      window.removeEventListener("erp:sub-change", syncTool);
    };
  }, []);
  const { month, year, revisionTick, data, isPreBoundary } =
    usePeriodSlice<AllocationsPeriodData>({
      initialMonth,
      initialYear,
      initialData,
      seedCache: (m, y, d) => {
        const n1 = getNextPeriod(m, y);
        const n2 = getNextPeriod(n1.month, n1.year);
        if (d.snapshot) setCached(`snapshot:${m}:${y}`, d.snapshot);
        if (d.next1Snapshot)
          setCached(`snapshot:${n1.month}:${n1.year}`, d.next1Snapshot);
        if (d.next2Snapshot)
          setCached(`snapshot:${n2.month}:${n2.year}`, d.next2Snapshot);
      },
      readFromCache: (m, y) => {
        const n1 = getNextPeriod(m, y);
        const n2 = getNextPeriod(n1.month, n1.year);
        const snapshot = getCached<MonthlySnapshot | null>(`snapshot:${m}:${y}`);
        const next1Snapshot = getCached<MonthlySnapshot | null>(
          `snapshot:${n1.month}:${n1.year}`,
        );
        const next2Snapshot = getCached<MonthlySnapshot | null>(
          `snapshot:${n2.month}:${n2.year}`,
        );
        if (
          snapshot === undefined ||
          next1Snapshot === undefined ||
          next2Snapshot === undefined
        ) {
          return undefined;
        }
        return { snapshot, next1Snapshot, next2Snapshot };
      },
      fetchForPeriod: async (m, y) => {
        const n1 = getNextPeriod(m, y);
        const n2 = getNextPeriod(n1.month, n1.year);
        const [snapshot, next1Snapshot, next2Snapshot] = await Promise.all([
          fetchSnapshot(m, y),
          fetchSnapshot(n1.month, n1.year),
          fetchSnapshot(n2.month, n2.year),
        ]);
        return { snapshot, next1Snapshot, next2Snapshot };
      },
    });

  const { intel } = useIntelligenceBundle(month, year, revisionTick);

  if (isPreBoundary) {
    return <PreBoundaryNotice month={month} year={year} />;
  }

  const { snapshot: sliceSnapshot, next1Snapshot, next2Snapshot } = data;
  const snapshot =
    liveSnapshotOverride && liveSnapshotOverride.month === month && liveSnapshotOverride.year === year
      ? liveSnapshotOverride
      : sliceSnapshot;
  const isLocked = snapshot?.status === "LOCKED";
  const finalTotalIncome = snapshot?.finalTotalIncome ?? 0;
  const totalDeductions = snapshot?.totalDeductions ?? 0;
  const survivalPocket = snapshot?.survivalPocket ?? 0;
  const actualSavings = snapshot?.actualSavings ?? 0;
  const selfReward = snapshot?.selfReward ?? 0;
  const bufferPocket = snapshot?.bufferPocket ?? 0;
  const deficitUncovered = snapshot?.deficitUncovered ?? 0;
  const routineBillsTotal =
    (snapshot?.transport ?? 0) +
    (snapshot?.internet ?? 0) +
    (snapshot?.vape ?? 0) +
    (snapshot?.haircut ?? 0);
  const trueHourlyWage = intel?.lifeenergy?.trueNetHourlyWageRp ?? 0;

  useEffect(() => {
    setLiveSnapshotOverride(null);
    setQuotaDraft(Math.round(sliceSnapshot?.actualDailyOperational ?? sliceSnapshot?.dailyOperational ?? 0));
    setRevisions(sliceSnapshot?.budgetRevisions ?? []);
    if (sliceSnapshot?.id) {
      fetchBudgetRevisions(sliceSnapshot.id).then((list) => {
        if (list.length > 0) setRevisions(list);
      });
    }
  }, [month, year, sliceSnapshot?.id, sliceSnapshot?.actualDailyOperational, sliceSnapshot?.dailyOperational]);

  const handleApplyQuotaPlan = async () => {
    if (!snapshot || isLocked) return;
    setQuotaSaving(true);
    setQuotaMsg(null);
    setQuotaError(null);
    const res = await createBudgetRevision(snapshot.id, {
      category: "DAILY_OPERATIONAL",
      newValue: Math.max(0, Math.round(quotaDraft)),
      reason: quotaReason.trim() || "Interactive Quota Planner adjustment",
    });
    if (!res.success || !res.data) {
      setQuotaError(res.error || "Failed to apply quota revision.");
      setQuotaSaving(false);
      return;
    }
    setCached(`snapshot:${month}:${year}`, res.data.snapshot);
    setLiveSnapshotOverride(res.data.snapshot);
    setRevisions((prev) => [res.data!.revision, ...prev]);
    setQuotaMsg(
      `Living quota updated to ${formatRupiah(quotaDraft)} (${res.data.revision.difference >= 0 ? "+" : ""}${formatRupiah(res.data.revision.difference)}).`,
    );
    setQuotaSaving(false);
  };

  const slices: AllocationSlice[] = [
    {
      id: "deductions",
      label: "Liabilities & Deductions",
      amount: totalDeductions,
      color: "#e06c53",
      priority: "Upfront - Debt & Card Bills",
    },
    {
      id: "survival",
      label:
        deficitUncovered > 0 ? "Core Living Baseline Need" : "Core Living Base",
      amount: survivalPocket,
      color: "#10b78d",
      priority:
        deficitUncovered > 0
          ? "Upfront - Baseline Living Need"
          : "Upfront - Essentials + Living Base",
    },
    {
      id: "savings",
      label: savingsLabel,
      amount: actualSavings,
      color: "#4f5b75",
      priority: savingsLabel,
    },
    {
      id: "self-reward",
      label: surplusLabel,
      amount: selfReward,
      color: "#e59b2c",
      priority: surplusLabel,
    },
  ];

  if (bufferPocket > 0) {
    slices.push({
      id: "buffer",
      label: "Emergency Buffer Pocket",
      amount: bufferPocket,
      color: "#384054",
      priority: "Reserve Buffer Allocation",
    });
  }

  return (
    <div className="space-y-6 w-full max-w-full">
      {/* Deficit Alert if any deficit exists */}
      <DeficitAlert deficitUncovered={deficitUncovered} />

      <PageHeader
        title={t("nav.allocations")}
        subtitle="Sequential cashflow plan, monthly quota simulator, and recurring envelope rollover rules."
        periodLabel={`${month}/${year}`}
        status={snapshot?.status ?? "DRAFT"}
        statusLabel={isLocked ? "Closed" : "Active Draft"}
      />

      <SubModuleNav
        items={[
          { key: "plan", label: t("sub.allocations.plan") },
          { key: "events", label: t("sub.allocations.events") },
          { key: "scenarios", label: t("sub.allocations.scenarios") },
        ]}
        activeKey={activeSub}
        onSelect={selectSub}
      />

      {activeSub === "plan" && (
        <div key="plan" className="space-y-6 erp-tab-panel-enter">

      {/* SECTION 1: Open-Canvas Allocation Bar & 4-Column Breakdown (consolidated zero redundancy) */}
      <section className="rounded-xl erp-card p-5 sm:p-6">
        <AllocationsDonutChart
          totalIncome={finalTotalIncome}
          slices={slices}
          bufferPocket={bufferPocket}
        />
      </section>

      {/* SECTION 2: Detailed Breakdown Tables */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7">
          <FixedEssentialsTable
            transport={snapshot?.transport ?? 0}
            internet={snapshot?.internet ?? 0}
            vape={snapshot?.vape ?? 0}
            haircut={snapshot?.haircut ?? 0}
            dailyOperational={snapshot?.dailyOperational ?? 0}
            actualDailyOperational={snapshot?.actualDailyOperational}
            deficitUncovered={deficitUncovered}
          />
        </div>

        <div className="lg:col-span-5 rounded-xl erp-card p-5 space-y-4">
          <div className="pb-3 border-b border-border-subtle">
            <h3 className="text-sm font-semibold font-sans text-text-primary tracking-tight">
              {locale === "id"
                ? "Urutan Prioritas Alokasi"
                : locale === "zh"
                  ? "资金分配优先级"
                  : "Allocation Priority Order"}
            </h3>
            <p className="text-xs font-sans text-text-tertiary mt-0.5">
              {locale === "id"
                ? "Urutan otomatis pembagian penghasilan bersih sesuai aturan siklus Anda."
                : locale === "zh"
                  ? "按您的周期设置自动执行的净收入分配顺序。"
                  : "Sequential allocation order governed by your active cycle settings."}
            </p>
          </div>

          <div className="space-y-3 text-xs font-sans">
            <div className="flex gap-3 items-start">
              <span className="font-sans text-[10px] font-semibold text-delta-negative bg-[rgba(224,108,83,0.1)] px-2 py-0.5 rounded shrink-0">
                {locale === "id" ? "Utama" : locale === "zh" ? "优先" : "Upfront"}
              </span>
              <div>
                <span className="font-medium text-text-primary block">
                  {locale === "id"
                    ? "Tagihan & Kebutuhan Hidup Pokok"
                    : locale === "zh"
                      ? "固定账单与基本生活开销"
                      : "Bills & Essential Living Baseline"}
                </span>
                <span className="text-[11px] text-text-tertiary leading-relaxed">
                  {locale === "id"
                    ? "Prioritas pertama dari penghasilan: cicilan, tagihan kartu, tagihan rutin wajib, dan jatah belanja harian."
                    : locale === "zh"
                      ? "优先覆盖固定账单、分期还款、日常必缴项目以及每日生活预算。"
                      : "First claim on take-home pay: scheduled bills, card payments, routine expenses, and your daily living budget."}
                </span>
              </div>
            </div>

            <div className="flex gap-3 items-start">
              <span className="font-sans text-[10px] font-bold text-text-primary bg-surface-subtle px-1.5 py-0.5 rounded shrink-0 border border-border-subtle">
                {locale === "id" ? "Tahap 1" : locale === "zh" ? "第 1 步" : "Step 1"}
              </span>
              <div>
                <span className="font-medium text-text-primary block">
                  {savingsLabel}
                </span>
                <span className="text-[11px] text-text-tertiary leading-relaxed">
                  {locale === "id"
                    ? "Target tabungan bulanan langsung dialokasikan setelah seluruh kewajiban utama terpenuhi."
                    : locale === "zh"
                      ? "固定账单与生活预算满足后，立即划拨月度储蓄目标。"
                      : "Monthly savings target funded immediately once all upfront bills and living essentials are covered."}
                </span>
              </div>
            </div>

            <div className="flex gap-3 items-start">
              <span className="font-sans text-[10px] font-bold text-caution bg-[rgba(229,155,44,0.1)] px-1.5 py-0.5 rounded shrink-0">
                {locale === "id" ? "Tahap 2" : locale === "zh" ? "第 2 步" : "Step 2"}
              </span>
              <div>
                <span className="font-medium text-text-primary block">
                  {surplusLabel}
                </span>
                <span className="text-[11px] text-text-tertiary leading-relaxed">
                  {locale === "id"
                    ? "Sisa surplus masuk ke dana fleksibel untuk kebutuhan pribadi, hiburan, atau target pembelian."
                    : locale === "zh"
                      ? "剩余结余全部进入灵活支出池，可用于个人消费或心愿目标。"
                      : "Remaining surplus flows into your flexible pool for personal spending and planned wishlist purchases."}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 4: 3-Period Forward Plan & Cutoff Alignment */}
      <section className="space-y-3">
        <div className="text-[11px] font-sans font-medium text-text-tertiary">
          {locale === "id"
            ? "Proyeksi Alokasi 3 Siklus & Jadwal Cutoff"
            : locale === "zh"
              ? "未来 3 期预算分配与截账计划"
              : "Forward 3-Cycle Allocation & Cutoff Planner"}
        </div>
        <div className="rounded-xl erp-card overflow-hidden">
          <div className="erp-table-scroll">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border-subtle bg-surface-subtle text-[10px] font-sans font-medium text-text-tertiary">
                  <th className="text-left py-2.5 px-4">Period</th>
                  <th className="text-right py-2.5 px-4">Income</th>
                  <th className="text-right py-2.5 px-4">Debt Bills</th>
                  <th className="text-right py-2.5 px-4">Routine Quota</th>
                  <th className="text-right py-2.5 px-4">Daily Living</th>
                  <th className="text-right py-2.5 px-4">{savingsLabel}</th>
                  <th className="text-right py-2.5 px-4">{surplusLabel}</th>
                  <th className="text-right py-2.5 px-4">Debt Ratio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle font-mono tabular-nums">
                {[snapshot, next1Snapshot, next2Snapshot]
                  .filter((s): s is NonNullable<typeof s> => Boolean(s))
                  .map((s, idx) => {
                    const rPool =
                      (s.transport ?? 0) +
                      (s.internet ?? 0) +
                      (s.vape ?? 0) +
                      (s.haircut ?? 0);
                    const totalIncome = Number(s.finalTotalIncome ?? 0);
                    const totalDebt = Number(s.totalDeductions ?? 0);
                    const dRatio =
                      totalIncome > 0
                        ? Math.round((totalDebt / totalIncome) * 1000) / 10
                        : 0;
                    return (
                      <tr
                        key={`${s.year}-${s.month}-${idx}`}
                        className={idx === 0 ? "bg-surface-subtle/40" : ""}
                      >
                        <td className="py-2.5 px-4 font-medium text-text-primary">
                          {s.month}/{s.year}
                          {idx === 0 && (
                            <span className="ml-2 text-[10px] font-sans text-delta-positive">
                              Active
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right text-text-primary">
                          {formatRupiah(s.finalTotalIncome)}
                        </td>
                        <td className="py-2.5 px-4 text-right text-delta-negative">
                          {formatRupiah(s.totalDeductions)}
                        </td>
                        <td className="py-2.5 px-4 text-right text-text-secondary">
                          {formatRupiah(rPool)}
                        </td>
                        <td className="py-2.5 px-4 text-right text-text-primary">
                          {formatRupiah(
                            s.actualDailyOperational ?? s.dailyOperational,
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right text-delta-positive">
                          {formatRupiah(s.actualSavings)}
                        </td>
                        <td className="py-2.5 px-4 text-right text-caution">
                          {formatRupiah(s.selfReward)}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-semibold ${
                            dRatio > 50
                              ? "text-urgency"
                              : dRatio > 35
                              ? "text-caution"
                              : "text-delta-positive"
                          }`}
                        >
                          {dRatio.toFixed(1)}%
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 border-t border-border-subtle bg-surface-subtle/50 flex flex-wrap items-center justify-between gap-2 text-[11px] font-sans text-text-tertiary">
            <span>
              Payday Convention: Each cycle covers payday-to-payday consumption and pays obligations maturing inside that named month.
            </span>
            <span className="font-mono text-[10px]">
              {cutoffSummaryText}
            </span>
          </div>
        </div>
      </section>

      {/* Secondary Interactive Controls & Audit Stack (Smart Progressive Disclosure) */}
      <div className="space-y-2.5">
        <ProgressiveSection
          title={
            locale === "id"
              ? `Batas Belanja per Kategori (${month}/${year})`
              : locale === "zh"
                ? `月度分类消费上限 (${month}/${year})`
                : `Monthly Category Spending Caps (${month}/${year})`
          }
          summary={
            (studioConfig?.categoryBudgets?.length ?? 0) > 0
              ? locale === "id"
                ? `${studioConfig?.categoryBudgets?.length} kategori aktif dipantau di siklus ini`
                : locale === "zh"
                  ? `本期正在跟踪 ${studioConfig?.categoryBudgets?.length} 个消费分类`
                  : `${studioConfig?.categoryBudgets?.length} active category cap(s) tracked this cycle`
              : locale === "id"
                ? "Atur batas bulanan untuk Makan, Kopi, Transportasi, dan Belanja Harian"
                : locale === "zh"
                  ? "为餐饮、咖啡、交通、日用设置月度支出上限"
                  : "Set monthly limits for Food, Coffee, Transport, and Groceries"
          }
          actionLabel={
            locale === "id"
              ? "Atur batas"
              : locale === "zh"
                ? "管理限额"
                : "Manage caps"
          }
          defaultOpen={true}
          variant="hairline"
        >
          <CategoryBudgetsCard
            month={month}
            year={year}
            revisionTick={revisionTick}
            isLocked={isLocked}
          />
        </ProgressiveSection>

        <ProgressiveSection
          title={
            locale === "id"
              ? `Perencana Kuota Harian (${month}/${year})`
              : locale === "zh"
                ? `日常预算配额规划 (${month}/${year})`
                : `Interactive Living Quota Planner (${month}/${year})`
          }
          summary={
            locale === "id"
              ? `Dana hidup saat ini: ${formatRupiah(quotaDraft, isAmountsMasked)}${isLocked ? " · Periode terkunci" : ""}`
              : locale === "zh"
                ? `当前生活预算：${formatRupiah(quotaDraft, isAmountsMasked)}${isLocked ? " · 账期已锁定" : ""}`
                : `Current daily living pool: ${formatRupiah(quotaDraft, isAmountsMasked)}${isLocked ? " · Period locked" : ""}`
          }
          actionLabel={
            locale === "id"
              ? "Sesuaikan kuota"
              : locale === "zh"
                ? "调整配额"
                : "Adjust quota"
          }
          defaultOpen={false}
          variant="hairline"
        >
          <div className="rounded-xl erp-card p-5 space-y-4">
            <p className="text-xs text-text-tertiary">
              Preview how adjusting your monthly Daily Living Pool impacts {savingsLabel}, {surplusLabel}, and work-hours needed.
            </p>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-end">
              {(() => {
                const minQuota = 500000;
                const maxQuota = Math.max(4000000, Math.round(finalTotalIncome * 0.65));
                return (
                  <div className="lg:col-span-5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-sans text-text-secondary font-medium">
                        Daily Food &amp; Living Quota
                      </span>
                      <span className="font-mono font-semibold text-text-primary tabular-nums erp-tabular-currency">
                        {formatRupiah(quotaDraft, isAmountsMasked)}
                        {trueHourlyWage > 0 && (
                          <span className="font-sans font-normal text-text-tertiary ml-2 text-[11px]">
                            (~{(quotaDraft / trueHourlyWage).toFixed(1)} hrs work)
                          </span>
                        )}
                      </span>
                    </div>
                    <ErpRangeSlider
                      min={minQuota}
                      max={maxQuota}
                      step={50000}
                      value={quotaDraft}
                      onChange={setQuotaDraft}
                      minLabel={formatRupiah(minQuota, isAmountsMasked)}
                      maxLabel={formatRupiah(maxQuota, isAmountsMasked)}
                      ariaLabel="Daily Food and Living Quota"
                    />
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 pt-0.5">
                      <div className="relative w-40 shrink-0">
                        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-sans text-text-tertiary">
                          Rp
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          aria-label="Daily Food and Living Quota Amount"
                          value={formatCurrencyInput(quotaDraft)}
                          onChange={(e) => setQuotaDraft(parseCurrencyInput(e.target.value))}
                          className="w-full bg-canvas border border-border rounded-lg pl-8 pr-2.5 py-1.5 font-mono text-xs text-text-primary erp-tabular-currency focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-border-strong"
                        />
                      </div>
                      <input
                        type="text"
                        value={quotaReason}
                        onChange={(e) => setQuotaReason(e.target.value)}
                        placeholder="Reason for budget revision"
                        className="flex-1 min-w-[160px] bg-canvas border border-border rounded-lg px-2.5 py-1.5 text-xs font-sans text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-border-strong"
                      />
                    </div>
                  </div>
                );
              })()}

              {(() => {
                const p1Target = snapshot?.savings ?? 1000000;
                const poolAfterDraft = finalTotalIncome - totalDeductions - routineBillsTotal - quotaDraft;
                const projDeficit = poolAfterDraft < 0 ? Math.abs(poolAfterDraft) : 0;
                const projP1 = poolAfterDraft > 0 ? Math.min(p1Target, poolAfterDraft) : 0;
                const projP2 = poolAfterDraft > p1Target ? poolAfterDraft - p1Target : 0;
                return (
                  <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="rounded-lg border border-border-subtle bg-surface-subtle p-2.5 min-w-0">
                      <div className="text-[11px] font-sans text-text-tertiary">Projected Savings</div>
                      <div className="text-sm font-semibold font-mono text-delta-positive mt-0.5 tabular-nums erp-tabular-currency">
                        {formatRupiah(projP1, isAmountsMasked)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-border-subtle bg-surface-subtle p-2.5 min-w-0">
                      <div className="text-[11px] font-sans text-text-tertiary">Projected Surplus</div>
                      <div className="text-sm font-semibold font-mono text-caution mt-0.5 tabular-nums erp-tabular-currency">
                        {formatRupiah(projP2, isAmountsMasked)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-border-subtle bg-surface-subtle p-2.5 min-w-0">
                      <div className="text-[11px] font-sans text-text-tertiary">Deficit Risk</div>
                      <div
                        className={`text-sm font-semibold font-mono mt-0.5 tabular-nums erp-tabular-currency ${
                          projDeficit > 0 ? "text-urgency" : "text-delta-positive"
                        }`}
                      >
                        {formatRupiah(projDeficit, isAmountsMasked)}
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="lg:col-span-2 flex justify-end">
                <button
                  type="button"
                  onClick={handleApplyQuotaPlan}
                  disabled={isLocked || quotaSaving || !snapshot}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg erp-btn-primary text-xs font-sans font-medium hover:opacity-90 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  {quotaSaving && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
                  <span>{quotaSaving ? "Applying..." : "Apply Quota"}</span>
                </button>
              </div>
            </div>

            {(quotaMsg || quotaError) && (
              <div
                className={`px-3 py-2 rounded-lg border text-xs ${
                  quotaError
                    ? "border-delta-negative/40 bg-[rgba(224,108,83,0.08)] text-delta-negative"
                    : "border-delta-positive/40 bg-[rgba(16,183,141,0.08)] text-delta-positive"
                }`}
              >
                {quotaError || quotaMsg}
              </div>
            )}
          </div>
        </ProgressiveSection>

        <ProgressiveSection
          title={
            locale === "id"
              ? "Dana Cadangan Berkala (Sinking Funds)"
              : locale === "zh"
                ? "年度与不定期专项储备"
                : "Periodic Sinking Funds"
          }
          summary={
            locale === "id"
              ? "Pos cadangan tahunan seperti servis kendaraan, pajak, dan kebutuhan berkala"
              : locale === "zh"
                ? "为年度保险、保养、税费等大额不定期支出提前储备"
                : "Annual and irregular reserve envelopes"
          }
          actionLabel={
            locale === "id" ? "Lihat pos" : locale === "zh" ? "查看储备" : "View envelopes"
          }
          defaultOpen={false}
          variant="hairline"
        >
          <SinkingFundsPanel isLocked={isLocked} />
        </ProgressiveSection>

        <ProgressiveSection
          title={
            locale === "id"
              ? `Riwayat Perubahan Kuota & Target (${month}/${year})`
              : locale === "zh"
                ? `配额与目标变更记录 (${month}/${year})`
                : `Quota & Target Change Log (${month}/${year})`
          }
          summary={
            locale === "id"
              ? `${revisions.length} revisi · ${snapshot?.isManualOverride ? "Penyesuaian Manual" : "Otomatis"}`
              : locale === "zh"
                ? `${revisions.length} 条记录 · ${snapshot?.isManualOverride ? "手动调整" : "自动计算"}`
                : `${revisions.length} revision(s) · ${snapshot?.isManualOverride ? "Manual Override" : "Automatic"}`
          }
          actionLabel={
            locale === "id" ? "Lihat riwayat" : locale === "zh" ? "查看日志" : "View audit trail"
          }
          defaultOpen={false}
          variant="hairline"
        >
          <div className="rounded-xl erp-card overflow-hidden">
            <FormulaEngineSelectorCard />
            {revisions.length === 0 ? (
              <div className="p-5 text-xs text-text-tertiary text-center">
                No quota adjustments recorded for {month}/{year}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-surface-subtle/50 text-[10px] font-mono text-text-tertiary border-b border-border-subtle">
                    <tr>
                      <th className="px-4 py-2">Date</th>
                      <th className="px-4 py-2">Category</th>
                      <th className="px-4 py-2 text-right">Previous</th>
                      <th className="px-4 py-2 text-right">New Value</th>
                      <th className="px-4 py-2 text-right">Delta</th>
                      <th className="px-4 py-2">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {revisions.map((rev) => (
                      <tr key={rev.id} className="hover:bg-surface-hover/40">
                        <td className="px-4 py-2.5 font-mono text-text-tertiary whitespace-nowrap">
                          {new Date(rev.createdAt).toLocaleDateString("en-GB")}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-text-primary whitespace-nowrap">
                          {formatAuditCategoryLabel(rev.category, locale)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-right tabular-nums text-text-secondary">
                          {formatRupiah(rev.previousValue, isAmountsMasked)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-right tabular-nums text-text-primary">
                          {formatRupiah(rev.newValue, isAmountsMasked)}
                        </td>
                        <td
                          className={`px-4 py-2.5 font-mono text-right tabular-nums font-medium ${
                            rev.difference > 0 ? "text-caution" : "text-delta-positive"
                          }`}
                        >
                          {rev.difference >= 0 ? "+" : ""}
                          {formatRupiah(rev.difference, isAmountsMasked)}
                        </td>
                        <td className="px-4 py-2.5 text-text-secondary">{rev.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </ProgressiveSection>
      </div>
        </div>
      )}

      {activeSub === "events" && (
        <div key="events" className="erp-tab-panel-enter">
          <TripEventsPlannerPanel month={month} year={year} isLocked={isLocked} />
        </div>
      )}

      {activeSub === "scenarios" && (
        <div key="scenarios" className="space-y-5 erp-tab-panel-enter">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Scenario and wishlist workspaces"
              className="inline-flex rounded-md border border-border bg-surface p-0.5 text-xs font-sans"
            >
              <button
                type="button"
                role="tab"
                aria-selected={scenarioTool === "cashflow"}
                onClick={() => {
                  setScenarioTool("cashflow");
                  if (typeof window !== "undefined") {
                    const url = new URL(window.location.href);
                    url.searchParams.delete("tool");
                    window.history.replaceState({}, "", url.toString());
                  }
                }}
                className={`px-3.5 py-1.5 rounded transition-colors cursor-pointer ${
                  scenarioTool === "cashflow"
                    ? "bg-surface-active text-text-primary font-medium"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                Cashflow What-If
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={scenarioTool === "wishlist"}
                onClick={() => {
                  setScenarioTool("wishlist");
                  if (typeof window !== "undefined") {
                    const url = new URL(window.location.href);
                    url.searchParams.set("tool", "wishlist");
                    window.history.replaceState({}, "", url.toString());
                  }
                }}
                className={`px-3.5 py-1.5 rounded transition-colors cursor-pointer ${
                  scenarioTool === "wishlist"
                    ? "bg-surface-active text-text-primary font-medium"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                Purchase Wishlist
              </button>
            </div>
          </div>

          {scenarioTool === "cashflow" ? (
            <ScenarioLabClient embedded={true} initialMonth={month} initialYear={year} />
          ) : (
            <CreditWishlistEmbed month={month} year={year} />
          )}
        </div>
      )}
    </div>
  );
}
