"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  Plus,
  Scale,
  Trash2,
  X,
} from "lucide-react";
import {
  CashReconciliationPreview,
  SurplusResolutionMode,
  executeCashReconciliation,
  previewCashReconciliation,
} from "@/lib/api";
import { formatCurrencyInput, formatIDR, parseCurrencyInput } from "@/lib/utils";
import { useToast } from "@/context/ToastContext";
import { useLanguage } from "@/context/LanguageContext";
import { usePeriod } from "@/context/PeriodContext";
import { OverlayPortal } from "@/components/primitives/OverlayPortal";

interface CashReconciliationModalProps {
  month: number;
  year: number;
  isLocked: boolean;
  systemRemainingBudget?: number;
}

interface CashAccountRow {
  id: string;
  label: string;
  amount: string;
}

function getDefaultAccountRows(locale: string): CashAccountRow[] {
  if (locale === "id") {
    return [
      { id: "acc-1", label: "myBCA / Rekening Utama", amount: "" },
      { id: "acc-2", label: "Permata ME / Rekening Kedua", amount: "" },
      { id: "acc-3", label: "ShopeePay / Tunai Dompet", amount: "" },
    ];
  }
  if (locale === "zh") {
    return [
      { id: "acc-1", label: "myBCA / 主账户", amount: "" },
      { id: "acc-2", label: "Permata ME / 副账户", amount: "" },
      { id: "acc-3", label: "电子钱包 / 现金", amount: "" },
    ];
  }
  return [
    { id: "acc-1", label: "myBCA / Primary Bank", amount: "" },
    { id: "acc-2", label: "Permata ME / Secondary Bank", amount: "" },
    { id: "acc-3", label: "E-Wallet / Cash", amount: "" },
  ];
}

