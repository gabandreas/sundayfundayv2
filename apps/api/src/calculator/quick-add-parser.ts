import { FixedEssentialCategory } from '@prisma/client';
import { getJakartaDateParts } from './pacing';

export type QuickAddKind = 'EXPENSE' | 'INCOME' | 'RECEIVABLE';
export type QuickAddPaymentMethod = 'CASH' | 'PAYLATER' | 'CC';

export interface ParsedQuickAddResult {
  valid: boolean;
  rawInput: string;
  kind: QuickAddKind;
  label: string;
  amountRp: number;
  paymentMethod: QuickAddPaymentMethod;
  tenorMonths: number;
  category: string;
  fixedEssentialCategory: FixedEssentialCategory | null;
  dateIso: string;
  counterparty: string;
  errorReason?: string;
}

const KEYWORD_CATEGORIES: Array<{
  category: string;
  fixedEssentialCategory: FixedEssentialCategory | null;
  keywords: string[];
}> = [
  {
    category: 'Coffee & Nicotine',
    fixedEssentialCategory: 'VAPE',
    keywords: ['dunhill', 'cigar', 'rokok', 'vape', 'liquid', 'relix', 'foom'],
  },
  {
    category: 'Coffee & Nicotine',
    fixedEssentialCategory: null,
    keywords: ['kopi', 'coffee', 'kenangan', 'americano', 'starbucks', 'tuku', 'fore', 'latte'],
  },
  {
    category: 'Dining & Delivery',
    fixedEssentialCategory: null,
    keywords: ['makan', 'lunch', 'dinner', 'sate', 'gepuk', 'warung', 'nasi', 'bakmi', 'indomaret', 'alfamart', 'gofood', 'grabfood', 'shopeefood'],
  },
  {
    category: 'Transport & Commute',
    fixedEssentialCategory: 'TRANSPORT',
    keywords: ['krl', 'commuter', 'mrt', 'transjakarta', 'tj', 'gojek', 'grab', 'bensin', 'parkir', 'tol', 'transport', 'ojol'],
  },
  {
    category: 'Internet & Data',
    fixedEssentialCategory: 'INTERNET',
    keywords: ['indihome', 'biznet', 'myrepublic', 'telkomsel', 'kuota', 'wifi', 'internet', 'xl', 'by.u'],
  },
  {
    category: 'Haircut & Grooming',
    fixedEssentialCategory: 'HAIRCUT',
    keywords: ['cukur', 'haircut', 'barber', 'potong rambut'],
  },
  {
    category: 'AI & Digital Subscriptions',
    fixedEssentialCategory: null,
    keywords: ['netflix', 'spotify', 'claude', 'gemini', 'google', 'apple', 'vidio', 'chatgpt', 'cloud'],
  },
];

function parseAmountToken(raw: string): number {
  const lower = raw.toLowerCase().trim();
  const suffixMatch = lower.match(/^rp\.?\s*(\d+(?:[.,]\d+)?)\s*(jt|juta|m|rb|k)$/i)
    || lower.match(/^(\d+(?:[.,]\d+)?)\s*(jt|juta|m|rb|k)$/i);
  if (suffixMatch) {
    const numStr = suffixMatch[1].replace(',', '.');
    const base = parseFloat(numStr);
    const unit = suffixMatch[2].toLowerCase();
    if (!Number.isFinite(base)) return 0;
    if (unit === 'jt' || unit === 'juta' || unit === 'm') {
      return Math.round(base * 1_000_000);
    }
    return Math.round(base * 1_000);
  }
  const plain = lower.replace(/^rp\.?\s*/i, '').replace(/[.,](?=\d{3}(?:\D|$))/g, '');
  if (/^\d+$/.test(plain)) {
    const n = parseInt(plain, 10);
    return Number.isFinite(n) && n >= 100 ? n : 0;
  }
  return 0;
}

