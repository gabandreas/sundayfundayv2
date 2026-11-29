"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, Check, SlidersHorizontal } from "lucide-react";
import { Transaction, fetchTransactions } from "@/lib/api";
import { usePerspective } from "@/context/PerspectiveContext";
import { useLanguage } from "@/context/LanguageContext";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { useToast } from "@/context/ToastContext";
import { formatCurrencyInput, formatRupiah, parseCurrencyInput } from "@/lib/utils";

interface CategoryCapRow {
  id: string;
  category: string;
  monthlyCapRp: number;
  keywords: string[];
  active: boolean;
}

interface PresetSpec {
  id: string;
  label: Record<"en" | "id" | "zh", string>;
  defaultCapRp: number;
  keywords: string[];
}

const PRESET_CATEGORIES: PresetSpec[] = [
  {
    id: "cat_food",
    label: { en: "Food & Dining", id: "Makan & Minum", zh: "餐饮美食" },
    defaultCapRp: 900_000,
    keywords: ["makan", "food", "lunch", "dinner", "warteg", "gofood", "grabfood", "sate", "bakmi", "nasi", "ayam", "resto"],
  },
  {
    id: "cat_coffee",
    label: { en: "Coffee & Drinks", id: "Kopi & Minuman", zh: "咖啡饮品" },
    defaultCapRp: 300_000,
    keywords: ["kopi", "coffee", "kenangan", "starbucks", "fore", "tuku", "cafe", "latte", "americano", "boba", "teh"],
  },
  {
    id: "cat_transport",
    label: { en: "Transport & Fuel", id: "Transportasi & Bensin", zh: "交通出行" },
    defaultCapRp: 400_000,
    keywords: ["grab", "gojek", "ojek", "krl", "mrt", "transjakarta", "bensin", "pertamina", "shell", "parkir", "tol", "taxi"],
  },
  {
    id: "cat_groceries",
    label: { en: "Groceries & Mart", id: "Belanja Harian", zh: "日用商超" },
    defaultCapRp: 500_000,
    keywords: ["indomaret", "alfamart", "superindo", "hypermart", "grocery", "groceries", "sayur", "buah", "sabun", "minimarket"],
  },
  {
    id: "cat_shopping",
    label: { en: "Shopping & Lifestyle", id: "Belanja & Gaya Hidup", zh: "购物消费" },
    defaultCapRp: 400_000,
    keywords: ["tokopedia", "shopee", "lazada", "uniqlo", "baju", "sepatu", "elektronik", "gadget", "mall"],
  },
  {
    id: "cat_health",
    label: { en: "Health & Fitness", id: "Kesehatan & Olahraga", zh: "医疗健身" },
    defaultCapRp: 250_000,
    keywords: ["apotek", "obat", "dokter", "klinik", "clinic", "hospital", "gym", "vitamin", "fitness", "halodoc"],
  },
];

function matchTransactionToCap(tx: Transaction, cap: CategoryCapRow): boolean {
  const bk = (tx.bucketKey || "").trim().toLowerCase();
  if (bk) {
    if (bk === cap.id.toLowerCase() || bk === cap.category.toLowerCase()) return true;
  }
  const hay = `${tx.label || ""} ${tx.sourceType || ""}`.toLowerCase();
  const catLower = cap.category.toLowerCase();
  if (catLower.length >= 3 && hay.includes(catLower)) return true;
  for (const kw of cap.keywords) {
    if (kw.length >= 2 && hay.includes(kw.toLowerCase())) return true;
  }
  return false;
}

