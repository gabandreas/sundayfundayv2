import { ForbiddenException } from '@nestjs/common';
import { PortfolioService } from './portfolio.service';
import { PortfolioSelectors } from './portfolio.selectors';

describe('PortfolioModule (TDD RED->GREEN)', () => {
  it('computes cost basis, current value, unrealized gain/loss, class breakdown, and enforces tenant isolation', async () => {
    const holdings: any[] = [];
    let nextId = 1;
    const prismaMock: any = {
      portfolioHolding: {
        create: jest.fn().mockImplementation(async ({ data }) => {
          const row = { id: nextId++, isActive: true, ...data };
          holdings.push(row);
          return row;
        }),
        findMany: jest.fn().mockImplementation(async ({ where }) => {
          return holdings.filter((h) => h.userId === where.userId && h.isActive !== false);
        }),
        findUnique: jest.fn().mockImplementation(async ({ where }) => {
          return holdings.find((h) => h.id === where.id) ?? null;
        }),
        update: jest.fn().mockImplementation(async ({ where, data }) => {
          const idx = holdings.findIndex((h) => h.id === where.id);
          holdings[idx] = { ...holdings[idx], ...data };
          return holdings[idx];
        }),
        delete: jest.fn().mockImplementation(async ({ where }) => {
          const idx = holdings.findIndex((h) => h.id === where.id);
          return holdings.splice(idx, 1)[0];
        }),
      },
    };
    const auditMock: any = { record: jest.fn() };
    const service = new PortfolioService(prismaMock, auditMock);
    const selectors = new PortfolioSelectors(prismaMock);

    const h1 = await service.create(
      {
        name: 'Sucorinvest Money Market',
        assetClass: 'MONEY_MARKET',
        institution: 'Bibit',
        costBasisRp: 2_000_000,
        currentValueRp: 2_120_000,
        annualYieldPct: 5.5,
      },
      2,
    );
    await service.create(
      {
        name: 'BluDeposito 3M',
        assetClass: 'TIME_DEPOSIT',
        institution: 'BCA Digital',
        costBasisRp: 3_000_000,
        currentValueRp: 3_050_000,
        annualYieldPct: 4.75,
      },
      2,
    );

    await expect(service.update(h1.id, { currentValueRp: 100 }, 1)).rejects.toThrow(ForbiddenException);

    const view = await selectors.listForUser(2, 1_000_000);
    expect(view.summary.totalCostBasisRp).toBe(5_000_000);
    expect(view.summary.totalCurrentValueRp).toBe(5_170_000);
    expect(view.summary.unrealizedGainLossRp).toBe(170_000);
    expect(typeof view.summary.overallAnnualizedReturnPct).toBe('number');
    expect(view.allocationByClass.length).toBe(2);
    expect(view.topUpSuggestions.length).toBe(2);
  });
});
