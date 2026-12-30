import { GoBridgeService } from './go-bridge.service';
import { resolveStudioConfig } from '../config/studio.defaults';
import {
  analyzePortfolioTs,
  estimateAnnualTaxTs,
  optimizeTripBudgetTs,
  runDoctorAuditTs,
  simplifyGroupDebtsTs,
  solveGoalTargetTs,
} from './erp-engines';
import {
  buildExecutiveHorizonTs,
  buildPaydayPlaybookTs,
  computeLifeEnergyTs,
  computeLosslessSlices,
  computeNetWorthTs,
  computePaycycleHorizonTs,
  diffStatementItemsTs,
  evaluateAnomaliesTs,
  evaluateConfiguredWaterfallTs,
  evaluateEnvelopesTs,
  evaluateFormulaSuiteTs,
  evaluateWalletGuardTs,
  optimizeAllocationFrontierTs,
  optimizeDebtPayoffTs,
  parseStatementBatchTs,
  routeTransactionToPaycycleTs,
  runForecastTs,
  runIntelligenceBatchTs,
  runMonteCarloTs,
  simulateCutoffTs,
  simulateTimelineTs,
  buildCashRadarTs,
} from './hybrid-engine';

describe('Hybrid Engine (Go <-> TypeScript Parity & Financial Precision)', () => {
  it('distributes lossless Rp remainder on 92,000 / 3 into 30,667 / 30,667 / 30,666', () => {
    const { slices, totalPrincipal } = computeLosslessSlices(92000, 0, 3, 'PRINCIPAL_SPLIT');
    expect(totalPrincipal).toBe(92000);
    expect(slices).toEqual([30667, 30667, 30666]);
    expect(slices.reduce((a, b) => a + b, 0)).toBe(92000);
  });

  it('routes SPayLater dynamic H-15 formula (DAYS_IN_MONTH - 15, >= cutoff) and Bank Permata Credit Card 25th cutoff identically to domain rules', () => {
    // 1. SPayLater in 30-day Nov (30 - 15 = 15th cutoff): Nov 14 (<15) -> 11/2026; Nov 15 & Nov 23 (>=15) -> 12/2026
    const spNov14 = simulateCutoffTs({
      instrument: 'SPAYLATER',
      principalAmount: 75000,
      tenorMonths: 1,
      purchaseDate: '2026-11-14',
    });
    expect(spNov14.crossedCutoff).toBe(false);
    expect(spNov14.cutoffDay).toBe(15);
    expect(spNov14.startPeriodMonth).toBe(11);
    expect(spNov14.firstDueDateIso).toBe('2026-11-25');

    const spNov23 = simulateCutoffTs({
      instrument: 'SPAYLATER',
      principalAmount: 52000,
      tenorMonths: 1,
      purchaseDate: '2026-11-23',
    });
    expect(spNov23.crossedCutoff).toBe(true);
    expect(spNov23.cutoffDay).toBe(15);
    expect(spNov23.startPeriodMonth).toBe(12);
    expect(spNov23.startPeriodYear).toBe(2026);
    expect(spNov23.firstDueDateIso).toBe('2026-12-25');

    // 2. SPayLater in 31-day Dec (31 - 15 = 16th cutoff): Dec 15 (<16) -> 12/2026; Dec 16 (>=16) -> 01/2027
    const spDec15 = simulateCutoffTs({
      instrument: 'SPAYLATER',
      principalAmount: 100000,
      tenorMonths: 1,
      purchaseDate: '2026-12-15',
    });
    expect(spDec15.crossedCutoff).toBe(false);
    expect(spDec15.cutoffDay).toBe(16);
    expect(spDec15.startPeriodMonth).toBe(12);
    expect(spDec15.firstDueDateIso).toBe('2026-12-25');

    const spDec16 = simulateCutoffTs({
      instrument: 'SPAYLATER',
      principalAmount: 100000,
      tenorMonths: 1,
      purchaseDate: '2026-12-16',
    });
    expect(spDec16.crossedCutoff).toBe(true);
    expect(spDec16.cutoffDay).toBe(16);
    expect(spDec16.startPeriodMonth).toBe(1);
    expect(spDec16.startPeriodYear).toBe(2027);
    expect(spDec16.firstDueDateIso).toBe('2027-01-25');

    // 2b. February non-leap (2027 -> 28 - 15 = 13th) & leap (2028 -> 29 - 15 = 14th) + custom cutoffFormula
    const spFeb27 = simulateCutoffTs({
      instrument: 'SPAYLATER',
      principalAmount: 100000,
      tenorMonths: 1,
      purchaseDate: '2027-02-13',
    });
    expect(spFeb27.crossedCutoff).toBe(true);
    expect(spFeb27.cutoffDay).toBe(13);
    expect(spFeb27.startPeriodMonth).toBe(3);

    const customFeb = simulateCutoffTs({
      instrument: 'SPAYLATER',
      principalAmount: 150000,
      tenorMonths: 1,
      purchaseDate: '2027-02-15',
      cutoffFormula: 'MIN(20, DAYS_IN_MONTH - 8)',
      cutoffBoundaryInclusive: false,
      preCutoffOffsetMonths: 0,
      postCutoffOffsetMonths: 1,
      dueDayOverride: 31,
    } as any);
    expect(customFeb.cutoffDay).toBe(20);
    expect(customFeb.crossedCutoff).toBe(false);
    expect(customFeb.firstDueDateIso).toBe('2027-02-28');

    // 3. Bank Permata CC (25th cutoff -> 11th due): Nov 25 -> 12/2026 (due 2026-12-11); Nov 26 -> 01/2027 (due 2027-01-11)
    const ccNov25 = simulateCutoffTs({
      instrument: 'CREDIT_CARD',
      principalAmount: 77000,
      tenorMonths: 1,
      purchaseDate: '2026-11-25',
    });
    expect(ccNov25.crossedCutoff).toBe(false);
    expect(ccNov25.cutoffDay).toBe(25);
    expect(ccNov25.dueDay).toBe(11);
    expect(ccNov25.startPeriodMonth).toBe(12);
    expect(ccNov25.firstDueDateIso).toBe('2026-12-11');

    const ccNov26 = simulateCutoffTs({
      instrument: 'CREDIT_CARD',
      principalAmount: 350000,
      tenorMonths: 1,
      purchaseDate: '2026-11-26',
    });
    expect(ccNov26.crossedCutoff).toBe(true);
    expect(ccNov26.cutoffDay).toBe(25);
    expect(ccNov26.startPeriodMonth).toBe(1);
    expect(ccNov26.startPeriodYear).toBe(2027);
    expect(ccNov26.firstDueDateIso).toBe('2027-01-11');

    // 4. Weekend 11th due date triggers H-1 working-day early-payment advisory (2027-04-11 Sunday -> 2027-04-09 Friday)
    const ccWeekendDue = simulateCutoffTs({
      instrument: 'CREDIT_CARD',
      principalAmount: 250000,
      tenorMonths: 1,
      purchaseDate: '2027-03-10',
    });
    expect(ccWeekendDue.firstDueDateIso).toBe('2027-04-11');
    expect(ccWeekendDue.advice).toContain('2027-04-09');
  });

  it('executes Go binary parity check for core simulation commands when binary exists', async () => {
    const bridge = new GoBridgeService();
    const cutoffReq = {
      instrument: 'SPAYLATER' as const,
      amountMode: 'PRINCIPAL_SPLIT' as const,
      principalAmount: 92000,
      tenorMonths: 3,
      purchaseDate: '2026-11-16',
      periodNetIncome: 5904000,
      currentPeriodObligations: 4017341,
      nextPeriodObligations: 3171115,
      nextPeriodNetIncome: 9840917,
      safeHeadroom: 86659,
    };
    const { engineSource: _src, ...bridgeClean } = await bridge.simulateCutoff(cutoffReq);
    expect(bridgeClean).toEqual(simulateCutoffTs(cutoffReq));

    const monthlyContext = [
      { month: 12, year: 2026, label: "DEC '26", netIncomeRp: 9376925, existingObligationsRp: 5102594, essentialLivingRp: 1800000, savingsTargetRp: 1000000, currentSelfRewardRp: 1474331 },
      { month: 1, year: 2027, label: "JAN '27", netIncomeRp: 5941000, existingObligationsRp: 3111017, essentialLivingRp: 2035000, savingsTargetRp: 1000000, currentSelfRewardRp: 0 },
      { month: 2, year: 2027, label: "FEB '27", netIncomeRp: 5891000, existingObligationsRp: 1500000, essentialLivingRp: 1800000, savingsTargetRp: 1000000, currentSelfRewardRp: 1591000 },
      { month: 3, year: 2027, label: "MAR '27", netIncomeRp: 5891000, existingObligationsRp: 940325, essentialLivingRp: 1800000, savingsTargetRp: 1000000, currentSelfRewardRp: 2150675 },
      { month: 4, year: 2027, label: "APR '27", netIncomeRp: 5891000, existingObligationsRp: 804055, essentialLivingRp: 1800000, savingsTargetRp: 1000000, currentSelfRewardRp: 2286945 },
      { month: 5, year: 2027, label: "MAY '27", netIncomeRp: 5891000, existingObligationsRp: 400000, essentialLivingRp: 1800000, savingsTargetRp: 1000000, currentSelfRewardRp: 2691000 },
      { month: 6, year: 2027, label: "JUN '27", netIncomeRp: 5891000, existingObligationsRp: 400000, essentialLivingRp: 1800000, savingsTargetRp: 1000000, currentSelfRewardRp: 2691000 },
      { month: 7, year: 2027, label: "JUL '27", netIncomeRp: 5891000, existingObligationsRp: 400000, essentialLivingRp: 1800000, savingsTargetRp: 1000000, currentSelfRewardRp: 2691000 },
    ];

    const financedReq = {
      instrument: 'SPAYLATER' as const,
      amountMode: 'PRINCIPAL_SPLIT' as const,
      principalAmount: 150000,
      tenorMonths: 3,
      purchaseDate: '2026-12-03',
      interestRateMonthlyPct: 2.45,
      handlingFeePct: 1,
      monthlyContext,
    };
    const financedTs = simulateCutoffTs(financedReq as any);
    expect((financedTs as any).handlingFeeRp).toBe(1500);
    expect((financedTs as any).totalInterestRp).toBe(11025);
    expect((financedTs as any).totalPayableRp).toBe(162525);
    expect(financedTs.monthlySliceFirst).toBe(54175);

    const { engineSource: _src1, ...financedGo } = await bridge.simulateCutoff(financedReq as any);
    expect(financedGo).toEqual(financedTs);

    const reebokReq = {
      instrument: 'SPAYLATER' as const,
      amountMode: 'PRINCIPAL_SPLIT' as const,
      principalAmount: 1200000,
      tenorMonths: 6,
      purchaseDate: '2026-12-03',
      interestRateMonthlyPct: 0,
      handlingFeePct: 0,
      monthlyContext,
    };
    const reebokTs = simulateCutoffTs(reebokReq as any);
    expect(reebokTs.verdict).toBe('OVER_LIMIT');
    expect((reebokTs as any).recommendedSafeDateIso).toBe('2027-01-16');
    expect((reebokTs as any).recommendedSafePeriodLabel).toBe("FEB '27");
    expect((reebokTs as any).monthImpacts).toHaveLength(6);
    expect((reebokTs as any).monthImpacts[1].status).toBe('ERODES_SAVINGS');

    const { engineSource: _src2, ...reebokGo } = await bridge.simulateCutoff(reebokReq as any);
    expect(reebokGo).toEqual(reebokTs);

    const timelineReq = {
      periodMonth: 11,
      periodYear: 2026,
      paycheckDateIso: '2026-11-27',
      paycheckAmount: 5904000,
      thrDateIso: '2026-12-18',
      thrAmount: 3500000,
      nextPaycheckDateIso: '2026-12-28',
      nextPaycheckAmount: 5904000,
      totalPaylaterDue: 2613115,
      paylaterDueDateIso: '2026-12-25',
      totalCreditCardDue: 734256,
      creditCardDueDateIso: '2026-12-11',
      totalPersonalDebtDue: 669970,
      personalDebtDueDateIso: '2026-12-08',
      dailyLivingPool: 1500000,
      routineBillsPool: 300000,
      coreSavingsTarget: 86659,
      spaylaterEarlyPayAmount: 1500000,
    };
    const { engineSource: _tsrc, ...tClean } = await bridge.simulateTimeline(timelineReq);
    expect(tClean).toEqual(simulateTimelineTs(timelineReq));

    const guardReq = {
      remainingLivingCash: 1000000,
      actualWalletBalance: 1200000,
      reservedBillsTotal: 600000,
      daysRemaining: 10,
      remainingWeekdays: 8,
      remainingWeekendDays: 2,
      weekendMultiplier: 1.5,
      isWeekendToday: false,
    };
    const { engineSource: _gsrc, ...gClean } = await bridge.evaluateWalletGuard(guardReq);
    expect(gClean).toEqual(evaluateWalletGuardTs(guardReq));

    const horizonReq = {
      selectedMonth: 11,
      selectedYear: 2026,
      periods: [
        {
          month: 11,
          year: 2026,
          periodLabel: "NOV '26",
          finalTotalIncome: 5904000,
          totalDebt: 4017341,
          fixedEssentials: 300000,
          actualDailyOperational: 1500000,
          bufferPocket: 0,
          actualSavings: 86659,
          selfReward: 0,
          deficitUncovered: 0,
          daysInCycle: 31,
        },
      ],
      contracts: [
        {
          id: 'c1',
          title: 'SPinjam Oct 23',
          category: 'PERSONAL_DEBT',
          merchantOrPlatform: 'SPinjam',
          monthlyInstallment: 73387,
          principalAmount: 220161,
          remainingPrincipal: 146774,
          remainingSlices: 2,
          totalTenor: 3,
          payoffMonth: 12,
          payoffYear: 2026,
          payoffDateLabel: "DEC '26",
        },
      ],
    };
    const { engineSource: _hsrc, ...hClean } = await bridge.buildExecutiveHorizon(horizonReq);
    expect(hClean).toEqual(buildExecutiveHorizonTs(horizonReq));
  });

  it('maintains 100% Go <-> TS parity across all 8 new institutional ERP engines', async () => {
    const bridge = new GoBridgeService();

    // 1. paycycle
    const pcReq = {
      month: 11,
      year: 2026,
      anchorDay: 27,
      shiftWeekendToFriday: true,
      explicitStartIso: '2026-11-27',
      explicitNextPaydayIso: '2026-12-28',
      weekendMultiplier: 1.5,
      remainingBudgetRp: 1500000,
      referenceDateIso: '2026-11-27',
    };
    const { engineSource: pcSrc, ...pcGo } = await bridge.computePaycycleHorizon(pcReq);
    expect(pcSrc).toBe('GO_BINARY');
    expect(pcGo).toEqual(computePaycycleHorizonTs(pcReq));

    const wfReq = {
      finalTotalIncomeRp: 5904000,
      totalDebtObligationsRp: 4017341,
      routineQuotasTotalRp: 300000,
      dailyLivingTargetRp: 1500000,
      bufferTargetRp: 0,
      coreSavingsP1TargetRp: 1000000,
      selfRewardP2TargetRp: 0,
    };
    const { engineSource: _wsrc, ...wfGo } = await bridge.evaluateConfiguredWaterfall(wfReq);
    expect(wfGo).toEqual(evaluateConfiguredWaterfallTs(wfReq));

    const rtReq = {
      txDateIso: '2026-11-15',
      instrumentType: 'PAYLATER',
      anchorDay: 27,
    };
    const { engineSource: _rsrc, ...rtGo } = await bridge.routeTransactionToPaycycle(rtReq);
    expect(rtGo).toEqual(routeTransactionToPaycycleTs(rtReq));

    // 2. networth
    const nwReq = {
      accounts: [
        { id: 'bca', name: 'BCA Payroll', institution: 'BCA', accountType: 'OPERATIONAL_BANK', balanceRp: 1886659, annualYieldPct: 0.1, includeInRunway: true },
        { id: 'rdpu', name: 'blu Batavia RDPU', institution: 'blu', accountType: 'MONEY_MARKET_RDPU', balanceRp: 2651561, annualYieldPct: 4.75, includeInRunway: true },
        { id: 'cash', name: 'Daily Cash', institution: 'Wallet', accountType: 'CASH_WALLET', balanceRp: 300000, annualYieldPct: 0, includeInRunway: true },
        { id: 'p1', name: 'Core P1 Vault', institution: 'P1', accountType: 'SAVINGS_VAULT', balanceRp: 1921345, annualYieldPct: 4.75, includeInRunway: true },
      ],
      upcomingPeriods: [
        { month: 11, year: 2026, label: "NOV '26", projectedSavingsP1Rp: 86659, projectedSurplusP2Rp: 0, totalDebtDueRp: 4017341, payLaterDueRp: 2613115, creditCardDueRp: 734256, personalDebtDueRp: 669970 },
        { month: 12, year: 2026, label: "DEC '26", projectedSavingsP1Rp: 1000000, projectedSurplusP2Rp: 2284802, totalDebtDueRp: 3171115, payLaterDueRp: 1622889, creditCardDueRp: 628256, personalDebtDueRp: 919970 },
        { month: 1, year: 2027, label: "JAN '27", projectedSavingsP1Rp: 538841, projectedSurplusP2Rp: 0, totalDebtDueRp: 1967159, payLaterDueRp: 816893, creditCardDueRp: 628256, personalDebtDueRp: 522010 },
        { month: 2, year: 2027, label: "FEB '27", projectedSavingsP1Rp: 1000000, projectedSurplusP2Rp: 670004, totalDebtDueRp: 835996, payLaterDueRp: 207740, creditCardDueRp: 628256, personalDebtDueRp: 0 },
      ],
    };
    const { engineSource: _nwsrc, ...nwGo } = await bridge.computeNetWorth(nwReq);
    expect(nwGo).toEqual(computeNetWorthTs(nwReq));

    // 3. forecaster
    const fcReq = {
      startingLiquidAssetsRp: 4838220,
      startingP1VaultRp: 1921345,
      emergencyFundTargetRp: 10000000,
      baselineDailyBurnRp: 50000,
      rdpuAnnualYieldPct: 4.75,
      variableShockPercent: 15,
      periods: [
        { month: 11, year: 2026, label: "NOV '26", totalIncomeRp: 5904000, totalDebtDueRp: 4017341, personalDebtDueRp: 669970, dailyLivingRp: 1500000, routineBillsRp: 300000, coreSavingsP1Rp: 86659, selfRewardP2Rp: 0 },
        { month: 12, year: 2026, label: "DEC '26", totalIncomeRp: 9840917, totalDebtDueRp: 3171115, personalDebtDueRp: 919970, dailyLivingRp: 2850000, routineBillsRp: 535000, coreSavingsP1Rp: 1000000, selfRewardP2Rp: 2284802 },
        { month: 1, year: 2027, label: "JAN '27", totalIncomeRp: 5891000, totalDebtDueRp: 1967159, personalDebtDueRp: 522010, dailyLivingRp: 2850000, routineBillsRp: 535000, coreSavingsP1Rp: 538841, selfRewardP2Rp: 0 },
        { month: 2, year: 2027, label: "FEB '27", totalIncomeRp: 5891000, totalDebtDueRp: 835996, personalDebtDueRp: 0, dailyLivingRp: 2850000, routineBillsRp: 535000, coreSavingsP1Rp: 1000000, selfRewardP2Rp: 670004 },
      ],
    };
    const { engineSource: _fcsrc, ...fcGo } = await bridge.runForecast(fcReq);
    expect(fcGo).toEqual(runForecastTs(fcReq));

    // 4. anomaly
    const anReq = {
      periodLabel: "NOV '26",
      totalCycleDays: 30,
      elapsedDays: 10,
      dailyLivingBudgetRp: 1500000,
      dailyLivingSpentRp: 750000,
      baselineDailyRateRp: 50000,
      cashTransactions: [{ id: 1, label: 'Kopi Bulk', category: 'FOOD', amountRp: 140000, dateIso: '2026-11-28' }],
      postCutoffItems: [{ title: 'Vape', instrument: 'SPAYLATER', purchaseDay: 15, amountRp: 141000 }],
      recurringCharges: [
        { label: 'Gemini AI Pro', category: 'ai', amountRp: 85470 },
        { label: 'Gemini AI Pro 2', category: 'ai', amountRp: 85470 },
      ],
    };
    const { engineSource: _ansrc, ...anGo } = await bridge.evaluateAnomalies(anReq);
    expect(anGo).toEqual(evaluateAnomaliesTs(anReq));

    // 5. envelopes
    const envReq = {
      liquidCashTotalRp: 4838220,
      dailyAverageBurnRp: 65000,
      cycleElapsedDays: 12,
      cycleTotalDays: 30,
      envelopes: [
        { id: 'transport', name: 'KRL Commuter', allocatedRp: 300000, spentRp: 220000, rolloverPolicy: 'SWEEP_TO_P1' },
        { id: 'vape', name: 'Vape Supplies', allocatedRp: 150000, spentRp: 100000, rolloverPolicy: 'ROLLOVER_NEXT_MONTH' },
      ],
      sinkingFunds: [
        { id: 'laptop', name: 'Laptop Service', targetAmountRp: 1200000, currentSavedRp: 300000, monthsRemaining: 6 },
      ],
    };
    const { engineSource: _envsrc, ...envGo } = await bridge.evaluateEnvelopes(envReq);
    expect(envGo).toEqual(evaluateEnvelopesTs(envReq));

    // 6. debtopt
    const doReq = {
      extraLumpSumRp: 1000000,
      contracts: [
        { id: 'sp1', name: 'SPinjam Oct 23', instrument: 'SPINJAM', monthlyInstallmentRp: 73387, remainingMonths: 2, remainingBalanceRp: 146774, monthlyInterestPct: 3.95, payoffMonth: 1, payoffYear: 2027, payoffLabel: 'Jan 2027' },
        { id: 'sp2', name: 'SPinjam Oct 24', instrument: 'SPINJAM', monthlyInstallmentRp: 74573, remainingMonths: 2, remainingBalanceRp: 149146, monthlyInterestPct: 3.95, payoffMonth: 1, payoffYear: 2027, payoffLabel: 'Jan 2027' },
        { id: 'sp3', name: 'SPinjam Nov 08', instrument: 'SPINJAM', monthlyInstallmentRp: 335578, remainingMonths: 3, remainingBalanceRp: 1006734, monthlyInterestPct: 3.95, payoffMonth: 2, payoffYear: 2027, payoffLabel: 'Feb 2027' },
        { id: 'sp4', name: 'SPinjam Nov 17', instrument: 'SPINJAM', monthlyInstallmentRp: 186432, remainingMonths: 3, remainingBalanceRp: 559296, monthlyInterestPct: 3.95, payoffMonth: 2, payoffYear: 2027, payoffLabel: 'Feb 2027' },
      ],
    };
    const { engineSource: _dosrc, ...doGo } = await bridge.optimizeDebtPayoff(doReq);
    expect(doGo).toEqual(optimizeDebtPayoffTs(doReq));

    // 7. lifeenergy
    const leReq = {
      netMonthlyIncomeRp: 5904000,
      workdaysPerMonth: 20,
      workHoursPerDay: 8,
      dailyCommuteHours: 2,
      monthlyWorkExpenseRp: 300000,
      sampleAmountsRp: [280200, 1000000],
    };
    const { engineSource: _lesrc, ...leGo } = await bridge.computeLifeEnergy(leReq);
    expect(leGo).toEqual(computeLifeEnergyTs(leReq));

    // 8. reconciler
    const rcReq = {
      defaultMethod: 'PAYLATER',
      anchorDay: 27,
      defaultYear: 2026,
      rawText: 'Date,Description,Amount\n2026-11-16,Kopi Kenangan QRIS SPayLater,Rp 34.200\n2026-11-14,Haircut Barbershop SPayLater,75000\n2026-11-21,Claude API Permata Credit Card,185000',
      existingItems: [{ id: 29, label: 'Kopi Kenangan QRIS', amountRp: 34200, dateIso: '2026-11-16', instrument: 'PAYLATER' }],
    };
    const { engineSource: _rcsrc, ...rcGo } = await bridge.parseStatementBatch(rcReq);
    expect(rcGo).toEqual(parseStatementBatchTs(rcReq));

    // 9. formula-eval & two-stage paycycle & lock-safe reconciler & P1 exclusion parity
    const fmReq = {
      variables: {
        BASE_SALARY: 5300000,
        TENURE_MONTHS: 8.83,
        NET_INCOME: 5904000,
        LIVING_BUDGET: 1500000,
        ROUTINE_BILLS: 300000,
        SPINJAM_DEBT: 669970,
        OTHER_DEBT: 0,
      },
      formulas: {
        thr: 'ROUND(({TENURE_MONTHS} / 12) * {BASE_SALARY})',
        safeCeiling: 'MAX(0, {NET_INCOME} - {LIVING_BUDGET} - {ROUTINE_BILLS} - {SPINJAM_DEBT} - {OTHER_DEBT})',
        condCheck: 'IF({SPINJAM_DEBT} > 0, PCT(1000000, 70), 0)',
      },
    };
    const { engineSource: fmSrc, ...fmGo } = await bridge.evaluateFormulaSuite(fmReq);
    expect(fmSrc).toBe('GO_BINARY');
    expect(fmGo).toEqual(evaluateFormulaSuiteTs(fmReq));
    expect(fmGo.results.thr.valueRp).toBe(3899917);
    expect(fmGo.results.safeCeiling.valueRp).toBe(3434030);
    expect(fmGo.results.condCheck.valueRp).toBe(700000);

    const twoStageReq = {
      month: 12,
      year: 2026,
      anchorDay: 27,
      payslipAnchorDay: 25,
      payslipShiftRule: 'SHIFT_PREVIOUS_FRIDAY' as const,
      reviewLagWorkingDays: 2,
      holidaysIso: ['2026-12-25'],
      shiftWeekendToFriday: true,
      weekendMultiplier: 1.5,
      remainingBudgetRp: 1500000,
      referenceDateIso: '2026-11-28',
    };
    const { engineSource: tsSrc, ...tsGo } = await bridge.computePaycycleHorizon(twoStageReq);
    expect(tsSrc).toBe('GO_BINARY');
    expect(tsGo).toEqual(computePaycycleHorizonTs(twoStageReq));
    expect(tsGo.payslipDropIso).toBe('2026-11-25');
    expect(tsGo.paydayIso).toBe('2026-11-27');

    const lockRcReq = {
      defaultMethod: 'CASH',
      anchorDay: 27,
      defaultYear: 2026,
      lockedPeriodCodes: ['10/2026'],
      earliestOpenMonth: 11,
      earliestOpenYear: 2026,
      rawText: '2026-09-12 | Kopi Fore | 38000 | SPayLater\n2026-10-18 | Warung Nasi | 45000 | Cash',
    };
    const { engineSource: lrcSrc, ...lrcGo } = await bridge.parseStatementBatch(lockRcReq);
    expect(lrcSrc).toBe('GO_BINARY');
    expect(lrcGo).toEqual(parseStatementBatchTs(lockRcReq));
    expect(lrcGo.rows[0].targetPeriodCode).toBe('11/2026');
    expect(lrcGo.rows[0].advancedFromLocked).toBe(true);
    expect(lrcGo.rows[1].targetPeriodCode).toBe('11/2026');
    expect(lrcGo.rows[1].advancedFromLocked).toBe(true);

    // KlikBCA RFC-4180 CSV + CR skip + account masking parity between Go and TS
    const klikBcaReq = {
      defaultMethod: 'CASH',
      anchorDay: 27,
      defaultYear: 2026,
      rawText: [
        'No. Rekening,"1234567890"',
        'Tanggal Transaksi,Keterangan,Cabang,Jumlah,Saldo',
        '\'18/11,"TRSF E-BANKING DB\n18/11 QRIS KOPI KENANGAN REK 9955278221",0000,"48,000.00 DB","1,250,000.00"',
        '\'25/11,"TRSF E-BANKING CR 25/11 GAJI PERMATA",0000,"5,543,500.00 CR","6,793,500.00"',
        'Saldo Akhir,"6,793,500.00"',
      ].join('\n'),
    };
    const { engineSource: kbSrc, ...kbGo } = await bridge.parseStatementBatch(klikBcaReq);
    expect(kbSrc).toBe('GO_BINARY');
    expect(kbGo).toEqual(parseStatementBatchTs(klikBcaReq));
    expect(kbGo.parsedCount).toBe(1);
    expect(kbGo.skippedCreditCount).toBe(1);
    expect(kbGo.rows[0].amountRp).toBe(48000);
    expect(kbGo.rows[0].description).not.toContain('9955278221');

    // Same-month banking clamp on Feb 2027 corporate payroll (Feb 25 Thu + 2 wd clamps inside Feb -> Fri Feb 26, not Mar 01)
    const febClampReq = {
      month: 2,
      year: 2027,
      anchorDay: 27,
      payslipAnchorDay: 25,
      payslipShiftRule: 'SHIFT_PREVIOUS_FRIDAY' as const,
      reviewLagWorkingDays: 2,
      holidaysIso: ['2026-12-25', '2027-01-01'],
      shiftWeekendToFriday: true,
      weekendMultiplier: 1.5,
      remainingBudgetRp: 1500000,
      referenceDateIso: '2027-02-01',
    };
    const { engineSource: febSrc, ...febGo } = await bridge.computePaycycleHorizon(febClampReq);
    expect(febSrc).toBe('GO_BINARY');
    expect(febGo).toEqual(computePaycycleHorizonTs(febClampReq));
    expect(febGo.paydayIso).toBe('2027-01-27');
    expect(febGo.nextPaydayIso).toBe('2027-02-26');
    expect(febGo.livingEndIso).toBe('2027-02-25');
    expect(febGo.totalCycleDays).toBe(30);
  });

  it('keeps every 10/2026..09/2027 cycle contiguous and authentically 28-34 days under Two-Stage corporate payday shifts', () => {
    const studio = resolveStudioConfig(1, null, { payrollPayoutDay: 27 });
    const pcCfg = studio.paycycleFormulaConfig;
    const months: Array<[number, number]> = [
      [10, 2026],
      [11, 2026],
      [12, 2026],
      [1, 2027],
      [2, 2027],
      [3, 2027],
      [4, 2027],
      [5, 2027],
      [6, 2027],
      [7, 2027],
      [8, 2027],
      [9, 2027],
    ];
    let prevEndIso: string | null = null;
    for (const [m, y] of months) {
      const nextM = m === 12 ? 1 : m + 1;
      const nextY = m === 12 ? y + 1 : y;
      const curKey = `${String(m).padStart(2, '0')}/${y}`;
      const nextKey = `${String(nextM).padStart(2, '0')}/${nextY}`;
      const h = computePaycycleHorizonTs({
        month: m,
        year: y,
        anchorDay: pcCfg.paydayAnchorDay,
        payslipAnchorDay: pcCfg.payslipAnchorDay,
        payslipShiftRule: pcCfg.payslipShiftRule,
        reviewLagWorkingDays: pcCfg.reviewLagWorkingDays,
        holidaysIso: pcCfg.holidayDatesIso,
        explicitPayslipIso: pcCfg.periodOverrides?.[curKey]?.payslipDateIso,
        explicitStartIso: pcCfg.periodOverrides?.[curKey]?.paydayDateIso,
        explicitNextPaydayIso: pcCfg.periodOverrides?.[nextKey]?.paydayDateIso,
        shiftWeekendToFriday: pcCfg.shiftWeekendToFriday,
        weekendMultiplier: pcCfg.weekendWeightMultiplier,
        remainingBudgetRp: 1500000,
      });
      expect(h.totalCycleDays).toBeGreaterThanOrEqual(28);
      expect(h.totalCycleDays).toBeLessThanOrEqual(34);
      if (prevEndIso) {
        const expectedStart = new Date(
          Date.parse(`${prevEndIso}T00:00:00.000Z`) + 86400000,
        )
          .toISOString()
          .slice(0, 10);
        expect(h.livingStartIso).toBe(expectedStart);
      }
      prevEndIso = h.livingEndIso;
    }
  });

  it('maintains 100% Go <-> TS parity on Cash Radar Projection across cutoff rules, H-1 CC shifts, and troughs', async () => {
    const bridge = new GoBridgeService();
    const radarReq = {
      periodMonth: 4,
      periodYear: 2027,
      paydayDateIso: '2027-03-29',
      livingEndDateIso: '2027-04-26',
      nextPaydayIso: '2027-04-27',
      paycheckAmountRp: 5766000,
      thrAmountRp: 0,
      dailyLivingPoolRp: 1500000,
      routineBillsPoolRp: 535000,
      coreSavingsTargetRp: 1000000,
      paylaterDueRp: 88182,
      creditCardDueRp: 609544,
      personalDebtItems: [],
      holidaysIso: ['2026-12-25', '2027-01-01'],
      referenceDateIso: '2027-04-01',
    };
    const { engineSource, ...goRadar } = await bridge.buildCashRadar(radarReq);
    expect(engineSource).toBe('GO_BINARY');
    expect(goRadar).toEqual(buildCashRadarTs(radarReq));
    const ccEv = goRadar.events.find((e) => e.category === 'CREDIT_CARD');
    expect(ccEv?.dateIso).toBe('2027-04-09');
    expect(ccEv?.isBusinessDayShifted).toBe(true);
    expect(ccEv?.nominalDateIso).toBe('2027-04-11');

    // Verify Go <-> TS parity on Dec 2026 Natal THR (Dec 18), real transactions without double counting, & itemized breakdowns
    const decRadarReq = {
      periodMonth: 12,
      periodYear: 2026,
      paydayDateIso: '2026-11-27',
      livingEndDateIso: '2026-12-27',
      nextPaydayIso: '2026-12-28',
      paycheckAmountRp: 5904000,
      thrDateIso: '2026-12-18',
      thrAmountRp: 3833425,
      dailyLivingPoolRp: 1500000,
      routineBillsPoolRp: 300000,
      coreSavingsTargetRp: 1000000,
      paylaterDueRp: 2783115,
      creditCardDueRp: 657256,
      loggedTransactions: [
        {
          id: 101,
          dateIso: '2026-12-03',
          label: 'Lunch & Coffee',
          type: 'DEDUCTION',
          sourceType: 'MANUAL',
          amountRp: 65000,
          insideAllocatedPool: true,
        },
        {
          id: 102,
          dateIso: '2026-12-10',
          label: 'Freelance Bonus',
          type: 'INCOME',
          sourceType: 'MANUAL',
          amountRp: 250000,
          insideAllocatedPool: false,
        },
      ],
      paylaterBreakdown: [
        { title: 'SPayLater Baseline Installments', amountRp: 1942344, sliceLabel: '1/1' },
        { title: '11.11 Promo Checkout (3x 0%)', amountRp: 159904, sliceLabel: '1/3' },
      ],
      creditCardBreakdown: [
        { title: 'New Balance 740 Grey Blue', amountRp: 316500, sliceLabel: '3/6' },
      ],
      holidaysIso: ['2026-12-25', '2027-01-01'],
      referenceDateIso: '2026-12-05',
    };
    const { engineSource: decSrc, ...goDecRadar } = await bridge.buildCashRadar(decRadarReq);
    expect(decSrc).toBe('GO_BINARY');
    expect(goDecRadar).toEqual(buildCashRadarTs(decRadarReq));
    expect(goDecRadar.events.find((e) => e.id === 'bill-spaylater')?.subItems).toHaveLength(2);
    expect(goDecRadar.events.find((e) => e.id === 'bill-permata-cc')?.subItems).toHaveLength(1);
    expect(goDecRadar.events.find((e) => e.id === 'inflow-thr')?.dateIso).toBe('2026-12-18');
  });

  it('maintains 100% Go <-> TS parity on concurrent Monte Carlo stress tests, Surplus Allocation Frontier optimizer, and parallel 8-engine intelligence-batch', async () => {
    const bridge = new GoBridgeService();
    const mcReq = {
      startingLiquidAssetsRp: 500000,
      startingSavingsRp: 2000000,
      emergencyFundTargetRp: 15000000,
      incomeVolatilityPct: 12,
      expenseShockProbPct: 20,
      expenseShockMagnitudePct: 25,
      unexpectedEmergencyProbPct: 10,
      unexpectedEmergencyCostRp: 1500000,
      trials: 1000,
      seed: 20261123,
      periods: [
        { label: "DEC '26", incomeRp: 9737425, debtDueRp: 4189341, fixedBillsRp: 300000, livingTargetRp: 1500000, savingsTargetRp: 1000000 },
        { label: "JAN '27", incomeRp: 5941000, debtDueRp: 3171115, fixedBillsRp: 535000, livingTargetRp: 1500000, savingsTargetRp: 1000000 },
        { label: "FEB '27", incomeRp: 5891000, debtDueRp: 1967159, fixedBillsRp: 535000, livingTargetRp: 1500000, savingsTargetRp: 1000000 },
        { label: "MAR '27", incomeRp: 5891000, debtDueRp: 835996, fixedBillsRp: 535000, livingTargetRp: 1500000, savingsTargetRp: 1000000 },
      ],
    };
    const { engineSource: mcSrc, computeDurationUs: mcGoUs, workerGoroutines: mcGoW, ...mcGo } = await bridge.runMonteCarlo(mcReq);
    const { computeDurationUs: _mcTsUs, workerGoroutines: _mcTsW, ...mcTs } = runMonteCarloTs(mcReq);
    expect(mcSrc).toBe('GO_BINARY');
    expect(mcGoUs).toBeGreaterThan(0);
    expect(mcGoW).toBeGreaterThanOrEqual(1);
    expect(mcGo).toEqual(mcTs);

    const optReq = {
      monthlySurplusRp: 2000000,
      currentSavingsRp: 1500000,
      emergencyFundTargetRp: 15000000,
      monthlyEssentialsRp: 2000000,
      debts: [
        { title: 'Personal Loan', remainingRp: 1200000, monthlyInstallmentRp: 400000, monthlyInterestPct: 3.95, remainingMonths: 3 },
      ],
      goals: [
        { title: 'Laptop Reserve', targetRp: 12000000, allocatedRp: 2000000 },
      ],
    };
    const { engineSource: optSrc, computeDurationUs: optGoUs, workerGoroutines: _optGoW, ...optGo } = await bridge.optimizeAllocationFrontier(optReq);
    const { computeDurationUs: _optTsUs, workerGoroutines: _optTsW, ...optTs } = optimizeAllocationFrontierTs(optReq);
    expect(optSrc).toBe('GO_BINARY');
    expect(optGoUs).toBeGreaterThan(0);
    expect(optGo).toEqual(optTs);

    const batchReq = {
      paycycle: {
        month: 12,
        year: 2026,
        anchorDay: 27,
        payslipAnchorDay: 25,
        payslipShiftRule: 'SHIFT_PREVIOUS_FRIDAY' as const,
        reviewLagWorkingDays: 2,
        holidaysIso: ['2026-12-25'],
        shiftWeekendToFriday: true,
        weekendMultiplier: 1.5,
        remainingBudgetRp: 1500000,
        referenceDateIso: '2026-11-28',
      },
      networth: { accounts: [], upcomingPeriods: [] },
      forecaster: {
        startingLiquidAssetsRp: 500000,
        startingP1VaultRp: 2000000,
        emergencyFundTargetRp: 15000000,
        baselineDailyBurnRp: 50000,
        rdpuAnnualYieldPct: 4.5,
        variableShockPercent: 15,
        periods: [],
      },
      anomaly: {
        periodLabel: "DEC '26",
        totalCycleDays: 31,
        elapsedDays: 5,
        dailyLivingBudgetRp: 1500000,
        dailyLivingSpentRp: 200000,
        baselineDailyRateRp: 48000,
        cashTransactions: [],
        postCutoffItems: [],
        recurringCharges: [],
      },
      envelopes: {
        liquidCashTotalRp: 500000,
        dailyAverageBurnRp: 50000,
        monthlyInflowRp: 5900000,
        cycleElapsedDays: 5,
        cycleTotalDays: 31,
        envelopes: [],
        sinkingFunds: [],
      },
      debtopt: { contracts: [], extraLumpSumRp: 0 },
      lifeenergy: {
        netMonthlyIncomeRp: 5900000,
        workdaysPerMonth: 20,
        workHoursPerDay: 8,
        dailyCommuteHours: 2,
        monthlyWorkExpenseRp: 300000,
        sampleAmountsRp: [35000, 150000],
      },
      formula: { variables: { NET_INCOME: 5900000 }, formulas: { test: '{NET_INCOME} / 10' } },
    };
    const { engineSource: bSrc, computeDurationUs: bGoUs, workerGoroutines: bGoW, ...bGo } = await bridge.runIntelligenceBatch(batchReq);
    const { computeDurationUs: _bTsUs, workerGoroutines: _bTsW, ...bTs } = runIntelligenceBatchTs(batchReq);
    expect(bSrc).toBe('GO_BINARY');
    expect(bGoUs).toBeGreaterThan(0);
    expect(bGoW).toBe(8);
    expect(bGo).toEqual(bTs);

    // 9. tripbudget parity (custom category weights, weekend boost & shortfall headroom)
    const tbReq = {
      eventType: 'DINING_GATHERING',
      durationDays: 2,
      startDateIso: '2026-12-04',
      prepaidCommittedRp: 100000,
      cycleDiscretionaryRp: 250000,
      cycleEmergencyBufferRp: 0,
      cycleCoreSavingsRp: 6341,
      cashRadarLowestPointRp: -108633,
      remainingDaysInCycle: 2,
      weekendWeightPct: 160,
      customCategoryWeights: [
        { code: 'FOOD_DRINK', label: 'Food & Drinks', pct: 60 },
        { code: 'LOCAL_TRANSPORT', label: 'Local Transport', pct: 15 },
        { code: 'ACTIVITIES', label: 'Activities & Hosting', pct: 15 },
        { code: 'CONTINGENCY', label: 'Contingency', pct: 10 },
      ],
    };
    const { engineSource: tbSrc, ...tbGo } = await bridge.optimizeTripBudget(tbReq);
    expect(tbSrc).toBe('GO_BINARY');
    expect(tbGo.availableHeadroomRp).toBe(141367);
    expect(tbGo).toEqual(optimizeTripBudgetTs(tbReq));

    // 10. payday-playbook parity across MULTI_WAVE, TIGHT_DEFICIT, HEALTHY_SURPLUS
    for (const pbReq of [
      {
        month: 12,
        year: 2026,
        cycleDays: 31,
        wave1DateIso: '2026-11-27',
        wave1InflowRp: 5543500,
        wave2DateIso: '2026-12-18',
        wave2InflowRp: 3833425,
        routineBillsTotalRp: 300000,
        plannedDailyLivingRp: 1500000,
        minimumSurvivalDailyRp: 35000,
        coreSavingsTargetRp: 1000000,
        spaylaterEarlyPayAmountRp: 1200000,
        bills: [
          { id: 733, title: 'Pinjaman Teman', category: 'PERSONAL_DEBT', dueDay: 1, dueDateIso: '2026-12-01', amountRp: 100000, isSettled: false },
          { id: 901, title: 'Permata CC', category: 'CREDIT_CARD', dueDay: 11, dueDateIso: '2026-12-11', amountRp: 704196, isSettled: false },
          { id: 8, title: 'SPayLater', category: 'PAYLATER', dueDay: 25, dueDateIso: '2026-12-25', amountRp: 3066136, isSettled: false },
        ],
      },
      {
        month: 11,
        year: 2026,
        cycleDays: 30,
        wave1DateIso: '2026-10-28',
        wave1InflowRp: 5891000,
        routineBillsTotalRp: 400000,
        plannedDailyLivingRp: 1720316,
        minimumSurvivalDailyRp: 35000,
        coreSavingsTargetRp: 1000000,
        bills: [
          { id: 10, title: 'Permata CC', category: 'CREDIT_CARD', dueDay: 11, dueDateIso: '2026-11-11', amountRp: 1060900, isSettled: false },
          { id: 12, title: 'SPayLater', category: 'PAYLATER', dueDay: 25, dueDateIso: '2026-11-25', amountRp: 3264116, isSettled: false },
        ],
      },
      {
        month: 3,
        year: 2027,
        cycleDays: 31,
        wave1DateIso: '2027-02-26',
        wave1InflowRp: 5891000,
        routineBillsTotalRp: 300000,
        plannedDailyLivingRp: 1500000,
        minimumSurvivalDailyRp: 35000,
        coreSavingsTargetRp: 1000000,
        bills: [
          { id: 20, title: 'Permata CC', category: 'CREDIT_CARD', dueDay: 11, dueDateIso: '2027-03-11', amountRp: 626256, isSettled: false },
        ],
      },
    ]) {
      const { engineSource: pbSrc, ...pbGo } = await bridge.buildPaydayPlaybook(pbReq);
      expect(pbSrc).toBe('GO_BINARY');
      expect(pbGo).toEqual(buildPaydayPlaybookTs(pbReq));
    }

    // 11. statement-diff parity (Matched, Amount Diff, Missing, Duplicate)
    const sdReq = {
      statementLines: [
        { dateIso: '2026-10-25', label: 'Nike Dunk SE IB6399001', amountRp: 122104, chargeType: 'INSTALLMENT', currentSlice: 3, totalTenor: 12, category: 'Shopping' },
        { dateIso: '2026-11-12', label: 'Google One 01M', amountRp: 34410, chargeType: 'FULL', category: 'Subscription' },
        { dateIso: '2026-11-24', label: 'BIAYA E-BILLING', amountRp: 5000, chargeType: 'FULL', category: 'Bank Fee' },
      ],
      existingItems: [
        { id: 4, label: 'Nike Dunk SE IB6399001', amountRp: 122104, chargeType: 'INSTALLMENT', isActive: true },
        { id: 30, label: 'Google One 01M', amountRp: 29000, chargeType: 'FULL', isActive: true },
        { id: 29, label: 'Duplicate Promo Charge', amountRp: 85470, chargeType: 'RECURRING', isActive: true },
      ],
    };
    const { engineSource: sdSrc, ...sdGo } = await bridge.diffStatementItems(sdReq);
    expect(sdSrc).toBe('GO_BINARY');
    expect(sdGo).toEqual(diffStatementItemsTs(sdReq));

    const sdBankReq = {
      instrument: 'BANK_ACCOUNT' as const,
      reportedStatementTotalRp: 34000,
      statementLines: [
        { dateIso: '2026-12-01', label: 'QRIS Kopi Kenangan', amountRp: 34000, chargeType: 'FULL' as const, category: 'Food' },
        { dateIso: '2026-11-29', label: 'Transfer ke blu by BCA', amountRp: 1000000, chargeType: 'FULL' as const, category: 'Transfer' },
        { dateIso: '2026-11-29', label: 'Topup ShopeePay', amountRp: 616000, chargeType: 'FULL' as const, category: 'Transfer' },
        { dateIso: '2026-11-28', label: 'Pembayaran Kartu Kredit Permata', amountRp: 704196, chargeType: 'FULL' as const, category: 'Bill' },
        { dateIso: '2026-12-01', label: 'Bayar SPayLater', amountRp: 500000, chargeType: 'FULL' as const, category: 'Bill' },
        { dateIso: '2026-12-01', label: 'Top up e-money', amountRp: 300000, chargeType: 'FULL' as const, category: 'Transfer' },
      ],
      existingItems: [],
    };
    const { engineSource: sdBankSrc, ...sdBankGo } = await bridge.diffStatementItems(sdBankReq);
    expect(sdBankSrc).toBe('GO_BINARY');
    expect(sdBankGo).toEqual(diffStatementItemsTs(sdBankReq));
    expect(sdBankGo.selfTransferIgnoredCount).toBe(5);

    const sdCropOverlapReq = {
      instrument: 'BANK_ACCOUNT' as const,
      statementLines: [
        { dateIso: '2026-11-28', label: 'TRANSAKSI DEBIT', amountRp: 25000, chargeType: 'FULL' as const },
        { dateIso: '2026-11-28', label: 'XEN MUTIAR TRANSAKSI DEBIT', amountRp: 25000, chargeType: 'FULL' as const },
        { dateIso: '2026-11-29', label: 'AYAM GEPRE TRANSAKSI DEBIT', amountRp: 36000, chargeType: 'FULL' as const },
        { dateIso: '2026-11-29', label: 'TRANSAKSI DEBIT', amountRp: 36000, chargeType: 'FULL' as const },
        { dateIso: '2026-11-30', label: 'IDM INDOMA TRANSAKSI DEBIT', amountRp: 19000, chargeType: 'FULL' as const },
        { dateIso: '2026-11-30', label: 'Kopi Kenan TRANSAKSI DEBIT', amountRp: 19000, chargeType: 'FULL' as const },
        { dateIso: '2026-11-29', label: 'TRSF E-BANKING DB', amountRp: 11000, chargeType: 'FULL' as const },
        { dateIso: '2026-11-29', label: 'TRSF E-BANKING DB', amountRp: 10000, chargeType: 'FULL' as const },
        { dateIso: '2026-11-29', label: 'TRSF E-BANKING DB', amountRp: 14000, chargeType: 'FULL' as const },
      ],
      existingItems: [],
    };
    const { engineSource: sdCropSrc, ...sdCropGo } = await bridge.diffStatementItems(sdCropOverlapReq);
    expect(sdCropSrc).toBe('GO_BINARY');
    expect(sdCropGo).toEqual(diffStatementItemsTs(sdCropOverlapReq));
    expect(sdCropGo.overlapRemovedCount).toBe(2);
    expect(sdCropGo.missingCount).toBe(7);
    expect(sdCropGo.entries.map((e: any) => e.statementLine?.label)).toContain('XEN MUTIAR TRANSAKSI DEBIT');
    expect(sdCropGo.entries.map((e: any) => e.statementLine?.label)).toContain('AYAM GEPRE TRANSAKSI DEBIT');
    expect(sdCropGo.entries.map((e: any) => e.statementLine?.label)).toContain('IDM INDOMA TRANSAKSI DEBIT');
    expect(sdCropGo.entries.map((e: any) => e.statementLine?.label)).toContain('Kopi Kenan TRANSAKSI DEBIT');

    // 12. doctor-audit via persistent NDJSON worker + cleanup
    const docReq = {
      lineItems: [{ id: 1, month: 12, year: 2026, category: 'PAYLATER', amount: 300000 }],
      bulkBills: [
        {
          month: 12,
          year: 2026,
          paylaterAmount: 300000,
          personalDebtAmount: 0,
          creditCardAmount: 0,
          totalAmount: 300000,
        },
      ],
      snapshots: [],
    };
    const { engineSource: docSrc, ...docGo } = await bridge.runDoctorAudit(docReq);
    expect(docSrc).toBe('GO_BINARY');
    expect(docGo).toEqual(runDoctorAuditTs(docReq));

    // 13. goal-backsolve parity
    const gbReq = {
      targetAmountRp: 36000000,
      currentSavedRp: 12000000,
      targetMonths: 12,
      monthlyNetIncomeRp: 10000000,
      monthlyFixedObligationsRp: 3500000,
      currentMonthlyLivingRp: 5000000,
      monthlyBaselineSavingsRp: 1500000,
      expectedAnnualYieldPct: 5.5,
      minSafeDailyLivingRp: 50000,
    };
    const { engineSource: gbSrc, ...gbGo } = await bridge.solveGoalTarget(gbReq);
    expect(gbSrc).toBe('GO_BINARY');
    expect(gbGo).toEqual(solveGoalTargetTs(gbReq));

    // 14. portfolio-analyze parity
    const pfReq = {
      asOfDateIso: '2026-11-29',
      plannedTopUpRp: 5000000,
      holdings: [
        {
          id: 1,
          name: 'RDPU',
          assetClass: 'MONEY_MARKET',
          currencyCode: 'IDR',
          fxRateToIdr: 1,
          costBasisRp: 20000000,
          currentValueRp: 21200000,
          targetWeightPct: 50,
          acquiredDateIso: '2025-11-29',
          transactions: [{ type: 'BUY', txDateIso: '2025-11-29', amountIdr: 20000000 }],
        },
        {
          id: 2,
          name: 'USD ETF',
          assetClass: 'EQUITY',
          currencyCode: 'USD',
          fxRateToIdr: 16000,
          costBasisRp: 8000000,
          currentValueRp: 9200000,
          targetWeightPct: 50,
          acquiredDateIso: '2025-11-29',
          transactions: [{ type: 'BUY', txDateIso: '2025-11-29', amountIdr: 8000000 }],
        },
      ],
    };
    const { engineSource: pfSrc, ...pfGo } = await bridge.analyzePortfolio(pfReq);
    expect(pfSrc).toBe('GO_BINARY');
    expect(pfGo).toEqual(analyzePortfolioTs(pfReq));

    // 15. tax-estimate parity
    const txReq = {
      year: 2026,
      ptkpCode: 'TK/0',
      workMode: 'BOTH',
      hasNpwp: true,
      monthlyGrossEmployeeRp: [
        10000000, 10000000, 20000000, 10000000, 10000000, 10000000,
        10000000, 10000000, 10000000, 10000000, 10000000, 10000000,
      ],
      annualEmployeeWithheldRp: 0,
      annualEmployeePensionRp: 0,
      annualFreelanceGrossRp: 24000000,
      freelanceUseNorma: true,
      freelanceNormaPct: 50,
      freelanceWithheldRp: 600000,
    };
    const { engineSource: txSrc, ...txGo } = await bridge.estimateAnnualTax(txReq);
    expect(txSrc).toBe('GO_BINARY');
    expect(txGo).toEqual(estimateAnnualTaxTs(txReq));

    // 16. split-simplify parity
    const spReq = {
      expenses: [
        { paidBy: 'Alice', amountRp: 300000, participants: ['Alice', 'Budi', 'Citra'] },
        { paidBy: 'Budi', amountRp: 60000, participants: ['Budi', 'Citra'] },
      ],
    };
    const { engineSource: spSrc, ...spGo } = await bridge.simplifyGroupDebts(spReq);
    expect(spSrc).toBe('GO_BINARY');
    expect(spGo).toEqual(simplifyGroupDebtsTs(spReq));

    bridge.onModuleDestroy();
  });

  it('supports Permata SimplePay month-1 fixed admin fee and official tier defaults with Go <-> TS parity', async () => {
    const bridge = new GoBridgeService();
    const monthlyContext = [
      { month: 2, year: 2027, label: "FEB '27", netIncomeRp: 5866000, existingObligationsRp: 3119045, essentialLivingRp: 1500000, savingsTargetRp: 1000000, currentSelfRewardRp: 0 },
      { month: 3, year: 2027, label: "MAR '27", netIncomeRp: 5891000, existingObligationsRp: 1837207, essentialLivingRp: 1500000, savingsTargetRp: 1000000, currentSelfRewardRp: 1018793 },
      { month: 4, year: 2027, label: "APR '27", netIncomeRp: 5766000, existingObligationsRp: 1246563, essentialLivingRp: 1500000, savingsTargetRp: 1000000, currentSelfRewardRp: 1484437 },
      { month: 5, year: 2027, label: "MAY '27", netIncomeRp: 5916000, existingObligationsRp: 754740, essentialLivingRp: 1500000, savingsTargetRp: 1000000, currentSelfRewardRp: 2126260 },
      { month: 6, year: 2027, label: "JUN '27", netIncomeRp: 5891000, existingObligationsRp: 703833, essentialLivingRp: 1500000, savingsTargetRp: 1000000, currentSelfRewardRp: 2152167 },
      { month: 7, year: 2027, label: "JUL '27", netIncomeRp: 5841000, existingObligationsRp: 489634, essentialLivingRp: 1500000, savingsTargetRp: 1000000, currentSelfRewardRp: 2316366 },
    ];
    const req = {
      instrument: 'CREDIT_CARD' as const,
      amountMode: 'PRINCIPAL_SPLIT' as const,
      principalAmount: 600000,
      tenorMonths: 12,
      purchaseDate: '2026-12-28',
      interestRateMonthlyPct: 0.55,
      fixedAdminFeeRp: 25000,
      monthlyContext,
    };

    const tsRes = simulateCutoffTs(req as any) as any;
    expect(tsRes.crossedCutoff).toBe(true);
    expect(tsRes.startPeriodMonth).toBe(2);
    expect(tsRes.startPeriodYear).toBe(2027);
    expect(tsRes.endPeriodMonth).toBe(1);
    expect(tsRes.endPeriodYear).toBe(2028);
    expect(tsRes.totalInterestRp).toBe(39600);
    expect(tsRes.fixedAdminFeeRp).toBe(25000);
    expect(tsRes.totalFinancingCostRp).toBe(64600);
    expect(tsRes.totalPayableRp).toBe(664600);
    expect(tsRes.monthlySliceFirst).toBe(78300);
    expect(tsRes.monthlySliceLast).toBe(53300);
    expect(tsRes.slices[0].amount).toBe(78300);
    expect(tsRes.slices[1].amount).toBe(53300);
    expect(tsRes.monthImpacts[0].sliceAmountRp).toBe(78300);
    expect(tsRes.monthImpacts[1].sliceAmountRp).toBe(53300);

    const { engineSource: _src, ...goClean } = await bridge.simulateCutoff(req as any);
    expect(goClean).toEqual(tsRes);

    const studio = resolveStudioConfig(1, {}, {});
    const ccInst = studio.instrumentsTable.find((i) => i.id === 'inst_permata_cc') as any;
    expect(ccInst).toBeDefined();
    expect(ccInst.minInstallmentPrincipalRp).toBe(500000);
    expect(ccInst.conversionAdminFeeRp).toBe(25000);
    expect(ccInst.earlyTerminationFeeRp).toBe(350000);
    expect(ccInst.forfeitsRewardsOnInstallment).toBe(true);
    expect(ccInst.installmentTiers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ tenorMonths: 12, monthlyInterestPct: 0.55, fixedAdminFeeRp: 25000 }),
        expect.objectContaining({ tenorMonths: 24, monthlyInterestPct: 0.65, fixedAdminFeeRp: 25000 }),
      ]),
    );

    bridge.onModuleDestroy();
  });
});
