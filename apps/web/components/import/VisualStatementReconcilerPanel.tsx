"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ImageUp,
  FileKey2,
  CheckSquare,
  Square,
  RefreshCw,
  Download,
  X,
  CheckCircle2,
  AlertTriangle,
  Upload,
  KeyRound,
} from "lucide-react";
import {
  applyStatementDiff,
  extractVisualStatement,
  VisualStatementDiffResponse,
} from "@/lib/api";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { formatCurrencyInput, formatRupiah, parseCurrencyInput } from "@/lib/utils";
import { useLanguage } from "@/context/LanguageContext";
import { useToast } from "@/context/ToastContext";
import { ErpDatePicker } from "@/components/primitives/ErpDatePicker";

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
    label: { en: "Missing in Ledger", id: "Belum Tercatat", zh: "系统缺失" },
    cls: "bg-urgency/10 text-urgency border-urgency/30",
  },
  DUPLICATE_IN_ERP: {
    label: { en: "Not on Statement", id: "Tidak di Tagihan", zh: "账单未见" },
    cls: "bg-surface-subtle text-text-secondary border-border-subtle",
  },
  SELF_TRANSFER_IGNORED: {
    label: { en: "Self-Transfer", id: "Transfer Sendiri", zh: "内部互转" },
    cls: "bg-surface-subtle text-text-tertiary border-border-subtle",
  },
};

const ACTION_LABEL: Record<string, Record<"en" | "id" | "zh", string>> = {
  NONE: { en: "Synced", id: "Sinkron", zh: "已同步" },
  UPDATE_AMOUNT: { en: "Update amount", id: "Sesuaikan nominal", zh: "更新金额" },
  CREATE_ITEM: { en: "Add to ledger", id: "Tambahkan ke catatan", zh: "添加到账本" },
  DEFER_TO_NEXT_CYCLE: { en: "Move to next cycle", id: "Geser ke periode depan", zh: "移至下期" },
  IGNORE_SELF_TRANSFER: { en: "Ignored (internal move)", id: "Diabaikan (transfer internal)", zh: "已忽略(内部转账)" },
};

function isActionSelectable(
  entry: { suggestedAction: string },
  instrument: "CREDIT_CARD" | "PAYLATER" | "PERSONAL_DEBT" | "BANK_ACCOUNT",
): boolean {
  if (
    entry.suggestedAction === "NONE" ||
    entry.suggestedAction === "IGNORE_SELF_TRANSFER"
  ) {
    return false;
  }
  if (instrument !== "CREDIT_CARD" && entry.suggestedAction === "DEFER_TO_NEXT_CYCLE") {
    return false;
  }
  return true;
}

function getDataUrlBase64Length(dataUrl: string): number {
  return String(dataUrl || "").replace(/^data:[^;]+;base64,/i, "").length;
}

function compressImageElement(
  rawDataUrl: string,
  originalMime: string,
  originalBytes: number,
  maxSide: number,
  quality: number,
  forceRecompress: boolean,
): Promise<{ dataUrl: string; mimeType: string }> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || typeof Image === "undefined") {
      resolve({ dataUrl: rawDataUrl, mimeType: originalMime || "image/jpeg" });
      return;
    }
    const img = new Image();
    img.onload = () => {
      const needsScale = img.width > maxSide || img.height > maxSide;
      const needsCompress =
        forceRecompress || originalBytes > 160_000 || originalMime !== "image/jpeg";
      if (!needsScale && !needsCompress) {
        resolve({ dataUrl: rawDataUrl, mimeType: originalMime || "image/jpeg" });
        return;
      }
      const scale = needsScale ? Math.min(maxSide / img.width, maxSide / img.height) : 1;
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve({ dataUrl: rawDataUrl, mimeType: originalMime || "image/jpeg" });
        return;
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const compressed = canvas.toDataURL("image/jpeg", quality);
      if (compressed.length < rawDataUrl.length || needsScale || forceRecompress) {
        resolve({ dataUrl: compressed, mimeType: "image/jpeg" });
      } else {
        resolve({ dataUrl: rawDataUrl, mimeType: originalMime || "image/jpeg" });
      }
    };
    img.onerror = () => resolve({ dataUrl: rawDataUrl, mimeType: originalMime || "image/jpeg" });
    img.src = rawDataUrl;
  });
}

