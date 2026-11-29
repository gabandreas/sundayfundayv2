"use client";

import React, { useState, useEffect } from "react";
import { Lock, Unlock, AlertTriangle, RefreshCw, Loader2, Check, X } from "lucide-react";
import { closeSnapshot, recalculateSnapshot, reopenSnapshot } from "@/lib/api";
import { formatCurrencyInput, formatRupiah, parseCurrencyInput } from "@/lib/utils";
import { useToast } from "@/context/ToastContext";
import { OverlayPortal } from "@/components/primitives/OverlayPortal";

interface ClosePeriodModalProps {
  snapshotId: number;
  month: number;
  year: number;
  isLocked: boolean;
  actualSavings?: number;
  savingsTarget?: number;
  remainingOperational?: number;
  deficitUncovered?: number;
  existingPeriodVaultDeposit?: number;
}

type VaultTransferPreset = "P1_ONLY" | "P1_PLUS_OPERATIONAL" | "SKIP" | "CUSTOM";

export function ClosePeriodModal({
  snapshotId,
  month,
  year,
  isLocked,
  actualSavings = 0,
  savingsTarget = 0,
  remainingOperational = 0,
  deficitUncovered = 0,
  existingPeriodVaultDeposit = 0,
}: ClosePeriodModalProps) {
  const { toast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [recalcSuccess, setRecalcSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isReopening, setIsReopening] = useState(false);
  const [showReopenConfirm, setShowReopenConfirm] = useState(false);

  // Over-Sweep Guard on Core Savings + Unspent Operational
  const safeUnspentOperational =
    deficitUncovered === 0 ? Math.max(0, Math.round(remainingOperational)) : 0;
  const canSweepOperational =
    deficitUncovered === 0 && safeUnspentOperational > 0;

  // Duplicate Period Transfer Guard
  const remainingUntransferredP1 = Math.max(
    0,
    Math.round(actualSavings - existingPeriodVaultDeposit),
  );
  const defaultSuggestedAmount = Math.max(
    0,
    Math.round(
      existingPeriodVaultDeposit > 0 ? remainingUntransferredP1 : actualSavings,
    ),
  );

  const [preset, setPreset] = useState<VaultTransferPreset>(
    defaultSuggestedAmount > 0 ? "P1_ONLY" : "SKIP",
  );
  const [vaultAmountInput, setVaultAmountInput] = useState<string>(() =>
    formatCurrencyInput(defaultSuggestedAmount),
  );
  const [vaultLabelInput, setVaultLabelInput] = useState<string>(
    `Core Savings Transfer (${month}/${year})`,
  );

  useEffect(() => {
    const nextDefault =
      existingPeriodVaultDeposit > 0
        ? Math.max(0, Math.round(actualSavings - existingPeriodVaultDeposit))
        : Math.max(0, Math.round(actualSavings));
    setPreset(nextDefault > 0 ? "P1_ONLY" : "SKIP");
    setVaultAmountInput(formatCurrencyInput(nextDefault));
    setVaultLabelInput(`Core Savings Transfer (${month}/${year})`);
  }, [actualSavings, existingPeriodVaultDeposit, month, year]);

  useEffect(() => {
    if (!isOpen && !showReopenConfirm) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isClosing && !isReopening) {
        setIsOpen(false);
        setShowReopenConfirm(false);
        setErrorMessage(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, showReopenConfirm, isClosing, isReopening]);

  const handleReopenPeriod = async () => {
    setIsReopening(true);
    setErrorMessage(null);
    try {
      const res = await reopenSnapshot(snapshotId);
      if (res.success) {
        setShowReopenConfirm(false);
        toast({
          title: `Period ${month}/${year} reopened`,
          description: "Snapshot returned to active draft status.",
          variant: "info",
        });
      } else {
        setErrorMessage(res.error || "Failed to reopen period");
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Network error while reopening period");
    } finally {
      setIsReopening(false);
    }
  };

  if (isLocked) {
    return (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setErrorMessage(null);
            setShowReopenConfirm(true);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-sans font-medium bg-surface-subtle hover:bg-surface-active text-text-primary border border-border hover:border-border-strong transition-colors cursor-pointer"
        >
          <Unlock className="w-3.5 h-3.5 text-text-secondary" />
          <span>Reopen Period</span>
        </button>

        {showReopenConfirm && (
          <OverlayPortal>
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-3 sm:p-4 erp-backdrop-enter"
            onClick={() => {
              if (!isReopening) {
                setShowReopenConfirm(false);
                setErrorMessage(null);
              }
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="reopen-period-title"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md max-h-[85dvh] rounded-xl border border-border bg-surface shadow-2xl flex flex-col overflow-hidden erp-modal-enter"
            >
              <div className="px-5 py-3.5 border-b border-border-subtle flex items-start justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2">
                  <Unlock className="w-4 h-4 text-text-primary shrink-0" />
                  <h3
                    id="reopen-period-title"
                    className="text-sm font-semibold font-sans text-text-primary"
                  >
                    Reopen Period {month}/{year}?
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="Close modal"
                  onClick={() => {
                    if (!isReopening) {
                      setShowReopenConfirm(false);
                      setErrorMessage(null);
                    }
                  }}
                  className="p-1 rounded text-text-tertiary hover:text-text-primary cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-5 py-4 overflow-y-auto space-y-3">
                <div className="p-3 rounded-lg bg-surface-subtle border border-border-subtle text-xs font-sans text-text-secondary leading-relaxed space-y-1.5">
                  <p>
                    Reopening this period reverts its status back to <strong>DRAFT</strong>.
                  </p>
                  <p>
                    Permits administrative corrections, transaction edits, and budget revisions with automatic waterfall recalculation.
                  </p>
                </div>

                {errorMessage && (
                  <div className="p-2.5 rounded-lg erp-callout-urgency text-xs font-sans text-delta-negative">
                    {errorMessage}
                  </div>
                )}
              </div>

              <div className="px-5 py-3.5 border-t border-border-subtle bg-surface-subtle/30 flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowReopenConfirm(false)}
                  disabled={isReopening}
                  className="px-3 py-1.5 rounded text-xs font-sans font-medium text-text-secondary hover:text-text-primary border border-border-subtle transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleReopenPeriod}
                  disabled={isReopening}
                  className="px-3.5 py-1.5 rounded text-xs font-sans font-medium bg-accent text-white hover:bg-accent/90 transition-opacity disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                >
                  {isReopening ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Unlock className="w-3.5 h-3.5" />
                  )}
                  <span>Confirm Reopen</span>
                </button>
              </div>
            </div>
          </div>
          </OverlayPortal>
        )}
      </div>
    );
  }

  const handleSelectPreset = (nextPreset: VaultTransferPreset) => {
    setPreset(nextPreset);
    if (nextPreset === "P1_ONLY") {
      const amt =
        existingPeriodVaultDeposit > 0 ? remainingUntransferredP1 : actualSavings;
      setVaultAmountInput(formatCurrencyInput(Math.max(0, amt)));
      setVaultLabelInput(`Core Savings Transfer (${month}/${year})`);
    } else if (nextPreset === "P1_PLUS_OPERATIONAL" && canSweepOperational) {
      const baseP1 =
        existingPeriodVaultDeposit > 0 ? remainingUntransferredP1 : actualSavings;
      setVaultAmountInput(
        formatCurrencyInput(Math.max(0, baseP1 + safeUnspentOperational)),
      );
      setVaultLabelInput(
        `Core Savings + Operational Surplus (${month}/${year})`,
      );
    } else if (nextPreset === "SKIP") {
      setVaultAmountInput("0");
    }
  };

  const handleRecalculate = async () => {
    setIsRecalculating(true);
    setErrorMessage(null);
    try {
      const res = await recalculateSnapshot(snapshotId);
      if (res.success) {
        setRecalcSuccess(true);
        setTimeout(() => setRecalcSuccess(false), 2000);
      } else {
        setErrorMessage(res.error || "Recalculation failed");
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Network error");
    } finally {
      setIsRecalculating(false);
    }
  };

  const parsedTopupPreview = Math.max(0, parseCurrencyInput(vaultAmountInput));

  const handleClosePeriod = async () => {
    setIsClosing(true);
    setErrorMessage(null);

    try {
      const res = await closeSnapshot(snapshotId, {
        vaultTopupAmount: parsedTopupPreview,
        vaultTopupLabel:
          parsedTopupPreview > 0
            ? vaultLabelInput.trim() || `Core Savings Transfer (${month}/${year})`
            : undefined,
      });
      if (res.success) {
        setIsOpen(false);
        toast({
          title: `Period ${month}/${year} closed`,
          description:
            parsedTopupPreview > 0
              ? `Locked snapshot and deposited ${formatRupiah(parsedTopupPreview)} to Savings.`
              : "Locked snapshot successfully.",
          variant: "success",
        });
      } else {
        setErrorMessage(res.error || "Failed to close period");
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Network error during period close");
    } finally {
      setIsClosing(false);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={handleRecalculate}
        disabled={isRecalculating}
        title="Trigger manual recalculation of waterfall allocations and pacing"
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-sans font-medium bg-surface-subtle hover:bg-surface-hover text-text-secondary hover:text-text-primary border border-border-subtle hover:border-border transition-colors disabled:opacity-50 cursor-pointer"
      >
        {recalcSuccess ? (
          <>
            <Check className="w-3.5 h-3.5 text-delta-positive" strokeWidth={1.8} />
            <span className="text-delta-positive">Recalculated</span>
          </>
        ) : (
          <>
            <RefreshCw
              className={`w-3.5 h-3.5 text-text-tertiary ${isRecalculating ? "animate-spin" : ""}`}
              strokeWidth={1.8}
            />
            <span>Recalculate</span>
          </>
        )}
      </button>

      <button
        type="button"
        onClick={() => {
          setErrorMessage(null);
          setIsOpen(true);
        }}
        className="inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-sans font-medium bg-surface hover:bg-surface-hover text-text-primary border border-border hover:border-text-secondary transition-colors cursor-pointer"
      >
        <Lock className="w-3.5 h-3.5 text-text-secondary" strokeWidth={1.8} />
        <span>Close Period</span>
      </button>

      {isOpen && (
        <OverlayPortal>
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-black/70 erp-backdrop-enter"
          onClick={() => {
            if (!isClosing) {
              setIsOpen(false);
              setErrorMessage(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="close-period-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[85dvh] rounded-xl border border-border bg-surface shadow-2xl flex flex-col overflow-hidden erp-modal-enter"
          >
            {/* Sticky Header */}
            <div className="px-5 py-3.5 border-b border-border-subtle flex items-start justify-between gap-3 shrink-0">
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="w-4 h-4 text-caution shrink-0 mt-0.5" strokeWidth={1.8} />
                <div className="min-w-0">
                  <h3
                    id="close-period-title"
                    className="text-sm sm:text-base font-semibold font-sans text-text-primary tracking-tight"
                  >
                    Close Financial Period: {month}/{year}
                  </h3>
                  <p className="text-[11px] font-sans text-text-tertiary mt-0.5">
                    Irreversible snapshot lock, installment progress update, and optional savings deposit.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => {
                  if (!isClosing) {
                    setIsOpen(false);
                    setErrorMessage(null);
                  }
                }}
                disabled={isClosing}
                className="p-1 rounded text-text-tertiary hover:text-text-primary hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={1.8} />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="px-5 py-4 overflow-y-auto space-y-3.5">
              {errorMessage && (
                <div className="p-2.5 rounded-lg erp-callout-urgency text-xs font-sans text-delta-negative leading-relaxed">
                  <div className="font-medium mb-0.5">Cannot Close Period</div>
                  <div>{errorMessage}</div>
                </div>
              )}

              {/* Savings Auto-Suggest Transfer Card */}
              <div className="p-3.5 rounded-lg border border-border-subtle bg-surface-subtle/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-2">
                  <div>
                    <div className="text-xs font-semibold font-sans text-text-primary">
                      Emergency Fund Transfer
                    </div>
                    <div className="text-[11px] font-sans text-text-secondary mt-0.5">
                      Allocated:{" "}
                      <span className="font-mono text-text-primary font-semibold erp-tabular-currency">
                        {formatRupiah(actualSavings)}
                      </span>{" "}
                      <span className="text-text-tertiary">
                        (Target {formatRupiah(savingsTarget)})
                      </span>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-delta-positive font-semibold erp-tabular-currency">
                    {parsedTopupPreview > 0
                      ? `+${formatRupiah(parsedTopupPreview)} to Savings`
                      : "Skip Transfer (Rp 0)"}
                  </span>
                </div>

                {existingPeriodVaultDeposit > 0 && (
                  <div className="p-2.5 rounded-lg erp-callout-caution text-[11px] font-sans text-caution leading-relaxed">
                    <strong>Already Deposited:</strong>{" "}
                    <span className="font-mono">{formatRupiah(existingPeriodVaultDeposit)}</span>{" "}
                    recorded for {month}/{year}.{" "}
                    {remainingUntransferredP1 > 0
                      ? `Remaining: ${formatRupiah(remainingUntransferredP1)}.`
                      : "Suggested transfer set to Rp 0 to avoid duplicates."}
                  </div>
                )}

                <div
                  className={`grid gap-1.5 ${
                    canSweepOperational ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-1 sm:grid-cols-2"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectPreset("P1_ONLY")}
                    disabled={isClosing}
                    className={`px-2.5 py-1.5 rounded-md text-left text-[11px] font-sans border transition-colors cursor-pointer ${
                      preset === "P1_ONLY"
                        ? "bg-surface-active border-text-secondary text-text-primary font-medium"
                        : "bg-surface border-border-subtle text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    <span className="block truncate">Core Savings Only</span>
                    <span className="font-mono text-[10px] text-text-tertiary tabular-nums">
                      {formatRupiah(
                        existingPeriodVaultDeposit > 0
                          ? remainingUntransferredP1
                          : actualSavings,
                      )}
                    </span>
                  </button>

                  {canSweepOperational && (
                    <button
                      type="button"
                      onClick={() => handleSelectPreset("P1_PLUS_OPERATIONAL")}
                      disabled={isClosing}
                      className={`px-2.5 py-1.5 rounded-md text-left text-[11px] font-sans border transition-colors cursor-pointer ${
                        preset === "P1_PLUS_OPERATIONAL"
                          ? "bg-surface-active border-text-secondary text-text-primary font-medium"
                          : "bg-surface border-border-subtle text-text-secondary hover:text-text-primary"
                      }`}
                    >
                      <span className="block truncate">Savings + Unspent</span>
                      <span className="font-mono text-[10px] text-text-tertiary tabular-nums">
                        {formatRupiah(
                          (existingPeriodVaultDeposit > 0
                            ? remainingUntransferredP1
                            : actualSavings) + safeUnspentOperational,
                        )}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleSelectPreset("SKIP")}
                    disabled={isClosing}
                    className={`px-2.5 py-1.5 rounded-md text-left text-[11px] font-sans border transition-colors cursor-pointer ${
                      preset === "SKIP"
                        ? "bg-surface-active border-text-secondary text-text-primary font-medium"
                        : "bg-surface border-border-subtle text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    <span className="block truncate">Skip Transfer</span>
                    <span className="font-mono text-[10px] text-text-tertiary tabular-nums">
                      Rp 0
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-5">
                    <label
                      htmlFor="close-period-amount-input"
                      className="block text-[11px] font-sans text-text-tertiary mb-1"
                    >
                      Savings Deposit Amount
                    </label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-sans text-text-tertiary">
                        Rp
                      </span>
                      <input
                        id="close-period-amount-input"
                        type="text"
                        inputMode="numeric"
                        aria-label="Savings Deposit Amount"
                        value={vaultAmountInput}
                        onChange={(e) => {
                          setVaultAmountInput(formatCurrencyInput(e.target.value));
                          setPreset("CUSTOM");
                        }}
                        disabled={isClosing}
                        className="w-full pl-8 pr-2.5 py-1.5 rounded-md bg-surface border border-border focus:border-accent text-xs font-mono tabular-nums text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
                      />
                    </div>
                  </div>
                  <div className="sm:col-span-7">
                    <label
                      htmlFor="close-period-label-input"
                      className="block text-[11px] font-sans text-text-tertiary mb-1"
                    >
                      Savings Ledger Description
                    </label>
                    <input
                      id="close-period-label-input"
                      type="text"
                      value={vaultLabelInput}
                      onChange={(e) => setVaultLabelInput(e.target.value)}
                      disabled={isClosing || parsedTopupPreview === 0}
                      placeholder={`Core Savings Transfer (${month}/${year})`}
                      className="w-full px-2.5 py-1.5 rounded-md bg-surface border border-border focus:border-accent text-xs font-sans text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 disabled:opacity-50"
                    />
                  </div>
                </div>

                <p className="text-[11px] font-sans text-text-tertiary">
                  Period tag <span className="font-mono">({month}/{year})</span> is preserved automatically for attribution.
                </p>
              </div>

              {/* Compact 2x2 Atomic Operations Summary */}
              <div className="space-y-2">
                <p className="text-xs font-sans font-medium text-text-primary">
                  Atomic execution on confirmation:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-sans">
                  <div className="p-2.5 rounded-lg border border-border-subtle bg-surface-subtle/30">
                    <div className="font-semibold text-text-primary">Final Recalculation</div>
                    <div className="text-text-tertiary mt-0.5 leading-snug">
                      Runs payroll, waterfall deductions, and pacing one final time.
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg border border-border-subtle bg-surface-subtle/30">
                    <div className="font-semibold text-text-primary">Installment Progress</div>
                    <div className="text-text-tertiary mt-0.5 leading-snug">
                      Decrements remaining tenor by 1 month and retires finished plans.
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg border border-border-subtle bg-surface-subtle/30">
                    <div className="font-semibold text-text-primary">Snapshot Lock</div>
                    <div className="text-text-tertiary mt-0.5 leading-snug">
                      Locks {month}/{year} permanently against further edits.
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg border border-border-subtle bg-surface-subtle/30">
                    <div className="font-semibold text-text-primary">
                      {parsedTopupPreview > 0 ? "Savings Deposit" : "No Savings Transfer"}
                    </div>
                    <div className="text-text-tertiary mt-0.5 leading-snug">
                      {parsedTopupPreview > 0 ? (
                        <>
                          Records <span className="font-mono text-delta-positive font-semibold">+{formatRupiah(parsedTopupPreview)}</span> to ({month}/{year}).
                        </>
                      ) : (
                        "Skips emergency reserve transfer for this lock."
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-surface-subtle border border-border-subtle text-[11px] font-sans text-text-tertiary leading-relaxed">
                <strong>Chronological Rule:</strong> Periods close in chronological order; earlier drafts must lock first.
              </div>
            </div>

            {/* Sticky Footer */}
            <div className="px-5 py-3.5 border-t border-border-subtle bg-surface-subtle/30 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  setErrorMessage(null);
                }}
                disabled={isClosing}
                className="px-3.5 py-1.5 rounded-md text-xs font-sans font-medium text-text-secondary hover:text-text-primary hover:bg-surface-hover border border-border-subtle transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClosePeriod}
                disabled={isClosing}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md text-xs font-sans font-medium bg-urgency hover:bg-urgency/90 text-white transition-opacity disabled:opacity-50 cursor-pointer"
              >
                {isClosing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.8} />
                    <span>Closing Period...</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" strokeWidth={1.8} />
                    <span>
                      {parsedTopupPreview > 0
                        ? `Confirm Lock & Deposit ${formatRupiah(parsedTopupPreview)}`
                        : "Confirm & Lock Period"}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
        </OverlayPortal>
      )}
    </div>
  );
}
