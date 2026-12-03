"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import {
  ActiveInstallmentPlanDto,
  CreditCardSummary,
  CreditCardTransaction,
  CreditContract,
  CreditLimitCalculationResult,
  IntelligenceBundleResponse,
  LiabilityMatrixResponse,
  MonthlySnapshot,
  OptimisticMatrixBulkPayload,
  applyOptimisticMatrixBulkPatch,
  fetchCardSummary,
  fetchCardTransactions,
  fetchContracts,
  fetchCreditUsageLimit,
  fetchInstallmentPlans,
  fetchIntelligenceBundle,
  fetchLiabilityMatrix,
  fetchSnapshot,
  getCached,
  setCached,
} from "@/lib/api";
import { usePeriodSlice } from "@/hooks/usePeriodSlice";
import { useIntelligenceBundle } from "@/hooks/useIntelligenceBundle";
import { useSubModule } from "@/hooks/useSubModule";
import { CREDIT_SUB_KEYS, CreditSubKey } from "@/lib/tabs";
import { useLanguage } from "@/context/LanguageContext";
import { PageHeader } from "@/components/primitives/PageHeader";
import { ProgressiveSection } from "@/components/primitives/ProgressiveSection";
import { SubModuleNav } from "@/components/primitives/SubModuleNav";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { formatRupiah } from "@/lib/utils";
import { CreditTabType } from "@/components/credit/CreditTabNav";
import { CreditStudio } from "@/components/credit/CreditStudio";
import { CreditUsageLimitPanel } from "@/components/credit/CreditUsageLimitPanel";
import { SafeSpendSimulatorPanel } from "@/components/credit/matrix/SafeSpendSimulatorPanel";
import { ActiveContractsHub } from "@/components/credit/contracts/ActiveContractsHub";
import { CreditContractsTable } from "@/components/credit/contracts/CreditContractsTable";
import { CreditCommitmentsEmbed } from "@/components/credit/CreditCommitmentsEmbed";
import { OneOffCommitmentsPanel } from "@/components/commitments/OneOffCommitmentsPanel";
import { usePeriod } from "@/context/PeriodContext";
import { PreBoundaryNotice } from "@/components/shell/PreBoundaryNotice";

export interface CreditPeriodData {
  snapshot: MonthlySnapshot | null;
  creditUsageLimit: CreditLimitCalculationResult | null;
  matrixData: LiabilityMatrixResponse | null;
  cardSummary: CreditCardSummary | null;
  cardTransactions: CreditCardTransaction[];
  contracts: CreditContract[];
  installmentPlans: ActiveInstallmentPlanDto[];
}

interface CreditPageClientProps {
  initialMonth: number;
  initialYear: number;
  initialTab: CreditTabType;
  initialTool?: string;
  initialEmpty?: boolean;
  initialData: CreditPeriodData;
}

