import { GoBridgeService } from './go-bridge.service';
import {
  evaluateNotificationsTs,
  matchTransactionRulesTs,
  NotifierRequest,
  RulesMatchRequest,
} from './erp-engines';

describe('Go <-> TS Parity: Notifier & Merchant Rules Engines', () => {
  const bridge = new GoBridgeService();

  afterAll(() => {
    bridge.onModuleDestroy();
  });

  it('produces identical notification candidates between GO_BINARY and TS_MIRROR across EN/ID/ZH', async () => {
    for (const locale of ['EN', 'ID', 'ZH'] as const) {
      const req: NotifierRequest = {
        userId: 2,
        referenceDateIso: '2026-11-29',
        locale,
        dueLeadDays: [3, 1, 0],
        creditStatementDay: 25,
        creditDueDay: 11,
        paylaterCutoffDay: 15,
        paylaterDueDay: 25,
        killSwitchLeadDays: 14,
        availableCashRp: 900000,
        unpaidLineItems: [
          {
            id: 201,
            title: 'SPayLater Gadget (2/3)',
            category: 'PAYLATER',
            merchantOrPlatform: 'SPayLater',
            month: 12,
            year: 2026,
            dueDateIso: '2026-12-01',
            monthlyAmount: 300000,
            isSettled: false,
          },
          {
            id: 202,
            title: 'SPinjam Installment',
            category: 'PAYLATER',
            merchantOrPlatform: 'SPinjam',
            month: 11,
            year: 2026,
            dueDateIso: '2026-11-27',
            monthlyAmount: 750000,
            isSettled: false,
          },
        ],
        killSwitchCards: [
          {
            id: 9,
            label: 'Claude Max Trial',
            promoLabel: 'Promo Intro',
            promoEndDateIso: '2026-12-03',
            postPromoNormalAmount: 350000,
            providerCancelConfirmed: false,
          },
        ],
        weeklyPace: {
          includeDigest: true,
          isoWeek: '2026-W48',
          status: 'CAUTION',
          safeToSpendTodayRp: 85000,
          remainingLivingPoolRp: 1200000,
          daysRemaining: 14,
          upcoming7DaysRp: 1050000,
          netSavingsRatePct: 18.5,
        },
      };

      const goRes = await bridge.evaluateNotifications(req);
      expect(goRes.engineSource).toBe('GO_BINARY');
      const { engineSource: _ignored, ...goCore } = goRes;
      const tsCore = evaluateNotificationsTs(req);

      expect(goCore).toEqual(tsCore);
    }
  });

  it('produces identical merchant rule matches between GO_BINARY and TS_MIRROR', async () => {
    const req: RulesMatchRequest = {
      rules: [
        {
          id: 1,
          name: 'KRL Commute',
          pattern: 'krl|commuter|mrt|!grabfood',
          matchField: 'ANY',
          targetType: 'EXPENSE',
          targetCategory: 'Transport & Commute',
          fixedEssentialCategory: 'TRANSPORT',
          markRecurring: false,
          priority: 10,
          isActive: true,
        },
        {
          id: 2,
          name: 'Streaming Recurring',
          pattern: 'netflix|spotify',
          matchField: 'LABEL',
          targetType: 'CREDIT_CARD',
          targetCategory: 'Entertainment',
          markRecurring: true,
          priority: 20,
          isActive: true,
        },
      ],
      items: [
        { refId: 'a', label: 'Topup KRL Commuter', merchant: 'KAI Commuter' },
        { refId: 'b', label: 'Spotify Family', merchant: 'Spotify' },
        { refId: 'c', label: 'Random Warung', merchant: 'Warung Mbah' },
      ],
    };

    const goRes = await bridge.matchTransactionRules(req);
    expect(goRes.engineSource).toBe('GO_BINARY');
    const { engineSource: _ignored, ...goCore } = goRes;
    const tsCore = matchTransactionRulesTs(req);

    expect(goCore).toEqual(tsCore);
  });
});
