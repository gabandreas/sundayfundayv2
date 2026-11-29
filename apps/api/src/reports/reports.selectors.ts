import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditSelectors } from '../audit/audit.selectors';
import { AuditService } from '../audit/audit.service';
import { CreditSelectors } from '../credit/credit.selectors';
import { GoBridgeService, WithEngineMeta } from '../calculator/go-bridge.service';
import {
  ExecutiveHorizonResult,
  estimateAnnualTaxTs,
  formatHybridPeriodLabel,
} from '../calculator/hybrid-engine';
import { SaveTaxProfileDto } from './dto/tax-profile.dto';
import {
  SnapshotStatus,
  TransactionType,
  TransactionSourceType,
  CreditCardStatus,
} from '@prisma/client';
import {
  calculatePayroll,
  sumExtraIncome,
  calculateDecemberProratedThr,
  getWorkingDaysCutoffWindow,
  calculateWorkingDaysForConsumptionPeriod,
  mergeStudioHolidayMap,
} from '../calculator/payroll';
import {
  calculateFixedEssentialsRealization,
  calculateOperationalDailySpent,
  calculateTotalDeductions,
  calculateWaterfall,
  sumOperationalRefunds,
} from '../calculator/waterfall';
import {
  calculateLiquidityForecast,
  ExecutiveLiquidityForecastReport,
} from '../calculator/forecasting';
import {
  calculateDailyPacing,
  normalizeDate,
} from '../calculator/pacing';
import { calculateDisciplineScore } from '../calculator/discipline';
import {
  ExecutiveReportPayload,
  ReportScope,
  buildAllocationDiffRows,
  buildRoutineBillsRealizationRows,
  buildMoneyDriversAndSpikes,
  buildComparativeStatement,
  buildAmortizationSchedule,
  formatReportPeriodLabel,
  formatRevisionCategoryLabel,
  formatGovernanceActionLabel,
  formatGovernanceCategoryLabel,
  DossierRevisionItem,
  DossierPeriodAuditItem,
  DossierGovernanceLogItem,
  ItemizedReportCreditCardCharge,
  ItemizedReportDailyExpense,
  AmortizationSliceDetail,
  AmortizationSubscriptionDetail,
} from '../calculator/reports';
import {
  calculateCardDueAmountForMonth,
  calculateCardInstallmentProgress,
} from '../credit/credit.utils';
import { extractPeriodTagFromLabel } from '../savings/savings.utils';
import { resolveStudioConfig } from '../config/studio.defaults';

@Injectable()
export class ReportsSelectors {
  static computePeriodDisciplineScore(
    periodFlags: Array<{ type: string }>,
  ): number {
    const greenCount = periodFlags.filter((f) => f.type === 'GREEN').length;
    const redCount = periodFlags.filter((f) => f.type === 'RED').length;
    return calculateDisciplineScore(greenCount, redCount);
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditSelectors: AuditSelectors,
    private readonly auditService: AuditService,
    private readonly creditSelectors: CreditSelectors,
    private readonly goBridge: GoBridgeService,
  ) {}

