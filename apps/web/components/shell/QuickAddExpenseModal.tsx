"use client";

import React, { useEffect, useRef, useState } from "react";
import { X, CornerDownLeft } from "lucide-react";
import { commitQuickAdd, parseQuickAdd, QuickAddParsedDto } from "@/lib/api";
import { usePeriod } from "@/context/PeriodContext";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { formatRupiah } from "@/lib/utils";
import { useLanguage } from "@/context/LanguageContext";
import { useToast } from "@/context/ToastContext";

interface QuickAddExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function QuickAddExpenseModal({ isOpen, onClose }: QuickAddExpenseModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { month, year } = usePeriod();
  const { isAmountsMasked } = usePrivacyMask();
  const maskRp = (n: number) => formatRupiah(n, isAmountsMasked);
  const { locale } = useLanguage();
  const { toast } = useToast();

  const [input, setInput] = useState("");
  const [preview, setPreview] = useState<QuickAddParsedDto | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const copy =
    locale === "id"
      ? {
          title: "Catat Cepat Satu Baris",
          subtitle: "Ketik pengeluaran, cicilan, atau talangan dalam satu kalimat lalu tekan Enter.",
          placeholder: "Contoh: kopi kenangan 34rb qris  atau  talangin dika 150rb",
          hints: [
            "kopi kenangan 34rb qris",
            "makan sate 60rb spaylater 3x",
            "talangin dika 150rb",
          ],
          save: "Simpan Catatan",
          saving: "Menyimpan...",
          close: "Tutup",
          kindExpense: "Pengeluaran",
          kindReceivable: "Piutang / Talangan",
          savedExpense: "Pengeluaran dicatat",
          savedReceivable: "Piutang dicatat",
        }
      : locale === "zh"
        ? {
            title: "单行快速记账",
            subtitle: "输入一笔支出、分期消费或代垫应收，按 Enter 立即入账。",
            placeholder: "示例: kopi kenangan 34rb qris  或  talangin dika 150rb",
            hints: [
              "kopi kenangan 34rb qris",
              "makan sate 60rb spaylater 3x",
              "talangin dika 150rb",
            ],
            save: "保存记录",
            saving: "正在保存...",
            close: "关闭",
            kindExpense: "支出",
            kindReceivable: "应收 / 代垫",
            savedExpense: "支出已记录",
            savedReceivable: "应收账款已记录",
          }
        : {
            title: "One-Line Quick Entry",
            subtitle: "Type an expense, PayLater split, or receivable in plain text, then press Enter.",
            placeholder: "e.g. kopi kenangan 34rb qris  or  talangin dika 150rb",
            hints: [
              "kopi kenangan 34rb qris",
              "makan sate 60rb spaylater 3x",
              "talangin dika 150rb",
            ],
            save: "Save Entry",
            saving: "Saving...",
            close: "Close",
            kindExpense: "Expense",
            kindReceivable: "Receivable",
            savedExpense: "Expense recorded",
            savedReceivable: "Receivable recorded",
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

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = input.trim();
    if (!trimmed) {
      setPreview(null);
      return;
    }
    const timer = setTimeout(() => {
      parseQuickAdd(trimmed).then((res) => {
        if (res) setPreview(res);
      });
    }, 140);
    return () => clearTimeout(timer);
  }, [input, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isSubmitting) return;
    setIsSubmitting(true);
    const res = await commitQuickAdd({ input: input.trim(), month, year });
    setIsSubmitting(false);
    if (res.success && res.parsed) {
      window.dispatchEvent(new Event("erp:data-mutated"));
      toast({
        title: res.committedKind === "RECEIVABLE" ? copy.savedReceivable : copy.savedExpense,
        description: `${res.parsed.label} · ${maskRp(res.parsed.amountRp)}`,
        variant: "success",
      });
      setInput("");
      setPreview(null);
      onClose();
    } else {
      toast({
        title: copy.title,
        description: res.error || preview?.errorReason || "Check amount and description.",
        variant: "error",
      });
    }
  };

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
      className="erp-dialog"
      aria-labelledby="quick-add-dialog-title"
    >
      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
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

        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={copy.placeholder}
          className="w-full px-3.5 py-2.5 rounded-md border border-border-strong bg-canvas text-sm font-sans text-text-primary placeholder:text-text-disabled focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
        />

        {preview && (
          <div className="rounded-md border border-border-subtle bg-surface-subtle/60 p-3 flex flex-wrap items-center justify-between gap-2 text-xs font-sans">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded font-medium ${
                  preview.kind === "RECEIVABLE"
                    ? "bg-caution/15 text-caution"
                    : "bg-accent/15 text-accent"
                }`}
              >
                {preview.kind === "RECEIVABLE" ? copy.kindReceivable : copy.kindExpense}
              </span>
              <span className="font-medium text-text-primary">{preview.label || "—"}</span>
              <span className="text-text-tertiary">
                {preview.paymentMethod}
                {preview.tenorMonths > 1 ? ` · ${preview.tenorMonths}x` : ""}
              </span>
            </div>
            <span className="font-mono tabular-nums font-semibold text-text-primary">
              {preview.amountRp > 0 ? maskRp(preview.amountRp) : "Rp 0"}
            </span>
          </div>
        )}

        <div className="flex flex-wrap gap-1.5">
          {copy.hints.map((sample) => (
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

        <div className="flex items-center justify-between pt-2 border-t border-border-subtle">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-sans text-text-tertiary">
            <CornerDownLeft className="w-3.5 h-3.5" />
            <span>Ctrl+Shift+Space</span>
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
              className="erp-btn-primary px-4 py-1.5 rounded text-xs font-sans font-medium cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? copy.saving : copy.save}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