function shiftIsoDays(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function parseQuickAddLine(
  rawInput: string,
  referenceDateIso?: string,
): ParsedQuickAddResult {
  const refIso =
    referenceDateIso && /^\d{4}-\d{2}-\d{2}$/.test(referenceDateIso)
      ? referenceDateIso
      : getJakartaDateParts().isoDate;

  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      rawInput: trimmed,
      kind: 'EXPENSE',
      label: '',
      amountRp: 0,
      paymentMethod: 'CASH',
      tenorMonths: 1,
      category: 'Living Spend',
      fixedEssentialCategory: null,
      dateIso: refIso,
      counterparty: '',
      errorReason: 'Input cannot be empty.',
    };
  }

  let kind: QuickAddKind = 'EXPENSE';
  let paymentMethod: QuickAddPaymentMethod = 'CASH';
  let tenorMonths = 1;
  let amountRp = 0;
  let dateIso = refIso;
  const labelTokens: string[] = [];

  const tokens = trimmed.split(/\s+/);
  for (let i = 0; i < tokens.length; i++) {
    let tok = tokens[i];
    let low = tok.toLowerCase();

    if (low.startsWith('+')) {
      kind = 'INCOME';
      tok = tok.slice(1).trim();
      low = tok.toLowerCase();
      if (!tok) continue;
    }

    if (low === 'income' || low === 'pemasukan' || low === 'bonus' || low === 'gaji' || low === 'refund' || low === 'thr' || low === 'freelance' || low === 'cashback') {
      kind = 'INCOME';
      if (low === 'income' || low === 'pemasukan') continue;
    }

    if (low === 'piutang' || low === 'receivable' || low === 'reimburse' || low === '应收') {
      kind = 'RECEIVABLE';
      continue;
    }
    if (low === 'talangin' || low === 'pinjemin' || low === 'pinjamin' || low === 'minjemin') {
      kind = 'RECEIVABLE';
      continue;
    }
    if (low === 'paylater' || low === 'spaylater' || low === 'pl') {
      paymentMethod = 'PAYLATER';
      continue;
    }
    if (low === 'cc' || low === 'kartukredit' || low === 'permata' || low === 'card') {
      paymentMethod = 'CC';
      continue;
    }
    if (low === 'cash' || low === 'tunai' || low === 'qris' || low === 'bca' || low === '现金') {
      paymentMethod = 'CASH';
      continue;
    }
    if (low === 'kemarin' || low === 'yesterday') {
      dateIso = shiftIsoDays(refIso, -1);
      continue;
    }
    if (low === 'tgl' || low === 'tanggal') {
      const nextTok = i + 1 < tokens.length ? tokens[i + 1] : '';
      if (/^\d{1,2}$/.test(nextTok)) {
        const dom = Math.min(31, Math.max(1, parseInt(nextTok, 10)));
        dateIso = `${refIso.slice(0, 7)}-${String(dom).padStart(2, '0')}`;
        i++;
        continue;
      }
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(low)) {
      dateIso = low;
      continue;
    }

    const tenorMatch = low.match(/^(\d{1,2})x$/);
    if (tenorMatch) {
      const parsedTenor = parseInt(tenorMatch[1], 10);
      if (parsedTenor >= 1 && parsedTenor <= 24) {
        tenorMonths = parsedTenor;
        continue;
      }
    }

    if (amountRp === 0) {
      const nextLow = i + 1 < tokens.length ? tokens[i + 1].toLowerCase() : '';
      if (/^\d+(?:[.,]\d+)?$/.test(low) && /^(rb|k|jt|juta)$/.test(nextLow)) {
        amountRp = parseAmountToken(`${tok}${nextLow}`);
        i++;
        continue;
      }
      const parsedAmt = parseAmountToken(tok);
      if (parsedAmt > 0) {
        amountRp = parsedAmt;
        continue;
      }
    }

    labelTokens.push(tok);
  }

  const label = labelTokens.join(' ').trim();
  const lowerFull = trimmed.toLowerCase();
  let category =
    kind === 'RECEIVABLE'
      ? 'PEER_LOAN'
      : kind === 'INCOME'
        ? 'Extra Income'
        : 'Living Spend';
  let fixedEssentialCategory: FixedEssentialCategory | null = null;

  if (kind === 'EXPENSE') {
    for (const rule of KEYWORD_CATEGORIES) {
      if (rule.keywords.some((kw) => lowerFull.includes(kw))) {
        category = rule.category;
        fixedEssentialCategory = rule.fixedEssentialCategory;
        break;
      }
    }
  }

  const counterparty =
    kind === 'RECEIVABLE'
      ? labelTokens.slice(0, 2).join(' ').trim() || 'Counterparty'
      : '';

  if (amountRp <= 0 || !label) {
    return {
      valid: false,
      rawInput: trimmed,
      kind,
      label: label || trimmed,
      amountRp,
      paymentMethod,
      tenorMonths,
      category,
      fixedEssentialCategory,
      dateIso,
      counterparty,
      errorReason:
        amountRp <= 0
          ? 'Include an amount such as 35rb, 50k, or 150000.'
          : 'Include a short description alongside the amount.',
    };
  }

  return {
    valid: true,
    rawInput: trimmed,
    kind,
    label,
    amountRp,
    paymentMethod,
    tenorMonths,
    category,
    fixedEssentialCategory,
    dateIso,
    counterparty,
  };
}
