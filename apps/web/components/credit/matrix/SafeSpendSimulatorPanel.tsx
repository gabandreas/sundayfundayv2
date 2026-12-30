"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  X,
} from "lucide-react";
import {
  CreditLimitCalculationResult,
  CutoffMonthImpactDto,
  CutoffSimulateResponse,
  LiabilityMatrixResponse,
  createCardCharge,
  createExpenseTransaction,
  createLineItem,
  createWishlistItem,
  simulateCutoffApi,
} from "@/lib/api";
import {
  formatCurrencyInput,
  formatRupiah,
  getJakartaDateParts,
  parseCurrencyInput,
  resolveInstrumentCutoffDayClient,
} from "@/lib/utils";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { usePrivacyGuard } from "@/hooks/usePrivacyGuard";
import { usePerspective } from "@/context/PerspectiveContext";
import { useLanguage } from "@/context/LanguageContext";
import { useToast } from "@/context/ToastContext";
import { usePeriod } from "@/context/PeriodContext";
import { ErpDatePicker } from "@/components/primitives/ErpDatePicker";

interface SafeSpendSimulatorPanelProps {
  isOpen: boolean;
  onClose: () => void;
  matrix: LiabilityMatrixResponse;
  currentMonth: number;
  currentYear: number;
  limitData?: CreditLimitCalculationResult | null;
}

type SimulatorInstrument = "PAYLATER" | "CREDIT_CARD" | "SPINJAM" | "CASH";
type RateMode = "ZERO" | "SPAYLATER_245" | "PERMATA_SIMPLEPAY" | "CUSTOM";

function formatMonthYear(month: number, year: number, locale: string): string {
  const dt = new Date(year, month - 1, 1);
  return dt.toLocaleDateString(
    locale === "id" ? "id-ID" : locale === "zh" ? "zh-CN" : "en-US",
    { month: "short", year: "numeric" },
  );
}

function formatDayMonth(isoDate: string, locale: string): string {
  const parsed = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString(
    locale === "id" ? "id-ID" : locale === "zh" ? "zh-CN" : "en-US",
    { day: "numeric", month: "short", year: "numeric" },
  );
}

