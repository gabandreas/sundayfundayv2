import {
  calculateCardDueAmountForMonth,
  calculateCardInstallmentProgress,
  evaluateObligationSettlement,
  hasManualPaidMarker,
  setManualPaidMarker,
  setManualUnpaidMarker,
  setReservedMarker,
  stripAllSettlementMarkers,
} from './credit.utils';

describe('credit.utils calculator', () => {
  describe('evaluateObligationSettlement (Consumption & Bill-Maturity Month = Period M)', () => {
    it('evaluates obligation due date directly in periodMonth/periodYear (dueMonth === periodMonth)', () => {
      const novBill = evaluateObligationSettlement({
        periodMonth: 11,
        periodYear: 2026,
        dueDay: 25,
        dbIsSettled: false,
        now: new Date('2026-11-22T03:00:00.000Z'),
      });
      expect(novBill.dueMonth).toBe(11);
      expect(novBill.dueYear).toBe(2026);
      expect(novBill.dueDateIso).toBe('2026-11-25');
      expect(novBill.isPastDueDate).toBe(false);

      const decBill = evaluateObligationSettlement({
        periodMonth: 12,
        periodYear: 2026,
        dueDay: 11,
        dbIsSettled: false,
        now: new Date('2026-11-22T03:00:00.000Z'),
      });
      expect(decBill.dueMonth).toBe(12);
      expect(decBill.dueYear).toBe(2026);
      expect(decBill.dueDateIso).toBe('2026-12-11');
    });

    it('supports scoped [MANUAL_PAID:YYYY-M] for early credit card settlement without affecting future cycles', () => {
      const tagged = setManualPaidMarker('Permata 12x installment', true, '2026-12');
      expect(tagged).toBe('Permata 12x installment [MANUAL_PAID:2026-12]');
      expect(hasManualPaidMarker(tagged, '2026-12')).toBe(true);
      expect(hasManualPaidMarker(tagged, '2027-1')).toBe(false);

      const decEval = evaluateObligationSettlement({
        periodMonth: 12,
        periodYear: 2026,
        dueDay: 11,
        dbIsSettled: false,
        notes: tagged,
        periodScope: '2026-12',
        now: new Date('2026-11-28T05:00:00.000Z'),
      });
      expect(decEval.isSettled).toBe(true);
      expect(decEval.isAutoSettled).toBe(false);

      const janEval = evaluateObligationSettlement({
        periodMonth: 1,
        periodYear: 2027,
        dueDay: 11,
        dbIsSettled: false,
        notes: tagged,
        periodScope: '2027-1',
        now: new Date('2026-11-28T05:00:00.000Z'),
      });
      expect(janEval.isSettled).toBe(false);
      expect(janEval.isAutoSettled).toBe(false);
    });

    it('preserves markers from other periods when toggling a different periodScope', () => {
      let notes = setManualPaidMarker('Original note', true, '2026-12');
      notes = setReservedMarker(notes, true, '2027-1');
      expect(hasManualPaidMarker(notes, '2026-12')).toBe(true);
      expect(notes).toContain('[RESERVED:2027-1]');

      notes = setManualPaidMarker(notes, false, '2027-1');
      expect(hasManualPaidMarker(notes, '2026-12')).toBe(true);

      const withUnpaid = setManualUnpaidMarker(notes, true, '2026-12');
      const unpaidEval = evaluateObligationSettlement({
        periodMonth: 12,
        periodYear: 2026,
        dueDay: 11,
        dbIsSettled: false,
        notes: withUnpaid,
        periodScope: '2026-12',
        now: new Date('2026-11-28T05:00:00.000Z'),
      });
      expect(unpaidEval.isSettled).toBe(false);

      const rePaid = setManualPaidMarker(withUnpaid, true, '2026-12');
      expect(rePaid).not.toContain('[MANUAL_UNPAID:2026-12]');
      expect(hasManualPaidMarker(rePaid, '2026-12')).toBe(true);
      expect(stripAllSettlementMarkers(rePaid)).toBe('Original note');
    });
  });

  describe('calculateCardDueAmountForMonth with RECURRING endedAtMonth/endedAtYear', () => {
    it('bills RECURRING charges from start month up through endedAtMonth/endedAtYear inclusive, and 0 afterward', () => {
      const recurringCard = {
        amount: 186000,
        chargeType: 'RECURRING',
        billingMonth: 7,
        billingYear: 2026,
        endedAtMonth: 10,
        endedAtYear: 2026,
        status: 'ACTIVE',
      };

      expect(calculateCardDueAmountForMonth(recurringCard, 6, 2026)).toBe(0);
      expect(calculateCardDueAmountForMonth(recurringCard, 7, 2026)).toBe(186000);
      expect(calculateCardDueAmountForMonth(recurringCard, 9, 2026)).toBe(186000);
      expect(calculateCardDueAmountForMonth(recurringCard, 10, 2026)).toBe(186000);
      expect(calculateCardDueAmountForMonth(recurringCard, 11, 2026)).toBe(0);
      expect(calculateCardDueAmountForMonth(recurringCard, 1, 2027)).toBe(0);
    });
  });

  describe('calculateCardInstallmentProgress', () => {
    it('computes dynamic slice index, badgeLabel ("2/12"), and remaining principal for active INSTALLMENT charges', () => {
      const installmentCard = {
        amount: 500000,
        totalAmount: 6000000,
        monthlyAmount: 500000,
        chargeType: 'INSTALLMENT',
        tenor: 12,
        billingMonth: 9,
        billingYear: 2026,
        status: 'ACTIVE',
      };

      const progressOct = calculateCardInstallmentProgress(
        installmentCard,
        10,
        2026,
      );
      expect(progressOct.isInstallment).toBe(true);
      expect(progressOct.currentSliceIndex).toBe(2);
      expect(progressOct.totalTenor).toBe(12);
      expect(progressOct.badgeLabel).toBe('2/12');
      expect(progressOct.remainingSlicesIncludingTarget).toBe(11);
      expect(progressOct.remainingPrincipalIncludingTarget).toBe(5500000);
      expect(progressOct.remainingPrincipalAfterTarget).toBe(5000000);
      expect(progressOct.canSettleEarly).toBe(true);
    });

    it('returns lump-sum remaining principal in the settlement month and 0 afterward when status is SETTLED with endedAtMonth/endedAtYear', () => {
      const settledCard = {
        amount: 500000,
        totalAmount: 6000000,
        monthlyAmount: 500000,
        chargeType: 'INSTALLMENT',
        tenor: 12,
        billingMonth: 9,
        billingYear: 2026,
        endedAtMonth: 10,
        endedAtYear: 2026,
        status: 'SETTLED',
      };

      expect(calculateCardDueAmountForMonth(settledCard, 9, 2026)).toBe(500000);
      expect(calculateCardDueAmountForMonth(settledCard, 10, 2026)).toBe(5500000);
      expect(calculateCardDueAmountForMonth(settledCard, 11, 2026)).toBe(0);
      const progress = calculateCardInstallmentProgress(settledCard, 10, 2026);
      expect(progress.remainingPrincipalIncludingTarget).toBe(0);
      expect(progress.canSettleEarly).toBe(false);
      expect(progress.badgeLabel).toBe('12/12 (Settled)');
    });
  });
});