  /**
   * Read-only Executive Report generator for `/reports`.
   * Strictly read-only: NEVER creates or mutates a MonthlySnapshot row.
   */
  async getExecutiveReport(
    month: number,
    year: number,
    scope: ReportScope = 'all',
    userId: number = 1,
  ): Promise<ExecutiveReportPayload> {
    const [
      config,
      selectedSnapshot,
      allNonPhantomSnapshots,
      savingsTransactions,
      liabilityMatrix,
      recentLogs,
      bulkBillsForSelected,
      activeCards,
      activeContracts,
      fullAuditReport,
    ] = await Promise.all([
      (await this.prisma.globalConfig.findUnique({ where: { userId } })) ||
        (await this.prisma.globalConfig.findFirst({ where: { userId } })),
      this.prisma.monthlySnapshot.findUnique({
        where: { userId_month_year: { userId, month, year } },
        include: {
          transactions: { orderBy: { date: 'asc' } },
          budgetRevisions: { orderBy: { createdAt: 'asc' } },
        },
      }),
      this.auditSelectors.listHistoricalSnapshots(userId),
      this.prisma.savingsManualTransaction.findMany({
        where: { userId },
        orderBy: { date: 'asc' },
      }),
      this.creditSelectors.getLiabilityMatrix(month, year, 12, userId),
      this.prisma.auditLog.findMany({
        where: {
          userId,
          action: {
            in: [
              'BUDGET_TARGET_REVISED',
              'CREDIT_LIMIT_EXCEEDED',
              'CASH_RECONCILIATION',
              'CLOSE_PERIOD',
              'SAVINGS_TOPUP',
              'SETTLE_CC_INSTALLMENT_EARLY',
              'REBALANCE_SAVINGS_INSTRUMENT',
              'RESTORE_DATABASE_BACKUP',
            ],
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
      this.prisma.monthlyBulkBill.findMany({
        where: { userId, month, year },
      }),
      this.prisma.creditCardTransaction.findMany({
        where: {
          userId,
          status: { in: [CreditCardStatus.ACTIVE, CreditCardStatus.SETTLED] },
        },
        orderBy: { id: 'asc' },
      }),
      this.prisma.creditContract.findMany({
        where: { userId, isActive: true },
        orderBy: { id: 'asc' },
      }),
      this.auditService.getFullReport(userId),
    ]);

    if (!config) {
      throw new NotFoundException('Global configuration not found');
    }

    const cardsById = new Map(activeCards.map((c) => [c.id, c]));

    // Map realized Vault deposits by period "(M/YYYY)" (amount > 0 represents a deposit)
    const vaultDepositsByPeriod = new Map<string, number>();
    const vaultLiquidDepositsByPeriod = new Map<string, number>();
    const vaultRdpuDepositsByPeriod = new Map<string, number>();
    for (const stx of savingsTransactions) {
      if (stx.amount <= 0) continue;
      const tag = extractPeriodTagFromLabel(stx.label);
      if (!tag) continue;
      const key = `${tag.month}/${tag.year}`;
      vaultDepositsByPeriod.set(
        key,
        (vaultDepositsByPeriod.get(key) ?? 0) + stx.amount,
      );
      if (stx.instrumentType === 'INVESTMENT_RDPU') {
        vaultRdpuDepositsByPeriod.set(
          key,
          (vaultRdpuDepositsByPeriod.get(key) ?? 0) + stx.amount,
        );
      } else {
        vaultLiquidDepositsByPeriod.set(
          key,
          (vaultLiquidDepositsByPeriod.get(key) ?? 0) + stx.amount,
        );
      }
    }

    const vaultTotalBalance = savingsTransactions.reduce(
      (sum, t) => sum + t.amount,
      0,
    );
    const vaultLiquidCashBalance = savingsTransactions
      .filter((t) => (t.instrumentType ?? 'LIQUID_CASH') === 'LIQUID_CASH')
      .reduce((sum, t) => sum + t.amount, 0);
    const vaultInvestmentRdpuBalance = savingsTransactions
      .filter((t) => t.instrumentType === 'INVESTMENT_RDPU')
      .reduce((sum, t) => sum + t.amount, 0);

    const computePeriodAuditStats = (m: number, y: number) => {
      const periodFlags = fullAuditReport.flags.filter(
        (f) => f.month === m && f.year === y,
      );
      const greenCount = periodFlags.filter((f) => f.type === 'GREEN').length;
      const redCount = periodFlags.filter((f) => f.type === 'RED').length;
      const score = ReportsSelectors.computePeriodDisciplineScore(periodFlags);
      return {
        disciplineScore: score,
        greenCount,
        redCount,
        flags: periodFlags,
      };
    };

    // ---------------------------------------------------------
    // 1. Build MonthlyClosingStatement for (month, year)
    // ---------------------------------------------------------
    const status: 'DRAFT' | 'LOCKED' | 'UNINITIALIZED' = selectedSnapshot
      ? selectedSnapshot.status === SnapshotStatus.LOCKED
        ? 'LOCKED'
        : 'DRAFT'
      : 'UNINITIALIZED';

    const studioConfig = resolveStudioConfig(userId, config.formulaParamsJson, config);
    const pcCfg = studioConfig.paycycleFormulaConfig;
    const mergedHolidays = mergeStudioHolidayMap(pcCfg.holidayDatesIso);
    const attWindow = {
      startDay: pcCfg.attendanceCutoffStartDay,
      endDay: pcCfg.attendanceCutoffEndDay,
    };
    const isStandardMode = config.profileMode === 'STANDARD_GENERAL';
    const cutoffWindow = getWorkingDaysCutoffWindow(
      month,
      year,
      mergedHolidays,
      attWindow,
    );
    const workingDaysWindowLabel = isStandardMode
      ? `Standard Monthly Cycle (${cutoffWindow.workingDays} working days)`
      : cutoffWindow.windowLabel;

    const findTplName = (slotKey: string, fallback: string) =>
      studioConfig.routineTemplatesTable.find((t) => t.slotKey === slotKey)?.name ||
      fallback;

    const routineCategoryLabels: Record<string, string> = {
      DAILY_OPERATIONAL: 'Daily Living Budget',
      TRANSPORT: findTplName('transport', 'Transport'),
      INTERNET: findTplName('internet', 'Internet & Data'),
      VAPE: findTplName('vape', 'Monthly Supplies'),
      HAIRCUT: findTplName('haircut', 'Personal Grooming'),
    };

    const transactions = selectedSnapshot?.transactions ?? [];
    const extraIncome = sumExtraIncome(transactions);
    const defaultThr =
      month === 12
        ? calculateDecemberProratedThr(
            config.baseSalary + (selectedSnapshot?.salaryAdjustment ?? 0),
          )
        : 0;

    const resolvedWorkingDays = selectedSnapshot
      ? selectedSnapshot.totalWorkingDays > 0
        ? selectedSnapshot.totalWorkingDays
        : calculateWorkingDaysForConsumptionPeriod(month, year, mergedHolidays, attWindow)
      : calculateWorkingDaysForConsumptionPeriod(month, year, mergedHolidays, attWindow);

    const payroll = calculatePayroll({
      baseSalary: config.baseSalary,
      salaryAdjustment: selectedSnapshot?.salaryAdjustment ?? 0,
      totalWorkingDays: resolvedWorkingDays,
      dailyAllowance: config.dailyAllowance,
      cafeteriaDeduction: selectedSnapshot?.cafeteriaDeduction ?? 0,
      thrAmount: selectedSnapshot ? selectedSnapshot.thrAmount : defaultThr,
      bonusAmount: selectedSnapshot?.bonusAmount ?? 0,
      extraIncome,
      laptopAllowance: pcCfg.laptopAllowanceRp ?? config.laptopAllowance,
      bpjsRate: (pcCfg.bpjsRatePercent ?? 3) / 100,
    });

    const incomeTransactions = transactions
      .filter(
        (t) =>
          t.type === TransactionType.INCOME &&
          t.sourceType !== TransactionSourceType.OPERATIONAL_REFUND,
      )
      .map((t) => ({
        id: t.id,
        label: t.label,
        amount: t.amount,
        date: t.date.toISOString(),
      }));

    // Liabilities breakdown for selected period
    let paylaterBills = 0;
    let creditCardBills = 0;
    let personalDebtBills = 0;
    let contractInstallments = 0;
    let manualDeductions = 0;

    if (selectedSnapshot) {
      paylaterBills = transactions
        .filter(
          (t) =>
            t.type === TransactionType.CREDIT_BILL &&
            t.sourceType === TransactionSourceType.BULK_BILL,
        )
        .reduce((s, t) => s + t.amount, 0);
      creditCardBills = transactions
        .filter(
          (t) =>
            t.type === TransactionType.CREDIT_BILL &&
            t.sourceType === TransactionSourceType.CC_TRANSACTION,
        )
        .reduce((s, t) => s + t.amount, 0);
      personalDebtBills = transactions
        .filter(
          (t) =>
            t.type === TransactionType.CREDIT_BILL &&
            t.sourceType === TransactionSourceType.PERSONAL_DEBT,
        )
        .reduce((s, t) => s + t.amount, 0);
      contractInstallments = transactions
        .filter(
          (t) =>
            t.type === TransactionType.CREDIT_BILL &&
            t.sourceType === TransactionSourceType.CONTRACT,
        )
        .reduce((s, t) => s + t.amount, 0);
      manualDeductions = transactions
        .filter((t) => t.type === TransactionType.DEDUCTION)
        .reduce((s, t) => s + t.amount, 0);
    } else {
      paylaterBills = bulkBillsForSelected.reduce(
        (s, b) => s + (b.paylaterAmount ?? 0),
        0,
      );
      personalDebtBills = bulkBillsForSelected.reduce(
        (s, b) => s + (b.personalDebtAmount ?? 0),
        0,
      );
      creditCardBills = Math.round(
        activeCards.reduce(
          (s, c) => s + calculateCardDueAmountForMonth(c, month, year),
          0,
        ),
      );
      const colIdx = year * 12 + (month - 1);
      for (const c of activeContracts) {
        const startIdx = c.startYear * 12 + (c.startMonth - 1);
        const endIdx = startIdx + c.totalTenor - 1;
        if (colIdx >= startIdx && colIdx <= endIdx) {
          contractInstallments += c.monthlyInstallment;
        }
      }
    }

    const currentTargets = {
      dailyOperational:
        selectedSnapshot?.dailyOperational ?? config.dailyOperational,
      transport: selectedSnapshot?.transport ?? config.transport,
      internet: selectedSnapshot?.internet ?? config.internet,
      vape: selectedSnapshot?.vape ?? config.vape,
      haircut: selectedSnapshot?.haircut ?? config.haircut,
      bufferPocket: selectedSnapshot?.bufferPocket ?? 0,
      savings: selectedSnapshot?.savings ?? config.baseSavings,
      selfRewardTarget: selectedSnapshot?.selfRewardTarget ?? 0,
    };

    const fixedTargets = {
      transport: currentTargets.transport,
      internet: currentTargets.internet,
      vape: currentTargets.vape,
      haircut: currentTargets.haircut,
    };

    if (selectedSnapshot) {
      manualDeductions = calculateOperationalDailySpent(
        transactions,
        fixedTargets,
      );
    }

    const totalCreditBills =
      paylaterBills +
      creditCardBills +
      personalDebtBills +
      contractInstallments;
    const totalDeductions = selectedSnapshot
      ? calculateTotalDeductions(
          transactions,
          fixedTargets,
          currentTargets.dailyOperational,
        )
      : totalCreditBills +
        Math.max(0, manualDeductions - currentTargets.dailyOperational);

    const fixedEssentialsRevised =
      currentTargets.transport +
      currentTargets.internet +
      currentTargets.vape +
      currentTargets.haircut;

    const bridgeInflow = Math.max(
      0,
      Math.round(selectedSnapshot?.bridgeInflowAmount ?? 0),
    );
    const totalPoolIncome = payroll.finalTotalIncome + bridgeInflow;

    const rawWaterfall = calculateWaterfall({
      finalTotalIncome: totalPoolIncome,
      totalDeductions,
      savingsTarget: currentTargets.savings,
      selfRewardTarget: currentTargets.selfRewardTarget,
      dailyOperationalTarget: currentTargets.dailyOperational,
      fixedExpenses: fixedEssentialsRevised,
      bufferPocket: currentTargets.bufferPocket,
    });

    const waterfall = selectedSnapshot?.isManualOverride
      ? {
          ...rawWaterfall,
          actualDailyOperational:
            selectedSnapshot.actualDailyOperational ??
            rawWaterfall.actualDailyOperational,
          actualSavings:
            selectedSnapshot.actualSavings ?? rawWaterfall.actualSavings,
          actualSelfReward:
            selectedSnapshot.selfReward ?? rawWaterfall.actualSelfReward,
          selfReward: selectedSnapshot.selfReward ?? rawWaterfall.selfReward,
          deficitUncovered:
            selectedSnapshot.deficitUncovered ?? rawWaterfall.deficitUncovered,
          isDeficit: (selectedSnapshot.deficitUncovered ?? 0) > 0,
        }
      : rawWaterfall;

    const allocationDiffRows = buildAllocationDiffRows({
      globalDefaults: {
        dailyOperational: config.dailyOperational,
        transport: config.transport,
        internet: config.internet,
        vape: config.vape,
        haircut: config.haircut,
        bufferPocket: 0,
        savings: config.baseSavings,
        selfRewardTarget: 0,
      },
      currentTargets,
      actuals: {
        actualDailyOperational: waterfall.actualDailyOperational,
        actualSavings: waterfall.actualSavings,
        actualSelfReward: waterfall.actualSelfReward,
        isDeficit: waterfall.isDeficit,
      },
      revisions: (selectedSnapshot?.budgetRevisions ?? []).map((r) => ({
        category: r.category ?? 'CUSTOM_BUCKET',
        previousValue: r.previousValue,
        newValue: r.newValue,
        createdAt: r.createdAt,
      })),
      customLabels: routineCategoryLabels,
    });

    const fixedEssentialsBaseline = allocationDiffRows
      .filter((r) => r.tier === 'UPFRONT_FIXED')
      .reduce((s, r) => s + r.baselineTarget, 0);
    const fixedEssentialsActual = allocationDiffRows
      .filter((r) => r.tier === 'UPFRONT_FIXED')
      .reduce((s, r) => s + r.actualOutcome, 0);

    const dailyOpRow = allocationDiffRows.find(
      (r) => r.categoryKey === 'DAILY_OPERATIONAL',
    )!;
    const bufferRow = allocationDiffRows.find(
      (r) => r.categoryKey === 'BUFFER',
    )!;
    const savingsRow = allocationDiffRows.find(
      (r) => r.categoryKey === 'SAVINGS',
    )!;
    const rewardRow = allocationDiffRows.find(
      (r) => r.categoryKey === 'SELF_REWARD',
    )!;

    // Pacing for selected period
    const defaultPayoutDay = config.payrollPayoutDay ?? 25;
    const cycleStartDate =
      selectedSnapshot?.payrollPayoutDate ??
      new Date(Date.UTC(year, month - 1, defaultPayoutDay));
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    const nextSnapshot = await this.prisma.monthlySnapshot.findUnique({
      where: { userId_month_year: { userId, month: nextMonth, year: nextYear } },
    });

    const startNorm = normalizeDate(cycleStartDate);
    const startTs = Date.UTC(startNorm.year, startNorm.month - 1, startNorm.day);
    let nextPayoutDate: Date;
    let isEndDateConfirmed = false;
    if (
      nextSnapshot &&
      nextSnapshot.isPayoutDateConfirmed &&
      nextSnapshot.payrollPayoutDate
    ) {
      const nextNorm = normalizeDate(nextSnapshot.payrollPayoutDate);
      const candidateTs = Date.UTC(
        nextNorm.year,
        nextNorm.month - 1,
        nextNorm.day,
      );
      if (candidateTs > startTs) {
        nextPayoutDate = nextSnapshot.payrollPayoutDate;
        isEndDateConfirmed = true;
      } else {
        nextPayoutDate = new Date(
          Date.UTC(nextYear, nextMonth - 1, defaultPayoutDay),
        );
      }
    } else {
      nextPayoutDate = new Date(
        Date.UTC(nextYear, nextMonth - 1, defaultPayoutDay),
      );
    }

    const nextNorm = normalizeDate(nextPayoutDate);
    let nextTs = Date.UTC(nextNorm.year, nextNorm.month - 1, nextNorm.day);
    if (nextTs <= startTs) {
      nextTs = startTs + 30 * 86400000;
    }
    const cycleEndDate = new Date(nextTs - 86400000);

    const fixedEssentialsRealization = calculateFixedEssentialsRealization(
      transactions,
      fixedTargets,
    );
    const operationalRefundsOffset = sumOperationalRefunds(transactions);
    const grossDailyExpensesLogged = transactions
      .filter(
        (t) =>
          t.type === TransactionType.DEDUCTION && !t.fixedEssentialCategory,
      )
      .reduce((s, t) => s + t.amount, 0);

    const totalDailySpent = calculateOperationalDailySpent(
      transactions,
      fixedTargets,
    );

    const pacing = calculateDailyPacing({
      periodMonth: month,
      periodYear: year,
      cycleStartDate,
      cycleEndDate,
      isEndDateConfirmed,
      actualDailyOperational: waterfall.actualDailyOperational,
      dailyOperationalTarget: currentTargets.dailyOperational,
      totalDailySpent,
    });

    const selectedAuditStats = computePeriodAuditStats(month, year);

    const periodKey = `${month}/${year}`;
    const realizedVaultDeposit = vaultDepositsByPeriod.get(periodKey) ?? 0;
    const realizedInVaultLiquidCash =
      vaultLiquidDepositsByPeriod.get(periodKey) ?? 0;
    const realizedInVaultInvestmentRdpu =
      vaultRdpuDepositsByPeriod.get(periodKey) ?? 0;
    const untransferredP1Savings = Math.max(
      0,
      waterfall.actualSavings - realizedVaultDeposit,
    );

    // Itemized Credit Card Charges for the selected period
    const itemizedCreditCardCharges: ItemizedReportCreditCardCharge[] = [];
    if (selectedSnapshot) {
      const ccTxs = transactions.filter(
        (t) =>
          t.type === TransactionType.CREDIT_BILL &&
          t.sourceType === TransactionSourceType.CC_TRANSACTION,
      );
      for (const t of ccTxs) {
        const card = t.sourceId ? cardsById.get(t.sourceId) : undefined;
        const chargeType = (card?.chargeType ?? 'FULL') as
          | 'FULL'
          | 'INSTALLMENT'
          | 'RECURRING';
        const progress = card
          ? calculateCardInstallmentProgress(card, month, year)
          : null;
        const chargeTypeLabel =
          chargeType === 'INSTALLMENT'
            ? 'Installment Plan'
            : chargeType === 'RECURRING'
              ? 'Recurring Subscription'
              : 'One-Time Full Charge';
        const sliceBadge =
          chargeType === 'INSTALLMENT'
            ? (progress?.badgeLabel ?? '1/1')
            : chargeType === 'RECURRING'
              ? 'Monthly Recurring'
              : '1/1 Full';
        const billingMonth = card?.billingMonth ?? month;
        const billingYear = card?.billingYear ?? year;
        const endedAtLabel =
          card?.endedAtMonth && card?.endedAtYear
            ? formatReportPeriodLabel(card.endedAtMonth, card.endedAtYear)
            : null;
        itemizedCreditCardCharges.push({
          id: card?.id ?? t.id,
          label: card?.label ?? t.label,
          category: card?.category ?? 'GENERAL',
          chargeType,
          chargeTypeLabel,
          sliceBadge,
          totalAmount: card
            ? (progress?.totalPrincipalAmount ??
              card.totalAmount ??
              card.amount)
            : t.amount,
          dueAmount: t.amount,
          remainingPrincipalAfterPeriod:
            progress?.remainingPrincipalAfterTarget ?? 0,
          billingMonth,
          billingYear,
          isNewThisPeriod: billingMonth === month && billingYear === year,
          endedAtLabel,
          transactionDate: (card?.transactionDate ?? t.date).toISOString(),
        });
      }
    } else {
      for (const card of activeCards) {
        const due = Math.round(calculateCardDueAmountForMonth(card, month, year));
        if (due <= 0) continue;
        const chargeType = card.chargeType as
          | 'FULL'
          | 'INSTALLMENT'
          | 'RECURRING';
        const progress = calculateCardInstallmentProgress(card, month, year);
        const chargeTypeLabel =
          chargeType === 'INSTALLMENT'
            ? 'Installment Plan'
            : chargeType === 'RECURRING'
              ? 'Recurring Subscription'
              : 'One-Time Full Charge';
        const sliceBadge =
          chargeType === 'INSTALLMENT'
            ? (progress.badgeLabel ?? '1/1')
            : chargeType === 'RECURRING'
              ? 'Monthly Recurring'
              : '1/1 Full';
        const endedAtLabel =
          card.endedAtMonth && card.endedAtYear
            ? formatReportPeriodLabel(card.endedAtMonth, card.endedAtYear)
            : null;
        itemizedCreditCardCharges.push({
          id: card.id,
          label: card.label,
          category: card.category,
          chargeType,
          chargeTypeLabel,
          sliceBadge,
          totalAmount:
            progress.totalPrincipalAmount ?? card.totalAmount ?? card.amount,
          dueAmount: due,
          remainingPrincipalAfterPeriod: progress.remainingPrincipalAfterTarget,
          billingMonth: card.billingMonth,
          billingYear: card.billingYear,
          isNewThisPeriod:
            card.billingMonth === month && card.billingYear === year,
          endedAtLabel,
          transactionDate: card.transactionDate.toISOString(),
        });
      }
    }

    // Itemized manual daily expenses, routine bill logs, and refunds
    const fixedCategoryLabels: Record<string, string> = routineCategoryLabels;
    const itemizedDailyExpenses: ItemizedReportDailyExpense[] = transactions
      .filter(
        (t) =>
          t.type === TransactionType.DEDUCTION ||
          t.sourceType === TransactionSourceType.OPERATIONAL_REFUND,
      )
      .map((t) => {
        if (t.sourceType === TransactionSourceType.OPERATIONAL_REFUND) {
          return {
            id: t.id,
            label: t.label,
            amount: t.amount,
            signedAmount: -t.amount,
            date: t.date.toISOString(),
            kind: 'OPERATIONAL_REFUND' as const,
            kindLabel: 'Refund / Patungan Offset',
            fixedEssentialCategory: null,
            fixedEssentialCategoryLabel: null,
          };
        }
        if (t.fixedEssentialCategory) {
          return {
            id: t.id,
            label: t.label,
            amount: t.amount,
            signedAmount: t.amount,
            date: t.date.toISOString(),
            kind: 'FIXED_ESSENTIAL_EXPENSE' as const,
            kindLabel: 'Routine Bill Realization',
            fixedEssentialCategory: t.fixedEssentialCategory,
            fixedEssentialCategoryLabel:
              fixedCategoryLabels[t.fixedEssentialCategory] ??
              t.fixedEssentialCategory,
          };
        }
        return {
          id: t.id,
          label: t.label,
          amount: t.amount,
          signedAmount: t.amount,
          date: t.date.toISOString(),
          kind: 'OPERATIONAL_EXPENSE' as const,
          kindLabel: 'Daily Living Spend',
          fixedEssentialCategory: null,
          fixedEssentialCategoryLabel: null,
        };
      });

    const routineBillsRealization = buildRoutineBillsRealizationRows(
      allocationDiffRows,
      fixedEssentialsRealization,
      routineCategoryLabels,
    );

    // Resolve immediately preceding snapshot (M-1) for MoM spike analysis
    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYear = month === 1 ? year - 1 : year;
    const prevSnap = allNonPhantomSnapshots.find(
      (s) => s.month === prevMonth && s.year === prevYear,
    );
    let previousPeriodForDrivers: Parameters<
      typeof buildMoneyDriversAndSpikes
    >[0]['previousPeriod'] = null;

    if (prevSnap) {
      const pTxs = prevSnap.transactions ?? [];
      const prevPaylater = pTxs
        .filter(
          (t) =>
            t.type === TransactionType.CREDIT_BILL &&
            t.sourceType === TransactionSourceType.BULK_BILL,
        )
        .reduce((s, t) => s + t.amount, 0);
      const prevCc = pTxs
        .filter(
          (t) =>
            t.type === TransactionType.CREDIT_BILL &&
            t.sourceType === TransactionSourceType.CC_TRANSACTION,
        )
        .reduce((s, t) => s + t.amount, 0);
      const prevPersonalDebt = pTxs
        .filter(
          (t) =>
            t.type === TransactionType.CREDIT_BILL &&
            t.sourceType === TransactionSourceType.PERSONAL_DEBT,
        )
        .reduce((s, t) => s + t.amount, 0);
      const prevContracts = pTxs
        .filter(
          (t) =>
            t.type === TransactionType.CREDIT_BILL &&
            t.sourceType === TransactionSourceType.CONTRACT,
        )
        .reduce((s, t) => s + t.amount, 0);
      const prevManualDed = calculateOperationalDailySpent(pTxs, {
        transport: prevSnap.transport,
        internet: prevSnap.internet,
        vape: prevSnap.vape,
        haircut: prevSnap.haircut,
      });

      previousPeriodForDrivers = {
        periodLabel: formatReportPeriodLabel(prevMonth, prevYear),
        finalTotalIncome: prevSnap.finalTotalIncome ?? 0,
        paylaterBills: prevPaylater,
        creditCardBills: prevCc,
        personalDebtBills: prevPersonalDebt,
        contractInstallments: prevContracts,
        totalCreditBills:
          prevPaylater + prevCc + prevPersonalDebt + prevContracts,
        dailyOperational: prevSnap.actualDailyOperational ?? 0,
        manualDeductions: prevManualDed,
        actualSavings: prevSnap.actualSavings ?? 0,
      };
    }

    const periodLabel = formatReportPeriodLabel(month, year);
    const driversAndSpikes = buildMoneyDriversAndSpikes({
      periodLabel,
      finalTotalIncome: totalPoolIncome,
      paylaterBills,
      creditCardBills,
      personalDebtBills,
      contractInstallments,
      totalCreditBills,
      fixedEssentialsRevised,
      dailyOperationalBaseline: dailyOpRow.baselineTarget,
      dailyOperationalRevised: dailyOpRow.revisedTarget,
      actualDailyOperational: waterfall.actualDailyOperational,
      manualDeductions,
      actualSavings: waterfall.actualSavings,
      savingsRevised: savingsRow.revisedTarget,
      isDeficit: waterfall.isDeficit,
      deficitUncovered: waterfall.deficitUncovered,
      newCreditCardChargesInPeriod: itemizedCreditCardCharges
        .filter((c) => c.isNewThisPeriod)
        .map((c) => ({ label: c.label, dueAmount: c.dueAmount })),
      allocationDiffRows,
      previousPeriod: previousPeriodForDrivers,
    });

    const livingAndRoutineSpend =
      fixedEssentialsActual +
      waterfall.actualDailyOperational +
      bufferRow.actualOutcome +
      manualDeductions;
    const netSavedAndLeftover =
      waterfall.actualSavings +
      waterfall.actualSelfReward -
      waterfall.deficitUncovered;
    const incomeDenom = Math.max(1, totalPoolIncome);

    let vaultTransferStatus:
      | 'TRANSFERRED'
      | 'PARTIAL'
      | 'PENDING'
      | 'NO_SAVINGS_FUNDED' = 'NO_SAVINGS_FUNDED';
    let vaultTransferLabel = 'No Core Savings Funded';
    if (waterfall.actualSavings > 0) {
      if (realizedVaultDeposit >= waterfall.actualSavings) {
        vaultTransferStatus = 'TRANSFERRED';
        vaultTransferLabel = 'Transferred to Savings';
      } else if (realizedVaultDeposit > 0) {
        vaultTransferStatus = 'PARTIAL';
        vaultTransferLabel = 'Partially Transferred to Savings';
      } else {
        vaultTransferStatus = 'PENDING';
        vaultTransferLabel = 'Pending Savings Transfer';
      }
    }

    const formatShortUtc = (d: Date) => {
      const n = normalizeDate(d);
      const mNames = [
        'Jan',
        'Feb',
        'Mar',
        'Apr',
        'May',
        'Jun',
        'Jul',
        'Aug',
        'Sep',
        'Oct',
        'Nov',
        'Dec',
      ];
      return `${n.day} ${mNames[Math.max(0, Math.min(11, n.month - 1))]} ${n.year}`;
    };

    const verdictStatus: 'SURPLUS' | 'BREAKEVEN' | 'DEFICIT' =
      waterfall.isDeficit
        ? 'DEFICIT'
        : netSavedAndLeftover > 0
          ? 'SURPLUS'
          : 'BREAKEVEN';
    const verdictHeadline =
      verdictStatus === 'DEFICIT'
        ? `Deficit Period: Uncovered Shortfall of Rp ${waterfall.deficitUncovered.toLocaleString('id-ID')}`
        : verdictStatus === 'SURPLUS'
          ? `Surplus Period: Net Saved & Leftover Rp ${netSavedAndLeftover.toLocaleString('id-ID')}`
          : 'Breakeven Period: All Upfront Bills & Living Costs Covered';
    const verdictDescription =
      verdictStatus === 'DEFICIT'
        ? 'Total upfront debt bills and living obligations exceeded your Money In this month. Core Savings and Flexible Surplus allocations were paused at Rp 0.'
        : `All upfront debt bills and living pools were funded in full, leaving Rp ${waterfall.actualSavings.toLocaleString('id-ID')} for Core Savings and Rp ${waterfall.actualSelfReward.toLocaleString('id-ID')} for Flexible Surplus.`;

    const closingStatement = {
      month,
      year,
      periodLabel,
      workingDaysWindowLabel,
      status,
      generatedAtIso: new Date().toISOString(),
      payroll: {
        ...payroll,
        incomeTransactions,
      },
      upfrontAndWaterfall: {
        paylaterBills,
        creditCardBills,
        personalDebtBills,
        contractInstallments,
        totalCreditBills,
        manualDeductions,
        totalDeductions,
        fixedEssentialsBaseline,
        fixedEssentialsRevised,
        fixedEssentialsActual,
        dailyOperationalBaseline: dailyOpRow.baselineTarget,
        dailyOperationalRevised: dailyOpRow.revisedTarget,
        actualDailyOperational: waterfall.actualDailyOperational,
        bufferPocketBaseline: bufferRow.baselineTarget,
        bufferPocketRevised: bufferRow.revisedTarget,
        actualBufferPocket: bufferRow.actualOutcome,
        savingsBaseline: savingsRow.baselineTarget,
        savingsRevised: savingsRow.revisedTarget,
        actualSavings: waterfall.actualSavings,
        selfRewardBaseline: rewardRow.baselineTarget,
        selfRewardRevised: rewardRow.revisedTarget,
        actualSelfReward: waterfall.actualSelfReward,
        availableFunds: waterfall.availableFunds,
        deficitUncovered: waterfall.deficitUncovered,
        isDeficit: waterfall.isDeficit,
        netRetainedSurplus: netSavedAndLeftover,
        allocationDiffRows,
      },
      pacing,
      governance: {
        disciplineScore: selectedAuditStats.disciplineScore,
        overallDisciplineScore: fullAuditReport.healthScorecard.disciplineScore,
        greenCount: selectedAuditStats.greenCount,
        yellowCount: 0,
        redCount: selectedAuditStats.redCount,
        ccUsage: creditCardBills,
        ccUsageLimit: selectedSnapshot?.ccUsageLimit ?? config.ccUsageLimit ?? 0,
        paylaterUsage: paylaterBills,
        paylaterUsageLimit:
          selectedSnapshot?.paylaterUsageLimit ?? config.paylaterUsageLimit ?? 0,
        budgetRevisionCount: selectedSnapshot?.budgetRevisions.length ?? 0,
        realizedVaultDeposit,
        untransferredP1Savings,
      },
      moneyCycle: {
        kpis: {
          totalMoneyIn: totalPoolIncome,
          netPaycheck: payroll.netSalaryIncome,
          extraInflow:
            payroll.thrAmount +
            payroll.bonusAmount +
            extraIncome +
            bridgeInflow,
          totalDebtAndBillsPaid: totalCreditBills,
          debtShareOfIncomePercent:
            totalPoolIncome > 0
              ? Math.round((totalCreditBills / totalPoolIncome) * 1000) / 10
              : 0,
          livingAndRoutineSpend,
          livingShareOfIncomePercent:
            totalPoolIncome > 0
              ? Math.round((livingAndRoutineSpend / totalPoolIncome) * 1000) / 10
              : 0,
          netSavedAndLeftover,
        },
        driversAndSpikes,
        paydayChecklist: {
          creditDueDay: config.creditDueDay ?? 11,
          paylaterDueDay: config.payrollPayoutDay ?? 25,
          step1SetAsideForDebt: {
            totalAmount: totalCreditBills,
            paylaterAmount: paylaterBills,
            creditCardAmount: creditCardBills,
            personalDebtAmount: personalDebtBills,
            contractInstallmentsAmount: contractInstallments,
          },
          step2KeepInOperationalAccount: {
            totalAmount:
              fixedEssentialsActual +
              waterfall.actualDailyOperational +
              bufferRow.actualOutcome,
            fixedRoutinePoolAmount: fixedEssentialsActual,
            fundedDailyLivingAmount: waterfall.actualDailyOperational,
            bufferPocketAmount: bufferRow.actualOutcome,
          },
          step3TransferToSavingsVault: {
            fundedP1Savings: waterfall.actualSavings,
            realizedInVault: realizedVaultDeposit,
            pendingTransferAmount: untransferredP1Savings,
            transferStatus: vaultTransferStatus,
            statusLabel: vaultTransferLabel,
          },
          step4FreeSelfRewardAllowance: {
            fundedP2Allowance: waterfall.actualSelfReward,
          },
        },
        itemizedCreditCardCharges,
        routineBillsRealization,
        dailyLiving: {
          initialPlan: dailyOpRow.baselineTarget,
          currentMonthlyCap: dailyOpRow.revisedTarget,
          fundedAmount: waterfall.actualDailyOperational,
          grossDailyExpensesLogged,
          fixedEssentialOverage: fixedEssentialsRealization.totalOverage,
          operationalRefundsOffset,
          netDailySpendUsed: totalDailySpent,
          remainingOperationalCash: pacing.remainingBudget,
          safeToSpendToday: pacing.safeToSpendToday,
          baselineDailyRate: pacing.baselineDailyRate,
          daysInCycle: pacing.daysInCycle,
          daysPassed: pacing.daysPassed,
          daysRemaining: pacing.daysRemaining,
          cycleDateLabel: `${formatShortUtc(cycleStartDate)} – ${formatShortUtc(cycleEndDate)}`,
          isEndDateConfirmed,
          pacingStatus: pacing.pacingStatus,
          itemizedDailyExpenses,
        },
        savingsBottomLine: {
          p1Target: savingsRow.revisedTarget,
          p1Baseline: savingsRow.baselineTarget,
          p1Funded: waterfall.actualSavings,
          realizedInVaultTotal: realizedVaultDeposit,
          realizedInVaultLiquidCash,
          realizedInVaultInvestmentRdpu,
          untransferredP1Savings,
          vaultTotalBalance,
          vaultLiquidCashBalance,
          vaultInvestmentRdpuBalance,
          p2Target: rewardRow.revisedTarget,
          p2Funded: waterfall.actualSelfReward,
          netSavedAndLeftover,
          isDeficit: waterfall.isDeficit,
          deficitUncovered: waterfall.deficitUncovered,
          verdictStatus,
          verdictHeadline,
          verdictDescription,
        },
      },
    };

    // ---------------------------------------------------------
    // 2. Build MultiPeriodComparativeStatement & Dossier Audits
    // ---------------------------------------------------------
    const scopedSnapshots =
      scope === 'locked'
        ? allNonPhantomSnapshots.filter(
            (s) => s.status === SnapshotStatus.LOCKED,
          )
        : allNonPhantomSnapshots;

    const comparativeRawRows = scopedSnapshots.map((s) => {
      const txs = s.transactions ?? [];
      const creditBillsAmount = txs
        .filter((t) => t.type === TransactionType.CREDIT_BILL)
        .reduce((sum, t) => sum + t.amount, 0);
      const manualDeductionsAmount = calculateOperationalDailySpent(txs, {
        transport: s.transport,
        internet: s.internet,
        vape: s.vape,
        haircut: s.haircut,
      });
      const fixedTarget = s.transport + s.internet + s.vape + s.haircut;
      const deficit = s.deficitUncovered ?? 0;
      const actualDailyOp = s.actualDailyOperational ?? 0;
      const isDeficit = deficit > 0 && actualDailyOp === 0;
      const fixedEssentialsAmount = isDeficit ? 0 : fixedTarget;
      const bufferPocketAmount = isDeficit ? 0 : s.bufferPocket;
      const auditStats = computePeriodAuditStats(s.month, s.year);

      return {
        month: s.month,
        year: s.year,
        status: (s.status === SnapshotStatus.LOCKED ? 'LOCKED' : 'DRAFT') as
          | 'DRAFT'
          | 'LOCKED',
        finalTotalIncome: s.finalTotalIncome ?? 0,
        creditBillsAmount,
        manualDeductionsAmount,
        fixedEssentialsAmount,
        actualDailyOperational: actualDailyOp,
        bufferPocketAmount,
        actualSavings: s.actualSavings ?? 0,
        selfReward: s.selfReward ?? 0,
        deficitUncovered: deficit,
        disciplineScore: auditStats.disciplineScore,
        realizedVaultAmount:
          vaultDepositsByPeriod.get(`${s.month}/${s.year}`) ?? 0,
      };
    });

    const comparativeStatement = buildComparativeStatement(
      scope,
      comparativeRawRows,
    );

    // ---------------------------------------------------------
    // 3. Build LiabilityAmortizationSchedule from LiabilityMatrix
    // ---------------------------------------------------------
    const rawScheduleMonths = liabilityMatrix.columns.map((col) => {
      const paylaterAmount =
        liabilityMatrix.payLaterRow.cells[col.key]?.amount ?? 0;
      const creditCardAmount =
        liabilityMatrix.creditCardRow.cells[col.key]?.amount ?? 0;
      const personalDebtAmount =
        liabilityMatrix.personalDebtRow.cells[col.key]?.amount ?? 0;
      const contractInstallmentsAmount = liabilityMatrix.contractRows.reduce(
        (s, r) => s + (r.cells[col.key]?.amount ?? 0),
        0,
      );

      const activeInstallmentSlices: AmortizationSliceDetail[] = [];
      const activeSubscriptions: AmortizationSubscriptionDetail[] = [];

      for (const card of activeCards) {
        const due = Math.round(
          calculateCardDueAmountForMonth(card, col.month, col.year),
        );
        if (due <= 0) continue;

        if (card.chargeType === 'INSTALLMENT') {
          const prog = calculateCardInstallmentProgress(
            card,
            col.month,
            col.year,
          );
          activeInstallmentSlices.push({
            label: card.label,
            amount: due,
            sliceBadge:
              prog.badgeLabel ??
              `${prog.paidSlicesThroughTarget}/${prog.totalTenor}`,
            isFinalSlice: prog.remainingSlicesAfterTarget === 0,
            sourceKind: 'CC_INSTALLMENT',
          });
        } else if (card.chargeType === 'RECURRING') {
          const endedAtLabel =
            card.endedAtMonth && card.endedAtYear
              ? formatReportPeriodLabel(card.endedAtMonth, card.endedAtYear)
              : null;
          const isFinalMonth =
            card.endedAtMonth === col.month && card.endedAtYear === col.year;
          activeSubscriptions.push({
            label: card.label,
            amount: due,
            endedAtLabel,
            isFinalMonth,
          });
        }
      }

      const colSerial = col.year * 12 + (col.month - 1);
      for (const c of activeContracts) {
        const startSerial = c.startYear * 12 + (c.startMonth - 1);
        const endSerial = startSerial + c.totalTenor - 1;
        if (colSerial >= startSerial && colSerial <= endSerial) {
          const sliceNum = colSerial - startSerial + 1;
          activeInstallmentSlices.push({
            label: c.label,
            amount: c.monthlyInstallment,
            sliceBadge: `${sliceNum}/${c.totalTenor}`,
            isFinalSlice: sliceNum === c.totalTenor,
            sourceKind: 'CONTRACT',
          });
        }
      }

      return {
        month: col.month,
        year: col.year,
        paylaterAmount,
        creditCardAmount,
        personalDebtAmount,
        contractInstallmentsAmount,
        activeInstallmentSlices,
        activeSubscriptions,
      };
    });

    const amortizationSchedule = buildAmortizationSchedule(
      month,
      year,
      rawScheduleMonths,
    );

    // ---------------------------------------------------------
    // 4. Build BudgetRevisionAndDisciplineDossier
    // ---------------------------------------------------------
    const scopedPeriodSet = new Set(
      scopedSnapshots.map((s) => `${s.month}/${s.year}`),
    );
    const allRevisions = await this.prisma.budgetRevision.findMany({
      where: { snapshot: { userId } },
      orderBy: { createdAt: 'desc' },
    });

    const revisions: DossierRevisionItem[] = allRevisions
      .filter((r) => scopedPeriodSet.has(`${r.month}/${r.year}`))
      .map((r) => ({
        id: r.id,
        month: r.month,
        year: r.year,
        periodLabel: formatReportPeriodLabel(r.month, r.year),
        category: r.category ?? 'CUSTOM_BUCKET',
        categoryLabel: r.bucketLabel ?? formatRevisionCategoryLabel(r.category ?? 'CUSTOM_BUCKET'),
        previousValue: r.previousValue,
        newValue: r.newValue,
        difference: r.difference,
        reason: r.reason,
        createdAt: r.createdAt.toISOString(),
      }));

    const periodAudits: DossierPeriodAuditItem[] = scopedSnapshots.map((s) => {
      const stats = computePeriodAuditStats(s.month, s.year);
      return {
        month: s.month,
        year: s.year,
        periodLabel: formatReportPeriodLabel(s.month, s.year),
        status: s.status === SnapshotStatus.LOCKED ? 'LOCKED' : 'DRAFT',
        disciplineScore: stats.disciplineScore,
        greenCount: stats.greenCount,
        redCount: stats.redCount,
        flags: stats.flags,
      };
    });

    const recentGovernanceLogs: DossierGovernanceLogItem[] = recentLogs.map(
      (l) => ({
        id: l.id,
        action: l.action,
        actionLabel: formatGovernanceActionLabel(l.action),
        category: l.category,
        categoryLabel: formatGovernanceCategoryLabel(l.category),
        severity: l.severity,
        summary: l.summary,
        details: l.details,
        month: l.month,
        year: l.year,
        createdAt: l.createdAt.toISOString(),
      }),
    );

    const liquidityForecast = await this.getLiquidityForecast(month, year, 3, userId);

    const historyMatrix = await this.creditSelectors.getLiabilityMatrix(
      7,
      2026,
      24,
      userId,
    );
    const allMatrixLineItems = Object.values(historyMatrix.lineItemsPerMonth ?? {})
      .flat()
      .sort((a, b) => a.year - b.year || a.month - b.month || a.id - b.id);
    const creditCardScheduleItems = (historyMatrix.columns ?? []).flatMap((col) => {
      const cell = historyMatrix.creditCardRow.cells[col.key];
      const items = cell?.items ?? [];
      return items.map((cc) => ({
        id: cc.id,
        periodMonth: col.month,
        periodYear: col.year,
        periodLabel: formatReportPeriodLabel(col.month, col.year),
        label: cc.label,
        chargeType: cc.chargeType,
        amount: cc.amount,
        sliceBadge: cc.sliceBadge,
        endedAtLabel: cc.endedAtLabel,
        dueDateIso: cc.dueDateIso,
        settlementState: cc.settlementState,
        isSettled: cc.isSettled,
      }));
    });
    const activeContractsSummary = (historyMatrix.activeInstallmentPlans ?? []).map(
      (p) => ({
        id: p.id,
        source: p.source,
        category: p.category,
        title: p.title,
        merchantOrPlatform: p.merchantOrPlatform,
        principalAmount: Math.round(p.principalAmount),
        monthlyInstallment: Math.round(p.monthlyInstallment),
        totalTenor: p.totalTenor,
        remainingPrincipal: Math.round(p.remainingPrincipal),
        payoffMonth: p.payoffMonth,
        payoffYear: p.payoffYear,
        payoffDateLabel: p.payoffDateLabel,
      }),
    );

    const rawHorizonPeriods = comparativeStatement.periods.map((p) => ({
      month: p.month,
      year: p.year,
      periodLabel: formatHybridPeriodLabel(p.month, p.year),
      finalTotalIncome: Math.round(p.finalTotalIncome),
      totalDebt: Math.round(p.creditBillsAmount),
      fixedEssentials: Math.round(p.fixedEssentialsAmount),
      actualDailyOperational: Math.round(p.actualDailyOperational),
      bufferPocket: Math.round(p.bufferPocketAmount),
      actualSavings: Math.round(p.actualSavings),
      selfReward: Math.round(p.selfReward),
      deficitUncovered: Math.round(p.deficitUncovered),
      daysInCycle: 30,
    }));
    const hasSelectedInHorizon = rawHorizonPeriods.some(
      (p) => p.month === month && p.year === year,
    );
    const periodHorizonInputs = hasSelectedInHorizon
      ? rawHorizonPeriods
      : [
          ...rawHorizonPeriods,
          {
            month,
            year,
            periodLabel: formatHybridPeriodLabel(month, year),
            finalTotalIncome: Math.round(closingStatement.moneyCycle.kpis.totalMoneyIn),
            totalDebt: Math.round(closingStatement.upfrontAndWaterfall.totalCreditBills),
            fixedEssentials: Math.round(closingStatement.upfrontAndWaterfall.fixedEssentialsActual),
            actualDailyOperational: Math.round(closingStatement.upfrontAndWaterfall.actualDailyOperational),
            bufferPocket: Math.round(closingStatement.upfrontAndWaterfall.actualBufferPocket),
            actualSavings: Math.round(closingStatement.upfrontAndWaterfall.actualSavings),
            selfReward: Math.round(closingStatement.upfrontAndWaterfall.actualSelfReward),
            deficitUncovered: Math.round(closingStatement.upfrontAndWaterfall.deficitUncovered),
            daysInCycle: Math.max(1, closingStatement.moneyCycle.dailyLiving.daysInCycle || 30),
          },
        ];
    const contractHorizonInputs = (historyMatrix.activeInstallmentPlans ?? []).map((p) => ({
      id: p.id,
      title: p.title,
      category: p.category,
      merchantOrPlatform: p.merchantOrPlatform,
      monthlyInstallment: Math.round(p.monthlyInstallment),
      principalAmount: Math.round(p.principalAmount),
      remainingPrincipal: Math.round(p.remainingPrincipal),
      remainingSlices:
        p.monthlyInstallment > 0
          ? Math.max(1, Math.round(p.remainingPrincipal / p.monthlyInstallment))
          : 1,
      totalTenor: p.totalTenor,
      payoffMonth: p.payoffMonth,
      payoffYear: p.payoffYear,
      payoffDateLabel: p.payoffDateLabel,
    }));

    const horizonMetrics = await this.goBridge.buildExecutiveHorizon({
      selectedMonth: month,
      selectedYear: year,
      periods: periodHorizonInputs,
      contracts: contractHorizonInputs,
    });

    const selectedKey = `${year}-${month}`;
    const settlementTotalsForSelectedPeriod =
      historyMatrix.settlementSummaryPerMonth?.[selectedKey] ??
      liabilityMatrix.settlementSummaryPerMonth?.[selectedKey] ?? {
        totalDue: Math.round(closingStatement.upfrontAndWaterfall.totalCreditBills),
        paidAmount: 0,
        reservedAmount: 0,
        unpaidAmount: Math.round(closingStatement.upfrontAndWaterfall.totalCreditBills),
        bankHoldNeeded: Math.round(closingStatement.upfrontAndWaterfall.totalCreditBills),
      };

    return {
      selectedMonth: month,
      selectedYear: year,
      scope,
      profileMode: (config.profileMode as any) ?? 'SUPERADMIN_BESPOKE',
      closingStatement,
      comparativeStatement,
      amortizationSchedule,
      dossier: {
        revisions,
        periodAudits,
        recentGovernanceLogs,
      },
      liquidityForecast,
      liabilityLineItems: allMatrixLineItems.map((li) => ({
        id: li.id,
        month: li.month,
        year: li.year,
        periodLabel: formatReportPeriodLabel(li.month, li.year),
        category: li.category,
        title: li.title,
        merchantOrPlatform: li.merchantOrPlatform,
        principalAmount: Math.round(li.principalAmount),
        monthlyAmount: Math.round(li.monthlyAmount),
        tenorMonths: li.tenorMonths,
        installmentIndex: li.installmentIndex,
        dueDay: li.dueDay,
        dueDateIso: li.dueDateIso,
        settlementState: li.settlementState,
        isSettled: li.isSettled,
        parentContractId: li.parentContractId,
        notes: li.notes,
      })),
      creditCardScheduleItems,
      activeContractsSummary,
      settlementTotalsForSelectedPeriod,
      horizonMetrics,
    };
  }

  async getExecutiveHorizon(
    month: number,
    year: number,
    scope: ReportScope = 'all',
    userId: number = 1,
  ): Promise<WithEngineMeta<ExecutiveHorizonResult>> {
    const report = await this.getExecutiveReport(month, year, scope, userId);
    if (report.horizonMetrics) {
      return {
        ...report.horizonMetrics,
        engineSource:
          (report.horizonMetrics as any).engineSource ?? 'TS_MIRROR',
      };
    }
    return this.goBridge.buildExecutiveHorizon({
      selectedMonth: month,
      selectedYear: year,
      periods: [],
      contracts: [],
    });
  }

  /**
   * Read-only 3-Month Forward Liquidity Projection (`GET /api/reports/forecast`).
   * Never mutates DB state.
   */
  async getLiquidityForecast(
    month: number,
    year: number,
    horizonMonths = 3,
    userId: number = 1,
  ): Promise<ExecutiveLiquidityForecastReport> {
    const [
      config,
      snapshots,
      contracts,
      scheduledBills,
      creditCards,
      bulkBills,
    ] = await Promise.all([
      (await this.prisma.globalConfig.findUnique({ where: { userId } })) ||
        (await this.prisma.globalConfig.findFirst({ where: { userId } })),
      this.prisma.monthlySnapshot.findMany({
        where: { userId },
        include: { transactions: true },
        orderBy: [{ year: 'asc' }, { month: 'asc' }],
      }),
      this.prisma.creditContract.findMany({
        where: { userId, isActive: true },
        orderBy: { id: 'asc' },
      }),
      this.prisma.scheduledBill.findMany({
        where: { userId, isActive: true },
        orderBy: { id: 'asc' },
      }),
      this.prisma.creditCardTransaction.findMany({
        where: {
          userId,
          status: { in: [CreditCardStatus.ACTIVE, CreditCardStatus.SETTLED] },
        },
        orderBy: { id: 'asc' },
      }),
      this.prisma.monthlyBulkBill.findMany({
        where: { userId },
        orderBy: [{ year: 'asc' }, { month: 'asc' }],
      }),
    ]);

    if (!config) {
      throw new NotFoundException('Global configuration not found');
    }

    return calculateLiquidityForecast({
      baseMonth: month,
      baseYear: year,
      horizonMonths,
      config: {
        baseSalary: config.baseSalary,
        dailyAllowance: config.dailyAllowance,
        laptopAllowance: config.laptopAllowance,
        dailyOperational: config.dailyOperational,
        transport: config.transport,
        internet: config.internet,
        vape: config.vape,
        haircut: config.haircut,
        baseSavings: config.baseSavings,
        payrollPayoutDay: config.payrollPayoutDay,
      },
      snapshots,
      contracts,
      scheduledBills,
      creditCards,
      bulkBills,
    });
  }

  async getInsightsDetail(
    month: number,
    year: number,
    userId: number = 1,
  ) {
    const [config, snapshots, liabilityItems, ccTxs] = await Promise.all([
      this.prisma.globalConfig.findFirst({ where: { userId } }),
      this.prisma.monthlySnapshot.findMany({
        where: { userId, year },
        include: { transactions: true },
        orderBy: [{ year: 'asc' }, { month: 'asc' }],
      }),
      typeof (this.prisma as any).liabilityLineItem?.findMany === 'function'
        ? (this.prisma as any).liabilityLineItem.findMany({ where: { userId } })
        : Promise.resolve([]),
      typeof (this.prisma as any).creditCardTransaction?.findMany === 'function'
        ? (this.prisma as any).creditCardTransaction.findMany({ where: { userId, isActive: true } })
        : Promise.resolve([]),
    ]);

    const studioConfig = resolveStudioConfig(userId, config?.formulaParamsJson, config);
    const rules = studioConfig.spendingLeakKeywords ?? [];

    const classifyLeak = (label: string): string => {
      const lower = String(label || '').toLowerCase();
      for (const rule of rules) {
        if ((rule.keywords ?? []).some((kw) => lower.includes(kw.toLowerCase()))) {
          return rule.category;
        }
      }
      return 'Other Daily Spend';
    };

    const targetSnap = snapshots.find((s) => s.month === month && s.year === year);
    const targetTxs = (targetSnap?.transactions ?? []).filter(
      (tx: any) => String(tx.type) !== TransactionType.CREDIT_BILL && Math.round(Number(tx.amount) || 0) > 0,
    );

    const leakMap = new Map<string, { amountRp: number; count: number }>();
    let targetTotalSpendRp = 0;
    const weekdayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const weekdayStats = weekdayLabels.map((dayLabel, dayIndex) => ({
      dayIndex,
      dayLabel,
      totalRp: 0,
      txCount: 0,
    }));

    const isFeeOrInterest = (label: string, cat?: string | null) =>
      /fee|biaya|bunga|interest|admin|materai|e-billing|notifikasi/i.test(
        `${label || ''} ${cat || ''}`,
      );

    let monthlyTxFeesRp = 0;
    for (const tx of targetTxs) {
      const amt = Math.round(Number(tx.amount) || 0);
      targetTotalSpendRp += amt;
      if (isFeeOrInterest(tx.label, tx.fixedEssentialCategory)) {
        monthlyTxFeesRp += amt;
      } else {
        const cat = classifyLeak(tx.label);
        const prev = leakMap.get(cat) ?? { amountRp: 0, count: 0 };
        leakMap.set(cat, { amountRp: prev.amountRp + amt, count: prev.count + 1 });
      }
      const d = tx.date ? new Date(tx.date) : null;
      if (d && !Number.isNaN(d.getTime())) {
        // Convert JS getUTCDay (0=Sun..6=Sat) -> Mon=0..Sun=6
        const jsDay = d.getUTCDay();
        const monIdx = jsDay === 0 ? 6 : jsDay - 1;
        weekdayStats[monIdx].totalRp += amt;
        weekdayStats[monIdx].txCount += 1;
      }
    }

    const spendingLeaks = Array.from(leakMap.entries())
      .map(([category, v]) => ({
        category,
        amountRp: v.amountRp,
        count: v.count,
        sharePct:
          targetTotalSpendRp > 0
            ? Math.round((v.amountRp / targetTotalSpendRp) * 1000) / 10
            : 0,
      }))
      .sort((a, b) => b.amountRp - a.amountRp);

    const weekdayBurn = weekdayStats.map((w) => ({
      ...w,
      avgRp: w.txCount > 0 ? Math.round(w.totalRp / w.txCount) : 0,
    }));

    let monthlyCcFeesRp = 0;
    let ccFeeItemsCount = 0;
    let ytdCcFeesRp = 0;
    for (const c of ccTxs) {
      if (!isFeeOrInterest(c.label, c.category)) continue;
      const monthDue = Math.round(calculateCardDueAmountForMonth(c, month, year));
      if (monthDue > 0) {
        monthlyCcFeesRp += monthDue;
        ccFeeItemsCount += 1;
      }
      for (let m = 1; m <= 12; m++) {
        ytdCcFeesRp += Math.round(calculateCardDueAmountForMonth(c, m, year));
      }
    }

    let monthlyLoanInterestRp = 0;
    let ytdLoanInterestRp = 0;
    let installmentInterestItemsCount = 0;
    for (const li of liabilityItems) {
      const principal = Math.round(Number(li.principalAmount) || 0);
      const monthlyAmt = Math.round(Number(li.monthlyAmount) || 0);
      const tenor = Math.max(1, Math.round(Number(li.tenorMonths) || 1));
      if (principal <= 0 || monthlyAmt * tenor <= principal) continue;
      const interestPerSlice = Math.max(
        0,
        Math.round((monthlyAmt * tenor - principal) / tenor),
      );
      if (li.month === month && li.year === year) {
        monthlyLoanInterestRp += interestPerSlice;
        installmentInterestItemsCount += 1;
      }
      if (li.year === year) {
        ytdLoanInterestRp += interestPerSlice;
      }
    }

    let ytdTxFeesRp = 0;
    for (const snap of snapshots) {
      for (const tx of snap.transactions ?? []) {
        if (isFeeOrInterest(tx.label, tx.fixedEssentialCategory)) {
          ytdTxFeesRp += Math.round(Number(tx.amount) || 0);
        }
      }
    }

    const monthlyBankFeesAndInterestRp = Math.max(
      monthlyCcFeesRp + monthlyLoanInterestRp,
      monthlyTxFeesRp + monthlyLoanInterestRp,
    );
    const ytdBankFeesAndInterestRp = Math.max(
      ytdCcFeesRp + ytdLoanInterestRp,
      ytdTxFeesRp + ytdLoanInterestRp,
    );

    return {
      month,
      year,
      totalAnalyzedSpendRp: targetTotalSpendRp,
      spendingLeaks,
      weekdayBurn,
      costOfDebt: {
        monthlyBankFeesAndInterestRp,
        ytdBankFeesAndInterestRp,
        monthlyCcFeesRp,
        monthlyLoanInterestRp,
        ccFeeItemsCount,
        installmentInterestItemsCount,
      },
    };
  }

  async getAnnualSummary(year: number, userId: number = 1) {
    const [snapshots, savingsTxs, portfolioRows, receivables, liabilityItems, ccTxs] =
      await Promise.all([
        this.prisma.monthlySnapshot.findMany({
          where: { userId, year },
          orderBy: { month: 'asc' },
        }),
        typeof (this.prisma as any).savingsManualTransaction?.findMany === 'function'
          ? (this.prisma as any).savingsManualTransaction.findMany({ where: { userId } })
          : Promise.resolve([]),
        typeof (this.prisma as any).portfolioHolding?.findMany === 'function'
          ? (this.prisma as any).portfolioHolding.findMany({
              where: { userId, isActive: true },
            })
          : Promise.resolve([]),
        typeof (this.prisma as any).receivable?.findMany === 'function'
          ? (this.prisma as any).receivable.findMany({ where: { userId } })
          : Promise.resolve([]),
        typeof (this.prisma as any).liabilityLineItem?.findMany === 'function'
          ? (this.prisma as any).liabilityLineItem.findMany({ where: { userId } })
          : Promise.resolve([]),
        typeof (this.prisma as any).creditCardTransaction?.findMany === 'function'
          ? (this.prisma as any).creditCardTransaction.findMany({
              where: { userId, isActive: true },
            })
          : Promise.resolve([]),
      ]);

    let grossAnnualInflowRp = 0;
    let salaryTotalRp = 0;
    let thrTotalRp = 0;
    let bonusAndExtraTotalRp = 0;
    let lockedSavingsReserveRp = 0;

    for (const s of snapshots) {
      const finalInc = Math.round(Number(s.finalTotalIncome) || 0);
      const thr = Math.round(Number(s.thrAmount) || 0);
      const bonusExtra =
        Math.round(Number(s.bonusAmount) || 0) +
        Math.round(Number(s.extraIncome) || 0);
      const netSalary =
        s.netSalaryIncome != null
          ? Math.round(Number(s.netSalaryIncome) || 0)
          : Math.max(0, finalInc - thr - bonusExtra);

      grossAnnualInflowRp += finalInc;
      salaryTotalRp += netSalary;
      thrTotalRp += thr;
      bonusAndExtraTotalRp += bonusExtra;

      if (s.status === SnapshotStatus.LOCKED) {
        lockedSavingsReserveRp += Math.round(Number(s.actualSavings) || 0);
      }
    }

    let manualSavingsNetRp = 0;
    for (const st of savingsTxs) {
      const amt = Math.round(Number(st.amount) || 0);
      manualSavingsNetRp += String(st.type) === 'WITHDRAWAL' ? -amt : amt;
    }
    const liquidSavingsRp = Math.max(0, lockedSavingsReserveRp + manualSavingsNetRp);

    const portfolioHoldingsRp = portfolioRows.reduce(
      (sum: number, row: any) => sum + Math.round(Number(row.currentValueRp) || 0),
      0,
    );

    const openReceivablesRp = receivables.reduce((sum: number, rec: any) => {
      if (rec.status === 'SETTLED' || rec.status === 'WRITTEN_OFF') return sum;
      return sum + Math.max(0, Math.round((rec.principalRp ?? 0) - (rec.paidAmountRp ?? 0)));
    }, 0);

    let paylaterRemainingRp = 0;
    let personalDebtRemainingRp = 0;
    for (const li of liabilityItems) {
      if (li.isSettled) continue;
      const amt = Math.round(Number(li.monthlyAmount) || 0);
      if (li.category === 'PAYLATER') {
        paylaterRemainingRp += amt;
      } else {
        personalDebtRemainingRp += amt;
      }
    }

    let creditCardRemainingRp = 0;
    for (const c of ccTxs) {
      if (c.status === CreditCardStatus.CANCELLED || c.status === CreditCardStatus.SETTLED) {
        continue;
      }
      creditCardRemainingRp += Math.round(
        Number(c.monthlyAmount ?? c.amount) || 0,
      );
    }

    const totalAssetsRp = liquidSavingsRp + portfolioHoldingsRp + openReceivablesRp;
    const unsettledRemainingRp =
      paylaterRemainingRp + personalDebtRemainingRp + creditCardRemainingRp;

    const { taxProfile, taxEstimate } = await this.estimateAnnualTaxForUser(
      year,
      undefined,
      userId,
      snapshots,
    );

    return {
      year,
      periodsTracked: snapshots.length,
      incomeSummary: {
        grossAnnualInflowRp,
        salaryTotalRp,
        thrTotalRp,
        bonusAndExtraTotalRp,
      },
      dec31AssetSnapshot: {
        liquidSavingsRp,
        portfolioHoldingsRp,
        openReceivablesRp,
        totalAssetsRp,
      },
      dec31LiabilitySnapshot: {
        unsettledRemainingRp,
        paylaterRemainingRp,
        personalDebtRemainingRp,
        creditCardRemainingRp,
      },
      taxProfile,
      taxEstimate,
    };
  }

  async estimateAnnualTaxForUser(
    year: number,
    overrides?: SaveTaxProfileDto,
    userId: number = 1,
    prefetchedSnapshots?: any[],
  ) {
    const [config, snapshots] = await Promise.all([
      typeof (this.prisma as any).globalConfig?.findFirst === 'function'
        ? (this.prisma as any).globalConfig.findFirst({ where: { userId } })
        : Promise.resolve(null),
      prefetchedSnapshots
        ? Promise.resolve(prefetchedSnapshots)
        : this.prisma.monthlySnapshot.findMany({
            where: { userId, year },
            orderBy: { month: 'asc' },
          }),
    ]);

    const savedProfile = ((config?.formulaParamsJson as any)?.taxProfile ?? {}) as Record<
      string,
      any
    >;
    const taxProfile = {
      ptkpCode: overrides?.ptkpCode ?? savedProfile.ptkpCode ?? 'TK/0',
      workMode: overrides?.workMode ?? savedProfile.workMode ?? 'EMPLOYEE',
      hasNpwp: overrides?.hasNpwp ?? savedProfile.hasNpwp ?? true,
      annualEmployeeWithheldRp: Math.max(
        0,
        Math.round(
          overrides?.annualEmployeeWithheldRp ?? savedProfile.annualEmployeeWithheldRp ?? 0,
        ),
      ),
      annualEmployeePensionRp: Math.max(
        0,
        Math.round(
          overrides?.annualEmployeePensionRp ?? savedProfile.annualEmployeePensionRp ?? 0,
        ),
      ),
      annualFreelanceGrossRp: Math.max(
        0,
        Math.round(overrides?.annualFreelanceGrossRp ?? savedProfile.annualFreelanceGrossRp ?? 0),
      ),
      freelanceUseNorma: overrides?.freelanceUseNorma ?? savedProfile.freelanceUseNorma ?? false,
      freelanceNormaPct: overrides?.freelanceNormaPct ?? savedProfile.freelanceNormaPct ?? 50,
      freelanceWithheldRp: Math.max(
        0,
        Math.round(overrides?.freelanceWithheldRp ?? savedProfile.freelanceWithheldRp ?? 0),
      ),
    };

    const monthlyGrossEmployeeRp = new Array<number>(12).fill(0);
    for (const s of snapshots ?? []) {
      const mIdx = Number(s.month) - 1;
      if (mIdx >= 0 && mIdx < 12) {
        const gross =
          Math.round(Number(s.finalTotalIncome) || 0) +
          Math.round(Number(s.bpjsDeduction) || 0);
        monthlyGrossEmployeeRp[mIdx] = Math.max(0, gross);
      }
    }

    const req = {
      year,
      ptkpCode: taxProfile.ptkpCode,
      workMode: taxProfile.workMode,
      hasNpwp: taxProfile.hasNpwp,
      monthlyGrossEmployeeRp,
      annualEmployeeWithheldRp: taxProfile.annualEmployeeWithheldRp,
      annualEmployeePensionRp: taxProfile.annualEmployeePensionRp,
      annualFreelanceGrossRp: taxProfile.annualFreelanceGrossRp,
      freelanceUseNorma: taxProfile.freelanceUseNorma,
      freelanceNormaPct: taxProfile.freelanceNormaPct,
      freelanceWithheldRp: taxProfile.freelanceWithheldRp,
    };

    const taxEstimate =
      typeof (this.goBridge as any)?.estimateAnnualTax === 'function'
        ? await this.goBridge.estimateAnnualTax(req)
        : estimateAnnualTaxTs(req);

    return {
      taxProfile,
      taxEstimate,
    };
  }
}