export function CategoryBudgetsCard({
  month,
  year,
  revisionTick,
  isLocked,
}: {
  month: number;
  year: number;
  revisionTick: number;
  isLocked: boolean;
}) {
  const { locale } = useLanguage();
  const { isAmountsMasked } = usePrivacyMask();
  const { studioConfig, updateStudioConfig } = usePerspective();
  const { toast } = useToast();

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCapInput, setNewCapInput] = useState("500.000");
  const [newKeywords, setNewKeywords] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCapInput, setEditCapInput] = useState("");

  useEffect(() => {
    let active = true;
    void fetchTransactions(month, year).then((txs) => {
      if (active) setTransactions(Array.isArray(txs) ? txs : []);
    });
    return () => {
      active = false;
    };
  }, [month, year, revisionTick]);

  const caps: CategoryCapRow[] = useMemo(
    () => (studioConfig?.categoryBudgets ?? []).filter((c) => c.active !== false),
    [studioConfig?.categoryBudgets],
  );

  const spendingTxs = useMemo(
    () =>
      transactions.filter(
        (tx) =>
          tx.type !== "INCOME" &&
          tx.sourceType !== "CONTRACT" &&
          tx.sourceType !== "OPERATIONAL_REFUND" &&
          Number(tx.amount) > 0,
      ),
    [transactions],
  );

  const rows = useMemo(() => {
    return caps.map((cap) => {
      let spentRp = 0;
      let txCount = 0;
      for (const tx of spendingTxs) {
        if (matchTransactionToCap(tx, cap)) {
          spentRp += Math.round(Number(tx.amount) || 0);
          txCount += 1;
        }
      }
      const pct = cap.monthlyCapRp > 0 ? Math.round((spentRp / cap.monthlyCapRp) * 100) : 0;
      const remainingRp = cap.monthlyCapRp - spentRp;
      return { cap, spentRp, txCount, pct, remainingRp };
    });
  }, [caps, spendingTxs]);

  const totalCapRp = rows.reduce((s, r) => s + r.cap.monthlyCapRp, 0);
  const totalMatchedSpentRp = rows.reduce((s, r) => s + r.spentRp, 0);

  const autoBreakdown = useMemo(() => {
    if (spendingTxs.length === 0) return { totalRp: 0, groups: [] as Array<{ id: string; label: string; spentRp: number; count: number; pct: number; preset?: PresetSpec }> };
    const buckets = new Map<string, { id: string; label: string; spentRp: number; count: number; preset?: PresetSpec }>();
    let totalRp = 0;
    for (const tx of spendingTxs) {
      const amt = Math.round(Number(tx.amount) || 0);
      if (amt <= 0) continue;
      totalRp += amt;
      const hay = `${tx.label || ""} ${tx.sourceType || ""}`.toLowerCase();
      const bk = (tx.bucketKey || "").trim().toLowerCase();
      let matchedPreset: PresetSpec | undefined = bk
        ? PRESET_CATEGORIES.find(
            (p) =>
              p.id.toLowerCase() === bk ||
              p.label.en.toLowerCase() === bk ||
              p.label.id.toLowerCase() === bk ||
              p.label.zh.toLowerCase() === bk,
          )
        : undefined;
      if (!matchedPreset) {
        for (const preset of PRESET_CATEGORIES) {
          if (preset.keywords.some((kw) => hay.includes(kw))) {
            matchedPreset = preset;
            break;
          }
        }
      }
      const key = matchedPreset ? matchedPreset.id : "cat_other";
      const label = matchedPreset
        ? matchedPreset.label[locale]
        : locale === "id"
          ? "Umum & Lainnya"
          : locale === "zh"
            ? "其他日常支出"
            : "General & Other";
      const prev = buckets.get(key) ?? { id: key, label, spentRp: 0, count: 0, preset: matchedPreset };
      prev.spentRp += amt;
      prev.count += 1;
      buckets.set(key, prev);
    }
    const groups = Array.from(buckets.values())
      .sort((a, b) => b.spentRp - a.spentRp)
      .map((g) => ({
        ...g,
        pct: totalRp > 0 ? Math.round((g.spentRp / totalRp) * 100) : 0,
      }));
    return { totalRp, groups };
  }, [spendingTxs, locale]);

  const persistCaps = async (nextCaps: CategoryCapRow[], msg: string) => {
    setSaving(true);
    const updated = await updateStudioConfig({ categoryBudgets: nextCaps });
    setSaving(false);
    if (updated) {
      toast({
        title:
          locale === "id"
            ? "Batas kategori diperbarui"
            : locale === "zh"
              ? "分类限额已更新"
              : "Category caps updated",
        description: msg,
        variant: "success",
      });
    } else {
      toast({
        title:
          locale === "id"
            ? "Gagal menyimpan"
            : locale === "zh"
              ? "保存失败"
              : "Save failed",
        description:
          locale === "id"
            ? "Tidak dapat memperbarui batas kategori sekarang."
            : locale === "zh"
              ? "当前无法保存分类限额，请重试。"
              : "Could not save category spending caps right now.",
        variant: "error",
      });
    }
  };

  const handleAddPreset = async (preset: PresetSpec) => {
    if (caps.some((c) => c.id === preset.id || c.category.toLowerCase() === preset.label[locale].toLowerCase())) {
      return;
    }
    const next: CategoryCapRow[] = [
      ...caps,
      {
        id: preset.id,
        category: preset.label[locale],
        monthlyCapRp: preset.defaultCapRp,
        keywords: preset.keywords,
        active: true,
      },
    ];
    await persistCaps(next, preset.label[locale]);
  };

  const handleAddCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    const category = newName.trim();
    const monthlyCapRp = parseCurrencyInput(newCapInput);
    if (!category || monthlyCapRp <= 0) return;
    const kwList = newKeywords
      .split(",")
      .map((k) => k.trim().toLowerCase())
      .filter((k) => k.length >= 2);
    const next: CategoryCapRow[] = [
      ...caps,
      {
        id: `cat_${Date.now()}`,
        category,
        monthlyCapRp,
        keywords: kwList.length > 0 ? kwList : [category.toLowerCase()],
        active: true,
      },
    ];
    setNewName("");
    setNewCapInput("500.000");
    setNewKeywords("");
    setAdding(false);
    await persistCaps(next, `${category} (${formatRupiah(monthlyCapRp)})`);
  };

  const handleSaveEdit = async (id: string) => {
    const val = parseCurrencyInput(editCapInput);
    if (val <= 0) return;
    const next = caps.map((c) => (c.id === id ? { ...c, monthlyCapRp: val } : c));
    setEditingId(null);
    await persistCaps(next, formatRupiah(val));
  };

  const handleDelete = async (id: string) => {
    const target = caps.find((c) => c.id === id);
    const next = caps.filter((c) => c.id !== id);
    await persistCaps(next, target?.category || "Removed");
  };

  const copy =
    locale === "id"
      ? {
          heading: "Batas Belanja per Kategori",
          sub: "Pantau pengeluaran bulanan di kategori harian (makan, kopi, transport, belanja) agar tidak bocor diam-diam.",
          addBtn: "Tambah Kategori",
          presetsTitle: "Tambah cepat kategori umum:",
          totalLabel: "Terpakai / Total Batas",
          emptyHint: "Belum ada batas kategori aktif. Pilih kategori cepat di bawah atau buat kategori sendiri.",
          overLabel: "Melewati batas",
          leftLabel: "tersisa",
          namePlaceholder: "Nama kategori (mis. Makan Siang)",
          kwPlaceholder: "Kata kunci transaksi, pisahkan koma (opsional)",
          save: "Simpan",
          cancel: "Batal",
        }
      : locale === "zh"
        ? {
            heading: "月度分类消费上限",
            sub: "按餐饮、咖啡、交通、日用等日常分类跟踪本期支出进度，提前预警超支。",
            addBtn: "新增分类",
            presetsTitle: "一键添加常见分类：",
            totalLabel: "已用 / 分类总限额",
            emptyHint: "尚未设置分类消费上限。点击下方常用分类一键开启，或自定义新增。",
            overLabel: "已超支",
            leftLabel: "剩余",
            namePlaceholder: "分类名称（如 餐饮美食）",
            kwPlaceholder: "匹配关键词，逗号分隔（可选）",
            save: "保存",
            cancel: "取消",
          }
        : {
            heading: "Monthly Category Spending Caps",
            sub: "Track everyday spending categories (Food, Coffee, Transport, Groceries) against monthly limits without adding extra accounts.",
            addBtn: "Add Category",
            presetsTitle: "Quick-add common categories:",
            totalLabel: "Matched Spend / Total Cap",
            emptyHint: "No category caps set yet. Pick a starter category below or add your own custom cap.",
            overLabel: "Over cap by",
            leftLabel: "left",
            namePlaceholder: "Category name (e.g. Dining Out)",
            kwPlaceholder: "Match keywords, comma-separated (optional)",
            save: "Save",
            cancel: "Cancel",
          };

  const unusedPresets = PRESET_CATEGORIES.filter(
    (p) => !caps.some((c) => c.id === p.id || c.category.toLowerCase() === p.label[locale].toLowerCase()),
  );

  return (
    <div className="rounded-xl erp-card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-accent shrink-0" />
            <h3 className="text-sm font-sans font-semibold text-text-primary">{copy.heading}</h3>
          </div>
          <p className="text-xs font-sans text-text-tertiary">{copy.sub}</p>
        </div>

        <div className="flex items-center gap-3">
          {caps.length > 0 && (
            <div className="text-right">
              <div className="text-[11px] font-sans text-text-tertiary">{copy.totalLabel}</div>
              <div className="text-xs font-mono tabular-nums font-semibold text-text-primary">
                {formatRupiah(totalMatchedSpentRp, isAmountsMasked)} /{" "}
                {formatRupiah(totalCapRp, isAmountsMasked)}
              </div>
            </div>
          )}
          {!isLocked && (
            <button
              type="button"
              data-compact="true"
              onClick={() => setAdding((v) => !v)}
              className="erp-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-sans font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{copy.addBtn}</span>
            </button>
          )}
        </div>
      </div>

      {adding && (
        <form
          onSubmit={(e) => void handleAddCustom(e)}
          className="rounded-lg border border-border-subtle bg-canvas/70 p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
        >
          <div className="sm:col-span-4">
            <label className="block text-[11px] font-sans text-text-tertiary mb-1">
              {copy.namePlaceholder}
            </label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={copy.namePlaceholder}
              required
              className="w-full rounded border border-border bg-surface px-2.5 py-1.5 text-xs font-sans text-text-primary"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-sans text-text-tertiary mb-1">
              Rp / {locale === "id" ? "Bulan" : locale === "zh" ? "月" : "Month"}
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={newCapInput}
              onChange={(e) => setNewCapInput(formatCurrencyInput(e.target.value))}
              required
              className="w-full rounded border border-border bg-surface px-2.5 py-1.5 text-xs font-mono tabular-nums text-text-primary"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-sans text-text-tertiary mb-1">
              {copy.kwPlaceholder}
            </label>
            <input
              type="text"
              value={newKeywords}
              onChange={(e) => setNewKeywords(e.target.value)}
              placeholder="kopi, starbucks, tuku"
              className="w-full rounded border border-border bg-surface px-2.5 py-1.5 text-xs font-sans text-text-primary"
            />
          </div>
          <div className="sm:col-span-2 flex items-center gap-1.5">
            <button
              type="submit"
              disabled={saving || !newName.trim()}
              className="erp-btn-primary flex-1 px-3 py-1.5 rounded text-xs font-sans font-medium cursor-pointer disabled:opacity-50"
            >
              {copy.save}
            </button>
            <button
              type="button"
              data-compact="true"
              onClick={() => setAdding(false)}
              className="erp-btn-secondary px-2 py-1.5 rounded text-xs font-sans cursor-pointer"
            >
              {copy.cancel}
            </button>
          </div>
        </form>
      )}

      {rows.length === 0 ? (
        <p className="text-xs font-sans text-text-secondary py-1">{copy.emptyHint}</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {rows.map(({ cap, spentRp, txCount, pct, remainingRp }) => {
            const isOver = remainingRp < 0;
            const isCaution = !isOver && pct >= 75;
            const barColor = isOver
              ? "bg-urgency"
              : isCaution
                ? "bg-caution"
                : "bg-delta-positive";
            const isEditing = editingId === cap.id;

            return (
              <div
                key={cap.id}
                className="rounded-lg border border-border-subtle bg-canvas/60 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-sans font-semibold text-text-primary truncate">
                      {cap.category}
                    </div>
                    <div className="text-[11px] font-sans text-text-tertiary">
                      {txCount}{" "}
                      {locale === "id"
                        ? "transaksi cocok"
                        : locale === "zh"
                          ? "笔匹配支出"
                          : txCount === 1
                            ? "matched entry"
                            : "matched entries"}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isEditing ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={editCapInput}
                          onChange={(e) => setEditCapInput(formatCurrencyInput(e.target.value))}
                          className="w-24 rounded border border-border bg-surface px-2 py-1 text-xs font-mono tabular-nums text-text-primary"
                        />
                        <button
                          type="button"
                          data-compact="true"
                          onClick={() => void handleSaveEdit(cap.id)}
                          aria-label="Save cap"
                          className="p-1 rounded erp-btn-primary cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        data-compact="true"
                        disabled={isLocked || saving}
                        onClick={() => {
                          setEditingId(cap.id);
                          setEditCapInput(formatCurrencyInput(cap.monthlyCapRp));
                        }}
                        className="text-right hover:underline cursor-pointer disabled:cursor-default"
                      >
                        <div className="text-xs font-mono tabular-nums font-semibold text-text-primary">
                          {formatRupiah(spentRp, isAmountsMasked)}{" "}
                          <span className="font-normal text-text-tertiary">
                            / {formatRupiah(cap.monthlyCapRp, isAmountsMasked)}
                          </span>
                        </div>
                      </button>
                    )}

                    {!isLocked && (
                      <button
                        type="button"
                        data-compact="true"
                        disabled={saving}
                        onClick={() => void handleDelete(cap.id)}
                        aria-label={`Remove ${cap.category}`}
                        className="p-1 rounded text-text-tertiary hover:text-urgency transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="h-1.5 w-full rounded-full bg-surface-subtle overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] duration-300 ${barColor}`}
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px]">
                  <span
                    className={`font-sans ${
                      isOver
                        ? "text-urgency font-medium"
                        : isCaution
                          ? "text-caution"
                          : "text-text-tertiary"
                    }`}
                  >
                    {isOver
                      ? `${copy.overLabel} ${formatRupiah(Math.abs(remainingRp), isAmountsMasked)}`
                      : `${formatRupiah(remainingRp, isAmountsMasked)} ${copy.leftLabel}`}
                  </span>
                  <span className="font-mono tabular-nums text-text-secondary">{pct}%</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {autoBreakdown.groups.length > 0 && (
        <div className="pt-3 border-t border-border-subtle/70 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-sans font-medium text-text-secondary">
              {locale === "id"
                ? `Ringkasan Pengeluaran Otomatis (${month}/${year})`
                : locale === "zh"
                  ? `本期支出自动分类统计 (${month}/${year})`
                  : `Where Your Money Went (${month}/${year})`}
            </span>
            <span className="font-mono tabular-nums text-[11px] text-text-tertiary">
              {formatRupiah(autoBreakdown.totalRp, isAmountsMasked)}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {autoBreakdown.groups.slice(0, 6).map((grp) => {
              const hasCap = caps.some(
                (c) =>
                  c.id === grp.id ||
                  c.category.toLowerCase() === grp.label.toLowerCase(),
              );
              return (
                <div
                  key={grp.id}
                  className="rounded-md border border-border-subtle/80 bg-surface-subtle/30 px-3 py-2 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-sans font-medium text-text-primary truncate">
                      {grp.label}{" "}
                      <span className="font-mono text-text-tertiary">({grp.count})</span>
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono tabular-nums text-text-primary font-medium">
                        {formatRupiah(grp.spentRp, isAmountsMasked)}
                      </span>
                      <span className="font-mono tabular-nums text-[10px] text-text-tertiary w-8 text-right">
                        {grp.pct}%
                      </span>
                      {!isLocked && !hasCap && grp.preset && (
                        <button
                          type="button"
                          data-compact="true"
                          disabled={saving}
                          onClick={() => void handleAddPreset(grp.preset!)}
                          className="px-1.5 py-0.5 rounded border border-border bg-surface hover:bg-surface-hover text-[10px] font-sans text-accent cursor-pointer"
                        >
                          {locale === "id" ? "+ Batas" : locale === "zh" ? "+ 设限" : "+ Cap"}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="h-1 w-full rounded-full bg-surface overflow-hidden">
                    <div
                      className="h-full rounded-full bg-accent/80 transition-[width] duration-300"
                      style={{ width: `${Math.min(100, Math.max(4, grp.pct))}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!isLocked && unusedPresets.length > 0 && (
        <div className="pt-2 border-t border-border-subtle/70 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-sans text-text-tertiary mr-1">
            {copy.presetsTitle}
          </span>
          {unusedPresets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              data-compact="true"
              disabled={saving}
              onClick={() => void handleAddPreset(preset)}
              className="px-2.5 py-1 rounded-md border border-border-subtle bg-surface hover:bg-surface-hover text-[11px] font-sans text-text-secondary hover:text-text-primary transition-colors cursor-pointer disabled:opacity-50"
            >
              + {preset.label[locale]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
