"use client";

import React, { useState } from "react";
import { ImageUp, CheckSquare, Square, RefreshCw } from "lucide-react";
import {
  applyStatementDiff,
  extractVisualStatement,
  VisualStatementDiffResponse,
} from "@/lib/api";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { formatRupiah } from "@/lib/utils";
import { useLanguage } from "@/context/LanguageContext";
import { useToast } from "@/context/ToastContext";

interface VisualStatementReconcilerPanelProps {
  month: number;
  year: number;
  onApplied?: () => void;
}

const STATUS_BADGE: Record<
  string,
  { label: Record<"en" | "id" | "zh", string>; cls: string }
> = {
  MATCHED: {
    label: { en: "Matched", id: "Cocok", zh: "已匹配" },
    cls: "bg-delta-positive/10 text-delta-positive border-delta-positive/30",
  },
  AMOUNT_DIFF: {
    label: { en: "Amount Diff", id: "Selisih Nominal", zh: "金额差异" },
    cls: "bg-caution/10 text-caution border-caution/30",
  },
  MISSING_IN_ERP: {
    label: { en: "Missing in ERP", id: "Belum Tercatat", zh: "系统缺失" },
    cls: "bg-urgency/10 text-urgency border-urgency/30",
  },
  DUPLICATE_IN_ERP: {
    label: { en: "Not on Statement", id: "Tidak di Tagihan", zh: "账单未见" },
    cls: "bg-surface-subtle text-text-secondary border-border-subtle",
  },
};

