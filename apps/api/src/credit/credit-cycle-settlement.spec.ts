import { CreditCardChargeType, CreditCardStatus, LiabilityCategory } from '@prisma/client';
import { CreditService } from './credit.service';
import { evaluateObligationSettlement, resolveBillSettlementState } from './credit.utils';

describe('CreditService.settleBulkLineItems per-cycle Credit Card settlement', () => {
  it('marks only billed 12/2026 cards with [MANUAL_PAID:2026-12], preserves existing notes/status, and leaves 01/2027 unpaid', async () => {
    const cards = [
      {
        id: 4,
        userId: 1,
        label: 'Nike Dunk SE IB6399001',
        amount: 122104,
        totalAmount: 1465248,
        monthlyAmount: 122104,
        chargeType: CreditCardChargeType.INSTALLMENT,
        tenor: 12,
        billingMonth: 10,
        billingYear: 2026,
        endedAtMonth: null,
        endedAtYear: null,
        stoppedAtMonth: null,
        stoppedAtYear: null,
        isActive: true,
        status: CreditCardStatus.ACTIVE,
        notes: 'Permata SimplePay [RESERVED:2027-1]',
      },
      {
        id: 29,
        userId: 1,
        label: 'Gemini AI Pro 2',
        amount: 85470,
        totalAmount: null,
        monthlyAmount: null,
        chargeType: CreditCardChargeType.RECURRING,
        tenor: 1,
        billingMonth: 1,
        billingYear: 2027,
        endedAtMonth: null,
        endedAtYear: null,
        stoppedAtMonth: null,
        stoppedAtYear: null,
        isActive: true,
        status: CreditCardStatus.ACTIVE,
        notes: null,
      },
    ];

    const cardUpdates: Array<{ where: { id: number }; data: Record<string, any> }> = [];
    const prismaMock: any = {
      globalConfig: {
        findFirst: jest.fn().mockResolvedValue({ userId: 1, creditDueDay: 11 }),
      },
      liabilityLineItem: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
      },
      creditCardTransaction: {
        findMany: jest.fn().mockResolvedValue(cards),
        update: jest.fn().mockImplementation((args) => {
          cardUpdates.push(args);
          return Promise.resolve({ id: args.where.id, ...args.data });
        }),
      },
      $transaction: jest.fn().mockImplementation(async (ops: any[]) => Promise.all(ops)),
    };

    const auditLogMock: any = { record: jest.fn().mockResolvedValue(undefined) };
    const service = new CreditService(
      prismaMock,
      {} as any,
      {} as any,
      auditLogMock,
      {} as any,
    );

    const res = await service.settleBulkLineItems(
      {
        month: 12,
        year: 2026,
        category: LiabilityCategory.CREDIT_CARD,
        settlementState: 'PAID',
      },
      1,
    );

    expect(res.updatedCount).toBe(1);
    expect(res.settlementState).toBe('PAID');
    expect(res.isSettled).toBe(true);
    expect(cardUpdates).toHaveLength(1);
    expect(cardUpdates[0].where).toEqual({ id: 4 });
    expect(cardUpdates[0].data).toEqual({
      notes: 'Permata SimplePay [RESERVED:2027-1] [MANUAL_PAID:2026-12]',
    });

    const decEval = evaluateObligationSettlement({
      periodMonth: 12,
      periodYear: 2026,
      dueDay: 11,
      dbIsSettled: false,
      notes: cardUpdates[0].data.notes,
      periodScope: '2026-12',
      now: new Date('2026-11-28T05:00:00.000Z'),
    });
    expect(decEval.isSettled).toBe(true);

    const janEval = evaluateObligationSettlement({
      periodMonth: 1,
      periodYear: 2027,
      dueDay: 11,
      dbIsSettled: false,
      notes: cardUpdates[0].data.notes,
      periodScope: '2027-1',
      now: new Date('2026-11-28T05:00:00.000Z'),
    });
    expect(janEval.isSettled).toBe(false);
    expect(
      resolveBillSettlementState({
        isSettled: janEval.isSettled,
        notes: cardUpdates[0].data.notes,
        periodScope: '2027-1',
      }),
    ).toBe('RESERVED');
  });
});
