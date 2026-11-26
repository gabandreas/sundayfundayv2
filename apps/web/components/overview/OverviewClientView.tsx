"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  DailyPacing,
  GlobalConfig,
  IntelligenceBundleResponse,
  KillSwitchResponse,
  MonthlySnapshot,
  OptimisticRoutineSpendPayload,
  SavingsVault,
  Transaction,
  TripEventPlanDto,
  applyOptimisticRoutineSpendPatch,
  fetchGlobalConfig,
  fetchIntelligenceBundle,
  fetchKillSwitches,
  fetchPacing,
  fetchSavingsVault,
  fetchSnapshot,
  fetchTransactions,
  fetchTripEvents,
  getCached,
  setCached,
} from "@/lib/api";
import {
  OverviewExecutiveRibbon,
  OverviewIntelligenceStrip,
} from "@/components/finance/OverviewGoWidgets";
import { usePeriodSlice } from "@/hooks/usePeriodSlice";
import { useLanguage } from "@/context/LanguageContext";
import { CashflowSummaryCard } from "@/components/overview/CashflowSummaryCard";
import { RecentTransactionsTable } from "@/components/overview/RecentTransactionsTable";
import { DeficitAlert } from "@/components/overview/DeficitAlert";
import { SubscriptionKillSwitchBanner } from "@/components/overview/SubscriptionKillSwitchBanner";
import { ClosePeriodModal } from "@/components/overview/ClosePeriodModal";
import { RoutineBillsQuotaCard } from "@/components/overview/RoutineBillsQuotaCard";
import { AdaptiveDailyPacingCard } from "@/components/overview/AdaptiveDailyPacingCard";
import { CoreSavingsCard } from "@/components/overview/CoreSavingsCard";
import { SelfRewardBufferCard } from "@/components/overview/SelfRewardBufferCard";
import { RecordExpenseCard } from "@/components/overview/RecordExpenseCard";
import { BillSettlementChecklistCard } from "@/components/overview/BillSettlementChecklistCard";
import { OverviewDensityWrapper } from "@/components/overview/OverviewDensityWrapper";
import { PreBoundaryNotice } from "@/components/shell/PreBoundaryNotice";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { formatRupiah, formatSnapshotStatus } from "@/lib/utils";

export interface OverviewPeriodData {
  snapshot: MonthlySnapshot | null;
  pacing: DailyPacing | null;
  transactions: Transaction[];
  vault: SavingsVault | null;
  config: GlobalConfig | null;
  killSwitches: KillSwitchResponse | null;
  intelligence?: IntelligenceBundleResponse | null;
}

interface OverviewClientViewProps {
  initialMonth: number;
  initialYear: number;
  initialData: OverviewPeriodData;
}

