import {
  addHybridMonths,
  daysInMonthCalendarUtc,
  evaluateFormulaSuiteTs,
  FormulaSuiteRequest,
  FormulaSuiteResult,
  resolveCutoffDayForMonthTs,
} from './formula-dsl';

function goRound(v: number): number {
  return v < 0 ? -Math.round(-v) : Math.round(v);
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function formatRpId(n: number): string {
  const neg = n < 0;
  const absStr = String(Math.trunc(Math.abs(n)));
  const withDots = absStr.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return neg ? `-${withDots}` : withDots;
}

const daysInMonthUtc = daysInMonthCalendarUtc;

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Engine 1: Paycycle Horizon & Waterfall Formula Engine
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface InstrumentCutoffRule {
  id: string;
  name: string;
  type: 'PAYLATER' | 'CREDIT_CARD' | 'CASH_LOAN' | string;
  cutoffDay: number;
  cutoffFormula?: string;
  cutoffBoundaryInclusive?: boolean;
  preCutoffOffsetMonths?: number;
  postCutoffOffsetMonths?: number;
  dueDay: number;
  dueRule?: 'FIXED_DAY' | 'DISBURSEMENT_DAY' | string;
  dueShiftRule?: 'EXACT_DAY' | 'SHIFT_PREVIOUS_FRIDAY' | string;
  monthlyInterestPct: number;
  adminFeePct: number;
  active: boolean;
}

export interface PaycycleHorizonRequest {
  month: number;
  year: number;
  anchorDay: number;
  shiftWeekendToFriday: boolean;
  explicitStartIso?: string;
  explicitNextPaydayIso?: string;
  weekendMultiplier: number;
  remainingBudgetRp: number;
  referenceDateIso?: string;
  payslipAnchorDay?: number;
  payslipShiftRule?: 'SHIFT_PREVIOUS_FRIDAY' | 'SHIFT_NEXT_WEEKDAY' | 'EXACT_DAY' | string;
  reviewLagWorkingDays?: number;
  holidaysIso?: string[];
  explicitPayslipIso?: string;
  overrideNote?: string;
}

export interface PaycycleHorizonResult {
  periodMonth: number;
  periodYear: number;
  periodCode: string;
  payslipDropIso: string;
  payslipShifted: boolean;
  reviewLagWorkingDays: number;
  shiftRule: string;
  overrideApplied: boolean;
  overrideNote?: string;
  paydayIso: string;
  paydayShiftedFromWeekend: boolean;
  livingStartIso: string;
  livingEndIso: string;
  nextPaydayIso: string;
  cycleTemporalState: 'PRE_PAYDAY' | 'ACTIVE' | 'COMPLETED';
  daysUntilCycleStart: number;
  currentDayIndex: number;
  maturityMonth: number;
  maturityYear: number;
  totalCycleDays: number;
  remainingDays: number;
  elapsedDays: number;
  remainingWeekdays: number;
  remainingWeekends: number;
  weekdaySafeRateRp: number;
  weekendSafeRateRp: number;
  flatDailyRateRp: number;
  weekendMultiplier: number;
}

export interface WaterfallConfigRequest {
  finalTotalIncomeRp: number;
  totalDebtObligationsRp: number;
  routineQuotasTotalRp: number;
  dailyLivingTargetRp: number;
  bufferTargetRp: number;
  coreSavingsP1TargetRp: number;
  selfRewardP2TargetRp: number;
  priorityOrder?: string[];
}

export interface WaterfallConfigResult {
  finalTotalIncomeRp: number;
  debtObligationsFundedRp: number;
  routineQuotasFundedRp: number;
  dailyLivingFundedRp: number;
  bufferFundedRp: number;
  coreSavingsP1FundedRp: number;
  selfRewardP2FundedRp: number;
  uncoveredDeficitRp: number;
  availableAfterEssentialRp: number;
}

export interface RouteTxRequest {
  txDateIso: string;
  instrumentType: string;
  instrumentName?: string;
  anchorDay?: number;
  rules?: InstrumentCutoffRule[];
}

export interface RouteTxResult {
  targetPeriodMonth: number;
  targetPeriodYear: number;
  targetPeriodCode: string;
  maturityMonth: number;
  maturityYear: number;
  dueDay: number;
  cutoffDay: number;
  crossedCutoff: boolean;
  explanation: string;
}

function parseIsoUtc(iso?: string): Date | null {
  if (!iso) return null;
  const trimmed = iso.trim().slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!m) return null;
  const yr = Number(m[1]);
  const mo = Number(m[2]);
  const dy = Number(m[3]);
  if (mo < 1 || mo > 12 || dy < 1 || dy > 31) return null;
  return new Date(Date.UTC(yr, mo - 1, dy));
}

