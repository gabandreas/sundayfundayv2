import { UnauthorizedException } from '@nestjs/common';
import { getPayrollPeriodForDate } from '../calculator/pacing';
import { encryptSecret } from '../common/crypto.util';
import { TelegramService } from './telegram.service';

describe('TelegramService (TDD)', () => {
  const buildHarness = () => {
    const configRow: any = {
      id: 1,
      userId: 2,
      creditDueDay: 11,
      creditStatementDay: 25,
      telegramBotTokenEnc: null,
      telegramAllowedChatId: null,
      telegramWebhookSecretHash: null,
      telegramEnabled: false,
      telegramNotifyOnCron: false,
      financialPolicyJson: {
        marqueeAi: { geminiApiKeyEnc: encryptSecret('test-gemini-key-xyz') },
      },
      formulaParamsJson: {
        displayPreferences: { defaultLanguage: 'id' },
      },
    };

    const prisma: any = {
      globalConfig: {
        findFirst: jest.fn(async ({ where }: any) =>
          where.userId === 2 ? configRow : null,
        ),
        update: jest.fn(async ({ where, data }: any) => {
          if (where.userId === 2) Object.assign(configRow, data);
          return configRow;
        }),
      },
    };

    const financeService: any = {
      commitQuickAdd: jest.fn(async (dto: any, userId: number) => ({
        parsed: {
          valid: true,
          rawInput: dto.input,
          kind: 'EXPENSE',
          label: 'Kopi Kenangan',
          amountRp: 32000,
          paymentMethod: 'CASH',
          tenorMonths: 1,
          category: 'Coffee & Nicotine',
          counterparty: '',
          matchedRuleName: 'Coffee Rule',
        },
        committedKind: 'TRANSACTION',
        record: { id: 88, label: 'Kopi Kenangan', amount: 32000, userId },
      })),
      deleteTransaction: jest.fn(async (id: number, userId: number) => ({
        deleted: true,
        id,
        userId,
      })),
    };

    const financeSelectors: any = {
      getPacing: jest.fn(async () => ({
        safeToSpendToday: 85000,
        weightedSafeToSpendToday: 85000,
        remainingBudget: 1200000,
        daysRemaining: 14,
        pacingStatus: 'ON_TRACK',
      })),
      listTransactions: jest.fn(async () => [
        { id: 88, label: 'Kopi Kenangan', amount: 32000, type: 'DEDUCTION', createdAt: new Date() },
      ]),
      getPayroll: jest.fn(async () => ({
        finalTotalIncome: 9500000,
        totalDeductions: 1800000,
        actualDailyOperational: 2000000,
        actualSavings: 1500000,
      })),
    };

    const active = getPayrollPeriodForDate();
    const activeKey = `${active.year}-${active.month}`;
    const activeDue = `${active.year}-${String(active.month).padStart(2, '0')}-25`;

    const creditSelectors: any = {
      getLiabilityMatrix: jest.fn(async () => ({
        lineItemsPerMonth: {
          [activeKey]: [
            {
              id: 501,
              title: 'SPayLater Test',
              monthlyAmount: 300000,
              dueDateIso: activeDue,
              isSettled: false,
            },
          ],
        },
      })),
    };

    const creditService: any = {
      toggleLineItemSettled: jest.fn(async (id: number, settled: boolean, userId: number) => ({
        id,
        isSettled: settled,
        userId,
      })),
    };

    const notificationsService: any = {
      createTelegramCaptureNotification: jest.fn(async () => ({
        created: true,
        notification: { id: 901 },
      })),
      syncUserNotifications: jest.fn(async () => ({ createdCount: 0, autoResolvedCount: 1 })),
    };

    const rulesSelectors: any = {
      matchSingleForUser: jest.fn(async () => ({
        matched: true,
        ruleId: 12,
        ruleName: 'Coffee Rule',
        targetCategory: 'Coffee & Nicotine',
        markRecurring: false,
      })),
    };

    const service = new TelegramService(
      prisma,
      financeService,
      financeSelectors,
      creditSelectors,
      notificationsService,
      rulesSelectors,
      creditService,
    );

    return {
      configRow,
      prisma,
      financeService,
      financeSelectors,
      creditSelectors,
      creditService,
      notificationsService,
      rulesSelectors,
      service,
    };
  };

  it('encrypts bot token, hashes webhook secret, never returns raw token, and validates webhook headers + chatId', async () => {
    const { service, configRow } = buildHarness();

    const updated = await service.updateConfig(2, {
      botToken: '123456:ABC-DEF-secret-telegram-token',
      allowedChatId: '987654321',
      enabled: true,
      notifyOnCron: true,
    });

    expect(updated.hasBotToken).toBe(true);
    expect(updated.botTokenPreview).toBe('****oken');
    expect(JSON.stringify(updated)).not.toContain('ABC-DEF-secret-telegram-token');
    expect(configRow.telegramBotTokenEnc).toMatch(/^v1:/);
    expect(updated.webhookSecret).toBeTruthy();

    await expect(
      service.handleWebhookUpdate(2, 'wrong-secret', {
        message: { chat: { id: 987654321 }, text: 'kopi 32rb' },
      }),
    ).rejects.toThrow(UnauthorizedException);

    const unauthorizedChat = await service.handleWebhookUpdate(
      2,
      updated.webhookSecret!,
      {
        message: { chat: { id: 1111111 }, text: '/pace' },
      },
      { skipOutboundSend: true },
    );
    expect(unauthorizedChat.ignored).toBe(true);
    expect(unauthorizedChat.reason).toBe('CHAT_NOT_ALLOWLISTED');
  });

  it('processes quick-add text, creates SSE notification, replies with live safe-to-spend, and supports receipt photo OCR', async () => {
    const { service, financeService, notificationsService } = buildHarness();
    const cfg = await service.updateConfig(2, {
      botToken: '123456:ABC-DEF-secret-telegram-token',
      allowedChatId: '987654321',
      enabled: true,
    });

    const txOutcome = await service.handleWebhookUpdate(
      2,
      cfg.webhookSecret!,
      {
        message: { chat: { id: 987654321 }, text: 'kopi kenangan 32rb cash' },
      },
      { skipOutboundSend: true },
    );
    expect(txOutcome.handled).toBe(true);
    expect(financeService.commitQuickAdd).toHaveBeenCalled();
    expect(notificationsService.createTelegramCaptureNotification).toHaveBeenCalled();
    expect(txOutcome.replyText).toContain('85.000');

    const paceOutcome = await service.handleWebhookUpdate(
      2,
      cfg.webhookSecret!,
      {
        message: { chat: { id: 987654321 }, text: '/pace' },
      },
      { skipOutboundSend: true },
    );
    expect(paceOutcome.replyText).toContain('85.000');

    const ocrSpy = jest
      .spyOn(service as any, 'extractReceiptFromTelegramPhoto')
      .mockResolvedValue({
        merchant: 'Alfamart Kemang',
        amountRp: 47500,
        itemsSummary: 'Air mineral & roti',
      });

    const photoOutcome = await service.handleWebhookUpdate(
      2,
      cfg.webhookSecret!,
      {
        message: {
          chat: { id: 987654321 },
          photo: [{ file_id: 'small-1' }, { file_id: 'large-2', file_size: 45000 }],
        },
      },
      { skipOutboundSend: true },
    );
    expect(ocrSpy).toHaveBeenCalledWith(expect.any(String), expect.any(String), 'large-2');
    expect(photoOutcome.handled).toBe(true);
    expect(photoOutcome.ocrMerchant).toBe('Alfamart Kemang');
  });

  it('handles 2-way inline keyboards, /summary, /bills callback bill:paid, tx:undo, /undo, and webhook SSRF validation', async () => {
    const { service, creditService, financeService, notificationsService } = buildHarness();
    const cfg = await service.updateConfig(2, {
      botToken: '123456:ABC-DEF-secret-telegram-token',
      allowedChatId: '987654321',
      enabled: true,
    });

    const menuRes = await service.handleWebhookUpdate(
      2,
      cfg.webhookSecret!,
      { message: { chat: { id: 987654321 }, text: '/menu' } },
      { skipOutboundSend: true },
    );
    expect(menuRes.handled).toBe(true);
    expect(menuRes.replyMarkup?.inline_keyboard?.length).toBeGreaterThanOrEqual(2);

    const sumRes = await service.handleWebhookUpdate(
      2,
      cfg.webhookSecret!,
      { message: { chat: { id: 987654321 }, text: '/summary' } },
      { skipOutboundSend: true },
    );
    expect(sumRes.replyText).toContain('9.500.000');
    expect(sumRes.replyText).toContain('1.500.000');

    const billsRes = await service.handleWebhookUpdate(
      2,
      cfg.webhookSecret!,
      { message: { chat: { id: 987654321 }, text: '/bills' } },
      { skipOutboundSend: true },
    );
    expect(billsRes.replyMarkup?.inline_keyboard?.[0]?.[0]?.callback_data).toBe('bill:paid:501');

    const cbPaid = await service.handleWebhookUpdate(
      2,
      cfg.webhookSecret!,
      {
        callback_query: {
          id: 'cb-1',
          from: { id: 987654321 },
          data: 'bill:paid:501',
          message: { chat: { id: 987654321 }, message_id: 77 },
        },
      },
      { skipOutboundSend: true },
    );
    expect(cbPaid.handled).toBe(true);
    expect(creditService.toggleLineItemSettled).toHaveBeenCalledWith(501, true, 2);
    expect(notificationsService.syncUserNotifications).toHaveBeenCalledWith(2);

    const cbUndo = await service.handleWebhookUpdate(
      2,
      cfg.webhookSecret!,
      {
        callback_query: {
          id: 'cb-2',
          from: { id: 987654321 },
          data: 'tx:undo:88',
          message: { chat: { id: 987654321 }, message_id: 78 },
        },
      },
      { skipOutboundSend: true },
    );
    expect(cbUndo.handled).toBe(true);
    expect(financeService.deleteTransaction).toHaveBeenCalledWith(88, 2);

    const undoCmd = await service.handleWebhookUpdate(
      2,
      cfg.webhookSecret!,
      { message: { chat: { id: 987654321 }, text: '/undo' } },
      { skipOutboundSend: true },
    );
    expect(undoCmd.handled).toBe(true);

    await expect(service.registerWebhook(2, 'http://127.0.0.1:3001')).rejects.toThrow();
  });
});
