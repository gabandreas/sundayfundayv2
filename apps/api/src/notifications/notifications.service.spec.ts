import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { NotificationsBus } from './notifications.bus';

describe('NotificationsService (TDD)', () => {
  const buildHarness = () => {
    const rows: any[] = [];
    let nextId = 1;

    const prisma: any = {
      erpNotification: {
        findUnique: jest.fn(async ({ where }: any) => {
          if (where.id !== undefined) {
            return rows.find((r) => r.id === where.id) ?? null;
          }
          if (where.userId_dedupeKey) {
            const { userId, dedupeKey } = where.userId_dedupeKey;
            return (
              rows.find((r) => r.userId === userId && r.dedupeKey === dedupeKey) ??
              null
            );
          }
          return null;
        }),
        create: jest.fn(async ({ data }: any) => {
          const created = {
            id: nextId++,
            ...data,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          rows.push(created);
          return created;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const row = rows.find((r) => r.id === where.id);
          Object.assign(row, data, { updatedAt: new Date() });
          return row;
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          let count = 0;
          for (const r of rows) {
            if (where.userId && r.userId !== where.userId) continue;
            if (where.status && r.status !== where.status) continue;
            if (where.id?.in && !where.id.in.includes(r.id)) continue;
            Object.assign(r, data, { updatedAt: new Date() });
            count++;
          }
          return { count };
        }),
        findMany: jest.fn(async ({ where }: any) =>
          rows.filter((r) => {
            if (where.userId && r.userId !== where.userId) return false;
            if (where.status?.in && !where.status.in.includes(r.status)) return false;
            return true;
          }),
        ),
      },
      globalConfig: { findFirst: jest.fn(async () => null) },
      monthlySnapshot: { findUnique: jest.fn(async () => null) },
      creditCardTransaction: { findMany: jest.fn(async () => []) },
    };

    const creditService: any = {
      toggleLineItemSettled: jest.fn(async (id: number, settled: boolean, userId: number) => ({
        id,
        isSettled: settled,
        userId,
        month: 12,
        year: 2026,
      })),
      shiftLineItem: jest.fn(async (id: number, dto: any, userId: number) => ({
        shiftedCount: 1,
        affectedPeriods: [
          { month: 12, year: 2026 },
          { month: 1, year: 2027 },
        ],
        id,
        dto,
        userId,
      })),
      settleBulkLineItems: jest.fn(async () => ({ updatedCount: 1 })),
    };

    const creditSelectors: any = {
      getLiabilityMatrix: jest.fn(async () => ({ lineItemsPerMonth: {} })),
    };

    const goBridge: any = {
      evaluateNotifications: jest.fn(async () => ({
        candidates: [],
        upcomingCount: 0,
        overdueCount: 0,
        totalUpcomingRp: 0,
        cashSufficient: true,
        cashGapRp: 0,
        engineSource: 'GO_BINARY',
      })),
    };

    const bus = new NotificationsBus();
    const service = new NotificationsService(
      prisma,
      creditService,
      creditSelectors,
      goBridge,
      bus,
    );

    return { rows, prisma, creditService, creditSelectors, goBridge, bus, service };
  };

  it('dedupes by (userId, dedupeKey), emits SSE only on creation, and never resurrects ACTIONED notifications', async () => {
    const { service, bus } = buildHarness();
    const events: any[] = [];
    const sub = bus.streamForUser(2).subscribe((e) => events.push(e));

    const cand = {
      dedupeKey: 'BILL_DUE:101:2026-12-01:H-1',
      type: 'BILL_DUE_REMINDER' as const,
      severity: 'URGENCY' as const,
      title: 'Due in 1 day: SPayLater',
      body: 'Rp 300.000',
      actionPayload: {
        kind: 'LIABILITY_LINE_ITEM',
        lineItemId: 101,
        month: 12,
        year: 2026,
        amountRp: 300000,
      },
    };

    const first = await service.upsertCandidate(2, cand);
    const second = await service.upsertCandidate(2, cand);

    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(events.filter((e) => e.kind === 'CREATED')).toHaveLength(1);

    await service.executeAction(2, first.notification.id, { action: 'MARK_PAID' });
    const third = await service.upsertCandidate(2, cand);
    expect(third.created).toBe(false);
    expect(third.notification.status).toBe('ACTIONED');

    sub.unsubscribe();
  });

  it('enforces strict IDOR isolation when user 3 attempts to action user 2 notification', async () => {
    const { service } = buildHarness();
    const { notification } = await service.upsertCandidate(2, {
      dedupeKey: 'SYS:U2:1',
      type: 'SYSTEM',
      severity: 'INFO',
      title: 'Private Alert',
      body: 'User 2 only',
      actionPayload: {},
    });

    await expect(
      service.executeAction(3, notification.id, { action: 'DISMISS' }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.executeAction(2, 99999, { action: 'DISMISS' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('executes MARK_PAID and DEFER_NEXT_CYCLE directly against CreditService and updates notification status', async () => {
    const { service, creditService } = buildHarness();

    const bill1 = await service.upsertCandidate(2, {
      dedupeKey: 'BILL_DUE:501:2026-12-05:H-1',
      type: 'BILL_DUE_REMINDER',
      severity: 'URGENCY',
      title: 'PayLater 1',
      body: 'Rp 250.000',
      actionPayload: { kind: 'LIABILITY_LINE_ITEM', lineItemId: 501, month: 12, year: 2026 },
    });

    const paidRes = await service.executeAction(2, bill1.notification.id, {
      action: 'MARK_PAID',
    });
    expect(creditService.toggleLineItemSettled).toHaveBeenCalledWith(501, true, 2);
    expect(paidRes.notification.status).toBe('ACTIONED');

    const bill2 = await service.upsertCandidate(2, {
      dedupeKey: 'BILL_DUE:502:2026-12-11:H-2',
      type: 'BILL_DUE_REMINDER',
      severity: 'CAUTION',
      title: 'PayLater 2',
      body: 'Rp 400.000',
      actionPayload: { kind: 'LIABILITY_LINE_ITEM', lineItemId: 502, month: 12, year: 2026 },
    });

    const deferRes = await service.executeAction(2, bill2.notification.id, {
      action: 'DEFER_NEXT_CYCLE',
    });
    expect(creditService.shiftLineItem).toHaveBeenCalledWith(
      502,
      { direction: 'LATER' },
      2,
    );
    expect(deferRes.notification.status).toBe('ACTIONED');
  });
});
