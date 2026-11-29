import { ReportsSelectors } from './reports.selectors';

describe('ReportsSelectors Phase 5 (Spending Leaks, Cost of Debt & Annual SPT Summary - TDD)', () => {
  it('computes spending leak breakdown, weekday burn heatmap, cost of debt, and 31-Dec SPT summary from live ledger models', async () => {
    const prismaMock: any = {
      globalConfig: { findFirst: jest.fn().mockResolvedValue({ userId: 2, baseSalary: 5_000_000 }) },
      monthlySnapshot: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 1,
            userId: 2,
            month: 11,
            year: 2026,
            status: 'DRAFT',
            finalTotalIncome: 5_500_000,
            netSalaryIncome: 5_500_000,
            thrAmount: 0,
            bonusAmount: 0,
            extraIncome: 0,
            totalDeductions: 1_500_000,
            transactions: [
              { id: 1, type: 'DAILY_EXPENSE', label: 'Kopi Kenangan', amount: 34_000, date: new Date('2026-11-23T05:00:00Z') }, // Mon
              { id: 2, type: 'DAILY_EXPENSE', label: 'Sate Ayam', amount: 56_000, date: new Date('2026-11-21T05:00:00Z') }, // Sat
              { id: 3, type: 'CREDIT_BILL', label: 'Biaya E-Billing Permata', amount: 5_000, date: new Date('2026-11-24T05:00:00Z') },
            ],
          },
          {
            id: 2,
            userId: 2,
            month: 12,
            year: 2026,
            status: 'DRAFT',
            finalTotalIncome: 9_000_000,
            netSalaryIncome: 5_500_000,
            thrAmount: 3_500_000,
            bonusAmount: 0,
            extraIncome: 0,
            totalDeductions: 1_200_000,
            transactions: [
              { id: 4, type: 'DAILY_EXPENSE', label: 'Kopi Starbucks', amount: 65_000, date: new Date('2026-12-01T05:00:00Z') },
            ],
          },
        ]),
      },
      liabilityLineItem: {
        findMany: jest.fn().mockResolvedValue([
          { id: 10, userId: 2, month: 12, year: 2026, category: 'PERSONAL_DEBT', title: 'SPinjam Loan (1/3)', principalAmount: 900_000, monthlyAmount: 335_578, tenorMonths: 3, isSettled: false },
          { id: 11, userId: 2, month: 1, year: 2027, category: 'PERSONAL_DEBT', title: 'SPinjam Loan (2/3)', principalAmount: 900_000, monthlyAmount: 335_578, tenorMonths: 3, isSettled: false },
        ]),
      },
      creditCardTransaction: {
        findMany: jest.fn().mockResolvedValue([
          { id: 5, userId: 2, label: 'Biaya E-Billing Permata', category: 'Bank Fee', amount: 5_000, chargeType: 'FULL', billingMonth: 12, billingYear: 2026, tenor: 1, status: 'ACTIVE', isActive: true },
        ]),
      },
      savingsManualTransaction: {
        findMany: jest.fn().mockResolvedValue([{ id: 1, userId: 2, amount: 500_000, type: 'DEPOSIT' }]),
      },
      portfolioHolding: {
        findMany: jest.fn().mockResolvedValue([{ id: 1, userId: 2, name: 'RDPU', assetClass: 'MONEY_MARKET', costBasisRp: 1_000_000, currentValueRp: 1_050_000, isActive: true }]),
      },
      receivable: {
        findMany: jest.fn().mockResolvedValue([{ id: 1, userId: 2, principalRp: 200_000, paidAmountRp: 50_000, status: 'PARTIAL' }]),
      },
    };
    const selectors = new ReportsSelectors(prismaMock, {} as any, {} as any, {} as any, {} as any);

    const insights = await selectors.getInsightsDetail(12, 2026, 2);
    expect(insights.spendingLeaks.some((s) => s.category === 'Coffee & Nicotine' && s.amountRp === 65_000)).toBe(true);
    expect(insights.costOfDebt.monthlyBankFeesAndInterestRp).toBeGreaterThan(0);
    expect(insights.weekdayBurn.length).toBe(7);

    const annual = await selectors.getAnnualSummary(2026, 2);
    expect(annual.incomeSummary.grossAnnualInflowRp).toBe(14_500_000);
    expect(annual.incomeSummary.thrTotalRp).toBe(3_500_000);
    expect(annual.dec31AssetSnapshot.portfolioHoldingsRp).toBe(1_050_000);
    expect(annual.dec31AssetSnapshot.openReceivablesRp).toBe(150_000);
    expect(annual.dec31LiabilitySnapshot.unsettledRemainingRp).toBeGreaterThan(0);
    expect(annual.taxEstimate).toBeDefined();
    expect(annual.taxEstimate.ptkpCode).toBe('TK/0');
    expect(annual.taxEstimate.monthlyBreakdown.length).toBe(12);
  });
});