function fmtIsoUtc(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function resolvePaydayUtc(
  month: number,
  year: number,
  anchorDay: number,
  shiftWeekend: boolean,
): { date: Date; shifted: boolean } {
  const anchor = anchorDay <= 0 || anchorDay > 31 ? 27 : anchorDay;
  const day = Math.min(anchor, daysInMonthUtc(month, year));
  let d = new Date(Date.UTC(year, month - 1, day));
  let shifted = false;
  if (shiftWeekend) {
    const wd = d.getUTCDay();
    if (wd === 6) {
      d = new Date(d.getTime() - 86400000);
      shifted = true;
    } else if (wd === 0) {
      d = new Date(d.getTime() - 2 * 86400000);
      shifted = true;
    }
  }
  return { date: d, shifted };
}

function isWorkingDayUtc(d: Date, holidays: Set<string>): boolean {
  const wd = d.getUTCDay();
  if (wd === 0 || wd === 6) return false;
  if (holidays.size > 0 && holidays.has(fmtIsoUtc(d))) return false;
  return true;
}

function resolvePayslipUtc(
  month: number,
  year: number,
  anchorDay: number,
  shiftRule: string,
  holidays: Set<string>,
): { date: Date; shifted: boolean } {
  const anchor = anchorDay <= 0 || anchorDay > 31 ? 25 : anchorDay;
  const day = Math.min(anchor, daysInMonthUtc(month, year));
  let d = new Date(Date.UTC(year, month - 1, day));
  let shifted = false;
  const rule = (shiftRule || '').trim().toUpperCase();
  if (rule === 'EXACT_DAY') {
    return { date: d, shifted: false };
  }
  if (rule === 'SHIFT_NEXT_WEEKDAY') {
    while (!isWorkingDayUtc(d, holidays)) {
      d = new Date(d.getTime() + 86400000);
      shifted = true;
    }
    return { date: d, shifted };
  }
  while (!isWorkingDayUtc(d, holidays)) {
    d = new Date(d.getTime() - 86400000);
    shifted = true;
  }
  return { date: d, shifted };
}

function addWorkingDaysUtc(start: Date, lag: number, holidays: Set<string>): Date {
  let d = start;
  if (lag > 0) {
    let remaining = lag;
    while (remaining > 0) {
      d = new Date(d.getTime() + 86400000);
      if (isWorkingDayUtc(d, holidays)) remaining--;
    }
  } else if (lag < 0) {
    let remaining = -lag;
    while (remaining > 0) {
      d = new Date(d.getTime() - 86400000);
      if (isWorkingDayUtc(d, holidays)) remaining--;
    }
  }
  return d;
}

function addWorkingDaysClampedToMonthUtc(start: Date, lag: number, holidays: Set<string>): Date {
  const d = addWorkingDaysUtc(start, lag, holidays);
  if (lag > 0 && (d.getUTCFullYear() !== start.getUTCFullYear() || d.getUTCMonth() !== start.getUTCMonth())) {
    let lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
    while (!isWorkingDayUtc(lastDay, holidays) && lastDay.getTime() > start.getTime()) {
      lastDay = new Date(lastDay.getTime() - 86400000);
    }
    return lastDay;
  }
  return d;
}

export function computePaycycleHorizonTs(req: PaycycleHorizonRequest): PaycycleHorizonResult {
  const m = req.month < 1 || req.month > 12 ? 11 : req.month;
  const y = req.year < 2020 ? 2026 : req.year;
  const anchor = req.anchorDay <= 0 ? 27 : req.anchorDay;
  const mult = req.weekendMultiplier <= 0 ? 1.5 : req.weekendMultiplier;

  const holidays = new Set<string>();
  for (const h of req.holidaysIso ?? []) {
    const parsedH = parseIsoUtc(h);
    if (parsedH) holidays.add(fmtIsoUtc(parsedH));
  }

  let shiftRule = (req.payslipShiftRule || '').trim().toUpperCase();
  if (!shiftRule) {
    shiftRule = req.shiftWeekendToFriday ? 'SHIFT_PREVIOUS_FRIDAY' : 'EXACT_DAY';
  }

  const useTwoStage =
    (req.payslipAnchorDay ?? 0) > 0 ||
    (req.reviewLagWorkingDays ?? 0) > 0 ||
    Boolean(req.explicitPayslipIso) ||
    Boolean(req.payslipShiftRule);
  let lagDays = req.reviewLagWorkingDays ?? 0;

  let payslipDrop: Date;
  let payday: Date;
  let nextPayday: Date;
  let payslipShifted = false;
  let shifted = false;
  let overrideApplied = false;

  const prevYm = addHybridMonths(m, y, -1);
  if (useTwoStage) {
    const pAnchor = (req.payslipAnchorDay ?? 0) > 0 ? req.payslipAnchorDay! : 25;
    const stage1 = resolvePayslipUtc(prevYm.month, prevYm.year, pAnchor, shiftRule, holidays);
    payslipDrop = stage1.date;
    payslipShifted = stage1.shifted;
    const expPayslip = parseIsoUtc(req.explicitPayslipIso);
    if (expPayslip) {
      payslipDrop = expPayslip;
      overrideApplied = true;
    }
    payday = addWorkingDaysClampedToMonthUtc(payslipDrop, lagDays, holidays);
    shifted = payslipShifted;

    const nextStage1 = resolvePayslipUtc(m, y, pAnchor, shiftRule, holidays);
    nextPayday = addWorkingDaysClampedToMonthUtc(nextStage1.date, lagDays, holidays);
  } else {
    const leg = resolvePaydayUtc(prevYm.month, prevYm.year, anchor, req.shiftWeekendToFriday);
    payday = leg.date;
    shifted = leg.shifted;
    payslipDrop = addWorkingDaysUtc(payday, -2, holidays);
    payslipShifted = shifted;
    lagDays = 2;
    nextPayday = resolvePaydayUtc(m, y, anchor, req.shiftWeekendToFriday).date;
  }

  const expStart = parseIsoUtc(req.explicitStartIso);
  if (expStart) {
    payday = expStart;
    overrideApplied = true;
  }

  const expNext = parseIsoUtc(req.explicitNextPaydayIso);
  if (expNext && expNext.getTime() > payday.getTime()) {
    nextPayday = expNext;
  }

  const livingStart = payday;
  const livingEnd = new Date(nextPayday.getTime() - 86400000);
  const totalDays = Math.max(1, Math.trunc((nextPayday.getTime() - payday.getTime()) / 86400000));

  const parsedRef = parseIsoUtc(req.referenceDateIso);
  const now = new Date();
  const refDate =
    parsedRef ?? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  let elapsedDays = 0;
  let remDays = totalDays;
  let cycleTemporalState: 'PRE_PAYDAY' | 'ACTIVE' | 'COMPLETED' = 'ACTIVE';
  let daysUntilCycleStart = 0;
  let currentDayIndex = 0;

  if (refDate.getTime() < payday.getTime()) {
    cycleTemporalState = 'PRE_PAYDAY';
    daysUntilCycleStart = Math.trunc((payday.getTime() - refDate.getTime()) / 86400000);
    elapsedDays = 0;
    remDays = totalDays;
    currentDayIndex = 0;
  } else if (refDate.getTime() > livingEnd.getTime()) {
    cycleTemporalState = 'COMPLETED';
    daysUntilCycleStart = 0;
    elapsedDays = totalDays;
    remDays = 0;
    currentDayIndex = totalDays;
  } else {
    cycleTemporalState = 'ACTIVE';
    daysUntilCycleStart = 0;
    currentDayIndex = Math.min(
      totalDays,
      Math.max(1, Math.trunc((refDate.getTime() - payday.getTime()) / 86400000) + 1),
    );
    elapsedDays = Math.max(0, currentDayIndex - 1);
    remDays = Math.max(0, totalDays - elapsedDays);
  }

  const cursorStart =
    refDate.getTime() >= livingStart.getTime() && refDate.getTime() <= livingEnd.getTime()
      ? refDate
      : livingStart;

  let remWeekdays = 0;
  let remWeekends = 0;
  if (refDate.getTime() <= livingEnd.getTime()) {
    for (let ts = cursorStart.getTime(); ts <= livingEnd.getTime(); ts += 86400000) {
      const wd = new Date(ts).getUTCDay();
      if (wd === 0 || wd === 6) remWeekends++;
      else remWeekdays++;
    }
  }

  const budget = Math.max(0, Math.trunc(req.remainingBudgetRp || 0));
  let flatRate = 0;
  let weekdayRate = 0;
  let weekendRate = 0;
  if (remDays > 0) {
    flatRate = goRound(budget / remDays);
    const weightedUnits = remWeekdays * 1.0 + remWeekends * mult;
    if (weightedUnits > 0) {
      weekdayRate = goRound(budget / weightedUnits);
      weekendRate = goRound(weekdayRate * mult);
    }
  }

  return {
    periodMonth: m,
    periodYear: y,
    periodCode: `${String(m).padStart(2, '0')}/${y}`,
    payslipDropIso: fmtIsoUtc(payslipDrop),
    payslipShifted,
    reviewLagWorkingDays: lagDays,
    shiftRule,
    overrideApplied,
    ...(req.overrideNote ? { overrideNote: req.overrideNote } : {}),
    paydayIso: fmtIsoUtc(payday),
    paydayShiftedFromWeekend: shifted,
    livingStartIso: fmtIsoUtc(livingStart),
    livingEndIso: fmtIsoUtc(livingEnd),
    nextPaydayIso: fmtIsoUtc(nextPayday),
    cycleTemporalState,
    daysUntilCycleStart,
    currentDayIndex,
    maturityMonth: m,
    maturityYear: y,
    totalCycleDays: totalDays,
    remainingDays: remDays,
    elapsedDays,
    remainingWeekdays: remWeekdays,
    remainingWeekends: remWeekends,
    weekdaySafeRateRp: weekdayRate,
    weekendSafeRateRp: weekendRate,
    flatDailyRateRp: flatRate,
    weekendMultiplier: mult,
  };
}

export function evaluateConfiguredWaterfallTs(req: WaterfallConfigRequest): WaterfallConfigResult {
  const income = Math.max(0, Math.trunc(req.finalTotalIncomeRp || 0));
  const debt = Math.max(0, Math.trunc(req.totalDebtObligationsRp || 0));
  const routine = Math.max(0, Math.trunc(req.routineQuotasTotalRp || 0));
  const dailyTarget = Math.max(0, Math.trunc(req.dailyLivingTargetRp || 0));
  const bufferTarget = Math.max(0, Math.trunc(req.bufferTargetRp || 0));
  const p1Target = Math.max(0, Math.trunc(req.coreSavingsP1TargetRp || 0));

  const availableForLiving = Math.max(0, income - debt - routine);
  const dailyFunded = Math.min(dailyTarget, availableForLiving);
  const remainingAfterLiving = Math.max(0, availableForLiving - dailyFunded);
  const bufferFunded = Math.min(bufferTarget, remainingAfterLiving);
  const surplus = Math.max(0, remainingAfterLiving - bufferFunded);

  const mandatory = debt + routine + dailyTarget + bufferTarget;
  const available = income - mandatory;

  let deficit = 0;
  let p1Funded = 0;
  let p2Funded = 0;
  if (available < 0) {
    deficit = -available;
  } else if (surplus >= p1Target) {
    p1Funded = p1Target;
    p2Funded = surplus - p1Target;
  } else {
    p1Funded = surplus;
    p2Funded = 0;
  }

  return {
    finalTotalIncomeRp: income,
    debtObligationsFundedRp: debt,
    routineQuotasFundedRp: routine,
    dailyLivingFundedRp: dailyFunded,
    bufferFundedRp: bufferFunded,
    coreSavingsP1FundedRp: p1Funded,
    selfRewardP2FundedRp: p2Funded,
    uncoveredDeficitRp: deficit,
    availableAfterEssentialRp: available,
  };
}

export function routeTransactionToPaycycleTs(req: RouteTxRequest): RouteTxResult {
  const now = new Date();
  const txDate =
    parseIsoUtc(req.txDateIso) ??
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = txDate.getUTCDate();
  const m = txDate.getUTCMonth() + 1;
  const y = txDate.getUTCFullYear();
  const instUpper = (req.instrumentType || '').trim().toUpperCase();

  let matched: InstrumentCutoffRule | undefined;
  const activeRules = (req.rules ?? []).filter((r) => r.active);
  if (req.instrumentName) {
    const nameLower = req.instrumentName.toLowerCase();
    matched = activeRules.find((r) => r.name.toLowerCase() === nameLower);
  }
  if (!matched) {
    matched = activeRules.find((r) => {
      const rt = r.type.toUpperCase();
      return (
        rt === instUpper ||
        ((instUpper === 'SPAYLATER' || instUpper === 'PAYLATER') && rt === 'PAYLATER') ||
        ((instUpper === 'CC' || instUpper === 'CREDIT_CARD') && rt === 'CREDIT_CARD') ||
        ((instUpper === 'SPINJAM' || instUpper === 'CASH_LOAN') && rt === 'CASH_LOAN')
      );
    });
  }

  let dueRule = 'FIXED_DAY';
  let cutoffFormula = '';
  let fallbackCutoff = 0;
  let inclusive = false;
  let preOffset = 1;
  let postOffset = 2;
  let dueDay = 0;

  if (instUpper === 'CREDIT_CARD' || instUpper === 'CC') {
    cutoffFormula = '25';
    fallbackCutoff = 25;
    inclusive = false;
    preOffset = 1;
    postOffset = 2;
    dueDay = 11;
  } else if (instUpper === 'CASH_LOAN' || instUpper === 'SPINJAM') {
    dueRule = 'DISBURSEMENT_DAY';
    dueDay = day;
    preOffset = 1;
    postOffset = 1;
  } else {
    cutoffFormula = 'DAYS_IN_MONTH - 15';
    fallbackCutoff = daysInMonthUtc(m, y) - 15;
    inclusive = true;
    preOffset = 0;
    postOffset = 1;
    dueDay = 25;
  }

  if (matched) {
    if (matched.dueRule) dueRule = matched.dueRule;
    if (matched.dueDay > 0) dueDay = matched.dueDay;
    if ((matched.cutoffFormula ?? '').trim() !== '') {
      cutoffFormula = matched.cutoffFormula!.trim();
    } else if (matched.cutoffDay > 0) {
      if ((instUpper === 'PAYLATER' || instUpper === 'SPAYLATER') && matched.cutoffDay === 15) {
        cutoffFormula = 'DAYS_IN_MONTH - 15';
        fallbackCutoff = daysInMonthUtc(m, y) - 15;
      } else {
        cutoffFormula = '';
        fallbackCutoff = matched.cutoffDay;
      }
    }
    if (typeof matched.cutoffBoundaryInclusive === 'boolean') {
      inclusive = matched.cutoffBoundaryInclusive;
    }
    if (typeof matched.preCutoffOffsetMonths === 'number') {
      preOffset = matched.preCutoffOffsetMonths;
    }
    if (typeof matched.postCutoffOffsetMonths === 'number') {
      postOffset = matched.postCutoffOffsetMonths;
    }
  }

  const anchor = !req.anchorDay || req.anchorDay <= 0 ? 27 : req.anchorDay;

  if (instUpper === 'CASH') {
    const target = day >= anchor ? addHybridMonths(m, y, 1) : { month: m, year: y };
    return {
      targetPeriodMonth: target.month,
      targetPeriodYear: target.year,
      targetPeriodCode: `${String(target.month).padStart(2, '0')}/${target.year}`,
      maturityMonth: target.month,
      maturityYear: target.year,
      dueDay: day,
      cutoffDay: 0,
      crossedCutoff: false,
      explanation: `Cash transaction on ${fmtIsoUtc(txDate)} falls inside Paycycle ${String(target.month).padStart(2, '0')}/${target.year}.`,
    };
  }

  if (dueRule === 'DISBURSEMENT_DAY' || instUpper === 'CASH_LOAN' || instUpper === 'SPINJAM') {
    const firstDue = addHybridMonths(m, y, preOffset);
    const dim = daysInMonthUtc(firstDue.month, firstDue.year);
    const clampedDue = Math.min(dueDay, dim);
    return {
      targetPeriodMonth: firstDue.month,
      targetPeriodYear: firstDue.year,
      targetPeriodCode: `${String(firstDue.month).padStart(2, '0')}/${firstDue.year}`,
      maturityMonth: firstDue.month,
      maturityYear: firstDue.year,
      dueDay: clampedDue,
      cutoffDay: 0,
      crossedCutoff: false,
      explanation: `Disbursement-day loan on day ${day} matures ${String(firstDue.month).padStart(2, '0')}/${firstDue.year} on day ${clampedDue} -> Period ${String(firstDue.month).padStart(2, '0')}/${firstDue.year}.`,
    };
  }

  const { cutoffDay } = resolveCutoffDayForMonthTs(
    cutoffFormula,
    fallbackCutoff,
    day,
    m,
    y,
    dueDay,
    anchor,
  );
  const crossed = inclusive ? day >= cutoffDay : day > cutoffDay;
  const offset = crossed ? postOffset : preOffset;
  const target = addHybridMonths(m, y, offset);
  const dim = daysInMonthUtc(target.month, target.year);
  const clampedDue = Math.min(dueDay, dim);
  const label = instUpper === 'CREDIT_CARD' || instUpper === 'CC' ? 'Credit Card' : 'PayLater';
  return {
    targetPeriodMonth: target.month,
    targetPeriodYear: target.year,
    targetPeriodCode: `${String(target.month).padStart(2, '0')}/${target.year}`,
    maturityMonth: target.month,
    maturityYear: target.year,
    dueDay: clampedDue,
    cutoffDay,
    crossedCutoff: crossed,
    explanation: `${label} tx on day ${day} (cutoff ${cutoffDay}) matures ${clampedDue}/${String(target.month).padStart(2, '0')}/${target.year} -> Period ${String(target.month).padStart(2, '0')}/${target.year}.`,
  };
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Engine 2: Double-Entry Net Worth & Asset Reservoirs Engine
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface AssetAccountInput {
  id: string;
  name: string;
  institution: string;
  accountType: string;
  balanceRp: number;
  annualYieldPct: number;
  includeInRunway: boolean;
  isPrimaryPayroll?: boolean;
}

export interface NetWorthPeriodFlow {
  month: number;
  year: number;
  label: string;
  projectedSavingsP1Rp: number;
  projectedSurplusP2Rp: number;
  totalDebtDueRp: number;
  payLaterDueRp: number;
  creditCardDueRp: number;
  personalDebtDueRp: number;
}

export interface NetWorthRequest {
  accounts: AssetAccountInput[];
  upcomingPeriods: NetWorthPeriodFlow[];
}

export interface NetWorthTrajectoryPoint {
  month: number;
  year: number;
  label: string;
  projectedAssetsRp: number;
  remainingDebtRp: number;
  netWorthRp: number;
  monthlyYieldRp: number;
}

export interface NetWorthResult {
  liquidAssetsRp: number;
  totalAssetsRp: number;
  totalUnpaidDebtRp: number;
  currentCycleDebtRp: number;
  futureInstallmentPrincipalRp: number;
  payLaterPrincipalRp: number;
  creditCardPrincipalRp: number;
  personalDebtPrincipalRp: number;
  liquidNetWorthRp: number;
  totalNetWorthRp: number;
  assetToDebtCoveragePct: number;
  debtToAssetLeveragePct: number;
  monthlyRdpuYieldRp: number;
  trajectory: NetWorthTrajectoryPoint[];
}

export function computeNetWorthTs(req: NetWorthRequest): NetWorthResult {
  let liquidAssets = 0;
  let totalAssets = 0;
  let monthlyYield = 0;
  let weightedYieldSum = 0;
  let yieldEligibleBalance = 0;

  for (const acc of req.accounts ?? []) {
    const bal = Math.max(0, Math.trunc(acc.balanceRp || 0));
    totalAssets += bal;
    if (
      acc.includeInRunway ||
      acc.accountType === 'OPERATIONAL_BANK' ||
      acc.accountType === 'MONEY_MARKET_RDPU' ||
      acc.accountType === 'CASH_WALLET'
    ) {
      liquidAssets += bal;
    }
    if (acc.annualYieldPct > 0 && bal > 0) {
      monthlyYield += goRound((bal * (acc.annualYieldPct / 100.0)) / 12.0);
      weightedYieldSum += (bal * (acc.annualYieldPct / 100.0)) / 12.0;
      yieldEligibleBalance += bal;
    }
  }

  let plTotal = 0;
  let ccTotal = 0;
  let pdTotal = 0;
  let totalDebt = 0;
  let currentCycleDebt = 0;
  let futureInstallmentPrincipal = 0;
  const upcoming = req.upcomingPeriods ?? [];
  for (let idx = 0; idx < upcoming.length; idx++) {
    const p = upcoming[idx];
    plTotal += Math.max(0, Math.trunc(p.payLaterDueRp || 0));
    ccTotal += Math.max(0, Math.trunc(p.creditCardDueRp || 0));
    pdTotal += Math.max(0, Math.trunc(p.personalDebtDueRp || 0));
    const periodDebt =
      p.totalDebtDueRp > 0
        ? Math.trunc(p.totalDebtDueRp)
        : Math.max(0, Math.trunc(p.payLaterDueRp || 0)) +
          Math.max(0, Math.trunc(p.creditCardDueRp || 0)) +
          Math.max(0, Math.trunc(p.personalDebtDueRp || 0));
    totalDebt += periodDebt;
    if (idx === 0) currentCycleDebt += periodDebt;
    else futureInstallmentPrincipal += periodDebt;
  }

  let avgMonthlyRate = yieldEligibleBalance > 0 ? weightedYieldSum / yieldEligibleBalance : 0;
  if (avgMonthlyRate < 0) avgMonthlyRate = 0;

  const coveragePct = totalDebt > 0 ? round1((totalAssets / totalDebt) * 100.0) : 100.0;
  let leveragePct = 0.0;
  if (totalAssets > 0) leveragePct = round1((totalDebt / totalAssets) * 100.0);
  else if (totalDebt > 0) leveragePct = 100.0;

  let runningAssets = totalAssets;
  let remainingDebt = totalDebt;
  const trajectory: NetWorthTrajectoryPoint[] = [];
  const limit = Math.min(12, (req.upcomingPeriods ?? []).length);
  for (let i = 0; i < limit; i++) {
    const p = req.upcomingPeriods[i];
    const periodYield = runningAssets > 0 ? goRound(runningAssets * avgMonthlyRate) : 0;
    runningAssets +=
      Math.max(0, Math.trunc(p.projectedSavingsP1Rp || 0)) +
      Math.max(0, Math.trunc(p.projectedSurplusP2Rp || 0)) +
      periodYield;
    const debtPaid =
      p.totalDebtDueRp > 0
        ? Math.trunc(p.totalDebtDueRp)
        : Math.max(0, Math.trunc(p.payLaterDueRp || 0)) +
          Math.max(0, Math.trunc(p.creditCardDueRp || 0)) +
          Math.max(0, Math.trunc(p.personalDebtDueRp || 0));
    remainingDebt = Math.max(0, remainingDebt - debtPaid);
    trajectory.push({
      month: p.month,
      year: p.year,
      label: p.label || `${String(p.month).padStart(2, '0')}/${p.year}`,
      projectedAssetsRp: runningAssets,
      remainingDebtRp: remainingDebt,
      netWorthRp: runningAssets - remainingDebt,
      monthlyYieldRp: periodYield,
    });
  }

  return {
    liquidAssetsRp: liquidAssets,
    totalAssetsRp: totalAssets,
    totalUnpaidDebtRp: totalDebt,
    currentCycleDebtRp: currentCycleDebt,
    futureInstallmentPrincipalRp: futureInstallmentPrincipal,
    payLaterPrincipalRp: plTotal,
    creditCardPrincipalRp: ccTotal,
    personalDebtPrincipalRp: pdTotal,
    liquidNetWorthRp: liquidAssets - totalDebt,
    totalNetWorthRp: totalAssets - totalDebt,
    assetToDebtCoveragePct: coveragePct,
    debtToAssetLeveragePct: leveragePct,
    monthlyRdpuYieldRp: monthlyYield,
    trajectory,
  };
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Engine 3: 12-Month Deterministic & Stress-Test Wealth Forecaster
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface ForecastPeriodInput {
  month: number;
  year: number;
  label: string;
  totalIncomeRp: number;
  totalDebtDueRp: number;
  personalDebtDueRp: number;
  dailyLivingRp: number;
  routineBillsRp: number;
  coreSavingsP1Rp: number;
  selfRewardP2Rp: number;
  dsrPercent?: number;
}

export interface ForecasterRequest {
  startingLiquidAssetsRp: number;
  startingP1VaultRp: number;
  emergencyFundTargetRp: number;
  baselineDailyBurnRp: number;
  rdpuAnnualYieldPct: number;
  variableShockPercent: number;
  periods: ForecastPeriodInput[];
}

export interface ScenarioMonthPoint {
  month: number;
  year: number;
  label: string;
  baselineWealthRp: number;
  disciplinedWealthRp: number;
  shockWealthRp: number;
  dsrPercent: number;
  remainingPersonalDebtRp: number;
}

export interface ForecasterResult {
  spinjamFreedomDate: string;
  lowDsrMilestoneDate: string;
  emergencyFundCompletionDate: string;
  pureSurvivalRunwayDays: number;
  projected6MWealthBaselineRp: number;
  projected12MWealthBaselineRp: number;
  projected6MWealthZeroLeakRp: number;
  projected12MWealthZeroLeakRp: number;
  projected12MWealthShockRp: number;
  series: ScenarioMonthPoint[];
}

const SHORT_MON_TITLE = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtTitleDateLabel(m: number, y: number): string {
  return m >= 1 && m <= 12 ? `${SHORT_MON_TITLE[m - 1]} ${y}` : `${String(m).padStart(2, '0')}/${y}`;
}

export function runForecastTs(req: ForecasterRequest): ForecasterResult {
  const monthlyYieldRate = Math.max(0, (req.rdpuAnnualYieldPct || 0) / 100.0 / 12.0);
  const shockFactor = req.variableShockPercent > 0 ? req.variableShockPercent / 100.0 : 0.15;
  const efTarget = req.emergencyFundTargetRp > 0 ? req.emergencyFundTargetRp : 15000000;
  const dailyBurn = req.baselineDailyBurnRp > 0 ? req.baselineDailyBurnRp : 95000;
  const runwayDays =
    req.startingLiquidAssetsRp > 0 ? Math.trunc(req.startingLiquidAssetsRp / dailyBurn) : 0;

  let baseWealth = Math.trunc(req.startingLiquidAssetsRp || 0);
  let discWealth = baseWealth;
  let shockWealth = baseWealth;

  let totalPersonalDebtRemaining = 0;
  for (const p of req.periods ?? []) {
    if (p.personalDebtDueRp > 0) totalPersonalDebtRemaining += p.personalDebtDueRp;
  }

  let spinjamFreedom = totalPersonalDebtRemaining > 0 ? 'Beyond 12M' : 'Paid Off';
  let lowDsrDate = 'Already <15%';
  let hasHighDsr = false;
  for (const p of req.periods ?? []) {
    const dsr =
      p.dsrPercent && p.dsrPercent > 0
        ? p.dsrPercent
        : p.totalIncomeRp > 0
          ? (p.totalDebtDueRp / p.totalIncomeRp) * 100.0
          : 0;
    if (dsr >= 15.0) {
      hasHighDsr = true;
      lowDsrDate = 'Beyond 12M';
      break;
    }
  }

  let efDate = baseWealth >= efTarget ? 'Funded Now' : 'Beyond 12M';
  const series: ScenarioMonthPoint[] = [];
  let p6Base = baseWealth;
  let p12Base = baseWealth;
  let p6Disc = discWealth;
  let p12Disc = discWealth;
  let p12Shock = shockWealth;
  let seenPersonalDebt = false;

  for (let i = 0; i < Math.min(12, (req.periods ?? []).length); i++) {
    const p = req.periods[i];
    const dsr =
      p.dsrPercent && p.dsrPercent > 0
        ? p.dsrPercent
        : p.totalIncomeRp > 0
          ? round1((p.totalDebtDueRp / p.totalIncomeRp) * 100.0)
          : 0;

    if (p.personalDebtDueRp > 0) {
      seenPersonalDebt = true;
      totalPersonalDebtRemaining = Math.max(0, totalPersonalDebtRemaining - p.personalDebtDueRp);
      if (totalPersonalDebtRemaining === 0) {
        const next = addHybridMonths(p.month, p.year, 1);
        spinjamFreedom = fmtTitleDateLabel(next.month, next.year);
      }
    } else if (seenPersonalDebt && spinjamFreedom === 'Beyond 12M') {
      spinjamFreedom = fmtTitleDateLabel(p.month, p.year);
    }

    if (hasHighDsr && lowDsrDate === 'Beyond 12M' && dsr < 15.0) {
      lowDsrDate = fmtTitleDateLabel(p.month, p.year);
    }

    const baseYield = goRound(Math.max(0, baseWealth) * monthlyYieldRate);
    baseWealth +=
      Math.max(0, p.coreSavingsP1Rp) + goRound(Math.max(0, p.selfRewardP2Rp) * 0.5) + baseYield;

    const discYield = goRound(Math.max(0, discWealth) * monthlyYieldRate);
    const foodSweep = goRound(Math.max(0, p.dailyLivingRp) * 0.1);
    discWealth += Math.max(0, p.coreSavingsP1Rp) + Math.max(0, p.selfRewardP2Rp) + foodSweep + discYield;

    const shockCost = goRound((Math.max(0, p.dailyLivingRp) + Math.max(0, p.routineBillsRp)) * shockFactor);
    const shockNet =
      Math.max(0, p.coreSavingsP1Rp) + goRound(Math.max(0, p.selfRewardP2Rp) * 0.25) - shockCost;
    const shockYield = goRound(Math.max(0, shockWealth) * monthlyYieldRate);
    shockWealth = Math.max(0, shockWealth + shockNet + shockYield);

    if (efDate === 'Beyond 12M' && discWealth >= efTarget) {
      efDate = fmtTitleDateLabel(p.month, p.year);
    }

    if (i === 5) {
      p6Base = baseWealth;
      p6Disc = discWealth;
    }
    p12Base = baseWealth;
    p12Disc = discWealth;
    p12Shock = shockWealth;

    series.push({
      month: p.month,
      year: p.year,
      label: p.label || fmtTitleDateLabel(p.month, p.year),
      baselineWealthRp: baseWealth,
      disciplinedWealthRp: discWealth,
      shockWealthRp: shockWealth,
      dsrPercent: dsr,
      remainingPersonalDebtRp: totalPersonalDebtRemaining,
    });
  }

  if (series.length > 0 && series.length < 6) {
    p6Base = baseWealth;
    p6Disc = discWealth;
  }

  return {
    spinjamFreedomDate: spinjamFreedom,
    lowDsrMilestoneDate: lowDsrDate,
    emergencyFundCompletionDate: efDate,
    pureSurvivalRunwayDays: runwayDays,
    projected6MWealthBaselineRp: p6Base,
    projected12MWealthBaselineRp: p12Base,
    projected6MWealthZeroLeakRp: p6Disc,
    projected12MWealthZeroLeakRp: p12Disc,
    projected12MWealthShockRp: p12Shock,
    series,
  };
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Engine 4: Spending Velocity, Anomaly & Post-Cutoff Creep Detector
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface CashTxSample {
  id: number;
  label: string;
  category: string;
  amountRp: number;
  dateIso: string;
}

export interface PostCutoffItemInput {
  title: string;
  instrument: string;
  purchaseDay: number;
  amountRp: number;
  nextPeriodLabel?: string;
}

export interface RecurringChargeInput {
  label: string;
  category: string;
  amountRp: number;
  prevAmountRp?: number;
}

export interface AnomalyRequest {
  periodLabel: string;
  totalCycleDays: number;
  elapsedDays: number;
  dailyLivingBudgetRp: number;
  dailyLivingSpentRp: number;
  baselineDailyRateRp: number;
  cashTransactions?: CashTxSample[];
  postCutoffItems?: PostCutoffItemInput[];
  recurringCharges?: RecurringChargeInput[];
}

export interface AnomalyAlert {
  code: string;
  severity: string;
  title: string;
  description: string;
  amountRp: number;
}

export interface AnomalyResult {
  burnVelocityIndex: number;
  pctBudgetConsumed: number;
  pctCycleElapsed: number;
  velocityStatus: string;
  postCutoffCreepRp: number;
  subscriptionCreepRp: number;
  alertCount: number;
  alerts: AnomalyAlert[];
}

export function evaluateAnomaliesTs(req: AnomalyRequest): AnomalyResult {
  const totalDays = req.totalCycleDays > 0 ? req.totalCycleDays : 30;
  const elapsed = Math.min(totalDays, Math.max(1, req.elapsedDays || 1));
  const pctElapsed = (elapsed / totalDays) * 100.0;
  const pctConsumed =
    req.dailyLivingBudgetRp > 0 ? (req.dailyLivingSpentRp / req.dailyLivingBudgetRp) * 100.0 : 0;

  const velocity = pctElapsed > 0 ? round2(pctConsumed / pctElapsed) : 0;
  const status = velocity > 1.25 ? 'BURNING_FAST' : velocity > 1.05 ? 'CAUTION' : 'SAFE';

  const alerts: AnomalyAlert[] = [];
  const dailyRate =
    req.baselineDailyRateRp > 0
      ? req.baselineDailyRateRp
      : req.dailyLivingBudgetRp > 0
        ? Math.trunc(req.dailyLivingBudgetRp / totalDays)
        : 0;

  if (status === 'BURNING_FAST' && req.dailyLivingSpentRp > 0) {
    alerts.push({
      code: 'DAILY_BURN_SPIKE',
      severity: 'CRITICAL',
      title: 'Daily Burn Exceeding Cycle Pace',
      description: `Living cash consumed ${pctConsumed.toFixed(1)}% of budget with ${pctElapsed.toFixed(1)}% of cycle elapsed (${velocity.toFixed(2)}x pace).`,
      amountRp: req.dailyLivingSpentRp,
    });
  } else if (status === 'CAUTION') {
    alerts.push({
      code: 'DAILY_BURN_SPIKE',
      severity: 'CAUTION',
      title: 'Elevated Living Spend Pace',
      description: `Living spend velocity is ${velocity.toFixed(2)}x above even daily pace.`,
      amountRp: req.dailyLivingSpentRp,
    });
  }

  if (dailyRate > 0) {
    for (const tx of req.cashTransactions ?? []) {
      if (tx.amountRp > dailyRate * 2 && tx.amountRp >= 100000) {
        alerts.push({
          code: 'DAILY_BURN_SPIKE',
          severity: 'CAUTION',
          title: `Single-Day Spend Spike: ${tx.label}`,
          description: `Transaction of Rp ${formatRpId(tx.amountRp)} exceeds 2x daily baseline (Rp ${formatRpId(dailyRate)}).`,
          amountRp: tx.amountRp,
        });
      }
    }
  }

  let postCutoffTotal = 0;
  for (const item of req.postCutoffItems ?? []) {
    const instU = (item.instrument || '').toUpperCase();
    const isPost =
      (instU === 'SPAYLATER' && item.purchaseDay >= 15) ||
      (instU === 'CREDIT_CARD' && item.purchaseDay > 20);
    if (isPost && item.amountRp > 0) postCutoffTotal += item.amountRp;
  }
  if (postCutoffTotal > 0) {
    alerts.push({
      code: 'POST_CUTOFF_DEBT_CREEP',
      severity: 'CAUTION',
      title: 'Post-Cutoff BNPL / Card Creep',
      description: `Rp ${formatRpId(postCutoffTotal)} of post-cutoff charges silently stacked into upcoming due horizon.`,
      amountRp: postCutoffTotal,
    });
  }

  const catCounts = new Map<string, number>();
  const catSums = new Map<string, number>();
  let subCreepTotal = 0;
  for (const rc of req.recurringCharges ?? []) {
    const cat = (rc.category || '').trim().toLowerCase() || 'general';
    catCounts.set(cat, (catCounts.get(cat) ?? 0) + 1);
    catSums.set(cat, (catSums.get(cat) ?? 0) + rc.amountRp);
    if (rc.prevAmountRp && rc.prevAmountRp > 0 && rc.amountRp > rc.prevAmountRp) {
      subCreepTotal += rc.amountRp - rc.prevAmountRp;
    }
  }
  for (const [cat, cnt] of catCounts.entries()) {
    if (cnt >= 2 && cat !== 'general') {
      const sum = catSums.get(cat) ?? 0;
      alerts.push({
        code: 'SUBSCRIPTION_CREEP',
        severity: 'INFO',
        title: `Multiple Recurring Charges (${cat[0].toUpperCase()}${cat.slice(1)})`,
        description: `${cnt} active charges totaling Rp ${formatRpId(sum)} in the same category this cycle.`,
        amountRp: sum,
      });
    }
  }
  if (subCreepTotal > 0) {
    alerts.push({
      code: 'SUBSCRIPTION_CREEP',
      severity: 'CAUTION',
      title: 'Recurring Price / Tier Creep',
      description: `Recurring bills increased by +Rp ${formatRpId(subCreepTotal)} versus prior cycle.`,
      amountRp: subCreepTotal,
    });
  }

  return {
    burnVelocityIndex: velocity,
    pctBudgetConsumed: round1(pctConsumed),
    pctCycleElapsed: round1(pctElapsed),
    velocityStatus: status,
    postCutoffCreepRp: postCutoffTotal,
    subscriptionCreepRp: subCreepTotal,
    alertCount: alerts.length,
    alerts,
  };
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Engine 5: Zero-Based Envelope Rollover, Sinking Funds & Age of Money
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface EnvelopeQuotaInput {
  id: string;
  name: string;
  allocatedRp: number;
  spentRp: number;
  rolloverPolicy: string;
}

export interface SinkingFundInput {
  id: string;
  name: string;
  targetAmountRp: number;
  currentSavedRp: number;
  monthsRemaining: number;
}

export interface EnvelopesRequest {
  liquidCashTotalRp: number;
  dailyAverageBurnRp: number;
  monthlyInflowRp?: number;
  cycleElapsedDays: number;
  cycleTotalDays: number;
  envelopes: EnvelopeQuotaInput[];
  sinkingFunds: SinkingFundInput[];
}

export interface EnvelopeRolloverEval {
  id: string;
  name: string;
  allocatedRp: number;
  spentRp: number;
  unspentRp: number;
  rolloverPolicy: string;
  sweptToP1Rp: number;
  rolledNextCycleRp: number;
}

export interface SinkingFundSchedule {
  id: string;
  name: string;
  targetAmountRp: number;
  currentSavedRp: number;
  remainingTargetRp: number;
  monthsRemaining: number;
  monthlySetAsideRp: number;
  dailySetAsideRp: number;
  progressPercent: number;
}

export interface EnvelopesResult {
  ageOfMoneyDays: number;
  bufferDays: number;
  totalUnspentSweepToP1Rp: number;
  totalUnspentRollForwardRp: number;
  totalSinkingMonthlyRp: number;
  envelopeEvaluations: EnvelopeRolloverEval[];
  sinkingSchedules: SinkingFundSchedule[];
}

export function evaluateEnvelopesTs(req: EnvelopesRequest): EnvelopesResult {
  const burn = req.dailyAverageBurnRp > 0 ? req.dailyAverageBurnRp : 65000;
  const cash = Math.max(0, Math.trunc(req.liquidCashTotalRp || 0));
  const bufferDays = Math.trunc(cash / burn);
  const ageOfMoney = bufferDays;

  let sweepP1 = 0;
  let rollNext = 0;
  const envelopeEvaluations: EnvelopeRolloverEval[] = (req.envelopes ?? []).map((env) => {
    const alloc = Math.max(0, Math.trunc(env.allocatedRp || 0));
    const spent = Math.max(0, Math.trunc(env.spentRp || 0));
    const unspent = Math.max(0, alloc - spent);
    const policy = env.rolloverPolicy || 'SWEEP_TO_P1';
    let sP1 = 0;
    let rNext = 0;
    if (policy === 'ROLLOVER_NEXT_MONTH') {
      rNext = unspent;
      rollNext += unspent;
    } else {
      sP1 = unspent;
      sweepP1 += unspent;
    }
    return {
      id: env.id,
      name: env.name,
      allocatedRp: alloc,
      spentRp: spent,
      unspentRp: unspent,
      rolloverPolicy: policy,
      sweptToP1Rp: sP1,
      rolledNextCycleRp: rNext,
    };
  });

  let totalSinkingMonthly = 0;
  const sinkingSchedules: SinkingFundSchedule[] = (req.sinkingFunds ?? []).map((sf) => {
    const target = Math.max(0, Math.trunc(sf.targetAmountRp || 0));
    const saved = Math.max(0, Math.trunc(sf.currentSavedRp || 0));
    const rem = Math.max(0, target - saved);
    const months = sf.monthsRemaining > 0 ? sf.monthsRemaining : 1;
    const monthly = goRound(rem / months);
    const daily = goRound(monthly / 30.0);
    totalSinkingMonthly += monthly;
    const pct = target > 0 ? Math.min(100.0, round1((saved / target) * 100.0)) : 100.0;
    return {
      id: sf.id,
      name: sf.name,
      targetAmountRp: target,
      currentSavedRp: saved,
      remainingTargetRp: rem,
      monthsRemaining: months,
      monthlySetAsideRp: monthly,
      dailySetAsideRp: daily,
      progressPercent: pct,
    };
  });

  return {
    ageOfMoneyDays: ageOfMoney,
    bufferDays,
    totalUnspentSweepToP1Rp: sweepP1,
    totalUnspentRollForwardRp: rollNext,
    totalSinkingMonthlyRp: totalSinkingMonthly,
    envelopeEvaluations,
    sinkingSchedules,
  };
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Engine 6: Debt Payoff Strategy Optimizer
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface DebtContractOptInput {
  id: string;
  name: string;
  instrument: string;
  monthlyInstallmentRp: number;
  remainingMonths: number;
  remainingBalanceRp: number;
  monthlyInterestPct: number;
  payoffMonth: number;
  payoffYear: number;
  payoffLabel: string;
}

export interface DebtOptRequest {
  contracts: DebtContractOptInput[];
  extraLumpSumRp: number;
}

export interface CashflowUnlockMilestone {
  unlockMonth: number;
  unlockYear: number;
  unlockLabel: string;
  freedMonthlyRp: number;
  spinjamOnlyFreedRp: number;
  cumulativeFreedRp: number;
  finishedContracts: string[];
}

export interface StrategyPlan {
  strategy: string;
  priorityOrderNames: string[];
  estimatedInterestSavedRp: number;
  monthsShaved: number;
  immediateFreedMonthlyRp: number;
  summary: string;
}

export interface DebtOptResult {
  totalRemainingBalanceRp: number;
  totalCurrentMonthlyRp: number;
  extraLumpSumRp: number;
  strategies: StrategyPlan[];
  unlockMilestones: CashflowUnlockMilestone[];
  spinjamMonthlyTotalRp: number;
  spinjamFreedomLabel: string;
}

function simulateLumpSumTs(
  ordered: DebtContractOptInput[],
  lumpSum: number,
  strategy: string,
): StrategyPlan {
  let rem = lumpSum;
  let interestSaved = 0;
  let freedMonthly = 0;
  let monthsShaved = 0;
  const names: string[] = [];

  for (const c of ordered) {
    names.push(c.name);
    const bal =
      c.remainingBalanceRp > 0
        ? c.remainingBalanceRp
        : c.monthlyInstallmentRp * c.remainingMonths;
    if (rem > 0 && bal > 0) {
      const applied = Math.min(bal, rem);
      rem -= applied;
      const ratio = applied / bal;
      interestSaved += goRound(
        bal * (c.monthlyInterestPct / 100.0) * c.remainingMonths * 0.55 * ratio,
      );
      if (applied >= bal) {
        freedMonthly += c.monthlyInstallmentRp;
        monthsShaved += c.remainingMonths;
      } else if (c.monthlyInstallmentRp > 0) {
        monthsShaved += Math.trunc(applied / c.monthlyInstallmentRp);
      }
    }
  }

  let summary = 'Follows exact contractual maturity dates without prepaying principal.';
  if (strategy === 'AVALANCHE') {
    summary =
      'Prioritizes highest monthly APR contracts (SPinjam ~3.95%/mo) to minimize cumulative interest charges.';
  } else if (strategy === 'SNOWBALL') {
    summary =
      'Targets smallest remaining balances first to unlock immediate monthly cashflow relief fastest.';
  }

  return {
    strategy,
    priorityOrderNames: names,
    estimatedInterestSavedRp: interestSaved,
    monthsShaved,
    immediateFreedMonthlyRp: freedMonthly,
    summary,
  };
}

export function optimizeDebtPayoffTs(req: DebtOptRequest): DebtOptResult {
  let totalBal = 0;
  let totalMonthly = 0;
  let spinjamMonthly = 0;
  let latestSpinjamYM = 0;
  let latestSpinjamLabel = 'Paid Off';
  const unlockMap = new Map<string, CashflowUnlockMilestone>();
  const eligible: DebtContractOptInput[] = [];

  for (const c of req.contracts ?? []) {
    if (c.instrument === 'P1_VAULT_REFUND') continue;
    const bal =
      c.remainingBalanceRp > 0
        ? c.remainingBalanceRp
        : c.monthlyInstallmentRp * c.remainingMonths;
    if (bal <= 0) continue;
    eligible.push(c);
    totalBal += bal;
    totalMonthly += c.monthlyInstallmentRp;
    const isSpinjamOrPersonal = c.instrument === 'SPINJAM' || c.instrument === 'PERSONAL_DEBT';
    if (isSpinjamOrPersonal) {
      spinjamMonthly += c.monthlyInstallmentRp;
      const ym = c.payoffYear * 12 + c.payoffMonth;
      if (ym > latestSpinjamYM) {
        latestSpinjamYM = ym;
        latestSpinjamLabel = c.payoffLabel;
      }
    }
    if (c.payoffYear > 0 && c.payoffMonth > 0 && c.monthlyInstallmentRp > 0) {
      const key = `${String(c.payoffYear).padStart(4, '0')}-${String(c.payoffMonth).padStart(2, '0')}`;
      const existing = unlockMap.get(key) ?? {
        unlockMonth: c.payoffMonth,
        unlockYear: c.payoffYear,
        unlockLabel: c.payoffLabel || `${String(c.payoffMonth).padStart(2, '0')}/${c.payoffYear}`,
        freedMonthlyRp: 0,
        spinjamOnlyFreedRp: 0,
        cumulativeFreedRp: 0,
        finishedContracts: [],
      };
      existing.freedMonthlyRp += c.monthlyInstallmentRp;
      if (isSpinjamOrPersonal) {
        existing.spinjamOnlyFreedRp += c.monthlyInstallmentRp;
      }
      existing.finishedContracts.push(c.name);
      unlockMap.set(key, existing);
    }
  }

  const orderedKeys = Array.from(unlockMap.keys()).sort();
  let cumulative = 0;
  const unlockMilestones: CashflowUnlockMilestone[] = orderedKeys.map((k) => {
    const ms = unlockMap.get(k)!;
    cumulative += ms.freedMonthlyRp;
    ms.cumulativeFreedRp = cumulative;
    return ms;
  });

  const avalancheOrder = [...eligible].sort((a, b) => {
    if (a.monthlyInterestPct !== b.monthlyInterestPct) {
      return b.monthlyInterestPct - a.monthlyInterestPct;
    }
    return b.monthlyInstallmentRp - a.monthlyInstallmentRp;
  });

  const snowballOrder = [...eligible].sort((a, b) => {
    const bi =
      a.remainingBalanceRp > 0
        ? a.remainingBalanceRp
        : a.monthlyInstallmentRp * a.remainingMonths;
    const bj =
      b.remainingBalanceRp > 0
        ? b.remainingBalanceRp
        : b.monthlyInstallmentRp * b.remainingMonths;
    return bi - bj;
  });

  return {
    totalRemainingBalanceRp: totalBal,
    totalCurrentMonthlyRp: totalMonthly,
    extraLumpSumRp: req.extraLumpSumRp,
    strategies: [
      simulateLumpSumTs(eligible, 0, 'CONTRACTUAL'),
      simulateLumpSumTs(avalancheOrder, req.extraLumpSumRp, 'AVALANCHE'),
      simulateLumpSumTs(snowballOrder, req.extraLumpSumRp, 'SNOWBALL'),
    ],
    unlockMilestones,
    spinjamMonthlyTotalRp: spinjamMonthly,
    spinjamFreedomLabel: latestSpinjamLabel,
  };
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Engine 7: True Hourly Wage & Life-Energy Work-Hours Translator
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface LifeEnergyRequest {
  netMonthlyIncomeRp: number;
  workdaysPerMonth: number;
  workHoursPerDay: number;
  dailyCommuteHours: number;
  monthlyWorkExpenseRp: number;
  sampleAmountsRp?: number[];
}

export interface AmountConversion {
  amountRp: number;
  workHoursRequired: number;
  workDaysRequired: number;
  pctOfMonthlyLifePct: number;
}

export interface LifeEnergyResult {
  nominalHourlyWageRp: number;
  trueNetHourlyWageRp: number;
  totalMonthlyWorkHours: number;
  totalMonthlyCommuteHours: number;
  totalLifeEnergyHours: number;
  netIncomeAfterWorkCostRp: number;
  conversions: AmountConversion[];
}

export function computeLifeEnergyTs(req: LifeEnergyRequest): LifeEnergyResult {
  const days = req.workdaysPerMonth > 0 ? req.workdaysPerMonth : 20;
  const hrsPerDay = req.workHoursPerDay > 0 ? req.workHoursPerDay : 8;
  const commute = req.dailyCommuteHours >= 0 ? req.dailyCommuteHours : 0;

  const workHrs = days * hrsPerDay;
  const commuteHrs = days * commute;
  const totalLifeHrs = workHrs + commuteHrs > 0 ? workHrs + commuteHrs : 160;
  const netAfterWork = Math.max(0, req.netMonthlyIncomeRp - req.monthlyWorkExpenseRp);

  const nominalHourly = goRound(Math.max(0, req.netMonthlyIncomeRp) / workHrs);
  const trueHourly = goRound(netAfterWork / totalLifeHrs);

  const hoursPerDayInclCommute = hrsPerDay + commute;
  const samples =
    req.sampleAmountsRp && req.sampleAmountsRp.length > 0
      ? req.sampleAmountsRp
      : [35000, 150000, 350000, 1000000, 4017341];

  const conversions: AmountConversion[] = samples.map((amt) => {
    let hReq = 0;
    let dReq = 0;
    let pct = 0;
    if (trueHourly > 0 && amt > 0) {
      hReq = round1(amt / trueHourly);
      dReq = round1(hReq / hoursPerDayInclCommute);
      pct = round1((hReq / totalLifeHrs) * 100.0);
    }
    return {
      amountRp: amt,
      workHoursRequired: hReq,
      workDaysRequired: dReq,
      pctOfMonthlyLifePct: pct,
    };
  });

  return {
    nominalHourlyWageRp: nominalHourly,
    trueNetHourlyWageRp: trueHourly,
    totalMonthlyWorkHours: workHrs,
    totalMonthlyCommuteHours: commuteHrs,
    totalLifeEnergyHours: totalLifeHrs,
    netIncomeAfterWorkCostRp: netAfterWork,
    conversions,
  };
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Engine 8: Statement / Mutation Bulk Parser & Auto-Reconciler
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface ExistingLedgerItemInput {
  id: number;
  label: string;
  amountRp: number;
  dateIso: string;
  instrument: string;
}

export interface ReconcilerParseRequest {
  rawText: string;
  defaultMethod: string;
  anchorDay: number;
  cutoffRules?: InstrumentCutoffRule[];
  existingItems?: ExistingLedgerItemInput[];
  defaultYear: number;
  lockedPeriodCodes?: string[];
  earliestOpenMonth?: number;
  earliestOpenYear?: number;
}

export interface ReconcilerParsedRow {
  lineNumber: number;
  rawLine: string;
  dateIso: string;
  description: string;
  amountRp: number;
  instrument: string;
  inferredCategory: string;
  targetPeriodMonth: number;
  targetPeriodYear: number;
  targetPeriodCode: string;
  originalPeriodCode?: string;
  advancedFromLocked: boolean;
  crossedCutoff: boolean;
  duplicateStatus: 'NEW_ENTRY' | 'AMOUNT_DATE_MATCH' | 'EXACT_MATCH';
  matchedItemId?: number;
  matchedItemLabel?: string;
}

export interface ReconcilerParseResult {
  totalLines: number;
  parsedCount: number;
  newEntryCount: number;
  duplicateCount: number;
  skippedCreditCount: number;
  totalAmountRp: number;
  rows: ReconcilerParsedRow[];
}

function inferInst(line: string, defInst: string): string {
  const lower = line.toLowerCase();
  if (lower.includes('spaylater') || lower.includes('paylater') || lower.includes('bnpl')) {
    return 'PAYLATER';
  }
  if (
    lower.includes('permata credit') ||
    lower.includes('credit card') ||
    lower.includes('kartu kredit') ||
    lower.includes(' cc ')
  ) {
    return 'CREDIT_CARD';
  }
  if (lower.includes('spinjam')) return 'CASH_LOAN';
  if (
    lower.includes('qris') ||
    lower.includes('bca') ||
    lower.includes('permata') ||
    lower.includes('cash') ||
    lower.includes('transfer')
  ) {
    return defInst || 'CASH';
  }
  return defInst || 'CASH';
}

function inferCat(desc: string): string {
  const lower = desc.toLowerCase();
  if (
    lower.includes('kopi') ||
    lower.includes('coffee') ||
    lower.includes('sate') ||
    lower.includes('nasi') ||
    lower.includes('grabfood') ||
    lower.includes('gofood')
  ) {
    return 'FOOD_DINING';
  }
  if (
    lower.includes('krl') ||
    lower.includes('commuter') ||
    lower.includes('gojek') ||
    lower.includes('grab') ||
    lower.includes('transport')
  ) {
    return 'TRANSPORT';
  }
  if (
    lower.includes('listrik') ||
    lower.includes('pln') ||
    lower.includes('pdam') ||
    lower.includes('token')
  ) {
    return 'UTILITIES';
  }
  if (
    lower.includes('vape') ||
    lower.includes('liquid') ||
    lower.includes('rokok') ||
    lower.includes('cigar')
  ) {
    return 'LIFESTYLE_VAPE';
  }
  if (
    lower.includes('telkomsel') ||
    lower.includes('kuota') ||
    lower.includes('internet') ||
    lower.includes('data')
  ) {
    return 'INTERNET';
  }
  if (lower.includes('haircut') || lower.includes('cukur') || lower.includes('barber')) {
    return 'HAIRCUT';
  }
  if (
    lower.includes('claude') ||
    lower.includes('gemini') ||
    lower.includes('apple') ||
    lower.includes('vidio')
  ) {
    return 'SUBSCRIPTION';
  }
  return 'GENERAL';
}

const MAX_RECONCILER_ROWS = 500;
const RECON_ISO_DATE_RX = /\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/;
const RECON_DMY_DATE_RX = /\b(\d{1,2})[-/](\d{1,2})(?:[-/](20\d{2}))?\b/;
const RECON_AMOUNT_RX =
  /(?:Rp\.?\s*|IDR\s*)?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?|\d{4,9}(?:[.,]\d{2})?)\b(?:\s*(?:DB|CR))?/g;
const RECON_RP_PREFIX_RX = /\b(?:rp|idr)\.?\s*[\d.,]+/gi;
const RECON_CREDIT_MARKER_RX =
  /(?:^\s*(?:rp\.?\s*|idr\s*)?\d[\d.,]*\s*(?:CR|KREDIT|CREDIT)\s*$|\d\s*CR\b|\bCR\s*$|\bTRSF E-BANKING CR\b|\bBI-FAST CR\b|\bMUTASI KREDIT\b)/i;
const RECON_DEBIT_CELL_RX = /^\s*(?:rp\.?\s*|idr\s*)?\d[\d.,]*\s*(?:DB|DEBET|DEBIT)\s*$/i;
const RECON_ACCOUNT_MASK_RX = /\b\d{10,16}\b/g;
const RECON_TRAILING_CENTS_RX = /[.,]\d{2}$/;
const RECON_BRANCH_ZERO_RX = /^\d{4}$/;

function maskAccountNumbersTs(text: string): string {
  return text.replace(RECON_ACCOUNT_MASK_RX, (m) => `****${m.slice(-4)}`);
}

function parseAmountRpTs(token: string): number {
  let upper = token.trim().toUpperCase();
  upper = upper.replace(/(?:DB|CR)$/i, '').trim();
  upper = upper.replace(/^(?:IDR|RP)\.?/i, '').trim();
  if (RECON_TRAILING_CENTS_RX.test(upper)) {
    upper = upper.slice(0, -3);
  }
  const clean = upper.replace(/\D/g, '');
  return clean ? parseInt(clean, 10) : 0;
}

function splitLogicalRecordsTs(rawText: string): string[] {
  const normalized = (rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const records: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      cur += ch;
      continue;
    }
    if (ch === '\n') {
      if (inQuotes) {
        cur += ' ';
      } else {
        records.push(cur);
        cur = '';
      }
      continue;
    }
    cur += ch;
  }
  if (cur.length > 0) records.push(cur);
  return records;
}

function parseCsvCellsTs(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && i + 1 < line.length && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === ',' && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

function splitRowCellsTs(line: string): { cells: string[]; formatKind: string } {
  if (line.includes('|')) {
    return { cells: line.split('|').map((c) => c.trim()), formatKind: 'PIPE' };
  }
  if (line.includes('\t')) {
    return { cells: line.split('\t').map((c) => c.trim()), formatKind: 'TSV' };
  }
  if (line.includes(',')) {
    const cells = parseCsvCellsTs(line);
    if (cells.length >= 2) return { cells, formatKind: 'CSV' };
  }
  return { cells: [], formatKind: 'PLAIN' };
}

function isMetadataOrFooterRowTs(line: string, cells: string[]): boolean {
  const lower = line.trim().toLowerCase();
  const firstCell =
    cells.length > 0 ? cells[0].trim().replace(/^["']+|["']+$/g, '').toLowerCase() : lower;
  const prefixes = [
    '#',
    'date,',
    'tanggal',
    'no. rekening',
    'no rekening',
    'account number',
    'account no',
    'nama',
    'periode',
    'mata uang',
    'currency',
    'saldo awal',
    'mutasi kredit',
    'mutasi debet',
    'mutasi debit',
    'saldo akhir',
    'starting balance',
    'ending balance',
    'total debet',
    'total debit',
    'total kredit',
    'total credit',
  ];
  return prefixes.some((p) => lower.startsWith(p) || firstCell.startsWith(p));
}

function extractDateIsoTs(text: string, defYear: number): { dateIso: string; dateMatchStr: string } {
  const cleaned = text.trim().replace(/^'+/, '');
  const mIso = RECON_ISO_DATE_RX.exec(cleaned);
  if (mIso) {
    return {
      dateIso: `${String(Number(mIso[1])).padStart(4, '0')}-${String(Number(mIso[2])).padStart(2, '0')}-${String(Number(mIso[3])).padStart(2, '0')}`,
      dateMatchStr: mIso[0],
    };
  }
  const mDmy = RECON_DMY_DATE_RX.exec(cleaned);
  if (mDmy) {
    const dy = Number(mDmy[1]);
    const mo = Number(mDmy[2]);
    const yr = mDmy[3] ? Number(mDmy[3]) : defYear;
    if (mo >= 1 && mo <= 12 && dy >= 1 && dy <= 31) {
      return {
        dateIso: `${String(yr).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(dy).padStart(2, '0')}`,
        dateMatchStr: mDmy[0],
      };
    }
  }
  return { dateIso: new Date().toISOString().slice(0, 10), dateMatchStr: '' };
}

export function parseStatementBatchTs(req: ReconcilerParseRequest): ReconcilerParseResult {
  const defYear = req.defaultYear < 2020 ? new Date().getFullYear() : req.defaultYear;
  const anchor = req.anchorDay <= 0 ? 27 : req.anchorDay;
  const defMethod = (req.defaultMethod || '').trim().toUpperCase() || 'CASH';

  const lockedSet = new Set<string>(
    (req.lockedPeriodCodes ?? []).map((c) => c.trim()).filter(Boolean),
  );
  let maxLockedSerial = 0;
  for (const code of lockedSet) {
    const parts = code.split('/');
    if (parts.length === 2) {
      const lm = parseInt(parts[0], 10);
      const ly = parseInt(parts[1], 10);
      if (Number.isFinite(lm) && Number.isFinite(ly) && lm >= 1 && lm <= 12) {
        const ser = ly * 12 + lm;
        if (ser > maxLockedSerial) maxLockedSerial = ser;
      }
    }
  }

  const lines = splitLogicalRecordsTs(req.rawText);
  const rows: ReconcilerParsedRow[] = [];
  let totalAmt = 0;
  let newCount = 0;
  let dupCount = 0;
  let skippedCreditCount = 0;

  for (let idx = 0; idx < lines.length; idx++) {
    if (rows.length >= MAX_RECONCILER_ROWS) break;
    const line = lines[idx].trim();
    if (!line) continue;

    const { cells, formatKind } = splitRowCellsTs(line);
    if (isMetadataOrFooterRowTs(line, cells)) continue;

    let dateIso = '';
    let dateMatchStr = '';
    let amountRp = 0;
    let desc = '';
    let isCreditInflow = false;

    if (formatKind !== 'PLAIN' && cells.length >= 2) {
      let dateColIdx = -1;
      for (let ci = 0; ci < cells.length; ci++) {
        const cClean = cells[ci].trim().replace(/^'+/, '');
        if (cClean.toUpperCase() === 'PEND') {
          dateColIdx = ci;
          dateIso = new Date().toISOString().slice(0, 10);
          break;
        }
        const extracted = extractDateIsoTs(cClean, defYear);
        if (extracted.dateMatchStr) {
          dateColIdx = ci;
          dateIso = extracted.dateIso;
          dateMatchStr = extracted.dateMatchStr;
          break;
        }
      }
      if (dateColIdx === -1) {
        dateIso = new Date().toISOString().slice(0, 10);
      }

      let amountColIdx = -1;
      for (let ci = 0; ci < cells.length; ci++) {
        if (ci === dateColIdx) continue;
        const cellTrim = cells[ci].trim();
        if (RECON_CREDIT_MARKER_RX.test(cellTrim)) {
          isCreditInflow = true;
          amountColIdx = ci;
          break;
        }
        if (RECON_DEBIT_CELL_RX.test(cellTrim)) {
          const matches = Array.from(cellTrim.matchAll(RECON_AMOUNT_RX));
          if (matches.length > 0) {
            const parsed = parseAmountRpTs(matches[matches.length - 1][1] || '');
            if (parsed > 0) {
              amountRp = parsed;
              amountColIdx = ci;
              break;
            }
          }
        }
      }

      if (isCreditInflow) {
        skippedCreditCount++;
        continue;
      }

      if (amountColIdx === -1) {
        for (let ci = cells.length - 1; ci >= 0; ci--) {
          if (ci === dateColIdx) continue;
          const cellTrim = cells[ci].trim();
          if (RECON_BRANCH_ZERO_RX.test(cellTrim)) continue;
          const matches = Array.from(cellTrim.matchAll(RECON_AMOUNT_RX));
          if (matches.length > 0) {
            const parsed = parseAmountRpTs(matches[matches.length - 1][1] || '');
            if (parsed > 0) {
              amountRp = parsed;
              amountColIdx = ci;
              break;
            }
          }
        }
      }

      if (amountRp <= 0) continue;

      const descParts: string[] = [];
      for (let ci = 0; ci < cells.length; ci++) {
        if (ci === dateColIdx || ci === amountColIdx) continue;
        const trimmedCell = cells[ci].trim();
        if (
          amountColIdx !== -1 &&
          ci > amountColIdx &&
          new RegExp(RECON_AMOUNT_RX.source).test(trimmedCell)
        ) {
          continue;
        }
        if (RECON_BRANCH_ZERO_RX.test(trimmedCell)) continue;
        if (trimmedCell) descParts.push(trimmedCell);
      }
      desc = maskAccountNumbersTs(descParts.join(' ')).replace(/\s+/g, ' ').trim();
      if (!desc) desc = 'Imported Statement Entry';
    } else {
      if (RECON_CREDIT_MARKER_RX.test(line)) {
        skippedCreditCount++;
        continue;
      }
      const extracted = extractDateIsoTs(line, defYear);
      dateIso = extracted.dateIso;
      dateMatchStr = extracted.dateMatchStr;

      const cleanedForAmount = maskAccountNumbersTs(
        dateMatchStr ? line.replace(dateMatchStr, ' ') : line,
      );
      const matches = Array.from(cleanedForAmount.matchAll(RECON_AMOUNT_RX));
      let amtToken = '';
      if (matches.length > 0) {
        const last = matches[matches.length - 1];
        amountRp = parseAmountRpTs(last[1] || '');
        amtToken = last[0];
      }
      if (amountRp <= 0) continue;

      desc = cleanedForAmount;
      if (amtToken) {
        desc = desc.replace(RECON_RP_PREFIX_RX, ' ').replace(amtToken, ' ');
      }
      desc = desc.replace(/[,;|\t]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!desc) desc = 'Imported Statement Entry';
    }

    const safeRawLine = maskAccountNumbersTs(line);
    const inst = inferInst(safeRawLine, defMethod);
    const cat = inferCat(desc);
    const routed = routeTransactionToPaycycleTs({
      txDateIso: dateIso,
      instrumentType: inst,
      anchorDay: anchor,
      rules: req.cutoffRules,
    });

    let targetM = routed.targetPeriodMonth;
    let targetY = routed.targetPeriodYear;
    let targetCode = routed.targetPeriodCode;
    let advancedFromLocked = false;
    let originalPeriodCode = '';

    const earliestM = req.earliestOpenMonth ?? 0;
    const earliestY = req.earliestOpenYear ?? 0;
    const isBeforeEarliest =
      earliestY > 0 && earliestM > 0 && targetY * 12 + targetM < earliestY * 12 + earliestM;
    const isBeforeOrAtMaxLocked = maxLockedSerial > 0 && targetY * 12 + targetM <= maxLockedSerial;

    if (lockedSet.has(targetCode) || isBeforeEarliest || isBeforeOrAtMaxLocked) {
      originalPeriodCode = targetCode;
      advancedFromLocked = true;
      if (
        isBeforeEarliest &&
        !(maxLockedSerial > 0 && earliestY * 12 + earliestM <= maxLockedSerial)
      ) {
        targetM = earliestM;
        targetY = earliestY;
      }
      for (
        let steps = 0;
        steps < 24 &&
        (lockedSet.has(`${String(targetM).padStart(2, '0')}/${targetY}`) ||
          (maxLockedSerial > 0 && targetY * 12 + targetM <= maxLockedSerial));
        steps++
      ) {
        targetM++;
        if (targetM > 12) {
          targetM = 1;
          targetY++;
        }
      }
      targetCode = `${String(targetM).padStart(2, '0')}/${targetY}`;
    }

    let dupStatus: ReconcilerParsedRow['duplicateStatus'] = 'NEW_ENTRY';
    let matchedItemId: number | undefined;
    let matchedItemLabel: string | undefined;
    for (const ex of req.existingItems ?? []) {
      const sameAmt = ex.amountRp === amountRp;
      const sameDate = (ex.dateIso || '').slice(0, 10) === dateIso;
      if (sameAmt && ex.label.toLowerCase().includes(desc.toLowerCase())) {
        dupStatus = 'EXACT_MATCH';
        matchedItemId = ex.id;
        matchedItemLabel = ex.label;
        break;
      }
      if (sameAmt && sameDate) {
        dupStatus = 'AMOUNT_DATE_MATCH';
        matchedItemId = ex.id;
        matchedItemLabel = ex.label;
        break;
      }
    }

    if (dupStatus === 'NEW_ENTRY') newCount++;
    else dupCount++;
    totalAmt += amountRp;

    rows.push({
      lineNumber: idx + 1,
      rawLine: safeRawLine,
      dateIso,
      description: desc,
      amountRp,
      instrument: inst,
      inferredCategory: cat,
      targetPeriodMonth: targetM,
      targetPeriodYear: targetY,
      targetPeriodCode: targetCode,
      ...(originalPeriodCode ? { originalPeriodCode } : {}),
      advancedFromLocked,
      crossedCutoff: routed.crossedCutoff,
      duplicateStatus: dupStatus,
      ...(matchedItemId !== undefined ? { matchedItemId } : {}),
      ...(matchedItemLabel !== undefined ? { matchedItemLabel } : {}),
    });
  }

  return {
    totalLines: lines.length,
    parsedCount: rows.length,
    newEntryCount: newCount,
    duplicateCount: dupCount,
    skippedCreditCount,
    totalAmountRp: totalAmt,
    rows,
  };
}

// ---------------------------------------------------------------------------
// Engine 10: Concurrent Monte Carlo Cashflow Stress Test (Go <-> TS Parity)
// ---------------------------------------------------------------------------

export interface MonteCarloPeriodInput {
  label: string;
  incomeRp: number;
  debtDueRp: number;
  fixedBillsRp: number;
  livingTargetRp: number;
  savingsTargetRp: number;
}

export interface MonteCarloRequest {
  startingLiquidAssetsRp: number;
  startingSavingsRp: number;
  emergencyFundTargetRp: number;
  incomeVolatilityPct: number;
  expenseShockProbPct: number;
  expenseShockMagnitudePct: number;
  unexpectedEmergencyProbPct: number;
  unexpectedEmergencyCostRp: number;
  trials?: number;
  seed?: number;
  periods: MonteCarloPeriodInput[];
}

export interface MonteCarloFanPoint {
  label: string;
  p10Rp: number;
  p50Rp: number;
  p90Rp: number;
  shortfallRiskPct: number;
}

export interface MonteCarloResult {
  trialsRun: number;
  workerGoroutines: number;
  computeDurationUs: number;
  survivalProbabilityPct: number;
  emergencyGoalProbabilityPct: number;
  p5WorstCaseCashFloorRp: number;
  p10EndingWealthRp: number;
  p50MedianEndingWealthRp: number;
  p90EndingWealthRp: number;
  recommendedExtraBufferMonthlyRp: number;
  fanSeries: MonteCarloFanPoint[];
}

const MC_MASK_64 = (1n << 64n) - 1n;
const MC_STEP = 0x9e3779b97f4a7c15n;
const MC_MUL1 = 0xbf58476d1ce4e5b9n;
const MC_MUL2 = 0x94d049bb133111ebn;
const MC_POW53 = 9007199254740992;

function nextU64(state: { v: bigint }): bigint {
  state.v = (state.v + MC_STEP) & MC_MASK_64;
  let z = state.v;
  z = ((z ^ (z >> 30n)) * MC_MUL1) & MC_MASK_64;
  z = ((z ^ (z >> 27n)) * MC_MUL2) & MC_MASK_64;
  return (z ^ (z >> 31n)) & MC_MASK_64;
}

function nextUnit(state: { v: bigint }): number {
  return Number(nextU64(state) >> 11n) / MC_POW53;
}

function quantileSorted(sorted: number[], pct: number): number {
  if (sorted.length === 0) return 0;
  let idx = Math.trunc((sorted.length - 1) * pct);
  if (idx < 0) idx = 0;
  if (idx >= sorted.length) idx = sorted.length - 1;
  return sorted[idx];
}

export function runMonteCarloTs(req: MonteCarloRequest): MonteCarloResult {
  const startedUs = Date.now() * 1000;
  let trials = req.trials ?? 2000;
  if (trials <= 0) trials = 2000;
  if (trials < 200) trials = 200;
  if (trials > 10000) trials = 10000;

  const seed = BigInt(req.seed && req.seed > 0 ? req.seed : 20261123) & MC_MASK_64;
  const periods: MonteCarloPeriodInput[] =
    req.periods && req.periods.length > 0
      ? req.periods
      : [{ label: 'M1', incomeRp: 0, debtDueRp: 0, fixedBillsRp: 0, livingTargetRp: 0, savingsTargetRp: 0 }];

  const volPct = Math.max(0, Math.min(40, Number(req.incomeVolatilityPct) || 0));
  const shockProb = Math.max(0, Math.min(50, Number(req.expenseShockProbPct) || 0));
  const shockMag = Math.max(0, Math.min(50, Number(req.expenseShockMagnitudePct) || 0));
  const emProb = Math.max(0, Math.min(25, Number(req.unexpectedEmergencyProbPct) || 0));
  const emCost = Math.max(0, Math.trunc(Number(req.unexpectedEmergencyCostRp) || 0));
  const numMonths = periods.length;

  const wealthByMonth: number[][] = Array.from({ length: numMonths }, () => new Array(trials).fill(0));
  const shortfallCounts: number[][] = Array.from({ length: numMonths }, () => new Array(trials).fill(0));
  const cashFloors = new Array<number>(trials).fill(0);
  let survCount = 0;
  let emCount = 0;
  const sqrt3 = 1.7320508075688772;

  for (let t = 0; t < trials; t++) {
    const state = {
      v: (seed ^ ((BigInt(t + 1) * MC_STEP) & MC_MASK_64)) & MC_MASK_64,
    };
    let liquid = Math.trunc(Number(req.startingLiquidAssetsRp) || 0);
    let savings = Math.trunc(Number(req.startingSavingsRp) || 0);
    let minCashFloor = liquid;
    let hadDeficit = false;

    for (let m = 0; m < numMonths; m++) {
      const p = periods[m];
      const z = (nextUnit(state) + nextUnit(state) + nextUnit(state) + nextUnit(state) - 2.0) * sqrt3;
      let mult = 1.0 + z * (volPct / 100.0);
      if (mult < 0.25) mult = 0.25;
      else if (mult > 1.75) mult = 1.75;
      const simIncome = Math.max(0, goRound(p.incomeRp * mult));

      const livingRoll = nextUnit(state);
      let shockMult = 1.0;
      if (shockProb > 0 && livingRoll < shockProb / 100.0) {
        const magDraw = nextUnit(state);
        shockMult = 1.0 + (shockMag / 100.0) * (0.5 + 0.5 * magDraw);
      }
      const simLiving = goRound(p.livingTargetRp * shockMult);

      const emRoll = nextUnit(state);
      const emergencyHit = emProb > 0 && emRoll < emProb / 100.0 ? emCost : 0;

      liquid = liquid + simIncome - p.debtDueRp - p.fixedBillsRp - simLiving - emergencyHit;
      if (p.savingsTargetRp > 0 && liquid >= p.savingsTargetRp) {
        savings += p.savingsTargetRp;
        liquid -= p.savingsTargetRp;
      }
      if (liquid < 0) {
        const need = -liquid;
        const draw = Math.min(savings, need);
        if (draw > 0) {
          savings -= draw;
          liquid += draw;
        }
      }
      if (liquid < 0) {
        hadDeficit = true;
        shortfallCounts[m][t] = 1;
      }
      if (liquid < minCashFloor) {
        minCashFloor = liquid;
      }
      wealthByMonth[m][t] = liquid + savings;
    }

    if (!hadDeficit) survCount++;
    if (req.emergencyFundTargetRp > 0) {
      if (savings >= req.emergencyFundTargetRp) emCount++;
    } else if (liquid + savings >= 0) {
      emCount++;
    }
    cashFloors[t] = minCashFloor;
  }

  const fanSeries: MonteCarloFanPoint[] = [];
  for (let m = 0; m < numMonths; m++) {
    const sorted = [...wealthByMonth[m]].sort((a, b) => a - b);
    let sfSum = 0;
    for (let t = 0; t < trials; t++) sfSum += shortfallCounts[m][t];
    fanSeries.push({
      label: periods[m].label,
      p10Rp: quantileSorted(sorted, 0.10),
      p50Rp: quantileSorted(sorted, 0.50),
      p90Rp: quantileSorted(sorted, 0.90),
      shortfallRiskPct: round1((sfSum / trials) * 100),
    });
  }

  cashFloors.sort((a, b) => a - b);
  const p5Floor = quantileSorted(cashFloors, 0.05);
  const lastMonth = fanSeries[numMonths - 1];
  const survPct = round1((survCount / trials) * 100);
  const emPct = round1((emCount / trials) * 100);

  let recBuffer = 0;
  if (survPct < 95 && p5Floor < 0) {
    recBuffer = Math.ceil(-p5Floor / numMonths / 10000) * 10000;
    if (recBuffer < 50000) recBuffer = 50000;
  } else if (survPct < 95) {
    recBuffer = 100000;
  }

  return {
    trialsRun: trials,
    workerGoroutines: 1,
    computeDurationUs: Math.max(1, Date.now() * 1000 - startedUs),
    survivalProbabilityPct: survPct,
    emergencyGoalProbabilityPct: emPct,
    p5WorstCaseCashFloorRp: p5Floor,
    p10EndingWealthRp: lastMonth.p10Rp,
    p50MedianEndingWealthRp: lastMonth.p50Rp,
    p90EndingWealthRp: lastMonth.p90Rp,
    recommendedExtraBufferMonthlyRp: recBuffer,
    fanSeries,
  };
}

// ---------------------------------------------------------------------------
// Engine 11: Pareto Surplus Allocation Frontier Optimizer (Go <-> TS Parity)
// ---------------------------------------------------------------------------

export interface OptimizerDebtSlice {
  title: string;
  remainingRp: number;
  monthlyInstallmentRp: number;
  monthlyInterestPct: number;
  remainingMonths: number;
}

export interface OptimizerGoalSlice {
  title: string;
  targetRp: number;
  allocatedRp: number;
}

export interface AllocationOptRequest {
  monthlySurplusRp: number;
  currentSavingsRp: number;
  emergencyFundTargetRp: number;
  monthlyEssentialsRp: number;
  debts: OptimizerDebtSlice[];
  goals: OptimizerGoalSlice[];
}

export interface OptimalAllocationStrategy {
  code: string;
  title: string;
  debtPrepaymentRp: number;
  emergencyFundRp: number;
  goalSavingsRp: number;
  flexibleRp: number;
  projected12MNetWorthRp: number;
  estimatedInterestSavedRp: number;
  debtMonthsShaved: number;
  emergencyMonthsToTarget: number;
  rationale: string;
}

export interface AllocationOptResult {
  combinationsEvaluated: number;
  workerGoroutines: number;
  computeDurationUs: number;
  strategies: OptimalAllocationStrategy[];
}

function simulateDebtHorizonOpt(
  debts: OptimizerDebtSlice[],
  extraMonthlyPrepayRp: number,
): { monthsToZero: number; totalInterestRp: number; debtAfter12MRp: number } {
  if (!debts || debts.length === 0) {
    return { monthsToZero: 0, totalInterestRp: 0, debtAfter12MRp: 0 };
  }
  const active = debts
    .filter((d) => d.remainingRp > 0)
    .map((d) => {
      let inst = Number(d.monthlyInstallmentRp);
      if (inst <= 0 && d.remainingMonths > 0) {
        inst = d.remainingRp / d.remainingMonths;
      }
      return {
        bal: Number(d.remainingRp),
        inst,
        ratePct: Math.max(0, Number(d.monthlyInterestPct)),
      };
    });
  if (active.length === 0) {
    return { monthsToZero: 0, totalInterestRp: 0, debtAfter12MRp: 0 };
  }
  active.sort((a, b) => {
    if (a.ratePct === b.ratePct) return a.bal - b.bal;
    return b.ratePct - a.ratePct;
  });

  let totalInterest = 0;
  let monthsToZero = 0;
  let debtAfter12MRp = 0;
  const maxMonths = 60;
  for (let m = 1; m <= maxMonths; m++) {
    let totalRem = 0;
    for (let i = 0; i < active.length; i++) {
      if (active[i].bal <= 0.5) {
        active[i].bal = 0;
        continue;
      }
      const interest = active[i].bal * (active[i].ratePct / 100.0);
      totalInterest += interest;
      active[i].bal += interest;
      let pay = active[i].inst;
      if (pay > active[i].bal) pay = active[i].bal;
      active[i].bal -= pay;
    }
    let extra = extraMonthlyPrepayRp;
    for (let i = 0; i < active.length; i++) {
      if (extra <= 0) break;
      if (active[i].bal > 0) {
        const apply = Math.min(extra, active[i].bal);
        active[i].bal -= apply;
        extra -= apply;
      }
    }
    for (let i = 0; i < active.length; i++) totalRem += active[i].bal;
    if (m === 12) debtAfter12MRp = Math.round(totalRem);
    if (totalRem <= 1.0 && monthsToZero === 0) {
      monthsToZero = m;
      if (m <= 12) debtAfter12MRp = 0;
      break;
    }
  }
  if (monthsToZero === 0) monthsToZero = maxMonths;
  return {
    monthsToZero,
    totalInterestRp: Math.round(totalInterest),
    debtAfter12MRp,
  };
}

export function optimizeAllocationFrontierTs(req: AllocationOptRequest): AllocationOptResult {
  const startedUs = Date.now() * 1000;
  const surplus = Math.max(0, Math.trunc(Number(req.monthlySurplusRp) || 0));
  const debts = req.debts ?? [];
  const goals = req.goals ?? [];
  const hasDebt = debts.some((d) => d.remainingRp > 0);

  const grid: Array<{ dPct: number; ePct: number; gPct: number; fPct: number }> = [];
  if (hasDebt) {
    const step = 5;
    for (let d = 0; d <= 100; d += step) {
      for (let e = 0; e <= 100 - d; e += step) {
        for (let g = 0; g <= 100 - d - e; g += step) {
          grid.push({ dPct: d, ePct: e, gPct: g, fPct: 100 - d - e - g });
        }
      }
    }
  } else {
    const step = 2;
    for (let e = 0; e <= 100; e += step) {
      for (let g = 0; g <= 100 - e; g += step) {
        grid.push({ dPct: 0, ePct: e, gPct: g, fPct: 100 - e - g });
      }
    }
  }

  const baseHorizon = simulateDebtHorizonOpt(debts, 0);
  const emergGap = Math.max(0, Math.trunc((req.emergencyFundTargetRp || 0) - (req.currentSavingsRp || 0)));
  let goalGap = 0;
  for (const g of goals) {
    const rem = (g.targetRp || 0) - (g.allocatedRp || 0);
    if (rem > 0) goalGap += rem;
  }

  const evals = grid.map((wt) => {
    const debtRp = Math.trunc((surplus * wt.dPct) / 100);
    const emergRp = Math.trunc((surplus * wt.ePct) / 100);
    const goalRp = Math.trunc((surplus * wt.gPct) / 100);
    const flexRp = surplus - debtRp - emergRp - goalRp;

    const sim = simulateDebtHorizonOpt(debts, debtRp);
    const intSaved = Math.max(0, baseHorizon.totalInterestRp - sim.totalInterestRp);
    const shaved = Math.max(0, baseHorizon.monthsToZero - sim.monthsToZero);

    let emergMonths = 0;
    if (emergGap > 0) {
      emergMonths = emergRp <= 0 ? 999 : Math.ceil(emergGap / emergRp);
    }

    const accumSavings = Math.trunc(req.currentSavingsRp || 0) + 12 * (emergRp + goalRp + flexRp);
    const netWorth12M = accumSavings - sim.debtAfter12MRp;

    const flexScore = Math.min(1.0, wt.fPct / 20.0) * 15.0;
    const emergScore =
      emergGap > 0
        ? Math.min(1.0, (12 * emergRp) / emergGap) * 40.0
        : Math.min(1.0, wt.ePct / 30.0) * 20.0;
    const debtScore =
      hasDebt && baseHorizon.totalInterestRp > 0
        ? (intSaved / baseHorizon.totalInterestRp) * 45.0
        : hasDebt
          ? (shaved / Math.max(1, baseHorizon.monthsToZero)) * 35.0
          : 0;
    const goalScore =
      goalGap > 0
        ? Math.min(1.0, (12 * goalRp) / goalGap) * 30.0
        : Math.min(1.0, wt.gPct / 40.0) * 25.0;

    return {
      debtRp,
      emergRp,
      goalRp,
      flexRp,
      netWorth12MRp: netWorth12M,
      interestSavedRp: intSaved,
      monthsShaved: shaved,
      emergMonths,
      compositeScore: debtScore + emergScore + goalScore + flexScore,
      dPct: wt.dPct,
      ePct: wt.ePct,
      gPct: wt.gPct,
    };
  });

  let bestBalanced = evals[0];
  let bestDebt = evals[0];
  let bestReserve = evals[0];
  for (const c of evals) {
    if (c.compositeScore > bestBalanced.compositeScore) bestBalanced = c;
    if (hasDebt) {
      if (
        c.monthsShaved > bestDebt.monthsShaved ||
        (c.monthsShaved === bestDebt.monthsShaved && c.interestSavedRp > bestDebt.interestSavedRp) ||
        (c.monthsShaved === bestDebt.monthsShaved &&
          c.interestSavedRp === bestDebt.interestSavedRp &&
          c.dPct < bestDebt.dPct)
      ) {
        bestDebt = c;
      }
    } else if (c.goalRp > bestDebt.goalRp || (c.goalRp === bestDebt.goalRp && c.emergRp > bestDebt.emergRp)) {
      bestDebt = c;
    }
    if (
      c.emergMonths < bestReserve.emergMonths ||
      (c.emergMonths === bestReserve.emergMonths && c.emergRp > bestReserve.emergRp)
    ) {
      bestReserve = c;
    }
  }

  const balancedRationale =
    hasDebt && emergGap > 0
      ? `Balances ${bestBalanced.dPct}% debt reduction with ${bestBalanced.ePct}% emergency reserve funding and flexible headroom.`
      : hasDebt
        ? `Combines ${bestBalanced.dPct}% interest-saving prepayment with steady goal accumulation.`
        : `Splits surplus across ${bestBalanced.ePct}% reserve protection and ${bestBalanced.gPct}% personal goals.`;

  const secondStrategy: OptimalAllocationStrategy = hasDebt
    ? {
        code: 'FASTEST_DEBT_FREE',
        title: 'Fastest Debt Payoff',
        debtPrepaymentRp: bestDebt.debtRp,
        emergencyFundRp: bestDebt.emergRp,
        goalSavingsRp: bestDebt.goalRp,
        flexibleRp: bestDebt.flexRp,
        projected12MNetWorthRp: bestDebt.netWorth12MRp,
        estimatedInterestSavedRp: bestDebt.interestSavedRp,
        debtMonthsShaved: bestDebt.monthsShaved,
        emergencyMonthsToTarget: bestDebt.emergMonths,
        rationale: `Directs ${bestDebt.dPct}% of monthly surplus to highest-rate debt, cutting ${bestDebt.monthsShaved} months off payoff.`,
      }
    : {
        code: 'GOAL_ACCELERATOR',
        title: 'Goal Accelerator',
        debtPrepaymentRp: bestDebt.debtRp,
        emergencyFundRp: bestDebt.emergRp,
        goalSavingsRp: bestDebt.goalRp,
        flexibleRp: bestDebt.flexRp,
        projected12MNetWorthRp: bestDebt.netWorth12MRp,
        estimatedInterestSavedRp: 0,
        debtMonthsShaved: 0,
        emergencyMonthsToTarget: bestDebt.emergMonths,
        rationale: `Debt-free allocation channeling ${bestDebt.gPct}% directly toward active savings goals.`,
      };

  const reserveRationale =
    emergGap <= 0
      ? 'Emergency fund target already met; keeps liquidity topped up while compounding net savings.'
      : `Closes your emergency fund gap in ~${bestReserve.emergMonths} months at ${bestReserve.ePct}% reserve allocation.`;

  return {
    combinationsEvaluated: grid.length,
    workerGoroutines: 1,
    computeDurationUs: Math.max(1, Date.now() * 1000 - startedUs),
    strategies: [
      {
        code: 'BALANCED_RESILIENCE',
        title: 'Balanced Resilience',
        debtPrepaymentRp: bestBalanced.debtRp,
        emergencyFundRp: bestBalanced.emergRp,
        goalSavingsRp: bestBalanced.goalRp,
        flexibleRp: bestBalanced.flexRp,
        projected12MNetWorthRp: bestBalanced.netWorth12MRp,
        estimatedInterestSavedRp: bestBalanced.interestSavedRp,
        debtMonthsShaved: bestBalanced.monthsShaved,
        emergencyMonthsToTarget: bestBalanced.emergMonths,
        rationale: balancedRationale,
      },
      secondStrategy,
      {
        code: 'FASTEST_RESERVE',
        title: 'Fastest Emergency Reserve',
        debtPrepaymentRp: bestReserve.debtRp,
        emergencyFundRp: bestReserve.emergRp,
        goalSavingsRp: bestReserve.goalRp,
        flexibleRp: bestReserve.flexRp,
        projected12MNetWorthRp: bestReserve.netWorth12MRp,
        estimatedInterestSavedRp: bestReserve.interestSavedRp,
        debtMonthsShaved: bestReserve.monthsShaved,
        emergencyMonthsToTarget: bestReserve.emergMonths,
        rationale: reserveRationale,
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Batch Dispatcher: 8-Engine Parallel Intelligence Bundle
// ---------------------------------------------------------------------------

export interface IntelligenceBatchRequest {
  paycycle: PaycycleHorizonRequest;
  networth: NetWorthRequest;
  forecaster: ForecasterRequest;
  anomaly: AnomalyRequest;
  envelopes: EnvelopesRequest;
  debtopt: DebtOptRequest;
  lifeenergy: LifeEnergyRequest;
  formula: FormulaSuiteRequest;
}

export interface IntelligenceBatchResult {
  paycycle: PaycycleHorizonResult;
  networth: NetWorthResult;
  forecaster: ForecasterResult;
  anomaly: AnomalyResult;
  envelopes: EnvelopesResult;
  debtopt: DebtOptResult;
  lifeenergy: LifeEnergyResult;
  formula: FormulaSuiteResult;
  workerGoroutines: number;
  computeDurationUs: number;
}

export function runIntelligenceBatchTs(req: IntelligenceBatchRequest): IntelligenceBatchResult {
  const startedUs = Date.now() * 1000;
  return {
    paycycle: computePaycycleHorizonTs(req.paycycle),
    networth: computeNetWorthTs(req.networth),
    forecaster: runForecastTs(req.forecaster),
    anomaly: evaluateAnomaliesTs(req.anomaly),
    envelopes: evaluateEnvelopesTs(req.envelopes),
    debtopt: optimizeDebtPayoffTs(req.debtopt),
    lifeenergy: computeLifeEnergyTs(req.lifeenergy),
    formula: evaluateFormulaSuiteTs(req.formula),
    workerGoroutines: 1,
    computeDurationUs: Math.max(1, Date.now() * 1000 - startedUs),
  };
}

// ---------------------------------------------------------------------------
// Engine 12: Go-Parity Trip & Event Budget Optimizer
// ---------------------------------------------------------------------------

export interface TripCategoryWeightInput {
  code: string;
  label: string;
  pct: number;
}

export interface TripOptimizeRequest {
  eventType: string;
  durationDays: number;
  startDateIso?: string;
  prepaidCommittedRp: number;
  cycleDiscretionaryRp: number;
  cycleEmergencyBufferRp: number;
  cycleCoreSavingsRp: number;
  cashRadarLowestPointRp: number;
  remainingDaysInCycle: number;
  weekendWeightPct?: number;
  customCategoryWeights?: TripCategoryWeightInput[];
}

export interface TripCategoryCap {
  category: string;
  label: string;
  amountRp: number;
  sharePct: number;
}

export interface TripDayCap {
  dayIndex: number;
  dateIso: string;
  isWeekend: boolean;
  recommendedCapRp: number;
}

export interface TripTierRecommendation {
  tierCode: 'CONSERVATIVE' | 'BALANCED' | 'MAX_SAFE';
  label: string;
  variableSpendCapRp: number;
  totalCapRp: number;
  dailyAverageCapRp: number;
  postTripLowestCashRp: number;
  usesBufferRp: number;
  savingsSafe: boolean;
  guidance: string;
  categorySplit: TripCategoryCap[];
  dailyPlan: TripDayCap[];
}

export interface TripOptimizeResult {
  eventType: string;
  durationDays: number;
  prepaidCommittedRp: number;
  availableHeadroomRp: number;
  recommendedTier: 'CONSERVATIVE' | 'BALANCED' | 'MAX_SAFE';
  conservative: TripTierRecommendation;
  balanced: TripTierRecommendation;
  maxSafe: TripTierRecommendation;
}

function resolveTripCategoryWeights(eventType: string): Array<{ code: string; label: string; pct: number }> {
  switch (String(eventType || '').trim().toUpperCase()) {
    case 'WEEKEND_TRIP':
      return [
        { code: 'FOOD_DRINK', label: 'Food & Drinks', pct: 38 },
        { code: 'LOCAL_TRANSPORT', label: 'Local Transport', pct: 22 },
        { code: 'ACTIVITIES', label: 'Activities & Stay', pct: 28 },
        { code: 'CONTINGENCY', label: 'Contingency', pct: 12 },
      ];
    case 'VACATION':
      return [
        { code: 'FOOD_DRINK', label: 'Food & Drinks', pct: 34 },
        { code: 'LOCAL_TRANSPORT', label: 'Local Transport', pct: 24 },
        { code: 'ACTIVITIES', label: 'Activities & Stay', pct: 30 },
        { code: 'CONTINGENCY', label: 'Contingency', pct: 12 },
      ];
    case 'CONCERT_EVENT':
      return [
        { code: 'FOOD_DRINK', label: 'Food & Drinks', pct: 30 },
        { code: 'LOCAL_TRANSPORT', label: 'Local Transport', pct: 20 },
        { code: 'ACTIVITIES', label: 'Tickets & Merch', pct: 38 },
        { code: 'CONTINGENCY', label: 'Contingency', pct: 12 },
      ];
    default:
      return [
        { code: 'FOOD_DRINK', label: 'Food & Drinks', pct: 45 },
        { code: 'LOCAL_TRANSPORT', label: 'Local Transport', pct: 20 },
        { code: 'ACTIVITIES', label: 'Activities & Entry', pct: 20 },
        { code: 'CONTINGENCY', label: 'Contingency', pct: 15 },
      ];
  }
}

function allocateLosslessInt(total: number, weights: number[]): number[] {
  const n = weights.length;
  const out = new Array<number>(n).fill(0);
  if (n === 0 || total <= 0) return out;
  let sumW = 0;
  for (const w of weights) {
    if (w > 0) sumW += w;
  }
  if (sumW <= 0) {
    out[0] = total;
    return out;
  }
  const rems: Array<{ idx: number; rem: number }> = [];
  let assigned = 0;
  for (let i = 0; i < n; i++) {
    const safeW = weights[i] > 0 ? weights[i] : 0;
    const num = total * safeW;
    const q = Math.floor(num / sumW);
    out[i] = q;
    assigned += q;
    rems.push({ idx: i, rem: num % sumW });
  }
  const leftover = total - assigned;
  rems.sort((a, b) => (b.rem !== a.rem ? b.rem - a.rem : a.idx - b.idx));
  for (let i = 0; i < leftover && i < n; i++) {
    out[rems[i].idx] += 1;
  }
  return out;
}

export function optimizeTripBudgetTs(req: TripOptimizeRequest): TripOptimizeResult {
  const dur = Math.min(30, Math.max(1, Math.trunc(req.durationDays || 1)));
  const eventType = String(req.eventType || '').trim().toUpperCase() || 'DAY_OUTING';
  const prepaid = Math.max(0, Math.round(req.prepaidCommittedRp || 0));
  const disc = Math.max(0, Math.round(req.cycleDiscretionaryRp || 0));
  const buf = Math.max(0, Math.round(req.cycleEmergencyBufferRp || 0));
  const lowest = Math.round(req.cashRadarLowestPointRp || 0);
  const headroom = Math.max(0, lowest);

  const rawStart = String(req.startDateIso || '').trim().slice(0, 10);
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(rawStart) ? new Date(`${rawStart}T00:00:00Z`) : null;
  const nowUtc = new Date();
  const startTime =
    parsed && !Number.isNaN(parsed.getTime())
      ? parsed
      : new Date(Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth(), nowUtc.getUTCDate()));
  let weekendBoost = eventType === 'VACATION' || eventType === 'WEEKEND_TRIP' ? 135 : 120;
  if (
    typeof req.weekendWeightPct === 'number' &&
    req.weekendWeightPct >= 100 &&
    req.weekendWeightPct <= 300
  ) {
    weekendBoost = Math.trunc(req.weekendWeightPct);
  }

  const dayInfos: Array<{ iso: string; weekend: boolean; weight: number }> = [];
  for (let i = 0; i < dur; i++) {
    const dt = new Date(startTime.getTime() + i * 86400000);
    const wd = dt.getUTCDay();
    const isWknd = wd === 0 || wd === 6;
    dayInfos.push({
      iso: dt.toISOString().slice(0, 10),
      weekend: isWknd,
      weight: isWknd && dur > 1 ? weekendBoost : 100,
    });
  }

  const customWeights = (req.customCategoryWeights ?? [])
    .filter((cw) => cw && cw.pct > 0 && String(cw.code || '').trim().length > 0)
    .map((cw) => ({
      code: String(cw.code).trim().toUpperCase(),
      label: String(cw.label || cw.code).trim(),
      pct: Math.trunc(cw.pct),
    }));
  const catWeights =
    customWeights.length > 0 ? customWeights : resolveTripCategoryWeights(eventType);

  const formatRpDot = (n: number): string => {
    const abs = String(Math.abs(Math.trunc(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return n < 0 ? `-${abs}` : abs;
  };

  let consVar = 0;
  let balVar = 0;
  let availableHeadroom = 0;
  let consGuidance = '';
  let balGuidance = '';

  if (lowest >= 0) {
    availableHeadroom = headroom;
    const rawCons = Math.floor((disc * 45 + 50) / 100);
    consVar = Math.min(rawCons, headroom);
    const rawBal = Math.floor((disc * 75 + 50) / 100);
    balVar = Math.max(consVar, Math.min(rawBal, headroom));
    consGuidance = `Uses 45% of cycle discretionary cash while keeping Rp ${formatRpDot(lowest - consVar)} headroom before next payday.`;
    balGuidance =
      'Uses up to 75% of discretionary surplus cleanly without touching Core Savings or dropping cycle lowest cash below zero.';
  } else {
    const shortfall = -lowest;
    const tightPool = Math.max(0, disc - shortfall);
    availableHeadroom = tightPool;
    consVar = Math.floor((tightPool * 50 + 50) / 100);
    balVar = tightPool;
    consGuidance = `Scaled to 50% of post-shortfall discretionary space (Rp ${formatRpDot(shortfall)} shortfall in cycle).`;
    balGuidance = `Full post-shortfall discretionary ceiling after accounting for Rp ${formatRpDot(shortfall)} cycle shortfall.`;
  }

  const rawMax = disc + Math.floor((buf * 50 + 50) / 100);
  const maxVar = Math.max(balVar, rawMax);

  const buildTier = (
    tierCode: 'CONSERVATIVE' | 'BALANCED' | 'MAX_SAFE',
    label: string,
    variableCap: number,
    guidance: string,
  ): TripTierRecommendation => {
    const catAmts = allocateLosslessInt(
      variableCap,
      catWeights.map((c) => c.pct),
    );
    const dayAmts = allocateLosslessInt(
      variableCap,
      dayInfos.map((d) => d.weight),
    );
    const usesBuf = Math.max(0, variableCap - disc);
    const postLowest = lowest - variableCap;
    const dailyAvg = dur > 0 ? Math.floor((variableCap + Math.floor(dur / 2)) / dur) : 0;

    return {
      tierCode,
      label,
      variableSpendCapRp: variableCap,
      totalCapRp: variableCap + prepaid,
      dailyAverageCapRp: dailyAvg,
      postTripLowestCashRp: postLowest,
      usesBufferRp: usesBuf,
      savingsSafe: usesBuf === 0 && postLowest >= 0,
      guidance,
      categorySplit: catWeights.map((c, idx) => ({
        category: c.code,
        label: c.label,
        amountRp: catAmts[idx],
        sharePct: c.pct,
      })),
      dailyPlan: dayInfos.map((d, idx) => ({
        dayIndex: idx + 1,
        dateIso: d.iso,
        isWeekend: d.weekend,
        recommendedCapRp: dayAmts[idx],
      })),
    };
  };

  return {
    eventType,
    durationDays: dur,
    prepaidCommittedRp: prepaid,
    availableHeadroomRp: availableHeadroom,
    recommendedTier: balVar === 0 && consVar === 0 ? 'CONSERVATIVE' : 'BALANCED',
    conservative: buildTier('CONSERVATIVE', 'Conservative', consVar, consGuidance),
    balanced: buildTier('BALANCED', 'Balanced', balVar, balGuidance),
    maxSafe: buildTier(
      'MAX_SAFE',
      'Max Safe',
      maxVar,
      'Upper limit combining full discretionary surplus and half of cycle emergency buffer before risking core savings.',
    ),
  };
}

export interface StatementExtractedLine {
  dateIso: string;
  label: string;
  amountRp: number;
  chargeType: string;
  currentSlice?: number;
  totalTenor?: number;
  category?: string;
}

export interface ErpExistingBillItem {
  id: number;
  label: string;
  amountRp: number;
  chargeType: string;
  isActive: boolean;
}

export interface StatementDiffRequest {
  instrument?: string;
  reportedStatementTotalRp?: number;
  statementLines: StatementExtractedLine[];
  existingItems: ErpExistingBillItem[];
}

export interface StatementDiffEntry {
  status:
    | 'MATCHED'
    | 'AMOUNT_DIFF'
    | 'MISSING_IN_ERP'
    | 'DUPLICATE_IN_ERP'
    | 'SELF_TRANSFER_IGNORED';
  statementLine?: StatementExtractedLine;
  existingItem?: ErpExistingBillItem;
  suggestedAction:
    | 'NONE'
    | 'UPDATE_AMOUNT'
    | 'CREATE_ITEM'
    | 'DEFER_TO_NEXT_CYCLE'
    | 'IGNORE_SELF_TRANSFER';
  deltaRp: number;
}

export interface StatementDiffResult {
  statementTotalRp: number;
  reportedStatementTotalRp?: number;
  mathVarianceRp: number;
  mathVerified: boolean;
  overlapRemovedCount: number;
  selfTransferIgnoredCount: number;
  erpCurrentTotalRp: number;
  netDeltaRp: number;
  postApplyTotalRp: number;
  matchedCount: number;
  diffCount: number;
  missingCount: number;
  duplicateCount: number;
  entries: StatementDiffEntry[];
}

function normalizeDiffLabelTs(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function tokenOverlapScoreTs(a: string, b: string): number {
  const na = normalizeDiffLabelTs(a);
  const nb = normalizeDiffLabelTs(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1.0;
  if (na.includes(nb) || nb.includes(na)) return 0.85;
  const setA = new Set(na.split(' ').filter((t) => t.length >= 2));
  const setB = new Set(nb.split(' ').filter((t) => t.length >= 2));
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  const union = new Set<string>([...setA, ...setB]);
  for (const k of setA) {
    if (setB.has(k)) inter++;
  }
  return inter / union.size;
}

const GENERIC_BANK_STUBS = new Set<string>([
  'transaksi debit',
  'trsf e banking db',
  'trsf e banking',
  'byr e banking db',
  'byr e banking',
  'bi fast',
  'qris',
  'debit',
  'transfer',
  'pembayaran',
]);

function countNormWords(norm: string): number {
  return norm ? norm.split(' ').filter(Boolean).length : 0;
}

function pickRicherCroppedOverlapTs(normA: string, normB: string): 0 | 1 | 2 {
  const isGenA = GENERIC_BANK_STUBS.has(normA);
  const isGenB = GENERIC_BANK_STUBS.has(normB);
  if (isGenA && isGenB) return 0;
  if (
    normA.length >= 4 &&
    !isGenB &&
    normB.includes(normA) &&
    (isGenA || countNormWords(normA) < countNormWords(normB))
  ) {
    return 2;
  }
  if (
    normB.length >= 4 &&
    !isGenA &&
    normA.includes(normB) &&
    (isGenB || countNormWords(normB) < countNormWords(normA))
  ) {
    return 1;
  }
  return 0;
}

export function dedupeExtractedLinesTs(lines: StatementExtractedLine[]): {
  deduped: StatementExtractedLine[];
  removed: number;
} {
  const seen = new Set<string>();
  const pass1: StatementExtractedLine[] = [];
  let removed = 0;
  for (const ln of lines) {
    const key = `${ln.dateIso}|${normalizeDiffLabelTs(ln.label)}|${Math.trunc(ln.amountRp || 0)}`;
    if (seen.has(key)) {
      removed++;
      continue;
    }
    seen.add(key);
    pass1.push(ln);
  }

  const deduped: StatementExtractedLine[] = [];
  const norms: string[] = [];
  for (const ln of pass1) {
    const norm = normalizeDiffLabelTs(ln.label);
    const amt = Math.trunc(ln.amountRp || 0);
    let merged = false;
    for (let i = 0; i < deduped.length; i++) {
      if (deduped[i].dateIso !== ln.dateIso || Math.trunc(deduped[i].amountRp || 0) !== amt) {
        continue;
      }
      const decision = pickRicherCroppedOverlapTs(norms[i], norm);
      if (decision === 2) {
        deduped[i] = ln;
        norms[i] = norm;
        removed++;
        merged = true;
        break;
      }
      if (decision === 1) {
        removed++;
        merged = true;
        break;
      }
    }
    if (!merged) {
      deduped.push(ln);
      norms.push(norm);
    }
  }
  return { deduped, removed };
}

function isSelfTransferLabelTs(label: string): boolean {
  const norm = normalizeDiffLabelTs(label);
  if (!norm) return false;
  const keywords = [
    'rekening sendiri',
    'pindah dana',
    'transfer ke saku',
    'pindah ke pocket',
    'topup rdpu',
    'bibit',
    'bareksa',
    'tabungan sendiri',
    'self transfer',
    'pembayaran kartu kredit',
    'bayar kartu kredit',
    'bayar spaylater',
    'pembayaran spaylater',
    'bayar spinjam',
    'pembayaran spinjam',
    'topup shopeepay',
    'top up shopeepay',
    'topup e money',
    'top up e money',
    'topup emoney',
    'top up emoney',
    'blu by bca',
    'transfer antar rekening',
  ];
  return keywords.some((kw) => norm.includes(kw));
}

export function diffStatementItemsTs(req: StatementDiffRequest): StatementDiffResult {
  const { deduped: dedupedLines, removed: overlapRemovedCount } = dedupeExtractedLinesTs(
    req.statementLines ?? [],
  );
  const existing = req.existingItems ?? [];
  const usedExisting = new Array<boolean>(existing.length).fill(false);
  let statementTotalRp = 0;
  let erpCurrentTotalRp = 0;
  let postApplyTotalRp = 0;

  for (const e of existing) {
    if (e.isActive) erpCurrentTotalRp += Math.trunc(e.amountRp || 0);
  }

  const entries: StatementDiffEntry[] = [];
  let matchedCount = 0;
  let diffCount = 0;
  let missingCount = 0;
  let duplicateCount = 0;
  let selfTransferIgnoredCount = 0;

  const isBank = String(req.instrument || '').trim().toUpperCase() === 'BANK_ACCOUNT';

  for (const stmt of dedupedLines) {
    if (isBank && isSelfTransferLabelTs(stmt.label)) {
      selfTransferIgnoredCount++;
      entries.push({
        status: 'SELF_TRANSFER_IGNORED',
        statementLine: { ...stmt },
        suggestedAction: 'IGNORE_SELF_TRANSFER',
        deltaRp: 0,
      });
      continue;
    }

    const stmtAmt = Math.trunc(stmt.amountRp || 0);
    statementTotalRp += stmtAmt;
    let bestIdx = -1;
    let bestScore = 0;
    let bestAmtGap = Number.MAX_SAFE_INTEGER;

    for (let j = 0; j < existing.length; j++) {
      const ex = existing[j];
      if (usedExisting[j] || !ex.isActive) continue;
      const score = tokenOverlapScoreTs(stmt.label, ex.label);
      if (score < 0.45) continue;
      const amtGap = Math.abs(stmtAmt - Math.trunc(ex.amountRp || 0));
      if (score > bestScore || (Math.abs(score - bestScore) < 1e-6 && amtGap < bestAmtGap)) {
        bestScore = score;
        bestAmtGap = amtGap;
        bestIdx = j;
      }
    }

    postApplyTotalRp += stmtAmt;
    if (bestIdx >= 0) {
      usedExisting[bestIdx] = true;
      const ex = existing[bestIdx];
      const delta = stmtAmt - Math.trunc(ex.amountRp || 0);
      if (Math.abs(delta) <= 10) {
        matchedCount++;
        entries.push({
          status: 'MATCHED',
          statementLine: { ...stmt },
          existingItem: { ...ex },
          suggestedAction: 'NONE',
          deltaRp: 0,
        });
      } else {
        diffCount++;
        entries.push({
          status: 'AMOUNT_DIFF',
          statementLine: { ...stmt },
          existingItem: { ...ex },
          suggestedAction: 'UPDATE_AMOUNT',
          deltaRp: delta,
        });
      }
    } else {
      missingCount++;
      entries.push({
        status: 'MISSING_IN_ERP',
        statementLine: { ...stmt },
        suggestedAction: 'CREATE_ITEM',
        deltaRp: stmtAmt,
      });
    }
  }

  for (let j = 0; j < existing.length; j++) {
    const ex = existing[j];
    if (!usedExisting[j] && ex.isActive) {
      duplicateCount++;
      entries.push({
        status: 'DUPLICATE_IN_ERP',
        existingItem: { ...ex },
        suggestedAction: 'DEFER_TO_NEXT_CYCLE',
        deltaRp: -Math.trunc(ex.amountRp || 0),
      });
    }
  }

  const reported = Math.trunc(req.reportedStatementTotalRp || 0);
  const mathVarianceRp = reported > 0 ? statementTotalRp - reported : 0;
  const mathVerified = reported > 0 && Math.abs(mathVarianceRp) <= 10;

  return {
    statementTotalRp,
    ...(reported > 0 ? { reportedStatementTotalRp: reported } : {}),
    mathVarianceRp,
    mathVerified,
    overlapRemovedCount,
    selfTransferIgnoredCount,
    erpCurrentTotalRp,
    netDeltaRp: statementTotalRp - erpCurrentTotalRp,
    postApplyTotalRp,
    matchedCount,
    diffCount,
    missingCount,
    duplicateCount,
    entries,
  };
}

// ───────────────────────────────────────────────────────────────────────────
// Engine: Ledger Zero-Drift Doctor Audit (parity with internal/doctor/doctor.go)
// ───────────────────────────────────────────────────────────────────────────

export interface DoctorLineItemInput {
  id: number;
  month: number;
  year: number;
  category: string;
  amount: number;
}

export interface DoctorBulkBillInput {
  month: number;
  year: number;
  paylaterAmount: number;
  personalDebtAmount: number;
  creditCardAmount: number;
  totalAmount: number;
}

export interface DoctorSnapshotBalanceInput {
  month: number;
  year: number;
  finalTotalIncome: number;
  totalDeductions: number;
  fixedEssentials: number;
  dailyOperationalTarget?: number;
  actualDailyOperational: number;
  bufferPocket: number;
  actualSavings: number;
  selfReward: number;
  deficitUncovered: number;
  manualDeductions: number;
  expectedBulkDebt: number;
  isManualOverride?: boolean;
}

export interface DoctorAuditRequest {
  lineItems: DoctorLineItemInput[];
  bulkBills: DoctorBulkBillInput[];
  snapshots: DoctorSnapshotBalanceInput[];
}

export interface DoctorPeriodDriftFinding {
  month: number;
  year: number;
  subLedgerDrift: number;
  deductionDrift: number;
  waterfallDrift: number;
  message: string;
}

export interface DoctorAuditResult {
  isHealthy: boolean;
  totalSubLedgerDrift: number;
  totalDeductionDrift: number;
  totalWaterfallDrift: number;
  findings: DoctorPeriodDriftFinding[];
}

export function runDoctorAuditTs(req: DoctorAuditRequest): DoctorAuditResult {
  const plSums = new Map<string, number>();
  const pdSums = new Map<string, number>();

  for (const li of req.lineItems || []) {
    const k = `${li.year}-${li.month}`;
    const amt = Math.trunc(li.amount || 0);
    if (li.category === 'PAYLATER') {
      plSums.set(k, (plSums.get(k) ?? 0) + amt);
    } else if (li.category === 'PERSONAL_DEBT' || li.category === 'P1_VAULT_REFUND') {
      pdSums.set(k, (pdSums.get(k) ?? 0) + amt);
    }
  }

  const findings: DoctorPeriodDriftFinding[] = [];
  let totalSub = 0;
  let totalDed = 0;
  let totalWat = 0;

  for (const b of req.bulkBills || []) {
    const k = `${b.year}-${b.month}`;
    if (plSums.has(k) && plSums.get(k)! !== b.paylaterAmount) {
      const d = Math.abs(b.paylaterAmount - plSums.get(k)!);
      totalSub += d;
      findings.push({
        month: b.month,
        year: b.year,
        subLedgerDrift: d,
        deductionDrift: 0,
        waterfallDrift: 0,
        message: `${b.month}/${b.year} PayLater bulk=${b.paylaterAmount} != lineItems=${plSums.get(k)}`,
      });
    }
    if (pdSums.has(k) && pdSums.get(k)! !== b.personalDebtAmount) {
      const d = Math.abs(b.personalDebtAmount - pdSums.get(k)!);
      totalSub += d;
      findings.push({
        month: b.month,
        year: b.year,
        subLedgerDrift: d,
        deductionDrift: 0,
        waterfallDrift: 0,
        message: `${b.month}/${b.year} PersonalDebt bulk=${b.personalDebtAmount} != lineItems=${pdSums.get(k)}`,
      });
    }
  }

  for (const s of req.snapshots || []) {
    const expectedDed = (s.manualDeductions || 0) + (s.expectedBulkDebt || 0);
    const dedDrift = Math.abs((s.totalDeductions || 0) - expectedDed);

    let watDrift = 0;
    if (s.isManualOverride) {
      watDrift = 0;
    } else if ((s.deficitUncovered || 0) === 0) {
      const allocated =
        (s.totalDeductions || 0) +
        (s.fixedEssentials || 0) +
        (s.bufferPocket || 0) +
        (s.actualDailyOperational || 0) +
        (s.actualSavings || 0) +
        (s.selfReward || 0);
      watDrift = Math.abs((s.finalTotalIncome || 0) - allocated);
    } else {
      let eq1Drift = 0;
      let eq2Drift = 0;
      if ((s.finalTotalIncome || 0) >= (s.totalDeductions || 0) + (s.fixedEssentials || 0)) {
        const remAfterDaily =
          (s.finalTotalIncome || 0) -
          (s.totalDeductions || 0) -
          (s.fixedEssentials || 0) -
          (s.actualDailyOperational || 0);
        let fundedBuffer = 0;
        if (remAfterDaily > 0) {
          fundedBuffer = Math.min(remAfterDaily, s.bufferPocket || 0);
        }
        const cashAllocated =
          (s.totalDeductions || 0) +
          (s.fixedEssentials || 0) +
          fundedBuffer +
          (s.actualDailyOperational || 0) +
          (s.actualSavings || 0) +
          (s.selfReward || 0);
        eq1Drift = Math.abs((s.finalTotalIncome || 0) - cashAllocated);
      }
      if ((s.dailyOperationalTarget || 0) > 0) {
        const plannedNeed =
          (s.totalDeductions || 0) +
          (s.fixedEssentials || 0) +
          (s.bufferPocket || 0) +
          (s.dailyOperationalTarget || 0) +
          (s.actualSavings || 0) +
          (s.selfReward || 0);
        eq2Drift = Math.abs((s.finalTotalIncome || 0) + (s.deficitUncovered || 0) - plannedNeed);
      }
      watDrift = Math.max(eq1Drift, eq2Drift);
    }

    totalDed += dedDrift;
    totalWat += watDrift;
    if (dedDrift > 0 || watDrift > 0) {
      findings.push({
        month: s.month,
        year: s.year,
        subLedgerDrift: 0,
        deductionDrift: dedDrift,
        waterfallDrift: watDrift,
        message: `${s.month}/${s.year} deductionDrift=${dedDrift} waterfallDrift=${watDrift}`,
      });
    }
  }

  return {
    isHealthy: totalSub === 0 && totalDed === 0 && totalWat === 0,
    totalSubLedgerDrift: totalSub,
    totalDeductionDrift: totalDed,
    totalWaterfallDrift: totalWat,
    findings,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Engine 16: Deterministic Notification & Cron Alert Evaluator (Go Parity)
// ─────────────────────────────────────────────────────────────────────────────

export interface UnpaidObligationInput {
  id: number;
  title: string;
  category: string;
  merchantOrPlatform: string;
  month: number;
  year: number;
  dueDateIso: string;
  monthlyAmount: number;
  isSettled: boolean;
}

export interface KillSwitchNotifierInput {
  id: number;
  label: string;
  promoLabel: string;
  promoEndDateIso: string;
  postPromoNormalAmount: number;
  providerCancelConfirmed: boolean;
}

export interface WeeklyPaceNotifierInput {
  includeDigest: boolean;
  isoWeek: string;
  status: string;
  safeToSpendTodayRp: number;
  remainingLivingPoolRp: number;
  daysRemaining: number;
  upcoming7DaysRp: number;
  netSavingsRatePct: number;
}

export interface NotifierRequest {
  userId: number;
  referenceDateIso: string;
  locale: 'EN' | 'ID' | 'ZH' | string;
  dueLeadDays: number[];
  creditStatementDay: number;
  creditDueDay: number;
  paylaterCutoffDay: number;
  paylaterDueDay: number;
  killSwitchLeadDays: number;
  availableCashRp: number;
  unpaidLineItems: UnpaidObligationInput[];
  killSwitchCards: KillSwitchNotifierInput[];
  weeklyPace?: WeeklyPaceNotifierInput;
}

export interface NotificationCandidate {
  dedupeKey: string;
  type:
    | 'BILL_DUE_REMINDER'
    | 'BILL_OVERDUE'
    | 'CUTOFF_ALERT'
    | 'KILL_SWITCH_ALERT'
    | 'WEEKLY_PACE_DIGEST';
  severity: 'INFO' | 'CAUTION' | 'URGENCY';
  title: string;
  body: string;
  actionPayload: Record<string, any>;
}

export interface NotifierResult {
  candidates: NotificationCandidate[];
  upcomingCount: number;
  overdueCount: number;
  totalUpcomingRp: number;
  cashSufficient: boolean;
  cashGapRp: number;
}

function parseUtcDateOnly(iso: string): Date | null {
  const s = String(iso || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

function formatUtcDateOnly(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function daysLeftForDom(refDate: Date, targetDay: number): number {
  if (targetDay < 1 || targetDay > 28) return -1;
  let candidate = new Date(
    Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth(), targetDay),
  );
  if (refDate.getUTCDate() > targetDay) {
    candidate = new Date(
      Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth() + 1, targetDay),
    );
  }
  return Math.round((candidate.getTime() - refDate.getTime()) / 86400000);
}

export function evaluateNotificationsTs(req: NotifierRequest): NotifierResult {
  const candidates: NotificationCandidate[] = [];
  const rawLoc = String(req.locale || 'EN').trim().toUpperCase();
  const loc: 'EN' | 'ID' | 'ZH' =
    rawLoc === 'ID' ? 'ID' : rawLoc === 'ZH' ? 'ZH' : 'EN';

  const now = new Date();
  const refDate =
    parseUtcDateOnly(req.referenceDateIso) ??
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const refIso = formatUtcDateOnly(refDate);

  const leadDays = req.dueLeadDays?.length ? req.dueLeadDays : [3, 1, 0];
  const maxLead = Math.max(3, ...leadDays);
  const ksLead = req.killSwitchLeadDays > 0 ? req.killSwitchLeadDays : 14;

  let upcomingCount = 0;
  let overdueCount = 0;
  let totalDueRp = 0;

  for (const item of req.unpaidLineItems || []) {
    if (item.isSettled) continue;
    const amt = goRound(item.monthlyAmount || 0);
    if (amt <= 0) continue;
    const dueDate = parseUtcDateOnly(item.dueDateIso);
    if (!dueDate) continue;
    const daysRemaining = Math.round(
      (dueDate.getTime() - refDate.getTime()) / 86400000,
    );
    const dueIso = formatUtcDateOnly(dueDate);
    const rpFmt = `Rp ${formatRpId(amt)}`;

    if (daysRemaining < 0 && daysRemaining >= -30) {
      overdueCount++;
      totalDueRp += amt;
      const lateDays = -daysRemaining;
      const title =
        loc === 'ID'
          ? `Tagihan lewat jatuh tempo (${lateDays} hari): ${item.title}`
          : loc === 'ZH'
            ? `账单已逾期 (${lateDays} 天): ${item.title}`
            : `Overdue bill (${lateDays}d late): ${item.title}`;
      const body =
        loc === 'ID'
          ? `${item.merchantOrPlatform} sebesar ${rpFmt} jatuh tempo pada ${dueIso}. Segera lunasi atau geser ke siklus berikutnya.`
          : loc === 'ZH'
            ? `${item.merchantOrPlatform} 账单 ${rpFmt} 原定到期日为 ${dueIso}。请标记已付或顺延至下一周期。`
            : `${item.merchantOrPlatform} obligation of ${rpFmt} was due on ${dueIso}. Mark paid if settled or defer to next cycle.`;
      candidates.push({
        dedupeKey: `BILL_OVERDUE:${item.id}:${item.year}-${String(item.month).padStart(2, '0')}`,
        type: 'BILL_OVERDUE',
        severity: 'URGENCY',
        title,
        body,
        actionPayload: {
          kind: 'LIABILITY_LINE_ITEM',
          lineItemId: item.id,
          month: item.month,
          year: item.year,
          amountRp: amt,
          category: item.category,
          title: item.title,
          dueDateIso: dueIso,
          deepLink: `/credit?month=${item.month}&year=${item.year}`,
        },
      });
      continue;
    }

    if (daysRemaining >= 0 && daysRemaining <= maxLead) {
      upcomingCount++;
      totalDueRp += amt;
      const severity: 'URGENCY' | 'CAUTION' =
        daysRemaining <= 1 ? 'URGENCY' : 'CAUTION';
      const title =
        loc === 'ID'
          ? daysRemaining === 0
            ? `Jatuh tempo hari ini: ${item.title}`
            : `Jatuh tempo H-${daysRemaining}: ${item.title}`
          : loc === 'ZH'
            ? daysRemaining === 0
              ? `今日到期: ${item.title}`
              : `${daysRemaining} 天后到期: ${item.title}`
            : daysRemaining === 0
              ? `Due today: ${item.title}`
              : `Due in ${daysRemaining} day(s): ${item.title}`;
      const body =
        loc === 'ID'
          ? `Tagihan ${item.merchantOrPlatform} sebesar ${rpFmt} (batas ${dueIso}). Klik Tandai Lunas jika sudah dibayar.`
          : loc === 'ZH'
            ? `${item.merchantOrPlatform} 账单金额 ${rpFmt}（到期日 ${dueIso}）。如已付款可直接标记已付。`
            : `${item.merchantOrPlatform} bill for ${rpFmt} is due on ${dueIso}. Mark paid if already settled.`;
      candidates.push({
        dedupeKey: `BILL_DUE:${item.id}:${dueIso}:H-${daysRemaining}`,
        type: 'BILL_DUE_REMINDER',
        severity,
        title,
        body,
        actionPayload: {
          kind: 'LIABILITY_LINE_ITEM',
          lineItemId: item.id,
          month: item.month,
          year: item.year,
          amountRp: amt,
          category: item.category,
          title: item.title,
          dueDateIso: dueIso,
          daysRemaining,
          deepLink: `/credit?month=${item.month}&year=${item.year}`,
        },
      });
    }
  }

  const plCutoff = req.paylaterCutoffDay > 0 ? req.paylaterCutoffDay : 15;
  const plDays = daysLeftForDom(refDate, plCutoff);
  if (plDays >= 0 && plDays <= 2) {
    const title =
      loc === 'ID'
        ? `Jendela cutoff PayLater dalam ${plDays} hari (tgl ${plCutoff})`
        : loc === 'ZH'
          ? `PayLater 账单截断日还有 ${plDays} 天（${plCutoff}日）`
          : `PayLater cutoff window in ${plDays} day(s) (day ${plCutoff})`;
    const body =
      loc === 'ID'
        ? 'Pembelian baru setelah tanggal cutoff otomatis masuk ke siklus tagihan bulan berikutnya.'
        : loc === 'ZH'
          ? '截断日之后的新增消费将自动计入下一付款周期。'
          : "New charges after the cutoff day roll into next month's liability cycle.";
    candidates.push({
      dedupeKey: `CUTOFF:PAYLATER:${refIso.slice(0, 7)}`,
      type: 'CUTOFF_ALERT',
      severity: 'CAUTION',
      title,
      body,
      actionPayload: { kind: 'CUTOFF', deepLink: '/credit?sub=simulator' },
    });
  }

  const ccDays = daysLeftForDom(refDate, req.creditStatementDay || 0);
  if (ccDays >= 0 && ccDays <= 2) {
    const title =
      loc === 'ID'
        ? `Cetak tagihan kartu kredit dalam ${ccDays} hari (tgl ${req.creditStatementDay})`
        : loc === 'ZH'
          ? `信用卡账单日还有 ${ccDays} 天（${req.creditStatementDay}日）`
          : `Credit card statement cutoff in ${ccDays} day(s) (day ${req.creditStatementDay})`;
    const body =
      loc === 'ID'
        ? 'Periksa total cicilan dan langganan sebelum statement dicetak.'
        : loc === 'ZH'
          ? '请在出账前核对本期分期与循环订阅金额。'
          : 'Review active installments and subscriptions before statement generation.';
    candidates.push({
      dedupeKey: `CUTOFF:CREDIT_CARD:${refIso.slice(0, 7)}`,
      type: 'CUTOFF_ALERT',
      severity: 'CAUTION',
      title,
      body,
      actionPayload: { kind: 'CUTOFF', deepLink: '/credit' },
    });
  }

  for (const ks of req.killSwitchCards || []) {
    if (ks.providerCancelConfirmed) continue;
    const endDate = parseUtcDateOnly(ks.promoEndDateIso);
    if (!endDate) continue;
    const daysLeft = Math.round(
      (endDate.getTime() - refDate.getTime()) / 86400000,
    );
    if (daysLeft < 0 || daysLeft > ksLead) continue;
    const endIso = formatUtcDateOnly(endDate);
    const normalFmt = `Rp ${formatRpId(ks.postPromoNormalAmount || 0)}`;
    candidates.push({
      dedupeKey: `KILL_SWITCH:${ks.id}:${endIso}`,
      type: 'KILL_SWITCH_ALERT',
      severity: daysLeft <= 3 ? 'URGENCY' : 'CAUTION',
      title:
        loc === 'ID'
          ? `Kill-Switch ${daysLeft} hari lagi: ${ks.label}`
          : loc === 'ZH'
            ? `订阅止损倒计时 ${daysLeft} 天: ${ks.label}`
            : `Kill-Switch in ${daysLeft} day(s): ${ks.label}`,
      body:
        loc === 'ID'
          ? `Masa promo berakhir ${endIso}. Batalkan sebelum perpanjangan otomatis tarif normal ${normalFmt}/bln.`
          : loc === 'ZH'
            ? `优惠期将于 ${endIso} 结束，未取消将按 ${normalFmt}/月 自动续费。`
            : `Promo ends ${endIso}. Cancel before auto-renewal at ${normalFmt}/mo.`,
      actionPayload: {
        kind: 'KILL_SWITCH',
        cardId: ks.id,
        deepLink: '/preferences?tab=notifications',
      },
    });
  }

  if (req.weeklyPace?.includeDigest) {
    const wp = req.weeklyPace;
    const sev: 'INFO' | 'CAUTION' | 'URGENCY' =
      wp.status === 'CAUTION'
        ? 'CAUTION'
        : wp.status === 'BURNING_FAST' || wp.status === 'DEFICIT'
          ? 'URGENCY'
          : 'INFO';
    const safeFmt = `Rp ${formatRpId(goRound(wp.safeToSpendTodayRp))}`;
    const poolFmt = `Rp ${formatRpId(goRound(wp.remainingLivingPoolRp))}`;
    const upFmt = `Rp ${formatRpId(goRound(wp.upcoming7DaysRp))}`;
    const rateStr = wp.netSavingsRatePct.toFixed(1);
    candidates.push({
      dedupeKey: `WEEKLY_PACE:${wp.isoWeek}`,
      type: 'WEEKLY_PACE_DIGEST',
      severity: sev,
      title:
        loc === 'ID'
          ? `Ringkasan Mingguan (${wp.isoWeek}): Batas Aman ${safeFmt}/hari`
          : loc === 'ZH'
            ? `每周消费节奏简报 (${wp.isoWeek}): 今日安全额度 ${safeFmt}/天`
            : `Weekly Pace Digest (${wp.isoWeek}): Safe-to-Spend ${safeFmt}/day`,
      body:
        loc === 'ID'
          ? `Sisa pool harian ${poolFmt} untuk ${wp.daysRemaining} hari ke depan. Tagihan 7 hari mendatang: ${upFmt}. Rasio tabungan: ${rateStr}%.`
          : loc === 'ZH'
            ? `剩余 ${wp.daysRemaining} 天可用预算 ${poolFmt}，未来7天待付账单 ${upFmt}，净储蓄率 ${rateStr}%。`
            : `Remaining living pool ${poolFmt} across ${wp.daysRemaining} days left. Bills due in 7d: ${upFmt}. Net savings rate: ${rateStr}%.`,
      actionPayload: { kind: 'WEEKLY_DIGEST', deepLink: '/reports' },
    });
  }

  const avail = goRound(req.availableCashRp || 0);
  const cashSufficient = avail >= totalDueRp;
  const cashGapRp = cashSufficient ? 0 : totalDueRp - avail;

  return {
    candidates,
    upcomingCount,
    overdueCount,
    totalUpcomingRp: totalDueRp,
    cashSufficient,
    cashGapRp,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Engine 17: Smart Merchant Auto-Categorization Rules Engine (Go Parity)
// ─────────────────────────────────────────────────────────────────────────────

export interface TransactionRuleInput {
  id: number;
  name: string;
  pattern: string;
  matchField: 'LABEL' | 'MERCHANT' | 'ANY' | string;
  targetType: 'EXPENSE' | 'INCOME' | 'ROUTINE_BILL' | 'CREDIT_CARD' | 'PAYLATER' | string;
  targetCategory: string;
  targetBucketKey?: string | null;
  fixedEssentialCategory?: string | null;
  markRecurring: boolean;
  priority: number;
  isActive: boolean;
}

export interface RuleEvalItem {
  refId: string;
  label: string;
  merchant?: string;
}

export interface RulesMatchRequest {
  rules: TransactionRuleInput[];
  items: RuleEvalItem[];
}

export interface RuleEvalMatch {
  refId: string;
  matched: boolean;
  ruleId?: number;
  ruleName?: string;
  targetType?: string;
  targetCategory?: string;
  targetBucketKey?: string;
  fixedEssentialCategory?: string;
  markRecurring: boolean;
}

export interface RulesMatchResult {
  matches: RuleEvalMatch[];
}

function rulePatternMatches(pattern: string, haystack: string): boolean {
  if (!pattern.trim() || !haystack.trim()) return false;
  const parts = pattern.split('|');
  let hasPositive = false;
  let positiveMatched = false;

  for (const rawTok of parts) {
    const tok = rawTok.toLowerCase().trim();
    if (!tok) continue;
    if (tok.startsWith('!')) {
      const excluded = tok.slice(1).trim();
      if (excluded && haystack.includes(excluded)) return false;
      continue;
    }
    hasPositive = true;
    if (haystack.includes(tok)) {
      positiveMatched = true;
    }
  }
  return hasPositive && positiveMatched;
}

export function matchTransactionRulesTs(req: RulesMatchRequest): RulesMatchResult {
  const active = (req.rules || [])
    .filter((r) => r.isActive && String(r.pattern || '').trim().length > 0)
    .sort((a, b) => (a.priority !== b.priority ? a.priority - b.priority : a.id - b.id));

  const matches: RuleEvalMatch[] = [];
  for (const item of req.items || []) {
    const lbl = String(item.label || '').toLowerCase().trim();
    const merch = String(item.merchant || '').toLowerCase().trim();
    const combined = `${lbl} ${merch}`.trim();

    let res: RuleEvalMatch = { refId: item.refId, matched: false, markRecurring: false };
    for (const rule of active) {
      const mf = String(rule.matchField || 'ANY').toUpperCase().trim();
      const haystack = mf === 'LABEL' ? lbl : mf === 'MERCHANT' ? merch : combined;
      if (rulePatternMatches(rule.pattern, haystack)) {
        res = {
          refId: item.refId,
          matched: true,
          ruleId: rule.id,
          ruleName: rule.name,
          targetType: rule.targetType,
          targetCategory: rule.targetCategory,
          ...(rule.targetBucketKey ? { targetBucketKey: rule.targetBucketKey } : {}),
          ...(rule.fixedEssentialCategory
            ? { fixedEssentialCategory: rule.fixedEssentialCategory }
            : {}),
          markRecurring: Boolean(rule.markRecurring),
        };
        break;
      }
    }
    matches.push(res);
  }
  return { matches };
}

// ─────────────────────────────────────────────────────────────────────────────
// Engine 18: Goal Target Backsolver (Parity with internal/backsolver/backsolver.go)
// ─────────────────────────────────────────────────────────────────────────────

export interface GoalBacksolveRequest {
  targetAmountRp: number;
  currentSavedRp: number;
  targetMonths: number;
  monthlyNetIncomeRp: number;
  monthlyFixedObligationsRp: number;
  currentMonthlyLivingRp: number;
  monthlyBaselineSavingsRp: number;
  expectedAnnualYieldPct: number;
  minSafeDailyLivingRp: number;
}

export interface GoalMonthlyPoint {
  monthIndex: number;
  baselineBalanceRp: number;
  requiredBalanceRp: number;
  targetRp: number;
}

export interface GoalBacksolveResult {
  targetAmountRp: number;
  currentSavedRp: number;
  targetMonths: number;
  requiredMonthlySavingsRp: number;
  monthlyGapRp: number;
  recommendedDailyLivingCapRp: number;
  currentDailyLivingRp: number;
  dailyCutNeededRp: number;
  feasibleBySpendingAlone: boolean;
  extraMonthlyIncomeNeededRp: number;
  baselineMonthsToTarget: number;
  points: GoalMonthlyPoint[];
}

function simulateGoalBalanceTs(
  initialRp: number,
  monthlyAdd: number,
  monthlyRate: number,
  months: number,
): number {
  let bal = initialRp;
  for (let m = 0; m < months; m++) {
    bal = bal * (1 + monthlyRate) + monthlyAdd;
  }
  return bal;
}

export function solveGoalTargetTs(req: GoalBacksolveRequest): GoalBacksolveResult {
  let months = Math.trunc(req.targetMonths || 1);
  if (months < 1) months = 1;
  if (months > 120) months = 120;

  const target = Math.max(0, Math.trunc(req.targetAmountRp || 0));
  const current = Math.max(0, Math.trunc(req.currentSavedRp || 0));

  let yieldPct = Number(req.expectedAnnualYieldPct || 0);
  if (yieldPct < 0) yieldPct = 0;
  if (yieldPct > 60) yieldPct = 60;
  const monthlyRate = yieldPct / 100.0 / 12.0;

  let minDaily = Math.trunc(req.minSafeDailyLivingRp || 0);
  if (minDaily <= 0) minDaily = 50000;
  const minMonthlyLiving = minDaily * 30;

  let requiredMonthly = 0;
  if (simulateGoalBalanceTs(current, 0, monthlyRate, months) >= target) {
    requiredMonthly = 0;
  } else {
    let lo = 0;
    let hi = Math.max(1000000, target - current);
    for (let i = 0; i < 64; i++) {
      const mid = (lo + hi) * 0.5;
      if (simulateGoalBalanceTs(current, mid, monthlyRate, months) >= target) {
        hi = mid;
      } else {
        lo = mid;
      }
    }
    requiredMonthly = hi;
  }

  const reqMonthlyRp = goRound(requiredMonthly);
  const baselineSavings = Math.max(0, Math.trunc(req.monthlyBaselineSavingsRp || 0));
  const monthlyGapRp = Math.max(0, reqMonthlyRp - baselineSavings);

  const maxDisposableBeforeLiving = Math.max(
    0,
    Math.trunc(req.monthlyNetIncomeRp || 0) - Math.trunc(req.monthlyFixedObligationsRp || 0),
  );
  const maxPossibleSavings = Math.max(0, maxDisposableBeforeLiving - minMonthlyLiving);
  const feasibleBySpendingAlone = reqMonthlyRp <= maxPossibleSavings;
  const extraMonthlyIncomeNeededRp = feasibleBySpendingAlone ? 0 : reqMonthlyRp - maxPossibleSavings;

  const targetMonthlyLiving = Math.max(
    minMonthlyLiving,
    Math.trunc(req.currentMonthlyLivingRp || 0) - monthlyGapRp,
  );
  const recommendedDailyLivingCapRp = Math.max(minDaily, goRound(targetMonthlyLiving / 30.0));
  const currentDailyLivingRp = goRound(Math.trunc(req.currentMonthlyLivingRp || 0) / 30.0);
  const dailyCutNeededRp = Math.max(0, currentDailyLivingRp - recommendedDailyLivingCapRp);

  let baselineMonthsToTarget = -1;
  if (current >= target) {
    baselineMonthsToTarget = 0;
  } else if (baselineSavings > 0 || (current > 0 && monthlyRate > 0)) {
    let sim = current;
    for (let m = 1; m <= 360; m++) {
      sim = sim * (1 + monthlyRate) + baselineSavings;
      if (sim >= target) {
        baselineMonthsToTarget = m;
        break;
      }
    }
  }

  const points: GoalMonthlyPoint[] = [];
  let baseBal = current;
  let reqBal = current;
  for (let m = 1; m <= months; m++) {
    baseBal = baseBal * (1 + monthlyRate) + baselineSavings;
    reqBal = reqBal * (1 + monthlyRate) + reqMonthlyRp;
    points.push({
      monthIndex: m,
      baselineBalanceRp: goRound(baseBal),
      requiredBalanceRp: goRound(reqBal),
      targetRp: target,
    });
  }

  return {
    targetAmountRp: target,
    currentSavedRp: current,
    targetMonths: months,
    requiredMonthlySavingsRp: reqMonthlyRp,
    monthlyGapRp,
    recommendedDailyLivingCapRp,
    currentDailyLivingRp,
    dailyCutNeededRp,
    feasibleBySpendingAlone,
    extraMonthlyIncomeNeededRp,
    baselineMonthsToTarget,
    points,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Engine 19: Multi-Currency Portfolio & Annualized Return (Go Parity)
// ─────────────────────────────────────────────────────────────────────────────

export interface PortfolioTxInput {
  type: 'BUY' | 'SELL' | 'DIVIDEND' | 'COUPON' | string;
  txDateIso: string;
  amountIdr: number;
  feeIdr?: number;
}

export interface PortfolioHoldingInput {
  id: number;
  name: string;
  assetClass: string;
  currencyCode: string;
  fxRateToIdr: number;
  costBasisRp: number;
  currentValueRp: number;
  targetWeightPct: number;
  acquiredDateIso?: string;
  transactions?: PortfolioTxInput[];
}

export interface PortfolioAnalyzeRequest {
  asOfDateIso: string;
  plannedTopUpRp: number;
  holdings: PortfolioHoldingInput[];
}

export interface HoldingMetric {
  holdingId: number;
  name: string;
  assetClass: string;
  currencyCode: string;
  currentValueRp: number;
  costBasisRp: number;
  gainRp: number;
  simpleReturnPct: number;
  annualizedReturnPct: number;
  actualWeightPct: number;
  targetWeightPct: number;
  driftPct: number;
}

export interface TopUpSuggestion {
  holdingId: number;
  name: string;
  suggestedTopUpRp: number;
  postTopUpWeightPct: number;
}

export interface PortfolioAnalyzeResult {
  totalValueRp: number;
  totalCostBasisRp: number;
  totalGainRp: number;
  overallAnnualizedReturnPct: number;
  holdings: HoldingMetric[];
  topUpSuggestions: TopUpSuggestion[];
}

function parsePortfolioDays(iso: string | undefined, fallbackDays: number): number {
  const dt = parseUtcDateOnly(iso || '');
  return dt ? dt.getTime() / 86400000 : fallbackDays;
}

function xirrPctTs(
  flows: Array<{ days: number; amount: number }>,
  fallbackSimplePct: number,
): number {
  if (flows.length < 2) return round2(fallbackSimplePct);
  let minD = flows[0].days;
  let maxD = flows[0].days;
  let hasPos = false;
  let hasNeg = false;
  for (const f of flows) {
    if (f.days < minD) minD = f.days;
    if (f.days > maxD) maxD = f.days;
    if (f.amount > 0) hasPos = true;
    if (f.amount < 0) hasNeg = true;
  }
  if (!hasPos || !hasNeg || maxD - minD < 30.0) {
    return round2(fallbackSimplePct);
  }
  const npv = (rate: number): number => {
    const base = 1.0 + rate;
    if (base <= 1e-6) return Number.NaN;
    let sum = 0;
    for (const f of flows) {
      const yr = (f.days - minD) / 365.0;
      sum += f.amount / Math.pow(base, yr);
    }
    return sum;
  };
  let lo = -0.95;
  let hi = 5.0;
  let fLo = npv(lo);
  const fHi = npv(hi);
  if (Number.isNaN(fLo) || Number.isNaN(fHi) || fLo * fHi > 0) {
    return round2(fallbackSimplePct);
  }
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) * 0.5;
    const fMid = npv(mid);
    if (Number.isNaN(fMid)) break;
    if (Math.abs(fMid) < 1e-4) {
      lo = mid;
      hi = mid;
      break;
    }
    if (fLo * fMid <= 0) {
      hi = mid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  let rate = ((lo + hi) * 0.5) * 100.0;
  if (rate > 500) rate = 500;
  if (rate < -95) rate = -95;
  return round2(rate);
}

export function analyzePortfolioTs(req: PortfolioAnalyzeRequest): PortfolioAnalyzeResult {
  const defaultDays = Date.UTC(2026, 10, 29) / 86400000;
  const asOfDays = parsePortfolioDays(req.asOfDateIso, defaultDays);

  let totalValueRp = 0;
  let totalCostBasisRp = 0;
  const allFlows: Array<{ days: number; amount: number }> = [];
  const holdings: HoldingMetric[] = [];

  for (const h of req.holdings || []) {
    const val = Math.trunc(h.currentValueRp || 0);
    const cost = Math.trunc(h.costBasisRp || 0);
    totalValueRp += val;
    totalCostBasisRp += cost;

    const simplePct = cost > 0 ? ((val - cost) / cost) * 100.0 : 0.0;
    const flows: Array<{ days: number; amount: number }> = [];
    const txs = h.transactions ?? [];
    if (txs.length > 0) {
      for (const tx of txs) {
        const d = parsePortfolioDays(tx.txDateIso, asOfDays);
        const amt = Math.trunc(tx.amountIdr || 0);
        const fee = Math.trunc(tx.feeIdr || 0);
        const kind = String(tx.type || '').trim().toUpperCase();
        if (kind === 'BUY') {
          const cf = { days: d, amount: -(amt + fee) };
          flows.push(cf);
          allFlows.push(cf);
        } else if (kind === 'SELL' || kind === 'DIVIDEND' || kind === 'COUPON') {
          const cf = { days: d, amount: amt - fee };
          flows.push(cf);
          allFlows.push(cf);
        }
      }
    } else if (cost > 0 && String(h.acquiredDateIso || '').trim() !== '') {
      const acqD = parsePortfolioDays(h.acquiredDateIso, asOfDays);
      const cf = { days: acqD, amount: -cost };
      flows.push(cf);
      allFlows.push(cf);
    }

    if (val > 0) {
      flows.push({ days: asOfDays, amount: val });
    }

    holdings.push({
      holdingId: h.id,
      name: h.name,
      assetClass: h.assetClass,
      currencyCode: h.currencyCode,
      currentValueRp: val,
      costBasisRp: cost,
      gainRp: val - cost,
      simpleReturnPct: round2(simplePct),
      annualizedReturnPct: xirrPctTs(flows, simplePct),
      actualWeightPct: 0,
      targetWeightPct: round2(h.targetWeightPct || 0),
      driftPct: 0,
    });
  }

  if (totalValueRp > 0) {
    allFlows.push({ days: asOfDays, amount: totalValueRp });
  }
  const overallSimple =
    totalCostBasisRp > 0 ? ((totalValueRp - totalCostBasisRp) / totalCostBasisRp) * 100.0 : 0.0;
  const overallAnnualizedReturnPct = xirrPctTs(allFlows, overallSimple);

  let totalTarget = 0;
  for (const m of holdings) {
    m.actualWeightPct = totalValueRp > 0 ? round2((m.currentValueRp / totalValueRp) * 100.0) : 0;
    m.driftPct = round2(m.actualWeightPct - m.targetWeightPct);
    if (m.targetWeightPct > 0) totalTarget += m.targetWeightPct;
  }

  const topUpSuggestions: TopUpSuggestion[] = [];
  const planned = Math.max(0, Math.trunc(req.plannedTopUpRp || 0));
  if (holdings.length > 0) {
    const postTotal = totalValueRp + planned;
    const deficits: number[] = [];
    let totalDeficit = 0;
    for (const m of holdings) {
      let normTarget = m.targetWeightPct;
      if (totalTarget <= 0) {
        normTarget = 100.0 / holdings.length;
      } else if (Math.abs(totalTarget - 100.0) > 1e-3) {
        normTarget = (m.targetWeightPct / totalTarget) * 100.0;
      }
      const desired = postTotal * (normTarget / 100.0);
      const def = Math.max(0, desired - m.currentValueRp);
      deficits.push(def);
      totalDeficit += def;
    }

    const allocated = new Array<number>(holdings.length).fill(0);
    let allocatedSum = 0;
    if (planned > 0 && totalDeficit > 0) {
      const rems: Array<{ idx: number; frac: number }> = [];
      for (let i = 0; i < holdings.length; i++) {
        const exact = planned * (deficits[i] / totalDeficit);
        const fl = Math.floor(exact);
        allocated[i] = fl;
        allocatedSum += fl;
        rems.push({ idx: i, frac: exact - fl });
      }
      let rem = planned - allocatedSum;
      rems.sort((a, b) => b.frac - a.frac);
      for (let k = 0; k < rems.length && rem > 0; k++) {
        allocated[rems[k].idx]++;
        rem--;
      }
    }

    for (let i = 0; i < holdings.length; i++) {
      const m = holdings[i];
      topUpSuggestions.push({
        holdingId: m.holdingId,
        name: m.name,
        suggestedTopUpRp: allocated[i],
        postTopUpWeightPct:
          postTotal > 0 ? round2(((m.currentValueRp + allocated[i]) / postTotal) * 100.0) : 0,
      });
    }
  }

  return {
    totalValueRp,
    totalCostBasisRp,
    totalGainRp: totalValueRp - totalCostBasisRp,
    overallAnnualizedReturnPct,
    holdings,
    topUpSuggestions,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Engine 20: Annual PPh 21 & TER Tax Estimator (Parity with internal/tax/tax.go)
// ─────────────────────────────────────────────────────────────────────────────

export interface TaxEstimateRequest {
  year: number;
  ptkpCode: string;
  workMode: 'EMPLOYEE' | 'FREELANCE' | 'BOTH' | string;
  hasNpwp: boolean;
  monthlyGrossEmployeeRp: number[];
  annualEmployeeWithheldRp?: number;
  annualEmployeePensionRp?: number;
  annualFreelanceGrossRp?: number;
  freelanceUseNorma?: boolean;
  freelanceNormaPct?: number;
  freelanceWithheldRp?: number;
}

export interface TaxMonthlyRow {
  month: number;
  grossRp: number;
  terRatePct: number;
  estimatedTerTaxRp: number;
}

export interface TaxEstimateResult {
  year: number;
  ptkpCode: string;
  ptkpRp: number;
  terCategory: string;
  workMode: string;
  annualGrossRp: number;
  jobExpenseDeductionRp: number;
  taxableIncomeRp: number;
  annualTaxDueRp: number;
  estimatedWithheldRp: number;
  yearEndDeltaRp: number;
  status: 'SETTLED' | 'UNDERPAID' | 'OVERPAID' | string;
  recommendedMonthlyReserveRp: number;
  monthlyBreakdown: TaxMonthlyRow[];
}

const TER_CAT_A_TS: Array<[number, number]> = [
  [5400000, 0], [5650000, 0.25], [5950000, 0.5], [6300000, 0.75], [6750000, 1.0],
  [7500000, 1.25], [8550000, 1.5], [9650000, 1.75], [10050000, 2.0], [10350000, 2.25],
  [10700000, 2.5], [11050000, 3.0], [11600000, 3.5], [12500000, 4.0], [13750000, 5.0],
  [15100000, 6.0], [16950000, 7.0], [19750000, 8.0], [24150000, 9.0], [26450000, 10.0],
  [28000000, 11.0], [30050000, 12.0], [32400000, 13.0], [35400000, 14.0], [39100000, 15.0],
  [43850000, 16.0], [47800000, 17.0], [51400000, 18.0], [56300000, 19.0], [62200000, 20.0],
  [68600000, 21.0], [77500000, 22.0], [89000000, 23.0], [103000000, 24.0], [125000000, 25.0],
  [157000000, 26.0], [206000000, 27.0], [337000000, 28.0], [454000000, 29.0], [550000000, 30.0],
  [695000000, 31.0], [910000000, 32.0], [1400000000, 33.0], [Number.MAX_SAFE_INTEGER, 34.0],
];

const TER_CAT_B_TS: Array<[number, number]> = [
  [6200000, 0], [6500000, 0.25], [6850000, 0.5], [7300000, 0.75], [9200000, 1.0],
  [10750000, 1.5], [11250000, 2.0], [11600000, 2.5], [12600000, 3.0], [13600000, 4.0],
  [14950000, 5.0], [16400000, 6.0], [18450000, 7.0], [21850000, 8.0], [26000000, 9.0],
  [27700000, 10.0], [29350000, 11.0], [31450000, 12.0], [33950000, 13.0], [37100000, 14.0],
  [41100000, 15.0], [45800000, 16.0], [49500000, 17.0], [53800000, 18.0], [58500000, 19.0],
  [64000000, 20.0], [71000000, 21.0], [80000000, 22.0], [93000000, 23.0], [109000000, 24.0],
  [129000000, 25.0], [163000000, 26.0], [211000000, 27.0], [374000000, 28.0], [459000000, 29.0],
  [555000000, 30.0], [704000000, 31.0], [957000000, 32.0], [1405000000, 33.0], [Number.MAX_SAFE_INTEGER, 34.0],
];

const TER_CAT_C_TS: Array<[number, number]> = [
  [6600000, 0], [6950000, 0.25], [7350000, 0.5], [7800000, 0.75], [8850000, 1.0],
  [9800000, 1.25], [10950000, 1.5], [11200000, 1.75], [12050000, 2.0], [12950000, 3.0],
  [14150000, 4.0], [15550000, 5.0], [17050000, 6.0], [19500000, 7.0], [22700000, 8.0],
  [26600000, 9.0], [28100000, 10.0], [30100000, 11.0], [32600000, 12.0], [35400000, 13.0],
  [38900000, 14.0], [43000000, 15.0], [47400000, 16.0], [51200000, 17.0], [55800000, 18.0],
  [60400000, 19.0], [66700000, 20.0], [74500000, 21.0], [83200000, 22.0], [95600000, 23.0],
  [110000000, 24.0], [134000000, 25.0], [169000000, 26.0], [221000000, 27.0], [390000000, 28.0],
  [463000000, 29.0], [561000000, 30.0], [709000000, 31.0], [965000000, 32.0], [1419000000, 33.0],
  [Number.MAX_SAFE_INTEGER, 34.0],
];

function resolvePtkpTs(code: string): [string, number, string] {
  const norm = String(code || '').trim().toUpperCase();
  if (norm === 'TK/1') return ['TK/1', 58500000, 'A'];
  if (norm === 'K/0') return ['K/0', 58500000, 'A'];
  if (norm === 'TK/2') return ['TK/2', 63000000, 'B'];
  if (norm === 'K/1') return ['K/1', 63000000, 'B'];
  if (norm === 'TK/3') return ['TK/3', 67500000, 'B'];
  if (norm === 'K/2') return ['K/2', 67500000, 'B'];
  if (norm === 'K/3') return ['K/3', 72000000, 'C'];
  return ['TK/0', 54000000, 'A'];
}

function lookupTerRateTs(cat: string, grossRp: number): number {
  if (grossRp <= 0) return 0;
  const table = cat === 'B' ? TER_CAT_B_TS : cat === 'C' ? TER_CAT_C_TS : TER_CAT_A_TS;
  for (const [maxRp, rate] of table) {
    if (grossRp <= maxRp) return rate;
  }
  return 34.0;
}

function calcPasal17TaxTs(pkpRp: number): number {
  if (pkpRp <= 0) return 0;
  let rem = pkpRp;
  let tax = 0;
  const apply = (capAmt: number, rate: number) => {
    if (rem <= 0) return;
    const slice = capAmt > 0 && rem > capAmt ? capAmt : rem;
    tax += slice * rate;
    rem -= slice;
  };
  apply(60000000, 0.05);
  apply(190000000, 0.15);
  apply(250000000, 0.25);
  apply(4500000000, 0.30);
  apply(0, 0.35);
  return goRound(tax);
}

export function estimateAnnualTaxTs(req: TaxEstimateRequest): TaxEstimateResult {
  const [ptkpCode, ptkpRp, terCategory] = resolvePtkpTs(req.ptkpCode);
  const rawMode = String(req.workMode || '').trim().toUpperCase();
  const workMode = rawMode === 'FREELANCE' || rawMode === 'BOTH' ? rawMode : 'EMPLOYEE';

  const empMonthly = new Array<number>(12).fill(0);
  let annualEmpGross = 0;
  let activeMonths = 0;
  for (let i = 0; i < 12; i++) {
    const val = Math.trunc(req.monthlyGrossEmployeeRp?.[i] || 0);
    if (val > 0) {
      empMonthly[i] = val;
      annualEmpGross += val;
      activeMonths++;
    }
  }

  let estimatedEmpTerJanNov = 0;
  const monthlyBreakdown: TaxMonthlyRow[] = [];
  for (let m = 0; m < 12; m++) {
    const g = empMonthly[m];
    const rate = lookupTerRateTs(terCategory, g);
    const terAmt = goRound(g * (rate / 100.0));
    if (m < 11) estimatedEmpTerJanNov += terAmt;
    monthlyBreakdown.push({
      month: m + 1,
      grossRp: g,
      terRatePct: rate,
      estimatedTerTaxRp: terAmt,
    });
  }

  let jobExpenseDeductionRp = 0;
  let empPkp = 0;
  let annualEmpTax = 0;
  const pension = Math.max(0, Math.trunc(req.annualEmployeePensionRp || 0));
  if (workMode === 'EMPLOYEE' || workMode === 'BOTH') {
    const rawJobExp = goRound(annualEmpGross * 0.05);
    const maxJobExp = Math.min(6000000, activeMonths * 500000);
    jobExpenseDeductionRp = Math.min(rawJobExp, maxJobExp);
    const netEmp = Math.max(0, annualEmpGross - jobExpenseDeductionRp - pension);
    if (workMode === 'EMPLOYEE') {
      empPkp = Math.floor(Math.max(0, netEmp - ptkpRp) / 1000) * 1000;
      annualEmpTax = calcPasal17TaxTs(empPkp);
      if (!req.hasNpwp && annualEmpTax > 0) {
        annualEmpTax = goRound(annualEmpTax * 1.2);
      }
    }
  }

  const freelanceGross = Math.max(0, Math.trunc(req.annualFreelanceGrossRp || 0));
  const empWithheldOverride = Math.trunc(req.annualEmployeeWithheldRp || 0);
  const freelanceWithheld = Math.trunc(req.freelanceWithheldRp || 0);

  let annualGrossRp = 0;
  let taxableIncomeRp = 0;
  let annualTaxDueRp = 0;
  let estimatedWithheldRp = 0;

  if (workMode === 'EMPLOYEE') {
    annualGrossRp = annualEmpGross;
    taxableIncomeRp = empPkp;
    annualTaxDueRp = annualEmpTax;
    estimatedWithheldRp =
      empWithheldOverride > 0 ? empWithheldOverride : estimatedEmpTerJanNov;
  } else if (workMode === 'FREELANCE') {
    annualGrossRp = freelanceGross;
    if (req.freelanceUseNorma) {
      const normaPct =
        req.freelanceNormaPct && req.freelanceNormaPct > 0 && req.freelanceNormaPct <= 100
          ? req.freelanceNormaPct
          : 50.0;
      const netFree = goRound(freelanceGross * (normaPct / 100.0));
      taxableIncomeRp = Math.floor(Math.max(0, netFree - ptkpRp) / 1000) * 1000;
    } else {
      taxableIncomeRp = Math.floor(goRound(freelanceGross * 0.5) / 1000) * 1000;
    }
    annualTaxDueRp = calcPasal17TaxTs(taxableIncomeRp);
    if (!req.hasNpwp && annualTaxDueRp > 0) {
      annualTaxDueRp = goRound(annualTaxDueRp * 1.2);
    }
    estimatedWithheldRp = freelanceWithheld;
  } else {
    annualGrossRp = annualEmpGross + freelanceGross;
    const normaPct =
      req.freelanceUseNorma &&
      req.freelanceNormaPct &&
      req.freelanceNormaPct > 0 &&
      req.freelanceNormaPct <= 100
        ? req.freelanceNormaPct
        : 50.0;
    const netEmp = Math.max(0, annualEmpGross - jobExpenseDeductionRp - pension);
    const netFree = goRound(freelanceGross * (normaPct / 100.0));
    taxableIncomeRp = Math.floor(Math.max(0, netEmp + netFree - ptkpRp) / 1000) * 1000;
    annualTaxDueRp = calcPasal17TaxTs(taxableIncomeRp);
    if (!req.hasNpwp && annualTaxDueRp > 0) {
      annualTaxDueRp = goRound(annualTaxDueRp * 1.2);
    }
    estimatedWithheldRp =
      (empWithheldOverride > 0 ? empWithheldOverride : estimatedEmpTerJanNov) + freelanceWithheld;
  }

  const yearEndDeltaRp = annualTaxDueRp - estimatedWithheldRp;
  let status: 'SETTLED' | 'UNDERPAID' | 'OVERPAID' = 'SETTLED';
  let recommendedMonthlyReserveRp = 0;
  if (yearEndDeltaRp > 1000) {
    status = 'UNDERPAID';
    recommendedMonthlyReserveRp = goRound(yearEndDeltaRp / 12.0);
  } else if (yearEndDeltaRp < -1000) {
    status = 'OVERPAID';
  }

  return {
    year: req.year,
    ptkpCode,
    ptkpRp,
    terCategory,
    workMode,
    annualGrossRp,
    jobExpenseDeductionRp,
    taxableIncomeRp,
    annualTaxDueRp,
    estimatedWithheldRp,
    yearEndDeltaRp,
    status,
    recommendedMonthlyReserveRp,
    monthlyBreakdown,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Engine 21: Group Split-Bill Minimal Transfers (Parity with internal/splitsolve)
// ─────────────────────────────────────────────────────────────────────────────

export interface GroupExpenseItem {
  paidBy: string;
  amountRp: number;
  participants: string[];
}

export interface SplitSimplifyRequest {
  expenses: GroupExpenseItem[];
}

export interface PersonNetBalance {
  person: string;
  netBalanceRp: number;
}

export interface MinimalTransfer {
  from: string;
  to: string;
  amountRp: number;
}

export interface SplitSimplifyResult {
  balances: PersonNetBalance[];
  transfers: MinimalTransfer[];
}

export function simplifyGroupDebtsTs(req: SplitSimplifyRequest): SplitSimplifyResult {
  const netMap = new Map<string, number>();
  for (const exp of req.expenses || []) {
    const payer = String(exp.paidBy || '').trim();
    const amt = Math.trunc(exp.amountRp || 0);
    if (!payer || amt <= 0 || !Array.isArray(exp.participants) || exp.participants.length === 0) {
      continue;
    }
    const validParts = exp.participants.map((p) => String(p || '').trim()).filter(Boolean);
    const n = validParts.length;
    if (n === 0) continue;
    netMap.set(payer, (netMap.get(payer) ?? 0) + amt);
    const baseShare = Math.trunc(amt / n);
    const rem = amt % n;
    for (let idx = 0; idx < n; idx++) {
      const share = baseShare + (idx < rem ? 1 : 0);
      const p = validParts[idx];
      netMap.set(p, (netMap.get(p) ?? 0) - share);
    }
  }

  const names = Array.from(netMap.keys()).sort();
  const balances: PersonNetBalance[] = [];
  const creditors: Array<{ name: string; amt: number }> = [];
  const debtors: Array<{ name: string; amt: number }> = [];

  for (const name of names) {
    const bal = netMap.get(name) ?? 0;
    balances.push({ person: name, netBalanceRp: bal });
    if (bal > 0) creditors.push({ name, amt: bal });
    else if (bal < 0) debtors.push({ name, amt: -bal });
  }

  creditors.sort((a, b) => (a.amt === b.amt ? a.name.localeCompare(b.name) : b.amt - a.amt));
  debtors.sort((a, b) => (a.amt === b.amt ? a.name.localeCompare(b.name) : b.amt - a.amt));

  const transfers: MinimalTransfer[] = [];
  let ci = 0;
  let di = 0;
  while (ci < creditors.length && di < debtors.length) {
    const pay = Math.min(creditors[ci].amt, debtors[di].amt);
    if (pay > 0) {
      transfers.push({
        from: debtors[di].name,
        to: creditors[ci].name,
        amountRp: pay,
      });
    }
    creditors[ci].amt -= pay;
    debtors[di].amt -= pay;
    if (creditors[ci].amt === 0) ci++;
    if (debtors[di].amt === 0) di++;
  }

  return { balances, transfers };
}

export * from './formula-dsl';
