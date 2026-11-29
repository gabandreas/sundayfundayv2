import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { RulesService } from './rules.service';
import { RulesSelectors } from './rules.selectors';

describe('RulesModule (TDD)', () => {
  const buildHarness = () => {
    const store: any[] = [];
    let nextId = 1;

    const prisma: any = {
      transactionRule: {
        findMany: jest.fn(async ({ where }: any) =>
          store
            .filter((r) => r.userId === where.userId && (where.isActive === undefined || r.isActive === where.isActive))
            .sort((a, b) => (a.priority !== b.priority ? a.priority - b.priority : a.id - b.id)),
        ),
        findUnique: jest.fn(async ({ where }: any) => store.find((r) => r.id === where.id) ?? null),
        count: jest.fn(async ({ where }: any) => store.filter((r) => r.userId === where.userId).length),
        create: jest.fn(async ({ data }: any) => {
          const row = { id: nextId++, hitCount: 0, ...data, createdAt: new Date(), updatedAt: new Date() };
          store.push(row);
          return row;
        }),
        createMany: jest.fn(async ({ data }: any) => {
          for (const item of data) {
            store.push({ id: nextId++, hitCount: 0, ...item, createdAt: new Date(), updatedAt: new Date() });
          }
          return { count: data.length };
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const row = store.find((r) => r.id === where.id);
          if (data.hitCount?.increment) {
            row.hitCount += data.hitCount.increment;
          } else {
            Object.assign(row, data);
          }
          return row;
        }),
        delete: jest.fn(async ({ where }: any) => {
          const idx = store.findIndex((r) => r.id === where.id);
          return idx >= 0 ? store.splice(idx, 1)[0] : null;
        }),
      },
    };

    const goBridge: any = {
      matchTransactionRules: jest.fn(async (req: any) => {
        const { matchTransactionRulesTs } = require('../calculator/erp-engines');
        return { ...matchTransactionRulesTs(req), engineSource: 'GO_BINARY' };
      }),
    };

    const selectors = new RulesSelectors(prisma, goBridge);
    const service = new RulesService(prisma, selectors);
    return { store, prisma, selectors, service };
  };

  it('creates rules, enforces strict IDOR ownership, and matches via GoBridge priority order', async () => {
    const { service, selectors } = buildHarness();

    const r1 = await service.create(2, {
      name: 'KRL Transit',
      pattern: 'krl|commuter|mrt',
      matchField: 'ANY',
      targetType: 'ROUTINE_BILL',
      targetCategory: 'Transport & Commute',
      fixedEssentialCategory: 'TRANSPORT',
      priority: 10,
      isActive: true,
    });
    expect(r1.id).toBeGreaterThan(0);

    await expect(
      service.update(3, r1.id, { name: 'Hijacked' }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.remove(2, 9999),
    ).rejects.toThrow(NotFoundException);

    const testRes = await selectors.matchSingleForUser(2, 'Topup Kartu KRL Commuter');
    expect(testRes.matched).toBe(true);
    expect(testRes.fixedEssentialCategory).toBe('TRANSPORT');
    expect(testRes.targetCategory).toBe('Transport & Commute');
  });

  it('seeds starter rules once when user has none and increments hitCount only on explicit recordHit', async () => {
    const { service, selectors, store } = buildHarness();
    const firstSeed = await service.seedDefaults(5);
    expect(firstSeed.seededCount).toBeGreaterThanOrEqual(4);

    const secondSeed = await service.seedDefaults(5);
    expect(secondSeed.seededCount).toBe(0);

    const match = await selectors.matchSingleForUser(5, 'GrabFood Geprek');
    expect(match.matched).toBe(true);
    expect(store.find((r) => r.id === match.ruleId)?.hitCount).toBe(0);

    await service.recordHit(5, match.ruleId!);
    expect(store.find((r) => r.id === match.ruleId)?.hitCount).toBe(1);
  });
});
