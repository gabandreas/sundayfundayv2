"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatRupiah } from "@/lib/utils";

const cn = (...parts: Array<string | false | null | undefined>) =>
  parts.filter(Boolean).join(" ");
import {
  FixedEssentialCategory,
  commitQuickAdd,
  createExpenseTransaction,
} from "@/lib/api";
import { useLanguage } from "@/context/LanguageContext";
import { useToast } from "@/context/ToastContext";
import { usePerspective } from "@/context/PerspectiveContext";
import { ErpDatePicker } from "@/components/primitives/ErpDatePicker";
import {
  buildExpenseBucketOptions,
  inferExpenseBucketId,
  localTodayIso,
  localYesterdayIso,
} from "@/components/overview/expense-categories";
import { Calendar, Clock, Plus, RotateCcw, Users } from "lucide-react";

type EntryMode =
  | "OPERATIONAL"
  | "FIXED_ESSENTIAL"
  | "SPLIT_BILL"
  | "OPERATIONAL_REFUND";

type PaymentMethod = "CASH" | "PAYLATER" | "CC";

interface RecordExpenseCardProps {
  month: number;
  year: number;
  isLocked: boolean;
  trueHourlyWageRp?: number;
  remainingBudget?: number;
  daysRemaining?: number;
}

const PRESETS = [
  { label: "15k", value: 15000 },
  { label: "25k", value: 25000 },
  { label: "50k", value: 50000 },
  { label: "100k", value: 100000 },
  { label: "250k", value: 250000 },
];

const TENORS = [1, 3, 6, 12];
const FIXED_CATEGORIES: FixedEssentialCategory[] = [
  "TRANSPORT",
  "INTERNET",
  "VAPE",
  "HAIRCUT",
];

function computeSuggestedBillingCycle(
  isoDate: string,
  paymentMethod: PaymentMethod,
): { month: number; year: number } {
  const parsed = new Date(`${isoDate}T12:00:00`);
  const d = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const day = d.getDate();
  let m = d.getMonth() + 1;
  let y = d.getFullYear();
  if (paymentMethod === "CASH") {
    return { month: m, year: y };
  }
  const offset =
    paymentMethod === "PAYLATER"
      ? (() => {
          const daysInPurchaseMonth = new Date(y, m, 0).getDate();
          const cutoff = daysInPurchaseMonth - 15;
          return day >= cutoff ? 1 : 0;
        })()
      : day > 25
        ? 2
        : 1;
  m += offset;
  while (m > 12) {
    m -= 12;
    y += 1;
  }
  return { month: m, year: y };
}

function formatShortCycleLabel(m: number, y: number, locale: string): string {
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString(
    locale === "id" ? "id-ID" : locale === "zh" ? "zh-CN" : "en-US",
    { month: "short", year: "numeric" },
  );
}

function computeLosslessFirstSlice(total: number, tenor: number): number {
  const t = Math.max(1, tenor);
  return Math.floor(total / t) + (total % t > 0 ? 1 : 0);
}

function formatAmountDisplay(num: number): string {
  if (!Number.isFinite(num) || num <= 0) return "";
  return new Intl.NumberFormat("id-ID").format(Math.round(num));
}

function parseAmountInput(raw: string): number {
  const digits = raw.replace(/\D/g, "");
  return digits ? Number(digits) : 0;
}

