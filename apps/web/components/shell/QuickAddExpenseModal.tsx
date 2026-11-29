"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CornerDownLeft, Loader2, X } from "lucide-react";
import {
  commitQuickAdd,
  FixedEssentialCategory,
  parseQuickAdd,
  QuickAddParsedDto,
} from "@/lib/api";
import { usePeriod } from "@/context/PeriodContext";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { usePerspective } from "@/context/PerspectiveContext";
import { formatRupiah } from "@/lib/utils";
import { useLanguage } from "@/context/LanguageContext";
import { useToast } from "@/context/ToastContext";
import { formatCurrencyInput, parseCurrencyInput } from "@/lib/utils";
import { ErpDatePicker } from "@/components/primitives/ErpDatePicker";
import {
  buildExpenseBucketOptions,
  inferExpenseBucketId,
} from "@/components/overview/expense-categories";

interface QuickAddExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function getTodayWibIso(): string {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

function getYesterdayWibIso(): string {
  return new Date(Date.now() + 7 * 3600 * 1000 - 86400000).toISOString().slice(0, 10);
}

export function QuickAddExpenseModal({ isOpen, onClose }: QuickAddExpenseModalProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { month, year } = usePeriod();
  const { isAmountsMasked } = usePrivacyMask();
  const maskRp = (n: number) => formatRupiah(n, isAmountsMasked);
  const { locale } = useLanguage();
  const { toast } = useToast();

  const [input, setInput] = useState("");
  const [overrideKind, setOverrideKind] = useState<"AUTO" | "EXPENSE" | "INCOME" | "RECEIVABLE" | "SPLIT">("AUTO");
  const [overrideMethod, setOverrideMethod] = useState<"AUTO" | "CASH" | "PAYLATER" | "CC">("AUTO");
  const [overrideTenor, setOverrideTenor] = useState<number | null>(null);
  const [overrideRoutine, setOverrideRoutine] = useState<"AUTO" | "NONE" | FixedEssentialCategory>("AUTO");
  const [overrideDateMode, setOverrideDateMode] = useState<"AUTO" | "TODAY" | "YESTERDAY" | "CUSTOM">("AUTO");
  const [customDateIso, setCustomDateIso] = useState<string>(() => getTodayWibIso());
  const [overrideCategory, setOverrideCategory] = useState<string | null>(null);
  const [recentInputs, setRecentInputs] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.sessionStorage.getItem("erp_quick_add_recent");
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? parsed.filter((v): v is string => typeof v === "string" && v.trim().length > 0).slice(0, 3)
        : [];
    } catch {
      return [];
    }
  });
  const [splitCounterparty, setSplitCounterparty] = useState("");
  const [splitTheirShareInput, setSplitTheirShareInput] = useState("");
  const [splitAutoRefund, setSplitAutoRefund] = useState(true);
  const { studioConfig } = usePerspective();

  const bucketOptions = useMemo(
    () => buildExpenseBucketOptions(studioConfig?.categoryBudgets),
    [studioConfig?.categoryBudgets],
  );
  const inferredBucketId = useMemo(
    () => inferExpenseBucketId(input, bucketOptions),
    [input, bucketOptions],
  );
  const activeBucketId = overrideCategory ?? inferredBucketId;

  const [preview, setPreview] = useState<QuickAddParsedDto | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const copy =
    locale === "id"
      ? {
          title: "Studio Catat Cepat",
          subtitle: "Ketik satu baris (pengeluaran, pemasukan, cicilan, atau talangan), tinjau dampak limit harian, lalu tekan Enter.",
          placeholder: "Contoh: kopi kenangan 34rb qris · +bonus 500rb · sate 60rb spaylater 3x",
          save: "Simpan Catatan",
          saving: "Menyimpan...",
          close: "Tutup",
          modeAuto: "Otomatis",
          kindExpense: "Pengeluaran",
          kindIncome: "Pemasukan / Refund",
          kindReceivable: "Piutang / Talangan",
          kindSplit: "Patungan",
          splitFriend: "Nama Teman",
          splitTheir: "Porsi Teman (Rp)",
          splitHalf: "50 / 50",
          splitRefundChk: "Otomatis kembalikan ke budget harian saat teman bayar",
          savedExpense: "Pengeluaran dicatat",
          savedIncome: "Pemasukan dicatat",
          savedReceivable: "Piutang dicatat",
          channelLabel: "Kanal",
          envelopeLabel: "Pos",
          dateLabel: "Tanggal",
          today: "Hari Ini",
          yesterday: "Kemarin",
          customDate: "Pilih Tgl",
          dateAria: "Tanggal Entri",
          categoryLabel: "Kategori",
          quickAmtLabel: "Cepat:",
          recentLabel: "Terakhir:",
          yourShareLabel: "Porsi saya",
          safeImpact: "Dampak Safe-to-Spend",
          creditLanding: "Masuk Tagihan",
          ruleMatched: "Aturan cocok",
        }
      : locale === "zh"
        ? {
            title: "快速记账工作台",
            subtitle: "输入一行消费、额外收入、分期账单或代垫应收，实时预览额度变化后按 Enter 保存。",
            placeholder: "示例: kopi kenangan 34rb qris · +bonus 500k · sate 60k spaylater 3x",
            save: "保存记录",
            saving: "正在保存...",
            close: "关闭",
            modeAuto: "自动识别",
            kindExpense: "支出",
            kindIncome: "收入 / 退款",
            kindReceivable: "应收 / 代垫",
            kindSplit: "AA 分摊",
            splitFriend: "对方姓名",
            splitTheir: "对方应摊金额 (Rp)",
            splitHalf: "均分 50/50",
            splitRefundChk: "对方还款时自动退回每日生活预算",
            savedExpense: "支出已记录",
            savedIncome: "收入已记录",
            savedReceivable: "应收账款已记录",
            channelLabel: "渠道",
            envelopeLabel: "分类池",
            dateLabel: "日期",
            today: "今天",
            yesterday: "昨天",
            customDate: "自选日期",
            dateAria: "交易日期",
            categoryLabel: "分类标签",
            quickAmtLabel: "快捷金额:",
            recentLabel: "最近记录:",
            yourShareLabel: "我方承担",
            safeImpact: "今日安全额度影响",
            creditLanding: "入账周期",
            ruleMatched: "匹配规则",
          }
        : {
            title: "Quick Entry Studio",
            subtitle: "Type an expense, income/refund, PayLater split, or receivable, check live daily impact, and press Enter.",
            placeholder: "e.g. kopi kenangan 34rb qris · +bonus 500k · sate 60k spaylater 3x",
            save: "Save Entry",
            saving: "Saving...",
            close: "Close",
            modeAuto: "Auto",
            kindExpense: "Expense",
            kindIncome: "Income / Refund",
            kindReceivable: "Receivable",
            kindSplit: "Split Bill",
            splitFriend: "Friend Name",
            splitTheir: "Friend Share (Rp)",
            splitHalf: "50 / 50",
            splitRefundChk: "Auto-credit daily budget when repaid",
            savedExpense: "Expense recorded",
            savedIncome: "Income recorded",
            savedReceivable: "Receivable recorded",
            channelLabel: "Method",
            envelopeLabel: "Pool",
            dateLabel: "Date",
            today: "Today",
            yesterday: "Yesterday",
            customDate: "Custom",
            dateAria: "Entry Date",
            categoryLabel: "Category",
            quickAmtLabel: "Quick:",
            recentLabel: "Recent:",
            yourShareLabel: "Your share",
            safeImpact: "Daily Pace Impact",
            creditLanding: "Billing Cycle",
            ruleMatched: "Matched Rule",
          };

  const hintChips =
    overrideKind === "INCOME"
      ? ["+bonus project 500rb", "refund gojek 25rb", "freelance 1.5jt"]
      : overrideKind === "RECEIVABLE"
        ? ["talangin dika 150rb", "pinjam rina 200rb piutang"]
        : overrideKind === "SPLIT"
          ? ["makan berdua dika 200rb qris", "ngopi bareng rina 120rb"]
          : [
              "kopi kenangan 34rb qris",
              "topup krl commuter 50rb kemarin",
              "makan sate 60rb spaylater 3x",
            ];

  const resetAll = () => {
    setInput("");
    setOverrideKind("AUTO");
    setOverrideMethod("AUTO");
    setOverrideTenor(null);
    setOverrideRoutine("AUTO");
    setOverrideCategory(null);
    setOverrideDateMode("AUTO");
    setCustomDateIso(getTodayWibIso());
    setSplitCounterparty("");
    setSplitTheirShareInput("");
    setSplitAutoRefund(true);
    setPreview(null);
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
      requestAnimationFrame(() => inputRef.current?.focus());
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const buildPayload = () => {
    const dateIso =
      overrideDateMode === "TODAY"
        ? getTodayWibIso()
        : overrideDateMode === "YESTERDAY"
          ? getYesterdayWibIso()
          : overrideDateMode === "CUSTOM"
            ? customDateIso
            : undefined;
    const effectiveKindPatch =
      overrideKind === "SPLIT"
        ? "EXPENSE"
        : overrideKind !== "AUTO"
          ? overrideKind
          : undefined;
    const totalAmt = preview?.amountRp ?? 0;
    const theirShare = parseCurrencyInput(splitTheirShareInput);
    const myShare = Math.max(0, totalAmt - theirShare);
    return {
      input: input.trim(),
      month,
      year,
      ...(effectiveKindPatch ? { overrideKind: effectiveKindPatch } : {}),
      ...(overrideMethod !== "AUTO" ? { overridePaymentMethod: overrideMethod } : {}),
      ...(overrideTenor !== null ? { overrideTenorMonths: overrideTenor } : {}),
      ...(overrideCategory ? { overrideCategory } : {}),
      ...(overrideRoutine === "NONE"
        ? { overrideFixedEssentialCategory: null }
        : overrideRoutine !== "AUTO"
          ? { overrideFixedEssentialCategory: overrideRoutine }
          : {}),
      ...(dateIso ? { overrideDateIso: dateIso } : {}),
      ...(overrideKind === "SPLIT" && splitCounterparty.trim() && theirShare >= 100
        ? {
            splitCounterparty: splitCounterparty.trim(),
            splitMyShareRp: myShare,
            splitTheirShareRp: theirShare,
            splitAutoRefund,
            splitRefundTargetPool: "DAILY_OPERATIONAL" as const,
          }
        : {}),
    };
  };

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = input.trim();
    if (!trimmed) {
      setPreview(null);
      setIsParsing(false);
      return;
    }
    setIsParsing(true);
    const timer = setTimeout(() => {
      parseQuickAdd(buildPayload()).then((res) => {
        setIsParsing(false);
        if (res) setPreview(res);
      });
    }, 140);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, isOpen, month, year, overrideKind, overrideMethod, overrideTenor, overrideRoutine, overrideCategory, overrideDateMode, customDateIso]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isSubmitting) return;
    setIsSubmitting(true);
    const submittedText = input.trim();
    const res = await commitQuickAdd(buildPayload());
    setIsSubmitting(false);
    if (res.success && res.parsed) {
      setRecentInputs((prev) => {
        const next = [submittedText, ...prev.filter((item) => item !== submittedText)].slice(0, 3);
        try {
          window.sessionStorage.setItem("erp_quick_add_recent", JSON.stringify(next));
        } catch {
          // Ignore storage errors in restricted environments
        }
        return next;
      });
      window.dispatchEvent(new Event("erp:data-mutated"));
      router.refresh();
      const titleMsg =
        res.committedKind === "RECEIVABLE"
          ? copy.savedReceivable
          : res.parsed.kind === "INCOME"
            ? copy.savedIncome
            : copy.savedExpense;
      toast({
        title: titleMsg,
        description: `${res.parsed.label} · ${maskRp(res.parsed.amountRp)}`,
        variant: "success",
      });
      resetAll();
      onClose();
    } else {
      toast({
        title: copy.title,
        description: res.error || preview?.errorReason || "Check amount and description.",
        variant: "error",
      });
    }
  };

  const activeKind = preview?.kind ?? (overrideKind === "AUTO" ? "EXPENSE" : overrideKind);
  const activeMethod = preview?.paymentMethod ?? (overrideMethod === "AUTO" ? "CASH" : overrideMethod);

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="erp-dialog w-[min(94vw,600px)] max-h-[86dvh]"
      aria-labelledby="quick-add-dialog-title"
    >
      <form onSubmit={handleSubmit} className="flex flex-col max-h-[86dvh] overflow-hidden">
        {/* Sticky Header */}
        <div className="px-5 pt-5 pb-3 border-b border-border-subtle flex items-start justify-between gap-3 shrink-0">
          <div>
            <h2 id="quick-add-dialog-title" className="text-sm font-sans font-semibold text-text-primary">
              {copy.title}
            </h2>
            <p className="text-xs font-sans text-text-tertiary mt-0.5">{copy.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded text-text-tertiary hover:text-text-primary hover:bg-surface-hover cursor-pointer"
            aria-label={copy.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Studio Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Mode Tabs */}
          <div className="inline-flex flex-wrap p-0.5 rounded-lg bg-surface-subtle border border-border-subtle gap-0.5">
            {(
              [
                { key: "AUTO", label: copy.modeAuto },
                { key: "EXPENSE", label: copy.kindExpense },
                { key: "SPLIT", label: copy.kindSplit },
                { key: "INCOME", label: copy.kindIncome },
                { key: "RECEIVABLE", label: copy.kindReceivable },
              ] as const
            ).map((m) => (
              <button
                key={m.key}
                type="button"
                data-compact="true"
                onClick={() => setOverrideKind(m.key)}
                className={`px-2.5 py-1 rounded-md text-xs font-sans font-medium transition-colors cursor-pointer ${
                  overrideKind === m.key
                    ? "bg-surface text-text-primary shadow-xs"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={copy.placeholder}
            className="w-full px-3.5 py-2.5 rounded-lg border border-border-strong bg-canvas text-sm font-sans text-text-primary placeholder:text-text-disabled focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          />

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-sans text-text-tertiary">{copy.quickAmtLabel}</span>
            {["15k", "25k", "50k", "100k", "250k"].map((chip) => (
              <button
                key={chip}
                type="button"
                data-compact="true"
                onClick={() => {
                  const trimmed = input.trim();
                  const replaced = /\b\d+(?:[.,]\d+)?(?:k|rb|ribu|jt|juta)?\s*$/i.test(trimmed)
                    ? trimmed.replace(/\b\d+(?:[.,]\d+)?(?:k|rb|ribu|jt|juta)?\s*$/i, chip)
                    : trimmed
                      ? `${trimmed} ${chip}`
                      : chip;
                  setInput(replaced);
                  inputRef.current?.focus();
                }}
                className="px-2 py-0.5 rounded border border-border-subtle bg-surface-subtle text-[11px] tabular-nums text-text-secondary hover:text-text-primary hover:border-border-strong cursor-pointer transition-colors"
              >
                {chip}
              </button>
            ))}
          </div>

          {overrideKind === "SPLIT" && (
            <div className="rounded-lg border border-border-subtle bg-surface-subtle/40 p-3 space-y-2.5 text-xs font-sans">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-text-tertiary mb-1">{copy.splitFriend}</label>
                  <input
                    type="text"
                    value={splitCounterparty}
                    onChange={(e) => setSplitCounterparty(e.target.value)}
                    placeholder="Dika"
                    className="w-full px-2.5 py-1.5 rounded border border-border bg-canvas text-xs text-text-primary"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="text-[11px] text-text-tertiary">{copy.splitTheir}</label>
                    {preview?.amountRp ? (
                      <div className="flex items-center gap-1.5">
                        {[
                          { label: "50/50", theirFraction: 0.5 },
                          { label: "1/3", theirFraction: 2 / 3 },
                          { label: "1/4", theirFraction: 0.75 },
                        ].map((opt) => (
                          <button
                            key={opt.label}
                            type="button"
                            data-compact="true"
                            onClick={() =>
                              setSplitTheirShareInput(
                                formatCurrencyInput(Math.round(preview.amountRp * opt.theirFraction)),
                              )
                            }
                            className="text-[11px] text-accent hover:underline cursor-pointer"
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={splitTheirShareInput}
                    onChange={(e) => setSplitTheirShareInput(formatCurrencyInput(e.target.value))}
                    placeholder="100.000"
                    className="w-full px-2.5 py-1.5 rounded border border-border bg-canvas font-mono tabular-nums text-xs text-text-primary"
                  />
                </div>
              </div>
              {preview?.amountRp ? (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] text-text-secondary">
                  <span>
                    {copy.yourShareLabel}:{" "}
                    <span className="font-mono tabular-nums text-text-primary font-medium">
                      {maskRp(Math.max(0, preview.amountRp - parseCurrencyInput(splitTheirShareInput)))}
                    </span>
                  </span>
                  <span>
                    {copy.splitTheir}:{" "}
                    <span className="font-mono tabular-nums text-positive font-medium">
                      {maskRp(parseCurrencyInput(splitTheirShareInput))}
                    </span>
                  </span>
                </div>
              ) : null}
              <label className="inline-flex items-center gap-2 text-[11px] text-text-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={splitAutoRefund}
                  onChange={(e) => setSplitAutoRefund(e.target.checked)}
                />
                <span>{copy.splitRefundChk}</span>
              </label>
            </div>
          )}

          {/* Live Parsed & Financial Impact Preview */}
          {preview && (
            <div className="rounded-lg border border-border-subtle bg-surface-subtle/60 p-3.5 space-y-2.5 text-xs font-sans">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded font-medium ${
                      preview.kind === "RECEIVABLE"
                        ? "bg-caution/15 text-caution"
                        : preview.kind === "INCOME"
                          ? "bg-positive/15 text-positive"
                          : "bg-accent/15 text-accent"
                    }`}
                  >
                    {preview.kind === "RECEIVABLE"
                      ? copy.kindReceivable
                      : preview.kind === "INCOME"
                        ? copy.kindIncome
                        : copy.kindExpense}
                  </span>
                  <span className="font-semibold text-text-primary">{preview.label || "-"}</span>
                  <span className="text-text-tertiary">
                    {preview.paymentMethod}
                    {preview.tenorMonths > 1 ? ` · ${preview.tenorMonths}x` : ""}
                    {preview.category ? ` · ${preview.category}` : ""}
                    {preview.dateIso ? ` · ${preview.dateIso}` : ""}
                  </span>
                </div>
                <span className="font-mono tabular-nums font-semibold text-sm text-text-primary">
                  {preview.amountRp > 0 ? maskRp(preview.amountRp) : "Rp 0"}
                </span>
              </div>

              {(preview.matchedRule?.ruleName || preview.impactPreview) && (
                <div className="pt-2 border-t border-border-subtle flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  {preview.matchedRule?.ruleName ? (
                    <span className="text-positive font-medium">
                      {copy.ruleMatched}: {preview.matchedRule.ruleName}
                    </span>
                  ) : (
                    <span className="text-text-tertiary">{preview.category}</span>
                  )}

                  {preview.impactPreview?.mode === "PACING_DELTA" && (
                    <span className="font-mono tabular-nums text-text-secondary">
                      {copy.safeImpact}: {maskRp(preview.impactPreview.safeToSpendBeforeRp ?? 0)} -&gt;{" "}
                      <strong
                        className={
                          (preview.impactPreview.deltaPerDayRp ?? 0) >= 0
                            ? "text-positive"
                            : "text-text-primary"
                        }
                      >
                        {maskRp(preview.impactPreview.safeToSpendAfterRp ?? 0)}/day
                      </strong>
                    </span>
                  )}

                  {preview.impactPreview?.mode === "CREDIT_CUTOFF" && (
                    <span className="font-mono tabular-nums text-text-secondary">
                      {copy.creditLanding}:{" "}
                      <strong className="text-text-primary">
                        {preview.impactPreview.landingPeriodLabel}
                      </strong>{" "}
                      ({maskRp(preview.impactPreview.monthlyInstallmentRp ?? 0)}/mo
                      {preview.impactPreview.postPurchaseDsrPct != null
                        ? ` · DSR ${preview.impactPreview.postPurchaseDsrPct}%`
                        : ""}
                      )
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Interactive Override Controls */}
          <div className="space-y-2.5 text-xs font-sans">
            {activeKind !== "INCOME" && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-text-tertiary w-14 shrink-0">
                  {copy.channelLabel}
                </span>
                {(
                  [
                    { k: "CASH", lbl: "Cash / QRIS" },
                    { k: "PAYLATER", lbl: "PayLater" },
                    { k: "CC", lbl: "Credit Card" },
                  ] as const
                ).map((ch) => {
                  const selected = overrideMethod === ch.k || (overrideMethod === "AUTO" && activeMethod === ch.k);
                  return (
                    <button
                      key={ch.k}
                      type="button"
                      data-compact="true"
                      onClick={() =>
                        setOverrideMethod(overrideMethod === ch.k ? "AUTO" : ch.k)
                      }
                      className={`px-2.5 py-1 rounded border text-[11px] font-sans font-medium cursor-pointer transition-colors ${
                        selected
                          ? "border-accent bg-accent/15 text-accent"
                          : "border-border-subtle bg-surface-subtle text-text-secondary hover:text-text-primary"
                      }`}
                    >
                      {ch.lbl}
                    </button>
                  );
                })}

                {(activeMethod === "PAYLATER" || activeMethod === "CC") && (
                  <div className="inline-flex items-center gap-1 ml-1">
                    {[1, 3, 6, 12].map((tx) => {
                      const selTenor = (overrideTenor ?? preview?.tenorMonths ?? 1) === tx;
                      return (
                        <button
                          key={tx}
                          type="button"
                          data-compact="true"
                          onClick={() => setOverrideTenor(tx)}
                          className={`px-2 py-0.5 rounded border text-[11px] font-mono tabular-nums cursor-pointer ${
                            selTenor
                              ? "border-accent bg-accent/15 text-accent font-semibold"
                              : "border-border-subtle text-text-tertiary hover:text-text-primary"
                          }`}
                        >
                          {tx}x
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {activeKind === "EXPENSE" && activeMethod === "CASH" && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-text-tertiary w-14 shrink-0">
                  {copy.envelopeLabel}
                </span>
                {(
                  [
                    { k: "NONE", lbl: "Daily Living" },
                    { k: "TRANSPORT", lbl: "Transport" },
                    { k: "INTERNET", lbl: "Internet" },
                    { k: "VAPE", lbl: "Vape / Nicotine" },
                    { k: "HAIRCUT", lbl: "Haircut" },
                  ] as const
                ).map((env) => {
                  const currentRoutine = preview?.fixedEssentialCategory ?? "NONE";
                  const selected =
                    overrideRoutine === env.k ||
                    (overrideRoutine === "AUTO" && currentRoutine === env.k);
                  return (
                    <button
                      key={env.k}
                      type="button"
                      data-compact="true"
                      onClick={() =>
                        setOverrideRoutine(overrideRoutine === env.k ? "AUTO" : env.k)
                      }
                      className={`px-2.5 py-1 rounded border text-[11px] font-sans cursor-pointer transition-colors ${
                        selected
                          ? "border-accent bg-accent/15 text-accent font-medium"
                          : "border-border-subtle bg-surface-subtle text-text-secondary hover:text-text-primary"
                      }`}
                    >
                      {env.lbl}
                    </button>
                  );
                })}
              </div>
            )}

            {activeKind !== "INCOME" && activeKind !== "RECEIVABLE" && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-text-tertiary w-14 shrink-0">
                  {copy.categoryLabel}
                </span>
                {bucketOptions.map((opt) => {
                  const selected = activeBucketId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-compact="true"
                      onClick={() =>
                        setOverrideCategory(overrideCategory === opt.id ? null : opt.id)
                      }
                      className={`px-2 py-0.5 rounded border text-[11px] font-sans cursor-pointer transition-colors ${
                        selected
                          ? "border-accent bg-accent/15 text-accent font-medium"
                          : "border-border-subtle bg-surface-subtle text-text-secondary hover:text-text-primary"
                      }`}
                    >
                      {opt.label[locale]}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-text-tertiary w-14 shrink-0">
                {copy.dateLabel}
              </span>
              {(
                [
                  { k: "TODAY", lbl: copy.today },
                  { k: "YESTERDAY", lbl: copy.yesterday },
                  { k: "CUSTOM", lbl: copy.customDate },
                ] as const
              ).map((d) => (
                <button
                  key={d.k}
                  type="button"
                  data-compact="true"
                  onClick={() =>
                    setOverrideDateMode(overrideDateMode === d.k ? "AUTO" : d.k)
                  }
                  className={`px-2.5 py-1 rounded border text-[11px] font-sans cursor-pointer transition-colors ${
                    overrideDateMode === d.k
                      ? "border-accent bg-accent/15 text-accent font-medium"
                      : "border-border-subtle bg-surface-subtle text-text-secondary hover:text-text-primary"
                  }`}
                >
                  {d.lbl}
                </button>
              ))}
              {overrideDateMode === "CUSTOM" && (
                <ErpDatePicker
                  compact
                  value={customDateIso}
                  onChange={(iso) => {
                    if (iso) setCustomDateIso(iso);
                  }}
                  ariaLabel={copy.dateAria}
                />
              )}
            </div>
          </div>

          {recentInputs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-sans text-text-tertiary">{copy.recentLabel}</span>
              {recentInputs.map((item) => (
                <button
                  key={item}
                  type="button"
                  data-compact="true"
                  onClick={() => setInput(item)}
                  className="px-2 py-0.5 rounded border border-border-subtle bg-surface-subtle text-[11px] font-sans text-text-primary hover:border-border-strong cursor-pointer transition-colors truncate max-w-[200px]"
                >
                  {item}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-1.5 pt-1">
            {hintChips.map((sample) => (
              <button
                key={sample}
                type="button"
                data-compact="true"
                onClick={() => setInput(sample)}
                className="px-2 py-1 rounded border border-border-subtle bg-surface-subtle text-[11px] font-sans text-text-secondary hover:text-text-primary hover:border-border-strong cursor-pointer transition-colors"
              >
                {sample}
              </button>
            ))}
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="px-5 py-3.5 border-t border-border-subtle flex items-center justify-between shrink-0 bg-canvas/40">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-sans text-text-tertiary">
            <CornerDownLeft className="w-3.5 h-3.5" />
            <span>Ctrl+Shift+Space</span>
            {isParsing && <Loader2 className="w-3 h-3 animate-spin ml-1" />}
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="erp-btn-secondary px-3 py-1.5 rounded text-xs font-sans font-medium cursor-pointer"
            >
              {copy.close}
            </button>
            <button
              type="submit"
              disabled={!preview?.valid || isSubmitting}
              className="erp-btn-primary inline-flex items-center gap-1.5 px-4 py-1.5 rounded text-xs font-sans font-medium cursor-pointer disabled:opacity-50"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isSubmitting ? copy.saving : copy.save}</span>
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
