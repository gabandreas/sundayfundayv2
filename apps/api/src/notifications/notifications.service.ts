import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  forwardRef,
} from '@nestjs/common';
import {
  LiabilityCategory,
  NotificationSeverity,
  NotificationStatus,
  NotificationType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreditService } from '../credit/credit.service';
import { CreditSelectors } from '../credit/credit.selectors';
import { FinanceSelectors } from '../finance/finance.selectors';
import { GoBridgeService } from '../calculator/go-bridge.service';
import { NotificationCandidate } from '../calculator/erp-engines';
import { getJakartaDateParts, getPayrollPeriodForDate, getSpaylaterCutoffDay } from '../calculator/pacing';
import { resolveStudioConfig } from '../config/studio.defaults';
import { NotificationsBus } from './notifications.bus';
import { ExecuteNotificationActionDto } from './dto/notification-action.dto';

function addPeriodMonths(month: number, year: number, delta: number) {
  const idx = year * 12 + (month - 1) + delta;
  return {
    month: (idx % 12) + 1,
    year: Math.floor(idx / 12),
  };
}

function getIsoWeekKey(dateIso: string): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly creditService: CreditService,
    private readonly creditSelectors: CreditSelectors,
    private readonly goBridge: GoBridgeService,
    private readonly bus: NotificationsBus,
    @Optional()
    @Inject(forwardRef(() => FinanceSelectors))
    private readonly financeSelectors?: FinanceSelectors,
  ) {}

  async upsertCandidate(
    userId: number,
    candidate: Omit<NotificationCandidate, 'type' | 'severity'> & {
      type: NotificationCandidate['type'] | 'AUTO_CLOSE_REMINDER' | 'TELEGRAM_CAPTURE' | 'SYSTEM';
      severity: NotificationCandidate['severity'];
    },
  ) {
    const existing = await this.prisma.erpNotification.findUnique({
      where: { userId_dedupeKey: { userId, dedupeKey: candidate.dedupeKey } },
    });

    if (existing) {
      if (
        existing.status === NotificationStatus.ACTIONED ||
        existing.status === NotificationStatus.DISMISSED
      ) {
        return { created: false, notification: existing };
      }
      const updated = await this.prisma.erpNotification.update({
        where: { id: existing.id },
        data: {
          title: candidate.title,
          body: candidate.body,
          severity: candidate.severity as NotificationSeverity,
          actionPayloadJson: candidate.actionPayload as any,
        },
      });
      return { created: false, notification: updated };
    }

    const created = await this.prisma.erpNotification.create({
      data: {
        userId,
        dedupeKey: candidate.dedupeKey,
        type: candidate.type as NotificationType,
        severity: candidate.severity as NotificationSeverity,
        title: candidate.title,
        body: candidate.body,
        actionPayloadJson: candidate.actionPayload as any,
        status: NotificationStatus.UNREAD,
      },
    });

    this.bus.emit({
      userId,
      kind: 'CREATED',
      notificationId: created.id,
      title: created.title,
      severity: created.severity,
    });

    return { created: true, notification: created };
  }

  async createTelegramCaptureNotification(params: {
    userId: number;
    label: string;
    amountRp: number;
    category: string;
    safeToSpendTodayRp: number;
    locale?: string;
    txId?: number;
  }) {
    const loc = String(params.locale || 'EN').toUpperCase();
    const rpAmt = `Rp ${Math.round(params.amountRp).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
    const rpSafe = `Rp ${Math.round(params.safeToSpendTodayRp).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;

    const title =
      loc === 'ID'
        ? `Tercatat dari Telegram: ${params.label} (${rpAmt})`
        : loc === 'ZH'
          ? `Telegram 快捷记账: ${params.label} (${rpAmt})`
          : `Logged via Telegram: ${params.label} (${rpAmt})`;
    const body =
      loc === 'ID'
        ? `Kategori: ${params.category}. Batas aman hari ini tersisa ${rpSafe}.`
        : loc === 'ZH'
          ? `分类: ${params.category}。今日剩余安全消费额度 ${rpSafe}。`
          : `Category: ${params.category}. Live Safe-to-Spend Today: ${rpSafe}.`;

    return this.upsertCandidate(params.userId, {
      dedupeKey: `TELEGRAM:${Date.now()}:${params.txId ?? Math.round(params.amountRp)}`,
      type: 'TELEGRAM_CAPTURE',
      severity: 'INFO',
      title,
      body,
      actionPayload: {
        kind: 'TELEGRAM_CAPTURE',
        txId: params.txId ?? null,
        amountRp: Math.round(params.amountRp),
        category: params.category,
        deepLink: '/transactions',
      },
    });
  }

  async markRead(userId: number, id: number) {
    const row = await this.prisma.erpNotification.findUnique({ where: { id } });
    if (!row) throw new NotFoundException(`Notification #${id} not found`);
    if (row.userId !== userId) {
      throw new ForbiddenException('Cannot modify notification belonging to another user');
    }
    const updated = await this.prisma.erpNotification.update({
      where: { id },
      data: {
        status:
          row.status === NotificationStatus.ACTIONED
            ? NotificationStatus.ACTIONED
            : NotificationStatus.READ,
        readAt: row.readAt ?? new Date(),
      },
    });
    this.bus.emit({ userId, kind: 'UPDATED', notificationId: id });
    return updated;
  }

  async markAllRead(userId: number) {
    const res = await this.prisma.erpNotification.updateMany({
      where: { userId, status: NotificationStatus.UNREAD },
      data: { status: NotificationStatus.READ, readAt: new Date() },
    });
    this.bus.emit({ userId, kind: 'BULK_READ' });
    return { markedCount: res.count };
  }

  async executeAction(
    userId: number,
    id: number,
    dto: ExecuteNotificationActionDto,
  ) {
    const row = await this.prisma.erpNotification.findUnique({ where: { id } });
    if (!row) throw new NotFoundException(`Notification #${id} not found`);
    if (row.userId !== userId) {
      throw new ForbiddenException('Cannot act on notification belonging to another user');
    }

    const payload = (row.actionPayloadJson ?? {}) as Record<string, any>;
    const now = new Date();

    if (dto.action === 'DISMISS') {
      const updated = await this.prisma.erpNotification.update({
        where: { id },
        data: { status: NotificationStatus.DISMISSED, actionedAt: now },
      });
      this.bus.emit({ userId, kind: 'ACTIONED', notificationId: id });
      return { notification: updated, action: dto.action };
    }

    if (dto.action === 'SNOOZE_24H') {
      const snoozedUntil = new Date(now.getTime() + 24 * 3600 * 1000);
      const updated = await this.prisma.erpNotification.update({
        where: { id },
        data: { status: NotificationStatus.SNOOZED, snoozedUntil },
      });
      this.bus.emit({ userId, kind: 'UPDATED', notificationId: id });
      return { notification: updated, action: dto.action, snoozedUntil };
    }

    if (dto.action === 'MARK_PAID') {
      let sideEffect: any = null;
      if (payload.lineItemId) {
        sideEffect = await this.creditService.toggleLineItemSettled(
          Number(payload.lineItemId),
          true,
          userId,
        );
      } else if (payload.kind === 'CREDIT_CARD_BULK' && payload.month && payload.year) {
        sideEffect = await this.creditService.settleBulkLineItems(
          {
            month: Number(payload.month),
            year: Number(payload.year),
            category: LiabilityCategory.CREDIT_CARD,
            isSettled: true,
            settlementState: 'PAID',
          },
          userId,
        );
      } else {
        throw new BadRequestException(
          'This notification does not carry an actionable settleable obligation.',
        );
      }

      const updated = await this.prisma.erpNotification.update({
        where: { id },
        data: { status: NotificationStatus.ACTIONED, actionedAt: now, readAt: row.readAt ?? now },
      });
      this.bus.emit({ userId, kind: 'ACTIONED', notificationId: id });
      return { notification: updated, action: dto.action, sideEffect };
    }

    if (dto.action === 'DEFER_NEXT_CYCLE') {
      if (!payload.lineItemId) {
        throw new BadRequestException(
          'Only itemized liability obligations can be deferred across cycles.',
        );
      }
      const sideEffect = await this.creditService.shiftLineItem(
        Number(payload.lineItemId),
        { direction: 'LATER' },
        userId,
      );
      const updated = await this.prisma.erpNotification.update({
        where: { id },
        data: { status: NotificationStatus.ACTIONED, actionedAt: now, readAt: row.readAt ?? now },
      });
      this.bus.emit({ userId, kind: 'ACTIONED', notificationId: id });
      return { notification: updated, action: dto.action, sideEffect };
    }

    throw new BadRequestException(`Unsupported action: ${dto.action}`);
  }

  async syncUserNotifications(
    userId: number,
    options?: { referenceDateIso?: string; includeWeeklyDigest?: boolean; locale?: string },
  ) {
    const jkt = getJakartaDateParts();
    const refIso = options?.referenceDateIso || jkt.isoDate;
    const activePeriod = getPayrollPeriodForDate();
    const prevPeriod = addPeriodMonths(activePeriod.month, activePeriod.year, -1);
    const nextPeriod = addPeriodMonths(activePeriod.month, activePeriod.year, 1);

    const [cfgRow, matrix, snapRow, ksCards] = await Promise.all([
      this.prisma.globalConfig.findFirst({ where: { userId } }),
      this.creditSelectors.getLiabilityMatrix(prevPeriod.month, prevPeriod.year, 3, userId),
      this.prisma.monthlySnapshot.findUnique({
        where: {
          userId_month_year: {
            userId,
            month: activePeriod.month,
            year: activePeriod.year,
          },
        },
      }),
      this.prisma.creditCardTransaction.findMany({
        where: { userId, killSwitchEnabled: true },
        select: {
          id: true,
          label: true,
          promoLabel: true,
          promoEndDate: true,
          postPromoNormalAmount: true,
          providerCancelConfirmed: true,
        },
      }),
    ]);

    const studio = resolveStudioConfig(userId, cfgRow?.formulaParamsJson, cfgRow);
    const resolvedLocale = String(
      options?.locale ||
        studio.displayPreferences?.defaultLanguage ||
        'EN',
    ).toUpperCase();

    const prevKey = `${prevPeriod.year}-${prevPeriod.month}`;
    const curKey = `${activePeriod.year}-${activePeriod.month}`;
    const nextKey = `${nextPeriod.year}-${nextPeriod.month}`;
    const combinedItems = [
      ...(matrix.lineItemsPerMonth?.[prevKey] ?? []),
      ...(matrix.lineItemsPerMonth?.[curKey] ?? []),
      ...(matrix.lineItemsPerMonth?.[nextKey] ?? []),
    ];

    const settledIds = new Set<number>();
    const unpaidLineItems = combinedItems.map((it: any) => {
      if (it.isSettled && it.id) {
        settledIds.add(Number(it.id));
      }
      return {
        id: Number(it.id),
        title: String(it.title || 'Scheduled Bill'),
        category: String(it.category || 'PAYLATER'),
        merchantOrPlatform: String(it.merchantOrPlatform || 'SPayLater'),
        month: Number(it.month),
        year: Number(it.year),
        dueDateIso: String(
          it.dueDateIso ||
            `${it.year}-${String(it.month).padStart(2, '0')}-${String(
              Math.min(28, Number(it.dueDay || 15)),
            ).padStart(2, '0')}`,
        ).slice(0, 10),
        monthlyAmount: Math.round(Number(it.monthlyAmount || 0)),
        isSettled: Boolean(it.isSettled),
      };
    });

    const availableCashRp = Math.max(
      0,
      Math.round(Number(snapRow?.actualDailyOperational ?? snapRow?.dailyOperational ?? 0)) +
        Math.round(Number(snapRow?.actualSavings ?? 0)),
    );

    const netIncome = Math.round(Number(snapRow?.finalTotalIncome ?? 0));
    const savingsRp = Math.round(Number(snapRow?.actualSavings ?? 0));
    const netSavingsRatePct = netIncome > 0 ? Math.round((savingsRp / netIncome) * 1000) / 10 : 0;

    const upcoming7DaysRp = unpaidLineItems
      .filter((i) => !i.isSettled)
      .reduce((sum, i) => sum + i.monthlyAmount, 0);

    let safeToSpendTodayRp = Math.round(
      Number(snapRow?.actualDailyOperational ?? 0) / 15,
    );
    let remainingLivingPoolRp = Math.round(
      Number(snapRow?.actualDailyOperational ?? 0),
    );
    let daysRemaining = 15;
    let paceStatus = Number(snapRow?.deficitUncovered ?? 0) > 0 ? 'DEFICIT' : 'ON_TRACK';

    if (options?.includeWeeklyDigest && this.financeSelectors) {
      try {
        const livePacing = await this.financeSelectors.getPacing(
          activePeriod.month,
          activePeriod.year,
          undefined,
          undefined,
          userId,
        );
        if (livePacing) {
          safeToSpendTodayRp = Math.round(
            Number(livePacing.weightedSafeToSpendToday ?? livePacing.safeToSpendToday ?? 0),
          );
          remainingLivingPoolRp = Math.round(Number(livePacing.remainingBudget ?? 0));
          daysRemaining = Math.max(1, Number(livePacing.daysRemaining ?? 1));
          paceStatus = String(livePacing.pacingStatus || paceStatus);
        }
      } catch {
        // Fallback safely when snapshot hasn't been initialized yet
      }
    }

    const weeklyPaceInput = options?.includeWeeklyDigest
      ? {
          includeDigest: true,
          isoWeek: getIsoWeekKey(refIso),
          status: paceStatus,
          safeToSpendTodayRp,
          remainingLivingPoolRp,
          daysRemaining,
          upcoming7DaysRp,
          netSavingsRatePct,
        }
      : undefined;

    const evaluation = await this.goBridge.evaluateNotifications({
      userId,
      referenceDateIso: refIso,
      locale: resolvedLocale,
      dueLeadDays: studio.dueReminderConfig?.daysBeforeList ?? [3, 1, 0],
      creditStatementDay: cfgRow?.creditStatementDay ?? 25,
      creditDueDay: cfgRow?.creditDueDay ?? 11,
      paylaterCutoffDay: getSpaylaterCutoffDay(activePeriod.month, activePeriod.year),
      paylaterDueDay: 25,
      killSwitchLeadDays: cfgRow?.killSwitchLeadDays ?? 14,
      availableCashRp,
      unpaidLineItems,
      killSwitchCards: ksCards
        .filter((k) => k.promoEndDate)
        .map((k) => ({
          id: k.id,
          label: k.label,
          promoLabel: k.promoLabel || '',
          promoEndDateIso: new Date(k.promoEndDate!).toISOString().slice(0, 10),
          postPromoNormalAmount: Math.round(Number(k.postPromoNormalAmount ?? 0)),
          providerCancelConfirmed: Boolean(k.providerCancelConfirmed),
        })),
      weeklyPace: weeklyPaceInput,
    });

    let createdCount = 0;
    for (const candidate of evaluation.candidates) {
      const res = await this.upsertCandidate(userId, candidate);
      if (res.created) createdCount++;
    }

    // Auto-resolve pending bill alerts whose underlying LiabilityLineItem was settled outside the bell
    let autoResolvedCount = 0;
    if (settledIds.size > 0) {
      const openBillAlerts = await this.prisma.erpNotification.findMany({
        where: {
          userId,
          status: { in: [NotificationStatus.UNREAD, NotificationStatus.READ, NotificationStatus.SNOOZED] },
        },
        select: { id: true, actionPayloadJson: true },
      });
      const staleIds = openBillAlerts
        .filter((row) => {
          const p = (row.actionPayloadJson ?? {}) as Record<string, any>;
          return p.lineItemId && settledIds.has(Number(p.lineItemId));
        })
        .map((r) => r.id);

      if (staleIds.length > 0) {
        const res = await this.prisma.erpNotification.updateMany({
          where: { userId, id: { in: staleIds } },
          data: { status: NotificationStatus.ACTIONED, actionedAt: new Date() },
        });
        autoResolvedCount = res.count;
      }
    }

    if (createdCount > 0 || autoResolvedCount > 0) {
      this.bus.emit({ userId, kind: 'SYNCED' });
    }

    return {
      createdCount,
      autoResolvedCount,
      evaluation,
      weeklyPaceMetrics: weeklyPaceInput ?? null,
    };
  }
}
