import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  MonthlySnapshot,
  SavingsManualTransaction,
  MonthlyBulkBill,
  AuditLog,
  Transaction,
  BudgetRevision,
  Prisma,
} from '@prisma/client';
import { QueryAuditLogDto } from './dto/query-audit-log.dto';
import { resolveStudioConfig } from '../config/studio.defaults';
import { GoBridgeService, WithEngineMeta } from '../calculator/go-bridge.service';
import { DoctorAuditResult, runDoctorAuditTs } from '../calculator/erp-engines';
import { calculateCardDueAmountForMonth } from '../credit/credit.utils';

export type HistoricalSnapshotWithRelations = MonthlySnapshot & {
  transactions: Transaction[];
  budgetRevisions: BudgetRevision[];
};

export interface PaginatedAuditLogs {
  items: AuditLog[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

@Injectable()
export class AuditSelectors {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly goBridge?: GoBridgeService,
  ) {}

  /**
   * Retrieves all MonthlySnapshot records ordered chronologically (year asc, month asc).
   * Both LOCKED and DRAFT snapshots are included, since discipline evaluation evaluates all existing historical data.
   */
  async listHistoricalSnapshots(
    userId: number = 1,
  ): Promise<HistoricalSnapshotWithRelations[]> {
    const [config, snapshots] = await Promise.all([
      this.prisma.globalConfig.findFirst({ where: { userId } }),
      this.prisma.monthlySnapshot.findMany({
        where: { userId },
        orderBy: [{ year: 'asc' }, { month: 'asc' }],
        include: { transactions: true, budgetRevisions: true },
      }),
    ]);

    const studioConfig = resolveStudioConfig(userId, config?.formulaParamsJson, config);
    const epochYm =
      (studioConfig.paycycleFormulaConfig.ledgerEpochYear ?? 2026) * 12 +
      (studioConfig.paycycleFormulaConfig.ledgerEpochMonth ?? 10);

    return snapshots.filter((s) => {
      if (s.year * 12 + s.month < epochYm) return false;
      if (s.status === 'LOCKED') return true;
      const hasInputs =
        s.totalWorkingDays > 0 ||
        s.salaryAdjustment !== 0 ||
        s.cafeteriaDeduction > 0 ||
        s.thrAmount > 0 ||
        s.bonusAmount > 0 ||
        s.isPayoutDateConfirmed;
      const hasTransactions = s.transactions && s.transactions.length > 0;
      const hasRevisions = s.budgetRevisions && s.budgetRevisions.length > 0;
      return hasInputs || hasTransactions || hasRevisions;
    });
  }

  /**
   * Retrieves all savings withdrawals (SavingsManualTransaction where amount < 0) ordered by date asc.
   */
  async listSavingsWithdrawals(
    userId: number = 1,
  ): Promise<SavingsManualTransaction[]> {
    return this.prisma.savingsManualTransaction.findMany({
      where: {
        userId,
        amount: { lt: 0 },
      },
      orderBy: { date: 'asc' },
    });
  }

  /**
   * Retrieves MonthlyBulkBill records (which represent PayLater and informal personal debt),
   * optionally filtered by month and year.
   */
  async listBulkBills(
    month?: number,
    year?: number,
    userId: number = 1,
  ): Promise<MonthlyBulkBill[]> {
    return this.prisma.monthlyBulkBill.findMany({
      where: {
        userId,
        ...(month !== undefined ? { month } : {}),
        ...(year !== undefined ? { year } : {}),
      },
      orderBy: [{ year: 'asc' }, { month: 'asc' }],
    });
  }

  async getGlobalConfig(userId: number = 1) {
    return this.prisma.globalConfig.findFirst({
      where: { userId },
    });
  }

  /**
   * Paginated read of AuditLog entries, optionally filtered by period (month, year), category, and severity.
   */
  async listAuditLogs(
    query?: QueryAuditLogDto,
    userId: number = 1,
  ): Promise<PaginatedAuditLogs> {
    const page = query?.page && query.page > 0 ? query.page : 1;
    const limit = query?.limit && query.limit > 0 ? query.limit : 20;
    const skip = (page - 1) * limit;

    const where: Prisma.AuditLogWhereInput = { userId };

    if (query?.month !== undefined) {
      where.month = query.month;
    }
    if (query?.year !== undefined) {
      where.year = query.year;
    }
    if (query?.category !== undefined) {
      where.category = query.category;
    }
    if (query?.severity !== undefined) {
      where.severity = query.severity;
    }

    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Runs the authoritative read-only ledger doctor verification for a single tenant
   * via the Go engine / TS mirror (0 Rp sub-ledger, deduction, and waterfall drift check).
   */
  async getIntegrityReport(
    userId: number = 1,
  ): Promise<WithEngineMeta<DoctorAuditResult> & { periodCount: number; lineItemCount: number }> {
    const [config, lineItems, bulkBills, cardTxs, snapshots] = await Promise.all([
      this.prisma.globalConfig.findFirst({ where: { userId } }),
      this.prisma.liabilityLineItem.findMany({
        where: { userId },
        orderBy: { id: 'asc' },
      }),
      this.prisma.monthlyBulkBill.findMany({
        where: { userId },
        orderBy: [{ year: 'asc' }, { month: 'asc' }],
      }),
      this.prisma.creditCardTransaction.findMany({
        where: { userId },
      }),
      this.prisma.monthlySnapshot.findMany({
        where: { userId },
        orderBy: [{ year: 'asc' }, { month: 'asc' }],
        include: {
          transactions: true,
          budgetRevisions: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
        },
      }),
    ]);

    const studioConfig = resolveStudioConfig(userId, config?.formulaParamsJson, config);
    const epochYm =
      (studioConfig.paycycleFormulaConfig.ledgerEpochYear ?? 2026) * 12 +
      (studioConfig.paycycleFormulaConfig.ledgerEpochMonth ?? 10);

    const bulkByPeriod = new Map<string, MonthlyBulkBill>();
    for (const b of bulkBills) {
      bulkByPeriod.set(`${b.year}-${b.month}`, b);
    }

    const activeSnapshots = snapshots.filter((s) => s.year * 12 + s.month >= epochYm);
    const doctorReq = {
      lineItems: lineItems.map((li) => ({
        id: li.id,
        month: li.month,
        year: li.year,
        category: li.category,
        amount: Math.round(li.monthlyAmount),
      })),
      bulkBills: bulkBills
        .filter((b) => b.year * 12 + b.month >= epochYm)
        .map((b) => ({
          month: b.month,
          year: b.year,
          paylaterAmount: Math.round(b.paylaterAmount),
          personalDebtAmount: Math.round(b.personalDebtAmount),
          creditCardAmount: Math.round(b.creditCardAmount),
          totalAmount: Math.round(b.amount),
        })),
      snapshots: activeSnapshots.map((s) => {
        const bulk = bulkByPeriod.get(`${s.year}-${s.month}`);
        const ccSum = cardTxs.reduce(
          (sum, c) => sum + Math.round(calculateCardDueAmountForMonth(c as any, s.month, s.year)),
          0,
        );
        const oneOffBills = Array.isArray(s.oneOffBillsJson) ? s.oneOffBillsJson : [];
        const oneOffSum = oneOffBills.reduce<number>(
          (sum, b: any) => sum + Math.max(0, Math.round(Number(b?.amount) || 0)),
          0,
        );
        const fixedEssentials =
          Math.round(s.transport ?? 0) +
          Math.round(s.internet ?? 0) +
          Math.round(s.vape ?? 0) +
          Math.round(s.haircut ?? 0) +
          oneOffSum;

        let dailyTarget = Math.round(s.dailyOperational ?? 0);
        if (Array.isArray(s.budgetRevisions) && s.budgetRevisions.length > 0) {
          const revs = [...s.budgetRevisions].reverse();
          const dRev = revs.find(
            (r) =>
              r.category === 'DAILY_OPERATIONAL' ||
              r.bucketKey?.toLowerCase() === 'daily_operational',
          );
          if (dRev) dailyTarget = Math.round(dRev.newValue);
        }

        const expectedBulkDebt =
          Math.round(bulk?.paylaterAmount ?? 0) +
          Math.round(bulk?.personalDebtAmount ?? 0) +
          ccSum;
        const storedTotalDeductions = Math.round(s.totalDeductions ?? 0);

        return {
          month: s.month,
          year: s.year,
          finalTotalIncome: Math.round(s.finalTotalIncome ?? 0),
          totalDeductions: storedTotalDeductions,
          fixedEssentials,
          dailyOperationalTarget: dailyTarget,
          actualDailyOperational: Math.round(s.actualDailyOperational ?? 0),
          bufferPocket: Math.round(s.bufferPocket ?? 0),
          actualSavings: Math.round(s.actualSavings ?? 0),
          selfReward: Math.round(s.selfReward ?? 0),
          deficitUncovered: Math.round(s.deficitUncovered ?? 0),
          manualDeductions: storedTotalDeductions - expectedBulkDebt,
          expectedBulkDebt,
          isManualOverride: Boolean(s.isManualOverride),
        };
      }),
    };

    const result = this.goBridge
      ? await this.goBridge.runDoctorAudit(doctorReq)
      : { ...runDoctorAuditTs(doctorReq), engineSource: 'TS_MIRROR' as const };

    return {
      ...result,
      periodCount: activeSnapshots.length,
      lineItemCount: lineItems.length,
    };
  }
}
