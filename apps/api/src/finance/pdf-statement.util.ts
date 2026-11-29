import { BadRequestException } from '@nestjs/common';
import type { StatementExtractedLine } from '../calculator/erp-engines';

export interface PdfExtractionResult {
  pageCount: number;
  textLines: string[];
}

async function loadPdfJsModule(): Promise<any> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const worker = require('pdfjs-dist/legacy/build/pdf.worker.js');
  if (!(globalThis as any).pdfjsWorker) {
    (globalThis as any).pdfjsWorker = worker;
  }
  return pdfjs;
}

export async function extractLinesFromPdfBuffer(
  pdfBase64Raw: string,
  pdfPassword?: string,
): Promise<PdfExtractionResult> {
  const cleaned = String(pdfBase64Raw || '')
    .trim()
    .replace(/^data:application\/pdf;base64,/i, '');
  if (!cleaned) {
    throw new BadRequestException('PDF payload is empty.');
  }

  const buf = Buffer.from(cleaned, 'base64');
  if (buf.length < 16 || buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
    buf.fill(0);
    throw new BadRequestException('Uploaded file is not a valid PDF document.');
  }
  if (buf.length > 8_500_000) {
    buf.fill(0);
    throw new BadRequestException('Uploaded PDF exceeds maximum allowed size (8 MB).');
  }

  const uint8 = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  let doc: any = null;
  try {
    const pdfjs: any = await loadPdfJsModule();
    const loadingTask = pdfjs.getDocument({
      data: uint8,
      password: pdfPassword || undefined,
      useSystemFonts: true,
      isEvalSupported: false,
      verbosity: 0,
    });
    doc = await loadingTask.promise;

    const textLines: string[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const rowsByY = new Map<number, Array<{ x: number; text: string }>>();
      for (const item of content.items ?? []) {
        const str = String((item as any).str || '').trim();
        if (!str) continue;
        const transform = Array.isArray((item as any).transform) ? (item as any).transform : [1, 0, 0, 1, 0, 0];
        const x = Math.round(Number(transform[4]) || 0);
        const yBucket = Math.round((Number(transform[5]) || 0) / 3) * 3;
        const arr = rowsByY.get(yBucket) ?? [];
        arr.push({ x, text: str });
        rowsByY.set(yBucket, arr);
      }
      const sortedYs = Array.from(rowsByY.keys()).sort((a, b) => b - a);
      for (const y of sortedYs) {
        const cols = rowsByY.get(y)!.sort((a, b) => a.x - b.x);
        const joined = cols
          .map((c) => c.text)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (joined) textLines.push(joined);
      }
    }

    return {
      pageCount: doc.numPages,
      textLines,
    };
  } catch (err: any) {
    if (err instanceof BadRequestException) throw err;
    const code = err?.code;
    if (err?.name === 'PasswordException') {
      if (code === 1) {
        throw new BadRequestException(
          'This PDF statement is password protected. Enter its password (e.g. DDMMYYYY) to unlock it in memory.',
        );
      }
      throw new BadRequestException('Incorrect PDF password. Please verify and try again.');
    }
    throw new BadRequestException(
      `Unable to read PDF statement in memory: ${String(err?.message || 'corrupted or unsupported PDF').slice(0, 140)}`,
    );
  } finally {
    if (doc && typeof doc.destroy === 'function') {
      await doc.destroy().catch(() => {});
    }
    uint8.fill(0);
    buf.fill(0);
  }
}

const PDF_MONTH_ABBR: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  mei: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  agu: 8,
  sep: 9,
  oct: 10,
  okt: 10,
  nov: 11,
  dec: 12,
  des: 12,
};