export function OverviewClientView({
  initialMonth,
  initialYear,
  initialData,
}: OverviewClientViewProps) {
  const { t } = useLanguage();
  const { isAmountsMasked } = usePrivacyMask();
  const [activeTripEvents, setActiveTripEvents] = useState<TripEventPlanDto[]>([]);
  const { month, year, revisionTick, data, setData, isPreBoundary } =
    usePeriodSlice<OverviewPeriodData>({
      initialMonth,
      initialYear,
      initialData,
      seedCache: (m, y, d) => {
        if (d.snapshot) setCached(`snapshot:${m}:${y}`, d.snapshot);
        if (d.pacing) setCached(`pacing:${m}:${y}`, d.pacing);
        setCached(`transactions:${m}:${y}`, d.transactions);
        if (d.vault) setCached("savings:all:all", d.vault);
        if (d.config) setCached("globalConfig", d.config);
        if (d.killSwitches) setCached("killSwitches", d.killSwitches);
        if (d.intelligence) setCached(`intelligence:${m}:${y}:0`, d.intelligence);
      },
      readFromCache: (m, y, prev) => {
        const snapshot = getCached<MonthlySnapshot | null>(`snapshot:${m}:${y}`);
        const pacing = getCached<DailyPacing | null>(`pacing:${m}:${y}`);
        const transactions = getCached<Transaction[]>(`transactions:${m}:${y}`);
        if (
          snapshot === undefined ||
          pacing === undefined ||
          transactions === undefined
        ) {
          return undefined;
        }
        return {
          snapshot,
          pacing,
          transactions,
          vault: getCached<SavingsVault | null>("savings:all:all") ?? prev.vault,
          config: getCached<GlobalConfig | null>("globalConfig") ?? prev.config,
          killSwitches:
            getCached<KillSwitchResponse | null>("killSwitches") ??
            prev.killSwitches,
          intelligence:
            getCached<IntelligenceBundleResponse | null>(`intelligence:${m}:${y}:0`) ??
            null,
        };
      },
      fetchForPeriod: async (m, y) => {
        const [snapshot, pacing, transactions, vault, config, killSwitches, intelligence] =
          await Promise.all([
            fetchSnapshot(m, y),
            fetchPacing(m, y),
            fetchTransactions(m, y),
            fetchSavingsVault(),
            fetchGlobalConfig(),
            fetchKillSwitches(),
            fetchIntelligenceBundle(m, y),
          ]);
        if (config) setCached("globalConfig", config);
        if (killSwitches) setCached("killSwitches", killSwitches);
        return { snapshot, pacing, transactions, vault, config, killSwitches, intelligence };
      },
    });

  useEffect(() => {
    const handleOptimisticRoutine = (e: Event) => {
      const payload = (e as CustomEvent<OptimisticRoutineSpendPayload>).detail;
      if (!payload || payload.month !== month || payload.year !== year) return;
      setData((prev) => {
        const patched = applyOptimisticRoutineSpendPatch(
          prev.pacing,
          prev.transactions,
          payload
        );
        if (patched.pacing) setCached(`pacing:${month}:${year}`, patched.pacing);
        setCached(`transactions:${month}:${year}`, patched.transactions);
        return {
          ...prev,
          pacing: patched.pacing,
          transactions: patched.transactions,
        };
      });
    };
    window.addEventListener("erp:optimistic-routine-spend", handleOptimisticRoutine);
    return () =>
      window.removeEventListener(
        "erp:optimistic-routine-spend",
        handleOptimisticRoutine
      );
  }, [month, year, setData]);

  useEffect(() => {
    let active = true;
    fetchTripEvents(month, year).then((list) => {
      if (!active) return;
      setActiveTripEvents(
        list.filter((e) => e.status === "PLANNING" || e.status === "ACTIVE")
      );
    });
    return () => {
      active = false;
    };
  }, [month, year, revisionTick]);

  useEffect(() => {
    if (data.intelligence && revisionTick === 0) return;
    let active = true;
    fetchIntelligenceBundle(month, year).then((intel) => {
      if (!active || !intel) return;
      setCached(`intelligence:${month}:${year}:0`, intel);
      setData((prev) => ({ ...prev, intelligence: intel }));
    });
    return () => {
      active = false;
    };
  }, [month, year, revisionTick, data.intelligence, setData]);

  if (isPreBoundary) {
    return <PreBoundaryNotice month={month} year={year} />;
  }

  const { snapshot, pacing, transactions, vault, killSwitches, intelligence } = data;
  const trueHourlyWageRp = intelligence?.lifeenergy?.trueNetHourlyWageRp;
  const isLocked = snapshot?.status === "LOCKED";
  const deficitUncovered = snapshot?.deficitUncovered ?? 0;

  const fixedEssentialsTotal =
    (snapshot?.transport ?? 0) +
    (snapshot?.internet ?? 0) +
    (snapshot?.vape ?? 0) +
    (snapshot?.haircut ?? 0);
  const baselineTotal =
    fixedEssentialsTotal + (snapshot?.dailyOperational ?? 0);

  return (
    <div className="space-y-5 w-full max-w-full">
      {/* SECTION A: Top Executive Ribbon */}
      <OverviewExecutiveRibbon intel={intelligence ?? null} />

      {/* Snapshot Period Status Bar (Primary Context Leads) */}
      <div className="flex flex-wrap items-center justify-between gap-y-2 gap-x-4 pb-2.5 border-b border-border-subtle">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-sm font-medium font-sans text-text-primary whitespace-nowrap">
            {pacing?.cycleDateLabel
              ? `Active Cycle: ${pacing.cycleDateLabel}`
              : `Period: ${month}/${year}`}
          </span>
          <span
            className={`px-2 py-0.5 rounded text-[11px] font-sans font-medium border whitespace-nowrap ${
              isLocked
                ? "bg-surface-subtle text-text-tertiary border-border-subtle"
                : "bg-[rgba(16,183,141,0.10)] text-delta-positive border-[rgba(16,183,141,0.25)]"
            }`}
          >
            {formatSnapshotStatus(snapshot?.status)}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {snapshot && (
            <ClosePeriodModal
              snapshotId={snapshot.id}
              month={month}
              year={year}
              isLocked={isLocked}
              actualSavings={snapshot.actualSavings ?? 0}
              savingsTarget={snapshot.savings ?? 0}
              remainingOperational={
                pacing?.remainingBudget ??
                snapshot.actualDailyOperational ??
                0
              }
              deficitUncovered={snapshot.deficitUncovered ?? 0}
              existingPeriodVaultDeposit={
                vault?.periodDepositsByPeriod?.[`${year}-${month}`] ?? 0
              }
            />
          )}
        </div>
      </div>

      {/* Compact Shortfall Notice (single-line strip only when deficitUncovered > 0) */}
      <DeficitAlert deficitUncovered={deficitUncovered} month={month} year={year} />

      {/* Renewal Notice Alert Banner (rendered strictly when action is required) */}
      <SubscriptionKillSwitchBanner initialData={killSwitches} />

      {/* Subtle Shortcut to Post-Payday Payment Strategy */}
      <div className="rounded-lg border border-border-subtle bg-surface/60 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-sans">
        <span className="text-text-secondary">
          Plan upcoming paycheck allocation before paying bills so daily operational cash stays protected.
        </span>
        <Link
          href={`/payroll?sub=closing&month=${month}&year=${year}`}
          className="font-medium text-accent hover:underline shrink-0"
        >
          Post-Payday Payment Strategy -&gt;
        </Link>
      </div>

      {/* Conditional Active Trip / Event Budget Strip */}
      {activeTripEvents.length > 0 && (
        <div className="rounded-lg border border-border bg-surface px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[11px] font-sans font-medium px-2 py-0.5 rounded bg-accent/15 text-accent">
              Active Event Budget
            </span>
            {activeTripEvents.slice(0, 2).map((ev) => (
              <span key={ev.id} className="text-xs font-sans text-text-primary">
                <span className="font-semibold">{ev.title}</span>{" "}
                <span className="font-mono tabular-nums text-text-secondary">
                  ({formatRupiah(ev.metrics.remainingCapRp, isAmountsMasked)} left /{" "}
                  {formatRupiah(ev.plannedCapRp, isAmountsMasked)})
                </span>
              </span>
            ))}
          </div>
          <Link
            href={`/allocations?sub=events&month=${month}&year=${year}`}
            className="text-xs font-sans font-medium text-accent hover:underline"
          >
            Open Event Planner -&gt;
          </Link>
        </div>
      )}

      {/* SECTION 1: ASYMMETRIC OVERVIEW WORKSPACE */}
      <OverviewDensityWrapper
        snapshot={snapshot}
        pacing={pacing}
        vault={vault}
        month={month}
        year={year}
        isLocked={isLocked}
        fixedEssentialsTotal={fixedEssentialsTotal}
      >
        <section className="space-y-3">
          <div className="text-[11px] font-sans text-text-tertiary font-semibold">
            Monthly Budget Overview
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.22fr)_minmax(0,1fr)_minmax(0,1fr)] gap-5 items-stretch">
            {/* 1. Spending Balance & Bank Balance Sync */}
            <div className="order-1 flex flex-col">
              <AdaptiveDailyPacingCard
                pacing={pacing}
                month={month}
                year={year}
                isLocked={isLocked}
                totalOperationalBudget={
                  pacing?.totalOperationalBudget ??
                  snapshot?.actualDailyOperational ??
                  0
                }
                transactions={transactions}
              />
            </div>

            {/* 2. Quick Actions, Savings & Optional Discretionary */}
            <div className="order-2 lg:order-3 flex flex-col">
              <div className="hidden lg:flex flex-col gap-3">
                <CoreSavingsCard snapshot={snapshot} isLocked={isLocked} />
                <SelfRewardBufferCard snapshot={snapshot} isLocked={isLocked} />
                <RecordExpenseCard
                  month={month}
                  year={year}
                  isLocked={isLocked}
                  trueHourlyWageRp={trueHourlyWageRp}
                />
              </div>
              <div className="lg:hidden flex flex-col">
                <RecordExpenseCard
                  month={month}
                  year={year}
                  isLocked={isLocked}
                  trueHourlyWageRp={trueHourlyWageRp}
                />
              </div>
            </div>

            {/* 3. Routine Bills & Living Pool Quota */}
            <div className="order-3 lg:order-2 flex flex-col">
              <RoutineBillsQuotaCard
                snapshot={snapshot}
                pacing={pacing}
                month={month}
                year={year}
                isLocked={isLocked}
                baselineTotal={baselineTotal}
              />
            </div>

            {/* 4. Core Savings & Self-Reward Buffer (Mobile) */}
            <div className="order-4 lg:hidden flex flex-col gap-3">
              <CoreSavingsCard snapshot={snapshot} isLocked={isLocked} />
              <SelfRewardBufferCard snapshot={snapshot} isLocked={isLocked} />
            </div>
          </div>
        </section>
      </OverviewDensityWrapper>

      {/* SECTION C: FINANCIAL OUTLOOK & DEBT PAYOFF TRAJECTORY */}
      <section className="space-y-3">
        <div className="text-[11px] font-sans text-text-tertiary font-semibold">
          {t("intel.outlookTitle")}
        </div>
        <OverviewIntelligenceStrip intel={intelligence ?? null} />
      </section>

      {/* Section D: Cashflow breakdown, bill reservation checklist, and recent transactions */}
      <section className="space-y-4">
        <div className="text-[11px] font-sans text-text-tertiary font-semibold">
          Ledger Activity &amp; Cashflow Breakdown
        </div>

        <BillSettlementChecklistCard
          month={month}
          year={year}
          isLocked={isLocked}
          remainingLivingCash={
            pacing?.remainingBudget ?? snapshot?.actualDailyOperational ?? 0
          }
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="col-span-1 lg:col-span-5">
            {snapshot && <CashflowSummaryCard snapshot={snapshot} pacing={pacing} />}
          </div>

          <div className="col-span-1 lg:col-span-7">
            <RecentTransactionsTable
              transactions={transactions}
              isLocked={isLocked}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
