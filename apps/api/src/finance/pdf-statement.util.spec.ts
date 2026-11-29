import { BadRequestException } from '@nestjs/common';
import { extractLinesFromPdfBuffer, parsePdfStatementLines } from './pdf-statement.util';

// Minimal valid unencrypted single-page PDF with two text lines
function buildMinimalPdf(lines: string[]): Buffer {
  const ops = lines
    .map((line, idx) => `BT /F1 11 Tf 40 ${720 - idx * 18} Td (${line.replace(/[()\\]/g, '')}) Tj ET`)
    .join('\n');
  const stream = Buffer.from(ops, 'utf8');
  const objs = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${stream.length} >>\nstream\n${ops}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (const o of objs) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += o;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return Buffer.from(pdf, 'utf8');
}

describe('pdf-statement.util (RAM-only PDF unlock & extraction)', () => {
  it('rejects non-PDF base64 payloads without %PDF- magic bytes', async () => {
    const fakeBase64 = Buffer.from('NOT A PDF FILE').toString('base64');
    await expect(extractLinesFromPdfBuffer(fakeBase64)).rejects.toThrow(BadRequestException);
  });

  it('extracts grouped lines from a valid PDF in RAM and parses statement debits', async () => {
    const pdfBuf = buildMinimalPdf([
      '10/11 KOPI KENANGAN JAKARTA 34.000',
      '12/11 GOOGLE ONE STORAGE 34.410',
      'PEMBAYARAN VIA M-BANKING 500.000 CR',
    ]);
    const extracted = await extractLinesFromPdfBuffer(pdfBuf.toString('base64'));
    expect(extracted.pageCount).toBe(1);
    expect(extracted.textLines.length).toBeGreaterThanOrEqual(3);

    const parsed = parsePdfStatementLines(extracted.textLines, 2026);
    expect(parsed.items.length).toBe(2);
    expect(parsed.items[0]).toMatchObject({
      dateIso: '2026-11-10',
      amountRp: 34000,
    });
    expect(parsed.items[1]).toMatchObject({
      dateIso: '2026-11-12',
      amountRp: 34410,
    });
  });

  it('rejects empty base64 payloads cleanly', async () => {
    await expect(extractLinesFromPdfBuffer('   ')).rejects.toThrow(BadRequestException);
  });

  it('parses two-date CC lines, EN/ID month names, trailing balances after DB, plain integers, installments, and compact credits', () => {
    const lines = [
      'TOTAL TAGIHAN BULAN INI Rp 985.500',
      '12/11 13/11 TOKO KOPI KENANGAN 48.000',
      '14 NOV 2026 NETFLIX SUBSCRIPTION 186.000',
      '15 Agu 26 GRABFOOD SATE 65.500',
      '18/11 QRIS KOPI KENANGAN 48,000.00 DB 1,250,000.00',
      '19/11 PARKIR MALL 15000',
      '20/11 CICILAN TOKOPEDIA 3/12 450.000',
      '21/11 REFUND CASHBACK 150.000CR',
      '22/11 PEMBAYARAN CREDIT -150.000',
      '23/11 KOREKSI TAGIHAN (150.000)',
    ];
    const parsed = parsePdfStatementLines(lines, 2026, 11);
    expect(parsed.reportedTotalRp).toBe(985500);
    expect(parsed.items.length).toBe(6);
    expect(parsed.items[0]).toMatchObject({
      dateIso: '2026-11-12',
      label: 'TOKO KOPI KENANGAN',
      amountRp: 48000,
    });
    expect(parsed.items[1]).toMatchObject({
      dateIso: '2026-11-14',
      label: 'NETFLIX SUBSCRIPTION',
      amountRp: 186000,
    });
    expect(parsed.items[2]).toMatchObject({
      dateIso: '2026-08-15',
      label: 'GRABFOOD SATE',
      amountRp: 65500,
    });
    expect(parsed.items[3]).toMatchObject({
      dateIso: '2026-11-18',
      label: 'QRIS KOPI KENANGAN',
      amountRp: 48000,
    });
    expect(parsed.items[4]).toMatchObject({
      dateIso: '2026-11-19',
      label: 'PARKIR MALL',
      amountRp: 15000,
    });
    expect(parsed.items[5]).toMatchObject({
      dateIso: '2026-11-20',
      chargeType: 'INSTALLMENT',
      currentSlice: 3,
      totalTenor: 12,
      amountRp: 450000,
    });
  });
});