export function SafeSpendSimulatorPanel({
  isOpen,
  onClose,
  matrix,
  currentMonth,
  currentYear,
  limitData = null,
}: SafeSpendSimulatorPanelProps) {
  const router = useRouter();
  const { locale } = useLanguage();
  const { toast } = useToast();
  const { refreshPeriod } = usePeriod();
  const { isAmountsMasked } = usePrivacyMask();
  const { requireUnmasked } = usePrivacyGuard();
  const { studioConfig } = usePerspective();

  const currentColIdx = Math.max(
    0,
    matrix.columns.findIndex(
      (c) => c.month === currentMonth && c.year === currentYear,
    ),
  );
  const horizonCols = matrix.columns.slice(currentColIdx, currentColIdx + 6);
  const todayIso = useMemo(() => getJakartaDateParts().isoDate, []);
  const doubleDateIso = `${currentYear}-12-12`;

  const [description, setDescription] = useState("");
  const [principalRaw, setPrincipalRaw] = useState("500.000");
  const [instrument, setInstrument] = useState<SimulatorInstrument>("PAYLATER");
  const [tenor, setTenor] = useState<number>(3);
  const [rateMode, setRateMode] = useState<RateMode>("ZERO");
  const [customRateInput, setCustomRateInput] = useState("2.45");
  const [includeHandlingFee, setIncludeHandlingFee] = useState(false);
  const [includeFixedAdminFee, setIncludeFixedAdminFee] = useState(false);
  const [purchaseDate, setPurchaseDate] = useState(() => getJakartaDateParts().isoDate);
  const [holdPastCutoff, setHoldPastCutoff] = useState(false);
  const [windfallRaw, setWindfallRaw] = useState("0");
  const [windfallColKey, setWindfallColKey] = useState(
    horizonCols[1]?.key ?? horizonCols[0]?.key ?? "",
  );
  const [showAllMonths, setShowAllMonths] = useState(false);
  const [cutoffAdvice, setCutoffAdvice] = useState<CutoffSimulateResponse | null>(
    null,
  );
  const [isLoadingSim, setIsLoadingSim] = useState(false);
  const [isSavingWishlist, setIsSavingWishlist] = useState(false);
  const [isCommitting, setIsCommitting] = useState(false);

  const principal = parseCurrencyInput(principalRaw);
  const windfall = parseCurrencyInput(windfallRaw);

  const creditCardInst = useMemo(
    () =>
      (studioConfig?.instrumentsTable ?? []).find(
        (i) => i.active && i.type === "CREDIT_CARD",
      ),
    [studioConfig],
  );
  const ccTiers = useMemo(
    () =>
      creditCardInst?.installmentTiers ?? [
        { tenorMonths: 3, monthlyInterestPct: 0, fixedAdminFeeRp: 0 },
        { tenorMonths: 6, monthlyInterestPct: 0, fixedAdminFeeRp: 0 },
        { tenorMonths: 12, monthlyInterestPct: 0.55, fixedAdminFeeRp: 25000 },
        { tenorMonths: 18, monthlyInterestPct: 0.55, fixedAdminFeeRp: 25000 },
        { tenorMonths: 24, monthlyInterestPct: 0.65, fixedAdminFeeRp: 25000 },
        { tenorMonths: 36, monthlyInterestPct: 0.65, fixedAdminFeeRp: 25000 },
      ],
    [creditCardInst],
  );
  const ccMinPrincipalRp = creditCardInst?.minInstallmentPrincipalRp ?? 500000;
  const ccAdminFeeDefaultRp = creditCardInst?.conversionAdminFeeRp ?? 25000;
  const ccEarlyCancelFeeRp = creditCardInst?.earlyTerminationFeeRp ?? 350000;
  const matchedCcTier = useMemo(
    () => ccTiers.find((t) => t.tenorMonths === tenor),
    [ccTiers, tenor],
  );

  const activeRatePct = useMemo(() => {
    if (instrument === "CASH") return 0;
    if (rateMode === "ZERO") return 0;
    if (rateMode === "SPAYLATER_245") return 2.45;
    if (rateMode === "PERMATA_SIMPLEPAY") {
      return (
        matchedCcTier?.monthlyInterestPct ??
        (tenor >= 24 ? 0.65 : tenor >= 12 ? 0.55 : 0)
      );
    }
    const parsed = parseFloat(customRateInput.replace(",", "."));
    return Number.isFinite(parsed) && parsed > 0 ? Math.min(20, parsed) : 0;
  }, [instrument, rateMode, matchedCcTier, tenor, customRateInput]);

  const activeFeePct =
    instrument === "CASH" || instrument === "CREDIT_CARD" || !includeHandlingFee
      ? 0
      : 1;

  const activeFixedAdminFeeRp =
    instrument === "CREDIT_CARD" && tenor > 1 && includeFixedAdminFee
      ? ccAdminFeeDefaultRp
      : 0;

  const copy = useMemo(() => {
    if (locale === "id") {
      return {
        title: "Cek Kuat Beli & Simulasi Cicilan",
        subtitle:
          "Uji dampak tanggal beli, cutoff tagihan, bunga cicilan, dan kecukupan tabungan sebelum checkout.",
        closeAria: "Tutup simulator",
        itemLabel: "Nama Barang",
        itemPlaceholder: "Mis. Sepatu Reebok, Tiket",
        defaultItemTitle: "Rencana Pembelian",
        amountLabel: "Harga Barang (Rp)",
        instrumentLabel: "Metode Bayar",
        instruments: {
          PAYLATER: "SPayLater",
          CREDIT_CARD: "Kartu Kredit",
          SPINJAM: "Pinjaman",
          CASH: "Cash",
        },
        tenorLabel: "Tenor",
        dateLabel: "Tanggal Beli",
        todayChip: "Hari Ini",
        promoChip: "12.12",
        schemeLabel: "Skema Cicilan",
        promoZero: "0% Promo",
        std245: "2,45%/bln",
        simplePayChip: "SimplePay (0,55% / 0,65%)",
        fixedAdminChip: "+Rp 25.000 Admin Bln 1",
        month1AdminNote: "bln 1",
        ccRuleNote: "Cutoff tgl 25 -> jatuh tempo tgl 11 · Admin Rp 25rb di bulan 1 · Tanpa cashback · Penalti batal dini",
        ccMinWarn: "Nominal minimal konversi SimplePay Permata adalah",
        customRate: "Custom %",
        handlingFeeChip: "+1% Biaya Penanganan",
        costPrice: "Harga Pokok",
        costFinance: "Total Bunga & Biaya",
        costTotal: "Total Tagihan",
        costMonthly: "Cicilan per Bulan",
        verdictTitles: {
          SAFE: "Aman & Masuk Budget",
          WAIT_PAST_CUTOFF: "Tunggu Lewat Cutoff",
          CAUTION: "Masuk tapi Ketat",
          OVER_LIMIT: "Belum Aman Bulan Ini",
        },
        safeActionLabel: "Pakai Tanggal Aman",
        holdToggleOn: "Kembalikan ke Tanggal Awal",
        holdToggleOff: "Simulasikan Geser +1 Siklus",
        windfallLabel: "Bantuan Dana / THR:",
        applyTo: "Pakai di",
        saveWishlistBtn: "Simpan ke Wishlist",
        savingWishlist: "Menyimpan...",
        commitBtn: "Catat Langsung ke Cicilan",
        commitCashBtn: "Catat Pengeluaran Cash",
        committing: "Mencatat...",
        monthlyHeading: "Dampak Cashflow Sepanjang Tenor",
        monthlySub: "Setiap bulan harus tetap menjaga tabungan inti tanpa defisit.",
        showAllBtn: "Lihat semua bulan",
        collapseBtn: "Ringkas 6 bulan",
        statusLabels: {
          SAFE: "Aman",
          TIGHT: "Ketat",
          ERODES_SAVINGS: "Potong Tabungan",
          DEFICIT: "Defisit",
          LOCKED: "Terkunci",
        },
        obligationsAfter: "Tagihan",
        savingsLabel: "Tabungan Inti",
        surplusLeft: "Sisa Self-Reward",
        savedWishlistOk: "Disimpan ke Wishlist",
        savedInstallmentOk: "Berhasil dicatat ke jadwal tagihan",
        savedCashOk: "Pengeluaran cash dicatat",
        saveErr: "Gagal menyimpan data.",
      };
    }
    if (locale === "zh") {
      return {
        title: "购买可行性与分期测算",
        subtitle: "下单前测算交易日账单截止、分期利息与各月现金流承受能力。",
        closeAria: "关闭测算面板",
        itemLabel: "计划购买物品",
        itemPlaceholder: "例如：Reebok 跑鞋",
        defaultItemTitle: "计划消费",
        amountLabel: "商品价格 (Rp)",
        instrumentLabel: "支付方式",
        instruments: {
          PAYLATER: "SPayLater",
          CREDIT_CARD: "信用卡",
          SPINJAM: "现金贷",
          CASH: "现金",
        },
        tenorLabel: "分期期数",
        dateLabel: "购买日期",
        todayChip: "今天",
        promoChip: "12.12",
        schemeLabel: "分期费率方案",
        promoZero: "0% 免息",
        std245: "2.45%/月",
        simplePayChip: "SimplePay (0.55% / 0.65%)",
        fixedAdminChip: "+Rp 25.000 首期手续费",
        month1AdminNote: "首期另计",
        ccRuleNote: "25日出账 -> 次月11日到期 · 首期一次性手续费 Rp 25rb · 分期无返现 · 提前取消违约金",
        ccMinWarn: "Permata SimplePay 分期最低金额为",
        customRate: "自定义 %",
        handlingFeeChip: "+1% 手续费",
        costPrice: "商品本金",
        costFinance: "利息与手续费",
        costTotal: "应付总额",
        costMonthly: "每期月供",
        verdictTitles: {
          SAFE: "预算安全可行",
          WAIT_PAST_CUTOFF: "建议过截止日再买",
          CAUTION: "可负担但偏紧",
          OVER_LIMIT: "当月预算吃紧",
        },
        safeActionLabel: "改用安全日期",
        holdToggleOn: "恢复原购买日",
        holdToggleOff: "模拟延后 1 个账期",
        windfallLabel: "额外资金/奖金抵扣:",
        applyTo: "用于",
        saveWishlistBtn: "存入心愿单",
        savingWishlist: "保存中...",
        commitBtn: "直接记入分期账单",
        commitCashBtn: "记录现金支出",
        committing: "记录中...",
        monthlyHeading: "分期全程现金流影响",
        monthlySub: "逐月检查核心储蓄是否受损以及债务占比。",
        showAllBtn: "展开全部月份",
        collapseBtn: "收起至 6 个月",
        statusLabels: {
          SAFE: "安全",
          TIGHT: "偏紧",
          ERODES_SAVINGS: "动用储蓄",
          DEFICIT: "赤字",
          LOCKED: "已锁定",
        },
        obligationsAfter: "账单合计",
        savingsLabel: "核心储蓄",
        surplusLeft: "剩余机动资金",
        savedWishlistOk: "已保存到心愿单",
        savedInstallmentOk: "已写入分期还款计划",
        savedCashOk: "现金支出已记录",
        saveErr: "保存失败。",
      };
    }
    return {
      title: "Can I Afford This? · Purchase & Cutoff Check",
      subtitle:
        "Check bill cutoff routing, installment pricing, and multi-month savings safety before checkout.",
      closeAria: "Close simulator",
      itemLabel: "Planned Item",
      itemPlaceholder: "e.g. Reebok Shoes, Desk",
      defaultItemTitle: "Planned Purchase",
      amountLabel: "Item Price (Rp)",
      instrumentLabel: "Payment Method",
      instruments: {
        PAYLATER: "SPayLater",
        CREDIT_CARD: "Credit Card",
        SPINJAM: "Loan",
        CASH: "Cash",
      },
      tenorLabel: "Tenor",
      dateLabel: "Purchase Date",
      todayChip: "Today",
      promoChip: "12.12",
      schemeLabel: "Financing Scheme",
      promoZero: "0% Promo",
      std245: "2.45%/mo",
      simplePayChip: "SimplePay (0.55% / 0.65%)",
      fixedAdminChip: "+Rp 25,000 Mo-1 Admin",
      month1AdminNote: "mo 1",
      ccRuleNote: "Cutoff 25th -> due 11th · Rp 25k admin in month 1 · No cashback on converted plans · Early cancel fee",
      ccMinWarn: "Minimum principal for Permata SimplePay conversion is",
      customRate: "Custom %",
      handlingFeeChip: "+1% Handling Fee",
      costPrice: "Item Principal",
      costFinance: "Interest & Fee",
      costTotal: "Total Payable",
      costMonthly: "Monthly Installment",
      verdictTitles: {
        SAFE: "Safe to Buy",
        WAIT_PAST_CUTOFF: "Wait Past Cutoff",
        CAUTION: "Manageable but Tight",
        OVER_LIMIT: "Stretched Across Tenor",
      },
      safeActionLabel: "Apply Safe Date",
      holdToggleOn: "Revert to Purchase Date",
      holdToggleOff: "Simulate Hold +1 Cycle",
      windfallLabel: "Bonus / THR Offset:",
      applyTo: "Apply to",
      saveWishlistBtn: "Save to Wishlist",
      savingWishlist: "Saving...",
      commitBtn: "Record to Installments",
      commitCashBtn: "Record Cash Expense",
      committing: "Recording...",
      monthlyHeading: "Cashflow Impact Across Full Tenor",
      monthlySub: "Checks whether Core Savings remain intact without triggering deficit.",
      showAllBtn: "Show all months",
      collapseBtn: "Collapse to 6 months",
      statusLabels: {
        SAFE: "Safe",
        TIGHT: "Tight",
        ERODES_SAVINGS: "Erodes Savings",
        DEFICIT: "Deficit",
        LOCKED: "Locked",
      },
      obligationsAfter: "Bills After",
      savingsLabel: "Core Savings",
      surplusLeft: "Self-Reward Left",
      savedWishlistOk: "Saved to Wishlist",
      savedInstallmentOk: "Installment schedule recorded",
      savedCashOk: "Cash expense recorded",
      saveErr: "Failed to save entry.",
    };
  }, [locale]);

  useEffect(() => {
    if (!isOpen || principal <= 0) {
      setCutoffAdvice(null);
      return;
    }
    let cancelled = false;
    setIsLoadingSim(true);
    const timer = setTimeout(async () => {
      const apiInst =
        instrument === "PAYLATER"
          ? "SPAYLATER"
          : instrument === "CREDIT_CARD"
            ? "CREDIT_CARD"
            : instrument === "SPINJAM"
              ? "SPINJAM"
              : "CASH";
      const res = await simulateCutoffApi({
        title: description.trim() || copy.defaultItemTitle,
        instrument: apiInst,
        amountMode: "PRINCIPAL_SPLIT",
        principalAmount: principal,
        tenorMonths: instrument === "CASH" ? 1 : tenor,
        interestRateMonthlyPct: activeRatePct,
        handlingFeePct: activeFeePct,
        fixedAdminFeeRp: activeFixedAdminFeeRp,
        purchaseDate,
        holdPastCutoff,
      });
      if (!cancelled) {
        if (res) setCutoffAdvice(res);
        setIsLoadingSim(false);
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    isOpen,
    description,
    copy.defaultItemTitle,
    principal,
    instrument,
    tenor,
    activeRatePct,
    activeFeePct,
    activeFixedAdminFeeRp,
    purchaseDate,
    holdPastCutoff,
  ]);

  if (!isOpen) return null;

  const formatRp = (val: number) => formatRupiah(val, isAmountsMasked);
  const itemTitle = description.trim() || copy.defaultItemTitle;
  const effectiveTenor = instrument === "CASH" ? 1 : tenor;

  const fallbackHandlingRp = Math.round(principal * (activeFeePct / 100));
  const fallbackInterestRp = Math.round(
    principal * (activeRatePct / 100) * effectiveTenor,
  );
  const fallbackBaseTotal = principal + fallbackHandlingRp + fallbackInterestRp;
  const fallbackBaseMonthly =
    Math.floor(fallbackBaseTotal / effectiveTenor) +
    (fallbackBaseTotal % effectiveTenor > 0 ? 1 : 0);
  const fallbackFixedAdminRp = activeFixedAdminFeeRp;
  const fallbackTotalPayable = fallbackBaseTotal + fallbackFixedAdminRp;

  const displayHandlingRp = cutoffAdvice?.handlingFeeRp ?? fallbackHandlingRp;
  const displayInterestRp = cutoffAdvice?.totalInterestRp ?? fallbackInterestRp;
  const displayFixedAdminFeeRp =
    cutoffAdvice?.fixedAdminFeeRp ?? fallbackFixedAdminRp;
  const displayFinancingCostRp =
    cutoffAdvice?.totalFinancingCostRp ??
    displayHandlingRp + displayInterestRp + displayFixedAdminFeeRp;
  const displayTotalPayableRp =
    cutoffAdvice?.totalPayableRp ?? fallbackTotalPayable;
  const displayBaseMonthlySlice =
    cutoffAdvice?.monthlySliceLast ?? fallbackBaseMonthly;
  const displayMonthlySlice =
    cutoffAdvice?.monthlySliceFirst ?? fallbackBaseMonthly + fallbackFixedAdminRp;
  const displayMonthlyHeadline =
    displayFixedAdminFeeRp > 0 ? displayBaseMonthlySlice : displayMonthlySlice;

  const impacts: CutoffMonthImpactDto[] = cutoffAdvice?.monthImpacts ?? [];
  const visibleImpacts = showAllMonths ? impacts : impacts.slice(0, 6);

  const routingBadgeDisplay = useMemo(() => {
    if (!cutoffAdvice) return "";
    const startLabel = formatMonthYear(
      cutoffAdvice.startPeriodMonth,
      cutoffAdvice.startPeriodYear,
      locale,
    );
    const endLabel = formatMonthYear(
      cutoffAdvice.endPeriodMonth,
      cutoffAdvice.endPeriodYear,
      locale,
    );
    const dueLabel = formatDayMonth(cutoffAdvice.firstDueDateIso, locale);
    if (effectiveTenor > 1) {
      if (locale === "id") {
        return `${effectiveTenor}x cicilan (${startLabel} -> ${endLabel}), jatuh tempo 1: ${dueLabel}`;
      }
      if (locale === "zh") {
        return `${effectiveTenor} 期 (${startLabel} -> ${endLabel}), 首期 ${dueLabel}`;
      }
      return `${effectiveTenor}x slices (${startLabel} -> ${endLabel}), 1st due ${dueLabel}`;
    }
    if (locale === "id") {
      return `${startLabel} · jatuh tempo ${dueLabel}`;
    }
    if (locale === "zh") {
      return `${startLabel} · 到期 ${dueLabel}`;
    }
    return `${startLabel} · due ${dueLabel}`;
  }, [cutoffAdvice, effectiveTenor, locale]);

  const routingExplanation = useMemo(() => {
    if (!cutoffAdvice) return "";
    const buyText = formatDayMonth(purchaseDate, locale);
    const startText = formatMonthYear(
      cutoffAdvice.startPeriodMonth,
      cutoffAdvice.startPeriodYear,
      locale,
    );
    const dueText = formatDayMonth(cutoffAdvice.firstDueDateIso, locale);
    if (instrument === "CASH") {
      return locale === "id"
        ? `Beli ${buyText} langsung memotong saldo operasional ${startText}.`
        : locale === "zh"
          ? `${buyText} 现金支付将直接扣减 ${startText} 日常生活预算。`
          : `Cash purchase on ${buyText} reduces ${startText} operational funds directly.`;
    }
    const cmpSymbol = cutoffAdvice.crossedCutoff ? ">=" : "<";
    if (locale === "id") {
      return `Tanggal ${buyText} (${cmpSymbol} cutoff tgl ${cutoffAdvice.cutoffDay}) -> masuk tagihan ${startText} (jatuh tempo ${dueText}).`;
    }
    if (locale === "zh") {
      return `购买日 ${buyText}（${cmpSymbol} 账单截止 ${cutoffAdvice.cutoffDay} 日）-> 计入 ${startText}（到期日 ${dueText}）。`;
    }
    return `Purchase ${buyText} (${cmpSymbol} ${cutoffAdvice.cutoffDay}th cutoff) -> bills starting ${startText} (due ${dueText}).`;
  }, [cutoffAdvice, purchaseDate, instrument, locale]);

  const statusTone =
    cutoffAdvice?.verdict === "OVER_LIMIT"
      ? "erp-callout-urgency text-urgency"
      : cutoffAdvice?.verdict === "WAIT_PAST_CUTOFF" ||
          cutoffAdvice?.verdict === "CAUTION"
        ? "erp-callout-caution text-caution"
        : "erp-callout-positive text-delta-positive";

  const handleSaveWishlist = async () => {
    if (!requireUnmasked(copy.saveWishlistBtn)) return;
    if (principal <= 0 || isSavingWishlist) return;
    setIsSavingWishlist(true);
    const targetM = cutoffAdvice?.startPeriodMonth ?? currentMonth;
    const targetY = cutoffAdvice?.startPeriodYear ?? currentYear;
    const providerName =
      instrument === "PAYLATER"
        ? "SPayLater"
        : instrument === "CREDIT_CARD"
          ? "Credit Card"
          : instrument === "SPINJAM"
            ? "Loan"
            : "Cash";
    try {
      const res = await createWishlistItem({
        name: itemTitle,
        price: principal,
        fundingType: instrument === "CASH" ? "CASH" : "INSTALLMENT",
        provider: providerName,
        tenor: effectiveTenor,
        monthlyPayment: displayMonthlySlice,
        interestPercent: activeRatePct,
        targetMonth: targetM,
        targetYear: targetY,
        notes:
          displayFinancingCostRp > 0
            ? `${providerName} ${activeRatePct}%/mo${activeFeePct > 0 ? ` + ${activeFeePct}% fee` : ""}, Total ${formatRupiah(displayTotalPayableRp)}`
            : `${providerName} ${effectiveTenor}x (Purchase ${purchaseDate})`,
      });
      if (!res.success) {
        toast({ title: res.error || copy.saveErr, variant: "error" });
        return;
      }
      toast({
        title: copy.savedWishlistOk,
        description: `${itemTitle} · ${formatRupiah(displayMonthlySlice)} × ${effectiveTenor}`,
        variant: "success",
      });
      window.dispatchEvent(new Event("erp:data-mutated"));
      refreshPeriod();
    } finally {
      setIsSavingWishlist(false);
    }
  };

  const handleCommit = async () => {
    if (!requireUnmasked(copy.commitBtn)) return;
    if (principal <= 0 || isCommitting) return;
    const targetM = cutoffAdvice?.startPeriodMonth ?? currentMonth;
    const targetY = cutoffAdvice?.startPeriodYear ?? currentYear;

    setIsCommitting(true);
    try {
      if (instrument === "CASH") {
        const res = await createExpenseTransaction({
          month: currentMonth,
          year: currentYear,
          label: itemTitle,
          amount: principal,
          date: purchaseDate,
          paymentMethod: "CASH",
        });
        if (!res.success) {
          toast({ title: res.error || copy.saveErr, variant: "error" });
          return;
        }
        toast({
          title: copy.savedCashOk,
          description: `${itemTitle} (${formatRupiah(principal)})`,
          variant: "success",
        });
      } else if (instrument === "PAYLATER" || instrument === "SPINJAM") {
        const paylaterInst = (studioConfig?.instrumentsTable ?? []).find(
          (i) => i.active && i.type === "PAYLATER",
        );
        const [py, pm, pd] = (purchaseDate || "").split("-").map(Number);
        const cutoffDay =
          instrument === "PAYLATER"
            ? py && pm
              ? resolveInstrumentCutoffDayClient(paylaterInst, pm, py, pd || 1)
              : paylaterInst?.cutoffDay || 15
            : 8;
        const dueDay =
          instrument === "PAYLATER"
            ? paylaterInst?.dueDay && paylaterInst.dueDay > 0
              ? paylaterInst.dueDay
              : 25
            : 8;

        const res = await createLineItem({
          title: itemTitle,
          category: instrument === "SPINJAM" ? "PERSONAL_DEBT" : "PAYLATER",
          merchantOrPlatform:
            instrument === "SPINJAM" ? "SPinjam" : "SPayLater",
          totalAmount: principal,
          amountMode: "PRINCIPAL_SPLIT",
          tenorMonths: tenor,
          interestRateMonthlyPct: activeRatePct,
          handlingFeePct: activeFeePct,
          startMonth: targetM,
          startYear: targetY,
          purchaseDate: new Date(`${purchaseDate}T12:00:00`).toISOString(),
          autoRouteByCutoff: true,
          holdPastCutoff,
          cutoffDay,
          dueDay,
        });
        if (!res.success) {
          toast({ title: res.error || copy.saveErr, variant: "error" });
          return;
        }
        toast({
          title: copy.savedInstallmentOk,
          description: `${itemTitle} · ${formatRupiah(displayMonthlySlice)} × ${tenor} (${formatMonthYear(targetM, targetY, locale)})`,
          variant: "success",
        });
      } else {
        const res = await createCardCharge({
          label: itemTitle,
          amount: Math.max(0, displayTotalPayableRp - displayFixedAdminFeeRp),
          chargeType: tenor > 1 ? "INSTALLMENT" : "FULL",
          category: "Planned Spend",
          tenor,
          monthlyAmount: tenor > 1 ? displayBaseMonthlySlice : undefined,
          conversionAdminFeeRp:
            displayFixedAdminFeeRp > 0 ? displayFixedAdminFeeRp : undefined,
          billingMonth: targetM,
          billingYear: targetY,
          transactionDate: new Date(`${purchaseDate}T12:00:00`).toISOString(),
        });
        if (!res.success) {
          toast({ title: res.error || copy.saveErr, variant: "error" });
          return;
        }
        toast({
          title: copy.savedInstallmentOk,
          description: `${itemTitle} · ${formatRupiah(displayMonthlyHeadline)} × ${tenor}`,
          variant: "success",
        });
      }
      window.dispatchEvent(new Event("erp:data-mutated"));
      refreshPeriod();
      router.refresh();
    } finally {
      setIsCommitting(false);
    }
  };

  return (
    <div className="rounded-lg border border-border bg-surface p-5 space-y-5 erp-section-reveal">
      <div className="flex items-start justify-between gap-4 pb-3 border-b border-border-subtle">
        <div>
          <h3 className="text-sm font-semibold font-sans text-text-primary">
            {copy.title}
          </h3>
          <p className="text-xs font-sans text-text-secondary mt-0.5">
            {copy.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded border border-border-subtle text-text-tertiary hover:text-text-primary hover:bg-surface-hover transition-colors cursor-pointer"
          aria-label={copy.closeAria}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Controls */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
          <div className="md:col-span-5 space-y-1">
            <label className="text-[11px] font-sans text-text-secondary block">
              {copy.itemLabel}
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={copy.itemPlaceholder}
              className="w-full bg-canvas border border-border rounded px-2.5 py-1.5 text-xs font-sans text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-accent"
            />
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="text-[11px] font-sans text-text-secondary block">
              {copy.amountLabel}
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={principalRaw}
              onChange={(e) => setPrincipalRaw(formatCurrencyInput(e.target.value))}
              className="w-full bg-canvas border border-border rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-accent"
            />
          </div>

          <div className="md:col-span-4 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-sans text-text-secondary whitespace-nowrap">
                {copy.dateLabel}
              </label>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-compact="true"
                  onClick={() => {
                    setPurchaseDate(todayIso);
                    setHoldPastCutoff(false);
                  }}
                  className={`px-2 py-0.5 rounded text-[10px] font-sans border transition-colors whitespace-nowrap cursor-pointer ${
                    purchaseDate === todayIso
                      ? "bg-accent/15 text-accent border-accent/40 font-medium"
                      : "bg-surface-subtle text-text-tertiary border-border hover:text-text-primary"
                  }`}
                >
                  {copy.todayChip}
                </button>
                <button
                  type="button"
                  data-compact="true"
                  onClick={() => {
                    setPurchaseDate(doubleDateIso);
                    setHoldPastCutoff(false);
                  }}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono border transition-colors whitespace-nowrap cursor-pointer ${
                    purchaseDate === doubleDateIso
                      ? "bg-accent/15 text-accent border-accent/40 font-medium"
                      : "bg-surface-subtle text-text-tertiary border-border hover:text-text-primary"
                  }`}
                >
                  {copy.promoChip}
                </button>
              </div>
            </div>
            <ErpDatePicker
              compact
              value={purchaseDate}
              onChange={(iso) => {
                if (iso) {
                  setPurchaseDate(iso);
                  setHoldPastCutoff(false);
                }
              }}
              ariaLabel={copy.dateLabel}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
          <div className="md:col-span-7 space-y-1">
            <label className="text-[11px] font-sans text-text-secondary block">
              {copy.instrumentLabel}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(["PAYLATER", "CREDIT_CARD", "SPINJAM", "CASH"] as const).map(
                (inst) => (
                  <button
                    key={inst}
                    type="button"
                    onClick={() => {
                      setInstrument(inst);
                      if (inst === "CREDIT_CARD") {
                        if (rateMode === "SPAYLATER_245") {
                          setRateMode("ZERO");
                        }
                        setIncludeHandlingFee(false);
                      } else {
                        if (rateMode === "PERMATA_SIMPLEPAY") {
                          setRateMode("ZERO");
                        }
                        setIncludeFixedAdminFee(false);
                        if (tenor > 12) setTenor(12);
                      }
                    }}
                    className={`py-1.5 px-2.5 rounded border text-xs font-sans transition-colors whitespace-nowrap cursor-pointer active:scale-[0.98] ${
                      instrument === inst
                        ? "bg-surface-active border-text-secondary text-text-primary font-semibold"
                        : "bg-canvas border-border text-text-secondary hover:bg-surface-hover"
                    }`}
                  >
                    {copy.instruments[inst]}
                  </button>
                ),
              )}
            </div>
          </div>

          <div className="md:col-span-5 space-y-1">
            <label className="text-[11px] font-sans text-text-secondary block">
              {copy.tenorLabel}
            </label>
            <div
              className={`grid gap-1.5 ${
                instrument === "CREDIT_CARD" ? "grid-cols-3 sm:grid-cols-6" : "grid-cols-4"
              }`}
            >
              {(instrument === "CREDIT_CARD" ? [1, 3, 6, 12, 18, 24] : [1, 3, 6, 12]).map(
                (tVal) => (
                  <button
                    key={tVal}
                    type="button"
                    disabled={instrument === "CASH"}
                    onClick={() => {
                      setTenor(tVal);
                      if (instrument === "CREDIT_CARD" && rateMode === "PERMATA_SIMPLEPAY") {
                        const tier = ccTiers.find((t) => t.tenorMonths === tVal);
                        setIncludeFixedAdminFee((tier?.fixedAdminFeeRp ?? 0) > 0);
                      }
                    }}
                    className={`py-1.5 rounded border text-xs font-mono transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 active:scale-[0.98] ${
                      effectiveTenor === tVal
                        ? "bg-surface-active border-text-secondary text-text-primary font-semibold"
                        : "bg-canvas border-border text-text-secondary hover:bg-surface-hover"
                    }`}
                  >
                    {tVal}x
                  </button>
                ),
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Financing Pricing Controls (Non-Cash) */}
      {instrument !== "CASH" && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 rounded-md border border-border-subtle bg-surface-subtle">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-sans text-text-secondary mr-1">
                {copy.schemeLabel}:
              </span>
              <button
                type="button"
                data-compact="true"
                onClick={() => {
                  setRateMode("ZERO");
                  setIncludeHandlingFee(false);
                  setIncludeFixedAdminFee(false);
                }}
                className={`px-2.5 py-1 rounded border text-[11px] font-sans transition-colors cursor-pointer ${
                  rateMode === "ZERO"
                    ? "bg-accent/15 text-accent border-accent/40 font-medium"
                    : "bg-surface text-text-secondary border-border hover:text-text-primary"
                }`}
              >
                {copy.promoZero}
              </button>
              {instrument === "CREDIT_CARD" ? (
                <button
                  type="button"
                  data-compact="true"
                  onClick={() => {
                    setRateMode("PERMATA_SIMPLEPAY");
                    setIncludeHandlingFee(false);
                    const tier = ccTiers.find((t) => t.tenorMonths === tenor);
                    setIncludeFixedAdminFee(
                      tenor > 1 && ((tier?.fixedAdminFeeRp ?? 0) > 0 || tenor >= 12),
                    );
                  }}
                  className={`px-2.5 py-1 rounded border text-[11px] font-sans transition-colors cursor-pointer ${
                    rateMode === "PERMATA_SIMPLEPAY"
                      ? "bg-accent/15 text-accent border-accent/40 font-medium"
                      : "bg-surface text-text-secondary border-border hover:text-text-primary"
                  }`}
                >
                  {copy.simplePayChip}
                </button>
              ) : (
                <button
                  type="button"
                  data-compact="true"
                  onClick={() => {
                    setRateMode("SPAYLATER_245");
                    setIncludeHandlingFee(true);
                  }}
                  className={`px-2.5 py-1 rounded border text-[11px] font-sans transition-colors cursor-pointer ${
                    rateMode === "SPAYLATER_245"
                      ? "bg-accent/15 text-accent border-accent/40 font-medium"
                      : "bg-surface text-text-secondary border-border hover:text-text-primary"
                  }`}
                >
                  {copy.std245}
                </button>
              )}
              <button
                type="button"
                data-compact="true"
                onClick={() => setRateMode("CUSTOM")}
                className={`px-2.5 py-1 rounded border text-[11px] font-sans transition-colors cursor-pointer ${
                  rateMode === "CUSTOM"
                    ? "bg-accent/15 text-accent border-accent/40 font-medium"
                    : "bg-surface text-text-secondary border-border hover:text-text-primary"
                }`}
              >
                {copy.customRate}
              </button>
              {rateMode === "CUSTOM" && (
                <div className="inline-flex items-center gap-1 ml-1">
                  <input
                    type="number"
                    min={0}
                    max={20}
                    step="0.05"
                    value={customRateInput}
                    onChange={(e) => setCustomRateInput(e.target.value)}
                    className="w-16 bg-canvas border border-border rounded px-2 py-1 text-xs font-mono tabular-nums text-text-primary"
                    aria-label={copy.customRate}
                  />
                  <span className="text-[11px] font-sans text-text-tertiary">%</span>
                </div>
              )}
            </div>

            {instrument === "CREDIT_CARD" ? (
              tenor > 1 && (
                <button
                  type="button"
                  data-compact="true"
                  onClick={() => setIncludeFixedAdminFee((prev) => !prev)}
                  className={`px-2.5 py-1 rounded border text-[11px] font-sans transition-colors cursor-pointer ${
                    includeFixedAdminFee
                      ? "erp-callout-caution text-caution font-medium"
                      : "bg-surface text-text-secondary border-border hover:text-text-primary"
                  }`}
                >
                  {copy.fixedAdminChip}
                </button>
              )
            ) : (
              <button
                type="button"
                data-compact="true"
                onClick={() => setIncludeHandlingFee((prev) => !prev)}
                className={`px-2.5 py-1 rounded border text-[11px] font-sans transition-colors cursor-pointer ${
                  includeHandlingFee
                    ? "erp-callout-caution text-caution font-medium"
                    : "bg-surface text-text-secondary border-border hover:text-text-primary"
                }`}
              >
                {copy.handlingFeeChip}
              </button>
            )}
          </div>

          {instrument === "CREDIT_CARD" && tenor > 1 && (
            <div
              className={`px-3 py-1.5 rounded border text-[11px] font-sans ${
                principal > 0 && principal < ccMinPrincipalRp
                  ? "erp-callout-caution text-caution"
                  : "border-border-subtle bg-canvas text-text-tertiary"
              }`}
            >
              {principal > 0 && principal < ccMinPrincipalRp
                ? `${copy.ccMinWarn} ${formatRp(ccMinPrincipalRp)}.`
                : `${copy.ccRuleNote} ${formatRp(ccEarlyCancelFeeRp)}.`}
            </div>
          )}
        </div>
      )}

      {/* Hairline-Divided Financing Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-border-subtle border-y border-border-subtle py-2.5">
        <div className="px-3 py-1">
          <span className="text-[11px] font-sans text-text-tertiary block">
            {copy.costPrice}
          </span>
          <span className="text-sm font-mono font-semibold tabular-nums text-text-primary">
            {formatRp(principal)}
          </span>
        </div>
        <div className="px-3 py-1">
          <span className="text-[11px] font-sans text-text-tertiary block">
            {copy.costFinance}
          </span>
          <span
            className={`text-sm font-mono font-semibold tabular-nums ${
              displayFinancingCostRp > 0 ? "text-caution" : "text-delta-positive"
            }`}
          >
            {displayFinancingCostRp > 0
              ? `+${formatRp(displayFinancingCostRp)}`
              : "Rp 0 (0%)"}
          </span>
        </div>
        <div className="px-3 py-1">
          <span className="text-[11px] font-sans text-text-tertiary block">
            {copy.costTotal}
          </span>
          <span className="text-sm font-mono font-semibold tabular-nums text-text-primary">
            {formatRp(displayTotalPayableRp)}
          </span>
        </div>
        <div className="px-3 py-1">
          <span className="text-[11px] font-sans text-text-tertiary block">
            {copy.costMonthly}
          </span>
          <span className="text-base font-mono font-bold tabular-nums text-accent">
            {formatRp(displayMonthlyHeadline)}{" "}
            <span className="text-[11px] font-sans font-normal text-text-tertiary">
              × {effectiveTenor}
            </span>
          </span>
          {displayFixedAdminFeeRp > 0 && (
            <span className="block text-[10px] font-mono tabular-nums text-caution">
              +{formatRp(displayFixedAdminFeeRp)} {copy.month1AdminNote}
            </span>
          )}
        </div>
      </div>

      {/* Animated Verdict Banner */}
      {cutoffAdvice && (
        <div
          key={`${cutoffAdvice.verdict}-${cutoffAdvice.startPeriodLabel}-${displayMonthlySlice}`}
          className={`p-4 rounded-lg border flex flex-col lg:flex-row lg:items-center justify-between gap-4 erp-verdict-safe-enter ${statusTone}`}
        >
          <div className="flex items-start gap-3">
            {cutoffAdvice.verdict === "SAFE" ? (
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
                className="shrink-0 mt-0.5 text-delta-positive"
              >
                <circle
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  className="erp-verdict-ring-draw"
                />
                <path
                  d="M7.5 12.3L10.5 15.2L16.5 9.2"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="erp-verdict-check-draw"
                />
              </svg>
            ) : cutoffAdvice.verdict === "WAIT_PAST_CUTOFF" ? (
              <Clock className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertTriangle
                className="w-5 h-5 shrink-0 mt-0.5"
                aria-hidden="true"
              />
            )}

            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-sans font-semibold">
                  {copy.verdictTitles[cutoffAdvice.verdict]}
                </span>
                <span className="text-xs font-mono tabular-nums opacity-80">
                  {routingBadgeDisplay}
                </span>
              </div>
              <p className="text-xs font-sans opacity-95">{routingExplanation}</p>
              <div className="text-[11px] font-mono tabular-nums opacity-85">
                DSR: {cutoffAdvice.dsrBeforePercent}% → {cutoffAdvice.dsrAfterPercent}%
                {typeof cutoffAdvice.peakDsrAfterPct === "number" &&
                cutoffAdvice.peakDsrAfterPct > 0
                  ? ` (Peak ${cutoffAdvice.peakDsrAfterPct}%)`
                  : ""}
                {typeof cutoffAdvice.minSelfRewardAfterRp === "number" &&
                impacts.length > 0
                  ? ` · Min Self-Reward: ${formatRp(cutoffAdvice.minSelfRewardAfterRp)}`
                  : ""}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {cutoffAdvice.recommendedSafeDateIso && (
              <button
                type="button"
                onClick={() => {
                  if (!cutoffAdvice.recommendedSafeDateIso) return;
                  setPurchaseDate(cutoffAdvice.recommendedSafeDateIso);
                  setHoldPastCutoff(false);
                }}
                className="px-3 py-1.5 rounded border border-current/45 bg-canvas/80 text-xs font-sans font-medium hover:bg-canvas transition-colors cursor-pointer active:scale-[0.98]"
              >
                {copy.safeActionLabel} (
                {formatDayMonth(cutoffAdvice.recommendedSafeDateIso, locale)})
              </button>
            )}
            {instrument !== "CASH" && (
              <button
                type="button"
                onClick={() => setHoldPastCutoff((prev) => !prev)}
                className="px-2.5 py-1.5 rounded border border-current/35 bg-canvas/40 text-xs font-sans hover:bg-canvas/75 transition-colors cursor-pointer"
              >
                {holdPastCutoff ? copy.holdToggleOn : copy.holdToggleOff}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Action Bar: Windfall Offset + Save Wishlist + Direct Commit */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3.5 p-3 rounded-md border border-border-subtle bg-surface-subtle">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-sans text-text-secondary whitespace-nowrap">
            {copy.windfallLabel}
          </span>
          <input
            type="text"
            inputMode="numeric"
            value={windfallRaw}
            onChange={(e) => setWindfallRaw(formatCurrencyInput(e.target.value))}
            placeholder="0"
            className="w-32 bg-canvas border border-border rounded px-2.5 py-1 text-xs font-mono tabular-nums text-text-primary"
          />
          <select
            value={windfallColKey}
            onChange={(e) => setWindfallColKey(e.target.value)}
            className="bg-canvas border border-border rounded px-2.5 py-1 text-xs font-sans text-text-primary"
          >
            {horizonCols.map((c) => (
              <option key={c.key} value={c.key}>
                {copy.applyTo} {formatMonthYear(c.month, c.year, locale)}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isSavingWishlist || isLoadingSim || principal <= 0}
            onClick={handleSaveWishlist}
            className="px-3.5 py-1.5 rounded erp-btn-secondary text-xs font-sans font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 active:scale-[0.98]"
          >
            {isSavingWishlist ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <BookmarkPlus className="w-3.5 h-3.5" />
            )}
            <span>
              {isSavingWishlist ? copy.savingWishlist : copy.saveWishlistBtn}
            </span>
          </button>

          <button
            type="button"
            disabled={isCommitting || isLoadingSim || principal <= 0}
            onClick={handleCommit}
            className="px-4 py-1.5 rounded erp-btn-primary text-xs font-sans font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 active:scale-[0.98]"
          >
            {isCommitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Check className="w-3.5 h-3.5" />
            )}
            <span>
              {isCommitting
                ? copy.committing
                : instrument === "CASH"
                  ? copy.commitCashBtn
                  : copy.commitBtn}
            </span>
          </button>
        </div>
      </div>

      {/* Full-Tenor Multi-Month Affordability Grid */}
      {visibleImpacts.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold font-sans text-text-primary">
                {copy.monthlyHeading}
              </h4>
              <p className="text-[11px] font-sans text-text-tertiary">
                {copy.monthlySub}
              </p>
            </div>
            {impacts.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAllMonths((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-sans text-accent hover:underline cursor-pointer"
              >
                <span>
                  {showAllMonths ? copy.collapseBtn : copy.showAllBtn}
                </span>
                {showAllMonths ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {visibleImpacts.map((m, idx) => {
              const colKey = `${m.year}-${m.month}`;
              const offsetApplied =
                colKey === windfallColKey && windfall > 0 ? windfall : 0;
              const adjSelfReward = m.selfRewardAfterRp + offsetApplied;
              const statusColor =
                m.status === "DEFICIT" || m.status === "LOCKED"
                  ? "text-urgency"
                  : m.status === "ERODES_SAVINGS"
                    ? "text-negative"
                    : m.status === "TIGHT"
                      ? "text-caution"
                      : "text-delta-positive";

              return (
                <div
                  key={`${colKey}-${m.sliceBadge}`}
                  style={{ animationDelay: `${Math.min(idx, 5) * 35}ms` }}
                  className="p-3 rounded-md border border-border bg-canvas space-y-2 erp-stagger-card"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-sans font-semibold text-text-primary">
                      {formatMonthYear(m.month, m.year, locale)}{" "}
                      <span className="font-mono text-[11px] text-text-tertiary font-normal">
                        ({m.sliceBadge})
                      </span>
                    </span>
                    <span className={`text-[11px] font-sans font-medium ${statusColor}`}>
                      {copy.statusLabels[m.status]}
                    </span>
                  </div>

                  <div className="space-y-1 pt-1.5 border-t border-border-subtle text-[11px] font-mono tabular-nums">
                    <div className="flex items-center justify-between">
                      <span className="font-sans text-text-tertiary">
                        {copy.obligationsAfter} ({m.dsrAfterPct}%)
                      </span>
                      <span className="text-text-primary font-medium">
                        {formatRp(m.totalObligationsAfterRp)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-sans text-text-tertiary">
                        {copy.savingsLabel}
                      </span>
                      <span
                        className={
                          m.savingsAfterRp < m.savingsTargetRp
                            ? "text-negative font-semibold"
                            : "text-text-secondary"
                        }
                      >
                        {formatRp(m.savingsAfterRp)} /{" "}
                        {formatRp(m.savingsTargetRp)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-sans text-text-tertiary">
                        {copy.surplusLeft}
                      </span>
                      <span
                        className={`font-semibold ${
                          adjSelfReward > 0
                            ? "text-delta-positive"
                            : "text-text-tertiary"
                        }`}
                      >
                        {formatRp(adjSelfReward)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
