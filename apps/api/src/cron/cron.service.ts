import { Inject, Injectable, Logger, Optional, forwardRef } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { EmailLocale, EmailService } from '../email/email.service';
import { TelegramService } from '../telegram/telegram.service';
import { HousekeepingService } from './housekeeping.service';
import { resolveStudioConfig } from '../config/studio.defaults';

export interface CronRunOptions {
  dryRun?: boolean;
  includeDemo?: boolean;
  referenceDateIso?: string;
}

@Injectable()
export class CronService {
  private readonly logger = new Logger(CronService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    private readonly emailService: EmailService,
    @Optional()
    @Inject(forwardRef(() => TelegramService))
    private readonly telegramService?: TelegramService,
    @Optional()
    private readonly housekeepingService?: HousekeepingService,
  ) {}

  async runDailyDigest(options: CronRunOptions = {}) {
    const users = await this.prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        ...(options.includeDemo ? {} : { role: { not: 'DEMO_SANDBOX' } }),
      },
      include: { globalConfig: true },
      orderBy: { id: 'asc' },
    });

    const results: Array<{
      userId: number;
      createdNotifications: number;
      autoResolvedNotifications: number;
      upcomingCount: number;
      overdueCount: number;
      emailStatus: string;
    }> = [];

    for (const user of users) {
      const cfg = user.globalConfig;
      const studio = resolveStudioConfig(user.id, cfg?.formulaParamsJson, cfg);
      const rawLoc = String(studio.displayPreferences?.defaultLanguage || 'EN').toUpperCase();
      const locale: EmailLocale =
        rawLoc === 'ID' ? 'ID' : rawLoc === 'ZH' ? 'ZH' : 'EN';

      const syncRes = await this.notificationsService.syncUserNotifications(user.id, {
        referenceDateIso: options.referenceDateIso,
        locale,
      });

      const hasActionable =
        syncRes.evaluation.upcomingCount > 0 ||
        syncRes.evaluation.overdueCount > 0 ||
        syncRes.evaluation.candidates.some((c) => c.type === 'KILL_SWITCH_ALERT');

      let emailStatus = 'SKIPPED_NO_DUE_ITEMS';
      if (hasActionable && studio.dueReminderConfig?.enabled !== false) {
        try {
          const emailRes = await this.emailService.sendDueReminders({
            userId: user.id,
            locale,
            dryRun: options.dryRun,
          });
          emailStatus = emailRes.status;
        } catch (err: any) {
          this.logger.warn(
            `Daily reminder email skipped for user #${user.id}: ${err?.message ?? 'SMTP error'}`,
          );
          emailStatus = 'SMTP_SKIPPED';
        }
      }

      if (hasActionable && !options.dryRun && this.telegramService) {
        const topLines = syncRes.evaluation.candidates
          .slice(0, 4)
          .map((c) => `- ${c.title}`)
          .join('\n');
        await this.telegramService.sendCronSummary(
          user.id,
          `Daily Alert (${syncRes.evaluation.upcomingCount} upcoming, ${syncRes.evaluation.overdueCount} overdue):\n${topLines}`,
        );
      }

      results.push({
        userId: user.id,
        createdNotifications: syncRes.createdCount,
        autoResolvedNotifications: syncRes.autoResolvedCount,
        upcomingCount: syncRes.evaluation.upcomingCount,
        overdueCount: syncRes.evaluation.overdueCount,
        emailStatus,
      });
    }

    const hygiene = this.housekeepingService
      ? await this.housekeepingService.runHygieneSweep({ dryRun: options.dryRun })
      : null;

    return {
      evaluatedUsers: users.length,
      dryRun: Boolean(options.dryRun),
      results,
      ...(hygiene ? { hygiene } : {}),
    };
  }

  async runWeeklyDigest(options: CronRunOptions = {}) {
    const users = await this.prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        ...(options.includeDemo ? {} : { role: { not: 'DEMO_SANDBOX' } }),
      },
      include: { globalConfig: true },
      orderBy: { id: 'asc' },
    });

    const results: Array<{
      userId: number;
      createdNotifications: number;
      emailStatus: string;
    }> = [];

    for (const user of users) {
      const cfg = user.globalConfig;
      const studio = resolveStudioConfig(user.id, cfg?.formulaParamsJson, cfg);
      const rawLoc = String(studio.displayPreferences?.defaultLanguage || 'EN').toUpperCase();
      const locale: EmailLocale =
        rawLoc === 'ID' ? 'ID' : rawLoc === 'ZH' ? 'ZH' : 'EN';

      const syncRes = await this.notificationsService.syncUserNotifications(user.id, {
        referenceDateIso: options.referenceDateIso,
        includeWeeklyDigest: true,
        locale,
      });

      const weeklyCandidate = syncRes.evaluation.candidates.find(
        (c) => c.type === 'WEEKLY_PACE_DIGEST',
      );
      let emailStatus = 'SKIPPED';
      if (weeklyCandidate && studio.dueReminderConfig?.enabled !== false) {
        try {
          const emailRes = await this.emailService.sendWeeklyPaceDigest({
            userId: user.id,
            locale,
            safeToSpendTodayRp: Number(
              syncRes.weeklyPaceMetrics?.safeToSpendTodayRp ?? 0,
            ),
            remainingLivingPoolRp: Number(
              syncRes.weeklyPaceMetrics?.remainingLivingPoolRp ?? 0,
            ),
            upcoming7DaysRp: syncRes.evaluation.totalUpcomingRp,
            netSavingsRatePct: Number(
              syncRes.weeklyPaceMetrics?.netSavingsRatePct ?? 0,
            ),
            dryRun: options.dryRun,
          });
          emailStatus = emailRes.status;
        } catch {
          emailStatus = 'SMTP_SKIPPED';
        }
      }

      if (weeklyCandidate && !options.dryRun && this.telegramService) {
        await this.telegramService.sendCronSummary(
          user.id,
          `${weeklyCandidate.title}\n${weeklyCandidate.body}`,
        );
      }

      results.push({
        userId: user.id,
        createdNotifications: syncRes.createdCount,
        emailStatus,
      });
    }

    return {
      evaluatedUsers: users.length,
      dryRun: Boolean(options.dryRun),
      results,
    };
  }
}
