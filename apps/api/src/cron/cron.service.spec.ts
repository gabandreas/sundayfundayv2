import { CronService } from './cron.service';

describe('CronService (TDD)', () => {
  it('skips sending email when 0 actionable notifications exist and sends dryRun email when due items exist', async () => {
    const prisma: any = {
      user: {
        findMany: jest.fn(async () => [
          {
            id: 2,
            status: 'ACTIVE',
            role: 'STANDARD_MEMBER',
            email: 'sandbox@sundayfunday.test',
            globalConfig: {
              userId: 2,
              killSwitchNotifyEmail: 'sandbox@sundayfunday.test',
              displayPreferences: undefined,
              formulaParamsJson: {
                displayPreferences: { defaultLanguage: 'id' },
                dueReminderConfig: { enabled: true, daysBeforeList: [3, 1] },
              },
              telegramEnabled: false,
              telegramNotifyOnCron: false,
              telegramAllowedChatId: null,
            },
          },
          {
            id: 99,
            status: 'ACTIVE',
            role: 'STANDARD_MEMBER',
            email: 'empty@sundayfunday.test',
            globalConfig: {
              userId: 99,
              formulaParamsJson: {
                displayPreferences: { defaultLanguage: 'en' },
                dueReminderConfig: { enabled: true, daysBeforeList: [3, 1] },
              },
            },
          },
        ]),
      },
    };

    const notificationsService: any = {
      syncUserNotifications: jest.fn(async (userId: number) =>
        userId === 2
          ? {
              createdCount: 1,
              autoResolvedCount: 0,
              evaluation: {
                candidates: [
                  {
                    dedupeKey: 'BILL_DUE:10:2026-12-01:H-1',
                    type: 'BILL_DUE_REMINDER',
                    severity: 'URGENCY',
                    title: 'Jatuh tempo H-1: SPayLater',
                    body: 'Rp 300.000',
                    actionPayload: {},
                  },
                ],
                upcomingCount: 1,
                overdueCount: 0,
                totalUpcomingRp: 300000,
                cashSufficient: true,
                cashGapRp: 0,
              },
            }
          : {
              createdCount: 0,
              autoResolvedCount: 0,
              evaluation: {
                candidates: [],
                upcomingCount: 0,
                overdueCount: 0,
                totalUpcomingRp: 0,
                cashSufficient: true,
                cashGapRp: 0,
              },
            },
      ),
    };

    const emailService: any = {
      sendDueReminders: jest.fn(async () => ({
        status: 'DRY_RUN_PREVIEW',
        upcomingCount: 1,
        recipientEmail: 'sandbox@sundayfunday.test',
      })),
      sendWeeklyPaceDigest: jest.fn(async () => ({
        status: 'DRY_RUN_PREVIEW',
        recipientEmail: 'sandbox@sundayfunday.test',
      })),
    };

    const cron = new CronService(prisma, notificationsService, emailService);
    const res = await cron.runDailyDigest({ dryRun: true, includeDemo: true });

    expect(res.evaluatedUsers).toBe(2);
    expect(emailService.sendDueReminders).toHaveBeenCalledTimes(1);
    expect(emailService.sendDueReminders).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 2,
        locale: 'ID',
        dryRun: true,
      }),
    );
  });
});
