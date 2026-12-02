import {
  buildVisualStatementPrompt,
  mapExtractedStatementPayload,
  normalizeStatementAmountRp,
  normalizeStatementDateIso,
} from './statement-normalizer.util';

describe('statement-normalizer.util (Indonesian banking dates, BCA embedded tokens, amounts & prompts)', () => {
  describe('normalizeStatementDateIso — Indonesian & English month names + cross-year paycycle inference', () => {
    it.each([
      ['30 Nov', 12, 2026, '2026-11-30'],
      ['30 Nov 2026', 12, 2026, '2026-11-30'],
      ['Senin, 30 Nov 2026', 12, 2026, '2026-11-30'],
      ['01 Des', 12, 2026, '2026-12-01'],
      ['1 Des 2026', 12, 2026, '2026-12-01'],
      ['29 November', 12, 2026, '2026-11-29'],
      ['08 Agu 2026', 8, 2026, '2026-08-08'],
      ['15 Mei', 5, 2026, '2026-05-15'],
      ['10 Okt 2026', 10, 2026, '2026-10-10'],
      ['Nov 30, 2026', 12, 2026, '2026-11-30'],
      // Cross-year paycycle inferences
      ['29 Nov', 12, 2026, '2026-11-29'],
      ['28 Des', 1, 2027, '2026-12-28'],
      ['02 Jan', 12, 2026, '2027-01-02'],
    ])('parses %p for period %d/%d into %s', (raw, month, year, expected) => {
      expect(normalizeStatementDateIso(raw, month, year)).toBe(expected);
    });
  });

  describe('normalizeStatementDateIso — embedded BCA mutation date priority & non-date slash guards', () => {
    it('prioritizes explicit BCA mutation DD/MM token in label over missing/fallback/screenshot date', () => {
      expect(normalizeStatementDateIso('', 12, 2026, 'TRSF E-BANKING DB 29/11 WARUNG')).toBe('2026-11-29');
      expect(normalizeStatementDateIso('2026-12-01', 12, 2026, 'TRSF E-BANKING DB 29/11 WARUNG')).toBe('2026-11-29');
      expect(normalizeStatementDateIso('2026-11-30', 12, 2026, 'TRSF E-BANKING DB 29/11 WARUNG')).toBe('2026-11-29');
      expect(normalizeStatementDateIso('2026-11-30', 12, 2026, 'TRANSAKSI DEBIT 28/11 IDM INDOMARET')).toBe('2026-11-28');
      expect(normalizeStatementDateIso('2026-12-02', 12, 2026, 'QRIS 30/11 KOPI KENANGAN')).toBe('2026-11-30');
    });

    it('never misreads installment fractions or promo codes as dates', () => {
      expect(normalizeStatementDateIso('(1/3)', 12, 2026, 'Sendal Fipper (1/3)')).toBe('2026-12-01');
      expect(normalizeStatementDateIso('(2/12)', 1, 2027, 'Mizuno Monarcida (2/12)')).toBe('2027-01-01');
      expect(normalizeStatementDateIso('03-06/06', 12, 2026, 'Anthropic Claude (03-06/06)')).toBe('2026-12-01');
      expect(normalizeStatementDateIso('11.11', 12, 2026, '11.11 Promo Checkout (1/3)')).toBe('2026-12-01');
    });

    it('falls back safely on invalid calendar dates', () => {
      expect(normalizeStatementDateIso('2026-02-31', 2, 2026)).toBe('2026-02-01');
      expect(normalizeStatementDateIso('not-a-date', 12, 2026)).toBe('2026-12-01');
    });
  });

  describe('normalizeStatementAmountRp & mapExtractedStatementPayload', () => {
    it.each([
      ['Rp 556.400', 556400],
      ['Rp 45.000,00', 45000],
      ['-Rp 23.545,00', 23545],
      ['1.250.000', 1250000],
      ['45,000.00', 45000],
    ])('normalizes %p to integer Rupiah %d', (raw, expected) => {
      expect(normalizeStatementAmountRp(raw)).toBe(expected);
    });

    it('applies label-embedded BCA date priority inside mapExtractedStatementPayload', () => {
      const mapped = mapExtractedStatementPayload(
        {
          reportedTotalRp: 'Rp 73.000,00',
          items: [
            {
              dateIso: '2026-11-30',
              label: 'TRANSAKSI DEBIT 28/11 IDM INDOMARET',
              amountRp: 'Rp 45.000,00',
            },
            {
              dateIso: '29 Nov',
              label: 'QRIS KOPI KENANGAN',
              amountRp: '28.000',
            },
          ],
        },
        12,
        2026,
      );
      expect(mapped.reportedTotalRp).toBe(73000);
      expect(mapped.items[0].dateIso).toBe('2026-11-28');
      expect(mapped.items[1].dateIso).toBe('2026-11-29');
    });
  });

  describe('buildVisualStatementPrompt', () => {
    it('instructs Vision model to ignore phone clock/screenshot file date/filter range header, anchor each row to mutation/section date, and skip cropped edge rows', () => {
      const prompt = buildVisualStatementPrompt('BANK_ACCOUNT', 12, 2026);
      expect(prompt).toMatch(/phone status bar clock|device clock/i);
      expect(prompt).toMatch(/filter date range|filter header/i);
      expect(prompt).toMatch(/section date header|group date header/i);
      expect(prompt).toMatch(/half-cropped|partially cut-off|cropped/i);
    });
  });
});
