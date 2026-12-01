import { SavingsInstrumentType } from '@prisma/client';
import { FinanceSelectors } from './finance.selectors';

describe('FinanceSelectors.listTransactions — Confirmed Savings Internal Transfers (TDD)', () => {
  function createSelectorsWithMocks(mocks: {
    snapshot?: any;
    transactions?: any[];
    savingsRows?: any[];
  }) {
    const prismaMock: any = {
      monthlySnapshot: {
        findUnique: jest.fn().mockResolvedValue(
          mocks.snapshot === undefined ? { id: 12, month: 12, year: 2026, userId: 1 } : mocks.snapshot,
        ),
      },
      transaction: {
        findMany: jest.fn().mockResolvedValue(mocks.transactions ?? []),
      },
      savingsManualTransaction: {
        findMany: jest.fn().mockResolvedValue(mocks.savingsRows ?? []),
      },
    };
    const selectors = new FinanceSelectors(
      prismaMock,
      {} as any,
      {} as any,
      undefined,
      undefined,
    );
    return { selectors, prismaMock };
  }

  it('projects matching period SavingsManualTransaction as a read-only SAVINGS_TRANSFER sorted chronologically when includeSavingsTransfers is true', async () => {
    const txs = [
      {
        id: 10,
        snapshotId: 12,
        type: 'DEDUCTION',
        sourceType: 'MANUAL',
        sourceId: null,
        fixedEssentialCategory: 'TRANSPORT',
        bucketKey: null,
        label: 'Transport Quota',
        amount: 300_000,
        date: new Date('2026-11-28T06:00:00.000Z'),
        createdAt: new Date('2026-11-28T06:00:00.000Z'),
      },
      {
        id: 11,
        snapshotId: 12,
        type: 'DEDUCTION',
        sourceType: 'MANUAL',
        sourceId: null,
        fixedEssentialCategory: null,
        bucketKey: 'food',
        label: 'Lunch',
        amount: 45_000,
        date: new Date('2026-12-01T12:00:00.000Z'),
        createdAt: new Date('2026-12-01T12:00:00.000Z'),
      },
    ];
    const savingsRows = [
      {
        id: 145,
        userId: 1,
        label: 'P1 Savings Transfer (12/2026)',
        amount: 1_000_000,
        instrumentType: SavingsInstrumentType.LIQUID_CASH,
        date: new Date('2026-11-29T10:00:00.000Z'),
        createdAt: new Date('2026-11-29T10:00:00.000Z'),
      },
    ];
    const { selectors } = createSelectorsWithMocks({ transactions: txs, savingsRows });

    const res: any[] = await (selectors as any).listTransactions(12, 2026, 1, {
      includeSavingsTransfers: true,
    });

    expect(res).toHaveLength(3);
    expect(res.map((r) => r.label)).toEqual([
      'Transport Quota',
      'P1 Savings Transfer (12/2026)',
      'Lunch',
    ]);
    expect(res[1]).toMatchObject({
      id: -145,
      snapshotId: 12,
      type: 'SAVINGS_TRANSFER',
      sourceType: 'SAVINGS_TRANSFER',
      sourceId: 145,
      fixedEssentialCategory: null,
      bucketKey: null,
      label: 'P1 Savings Transfer (12/2026)',
      amount: 1_000_000,
      readOnly: true,
      instrumentType: SavingsInstrumentType.LIQUID_CASH,
    });
  });

  it('excludes Internal Vault Rebalance entries, non-positive amounts, and deposits tagged for other periods', async () => {
    const savingsRows = [
      {
        id: 201,
        userId: 1,
        label: 'Internal Vault Rebalance: Liquid Emergency Cash to Investment RDPU',
        amount: 500_000,
        instrumentType: SavingsInstrumentType.INVESTMENT_RDPU,
        date: new Date('2026-12-01T08:00:00.000Z'),
        createdAt: new Date('2026-12-01T08:00:00.000Z'),
      },
      {
        id: 202,
        userId: 1,
        label: 'P1 Savings Transfer (12/2026)',
        amount: -250_000,
        instrumentType: SavingsInstrumentType.LIQUID_CASH,
        date: new Date('2026-12-01T09:00:00.000Z'),
        createdAt: new Date('2026-12-01T09:00:00.000Z'),
      },
      {
        id: 203,
        userId: 1,
        label: 'P1 Savings Transfer (11/2026)',
        amount: 6_341,
        instrumentType: SavingsInstrumentType.LIQUID_CASH,
        date: new Date('2026-11-23T09:00:00.000Z'),
        createdAt: new Date('2026-11-23T09:00:00.000Z'),
      },
      {
        id: 204,
        userId: 1,
        label: 'Manual Deposit Without Tag',
        amount: 150_000,
        instrumentType: SavingsInstrumentType.LIQUID_CASH,
        date: new Date('2026-12-01T10:00:00.000Z'),
        createdAt: new Date('2026-12-01T10:00:00.000Z'),
      },
      {
        id: 205,
        userId: 1,
        label: 'P1 Savings Transfer (12/2026)',
        amount: 1_000_000,
        instrumentType: SavingsInstrumentType.LIQUID_CASH,
        date: new Date('2026-11-29T10:00:00.000Z'),
        createdAt: new Date('2026-11-29T10:00:00.000Z'),
      },
    ];
    const { selectors } = createSelectorsWithMocks({ transactions: [], savingsRows });

    const res: any[] = await (selectors as any).listTransactions(12, 2026, 1, {
      includeSavingsTransfers: true,
    });

    expect(res).toHaveLength(1);
    expect(res[0].sourceId).toBe(205);
  });

  it('returns only prisma.transaction rows without querying savingsManualTransaction when includeSavingsTransfers is omitted or false', async () => {
    const txs = [
      {
        id: 10,
        snapshotId: 12,
        type: 'DEDUCTION',
        sourceType: 'MANUAL',
        label: 'Lunch',
        amount: 45_000,
        date: new Date('2026-12-01T12:00:00.000Z'),
      },
    ];
    const savingsRows = [
      {
        id: 145,
        userId: 1,
        label: 'P1 Savings Transfer (12/2026)',
        amount: 1_000_000,
        instrumentType: SavingsInstrumentType.LIQUID_CASH,
        date: new Date('2026-11-29T10:00:00.000Z'),
      },
    ];
    const { selectors, prismaMock } = createSelectorsWithMocks({ transactions: txs, savingsRows });

    const resDefault = await selectors.listTransactions(12, 2026, 1);
    const resFalse = await (selectors as any).listTransactions(12, 2026, 1, {
      includeSavingsTransfers: false,
    });

    expect(resDefault).toEqual(txs);
    expect(resFalse).toEqual(txs);
    expect(prismaMock.savingsManualTransaction.findMany).not.toHaveBeenCalled();
  });
});
