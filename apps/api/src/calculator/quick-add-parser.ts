export type QuickAddKind = 'EXPENSE' | 'RECEIVABLE';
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
  counterparty: string;
  errorReason?: string;
}

const KEYWORD_CATEGORIES: Array<{ category: string; keywords: string[] }> = [
  {
    category: 'Coffee & Nicotine',
    keywords: ['kopi', 'coffee', 'kenangan', 'americano', 'starbucks', 'dunhill', 'cigar', 'rokok', 'vape', 'liquid'],
  },
  {
    category: 'Dining & Delivery',
    keywords: ['makan', 'lunch', 'dinner', 'sate', 'gepuk', 'warung', 'nasi', 'bakmi', 'indomaret', 'alfamart', 'gofood', 'grabfood', 'shopeefood'],
  },
  {
    category: 'Transport & Commute',
    keywords: ['krl', 'commuter', 'mrt', 'transjakarta', 'tj', 'gojek', 'grab', 'bensin', 'parkir', 'tol', 'transport'],
  },
  {
    category: 'AI & Digital Subscriptions',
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

export function parseQuickAddLine(rawInput: string): ParsedQuickAddResult {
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
      counterparty: '',
      errorReason: 'Input cannot be empty.',
    };
  }

  let kind: QuickAddKind = 'EXPENSE';
  let paymentMethod: QuickAddPaymentMethod = 'CASH';
  let tenorMonths = 1;
  let amountRp = 0;
  const labelTokens: string[] = [];

  const tokens = trimmed.split(/\s+/);
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const low = tok.toLowerCase();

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

    const tenorMatch = low.match(/^(\d{1,2})x$/);
    if (tenorMatch) {
      const parsedTenor = parseInt(tenorMatch[1], 10);
      if (parsedTenor >= 1 && parsedTenor <= 24) {
        tenorMonths = parsedTenor;
        continue;
      }
    }

    if (amountRp === 0) {
      // Handle "50 rb" or "1.5 jt" separated by a space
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
  let category = kind === 'RECEIVABLE' ? 'PEER_LOAN' : 'Living Spend';
  if (kind === 'EXPENSE') {
    for (const rule of KEYWORD_CATEGORIES) {
      if (rule.keywords.some((kw) => lowerFull.includes(kw))) {
        category = rule.category;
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
    counterparty,
  };
}