export function parsePdfStatementLines(
  textLines: string[],
  defaultYear: number = new Date().getFullYear(),
  defaultMonth?: number,
): { items: StatementExtractedLine[]; reportedTotalRp: number } {
  const items: StatementExtractedLine[] = [];
  let reportedTotalRp = 0;

  const parseAmountToken = (raw: string): number => {
    let clean = raw.replace(/^(?:rp|idr)\.?\s*/i, '').trim();
    if (/[.,]\d{2}$/.test(clean)) {
      clean = clean.slice(0, -3);
    }
    const digits = clean.replace(/[^\d]/g, '');
    return digits ? Number(digits) : 0;
  };

  for (const rawLine of textLines) {
    const line = String(rawLine || '')
      .replace(/^\uFEFF/, '')
      .trim();
    if (!line) continue;
    const upper = line.toUpperCase();

    // Detect reported header/footer bill total
    if (
      /(TOTAL\s+TAGIHAN|TAGIHAN\s+BULAN\s+INI|NEW\s+BALANCE|TOTAL\s+AMOUNT\s+DUE)/i.test(line)
    ) {
      const mTotal = line.match(/(?:Rp|IDR)?\s*([\d.,]{4,})/i);
      if (mTotal) {
        const val = parseAmountToken(mTotal[1]);
        if (val >= 1000) reportedTotalRp = val;
      }
      continue;
    }

    // Exclude payment credits, compact CR suffixes, negative/parenthesized credits, and summary headers
    if (
      /(?:\d\s*CR\b|\b(?:CR|KREDIT|PAYMENT\s+THANK\s+YOU|PEMBAYARAN\s+VIA|TAGIHAN\s+BULAN\s+LALU|SALDO\s+AWAL|SALDO\s+AKHIR|LIMIT\s+KREDIT|MINIMUM\s+PAYMENT|PEMBAYARAN\s+MINIMUM)\b|\(\s*\d[\d.,]*\s*\)\s*$|(?:^|\s)-\s*(?:Rp\.?\s*|IDR\s*)?\d[\d.,]*\s*$)/i.test(
        upper,
      )
    ) {
      continue;
    }

    // Extract leading date DD/MM(/YY|YYYY) or YYYY-MM-DD or DD MMM (YY|YYYY)
    let dateIso = defaultMonth
      ? `${defaultYear}-${String(defaultMonth).padStart(2, '0')}-01`
      : `${defaultYear}-01-01`;
    let body = line;

    const dmY = line.match(/^(\d{2})[/-](\d{2})(?:[/-](\d{2,4}))?\s+(.*)$/);
    const isoM = line.match(/^(\d{4}-\d{2}-\d{2})\s+(.*)$/);
    const dMonY = line.match(
      /^(\d{1,2})[-\s]+(jan|feb|mar|apr|may|mei|jun|jul|aug|agu|sep|oct|okt|nov|dec|des)(?:[-\s]+(20\d{2}|\d{2}))?\s+(.*)$/i,
    );
    if (isoM) {
      dateIso = isoM[1];
      body = isoM[2];
    } else if (dmY) {
      const dd = Number(dmY[1]);
      const mm = Number(dmY[2]);
      const yr = dmY[3]
        ? Number(dmY[3].length === 2 ? `20${dmY[3]}` : dmY[3])
        : defaultYear;
      if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
        dateIso = `${yr}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
        body = dmY[4];
      }
    } else if (dMonY) {
      const dd = Number(dMonY[1]);
      const mm = PDF_MONTH_ABBR[dMonY[2].toLowerCase()] ?? 0;
      const yr = dMonY[3]
        ? Number(dMonY[3].length === 2 ? `20${dMonY[3]}` : dMonY[3])
        : defaultYear;
      if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
        dateIso = `${yr}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
        body = dMonY[4];
      }
    }

    // Strip optional second posting date (e.g., "12/11 13/11 MERCHANT 48.000")
    body = body
      .replace(/^(?:\d{2}[/-]\d{2}(?:[/-]\d{2,4})?|\d{1,2}[-\s]+(?:jan|feb|mar|apr|may|mei|jun|jul|aug|agu|sep|oct|okt|nov|dec|des)(?:[-\s]+\d{2,4})?)\s+/i, '')
      .trim();

    // Prefer explicit DB/DR amount before any trailing running balance (Saldo)
    const dbAmtMatch = body.match(
      /(?:(?:Rp|IDR)\.?\s*)?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?|\d{4,9}(?:[.,]\d{2})?)\s*(?:DB|DR)\b/i,
    );
    const trailingAmtMatch = body.match(
      /(?:(?:Rp|IDR)\.?\s*)?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?|\d{4,9}(?:[.,]\d{2})?)\s*$/i,
    );
    const amtMatch = dbAmtMatch ?? trailingAmtMatch;
    if (!amtMatch || amtMatch.index === undefined) continue;
    const amountRp = parseAmountToken(amtMatch[1]);
    if (amountRp < 100) continue;

    let label = body.slice(0, amtMatch.index).trim();
    label = label.replace(/\s+(DB|DR)$/i, '').trim();
    if (label.length < 2) continue;

    let chargeType: 'FULL' | 'INSTALLMENT' | 'RECURRING' = 'FULL';
    let currentSlice = 1;
    let totalTenor = 1;
    const cicilanMatch = label.match(/\b(\d{1,2})\s*\/\s*(\d{1,2})\b/);
    if (cicilanMatch) {
      const s = Number(cicilanMatch[1]);
      const t = Number(cicilanMatch[2]);
      if (t > 1 && t <= 60 && s >= 1 && s <= t) {
        chargeType = 'INSTALLMENT';
        currentSlice = s;
        totalTenor = t;
      }
    }

    items.push({
      dateIso,
      label,
      amountRp,
      chargeType,
      currentSlice,
      totalTenor,
      category: 'General',
    });
  }

  return { items, reportedTotalRp };
}
