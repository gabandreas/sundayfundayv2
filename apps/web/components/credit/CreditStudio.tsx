"use client";

import React from "react";
import {
  ActiveInstallmentPlanDto,
  CreditCardSummary,
  CreditCardTransaction,
  CreditContract,
  CreditLimitCalculationResult,
  LiabilityMatrixResponse,
} from "@/lib/api";
import { CreditTabType } from "./CreditTabNav";
import { LiabilityMatrixTable } from "./matrix/LiabilityMatrixTable";
import { CreditCardOverviewCard } from "./card/CreditCardOverviewCard";
import { CreditCardTransactionsTable } from "./card/CreditCardTransactionsTable";
import { AddCardChargeForm } from "./card/AddCardChargeForm";
import { ProgressiveSection } from "@/components/primitives/ProgressiveSection";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { formatRupiah } from "@/lib/utils";

interface CreditStudioProps {
  month: number;
  year: number;
  initialTab: CreditTabType;
  initialTool?: string;
  isLocked: boolean;
  creditUsageLimit: CreditLimitCalculationResult | null;
  matrixData: LiabilityMatrixResponse | null;
  cardSummary: CreditCardSummary | null;
  cardTransactions: CreditCardTransaction[];
  contracts: CreditContract[];
  installmentPlans: ActiveInstallmentPlanDto[];
}

export function CreditStudio({
  month,
  year,
  initialTool,
  isLocked,
  creditUsageLimit,
  matrixData,
  cardSummary,
  cardTransactions,
}: CreditStudioProps) {
  const { isAmountsMasked } = usePrivacyMask();
  const cardDueText = cardSummary
    ? formatRupiah(cardSummary.currentCycleDue ?? 0, isAmountsMasked)
    : "Rp 0";

  return (
    <div className="space-y-6">
      {matrixData ? (
        <LiabilityMatrixTable
          matrix={matrixData}
          currentMonth={month}
          currentYear={year}
          isCurrentPeriodLocked={isLocked}
          currentPeriodLimitData={creditUsageLimit}
          initialTool={initialTool}
        />
      ) : (
        <div className="rounded-xl erp-card p-8 text-center text-xs font-sans text-text-tertiary">
          Failed to load bill schedule data.
        </div>
      )}

      <ProgressiveSection
        title="Credit Card Statements & Charges"
        summary={`${cardTransactions.length} charge(s) · Statement due: ${cardDueText}`}
        actionLabel="Manage card charges"
        defaultOpen={false}
        variant="hairline"
      >
        <div className="space-y-4">
          {cardSummary ? (
            <CreditCardOverviewCard summary={cardSummary} />
          ) : (
            <div className="rounded-xl erp-card p-6 text-center text-xs font-sans text-text-tertiary">
              Credit facility summary unavailable for this cycle.
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <div className="xl:col-span-7">
              <CreditCardTransactionsTable
                transactions={cardTransactions}
                currentMonth={month}
                currentYear={year}
                isLocked={isLocked}
              />
            </div>
            <div className="xl:col-span-5">
              <AddCardChargeForm
                currentMonth={month}
                currentYear={year}
                statementCutoffDay={cardSummary?.statementCutoffDay ?? 20}
                currentPeriodLimitData={creditUsageLimit}
              />
            </div>
          </div>
        </div>
      </ProgressiveSection>
    </div>
  );
}