export function VisualStatementReconcilerPanel({
  month,
  year,
  onApplied,
}: VisualStatementReconcilerPanelProps) {
  const { isAmountsMasked } = usePrivacyMask();
  const maskRp = (n: number) => formatRupiah(n, isAmountsMasked);
  const { locale } = useLanguage();
  const { toast } = useToast();

  const [instrument, setInstrument] = useState<
    "CREDIT_CARD" | "PAYLATER" | "PERSONAL_DEBT" | "BANK_ACCOUNT"
  >("BANK_ACCOUNT");
  const [inputMode, setInputMode] = useState<"screenshots" | "pdf" | "text">("screenshots");
  const [images, setImages] = useState<Array<{ dataUrl: string; mimeType: string; name: string }>>(
    [],
  );
  const [pdfBase64, setPdfBase64] = useState<string | null>(null);
  const [pdfFileName, setPdfFileName] = useState<string>("");
  const [pdfPassword, setPdfPassword] = useState<string>("");
  const [rawText, setRawText] = useState("");
  const [reportedTotalInput, setReportedTotalInput] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeStage, setAnalyzeStage] = useState<number>(0);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [tipIndex, setTipIndex] = useState<number>(0);
  const [missingVisionKey, setMissingVisionKey] = useState<"missing" | "invalid" | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null);
  const [csvFileName, setCsvFileName] = useState("");
  const [applying, setApplying] = useState(false);
  const [diffRes, setDiffRes] = useState<VisualStatementDiffResponse | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<Record<number, boolean>>({});
  const [dateOverrides, setDateOverrides] = useState<Record<number, string>>({});

  useEffect(() => {
    if (!analyzing) {
      setAnalyzeStage(0);
      setElapsedMs(0);
      return;
    }
    const startedAt = Date.now();
    setAnalyzeStage(1);
    setElapsedMs(0);
    setTipIndex(0);
    const t1 = setTimeout(() => setAnalyzeStage(2), 450);
    const t2 = setTimeout(() => setAnalyzeStage(3), 1800);
    const t3 = setTimeout(() => setAnalyzeStage(4), 3800);
    const clock = setInterval(() => {
      setElapsedMs(Date.now() - startedAt);
    }, 100);
    const tipClock = setInterval(() => {
      setTipIndex((prev) => (prev + 1) % 3);
    }, 3200);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearInterval(clock);
      clearInterval(tipClock);
    };
  }, [analyzing]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const param = new URLSearchParams(window.location.search).get("instrument")?.toUpperCase();
    if (
      param === "CREDIT_CARD" ||
      param === "PAYLATER" ||
      param === "PERSONAL_DEBT" ||
      param === "BANK_ACCOUNT"
    ) {
      setInstrument(param);
    }
  }, []);

  useEffect(() => {
    setDiffRes(null);
    setSelectedIdx({});
    setDateOverrides({});
    setScanError(null);
    setAppliedNotice(null);
  }, [instrument, month, year]);

  const copy =
    locale === "id"
      ? {
          title: "Cocokkan Tagihan & Mutasi",
          subtitle:
            "Unggah beberapa screenshot tagihan CC/PayLater (maks 8), buka PDF ber-password di memori (tidak disimpan), atau tempel teks mutasi bank untuk mencocokkan catatan dengan kenyataan.",
          tabShots: "Screenshot (1-8)",
          tabPdf: "PDF Tagihan",
          tabText: "Teks / CSV",
          uploadImg: "Pilih Screenshot (Maks 8)",
          pasteHint: "Bisa langsung tekan Ctrl+V screenshot berurutan. Duplikat antar gambar otomatis digabung.",
          uploadPdf: "Pilih File PDF",
          pdfPassLabel: "Password PDF (opsional, mis. DDMMYYYY)",
          pdfNotice: "File PDF dan password hanya dibaca di memori sementara lalu langsung dihapus.",
          headerTotalLabel: "Total di Header Tagihan (opsional)",
          analyze: "Cocokkan Sekarang",
          analyzing: "Memproses...",
          apply: "Terapkan Perubahan Terpilih",
          applying: "Menerapkan...",
          exportJson: "Unduh JSON",
          stmtTotal: "Total Terbaca",
          erpTotal: "Tercatat di Aplikasi",
          netDelta: "Selisih Bersih",
          colItem: "Transaksi & Status",
          colStmt: "Tagihan",
          colErp: "Di Catatan",
          colAction: "Saran Tindakan",
          mathOk: "Hitungan cocok",
          mathDiff: "Selisih header",
          overlapNote: "duplikat overlap digabung",
          selfTransferNote: "transfer sendiri diabaikan",
        }
      : locale === "zh"
        ? {
            title: "账单与流水对账",
            subtitle:
              "上传多张账单截图（最多8张）、在内存中解锁加密PDF（不保存密码），或粘贴银行流水，一键核对漏记与金额差异。",
            tabShots: "截图 (1-8张)",
            tabPdf: "加密 PDF",
            tabText: "粘贴文本",
            uploadImg: "选择截图（最多8张）",
            pasteHint: "支持直接按 Ctrl+V 连续粘贴截图，相邻重叠行会自动合并去重。",
            uploadPdf: "选择 PDF 文件",
            pdfPassLabel: "PDF 密码（可选，例如生日 DDMMYYYY）",
            pdfNotice: "PDF 与密码仅在内存中临时解析，不会保存到数据库或磁盘。",
            headerTotalLabel: "账单汇总金额（可选核验）",
            analyze: "开始核对差异",
            analyzing: "正在解析...",
            apply: "应用所选修正",
            applying: "正在同步...",
            exportJson: "导出 JSON",
            stmtTotal: "解析总额",
            erpTotal: "系统已记",
            netDelta: "净差额",
            colItem: "交易与状态",
            colStmt: "账单金额",
            colErp: "系统金额",
            colAction: "建议操作",
            mathOk: "总额核验一致",
            mathDiff: "账单总额差异",
            overlapNote: "条重叠行已合并",
            selfTransferNote: "条内部转账已忽略",
          }
        : {
            title: "Statement & Bank Reconciliation",
            subtitle:
              "Upload up to 8 statement screenshots, unlock a password-protected PDF in memory only, or paste statement text to match against recorded entries.",
            tabShots: "Screenshots (1-8)",
            tabPdf: "Password PDF",
            tabText: "Paste Text",
            uploadImg: "Select Screenshots (Max 8)",
            pasteHint: "Paste screenshots directly with Ctrl+V. Overlapping rows across screenshots are merged.",
            uploadPdf: "Choose PDF File",
            pdfPassLabel: "PDF Password (optional, e.g. DDMMYYYY)",
            pdfNotice: "Your PDF and password stay in temporary memory only and are never saved.",
            headerTotalLabel: "Statement Total Check (optional)",
            analyze: "Match & Compare",
            analyzing: "Processing...",
            apply: "Apply Selected Fixes",
            applying: "Applying...",
            exportJson: "Download JSON",
            stmtTotal: "Statement Total",
            erpTotal: "Recorded in Ledger",
            netDelta: "Net Difference",
            colItem: "Item & Status",
            colStmt: "Statement",
            colErp: "In Ledger",
            colAction: "Suggested Fix",
            mathOk: "Math matches header",
            mathDiff: "Header variance",
            overlapNote: "overlapping rows merged",
            selfTransferNote: "internal transfers ignored",
          };

  const optimizeScreenshotDataUrl = (
    rawDataUrl: string,
    originalMime: string,
    originalBytes: number,
  ): Promise<{ dataUrl: string; mimeType: string }> =>
    compressImageElement(rawDataUrl, originalMime, originalBytes, 1440, 0.78, false);

  const appendImageFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (!result) return;
      const optimized = await optimizeScreenshotDataUrl(
        result,
        file.type || "image/jpeg",
        file.size,
      );
      setImages((prev) => {
        if (prev.length >= 8) {
          toast({
            title: copy.title,
            description:
              locale === "id"
                ? "Maksimal 8 screenshot per sesi."
                : locale === "zh"
                  ? "单次最多上传 8 张截图。"
                  : "Maximum 8 screenshots per batch.",
            variant: "warning",
          });
          return prev;
        }
        return [
          ...prev,
          {
            dataUrl: optimized.dataUrl,
            mimeType: optimized.mimeType,
            name: file.name || `shot-${prev.length + 1}`,
          },
        ];
      });
    };
    reader.readAsDataURL(file);
  };

  const handlePdfFile = (file: File) => {
    if (file.size > 6_000_000) {
      toast({
        title: copy.title,
        description: "PDF file must be under 6 MB.",
        variant: "error",
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (result) {
        setPdfBase64(result);
        setPdfFileName(file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleTextFile = async (file: File) => {
    if (file.size > 2_000_000) {
      toast({
        title: copy.title,
        description: "CSV or TXT statement file must be under 2 MB.",
        variant: "error",
      });
      return;
    }
    const content = (await file.text()).replace(/^\uFEFF/, "").trim();
    if (content) {
      setRawText(content);
      setCsvFileName(file.name);
      setMissingVisionKey(null);
      setScanError(null);
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          setInputMode("screenshots");
          appendImageFile(file);
          return;
        }
      }
    }
  };

  const canAnalyze =
    !analyzing &&
    ((inputMode === "screenshots" && images.length > 0) ||
      (inputMode === "pdf" && Boolean(pdfBase64)) ||
      (inputMode === "text" && Boolean(rawText.trim())));

  const runAnalyze = async () => {
    if (!canAnalyze) return;
    setAnalyzing(true);
    setMissingVisionKey(null);
    setScanError(null);
    setAppliedNotice(null);
    setDateOverrides({});

    let imagesToSend = images;
    if (inputMode === "screenshots" && imagesToSend.length > 0) {
      let totalB64 = imagesToSend.reduce((sum, im) => sum + getDataUrlBase64Length(im.dataUrl), 0);
      if (totalB64 > 3_200_000) {
        const compressed = await Promise.all(
          imagesToSend.map(async (im) => {
            const next = await compressImageElement(
              im.dataUrl,
              im.mimeType,
              1_000_000,
              1150,
              0.68,
              true,
            );
            return { ...im, dataUrl: next.dataUrl, mimeType: next.mimeType };
          }),
        );
        imagesToSend = compressed;
        setImages(compressed);
        totalB64 = compressed.reduce((sum, im) => sum + getDataUrlBase64Length(im.dataUrl), 0);
      }
      if (totalB64 > 3_600_000) {
        const sizeErr =
          locale === "id"
            ? "Ukuran gabungan screenshot masih terlalu besar untuk sekali kirim. Bagi menjadi batch 1-3 screenshot lalu coba lagi."
            : locale === "zh"
              ? "截图合集体积过大，无法单次上传。请分成每批 1-3 张截图后重试。"
              : "Combined screenshot payload is too large for a single upload. Split into batches of 1-3 screenshots and retry.";
        setAnalyzing(false);
        setScanError(sizeErr);
        toast({
          title: copy.title,
          description: sizeErr,
          variant: "warning",
        });
        return;
      }
    }

    const reportedVal = parseCurrencyInput(reportedTotalInput);
    const res = await extractVisualStatement({
      month,
      year,
      instrument,
      ...(inputMode === "screenshots" && imagesToSend.length > 0
        ? { images: imagesToSend.map((im) => ({ imageBase64: im.dataUrl, mimeType: im.mimeType })) }
        : {}),
      ...(inputMode === "pdf" && pdfBase64
        ? { pdfBase64, pdfPassword: pdfPassword || undefined }
        : {}),
      ...(inputMode === "text" && rawText.trim() ? { rawText: rawText.trim() } : {}),
      ...(reportedVal > 0 ? { reportedStatementTotalRp: reportedVal } : {}),
    });
    setAnalyzing(false);
    if (!res.success || !res.data) {
      const errText = res.error || "Unable to read statement.";
      const isInvalidKey = errText.includes("VISION_KEY_INVALID");
      const isMissingKey =
        errText.includes("VISION_KEY_MISSING") || /Gemini API key/i.test(errText);
      const cleanMsg = errText
        .replace("[VISION_KEY_MISSING]", "")
        .replace("[VISION_KEY_INVALID]", "")
        .trim();
      if (isInvalidKey) {
        setMissingVisionKey("invalid");
      } else if (isMissingKey) {
        setMissingVisionKey("missing");
      } else {
        setScanError(cleanMsg);
      }
      toast({
        title: copy.title,
        description: cleanMsg,
        variant: isInvalidKey || isMissingKey ? "warning" : "error",
      });
      return;
    }
    setDiffRes(res.data);
    if (!reportedTotalInput && res.data.detectedStatementTotalRp && res.data.detectedStatementTotalRp > 0) {
      setReportedTotalInput(formatCurrencyInput(res.data.detectedStatementTotalRp));
    }
    const nextSel: Record<number, boolean> = {};
    res.data.diff.entries.forEach((entry, idx) => {
      if (isActionSelectable(entry, instrument)) {
        nextSel[idx] = true;
      }
    });
    setSelectedIdx(nextSel);
  };

  const runApply = async () => {
    if (!diffRes) return;
    const picked = diffRes.diff.entries
      .map((entry, idx) => ({ entry, idx }))
      .filter(({ entry, idx }) => selectedIdx[idx] && isActionSelectable(entry, instrument));

    const actions = picked.map(({ entry, idx }) => {
      const act = entry.suggestedAction as "UPDATE_AMOUNT" | "CREATE_ITEM" | "DEFER_TO_NEXT_CYCLE";
      const overrideDate = dateOverrides[idx];
      const resolvedDateIso =
        overrideDate && /^\d{4}-\d{2}-\d{2}$/.test(overrideDate)
          ? overrideDate
          : entry.statementLine?.dateIso;
      return {
        action: act,
        existingItemId: entry.existingItem?.id,
        label: entry.statementLine?.label || entry.existingItem?.label || "Statement Item",
        amountRp: entry.statementLine?.amountRp ?? entry.existingItem?.amountRp ?? 0,
        dateIso: resolvedDateIso,
        chargeType: (["FULL", "INSTALLMENT", "RECURRING"].includes(
          entry.statementLine?.chargeType || "",
        )
          ? entry.statementLine?.chargeType
          : "FULL") as "FULL" | "INSTALLMENT" | "RECURRING",
        tenorMonths: entry.statementLine?.totalTenor ?? 1,
        category: entry.statementLine?.category,
      };
    });

    if (actions.length === 0) return;
    setApplying(true);
    setAppliedNotice(null);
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
    const countApplied = res.appliedCount ?? actions.length;
    const noticeMsg =
      locale === "id"
        ? `Berhasil menerapkan ${countApplied} pembaruan ke ledger.`
        : locale === "zh"
          ? `已成功将 ${countApplied} 项更新写入账本。`
          : `Applied ${countApplied} updates to ledger.`;
    toast({
      title: copy.title,
      description: noticeMsg,
      variant: "success",
    });
    window.dispatchEvent(new Event("erp:data-mutated"));
    onApplied?.();

    if (inputMode === "screenshots") {
      const appliedIndices = new Set(picked.map((p) => p.idx));
      let erpDelta = 0;
      const nextEntries: VisualStatementDiffResponse["diff"]["entries"] = [];
      diffRes.diff.entries.forEach((entry, idx) => {
        if (!appliedIndices.has(idx)) {
          nextEntries.push(entry);
          return;
        }
        if (entry.suggestedAction === "CREATE_ITEM") {
          const amt = entry.statementLine?.amountRp ?? 0;
          const overrideDate = dateOverrides[idx];
          const updatedStatementLine =
            entry.statementLine && overrideDate && /^\d{4}-\d{2}-\d{2}$/.test(overrideDate)
              ? { ...entry.statementLine, dateIso: overrideDate }
              : entry.statementLine;
          erpDelta += amt;
          nextEntries.push({
            status: "MATCHED",
            statementLine: updatedStatementLine,
            existingItem: {
              id: -(idx + 1),
              label: entry.statementLine?.label || "Statement Item",
              amountRp: amt,
              chargeType: entry.statementLine?.chargeType || "FULL",
              isActive: true,
            },
            suggestedAction: "NONE",
            deltaRp: 0,
          });
        } else if (entry.suggestedAction === "UPDATE_AMOUNT") {
          const stmtAmt = entry.statementLine?.amountRp ?? 0;
          const prevAmt = entry.existingItem?.amountRp ?? 0;
          erpDelta += stmtAmt - prevAmt;
          nextEntries.push({
            status: "MATCHED",
            statementLine: entry.statementLine,
            existingItem: entry.existingItem
              ? { ...entry.existingItem, amountRp: stmtAmt }
              : undefined,
            suggestedAction: "NONE",
            deltaRp: 0,
          });
        } else if (entry.suggestedAction === "DEFER_TO_NEXT_CYCLE") {
          erpDelta -= entry.existingItem?.amountRp ?? 0;
        }
      });

      const nextErpTotal = Math.max(0, diffRes.diff.erpCurrentTotalRp + erpDelta);
      setDiffRes({
        ...diffRes,
        diff: {
          ...diffRes.diff,
          erpCurrentTotalRp: nextErpTotal,
          netDeltaRp: diffRes.diff.statementTotalRp - nextErpTotal,
          matchedCount: nextEntries.filter((e) => e.status === "MATCHED").length,
          diffCount: nextEntries.filter((e) => e.status === "AMOUNT_DIFF").length,
          missingCount: nextEntries.filter((e) => e.status === "MISSING_IN_ERP").length,
          duplicateCount: nextEntries.filter((e) => e.status === "DUPLICATE_IN_ERP").length,
          entries: nextEntries,
        },
      });
      setSelectedIdx({});
      setDateOverrides({});
      setAppliedNotice(noticeMsg);
      return;
    }

    setDateOverrides({});
    await runAnalyze();
    setAppliedNotice(noticeMsg);
  };

  const handleDownloadJson = () => {
    if (!diffRes) return;
    const payload = {
      period: `${diffRes.month}/${diffRes.year}`,
      instrument: diffRes.instrument,
      sourceMode: diffRes.sourceMode,
      statementTotalRp: diffRes.diff.statementTotalRp,
      extractedLines: diffRes.extractedLines,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `statement-${diffRes.instrument.toLowerCase()}-${diffRes.year}-${String(diffRes.month).padStart(2, "0")}.json`;
    a.click();
    URL.revokeObjectURL(url);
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
          <option value="CREDIT_CARD">
            {locale === "id" ? "Kartu Kredit" : locale === "zh" ? "信用卡" : "Credit Card"}
          </option>
          <option value="PAYLATER">SPayLater / PayLater</option>
          <option value="BANK_ACCOUNT">
            {locale === "id" ? "Mutasi Rekening Bank" : locale === "zh" ? "银行账户流水" : "Bank Statement"}
          </option>
          <option value="PERSONAL_DEBT">
            {locale === "id" ? "Pinjaman Pribadi" : locale === "zh" ? "个人借款" : "Personal Loan"}
          </option>
        </select>
      </div>

      {/* Mode Tabs */}
      <div className="inline-flex flex-wrap p-0.5 rounded-lg bg-surface-subtle border border-border-subtle gap-0.5">
        {(
          [
            { key: "screenshots", label: copy.tabShots },
            { key: "pdf", label: copy.tabPdf },
            { key: "text", label: copy.tabText },
          ] as const
        ).map((tb) => (
          <button
            key={tb.key}
            type="button"
            data-compact="true"
            onClick={() => setInputMode(tb.key)}
            className={`px-3 py-1 rounded-md text-xs font-sans font-medium cursor-pointer transition-colors ${
              inputMode === tb.key
                ? "bg-surface text-text-primary shadow-xs"
                : "text-text-secondary hover:text-text-primary"
            }`}
          >
            {tb.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7 rounded-md border border-dashed border-border-strong bg-surface-subtle/30 p-4 space-y-3">
          {inputMode === "screenshots" && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="erp-btn-secondary inline-flex items-center gap-2 px-3 py-1.5 rounded text-xs font-sans font-medium cursor-pointer">
                  <ImageUp className="w-4 h-4 text-accent" />
                  <span>{copy.uploadImg}</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      for (const f of Array.from(e.target.files ?? [])) {
                        appendImageFile(f);
                      }
                      e.target.value = "";
                    }}
                  />
                </label>
                {images.length > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-text-secondary">
                    {images.length}/8
                  </span>
                )}
              </div>
              <p className="text-[11px] font-sans text-text-tertiary">{copy.pasteHint}</p>
              {images.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  {images.map((im, i) => (
                    <div
                      key={i}
                      className={`relative overflow-hidden rounded border bg-canvas p-1 transition-colors ${
                        analyzing ? "border-accent/60" : "border-border-subtle"
                      }`}
                    >
                      <img
                        src={im.dataUrl}
                        alt={im.name}
                        className="h-24 w-full object-contain rounded"
                      />
                      {analyzing && <div className="erp-thumb-scan" aria-hidden="true" />}
                      {!analyzing && (
                        <button
                          type="button"
                          data-compact="true"
                          onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                          className="absolute top-1 right-1 p-0.5 rounded bg-surface/90 text-text-secondary hover:text-urgency cursor-pointer"
                          aria-label="Remove screenshot"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {inputMode === "pdf" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <label className="erp-btn-secondary inline-flex items-center gap-2 px-3 py-1.5 rounded text-xs font-sans font-medium cursor-pointer">
                  <FileKey2 className="w-4 h-4 text-accent" />
                  <span>{copy.uploadPdf}</span>
                  <input
                    type="file"
                    accept="application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handlePdfFile(f);
                      e.target.value = "";
                    }}
                  />
                </label>
                {pdfFileName && (
                  <span className="text-xs font-sans text-text-primary">{pdfFileName}</span>
                )}
              </div>
              <div>
                <label className="block text-[11px] font-sans text-text-tertiary mb-1">
                  {copy.pdfPassLabel}
                </label>
                <input
                  type="password"
                  value={pdfPassword}
                  onChange={(e) => setPdfPassword(e.target.value)}
                  placeholder="Optional PDF password"
                  className="w-full max-w-xs px-3 py-1.5 rounded border border-border bg-canvas text-xs font-sans text-text-primary"
                />
              </div>
              <p className="text-[11px] font-sans text-text-tertiary">{copy.pdfNotice}</p>
            </div>
          )}

          {inputMode === "text" && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <label className="erp-btn-secondary inline-flex items-center gap-2 px-3 py-1.5 rounded text-xs font-sans font-medium cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-accent" />
                  <span>
                    {locale === "id"
                      ? "Pilih File CSV / TXT"
                      : locale === "zh"
                        ? "上传 CSV / TXT"
                        : "Upload CSV / TXT"}
                  </span>
                  <input
                    type="file"
                    accept=".csv,.txt,text/csv,text/plain"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleTextFile(f);
                      e.target.value = "";
                    }}
                  />
                </label>
                {csvFileName && (
                  <span className="text-xs font-sans text-text-secondary">{csvFileName}</span>
                )}
              </div>
              <textarea
                rows={5}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Paste statement rows or upload KlikBCA / Mandiri / Permata CSV (e.g. 24/11 BIAYA E-BILLING Rp 5.000)..."
                className="w-full rounded-md border border-border bg-canvas p-3 text-xs font-sans text-text-primary placeholder:text-text-disabled focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
              />
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-md border border-border-subtle bg-surface-subtle/20 p-4 space-y-3">
          <div>
            <label className="block text-[11px] font-sans text-text-tertiary mb-1">
              {copy.headerTotalLabel}
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={reportedTotalInput}
              onChange={(e) => setReportedTotalInput(formatCurrencyInput(e.target.value))}
              placeholder="Rp 0"
              className="w-full px-3 py-1.5 rounded border border-border bg-canvas text-xs font-mono tabular-nums text-text-primary"
            />
          </div>

          <button
            type="button"
            disabled={!canAnalyze}
            onClick={runAnalyze}
            className="erp-btn-primary w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded text-xs font-sans font-medium cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${analyzing ? "animate-spin" : ""}`} />
            <span>{analyzing ? copy.analyzing : copy.analyze}</span>
          </button>
        </div>
      </div>

      {missingVisionKey && (
        <div
          role="alert"
          className="erp-callout-caution erp-section-reveal rounded-lg p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <KeyRound className="w-4 h-4 text-caution shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-sans font-semibold text-text-primary">
                {missingVisionKey === "invalid"
                  ? locale === "id"
                    ? "Kunci Gemini API ditolak saat memindai screenshot"
                    : locale === "zh"
                      ? "Gemini API Key 无效或无权限，无法识别截图"
                      : "Gemini API key was rejected when scanning screenshots"
                  : locale === "id"
                    ? "Kunci Gemini API belum diisi untuk scan screenshot"
                    : locale === "zh"
                      ? "尚未配置用于识别截图的 Gemini API Key"
                      : "Gemini API key required to scan statement screenshots"}
              </div>
              <p className="font-sans text-text-secondary leading-relaxed">
                {locale === "id"
                  ? "Simpan Gemini API Key Anda di Preferensi -> Tampilan, Akun & AI -> Marquee AI. Mode PDF ber-password dan CSV / Teks langsung jalan tanpa API key."
                  : locale === "zh"
                    ? "请在 偏好设置 -> 显示、账户与 AI -> Marquee AI 中填写 Gemini API Key。加密 PDF 与 CSV/文本对账无需 API Key 即可直接使用。"
                    : "Save your Gemini API key in Preferences -> Display, Account & AI -> Marquee AI. Password PDF and CSV / Paste Text work immediately without an API key."}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/preferences?sub=display#marquee-ai-settings"
              className="erp-btn-primary px-3 py-1.5 rounded text-xs font-sans font-medium whitespace-nowrap"
            >
              {locale === "id"
                ? "Isi Gemini API Key"
                : locale === "zh"
                  ? "去填写 API Key"
                  : "Open AI Key Settings"}
            </Link>
            <button
              type="button"
              data-compact="true"
              onClick={() => {
                setMissingVisionKey(null);
                setInputMode("pdf");
              }}
              className="erp-btn-secondary px-2.5 py-1.5 rounded text-xs font-sans font-medium cursor-pointer"
            >
              {copy.tabPdf}
            </button>
          </div>
        </div>
      )}

      {scanError && (
        <div
          role="alert"
          className="erp-section-reveal rounded-lg border border-urgency/40 bg-urgency/5 p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 text-urgency shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-sans font-semibold text-text-primary">
                {locale === "id"
                  ? "Pemindaian mutasi gagal"
                  : locale === "zh"
                    ? "账单识别失败"
                    : "Statement scan failed"}
              </div>
              <p className="font-sans text-text-secondary leading-relaxed break-words">
                {scanError}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-compact="true"
              disabled={!canAnalyze}
              onClick={() => void runAnalyze()}
              className="erp-btn-secondary px-3 py-1.5 rounded text-xs font-sans font-medium cursor-pointer disabled:opacity-50"
            >
              {locale === "id" ? "Coba Lagi" : locale === "zh" ? "重试" : "Retry"}
            </button>
          </div>
        </div>
      )}

      {analyzing && (
        <div
          aria-live="polite"
          className="erp-section-reveal rounded-lg border border-border bg-surface-subtle/40 p-4 space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-sans">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-accent animate-pulse" aria-hidden="true" />
              <span className="font-semibold text-text-primary">
                {inputMode === "screenshots"
                  ? locale === "id"
                    ? `Memindai ${images.length} screenshot tagihan`
                    : locale === "zh"
                      ? `正在识别 ${images.length} 张账单截图`
                      : `Scanning ${images.length} statement ${images.length === 1 ? "screenshot" : "screenshots"}`
                  : inputMode === "pdf"
                    ? locale === "id"
                      ? "Membaca PDF tagihan di memori"
                      : locale === "zh"
                        ? "正在内存中解析 PDF 账单"
                        : "Parsing PDF statement in memory"
                    : locale === "id"
                      ? "Mencocokkan baris teks / CSV"
                      : locale === "zh"
                        ? "正在核对文本 / CSV 流水"
                        : "Matching pasted text / CSV rows"}
              </span>
            </div>
            <span className="font-mono tabular-nums text-[11px] px-2 py-0.5 rounded border border-border-subtle bg-canvas text-text-secondary">
              {(elapsedMs / 1000).toFixed(1)}s
            </span>
          </div>

          <div className="relative h-1 w-full rounded-full overflow-hidden bg-surface">
            <div className="erp-scan-bar h-full rounded-full bg-accent" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {(locale === "id"
              ? [
                  "1. Optimalkan gambar di memori",
                  "2. Ekstrak baris & nominal tagihan",
                  "3. Gabungkan baris overlap",
                  "4. Cocokkan dengan catatan ledger",
                ]
              : locale === "zh"
                ? [
                    "1. 内存中优化文件",
                    "2. 提取交易明细与总额",
                    "3. 合并相邻截图重叠行",
                    "4. 与系统账本逐笔核对",
                  ]
                : [
                    "1. Optimize file in memory",
                    "2. Extract merchant rows & totals",
                    "3. Merge overlapping rows",
                    "4. Match against ledger entries",
                  ]
            ).map((stepLabel, idx) => {
              const stepNum = idx + 1;
              const isDone = analyzeStage > stepNum;
              const isActive = analyzeStage === stepNum;
              return (
                <div
                  key={stepLabel}
                  className={`flex items-center gap-2 rounded-md border px-2.5 py-2 text-[11px] font-sans transition-colors ${
                    isDone
                      ? "border-delta-positive/30 bg-delta-positive/5 text-text-primary"
                      : isActive
                        ? "border-accent/50 bg-surface text-text-primary font-medium"
                        : "border-border-subtle bg-canvas/50 text-text-tertiary"
                  }`}
                >
                  {isDone ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-delta-positive shrink-0" />
                  ) : (
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        isActive ? "bg-accent animate-pulse" : "bg-border-strong"
                      }`}
                    />
                  )}
                  <span className="truncate">{stepLabel}</span>
                </div>
              );
            })}
          </div>

          <div className="text-[11px] font-sans text-text-tertiary border-t border-border-subtle/70 pt-2">
            {(locale === "id"
              ? [
                  "Tips: Anda bisa tempel langsung beberapa screenshot berurutan dengan Ctrl+V.",
                  "Tips: Baris yang terpotong atau muncul dua kali di dua screenshot otomatis digabung.",
                  "Tips: Pembayaran tagihan bulan lalu (CR / Payment Thank You) dan transfer sendiri otomatis disaring.",
                ]
              : locale === "zh"
                ? [
                    "提示：可直接按 Ctrl+V 连续粘贴多张账单截图。",
                    "提示：相邻截图之间的重复交易行会自动去重合并。",
                    "提示：还款记录与本人账户互转会自动过滤，避免重复计入。",
                  ]
                : [
                    "Tip: Paste consecutive screenshots directly with Ctrl+V.",
                    "Tip: Rows that repeat across scrolled screenshots are automatically merged.",
                    "Tip: Credit repayments and internal self-transfers are filtered out automatically.",
                  ])[tipIndex]}
          </div>
        </div>
      )}

      {diffRes && (
        <div className="space-y-4 pt-3 border-t border-border-subtle">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-sans">
            <div className="flex flex-wrap items-center gap-2">
              {typeof diffRes.elapsedMs === "number" && diffRes.elapsedMs > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-border-subtle bg-surface-subtle text-text-secondary font-mono tabular-nums text-[11px]">
                  {diffRes.extractedLines.length}{" "}
                  {locale === "id" ? "baris" : locale === "zh" ? "条" : "rows"} ·{" "}
                  {(diffRes.elapsedMs / 1000).toFixed(1)}s
                </span>
              )}
              {diffRes.diff.reportedStatementTotalRp ? (
                diffRes.diff.mathVerified ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-delta-positive/10 text-delta-positive">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{copy.mathOk}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-caution/10 text-caution">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>
                      {copy.mathDiff}: {maskRp(diffRes.diff.mathVarianceRp)}
                    </span>
                  </span>
                )
              ) : null}
              {diffRes.diff.overlapRemovedCount > 0 && (
                <span className="text-text-tertiary font-mono tabular-nums">
                  {diffRes.diff.overlapRemovedCount} {copy.overlapNote}
                </span>
              )}
              {diffRes.diff.selfTransferIgnoredCount > 0 && (
                <span className="text-text-tertiary font-mono tabular-nums">
                  {diffRes.diff.selfTransferIgnoredCount} {copy.selfTransferNote}
                </span>
              )}
            </div>

            <button
              type="button"
              data-compact="true"
              onClick={handleDownloadJson}
              className="erp-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-sans font-medium cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{copy.exportJson}</span>
            </button>
          </div>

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

          {diffRes.diff.entries.length === 0 ? (
            <div className="rounded border border-border-subtle bg-surface-subtle/30 p-4 text-xs font-sans text-text-secondary">
              {locale === "id"
                ? `Tidak ada transaksi debit terbaca untuk periode ${String(month).padStart(2, "0")}/${year}. Periksa pemilih periode atau gunakan mode Teks / CSV.`
                : locale === "zh"
                  ? `未在 ${String(month).padStart(2, "0")}/${year} 的输入中识别到支出明细。请核对周期或改用文本 / CSV 模式。`
                  : `No debit transactions were extracted for ${String(month).padStart(2, "0")}/${year}. Check the selected period or try Paste Text / CSV mode.`}
            </div>
          ) : (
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
                    const canSelect = isActionSelectable(entry, instrument);
                    const isBankOtherEntry =
                      instrument === "BANK_ACCOUNT" && entry.status === "DUPLICATE_IN_ERP";
                    const isDisabledDefer =
                      !canSelect &&
                      instrument !== "CREDIT_CARD" &&
                      entry.suggestedAction === "DEFER_TO_NEXT_CYCLE";
                    const badgeLabel = isBankOtherEntry
                      ? locale === "id"
                        ? "Sudah di ledger (bank lain)"
                        : locale === "zh"
                          ? "账本已有(其他账户)"
                          : "Already in ledger (other bank)"
                      : badge.label[locale];
                    const actText = isDisabledDefer
                      ? locale === "id"
                        ? "Tidak perlu diubah"
                        : locale === "zh"
                          ? "无需操作"
                          : "No change needed"
                      : (ACTION_LABEL[entry.suggestedAction]?.[locale] ?? entry.suggestedAction);
                    return (
                      <tr key={idx} className="hover:bg-surface-hover/50">
                        <td className="py-2 px-3">
                          {canSelect ? (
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
                          ) : isDisabledDefer ? (
                            <button
                              type="button"
                              data-compact="true"
                              disabled
                              aria-disabled="true"
                              className="text-text-disabled opacity-40 cursor-not-allowed"
                              aria-label="Row requires no action"
                            >
                              <Square className="w-4 h-4" />
                            </button>
                          ) : null}
                        </td>
                        <td className="py-2 px-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-text-primary">
                              {entry.statementLine?.label || entry.existingItem?.label}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${badge.cls}`}
                            >
                              {badgeLabel}
                            </span>
                          </div>
                          {canSelect && entry.suggestedAction === "CREATE_ITEM" ? (
                            <div className="mt-1">
                              <ErpDatePicker
                                compact
                                ariaLabel="Edit transaction date"
                                value={dateOverrides[idx] ?? entry.statementLine?.dateIso ?? ""}
                                onChange={(isoDate) =>
                                  setDateOverrides((prev) => ({ ...prev, [idx]: isoDate }))
                                }
                              />
                            </div>
                          ) : entry.statementLine?.dateIso ? (
                            <div className="text-[11px] font-mono tabular-nums text-text-tertiary">
                              {entry.statementLine.dateIso}
                            </div>
                          ) : null}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-text-primary">
                          {entry.statementLine ? maskRp(entry.statementLine.amountRp) : "-"}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-text-secondary">
                          {entry.existingItem ? maskRp(entry.existingItem.amountRp) : "-"}
                        </td>
                        <td className="py-2 px-3 text-text-secondary">{actText}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {appliedNotice && (
            <div className="rounded border border-delta-positive/30 bg-delta-positive/5 px-3 py-2 text-xs font-sans text-delta-positive">
              {appliedNotice}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={
                applying ||
                !Object.entries(selectedIdx).some(([k, v]) => {
                  const entry = diffRes.diff.entries[Number(k)];
                  return Boolean(v && entry && isActionSelectable(entry, instrument));
                })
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