export function RecordExpenseCard({
  month,
  year,
  isLocked,
  trueHourlyWageRp = 0,
  remainingBudget,
  daysRemaining,
}: RecordExpenseCardProps) {
  const router = useRouter();
  const { locale } = useLanguage();
  const { toast } = useToast();
  const { studioConfig, getRoutineLabel } = usePerspective();

  const [mode, setMode] = useState<EntryMode>("OPERATIONAL");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [paylaterTenor, setPaylaterTenor] = useState<number>(3);
  const [paylaterRatePct, setPaylaterRatePct] = useState<0 | 2.45>(0);
  const [paylaterIncludeFee, setPaylaterIncludeFee] = useState<boolean>(false);
  const [ccRateMode, setCcRateMode] = useState<"ZERO" | "SIMPLEPAY">("ZERO");
  const [ccIncludeAdminFee, setCcIncludeAdminFee] = useState<boolean>(false);
  const [fixedCategory, setFixedCategory] =
    useState<FixedEssentialCategory>("TRANSPORT");
  const [label, setLabel] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [purchaseDate, setPurchaseDate] = useState<string>(() =>
    localTodayIso(),
  );
  const [manualBucketId, setManualBucketId] = useState<string | null>(null);
  const [billingOverride, setBillingOverride] = useState<string>("AUTO");

  // Split bill state
  const [counterparty, setCounterparty] = useState("");
  const [splitRatio, setSplitRatio] = useState<number>(0.5);
  const [customMyShareInput, setCustomMyShareInput] = useState<string>("");

  const [submitting, setSubmitting] = useState(false);

  const bucketOptions = useMemo(
    () => buildExpenseBucketOptions(studioConfig?.categoryBudgets),
    [studioConfig?.categoryBudgets],
  );

  const inferredBucketId = useMemo(
    () => inferExpenseBucketId(label, bucketOptions),
    [label, bucketOptions],
  );
  const activeBucketId = manualBucketId ?? inferredBucketId;

  const numericAmount = useMemo(
    () => parseAmountInput(amountInput),
    [amountInput],
  );
  const todayIso = useMemo(() => localTodayIso(), []);
  const yesterdayIso = useMemo(() => localYesterdayIso(), []);

  const splitBreakdown = useMemo(() => {
    if (numericAmount <= 0) return { myShare: 0, theirShare: 0 };
    const customVal = parseAmountInput(customMyShareInput);
    const myShare =
      customVal > 0 && customVal < numericAmount
        ? customVal
        : Math.round(numericAmount * splitRatio);
    const theirShare = Math.max(0, numericAmount - myShare);
    return { myShare, theirShare };
  }, [numericAmount, customMyShareInput, splitRatio]);

  const billingOptions = useMemo(() => {
    const out: Array<{
      value: string;
      label: string;
      month: number;
      year: number;
    }> = [];
    for (let i = 0; i < 6; i++) {
      let m = month + i;
      let y = year;
      while (m > 12) {
        m -= 12;
        y += 1;
      }
      const d = new Date(y, m - 1, 1);
      const short = d.toLocaleDateString(
        locale === "id" ? "id-ID" : locale === "zh" ? "zh-CN" : "en-US",
        { month: "short", year: "2-digit" },
      );
      out.push({ value: `${y}-${m}`, label: short, month: m, year: y });
    }
    return out;
  }, [month, year, locale]);

  const suggestedCycle = useMemo(
    () => computeSuggestedBillingCycle(purchaseDate, paymentMethod),
    [purchaseDate, paymentMethod],
  );

  const selectedCycleOverride = useMemo(() => {
    if (billingOverride === "AUTO") return null;
    const found = billingOptions.find((opt) => opt.value === billingOverride);
    return found ? { month: found.month, year: found.year } : null;
  }, [billingOverride, billingOptions]);

  const txImpact = useMemo(() => {
    const outlay =
      mode === "SPLIT_BILL" ? splitBreakdown.myShare : numericAmount;
    const hours =
      trueHourlyWageRp > 0 && outlay > 0 ? outlay / trueHourlyWageRp : 0;
    const perDayAfter =
      remainingBudget !== undefined &&
      daysRemaining &&
      daysRemaining > 0 &&
      outlay > 0
        ? Math.round((remainingBudget - outlay) / daysRemaining)
        : null;
    const ccSimplePayRate =
      paylaterTenor >= 24 ? 0.65 : paylaterTenor >= 12 ? 0.55 : 0;
    const ratePct =
      paymentMethod === "PAYLATER"
        ? paylaterRatePct
        : paymentMethod === "CC" && paylaterTenor > 1 && ccRateMode === "SIMPLEPAY"
          ? ccSimplePayRate
          : 0;
    const feePct = paymentMethod === "PAYLATER" && paylaterIncludeFee ? 1 : 0;
    const fixedAdminRp =
      paymentMethod === "CC" && paylaterTenor > 1 && ccIncludeAdminFee
        ? 25000
        : 0;
    const feeRp = Math.round(numericAmount * (feePct / 100));
    const interestRp = Math.round(
      numericAmount * (ratePct / 100) * paylaterTenor,
    );
    const totalBasePayableRp = numericAmount + feeRp + interestRp;
    const totalPayableRp = totalBasePayableRp + fixedAdminRp;
    const installmentRp =
      paymentMethod !== "CASH" && paylaterTenor > 0 && numericAmount > 0
        ? computeLosslessFirstSlice(totalBasePayableRp, paylaterTenor)
        : 0;
    return {
      outlay,
      hours,
      perDayAfter,
      installmentRp,
      totalPayableRp,
      financingCostRp: feeRp + interestRp + fixedAdminRp,
      fixedAdminRp,
      ratePct,
      feePct,
    };
  }, [
    mode,
    splitBreakdown.myShare,
    numericAmount,
    trueHourlyWageRp,
    remainingBudget,
    daysRemaining,
    paymentMethod,
    paylaterTenor,
    paylaterRatePct,
    paylaterIncludeFee,
    ccRateMode,
    ccIncludeAdminFee,
  ]);

  const copy = useMemo(() => {
    if (locale === "id") {
      return {
        title: "Catat Transaksi",
        locked: "Periode terkunci",
        modes: {
          OPERATIONAL: "Harian",
          FIXED_ESSENTIAL: "Rutin",
          SPLIT_BILL: "Patungan",
          OPERATIONAL_REFUND: "Refund",
        },
        methods: { CASH: "Bank / QRIS", PAYLATER: "PayLater", CC: "Kartu Kredit" },
        quickLabel: "Cepat:",
        descPlaceholder: "Keterangan (mis. Makan siang)",
        amountPlaceholder: "Nominal",
        today: "Hari Ini",
        yesterday: "Kemarin",
        dateAria: "Tanggal Transaksi",
        categoryLabel: "Kategori",
        routineLabel: "Pos Rutin",
        tenorLabel: "Tenor",
        rateLabel: "Bunga",
        promoZero: "0% Promo",
        stdRate: "2,45%/bln",
        feeToggle: "+1% biaya",
        ccAdminToggle: "+Rp 25rb admin",
        ccAdminNote: "+Rp 25rb bln 1",
        cycleLabel: "Tagihan Masuk",
        cycleAuto: "Otomatis (Cutoff)",
        friendPlaceholder: "Nama teman (mis. Budi)",
        mySharePlaceholder: "Porsi saya (opsional)",
        yourShare: "Porsi saya",
        friendOwes: "Ditagih ke teman",
        impactAfter: "Sisa/hari setelah ini",
        workHours: "jam kerja",
        refundImpact: "Masuk kembali ke saldo harian",
        installmentImpact: "Cicilan",
        installmentUnit: "/bln",
        submitDaily: "Catat Pengeluaran",
        submitRoutine: "Catat Biaya Rutin",
        submitSplit: "Catat Split Bill",
        submitRefund: "Catat Pengembalian",
        submitting: "Menyimpan...",
        errInvalid: "Isi keterangan dan nominal lebih dari 0.",
        errFriend: "Isi nama teman dan porsi tagihan minimal Rp 100.",
        okRecorded: "Transaksi berhasil dicatat.",
        okSplit: "Split bill dan piutang berhasil dicatat.",
      };
    }
    if (locale === "zh") {
      return {
        title: "记录交易",
        locked: "账期已锁定",
        modes: {
          OPERATIONAL: "日常",
          FIXED_ESSENTIAL: "固定",
          SPLIT_BILL: "均摊",
          OPERATIONAL_REFUND: "退款",
        },
        methods: { CASH: "银行 / QRIS", PAYLATER: "先享后付", CC: "信用卡" },
        quickLabel: "快捷:",
        descPlaceholder: "说明（如：午餐）",
        amountPlaceholder: "金额",
        today: "今天",
        yesterday: "昨天",
        dateAria: "交易日期",
        categoryLabel: "分类标签",
        routineLabel: "固定项目",
        tenorLabel: "分期",
        rateLabel: "费率",
        promoZero: "0% 免息",
        stdRate: "2.45%/月",
        feeToggle: "+1% 手续费",
        ccAdminToggle: "+Rp 25rb 首期费",
        ccAdminNote: "+Rp 25rb 首期",
        cycleLabel: "入账周期",
        cycleAuto: "自动 (账单截止)",
        friendPlaceholder: "分摊对象（如：小李）",
        mySharePlaceholder: "我方承担（可选）",
        yourShare: "我方承担",
        friendOwes: "应收对方",
        impactAfter: "记录后日均可用",
        workHours: "工时",
        refundImpact: "返还至日常可用额度",
        installmentImpact: "每期",
        installmentUnit: "/月",
        submitDaily: "记录支出",
        submitRoutine: "记录固定支出",
        submitSplit: "记录均摊账单",
        submitRefund: "记录退款",
        submitting: "保存中...",
        errInvalid: "请输入说明与大于 0 的金额。",
        errFriend: "请输入分摊对象且应收金额至少 Rp 100。",
        okRecorded: "交易已记录。",
        okSplit: "均摊账单与应收款已记录。",
      };
    }
    return {
      title: "Record Expense",
      locked: "Period locked",
      modes: {
        OPERATIONAL: "Daily",
        FIXED_ESSENTIAL: "Routine",
        SPLIT_BILL: "Split Bill",
        OPERATIONAL_REFUND: "Refund",
      },
      methods: { CASH: "Bank / QRIS", PAYLATER: "PayLater", CC: "Credit Card" },
      quickLabel: "Quick:",
      descPlaceholder: "Description (e.g. Lunch)",
      amountPlaceholder: "Amount",
      today: "Today",
      yesterday: "Yesterday",
      dateAria: "Purchase Date",
      categoryLabel: "Category",
      routineLabel: "Routine Slot",
      tenorLabel: "Tenor",
      rateLabel: "Rate",
      promoZero: "0% Promo",
      stdRate: "2.45%/mo",
      feeToggle: "+1% fee",
      ccAdminToggle: "+Rp 25k admin",
      ccAdminNote: "+Rp 25k mo 1",
      cycleLabel: "Billing Cycle",
      cycleAuto: "Auto (Cutoff)",
      friendPlaceholder: "Friend name (e.g. Budi)",
      mySharePlaceholder: "Your share override",
      yourShare: "Your share",
      friendOwes: "Friend owes",
      impactAfter: "Projected safe/day",
      workHours: "hrs work",
      refundImpact: "Returned to daily living pool",
      installmentImpact: "Installment",
      installmentUnit: "/mo",
      submitDaily: "Record Expense",
      submitRoutine: "Record Routine Bill",
      submitSplit: "Record Split Bill",
      submitRefund: "Record Refund",
      submitting: "Saving...",
      errInvalid: "Enter a description and an amount above 0.",
      errFriend: "Enter friend name and ensure their share is at least Rp 100.",
      okRecorded: "Transaction recorded.",
      okSplit: "Split bill and receivable recorded.",
    };
  }, [locale]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked || submitting) return;

    const cleanLabel = label.trim();
    if (!cleanLabel || numericAmount <= 0) {
      toast({ title: copy.errInvalid, variant: "error" });
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "SPLIT_BILL") {
        const cleanFriend = counterparty.trim();
        if (!cleanFriend || splitBreakdown.theirShare < 100) {
          toast({ title: copy.errFriend, variant: "error" });
          setSubmitting(false);
          return;
        }
        const res = await commitQuickAdd({
          input: `${cleanLabel} ${numericAmount}`,
          month,
          year,
          overrideKind: "EXPENSE",
          overridePaymentMethod: "CASH",
          overrideDateIso: purchaseDate,
          overrideCategory: activeBucketId || undefined,
          splitCounterparty: cleanFriend,
          splitMyShareRp: splitBreakdown.myShare,
          splitTheirShareRp: splitBreakdown.theirShare,
          splitAutoRefund: true,
          splitRefundTargetPool: "DAILY_OPERATIONAL",
        });
        if (!res.success) {
          toast({ title: res.error || copy.errInvalid, variant: "error" });
          setSubmitting(false);
          return;
        }
        toast({ title: copy.okSplit, variant: "success" });
      } else {
        const effectiveMethod = mode === "OPERATIONAL" ? paymentMethod : "CASH";
        const res = await createExpenseTransaction({
          month,
          year,
          label: cleanLabel,
          amount: numericAmount,
          date: purchaseDate,
          ...(mode === "FIXED_ESSENTIAL"
            ? { fixedEssentialCategory: fixedCategory }
            : {}),
          ...(mode === "OPERATIONAL" && activeBucketId
            ? { bucketKey: activeBucketId }
            : {}),
          ...(mode === "OPERATIONAL_REFUND"
            ? { isOperationalRefund: true }
            : {}),
          paymentMethod: effectiveMethod,
          ...(effectiveMethod !== "CASH"
            ? {
                paylaterTenor,
                ...(effectiveMethod === "PAYLATER"
                  ? {
                      interestRateMonthlyPct: txImpact.ratePct,
                      handlingFeePct: txImpact.feePct,
                    }
                  : {
                      interestRateMonthlyPct: txImpact.ratePct,
                      conversionAdminFeeRp:
                        txImpact.fixedAdminRp > 0
                          ? txImpact.fixedAdminRp
                          : undefined,
                    }),
                ...(selectedCycleOverride
                  ? {
                      billingStartMonth: selectedCycleOverride.month,
                      billingStartYear: selectedCycleOverride.year,
                    }
                  : {}),
              }
            : {}),
        });
        if (!res.success) {
          toast({ title: res.error || copy.errInvalid, variant: "error" });
          setSubmitting(false);
          return;
        }
        toast({ title: copy.okRecorded, variant: "success" });
      }

      setLabel("");
      setAmountInput("");
      setCounterparty("");
      setCustomMyShareInput("");
      setManualBucketId(null);
      window.dispatchEvent(new Event("erp:data-mutated"));
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  };

  const submitLabel =
    mode === "FIXED_ESSENTIAL"
      ? copy.submitRoutine
      : mode === "SPLIT_BILL"
        ? copy.submitSplit
        : mode === "OPERATIONAL_REFUND"
          ? copy.submitRefund
          : copy.submitDaily;

  return (
    <section className="erp-card p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-medium text-text-primary">{copy.title}</h3>
        {isLocked && (
          <span className="text-[11px] text-caution">{copy.locked}</span>
        )}
      </div>

      {/* Mode Selector (4 Modes) */}
      <div className="grid grid-cols-2 2xl:grid-cols-4 gap-1 p-1 rounded-md bg-surface-subtle border border-border">
        {(
          [
            "OPERATIONAL",
            "FIXED_ESSENTIAL",
            "SPLIT_BILL",
            "OPERATIONAL_REFUND",
          ] as EntryMode[]
        ).map((m) => (
          <button
            key={m}
            type="button"
            data-compact="true"
            disabled={isLocked || submitting}
            onClick={() => setMode(m)}
            className={cn(
              "px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer",
              mode === m
                ? "bg-surface text-text-primary border border-border-strong"
                : "text-text-tertiary hover:text-text-primary",
            )}
          >
            {copy.modes[m]}
          </button>
        ))}
      </div>

      {/* Payment Method (Daily mode) */}
      {mode === "OPERATIONAL" && (
        <div className="flex flex-wrap gap-1 p-1 rounded-md bg-surface-subtle border border-border">
          {(["CASH", "PAYLATER", "CC"] as PaymentMethod[]).map((pm) => (
            <button
              key={pm}
              type="button"
              data-compact="true"
              disabled={isLocked || submitting}
              onClick={() => {
                setPaymentMethod(pm);
                setBillingOverride("AUTO");
              }}
              className={cn(
                "flex-1 min-w-[78px] px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer",
                paymentMethod === pm
                  ? "bg-surface text-text-primary border border-border-strong"
                  : "text-text-tertiary hover:text-text-primary",
              )}
            >
              {copy.methods[pm]}
            </button>
          ))}
        </div>
      )}

      {/* Routine Category Slot */}
      {mode === "FIXED_ESSENTIAL" && (
        <div className="flex flex-col gap-1">
          <span className="text-[11px] text-text-tertiary">{copy.routineLabel}</span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {FIXED_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                data-compact="true"
                disabled={isLocked || submitting}
                onClick={() => setFixedCategory(cat)}
                className={cn(
                  "px-2 py-1 text-[11px] rounded border transition-colors truncate cursor-pointer",
                  fixedCategory === cat
                    ? "bg-accent/15 text-accent border-accent/40 font-medium"
                    : "bg-surface-subtle text-text-tertiary border-border hover:text-text-primary",
                )}
              >
                {getRoutineLabel(cat)}
              </button>
            ))}
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-2.5">
        {/* Preset Amount Chips */}
        <div className="flex items-center flex-wrap gap-1.5">
          <span className="text-[11px] text-text-tertiary mr-0.5">{copy.quickLabel}</span>
          {PRESETS.map((p) => (
            <button
              key={p.value}
              type="button"
              data-compact="true"
              disabled={isLocked || submitting}
              onClick={() => setAmountInput(formatAmountDisplay(p.value))}
              className={cn(
                "px-2 py-0.5 text-[11px] tabular-nums rounded border transition-colors cursor-pointer",
                numericAmount === p.value
                  ? "bg-accent/15 text-accent border-accent/40 font-medium"
                  : "bg-surface-subtle text-text-secondary border-border hover:border-border-strong hover:text-text-primary",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Description + Amount Inputs */}
        <div className="grid grid-cols-1 2xl:grid-cols-12 gap-2">
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={copy.descPlaceholder}
            disabled={isLocked || submitting}
            className="2xl:col-span-7 bg-canvas border border-border rounded-md px-2.5 py-1.5 text-[13px] text-text-primary placeholder:text-text-disabled focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-accent"
          />
          <div className="2xl:col-span-5 relative flex items-center">
            <span className="absolute left-2.5 text-[12px] text-text-tertiary pointer-events-none select-none">
              Rp
            </span>
            <input
              type="text"
              inputMode="numeric"
              value={amountInput}
              onChange={(e) => {
                const raw = e.target.value.replace(/\D/g, "");
                setAmountInput(raw ? formatAmountDisplay(Number(raw)) : "");
              }}
              placeholder={copy.amountPlaceholder}
              disabled={isLocked || submitting}
              className="w-full bg-canvas border border-border rounded-md pl-8 pr-2.5 py-1.5 text-[13px] font-mono tabular-nums text-text-primary placeholder:text-text-disabled placeholder:font-sans focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-accent"
            />
          </div>
        </div>

        {/* Transaction Date Selector (Always accessible across all modes) */}
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-text-tertiary" />
            <button
              type="button"
              data-compact="true"
              disabled={isLocked || submitting}
              onClick={() => setPurchaseDate(todayIso)}
              className={cn(
                "px-2 py-1 text-[11px] rounded border transition-colors cursor-pointer",
                purchaseDate === todayIso
                  ? "bg-surface text-text-primary border-border-strong font-medium"
                  : "bg-surface-subtle text-text-tertiary border-border hover:text-text-primary",
              )}
            >
              {copy.today}
            </button>
            <button
              type="button"
              data-compact="true"
              disabled={isLocked || submitting}
              onClick={() => setPurchaseDate(yesterdayIso)}
              className={cn(
                "px-2 py-1 text-[11px] rounded border transition-colors cursor-pointer",
                purchaseDate === yesterdayIso
                  ? "bg-surface text-text-primary border-border-strong font-medium"
                  : "bg-surface-subtle text-text-tertiary border-border hover:text-text-primary",
              )}
            >
              {copy.yesterday}
            </button>
          </div>
          <ErpDatePicker
            compact
            value={purchaseDate}
            onChange={(iso) => {
              if (iso) setPurchaseDate(iso);
            }}
            ariaLabel={copy.dateAria}
            disabled={isLocked || submitting}
          />
        </div>

        {/* Category Bucket Tag Pills (Daily & Split Bill) */}
        {(mode === "OPERATIONAL" || mode === "SPLIT_BILL") && (
          <div className="flex items-center flex-wrap gap-1">
            <span className="text-[11px] text-text-tertiary mr-1">
              {copy.categoryLabel}:
            </span>
            {bucketOptions.map((opt) => {
              const isSelected = activeBucketId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-compact="true"
                  disabled={isLocked || submitting}
                  onClick={() =>
                    setManualBucketId((prev) =>
                      prev === opt.id ? null : opt.id,
                    )
                  }
                  className={cn(
                    "px-2 py-0.5 text-[11px] rounded border transition-colors cursor-pointer",
                    isSelected
                      ? "bg-accent/15 text-accent border-accent/40 font-medium"
                      : "bg-surface-subtle text-text-tertiary border-border hover:text-text-primary",
                  )}
                >
                  {opt.label[locale]}
                </button>
              );
            })}
          </div>
        )}

        {/* PayLater / CC Controls */}
        {mode === "OPERATIONAL" && paymentMethod !== "CASH" && (
          <div className="p-2.5 rounded-md bg-surface-subtle border border-border flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-text-tertiary mr-1">
                  {copy.tenorLabel}:
                </span>
                {TENORS.map((tVal) => (
                  <button
                    key={tVal}
                    type="button"
                    data-compact="true"
                    disabled={isLocked || submitting}
                    onClick={() => setPaylaterTenor(tVal)}
                    className={cn(
                      "px-2 py-0.5 text-[11px] tabular-nums rounded border transition-colors cursor-pointer",
                      paylaterTenor === tVal
                        ? "bg-accent/15 text-accent border-accent/40 font-medium"
                        : "bg-surface text-text-tertiary border-border hover:text-text-primary",
                    )}
                  >
                    {tVal}x
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-text-tertiary">
                  {copy.cycleLabel}:
                </span>
                <select
                  value={billingOverride}
                  onChange={(e) => setBillingOverride(e.target.value)}
                  disabled={isLocked || submitting}
                  className="bg-surface border border-border rounded px-2 py-0.5 text-[11px] font-sans text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-accent"
                >
                  <option value="AUTO">
                    {copy.cycleAuto} ({formatShortCycleLabel(suggestedCycle.month, suggestedCycle.year, locale)})
                  </option>
                  {billingOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {paymentMethod === "PAYLATER" && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-border-subtle">
                <div className="flex items-center flex-wrap gap-1">
                  <span className="text-[11px] text-text-tertiary mr-1">
                    {copy.rateLabel}:
                  </span>
                  <button
                    type="button"
                    data-compact="true"
                    disabled={isLocked || submitting}
                    onClick={() => setPaylaterRatePct(0)}
                    className={cn(
                      "px-2 py-0.5 text-[11px] rounded border transition-colors cursor-pointer",
                      paylaterRatePct === 0
                        ? "bg-accent/15 text-accent border-accent/40 font-medium"
                        : "bg-surface text-text-tertiary border-border hover:text-text-primary",
                    )}
                  >
                    {copy.promoZero}
                  </button>
                  <button
                    type="button"
                    data-compact="true"
                    disabled={isLocked || submitting}
                    onClick={() => setPaylaterRatePct(2.45)}
                    className={cn(
                      "px-2 py-0.5 text-[11px] tabular-nums rounded border transition-colors cursor-pointer",
                      paylaterRatePct === 2.45
                        ? "bg-accent/15 text-accent border-accent/40 font-medium"
                        : "bg-surface text-text-tertiary border-border hover:text-text-primary",
                    )}
                  >
                    {copy.stdRate}
                  </button>
                </div>
                <button
                  type="button"
                  data-compact="true"
                  disabled={isLocked || submitting}
                  onClick={() => setPaylaterIncludeFee((prev) => !prev)}
                  className={cn(
                    "px-2 py-0.5 text-[11px] rounded border transition-colors cursor-pointer",
                    paylaterIncludeFee
                      ? "erp-callout-caution text-caution font-medium"
                      : "bg-surface text-text-tertiary border-border hover:text-text-primary",
                  )}
                >
                  {copy.feeToggle}
                </button>
              </div>
            )}
            {paymentMethod === "CC" && paylaterTenor > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-border-subtle">
                <div className="flex items-center flex-wrap gap-1">
                  <span className="text-[11px] text-text-tertiary mr-1">
                    {copy.rateLabel}:
                  </span>
                  <button
                    type="button"
                    data-compact="true"
                    disabled={isLocked || submitting}
                    onClick={() => {
                      setCcRateMode("ZERO");
                      setCcIncludeAdminFee(false);
                    }}
                    className={cn(
                      "px-2 py-0.5 text-[11px] rounded border transition-colors cursor-pointer",
                      ccRateMode === "ZERO"
                        ? "bg-accent/15 text-accent border-accent/40 font-medium"
                        : "bg-surface text-text-tertiary border-border hover:text-text-primary",
                    )}
                  >
                    {copy.promoZero}
                  </button>
                  <button
                    type="button"
                    data-compact="true"
                    disabled={isLocked || submitting}
                    onClick={() => {
                      setCcRateMode("SIMPLEPAY");
                      setCcIncludeAdminFee(paylaterTenor >= 12);
                    }}
                    className={cn(
                      "px-2 py-0.5 text-[11px] tabular-nums rounded border transition-colors cursor-pointer",
                      ccRateMode === "SIMPLEPAY"
                        ? "bg-accent/15 text-accent border-accent/40 font-medium"
                        : "bg-surface text-text-tertiary border-border hover:text-text-primary",
                    )}
                  >
                    SimplePay ({paylaterTenor >= 24 ? "0.65%" : paylaterTenor >= 12 ? "0.55%" : "0%"})
                  </button>
                </div>
                <button
                  type="button"
                  data-compact="true"
                  disabled={isLocked || submitting}
                  onClick={() => setCcIncludeAdminFee((prev) => !prev)}
                  className={cn(
                    "px-2 py-0.5 text-[11px] rounded border transition-colors cursor-pointer",
                    ccIncludeAdminFee
                      ? "erp-callout-caution text-caution font-medium"
                      : "bg-surface text-text-tertiary border-border hover:text-text-primary",
                  )}
                >
                  {copy.ccAdminToggle}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Split Bill Counterparty & Ratio */}
        {mode === "SPLIT_BILL" && (
          <div className="p-2.5 rounded-md bg-surface-subtle border border-border flex flex-col gap-2">
            <div className="grid grid-cols-1 2xl:grid-cols-12 gap-2">
              <div className="2xl:col-span-7 relative flex items-center">
                <Users className="w-3.5 h-3.5 text-text-tertiary absolute left-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={counterparty}
                  onChange={(e) => setCounterparty(e.target.value)}
                  placeholder={copy.friendPlaceholder}
                  disabled={isLocked || submitting}
                  className="w-full bg-canvas border border-border rounded pl-8 pr-2.5 py-1 text-[12px] text-text-primary placeholder:text-text-disabled focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-accent"
                />
              </div>
              <div className="2xl:col-span-5 flex items-center gap-1">
                {[
                  { label: "50/50", ratio: 0.5 },
                  { label: "1/3", ratio: 1 / 3 },
                  { label: "1/4", ratio: 0.25 },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    data-compact="true"
                    disabled={isLocked || submitting}
                    onClick={() => {
                      setSplitRatio(opt.ratio);
                      setCustomMyShareInput("");
                    }}
                    className={cn(
                      "flex-1 py-1 text-[11px] rounded border transition-colors cursor-pointer",
                      !customMyShareInput && Math.abs(splitRatio - opt.ratio) < 0.01
                        ? "bg-accent/15 text-accent border-accent/40 font-medium"
                        : "bg-surface text-text-tertiary border-border hover:text-text-primary",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <input
                type="text"
                inputMode="numeric"
                value={customMyShareInput}
                onChange={(e) => {
                  const raw = e.target.value.replace(/\D/g, "");
                  setCustomMyShareInput(
                    raw ? formatAmountDisplay(Number(raw)) : "",
                  );
                }}
                placeholder={copy.mySharePlaceholder}
                disabled={isLocked || submitting}
                className="w-40 bg-canvas border border-border rounded px-2 py-1 text-[11px] font-mono tabular-nums text-text-primary placeholder:text-text-disabled placeholder:font-sans focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-accent"
              />
              {numericAmount > 0 && (
                <div className="flex items-center gap-3 text-text-secondary">
                  <span>
                    {copy.yourShare}:{" "}
                    <span className="font-mono tabular-nums text-text-primary font-medium">
                      {formatRupiah(splitBreakdown.myShare)}
                    </span>
                  </span>
                  <span>
                    {copy.friendOwes}:{" "}
                    <span className="font-mono tabular-nums text-positive font-medium">
                      {formatRupiah(splitBreakdown.theirShare)}
                    </span>
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Live Impact Preview */}
        {numericAmount > 0 && (
          <div className="px-2.5 py-1.5 rounded bg-surface-subtle border border-border-subtle flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-secondary">
            {mode === "OPERATIONAL_REFUND" ? (
              <span className="flex items-center gap-1.5 text-positive">
                <RotateCcw className="w-3 h-3" />
                <span>
                  +{formatRupiah(numericAmount)} · {copy.refundImpact}
                </span>
              </span>
            ) : mode === "OPERATIONAL" && paymentMethod !== "CASH" ? (
              <span>
                {copy.installmentImpact}:{" "}
                <span className="font-mono tabular-nums text-text-primary font-medium">
                  {formatRupiah(txImpact.installmentRp)}
                  {copy.installmentUnit}
                </span>{" "}
                × {paylaterTenor}
                {txImpact.financingCostRp > 0
                  ? ` (${formatRupiah(txImpact.totalPayableRp)}${txImpact.fixedAdminRp > 0 ? `, ${copy.ccAdminNote}` : ""})`
                  : ""}{" "}
                →{" "}
                {formatShortCycleLabel(
                  (selectedCycleOverride ?? suggestedCycle).month,
                  (selectedCycleOverride ?? suggestedCycle).year,
                  locale,
                )}
              </span>
            ) : txImpact.perDayAfter !== null ? (
              <span>
                {copy.impactAfter}:{" "}
                <span
                  className={cn(
                    "font-mono tabular-nums font-medium",
                    txImpact.perDayAfter < 0 ? "text-negative" : "text-text-primary",
                  )}
                >
                  {formatRupiah(txImpact.perDayAfter)}
                </span>
              </span>
            ) : (
              <span>
                {copy.yourShare}:{" "}
                <span className="font-mono tabular-nums text-text-primary font-medium">
                  {formatRupiah(txImpact.outlay)}
                </span>
              </span>
            )}
            {txImpact.hours >= 0.05 && mode !== "OPERATIONAL_REFUND" && (
              <span className="flex items-center gap-1 text-text-tertiary">
                <Clock className="w-3 h-3" />
                <span className="font-mono tabular-nums">
                  {txImpact.hours.toFixed(1)}
                </span>{" "}
                <span>{copy.workHours}</span>
              </span>
            )}
          </div>
        )}

        <button
          type="submit"
          data-testid="record-expense-submit"
          disabled={isLocked || submitting || !label.trim() || numericAmount <= 0}
          className={cn(
            "w-full py-2 px-3 rounded-md text-[13px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed",
            mode === "OPERATIONAL_REFUND"
              ? "erp-btn-secondary"
              : "erp-btn-primary",
          )}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{submitting ? copy.submitting : submitLabel}</span>
        </button>
      </form>
    </section>
  );
}
