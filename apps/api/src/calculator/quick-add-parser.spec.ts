import { parseQuickAddLine } from './quick-add-parser';

describe('Quick-Add 1-Line Deterministic Parser (TDD RED->GREEN)', () => {
  it('parses Indonesian slang amounts (rb/k/jt), PayLater/CC/Cash instruments, and piutang', () => {
    const p1 = parseQuickAddLine('kopi kenangan 34rb paylater');
    expect(p1.valid).toBe(true);
    expect(p1.kind).toBe('EXPENSE');
    expect(p1.amountRp).toBe(34000);
    expect(p1.paymentMethod).toBe('PAYLATER');
    expect(p1.label.toLowerCase()).toContain('kopi kenangan');

    const p2 = parseQuickAddLine('makan siang 35k cash');
    expect(p2.valid).toBe(true);
    expect(p2.kind).toBe('EXPENSE');
    expect(p2.amountRp).toBe(35000);
    expect(p2.paymentMethod).toBe('CASH');

    const p3 = parseQuickAddLine('netflix 1.5jt cc 3x');
    expect(p3.valid).toBe(true);
    expect(p3.kind).toBe('EXPENSE');
    expect(p3.amountRp).toBe(1500000);
    expect(p3.paymentMethod).toBe('CC');
    expect(p3.tenorMonths).toBe(3);

    const p4 = parseQuickAddLine('talangin andi 50rb piutang');
    expect(p4.valid).toBe(true);
    expect(p4.kind).toBe('RECEIVABLE');
    expect(p4.amountRp).toBe(50000);
    expect(p4.counterparty.toLowerCase()).toContain('andi');
  });

  it('rejects empty or zero-amount lines cleanly without crashing', () => {
    const invalid = parseQuickAddLine('just random words');
    expect(invalid.valid).toBe(false);
    expect(invalid.amountRp).toBe(0);
  });

  it('parses INCOME / refund lines, relative dates (kemarin/yesterday/tgl 15), and routine categories', () => {
    const inc = parseQuickAddLine('+bonus project desain 500rb', '2026-11-29');
    expect(inc.valid).toBe(true);
    expect(inc.kind).toBe('INCOME');
    expect(inc.amountRp).toBe(500000);
    expect(inc.dateIso).toBe('2026-11-29');

    const yest = parseQuickAddLine('topup krl commuter 50rb kemarin', '2026-11-29');
    expect(yest.valid).toBe(true);
    expect(yest.kind).toBe('EXPENSE');
    expect(yest.dateIso).toBe('2026-11-28');
    expect(yest.fixedEssentialCategory).toBe('TRANSPORT');

    const net = parseQuickAddLine('indihome 125rb tgl 15 cash', '2026-11-29');
    expect(net.valid).toBe(true);
    expect(net.dateIso).toBe('2026-11-15');
    expect(net.fixedEssentialCategory).toBe('INTERNET');
  });
});
