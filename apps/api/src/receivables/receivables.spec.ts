import { ForbiddenException, BadRequestException } from '@nestjs/common';
import { ReceivablesService } from './receivables.service';
import { ReceivablesSelectors } from './receivables.selectors';

describe('ReceivablesModule (TDD RED->GREEN)', () => {
  it('creates a receivable, records partial then full repayments, rejects overpayment, and computes aging buckets cleanly', async () => {
    const store: any[] = [];
    const paymentStore: any[] = [];
    let nextId = 10;

    const prismaMock: any = {
      receivable: {
        create: jest.fn().mockImplementation(async ({ data }) => {
          const row = { id: nextId++, ...data, paidAmountRp: 0, status: 'OPEN', payments: [] };
          store.push(row);
          return row;
        }),
        findUnique: jest.fn().mockImplementation(async ({ where }) => {
          const r = store.find((x) => x.id === where.id);
          return r ? { ...r, payments: paymentStore.filter((p) => p.receivableId === r.id) } : null;
        }),
        findMany: jest.fn().mockImplementation(async ({ where }) => {
          return store
            .filter((x) => x.userId === where.userId)
            .map((r) => ({ ...r, payments: paymentStore.filter((p) => p.receivableId === r.id) }));
        }),
        update: jest.fn().mockImplementation(async ({ where, data }) => {
          const idx = store.findIndex((x) => x.id === where.id);
          store[idx] = { ...store[idx], ...data };
          return store[idx];
        }),
        delete: jest.fn().mockImplementation(async ({ where }) => {
          const idx = store.findIndex((x) => x.id === where.id);
          return store.splice(idx, 1)[0];
        }),
      },
      receivablePayment: {
        create: jest.fn().mockImplementation(async ({ data }) => {
          const p = { id: nextId++, ...data };
          paymentStore.push(p);
          return p;
        }),
      },
    };
    const auditMock: any = { record: jest.fn() };
    const service = new ReceivablesService(prismaMock, auditMock);
    const selectors = new ReceivablesSelectors(prismaMock);

    const created = await service.create(
      {
        counterparty: 'Andi',
        title: 'Talangan Makan Siang',
        category: 'SHARED_ADVANCE',
        principalRp: 100_000,
        issuedDate: '2026-11-20',
      },
      2,
    );
    expect(created.status).toBe('OPEN');

    // Overpayment > 100,000 must throw BadRequestException
    await expect(
      service.recordPayment(created.id, { amountRp: 120_000, paidDate: '2026-11-22' }, 2),
    ).rejects.toThrow(BadRequestException);

    // Partial repayment -> PARTIAL
    const partial = await service.recordPayment(
      created.id,
      { amountRp: 40_000, paidDate: '2026-11-22', note: 'Transfer 1' },
      2,
    );
    expect(partial.paidAmountRp).toBe(40_000);
    expect(partial.status).toBe('PARTIAL');

    // Remaining repayment -> SETTLED
    const settled = await service.recordPayment(
      created.id,
      { amountRp: 60_000, paidDate: '2026-11-25', note: 'Transfer 2' },
      2,
    );
    expect(settled.paidAmountRp).toBe(100_000);
    expect(settled.status).toBe('SETTLED');

    // Add an aged open item (> 30 days ago) for aging bucket check
    await service.create(
      {
        counterparty: 'Budi',
        title: 'Reimburse Transport',
        category: 'OFFICE_REIMBURSE',
        principalRp: 150_000,
        issuedDate: '2026-10-01',
        expectedDueDate: '2026-10-15',
      },
      2,
    );

    // Cross-tenant IDOR protection
    await expect(service.markStatus(created.id, 'WRITTEN_OFF', 1)).rejects.toThrow(ForbiddenException);

    const summary = await selectors.listForUser(2, new Date('2026-11-26T00:00:00.000Z'));
    expect(summary.summary.totalOpenRp).toBe(150_000);
    expect(summary.summary.collectedTotalRp).toBe(100_000);
    expect(summary.summary.agingBuckets.d31PlusRp).toBe(150_000);
    expect(summary.perPersonSummary.length).toBe(2);
    expect(summary.perPersonSummary[0]).toMatchObject({ counterparty: 'Budi', openRp: 150_000 });
  });
});
