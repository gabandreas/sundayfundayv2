"use client";

import React, { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { usePerspective } from "@/context/PerspectiveContext";
import {
  PayrollMode,
  CustomIncomeDeductionRow,
  FormulaParams,
} from "@/lib/api";
import {
  formatCurrencyInput,
  formatRupiah,
  parseCurrencyInput,
} from "@/lib/utils";
import { Building2, Calendar, Briefcase, Loader2, Plus, Trash2 } from "lucide-react";

export function PayrollArchetypeSelector() {
  const { user } = useAuth();
  const {
    profileMode,
    payrollMode,
    setPayrollMode,
    formulaEngineType,
    formulaParamsJson,
    setFormulaEngine,
  } = usePerspective();

  const [newLabel, setNewLabel] = useState("");
  const [newAmountInput, setNewAmountInput] = useState<string>(() =>
    formatCurrencyInput(1000000),
  );
  const [newDirection, setNewDirection] = useState<"INCOME" | "DEDUCTION">(
    "INCOME",
  );
  const [isSaving, setIsSaving] = useState(false);

  const isOwnerProtected = user?.id === 1 && profileMode === "SUPERADMIN_BESPOKE";
  if (isOwnerProtected) {
    return null;
  }

  const customRows: CustomIncomeDeductionRow[] =
    formulaParamsJson?.customPayrollRows || [];

  const handleAddCustomRow = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = parseCurrencyInput(newAmountInput);
    if (!newLabel.trim() || parsedAmount <= 0) return;

    setIsSaving(true);
    try {
      const nextRow: CustomIncomeDeductionRow = {
        id: `custom_${Date.now()}`,
        label: newLabel.trim(),
        amount: Math.round(parsedAmount),
        direction: newDirection,
      };
      const nextParams: FormulaParams = {
        ...(formulaParamsJson || {}),
        customPayrollRows: [...customRows, nextRow],
      };
      await setFormulaEngine(formulaEngineType, nextParams);
      setNewLabel("");
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveCustomRow = async (id: string) => {
    setIsSaving(true);
    try {
      const nextParams: FormulaParams = {
        ...(formulaParamsJson || {}),
        customPayrollRows: customRows.filter((r) => r.id !== id),
      };
      await setFormulaEngine(formulaEngineType, nextParams);
    } finally {
      setIsSaving(false);
    }
  };

  const archetypes: Array<{
    key: PayrollMode;
    label: string;
    description: string;
    icon: typeof Building2;
  }> = [
    {
      key: "SIMPLE_FIXED_SALARY",
      label: "Fixed Monthly Salary",
      description: "Predictable take-home pay, payday anchor & holiday bonus (THR).",
      icon: Building2,
    },
    {
      key: "BESPOKE_ATTENDANCE",
      label: "Attendance / Shift-Based",
      description: "Daily office allowance with 16–15 attendance cutoff tracking.",
      icon: Calendar,
    },
    {
      key: "VARIABLE_FREELANCE",
      label: "Variable / Freelance / Pension",
      description: "Custom multi-stream project payouts, pension inflows & tax deductions.",
      icon: Briefcase,
    },
  ];

  return (
    <div className="rounded-xl erp-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-border-subtle">
        <div>
          <span className="text-[11px] font-sans text-text-tertiary">
            Payroll Setup &amp; Income Streams
          </span>
          <h3 className="text-xs font-semibold font-sans text-text-primary mt-0.5">
            Select Your Payroll Model &amp; Custom Income / Deduction Rows
          </h3>
        </div>
        <span className="text-[11px] font-sans font-medium px-2.5 py-0.5 rounded-md bg-[rgba(16,183,141,0.08)] border border-[rgba(16,183,141,0.2)] text-delta-positive">
          Custom Income Rules
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {archetypes.map((arch) => {
          const isActive = payrollMode === arch.key;
          const Icon = arch.icon;

          return (
            <button
              key={arch.key}
              type="button"
              onClick={() => setPayrollMode(arch.key)}
              className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                isActive
                  ? "erp-surface-selected text-text-primary"
                  : "bg-surface border-border-subtle text-text-secondary hover:text-text-primary hover:border-border"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Icon
                    className={`w-3.5 h-3.5 ${
                      isActive ? "text-text-primary" : "text-text-tertiary"
                    }`}
                  />
                  <span className="text-xs font-semibold font-sans">
                    {arch.label}
                  </span>
                </div>
              </div>
              <p className="text-[11px] font-sans text-text-tertiary mt-1.5 leading-snug">
                {arch.description}
              </p>
            </button>
          );
        })}
      </div>

      {/* Dynamic Custom Income & Deduction Rows */}
      <div className="pt-3 border-t border-border-subtle space-y-3">
        <div className="text-xs font-semibold font-sans text-text-primary">
          Custom Recurring Income &amp; Deduction Streams
        </div>

        {customRows.length > 0 && (
          <div className="space-y-1.5">
            {customRows.map((row) => (
              <div
                key={row.id}
                className="flex items-center justify-between px-3 py-2 rounded-lg border border-border-subtle bg-surface-subtle/50 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 text-[10px] font-sans font-medium rounded border ${
                      row.direction === "INCOME"
                        ? "border-positive/30 text-positive bg-positive/10"
                        : "border-negative/30 text-negative bg-negative/10"
                    }`}
                  >
                    {row.direction === "INCOME" ? "Income" : "Deduction"}
                  </span>
                  <span className="font-medium font-sans text-text-primary">
                    {row.label}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono tabular-nums erp-tabular-currency text-text-primary">
                    {row.direction === "INCOME" ? "+" : "-"}
                    {formatRupiah(row.amount)}
                  </span>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => handleRemoveCustomRow(row.id)}
                    className="text-text-tertiary hover:text-negative transition-colors cursor-pointer"
                    title="Remove custom stream"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={handleAddCustomRow}
          className="flex flex-wrap sm:flex-nowrap items-center gap-2 pt-1"
        >
          <select
            value={newDirection}
            onChange={(e) =>
              setNewDirection(e.target.value as "INCOME" | "DEDUCTION")
            }
            className="px-2.5 py-1.5 text-xs font-sans font-medium rounded-md border border-border bg-surface text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 cursor-pointer"
          >
            <option value="INCOME">+ Income Stream</option>
            <option value="DEDUCTION">- Deduction</option>
          </select>
          <input
            type="text"
            placeholder="e.g., Freelance Retainer, Pension Payout, Tax Withholding"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            className="flex-1 min-w-[200px] px-3 py-1.5 text-xs font-sans rounded-md border border-border bg-surface text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
          />
          <div className="relative w-36 shrink-0">
            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-sans text-text-tertiary">
              Rp
            </span>
            <input
              type="text"
              inputMode="numeric"
              aria-label="Custom stream amount"
              value={newAmountInput}
              onChange={(e) => setNewAmountInput(formatCurrencyInput(e.target.value))}
              className="w-full pl-8 pr-2.5 py-1.5 text-xs font-mono tabular-nums erp-tabular-currency rounded-md border border-border bg-surface text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
            />
          </div>
          <button
            type="submit"
            disabled={isSaving || !newLabel.trim()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-sans font-medium erp-btn-primary hover:opacity-90 disabled:opacity-50 cursor-pointer shrink-0"
          >
            {isSaving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            <span>{isSaving ? "Saving..." : "Add Row"}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
