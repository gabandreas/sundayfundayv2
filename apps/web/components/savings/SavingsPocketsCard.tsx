"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Plus, Save, Trash2, Check, AlertTriangle, Pencil } from "lucide-react";
import {
  SavingsPocketConfig,
  SavingsPocketsSaveResponse,
  saveSavingsPockets,
} from "@/lib/api";
import { formatCurrencyInput, formatRupiah, parseCurrencyInput } from "@/lib/utils";
import { usePrivacyGuard } from "@/hooks/usePrivacyGuard";
import { useToast } from "@/context/ToastContext";

const POCKET_CATEGORY_OPTIONS: Array<{
  value: SavingsPocketConfig["category"];
  label: string;
}> = [
  { value: "EMERGENCY_FUND", label: "Emergency" },
  { value: "WISHLIST", label: "Goal" },
  { value: "SINKING_RESERVE", label: "Annual" },
  { value: "CUSTOM", label: "Custom" },
];

function getDefaultPockets(): SavingsPocketConfig[] {
  return [
    {
      id: "pocket_emergency",
      key: "emergency",
      name: "Emergency Fund",
      category: "EMERGENCY_FUND",
      allocatedRp: 0,
      targetRp: 12000000,
      notes: "Unplanned emergencies and job safety runway",
    },
    {
      id: "pocket_wishlist",
      key: "wishlist",
      name: "Wishlist Reserve",
      category: "WISHLIST",
      allocatedRp: 0,
      targetRp: 3000000,
      notes: "Planned upgrades paid in cash",
    },
    {
      id: "pocket_sinking",
      key: "sinking",
      name: "Annual & Sinking Reserve",
      category: "SINKING_RESERVE",
      allocatedRp: 0,
      targetRp: 2400000,
      notes: "Yearly taxes, maintenance, and renewals",
    },
  ];
}

interface SavingsPocketsCardProps {
  totalConfirmedSavingsRp: number;
  initialPockets?: SavingsPocketConfig[];
  onSaved?: (saved: SavingsPocketsSaveResponse) => void;
}