export function CreditPageClient({
  initialMonth,
  initialYear,
  initialTab,
  initialTool,
  initialEmpty = false,
  initialData,
}: CreditPageClientProps) {
  const { t, locale } = useLanguage();
  const [activeSub, selectSub] = useSubModule<CreditSubKey>(
    CREDIT_SUB_KEYS,
    initialTab === "contracts" ? "simulator" : "matrix",
    {
      overview: "matrix",
      card: "matrix",
      cards: "matrix",
      contracts: "simulator",
      subscriptions: "commitments",
      recurring: "commitments",
      bills: "commitments",
      wishlist: "simulator",
      cutoff: "simulator",
      reconciler: "simulator",
    },
  );
  const [simulatorMode, setSimulatorMode] = useState<"strategy" | "safespend">(
    initialTool === "cutoff" ||
      initialTool === "safespend" ||
      initialTool === "afford"
      ? "safespend"
      : "strategy",
  );
  useEffect(() => {
    if (
      initialTool === "cutoff" ||
      initialTool === "safespend" ||
      initialTool === "afford"
    ) {
      setSimulatorMode("safespend");
    }
  }, [initialTool]);

  const { refreshPeriod } = usePeriod();
  const { month, year, revisionTick, data, setData, isPreBoundary } =
    usePeriodSlice<CreditPeriodData>({
      initialMonth,
      initialYear,
      initialData,
      seedCache: (m, y, d) => {
        if (d.snapshot) setCached(`snapshot:${m}:${y}`, d.snapshot);
        if (d.creditUsageLimit)
          setCached(`creditUsageLimit:${m}:${y}`, d.creditUsageLimit);
        if (d.matrixData) setCached("matrix:10:2026:12", d.matrixData);
        if (d.cardSummary) setCached(`cardSummary:${m}:${y}`, d.cardSummary);
        setCached(`cardTransactions:all:all:${m}:${y}`, d.cardTransactions);
        setCached("creditContracts:active", d.contracts);
        setCached("installmentPlans:all", d.installmentPlans);
      },
      readFromCache: (m, y, prev) => {
        const snapshot = getCached<MonthlySnapshot | null>(`snapshot:${m}:${y}`);
        const creditUsageLimit = getCached<CreditLimitCalculationResult | null>(
          `creditUsageLimit:${m}:${y}`,
        );
        const cardSummary = getCached<CreditCardSummary | null>(
          `cardSummary:${m}:${y}`,
        );
        const cardTransactions = getCached<CreditCardTransaction[]>(
          `cardTransactions:all:all:${m}:${y}`,
        );
        if (
          snapshot === undefined ||
          creditUsageLimit === undefined ||
          cardSummary === undefined ||
          cardTransactions === undefined
        ) {
          return undefined;
        }
        return {
          snapshot,
          creditUsageLimit,
          matrixData:
            getCached<LiabilityMatrixResponse | null>("matrix:10:2026:12") ??
            prev.matrixData,
          cardSummary,
          cardTransactions,
          contracts:
            getCached<CreditContract[]>("creditContracts:active") ??
            prev.contracts,
          installmentPlans:
            getCached<ActiveInstallmentPlanDto[]>("installmentPlans:all") ??
            prev.installmentPlans,
        };
      },
      fetchForPeriod: async (m, y) => {
        const [
          snapshot,
          creditUsageLimit,
          matrixData,
          cardSummary,
          fetchedCardTransactions,
          fetchedContracts,
          fetchedInstallmentPlans,
        ] = await Promise.all([
          fetchSnapshot(m, y),
          fetchCreditUsageLimit(m, y),
          fetchLiabilityMatrix(10, 2026, 12),
          fetchCardSummary(m, y),
          fetchCardTransactions(undefined, undefined, m, y),
          fetchContracts(),
          fetchInstallmentPlans(),
        ]);
        const cardTransactions = initialEmpty ? [] : fetchedCardTransactions;
        const contracts = initialEmpty ? [] : fetchedContracts;
        const installmentPlans = initialEmpty ? [] : fetchedInstallmentPlans;
        setCached(`cardTransactions:all:all:${m}:${y}`, cardTransactions);
        setCached("creditContracts:active", contracts);
        setCached("installmentPlans:all", installmentPlans);
        return {
          snapshot,
          creditUsageLimit,
          matrixData,
          cardSummary,
          cardTransactions,
          contracts,
          installmentPlans,
        };
      },
    });

  useEffect(() => {
    const handleOptimisticBulk = (e: Event) => {
      const payload = (e as CustomEvent<OptimisticMatrixBulkPayload>).detail;
      if (!payload) return;
      setData((prev) => {
        const nextMatrix = applyOptimisticMatrixBulkPatch(prev.matrixData, payload);
        if (nextMatrix) {
          setCached("matrix:10:2026:12", nextMatrix);
        }
        return {
          ...prev,
          matrixData: nextMatrix,
        };
      });
    };
    window.addEventListener("erp:optimistic-matrix-bulk", handleOptimisticBulk);
    return () =>
      window.removeEventListener("erp:optimistic-matrix-bulk", handleOptimisticBulk);
  }, [setData]);

  const { intel } = useIntelligenceBundle(month, year, revisionTick);

  if (isPreBoundary) {
    return <PreBoundaryNotice month={month} year={year} />;
  }

  const {
    snapshot,
    creditUsageLimit,
    matrixData,
    cardSummary,
    cardTransactions,
    contracts,
    installmentPlans,
  } = data;

  const { isAmountsMasked } = usePrivacyMask();
  const isLocked = snapshot?.status === "LOCKED";
  const hasLimitBreach = Boolean(
    creditUsageLimit?.isSafeCeilingExceeded ||
      creditUsageLimit?.isAnyConfiguredLimitExceeded,
  );

  const activeCardSummary =
    cardTransactions.length === 0 && cardSummary
      ? {
          ...cardSummary,
          currentCycleDue: 0,
          totalOutstandingBalance: 0,
          utilizationPercent: 0,
        }
      : cardSummary;

  return (
    <div className="space-y-6 w-full max-w-full">
      <PageHeader
        title={t("nav.credit")}
        subtitle="Monthly bill schedule, card charges, payoff strategy optimizer, and cutoff timing check."
        periodLabel={`${month}/${year}`}
        status={snapshot?.status ?? "DRAFT"}
        statusLabel={isLocked ? "Closed" : "Active Draft"}
        rightActions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/credit?sub=simulator&tool=safespend&month=${month}&year=${year}`}
              className="erp-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-sans font-medium"
            >
              <span>
                {locale === "id"
                  ? "Cek Kuat Beli"
                  : locale === "zh"
                    ? "购买可行性测算"
                    : "Can I Afford This?"}
              </span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
            <Link
              href={`/calendar?sub=import&instrument=CREDIT_CARD&month=${month}&year=${year}`}
              className="erp-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-sans font-medium"
            >
              <span>
                {locale === "id"
                  ? "Rekonsiliasi Mutasi"
                  : locale === "zh"
                    ? "账单对账"
                    : "Reconcile Statement"}
              </span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        }
      />

      <SubModuleNav
        items={[
          { key: "matrix", label: t("sub.credit.matrix") },
          { key: "commitments", label: t("sub.credit.commitments") },
          { key: "simulator", label: t("sub.credit.simulator") },
        ]}
        activeKey={activeSub}
        onSelect={selectSub}
      />

      {activeSub === "matrix" && (
        <div key="matrix" className="space-y-6 erp-tab-panel-enter">
          {creditUsageLimit && (
            <div className="space-y-2.5">
              <ProgressiveSection
                title={
                  locale === "id"
                    ? `Batas Aman Kredit & Cicilan (${month}/${year})`
                    : locale === "zh"
                      ? `信用与分期安全上限 (${month}/${year})`
                      : `Credit & Debt Ceiling Control (${month}/${year})`
                }
                summary={
                  locale === "id"
                    ? `Batas aman maks: ${formatRupiah(creditUsageLimit.ceilingBreakdown.recommendedSafeCombinedCeiling, isAmountsMasked)} · Ideal: ${formatRupiah(creditUsageLimit.ceilingBreakdown.recommendedOptimalCombinedCeiling, isAmountsMasked)}`
                    : locale === "zh"
                      ? `安全上限：${formatRupiah(creditUsageLimit.ceilingBreakdown.recommendedSafeCombinedCeiling, isAmountsMasked)} · 建议值：${formatRupiah(creditUsageLimit.ceilingBreakdown.recommendedOptimalCombinedCeiling, isAmountsMasked)}`
                      : `Safe max ceiling: ${formatRupiah(creditUsageLimit.ceilingBreakdown.recommendedSafeCombinedCeiling, isAmountsMasked)} · Optimal: ${formatRupiah(creditUsageLimit.ceilingBreakdown.recommendedOptimalCombinedCeiling, isAmountsMasked)}`
                }
                actionLabel={
                  locale === "id"
                    ? "Atur batas"
                    : locale === "zh"
                      ? "调整上限"
                      : "Configure limits"
                }
                tone={hasLimitBreach ? "negative" : "default"}
                defaultOpen={hasLimitBreach}
                variant="hairline"
              >
                <CreditUsageLimitPanel limitData={creditUsageLimit} />
              </ProgressiveSection>
            </div>
          )}
          <CreditStudio
            month={month}
            year={year}
            initialTab="matrix"
            initialTool={initialTool}
            isLocked={isLocked}
            creditUsageLimit={creditUsageLimit}
            matrixData={matrixData}
            cardSummary={activeCardSummary}
            cardTransactions={cardTransactions}
            contracts={contracts}
            installmentPlans={installmentPlans}
          />
        </div>
      )}

      {activeSub === "commitments" && (
        <div key="commitments" className="space-y-6 erp-tab-panel-enter">
          <OneOffCommitmentsPanel month={month} year={year} isLocked={isLocked} />
          <CreditCommitmentsEmbed
            month={month}
            year={year}
            snapshot={snapshot}
            cardSummary={activeCardSummary}
            cardTransactions={cardTransactions}
          />
        </div>
      )}

      {activeSub === "simulator" && (
        <div key="simulator" className="space-y-5 erp-tab-panel-enter">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Payoff strategy and safe-spend tools"
              className="inline-flex rounded-md border border-border bg-surface p-0.5 text-xs font-sans"
            >
              <button
                type="button"
                role="tab"
                aria-selected={simulatorMode === "strategy"}
                onClick={() => setSimulatorMode("strategy")}
                className={`px-3.5 py-1.5 rounded transition-colors cursor-pointer ${
                  simulatorMode === "strategy"
                    ? "bg-surface-active text-text-primary font-medium"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                {locale === "id"
                  ? "Strategi Lunas & Kontrak"
                  : locale === "zh"
                    ? "还款策略与合约"
                    : "Payoff Strategy & Contracts"}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={simulatorMode === "safespend"}
                onClick={() => setSimulatorMode("safespend")}
                className={`px-3.5 py-1.5 rounded transition-colors cursor-pointer ${
                  simulatorMode === "safespend"
                    ? "bg-surface-active text-text-primary font-medium"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                {locale === "id"
                  ? "Cek Kuat Beli & Cutoff"
                  : locale === "zh"
                    ? "购买可行性与截止日测算"
                    : "Can I Afford This? · Cutoff"}
              </button>
            </div>

            <Link
              href={`/allocations?month=${month}&year=${year}&sub=scenarios&tool=wishlist`}
              className="inline-flex items-center gap-1.5 text-xs font-sans text-text-secondary hover:text-text-primary transition-colors"
            >
              <span>Purchase Wishlist in Allocations</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>

          {simulatorMode === "strategy" ? (
            <div className="space-y-5">
              <ActiveContractsHub
                contracts={contracts}
                installmentPlans={installmentPlans}
                matrixData={matrixData}
                currentMonth={month}
                currentYear={year}
                initialIntel={intel}
                onSelectSub={(s) => selectSub(s === "matrix" ? "matrix" : "simulator")}
                onMutated={refreshPeriod}
              />

              <ProgressiveSection
                title={
                  locale === "id"
                    ? `Seluruh Kontrak & Cicilan Aktif (${contracts.length + installmentPlans.length})`
                    : locale === "zh"
                      ? `所有进行中的分期与信用合同 (${contracts.length + installmentPlans.length})`
                      : `All Active Installment & Credit Contracts (${contracts.length + installmentPlans.length})`
                }
                summary={
                  locale === "id"
                    ? "Buka daftar lengkap kontrak dan jadwal pembayaran cicilan"
                    : locale === "zh"
                      ? "展开完整合同列表与分期还款计划"
                      : "Expand full contract list and payment schedules"
                }
                actionLabel={
                  locale === "id" ? "Lihat kontrak" : locale === "zh" ? "查看合同" : "View contracts"
                }
                defaultOpen={false}
                variant="hairline"
              >
                <div className="rounded-xl erp-card p-4">
                  <CreditContractsTable
                    contracts={contracts}
                    installmentPlans={installmentPlans}
                    currentMonth={month}
                    currentYear={year}
                  />
                </div>
              </ProgressiveSection>
            </div>
          ) : matrixData ? (
            <SafeSpendSimulatorPanel
              isOpen={true}
              onClose={() => setSimulatorMode("strategy")}
              matrix={matrixData}
              currentMonth={month}
              currentYear={year}
              limitData={creditUsageLimit}
            />
          ) : (
            <div className="rounded-lg border border-border bg-surface p-8 text-center text-xs text-text-tertiary">
              Loading schedule context for cutoff timing check...
            </div>
          )}
        </div>
      )}
    </div>
  );
}