export function CashReconciliationModal({
  month,
  year,
  isLocked,
  systemRemainingBudget = 0,
}: CashReconciliationModalProps) {
  const router = useRouter();
  const { locale } = useLanguage();
  const { toast } = useToast();
  const { refreshPeriod } = usePeriod();
  const [isOpen, setIsOpen] = useState(false);
  const [useMultiAccountCounter, setUseMultiAccountCounter] = useState(true);
  const [accounts, setAccounts] = useState<CashAccountRow[]>(() =>
    getDefaultAccountRows(locale),
  );
  const [actualRealBalanceInput, setActualRealBalanceInput] = useState<string>(
    String(Math.max(0, Math.round(systemRemainingBudget))),
  );
  const [reservedNonOpInput, setReservedNonOpInput] = useState<string>("0");
  const [surplusResolutionMode, setSurplusResolutionMode] =
    useState<SurplusResolutionMode>("INCREASE_OPERATIONAL_TARGET");
  const [includesUnspentRoutinePool, setIncludesUnspentRoutinePool] =
    useState(false);
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState<CashReconciliationPreview | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const copy = useMemo(() => {
    if (locale === "id") {
      return {
        btnLabel: "Sinkron Saldo",
        lockedTitle: "Periode dikunci - sinkronisasi saldo dinonaktifkan",
        modalTitle: `Sinkron Saldo Rekening (Cash Opname) · ${month}/${year}`,
        modalSub:
          "Cocokkan total saldo nyata di bank dengan sisa jatah operasional agar ketahuan apakah ada pengeluaran yang belum tercatat atau dana non-harian yang mengendap.",
        systemRem: "Sisa Jatah Harian",
        fundedPocket: "Alokasi Harian",
        manualSpend: "Pengeluaran Harian",
        safeToday: "Aman Hari Ini",
        actualLabel: "Total Saldo Rekening & Dompet (IDR)",
        toggleHide: "Tutup Rincian per Bank",
        toggleShow: "Hitung per Rekening Bank",
        counterHint:
          "Masukkan saldo masing-masing bank/e-wallet agar langsung dijumlahkan otomatis.",
        addAccRow: "Tambah Rekening",
        accountPlaceholder: "Nama bank atau dompet",
        parsedTotal: "Total Terbaca:",
        effectiveOpLabel: "Saldo Operasional Bersih:",
        notePlaceholder: "Catatan opsional (mis. Jajan dec 1-3 belum diupload)",
        noteHint: "Tercatat ke buku besar & log audit.",
        routineChk: "Saldo bank masih menyimpan sisa pos rutin",
        nonOpLabel: "Dana Non-Harian yang Ikut Mengendap di Bank (Self-Reward / Titipan Tagihan)",
        excludeSelfRewardBtn: "Pisahkan Self-Reward di Bank",
        contextLatestTx: "Mutasi harian terakhir",
        contextNoTx: "Belum ada transaksi harian",
        contextUnpaidBills: "Tagihan belum dibayar",
        contextUnpaidComms: "Komitmen menunggu THR",
        surplusHeading: "Selisih Surplus Terdeteksi · Pilih Penyesuaian",
        modeTargetTitle: "1. Naikkan Plafon Harian",
        modeTargetDesc: "Menyesuaikan target harian agar sama dengan saldo efektif.",
        modeRefundTitle: "2. Catat sebagai Refund Harian",
        modeRefundDesc: "Mengurangi total pengeluaran harian tanpa mengubah target.",
        modeIncomeTitle: "3. Catat sebagai Pemasukan Ekstra",
        modeIncomeDesc: "Menambah pemasukan bersih dan mengalirkannya ke tabungan.",
        previewHeading: "Simulasi Dampak Setelah Sinkronisasi",
        varianceLabel: "Selisih:",
        traceStatementHint: "Ingin melacak transaksi yang selisih lewat mutasi bank?",
        traceStatementLink: "Cocokkan Mutasi ->",
        remBudgetRow: "Sisa Jatah Harian",
        safeTodayRow: "Batas Aman Hari Ini",
        coreSavingsRow: "Tabungan Inti",
        selfRewardRow: "Sisa Self-Reward",
        deficitRow: "Defisit Belum Tertutup",
        simulating: "Menghitung dampak...",
        noOpMsg: "Saldo efektif sudah sama persis dengan sisa jatah harian.",
        willDeduct: "Akan mencatat penyesuaian pengeluaran sebesar",
        willRevise: "Akan menaikkan target harian menjadi",
        willIncome: "Akan mencatat pemasukan tambahan sebesar",
        cancel: "Batal",
        confirm: "Simpan Penyesuaian Saldo",
        confirming: "Menyimpan...",
        toastOkTitle: "Saldo bank disinkronkan",
        toastOkDesc: "Saldo efektif operasional dicocokkan pada",
        toastErrTitle: "Sinkronisasi gagal",
      };
    }
    if (locale === "zh") {
      return {
        btnLabel: "银行余额核对",
        lockedTitle: "账期已锁定 - 无法核对现金余额",
        modalTitle: `真实银行余额核对 (Cash Opname) · ${month}/${year}`,
        modalSub: "将银行实际存款与系统剩余日常预算对比，区分未入账消费与同一银行卡内的预留资金。",
        systemRem: "系统剩余日常预算",
        fundedPocket: "日常总分配额",
        manualSpend: "已记录日常支出",
        safeToday: "今日安全额度",
        actualLabel: "实际银行卡与钱包总额 (IDR)",
        toggleHide: "隐藏分账户明细",
        toggleShow: "按银行账户拆分输入",
        counterHint: "分别填写各银行/电子钱包余额，系统自动合计。",
        addAccRow: "添加账户",
        accountPlaceholder: "银行或钱包名称",
        parsedTotal: "合计金额:",
        effectiveOpLabel: "净日常可用余额:",
        notePlaceholder: "备注（例如：12月1-3日未导入流水）",
        noteHint: "将记录至明细账本与审计日志。",
        routineChk: "银行余额内包含尚未支出的固定账单预留款",
        nonOpLabel: "银行卡内同时存放的非日常资金（如 Self-Reward / 待付账单预留）",
        excludeSelfRewardBtn: "扣除银行内 Self-Reward 结余",
        contextLatestTx: "最新日常流水日期",
        contextNoTx: "暂无手动日常支出",
        contextUnpaidBills: "本期未结账单",
        contextUnpaidComms: "待处理专项承诺",
        surplusHeading: "检测到余额盈余 · 请选择处理方式",
        modeTargetTitle: "1. 调高日常预算目标",
        modeTargetDesc: "调整日常预算上限以匹配当前实际可用现金。",
        modeRefundTitle: "2. 记为日常消费退款",
        modeRefundDesc: "冲减已记录日常支出总额，不改变目标分配。",
        modeIncomeTitle: "3. 记为额外收入",
        modeIncomeDesc: "提高净收入并重新分配至核心储蓄与机动资金。",
        previewHeading: "同步后现金流影响预览",
        varianceLabel: "差额:",
        traceStatementHint: "想先用银行流水对账找出差额明细？",
        traceStatementLink: "前往流水对账 ->",
        remBudgetRow: "剩余日常预算",
        safeTodayRow: "今日安全支出",
        coreSavingsRow: "核心储蓄分配",
        selfRewardRow: "剩余机动资金",
        deficitRow: "未覆盖缺口",
        simulating: "正在测算影响...",
        noOpMsg: "净日常现金已与系统剩余预算完全一致。",
        willDeduct: "将记录一笔差额支出校准：",
        willRevise: "将日常预算目标调整为",
        willIncome: "将记录一笔额外收入：",
        cancel: "取消",
        confirm: "确认并同步余额",
        confirming: "正在提交...",
        toastOkTitle: "银行余额已同步",
        toastOkDesc: "有效日常现金已核对为",
        toastErrTitle: "同步失败",
      };
    }
    return {
      btnLabel: "Reconcile Cash",
      lockedTitle: "Period is locked - cash reconciliation is disabled",
      modalTitle: `Bank Balance Sync (Cash Opname) · ${month}/${year}`,
      modalSub:
        "Compare actual bank + wallet balances against system remaining operational budget while separating non-operational funds held in the same account.",
      systemRem: "System Remaining",
      fundedPocket: "Funded Op. Pocket",
      manualSpend: "Operational Spend",
      safeToday: "Safe Today",
      actualLabel: "Actual Total Across Accounts (IDR)",
      toggleHide: "Hide Bank Breakdown",
      toggleShow: "Use Bank Account Breakdown",
      counterHint:
        "Enter current balances per bank account or wallet - total updates automatically below.",
      addAccRow: "Add Account Row",
      accountPlaceholder: "Bank or e-wallet name",
      parsedTotal: "Parsed Bank Total:",
      effectiveOpLabel: "Effective Operational Cash:",
      notePlaceholder: "Optional note (e.g. Un-uploaded Dec 1-3 daily transactions)",
      noteHint: "Logged to ledger and audit history.",
      routineChk: "Bank balance includes unspent Routine Bills pool",
      nonOpLabel: "Non-Operational Funds Held in Same Bank (Self-Reward / Pending Bills)",
      excludeSelfRewardBtn: "Subtract Held Self-Reward",
      contextLatestTx: "Latest daily tx",
      contextNoTx: "No daily tx yet",
      contextUnpaidBills: "Unpaid cycle bills",
      contextUnpaidComms: "Pending commitments",
      surplusHeading: "Cash Surplus Detected · Select Resolution Mode",
      modeTargetTitle: "1. Revise Operational Target",
      modeTargetDesc: "Raises Daily Operational target to match effective cash.",
      modeRefundTitle: "2. Operational Refund Offset",
      modeRefundDesc: "Offsets Daily Operational Spent without altering targets.",
      modeIncomeTitle: "3. Record as Extra Income",
      modeIncomeDesc: "Boosts Total Net Income into savings & Self-Reward.",
      previewHeading: "Simulated Post-Sync Impact",
      varianceLabel: "Variance:",
      traceStatementHint: "Want to trace missing transactions from bank screenshots first?",
      traceStatementLink: "Match Bank Statement ->",
      remBudgetRow: "Remaining Operational Budget",
      safeTodayRow: "Safe-to-Spend Today",
      coreSavingsRow: "Core Savings Allocation",
      selfRewardRow: "Self-Reward Buffer",
      deficitRow: "Uncovered Deficit",
      simulating: "Simulating impact...",
      noOpMsg: "Effective operational cash already matches system remaining budget.",
      willDeduct: "Will record a balance checkpoint deduction of",
      willRevise: "Will revise daily operational target to",
      willIncome: "Will record extra income of",
      cancel: "Cancel",
      confirm: "Confirm & Record Adjustment",
      confirming: "Reconciling...",
      toastOkTitle: "Wallet balance synced",
      toastOkDesc: "Effective balance reconciled at",
      toastErrTitle: "Reconciliation failed",
    };
  }, [locale, month, year]);

  useEffect(() => {
    if (isOpen) {
      setActualRealBalanceInput(
        formatCurrencyInput(Math.max(0, Math.round(systemRemainingBudget))),
      );
      setReservedNonOpInput("0");
      setUseMultiAccountCounter(false);
      setErrorMessage(null);
    }
  }, [isOpen, systemRemainingBudget]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) setIsOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting]);

  useEffect(() => {
    if (!useMultiAccountCounter) return;
    const sum = accounts.reduce(
      (acc, row) => acc + parseCurrencyInput(row.amount),
      0,
    );
    setActualRealBalanceInput(formatCurrencyInput(sum));
  }, [accounts, useMultiAccountCounter]);

  const parsedBalance = Math.max(0, parseCurrencyInput(actualRealBalanceInput));
  const parsedReservedNonOp = Math.max(0, parseCurrencyInput(reservedNonOpInput));

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setIsLoadingPreview(true);

    const timer = setTimeout(async () => {
      const res = await previewCashReconciliation({
        month,
        year,
        actualRealBalance: parsedBalance,
        surplusResolutionMode,
        includesUnspentRoutinePool,
        reservedNonOperationalCashRp: parsedReservedNonOp,
      });
      if (!cancelled) {
        if (res.success && res.data) {
          setPreview(res.data);
          setErrorMessage(null);
        } else {
          setErrorMessage(res.error || "Failed to simulate reconciliation");
        }
        setIsLoadingPreview(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    isOpen,
    month,
    year,
    parsedBalance,
    parsedReservedNonOp,
    surplusResolutionMode,
    includesUnspentRoutinePool,
  ]);

  const handleUpdateAccount = (
    id: string,
    field: "label" | "amount",
    value: string,
  ) => {
    setAccounts((prev) =>
      prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)),
    );
  };

  const handleAddAccountRow = () => {
    setAccounts((prev) => [
      ...prev,
      {
        id: `acc-${Date.now()}`,
        label: `Bank Account #${prev.length + 1}`,
        amount: "",
      },
    ]);
  };

  const handleRemoveAccountRow = (id: string) => {
    if (accounts.length <= 1) return;
    setAccounts((prev) => prev.filter((r) => r.id !== id));
  };

  const handleConfirm = async () => {
    if (
      submitLockRef.current ||
      isSubmitting ||
      !preview ||
      preview.resolvedActionType === "NO_OP"
    ) {
      return;
    }
    submitLockRef.current = true;
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await executeCashReconciliation({
        month,
        year,
        actualRealBalance: parsedBalance,
        surplusResolutionMode,
        includesUnspentRoutinePool,
        reservedNonOperationalCashRp: parsedReservedNonOp,
        note: note.trim() || undefined,
      });

      if (!res.success) {
        const msg = res.error || "Failed to execute cash reconciliation";
        setErrorMessage(msg);
        toast({ title: copy.toastErrTitle, description: msg, variant: "error" });
        return;
      }

      toast({
        title: copy.toastOkTitle,
        description: `${copy.toastOkDesc} ${formatIDR(preview.effectiveOperationalCashBalance ?? parsedBalance)}.`,
        variant: "success",
      });
      setIsOpen(false);
      setNote("");
      window.dispatchEvent(new Event("erp:data-mutated"));
      refreshPeriod();
      router.refresh();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Unexpected error";
      setErrorMessage(msg);
      toast({ title: copy.toastErrTitle, description: msg, variant: "error" });
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (isLocked) {
    return (
      <button
        type="button"
        disabled
        title={copy.lockedTitle}
        className="px-2.5 py-1 rounded text-[11px] font-sans font-medium bg-surface-subtle text-text-tertiary border border-border-subtle opacity-60 cursor-not-allowed inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
      >
        <Scale className="w-3.5 h-3.5" />
        {copy.btnLabel}
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="px-2.5 py-1 rounded text-[11px] font-sans font-medium bg-surface-subtle hover:bg-surface-elevated text-text-secondary hover:text-text-primary border border-border transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
      >
        <Scale className="w-3.5 h-3.5" />
        {copy.btnLabel}
      </button>

      {isOpen && (
        <OverlayPortal>
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-3 sm:p-4 erp-backdrop-enter"
            onClick={() => {
              if (!isSubmitting) setIsOpen(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl rounded-xl border border-border bg-surface shadow-2xl overflow-hidden flex flex-col max-h-[86dvh] erp-modal-enter"
            >
              {/* Modal Header */}
              <div className="px-5 sm:px-6 py-4 border-b border-border flex items-start justify-between gap-4 shrink-0">
                <div>
                  <div className="flex items-center gap-2">
                    <Scale className="w-4 h-4 text-text-secondary" />
                    <h3 className="text-sm font-semibold font-sans text-text-primary">
                      {copy.modalTitle}
                    </h3>
                  </div>
                  <p className="text-xs font-sans text-text-tertiary mt-1">
                    {copy.modalSub}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="p-1 text-text-tertiary hover:text-text-primary rounded cursor-pointer"
                  aria-label={copy.cancel}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-5 sm:p-6 overflow-y-auto space-y-5 text-xs">
                {/* Current System State Bar */}
                {preview && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border-subtle border-y border-border-subtle py-2.5">
                    <div className="px-2.5 py-1">
                      <div className="text-[11px] font-sans text-text-tertiary">
                        {copy.systemRem}
                      </div>
                      <div className="font-mono text-sm font-semibold tabular-nums text-text-primary mt-0.5">
                        {formatIDR(preview.systemRemainingBudget)}
                      </div>
                    </div>
                    <div className="px-2.5 py-1">
                      <div className="text-[11px] font-sans text-text-tertiary">
                        {copy.fundedPocket}
                      </div>
                      <div className="font-mono text-sm font-medium tabular-nums text-text-secondary mt-0.5">
                        {formatIDR(preview.current.actualDailyOperational)}
                      </div>
                    </div>
                    <div className="px-2.5 py-1">
                      <div className="text-[11px] font-sans text-text-tertiary">
                        {copy.manualSpend}
                      </div>
                      <div className="font-mono text-sm font-medium tabular-nums text-text-secondary mt-0.5">
                        {formatIDR(preview.current.totalDailySpent)}
                      </div>
                    </div>
                    <div className="px-2.5 py-1">
                      <div className="text-[11px] font-sans text-text-tertiary">
                        {copy.safeToday} ({preview.daysRemaining}d)
                      </div>
                      <div className="font-mono text-sm font-semibold tabular-nums text-positive mt-0.5">
                        {formatIDR(preview.current.safeToSpendToday)}
                      </div>
                    </div>
                  </div>
                )}

                {/* Cycle Bank & Bills Context Strip */}
                {preview?.bankContext && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 rounded-md bg-surface-subtle border border-border-subtle">
                    <div>
                      <div className="text-[11px] font-sans text-text-tertiary">
                        {copy.contextLatestTx}
                      </div>
                      <div className="font-mono text-xs font-medium text-text-primary mt-0.5">
                        {preview.bankContext.latestDailyTxDateIso ?? copy.contextNoTx}
                        {preview.bankContext.dailyTxCount > 0
                          ? ` (${preview.bankContext.dailyTxCount} tx)`
                          : ""}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-sans text-text-tertiary">
                        {copy.contextUnpaidBills} ({preview.bankContext.unsettledBillsCount})
                      </div>
                      <div className="font-mono text-xs font-medium tabular-nums text-text-primary mt-0.5">
                        {formatIDR(preview.bankContext.unsettledBillsTotalRp)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-sans text-text-tertiary">
                        {copy.contextUnpaidComms} ({preview.bankContext.unpaidCommitmentsCount})
                      </div>
                      <div className="font-mono text-xs font-medium tabular-nums text-text-primary mt-0.5">
                        {formatIDR(preview.bankContext.unpaidCommitmentsTotalRp)}
                      </div>
                    </div>
                  </div>
                )}

                {/* Actual Cash Input + Multi-Account Cash Counter */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-[11px] font-sans font-semibold text-text-secondary">
                      {copy.actualLabel}
                    </label>
                    <button
                      type="button"
                      onClick={() => setUseMultiAccountCounter((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-sans font-medium border transition-colors cursor-pointer ${
                        useMultiAccountCounter
                          ? "bg-surface-elevated text-text-primary border-text-secondary"
                          : "bg-surface-subtle text-text-secondary border-border hover:text-text-primary"
                      }`}
                    >
                      <Calculator className="w-3 h-3" />
                      {useMultiAccountCounter ? copy.toggleHide : copy.toggleShow}
                    </button>
                  </div>

                  {useMultiAccountCounter && (
                    <div className="p-3.5 rounded bg-surface-subtle/60 border border-border space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-sans text-text-tertiary">
                        <span>{copy.counterHint}</span>
                        <button
                          type="button"
                          onClick={handleAddAccountRow}
                          className="inline-flex items-center gap-1 text-text-secondary hover:text-text-primary font-sans font-medium cursor-pointer"
                        >
                          <Plus className="w-3 h-3" /> {copy.addAccRow}
                        </button>
                      </div>

                      <div className="space-y-2">
                        {accounts.map((acc) => (
                          <div key={acc.id} className="flex items-center gap-2">
                            <input
                              type="text"
                              value={acc.label}
                              onChange={(e) =>
                                handleUpdateAccount(acc.id, "label", e.target.value)
                              }
                              className="flex-1 px-2.5 py-1.5 rounded bg-surface border border-border text-xs font-sans text-text-primary"
                              placeholder={copy.accountPlaceholder}
                            />
                            <input
                              type="text"
                              inputMode="numeric"
                              value={acc.amount}
                              onChange={(e) =>
                                handleUpdateAccount(
                                  acc.id,
                                  "amount",
                                  formatCurrencyInput(e.target.value),
                                )
                              }
                              className="w-36 sm:w-40 px-2.5 py-1.5 rounded bg-surface border border-border text-xs font-mono text-right text-text-primary tabular-nums"
                              placeholder="0"
                            />
                            {accounts.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveAccountRow(acc.id)}
                                className="p-1.5 text-text-tertiary hover:text-negative rounded cursor-pointer"
                                aria-label="Remove account"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-sans text-text-tertiary">
                          Rp
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          aria-label="Actual Real Balance"
                          value={actualRealBalanceInput}
                          readOnly={useMultiAccountCounter}
                          onChange={(e) =>
                            setActualRealBalanceInput(
                              formatCurrencyInput(e.target.value),
                            )
                          }
                          className={`w-full pl-9 pr-3 py-2 rounded border border-border font-mono text-sm tabular-nums text-text-primary ${
                            useMultiAccountCounter
                              ? "bg-surface-subtle cursor-not-allowed"
                              : "bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-text-secondary"
                          }`}
                          placeholder="0"
                        />
                      </div>
                      <div className="text-[11px] font-sans text-text-tertiary mt-1">
                        {copy.parsedTotal}{" "}
                        <span className="font-mono">{formatIDR(parsedBalance)}</span>
                      </div>
                    </div>

                    <div>
                      <input
                        type="text"
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        className="w-full px-3 py-2 rounded bg-surface-subtle border border-border text-xs font-sans text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-text-secondary"
                        placeholder={copy.notePlaceholder}
                      />
                      <div className="text-[11px] font-sans text-text-tertiary mt-1">
                        {copy.noteHint}
                      </div>
                    </div>
                  </div>

                  {/* Non-Operational Held Cash Offset */}
                  <div className="p-3 rounded-md bg-surface-subtle/60 border border-border-subtle space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-[11px] font-sans text-text-secondary">
                        {copy.nonOpLabel}
                      </label>
                      {preview?.bankContext &&
                        preview.bankContext.selfRewardAvailableRp > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setReservedNonOpInput(
                                formatCurrencyInput(
                                  preview.bankContext?.selfRewardAvailableRp ?? 0,
                                ),
                              )
                            }
                            className="px-2 py-0.5 rounded border border-accent/40 bg-accent/10 text-accent text-[11px] font-sans font-medium hover:bg-accent/15 cursor-pointer"
                          >
                            {copy.excludeSelfRewardBtn} (
                            {formatIDR(preview.bankContext.selfRewardAvailableRp)})
                          </button>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="relative w-48">
                        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-sans text-text-tertiary">
                          Rp
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          aria-label="Reserved non-operational cash"
                          value={reservedNonOpInput}
                          onChange={(e) =>
                            setReservedNonOpInput(formatCurrencyInput(e.target.value))
                          }
                          className="w-full pl-8 pr-2.5 py-1.5 rounded bg-canvas border border-border text-xs font-mono tabular-nums text-text-primary"
                          placeholder="0"
                        />
                      </div>
                      {preview && (
                        <div className="text-[11px] font-sans text-text-secondary">
                          {copy.effectiveOpLabel}{" "}
                          <span className="font-mono font-semibold text-text-primary">
                            {formatIDR(
                              preview.effectiveOperationalCashBalance ?? parsedBalance,
                            )}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-0.5">
                    <label className="flex items-center gap-2 cursor-pointer select-none font-sans">
                      <input
                        type="checkbox"
                        checked={includesUnspentRoutinePool}
                        onChange={(e) =>
                          setIncludesUnspentRoutinePool(e.target.checked)
                        }
                        className="rounded border-border bg-surface-subtle text-accent focus:ring-0"
                      />
                      <span className="text-xs font-sans text-text-secondary">
                        {copy.routineChk}
                        {preview?.remainingRoutineBillsPool
                          ? ` (+${formatIDR(preview.remainingRoutineBillsPool)})`
                          : ""}
                      </span>
                    </label>
                  </div>
                </div>

                {/* Surplus Resolution Mode */}
                {preview && preview.discrepancyDirection === "SURPLUS" && (
                  <div className="p-3.5 rounded bg-surface-subtle border border-border space-y-2.5">
                    <div className="text-[11px] font-sans font-semibold text-positive">
                      {copy.surplusHeading} (+{formatIDR(preview.adjustmentAmount)})
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setSurplusResolutionMode("INCREASE_OPERATIONAL_TARGET")
                        }
                        className={`p-2.5 rounded text-left border transition-colors cursor-pointer font-sans ${
                          surplusResolutionMode === "INCREASE_OPERATIONAL_TARGET"
                            ? "erp-surface-selected text-text-primary"
                            : "bg-surface border-border text-text-secondary hover:text-text-primary"
                        }`}
                      >
                        <div className="font-semibold text-xs">
                          {copy.modeTargetTitle}
                        </div>
                        <p className="text-[11px] text-text-tertiary mt-1">
                          {copy.modeTargetDesc}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setSurplusResolutionMode("RECORD_OPERATIONAL_REFUND")
                        }
                        className={`p-2.5 rounded text-left border transition-colors cursor-pointer font-sans ${
                          surplusResolutionMode === "RECORD_OPERATIONAL_REFUND"
                            ? "erp-surface-selected text-text-primary"
                            : "bg-surface border-border text-text-secondary hover:text-text-primary"
                        }`}
                      >
                        <div className="font-semibold text-xs">
                          {copy.modeRefundTitle}
                        </div>
                        <p className="text-[11px] text-text-tertiary mt-1">
                          {copy.modeRefundDesc}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setSurplusResolutionMode("RECORD_INCOME_ADJUSTMENT")
                        }
                        className={`p-2.5 rounded text-left border transition-colors cursor-pointer font-sans ${
                          surplusResolutionMode === "RECORD_INCOME_ADJUSTMENT"
                            ? "erp-surface-selected text-text-primary"
                            : "bg-surface border-border text-text-secondary hover:text-text-primary"
                        }`}
                      >
                        <div className="font-semibold text-xs">
                          {copy.modeIncomeTitle}
                        </div>
                        <p className="text-[11px] text-text-tertiary mt-1">
                          {copy.modeIncomeDesc}
                        </p>
                      </button>
                    </div>
                  </div>
                )}

                {/* Waterfall + Pacing Impact Preview */}
                {preview && (
                  <div className="rounded border border-border bg-surface-subtle/40 overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-border bg-surface-subtle flex items-center justify-between gap-2">
                      <span className="text-[11px] font-sans font-semibold text-text-secondary">
                        {copy.previewHeading}
                      </span>
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums ${
                          preview.varianceAmount === 0
                            ? "text-text-tertiary"
                            : preview.varianceAmount < 0
                              ? "text-negative"
                              : "text-positive"
                        }`}
                      >
                        {copy.varianceLabel}{" "}
                        {preview.varianceAmount > 0 ? "+" : ""}
                        {formatIDR(preview.varianceAmount)}
                      </span>
                    </div>

                    <div className="p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-sans text-text-secondary">
                          {copy.remBudgetRow}
                        </span>
                        <div className="flex items-center gap-2 font-mono tabular-nums">
                          <span className="text-text-tertiary">
                            {formatIDR(preview.current.remainingBudget)}
                          </span>
                          <ArrowRight className="w-3 h-3 text-text-tertiary" />
                          <span className="font-semibold text-text-primary">
                            {formatIDR(preview.projected.remainingBudget)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="font-sans text-text-secondary">
                          {copy.safeTodayRow} ({preview.daysRemaining}d)
                        </span>
                        <div className="flex items-center gap-2 font-mono tabular-nums">
                          <span className="text-text-tertiary">
                            {formatIDR(preview.current.safeToSpendToday)}
                          </span>
                          <ArrowRight className="w-3 h-3 text-text-tertiary" />
                          <span className="font-semibold text-positive">
                            {formatIDR(preview.projected.safeToSpendToday)}
                          </span>
                        </div>
                      </div>

                      {preview.varianceAmount !== 0 && (
                        <div className="pt-2 border-t border-border-subtle flex flex-wrap items-center justify-between gap-2 text-[11px] font-sans">
                          <span className="text-text-tertiary">
                            {copy.traceStatementHint}
                          </span>
                          <Link
                            href={`/calendar?sub=import&instrument=BANK_ACCOUNT&month=${month}&year=${year}`}
                            onClick={() => setIsOpen(false)}
                            className="text-accent font-medium hover:underline whitespace-nowrap"
                          >
                            {copy.traceStatementLink}
                          </Link>
                        </div>
                      )}

                      <div className="flex items-center justify-between">
                        <span className="font-sans text-text-secondary">
                          {copy.coreSavingsRow}
                        </span>
                        <div className="flex items-center gap-2 font-mono tabular-nums">
                          <span className="text-text-tertiary">
                            {formatIDR(preview.current.actualSavings)}
                          </span>
                          <ArrowRight className="w-3 h-3 text-text-tertiary" />
                          <span
                            className={`font-semibold ${
                              preview.impact.reducesPriority1Savings
                                ? "text-caution"
                                : "text-text-primary"
                            }`}
                          >
                            {formatIDR(preview.projected.actualSavings)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="font-sans text-text-secondary">
                          {copy.selfRewardRow}
                        </span>
                        <div className="flex items-center gap-2 font-mono tabular-nums">
                          <span className="text-text-tertiary">
                            {formatIDR(preview.current.selfReward)}
                          </span>
                          <ArrowRight className="w-3 h-3 text-text-tertiary" />
                          <span className="font-semibold text-text-primary">
                            {formatIDR(preview.projected.selfReward)}
                          </span>
                        </div>
                      </div>

                      {(preview.current.deficitUncovered > 0 ||
                        preview.projected.deficitUncovered > 0) && (
                        <div className="flex items-center justify-between pt-2 border-t border-border-subtle">
                          <span className="font-sans text-negative font-medium">
                            {copy.deficitRow}
                          </span>
                          <div className="flex items-center gap-2 font-mono tabular-nums">
                            <span className="text-text-tertiary">
                              {formatIDR(preview.current.deficitUncovered)}
                            </span>
                            <ArrowRight className="w-3 h-3 text-text-tertiary" />
                            <span className="font-semibold text-negative">
                              {formatIDR(preview.projected.deficitUncovered)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {preview && preview.impact.warnings.length > 0 && (
                  <div className="space-y-2">
                    {preview.impact.warnings.map((w, idx) => {
                      const isDeficitWarning =
                        preview.impact.triggersWaterfallDeficit ||
                        preview.impact.worsensWaterfallDeficit;
                      return (
                        <div
                          key={idx}
                          className={`p-3 rounded flex items-start gap-2.5 text-xs font-sans ${
                            isDeficitWarning
                              ? "erp-callout-urgency text-negative"
                              : "erp-callout-caution text-caution"
                          }`}
                        >
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>{w}</span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {errorMessage && (
                  <div className="p-3 rounded bg-red-500/10 border border-red-500/30 text-negative text-xs font-mono">
                    {errorMessage}
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="px-5 sm:px-6 py-4 border-t border-border bg-surface-subtle flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="text-[11px] font-sans text-text-tertiary">
                  {isLoadingPreview
                    ? copy.simulating
                    : preview?.resolvedActionType === "NO_OP"
                      ? copy.noOpMsg
                      : preview?.resolvedActionType === "RECORD_DEDUCTION_ADJUSTMENT"
                        ? `${copy.willDeduct} ${formatIDR(preview.adjustmentAmount)}.`
                        : preview?.resolvedActionType === "REVISE_OPERATIONAL_TARGET"
                          ? `${copy.willRevise} ${formatIDR(preview.projected.dailyOperationalTarget)}.`
                          : preview?.resolvedActionType === "RECORD_INCOME_ADJUSTMENT"
                            ? `${copy.willIncome} ${formatIDR(preview.adjustmentAmount)}.`
                            : ""}
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="px-3.5 py-1.5 rounded text-xs font-sans font-medium text-text-secondary hover:text-text-primary border border-border bg-surface cursor-pointer"
                  >
                    {copy.cancel}
                  </button>
                  <button
                    type="button"
                    disabled={
                      isSubmitting ||
                      isLoadingPreview ||
                      !preview ||
                      preview.resolvedActionType === "NO_OP"
                    }
                    onClick={handleConfirm}
                    className="px-4 py-1.5 rounded text-xs font-sans font-semibold erp-btn-primary hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {isSubmitting ? copy.confirming : copy.confirm}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}
    </>
  );
}