export function VisualStatementReconcilerPanel({
  month,
  year,
  onApplied,
}: VisualStatementReconcilerPanelProps) {
  const { isAmountsMasked } = usePrivacyMask();
  const maskRp = (n: number) => formatRupiah(n, isAmountsMasked);
  const { locale } = useLanguage();
  const { toast } = useToast();

  const [instrument, setInstrument] = useState<"CREDIT_CARD" | "PAYLATER" | "PERSONAL_DEBT">(
    "CREDIT_CARD"
  );
  const [rawText, setRawText] = useState("");
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>("image/jpeg");
  const [analyzing, setAnalyzing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [diffRes, setDiffRes] = useState<VisualStatementDiffResponse | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<Record<number, boolean>>({});

  const copy =
    locale === "id"
      ? {
          title: "Rekonsiliasi Tagihan Visual",
          subtitle:
            "Unggah atau tempel screenshot tagihan CC / SPayLater (atau tempel teks rincian transaksi) untuk membandingkan nominal dengan catatan ERP.",
          uploadImg: "Unggah / Tempel Screenshot Tagihan",
          pasteHint: "Bisa langsung Ctrl+V screenshot di area ini",
          analyze: "Analisis Tagihan",
          analyzing: "Memproses...",
          apply: "Terapkan Perubahan Terpilih",
          applying: "Menerapkan...",
          stmtTotal: "Total Tagihan",
          erpTotal: "Total di ERP",
          netDelta: "Selisih Bersih",
          colItem: "Item & Status",
          colStmt: "Tagihan",
          colErp: "Di ERP",
          colAction: "Tindakan",
        }
      : locale === "zh"
        ? {
            title: "可视化账单对账",
            subtitle:
              "上传或粘贴信用卡/PayLater 账单截图（或直接粘贴明细文本），自动对比系统记录与实际账单差异。",
            uploadImg: "上传 / 粘贴账单截图",
            pasteHint: "支持直接在此处按 Ctrl+V 粘贴截图",
            analyze: "解析账单差异",
            analyzing: "正在解析...",
            apply: "应用所选差异",
            applying: "正在同步...",
            stmtTotal: "账单总额",
            erpTotal: "系统记录",
            netDelta: "净差额",
            colItem: "项目与状态",
            colStmt: "账单金额",
            colErp: "系统金额",
            colAction: "建议操作",
          }
        : {
            title: "Visual Statement Reconciliation",
            subtitle:
              "Upload or paste a credit card or PayLater screenshot (or paste statement rows) to compare billed items against ERP records.",
            uploadImg: "Upload / Paste Screenshot",
            pasteHint: "Supports Ctrl+V screenshot paste directly below",
            analyze: "Analyze Statement",
            analyzing: "Analyzing...",
            apply: "Apply Selected Diffs",
            applying: "Applying...",
            stmtTotal: "Statement Total",
            erpTotal: "ERP Recorded",
            netDelta: "Net Delta",
            colItem: "Item & Status",
            colStmt: "Statement",
            colErp: "ERP",
            colAction: "Action",
          };

  const handleImageFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (result) {
        setImagePreview(result);
        setImageMime(file.type || "image/jpeg");
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          handleImageFile(file);
          return;
        }
      }
    }
  };

  const runAnalyze = async () => {
    if (!imagePreview && !rawText.trim()) return;
    setAnalyzing(true);
    const res = await extractVisualStatement({
      month,
      year,
      instrument,
      imageBase64: imagePreview || undefined,
      mimeType: imagePreview ? imageMime : undefined,
      rawText: rawText.trim() || undefined,
    });
    setAnalyzing(false);
    if (!res.success || !res.data) {
      toast({
        title: copy.title,
        description: res.error || "Unable to analyze statement.",
        variant: "error",
      });
      return;
    }
    setDiffRes(res.data);
    const nextSel: Record<number, boolean> = {};
    res.data.diff.entries.forEach((entry, idx) => {
      if (entry.suggestedAction !== "NONE") nextSel[idx] = true;
    });
    setSelectedIdx(nextSel);
  };

  const runApply = async () => {
    if (!diffRes) return;
    const actions = diffRes.diff.entries
      .map((entry, idx) => ({ entry, idx }))
      .filter(({ entry, idx }) => selectedIdx[idx] && entry.suggestedAction !== "NONE")
      .map(({ entry }) => {
        const act = entry.suggestedAction as "UPDATE_AMOUNT" | "CREATE_ITEM" | "DEFER_TO_NEXT_CYCLE";
        return {
          action: act,
          existingItemId: entry.existingItem?.id,
          label: entry.statementLine?.label || entry.existingItem?.label || "Statement Item",
          amountRp: entry.statementLine?.amountRp ?? entry.existingItem?.amountRp ?? 0,
          dateIso: entry.statementLine?.dateIso,
          chargeType: (["FULL", "INSTALLMENT", "RECURRING"].includes(
            entry.statementLine?.chargeType || ""
          )
            ? entry.statementLine?.chargeType
            : "FULL") as "FULL" | "INSTALLMENT" | "RECURRING",
          tenorMonths: entry.statementLine?.totalTenor ?? 1,
          category: entry.statementLine?.category,
        };
      });

    if (actions.length === 0) return;
    setApplying(true);
    const res = await applyStatementDiff({
      month,
      year,
      instrument,
      actions,
    });
    setApplying(false);
    if (!res.success) {
      toast({
        title: copy.title,
        description: res.error || "Failed to apply statement changes.",
        variant: "error",
      });
      return;
    }
    toast({
      title: copy.title,
      description: `Applied ${res.appliedCount ?? actions.length} changes cleanly.`,
      variant: "success",
    });
    onApplied?.();
    await runAnalyze();
  };

  return (
    <section
      onPaste={handlePaste}
      className="rounded-lg border border-border bg-surface p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-subtle pb-3">
        <div>
          <h2 className="text-sm font-sans font-semibold text-text-primary">{copy.title}</h2>
          <p className="text-xs font-sans text-text-secondary mt-0.5 max-w-3xl">{copy.subtitle}</p>
        </div>

        <select
          aria-label="Statement instrument"
          value={instrument}
          onChange={(e) => setInstrument(e.target.value as any)}
          className="px-3 py-1.5 rounded border border-border bg-canvas text-xs font-sans text-text-primary"
        >
          <option value="CREDIT_CARD">Credit Card</option>
          <option value="PAYLATER">SPayLater / PayLater</option>
          <option value="PERSONAL_DEBT">Personal Loan</option>
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 rounded-md border border-dashed border-border-strong bg-surface-subtle/30 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <label className="erp-btn-secondary inline-flex items-center gap-2 px-3 py-1.5 rounded text-xs font-sans font-medium cursor-pointer">
              <ImageUp className="w-4 h-4 text-accent" />
              <span>{copy.uploadImg}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleImageFile(file);
                }}
              />
            </label>
            <p className="text-[11px] font-sans text-text-tertiary">{copy.pasteHint}</p>
          </div>

          {imagePreview && (
            <div className="space-y-2">
              <img
                src={imagePreview}
                alt="Statement screenshot preview"
                className="max-h-40 rounded border border-border-subtle object-contain bg-canvas"
              />
              <button
                type="button"
                data-compact="true"
                onClick={() => setImagePreview(null)}
                className="text-[11px] font-sans text-urgency hover:underline cursor-pointer"
              >
                Clear image
              </button>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 flex flex-col gap-3">
          <textarea
            rows={4}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Paste statement rows or OCR text (e.g. 24/11 BIAYA E-BILLING Rp 5.000)..."
            className="w-full rounded-md border border-border bg-canvas p-3 text-xs font-sans text-text-primary placeholder:text-text-disabled focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={analyzing || (!imagePreview && !rawText.trim())}
              onClick={runAnalyze}
              className="erp-btn-primary inline-flex items-center gap-1.5 px-4 py-1.5 rounded text-xs font-sans font-medium cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${analyzing ? "animate-spin" : ""}`} />
              <span>{analyzing ? copy.analyzing : copy.analyze}</span>
            </button>
          </div>
        </div>
      </div>

      {diffRes && (
        <div className="space-y-4 pt-2 border-t border-border-subtle">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded border border-border-subtle bg-surface-subtle/40 p-3">
              <div className="font-sans text-text-tertiary">{copy.stmtTotal}</div>
              <div className="font-mono tabular-nums text-base font-semibold text-text-primary mt-0.5">
                {maskRp(diffRes.diff.statementTotalRp)}
              </div>
            </div>
            <div className="rounded border border-border-subtle bg-surface-subtle/40 p-3">
              <div className="font-sans text-text-tertiary">{copy.erpTotal}</div>
              <div className="font-mono tabular-nums text-base font-semibold text-text-primary mt-0.5">
                {maskRp(diffRes.diff.erpCurrentTotalRp)}
              </div>
            </div>
            <div className="rounded border border-border-subtle bg-surface-subtle/40 p-3">
              <div className="font-sans text-text-tertiary">{copy.netDelta}</div>
              <div
                className={`font-mono tabular-nums text-base font-semibold mt-0.5 ${
                  diffRes.diff.netDeltaRp === 0
                    ? "text-delta-positive"
                    : diffRes.diff.netDeltaRp > 0
                      ? "text-caution"
                      : "text-text-primary"
                }`}
              >
                {maskRp(diffRes.diff.netDeltaRp)}
              </div>
            </div>
          </div>

          <div className="erp-table-scroll rounded border border-border-subtle">
            <table className="w-full text-xs font-sans min-w-[600px]">
              <thead className="bg-surface-subtle text-text-tertiary border-b border-border-subtle">
                <tr>
                  <th className="py-2 px-3 text-left font-medium w-8" />
                  <th className="py-2 px-3 text-left font-medium">{copy.colItem}</th>
                  <th className="py-2 px-3 text-right font-medium">{copy.colStmt}</th>
                  <th className="py-2 px-3 text-right font-medium">{copy.colErp}</th>
                  <th className="py-2 px-3 text-left font-medium">{copy.colAction}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {diffRes.diff.entries.map((entry, idx) => {
                  const badge = STATUS_BADGE[entry.status] ?? STATUS_BADGE.MATCHED;
                  const canSelect = entry.suggestedAction !== "NONE";
                  return (
                    <tr key={idx} className="hover:bg-surface-hover/50">
                      <td className="py-2 px-3">
                        {canSelect && (
                          <button
                            type="button"
                            data-compact="true"
                            onClick={() =>
                              setSelectedIdx((prev) => ({ ...prev, [idx]: !prev[idx] }))
                            }
                            className="text-text-secondary hover:text-text-primary cursor-pointer"
                            aria-label="Toggle diff row"
                          >
                            {selectedIdx[idx] ? (
                              <CheckSquare className="w-4 h-4 text-accent" />
                            ) : (
                              <Square className="w-4 h-4" />
                            )}
                          </button>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-text-primary">
                            {entry.statementLine?.label || entry.existingItem?.label}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${badge.cls}`}
                          >
                            {badge.label[locale]}
                          </span>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-text-primary">
                        {entry.statementLine ? maskRp(entry.statementLine.amountRp) : "—"}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-text-secondary">
                        {entry.existingItem ? maskRp(entry.existingItem.amountRp) : "—"}
                      </td>
                      <td className="py-2 px-3 text-text-secondary">{entry.suggestedAction}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={
                applying ||
                !Object.entries(selectedIdx).some(
                  ([k, v]) => v && diffRes.diff.entries[Number(k)]?.suggestedAction !== "NONE"
                )
              }
              onClick={runApply}
              className="erp-btn-primary px-4 py-1.5 rounded text-xs font-sans font-medium cursor-pointer disabled:opacity-50"
            >
              {applying ? copy.applying : copy.apply}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