export function SavingsPocketsCard({
  totalConfirmedSavingsRp,
  initialPockets,
  onSaved,
}: SavingsPocketsCardProps) {
  const { isAmountsMasked, requireUnmasked } = usePrivacyGuard();
  const { toast } = useToast();
  const [pockets, setPockets] = useState<SavingsPocketConfig[]>(() =>
    initialPockets && initialPockets.length > 0 ? initialPockets : getDefaultPockets(),
  );
  const [editingPocketId, setEditingPocketId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (initialPockets && initialPockets.length > 0) {
      setPockets(initialPockets);
    }
  }, [initialPockets]);

  const poolTotal = Math.max(0, Math.round(totalConfirmedSavingsRp || 0));
  const totalAllocated = useMemo(
    () => pockets.reduce((sum, p) => sum + Math.max(0, Math.round(p.allocatedRp || 0)), 0),
    [pockets],
  );
  const unallocatedPool = poolTotal - totalAllocated;
  const isOverAllocated = unallocatedPool < 0;

  const updatePocket = (idx: number, patch: Partial<SavingsPocketConfig>) => {
    if (!requireUnmasked("Adjust savings pocket")) return;
    setFeedback(null);
    setPockets((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)),
    );
  };

  const handleAssignRemainder = (idx: number) => {
    if (unallocatedPool <= 0) return;
    if (!requireUnmasked("Assign unallocated savings")) return;
    setFeedback(null);
    setPockets((prev) =>
      prev.map((row, i) =>
        i === idx
          ? { ...row, allocatedRp: Math.max(0, Math.round(row.allocatedRp) + unallocatedPool) }
          : row,
      ),
    );
  };

  const handleAddPocket = () => {
    if (!requireUnmasked("Add savings pocket")) return;
    setFeedback(null);
    const uid = `pocket_${Date.now()}`;
    setPockets((prev) => [
      ...prev,
      {
        id: uid,
        key: uid,
        name: "New Custom Pocket",
        category: "CUSTOM",
        allocatedRp: 0,
        targetRp: 1000000,
        notes: "",
      },
    ]);
    setEditingPocketId(uid);
  };

  const handleRemovePocket = (idx: number) => {
    if (pockets.length <= 1) return;
    setFeedback(null);
    const targetId = pockets[idx]?.id;
    setPockets((prev) => prev.filter((_, i) => i !== idx));
    if (editingPocketId === targetId) setEditingPocketId(null);
  };

  const handleSave = async () => {
    if (isOverAllocated) {
      setFeedback({
        type: "err",
        text: `Allocated pockets exceed confirmed savings by ${formatRupiah(Math.abs(unallocatedPool), isAmountsMasked)}.`,
      });
      return;
    }
    setIsSaving(true);
    setFeedback(null);
    const cleaned = pockets.map((p, idx) => ({
      ...p,
      id: p.id || `pocket_${idx}`,
      key: p.key || p.id || `pocket_${idx}`,
      name: p.name.trim() || `Savings Pocket ${idx + 1}`,
      allocatedRp: Math.max(0, Math.round(Number(p.allocatedRp) || 0)),
      targetRp: Math.max(0, Math.round(Number(p.targetRp) || 0)),
    }));
    const res = await saveSavingsPockets(cleaned);
    setIsSaving(false);
    if (!res.success || !res.data) {
      const msg = res.error || "Could not save pocket split.";
      setFeedback({ type: "err", text: msg });
      toast({ title: "Pocket split failed", description: msg, variant: "error" });
      return;
    }
    setPockets(res.data.pockets);
    setEditingPocketId(null);
    setFeedback({ type: "ok", text: "Pocket split saved." });
    toast({ title: "Pocket split saved", description: "Savings pockets updated cleanly.", variant: "success" });
    onSaved?.(res.data);
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 pb-3 border-b border-border-subtle">
        <div>
          <h2 className="text-base font-display font-semibold text-text-primary tracking-tight">
            Savings Pocket Split
          </h2>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-sans text-text-secondary mt-1">
            <span>
              Confirmed pool:{" "}
              <strong className="font-medium text-text-primary erp-tabular-currency">
                {formatRupiah(poolTotal, isAmountsMasked)}
              </strong>
            </span>
            <span>
              Earmarked:{" "}
              <strong className="font-medium text-delta-positive erp-tabular-currency">
                {formatRupiah(totalAllocated, isAmountsMasked)}
              </strong>
            </span>
            <span>
              Unallocated:{" "}
              <strong
                className={`font-medium erp-tabular-currency ${
                  isOverAllocated
                    ? "text-urgency"
                    : unallocatedPool > 0
                      ? "text-caution"
                      : "text-text-secondary"
                }`}
              >
                {formatRupiah(unallocatedPool, isAmountsMasked)}
              </strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAddPocket}
            className="erp-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Pocket</span>
          </button>
          <button
            type="button"
            disabled={isSaving || isOverAllocated}
            onClick={handleSave}
            className="erp-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium disabled:opacity-40 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isSaving ? "Saving..." : "Save Split"}</span>
          </button>
        </div>
      </div>

      {isOverAllocated && (
        <div className="p-3 rounded-lg erp-callout-urgency text-xs text-urgency flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            Pocket total exceeds confirmed savings by{" "}
            <strong className="erp-tabular-currency">
              {formatRupiah(Math.abs(unallocatedPool), isAmountsMasked)}
            </strong>
            . Reduce an allocation before saving.
          </span>
        </div>
      )}

      {feedback && (
        <div
          className={`px-3 py-2 rounded-lg border text-xs flex items-center gap-2 ${
            feedback.type === "ok"
              ? "border-delta-positive/40 bg-[rgba(34,197,139,0.08)] text-delta-positive"
              : "border-delta-negative/40 bg-[rgba(224,108,83,0.08)] text-delta-negative"
          }`}
        >
          {feedback.type === "ok" && <Check className="w-3.5 h-3.5 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Spacious 3-Column Savings Pockets Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
        {pockets.map((pocket, idx) => {
          const rowId = pocket.id || `pocket_idx_${idx}`;
          const isEditing = editingPocketId === rowId;
          const pct =
            pocket.targetRp > 0
              ? Math.min(100, Math.round((pocket.allocatedRp / pocket.targetRp) * 100))
              : 0;
          const categoryLabel =
            POCKET_CATEGORY_OPTIONS.find((opt) => opt.value === pocket.category)?.label ?? "Pocket";

          return (
            <div
              key={rowId}
              className="rounded-xl erp-card p-5 space-y-4 transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-[15px] font-display font-semibold text-text-primary tracking-tight truncate">
                  {pocket.name}
                </h3>
                <span className="text-xs font-sans text-text-tertiary shrink-0">
                  {categoryLabel}
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="font-display text-2xl font-semibold tracking-tight text-text-primary erp-tabular-currency">
                    {formatRupiah(pocket.allocatedRp || 0, isAmountsMasked)}
                  </span>
                  <span className="text-xs font-sans text-text-tertiary erp-tabular-currency">
                    of {formatRupiah(pocket.targetRp || 0, isAmountsMasked)}
                  </span>
                </div>

                <div className="w-full h-1 rounded-full bg-surface-active overflow-hidden">
                  <div
                    className="h-full bg-delta-positive transition-[width] duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs pt-1">
                {unallocatedPool > 0 ? (
                  <button
                    type="button"
                    onClick={() => handleAssignRemainder(idx)}
                    className="text-positive font-medium hover:underline cursor-pointer whitespace-nowrap"
                  >
                    + Fill unallocated
                  </button>
                ) : (
                  <span className="text-text-tertiary erp-tabular-currency">
                    {pct}% of target
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (!requireUnmasked("Edit savings pocket")) return;
                    setEditingPocketId(isEditing ? null : rowId);
                  }}
                  className="inline-flex items-center gap-1 text-text-secondary hover:text-text-primary transition-colors cursor-pointer"
                >
                  <Pencil className="w-3 h-3" aria-hidden="true" />
                  <span>{isEditing ? "Done" : "Edit"}</span>
                </button>
              </div>

              {isEditing && (
                <div className="pt-3 border-t border-border-subtle space-y-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-sans text-text-tertiary block">
                      Pocket Name
                    </label>
                    <input
                      type="text"
                      value={pocket.name}
                      onChange={(e) => updatePocket(idx, { name: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-canvas border border-border text-xs text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-accent"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] font-sans text-text-tertiary block">
                        Purpose
                      </label>
                      <select
                        value={pocket.category}
                        onChange={(e) =>
                          updatePocket(idx, {
                            category: e.target.value as SavingsPocketConfig["category"],
                          })
                        }
                        className="w-full px-2 py-1.5 rounded-lg bg-canvas border border-border text-xs text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-accent"
                      >
                        {POCKET_CATEGORY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-sans text-text-tertiary block">
                        Allocated (Rp)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={
                          isAmountsMasked
                            ? "•••••"
                            : formatCurrencyInput(pocket.allocatedRp || 0)
                        }
                        readOnly={isAmountsMasked}
                        onChange={(e) =>
                          updatePocket(idx, { allocatedRp: parseCurrencyInput(e.target.value) })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-canvas border border-border text-xs erp-tabular-currency text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-accent"
                      />
                    </div>
                  </div>

                  <div className="flex items-end gap-2">
                    <div className="flex-1 space-y-1">
                      <label className="text-[11px] font-sans text-text-tertiary block">
                        Target (Rp)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={
                          isAmountsMasked
                            ? "•••••"
                            : formatCurrencyInput(pocket.targetRp || 0)
                        }
                        readOnly={isAmountsMasked}
                        onChange={(e) =>
                          updatePocket(idx, { targetRp: parseCurrencyInput(e.target.value) })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-canvas border border-border text-xs erp-tabular-currency text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-accent"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={pockets.length <= 1}
                      onClick={() => handleRemovePocket(idx)}
                      aria-label={`Remove ${pocket.name}`}
                      className="p-2 rounded-lg border border-border text-text-tertiary hover:text-delta-negative hover:border-delta-negative/40 disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
