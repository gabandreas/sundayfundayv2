export interface ExpenseBucketCapLike {
  id: string;
  category: string;
  keywords?: string[];
  active?: boolean;
}

export interface ExpenseBucketOption {
  id: string;
  label: {
    en: string;
    id: string;
    zh: string;
  };
  keywords: string[];
}

export const DEFAULT_EXPENSE_BUCKETS: ExpenseBucketOption[] = [
  {
    id: "cat_food",
    label: { en: "Food & Dining", id: "Makan & Minum", zh: "餐饮外卖" },
    keywords: [
      "lunch",
      "dinner",
      "breakfast",
      "makan",
      "nasi",
      "ayam",
      "bakso",
      "mie",
      "sate",
      "warteg",
      "resto",
      "gofood",
      "grabfood",
      "shopeefood",
      "mcd",
      "kfc",
      "sushi",
      "food",
    ],
  },
  {
    id: "cat_coffee",
    label: { en: "Coffee & Drinks", id: "Kopi & Minuman", zh: "咖啡饮品" },
    keywords: [
      "coffee",
      "kopi",
      "cafe",
      "starbucks",
      "kenangan",
      "fore",
      "tuku",
      "boba",
      "matcha",
      "teh",
      "tea",
      "janji",
      "minum",
    ],
  },
  {
    id: "cat_transport",
    label: { en: "Transport", id: "Transportasi", zh: "交通出行" },
    keywords: [
      "gojek",
      "grab",
      "goride",
      "gocar",
      "grabcar",
      "bluebird",
      "taxi",
      "bensin",
      "pertamina",
      "shell",
      "parkir",
      "parking",
      "toll",
      "tol",
      "krl",
      "mrt",
      "transjakarta",
      "train",
      "uber",
    ],
  },
  {
    id: "cat_groceries",
    label: { en: "Groceries", id: "Belanja Harian", zh: "日用杂货" },
    keywords: [
      "indomaret",
      "alfamart",
      "superindo",
      "hypermart",
      "transmart",
      "ranch",
      "grocery",
      "groceries",
      "sayur",
      "buah",
      "sabun",
      "supermarket",
      "minimarket",
    ],
  },
  {
    id: "cat_shopping",
    label: { en: "Shopping", id: "Belanja Online", zh: "购物消费" },
    keywords: [
      "tokopedia",
      "shopee",
      "lazada",
      "blibli",
      "uniqlo",
      "zara",
      "mall",
      "shop",
      "baju",
      "sepatu",
    ],
  },
  {
    id: "cat_health",
    label: { en: "Health & Care", id: "Kesehatan", zh: "医疗护理" },
    keywords: [
      "apotek",
      "pharmacy",
      "obat",
      "dokter",
      "clinic",
      "klinik",
      "hospital",
      "vitamin",
      "halodoc",
      "gym",
      "dental",
    ],
  },
];

export function buildExpenseBucketOptions(
  customCaps?: ExpenseBucketCapLike[] | null,
): ExpenseBucketOption[] {
  const byId = new Map<string, ExpenseBucketOption>();
  for (const preset of DEFAULT_EXPENSE_BUCKETS) {
    byId.set(preset.id, preset);
  }
  for (const cap of customCaps ?? []) {
    if (cap.active === false) continue;
    if (!byId.has(cap.id)) {
      byId.set(cap.id, {
        id: cap.id,
        label: { en: cap.category, id: cap.category, zh: cap.category },
        keywords: Array.isArray(cap.keywords) ? cap.keywords : [cap.category],
      });
    }
  }
  return Array.from(byId.values());
}

export function inferExpenseBucketId(
  description: string,
  options: ExpenseBucketOption[],
): string | null {
  const text = description.trim().toLowerCase();
  if (!text) return null;
  for (const opt of options) {
    if (
      opt.label.en.toLowerCase() === text ||
      opt.label.id.toLowerCase() === text ||
      opt.label.zh.toLowerCase() === text
    ) {
      return opt.id;
    }
    if (opt.keywords.some((kw) => kw.length >= 2 && text.includes(kw.toLowerCase()))) {
      return opt.id;
    }
  }
  return null;
}

export function localTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function localYesterdayIso(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
