"use client";

import React, { useEffect, useState } from "react";
import { AnnualSptSummaryResponse, fetchAnnualSummary } from "@/lib/api";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { formatRupiah } from "@/lib/utils";
import { useLanguage } from "@/context/LanguageContext";

export function AnnualSptSummaryCard({ year }: { year: number }) {
  const { isAmountsMasked } = usePrivacyMask();
  const maskRp = (n: number) => formatRupiah(n, isAmountsMasked);
  const { locale } = useLanguage();
  const [summary, setSummary] = useState<AnnualSptSummaryResponse | null>(null);

  useEffect(() => {
    let active = true;
    fetchAnnualSummary(year).then((res) => {
      if (active && res) setSummary(res);
    });
    return () => {
      active = false;
    };
  }, [year]);

  if (!summary) return null;

  const copy =
    locale === "id"
      ? {
          title: "Ringkasan Pajak & Aset Akhir Tahun",
          sub: `Periode pajak 1 Jan - 31 Des ${year} untuk laporan SPT tahunan.`,
          incomeTitle: "Total Penghasilan Tahunan",
          grossInflow: "Total Pemasukan Bersih",
          salary: "Gaji Bulanan",
          thr: "THR",
          bonus: "Bonus & Tambahan",
          assetTitle: "Posisi Aset per 31 Des",
          savings: "Tabungan Likuid",
          portfolio: "Portofolio Investasi",
          receivables: "Piutang Terbuka",
          totalAssets: "Total Aset",
          liabTitle: "Sisa Utang per 31 Des",
          totalLiab: "Total Kewajiban Belum Lunas",
          paylater: "SPayLater / PayLater",
          personalDebt: "Pinjaman Tunai / Personal",
          cc: "Kartu Kredit",
        }
      : locale === "zh"
        ? {
            title: "年度收入与年底资产负债快照",
            sub: `${year} 年 1 月 1 日至 12 月 31 日年度报税及盘点汇总。`,
            incomeTitle: "年度税后收入汇总",
            grossInflow: "全年净入账总额",
            salary: "月度薪资",
            thr: "节日津贴 (THR)",
            bonus: "奖金及其他收入",
            assetTitle: "12月31日资产快照",
            savings: "流动储蓄",
            portfolio: "投资持仓市值",
            receivables: "未收回应收款",
            totalAssets: "资产合计",
            liabTitle: "12月31日未结负债",
            totalLiab: "未结负债合计",
            paylater: "PayLater 分期余额",
            personalDebt: "现金贷 / 个人借款",
            cc: "信用卡未出/活跃账单",
          }
        : {
            title: "Annual Income & Dec 31 Wealth Summary",
            sub: `Calendar year 1 Jan - 31 Dec ${year} tax & net-worth snapshot.`,
            incomeTitle: "Annual Inflow Totals",
            grossInflow: "Total Net Inflow",
            salary: "Base Salary",
            thr: "Holiday Allowance (THR)",
            bonus: "Bonus & Extra",
            assetTitle: "Dec 31 Asset Snapshot",
            savings: "Liquid Savings",
            portfolio: "Portfolio Holdings",
            receivables: "Open Receivables",
            totalAssets: "Total Assets",
            liabTitle: "Dec 31 Liability Snapshot",
            totalLiab: "Unsettled Liabilities",
            paylater: "PayLater",
            personalDebt: "Personal Loans",
            cc: "Credit Card Active",
          };

  const row = (label: string, amount: number, strong = false) => (
    <div className="flex items-center justify-between gap-2 text-xs font-sans py-1">
      <span className={strong ? "font-semibold text-text-primary" : "text-text-secondary"}>
        {label}
      </span>
      <span
        className={`font-mono tabular-nums ${
          strong ? "font-semibold text-text-primary" : "text-text-primary"
        }`}
      >
        {maskRp(amount)}
      </span>
    </div>
  );

  return (
    <section className="rounded-lg border border-border bg-surface p-5 space-y-4">
      <div className="border-b border-border-subtle pb-3">
        <h3 className="text-sm font-sans font-semibold text-text-primary">{copy.title}</h3>
        <p className="text-xs font-sans text-text-tertiary mt-0.5">{copy.sub}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-md border border-border-subtle bg-surface-subtle/30 p-3.5 space-y-1">
          <div className="text-xs font-sans font-semibold text-text-primary mb-2">
            {copy.incomeTitle}
          </div>
          {row(copy.salary, summary.incomeSummary.salaryTotalRp)}
          {row(copy.thr, summary.incomeSummary.thrTotalRp)}
          {row(copy.bonus, summary.incomeSummary.bonusAndExtraTotalRp)}
          <div className="border-t border-border-subtle mt-2 pt-1.5">
            {row(copy.grossInflow, summary.incomeSummary.grossAnnualInflowRp, true)}
          </div>
        </div>

        <div className="rounded-md border border-border-subtle bg-surface-subtle/30 p-3.5 space-y-1">
          <div className="text-xs font-sans font-semibold text-text-primary mb-2">
            {copy.assetTitle}
          </div>
          {row(copy.savings, summary.dec31AssetSnapshot.liquidSavingsRp)}
          {row(copy.portfolio, summary.dec31AssetSnapshot.portfolioHoldingsRp)}
          {row(copy.receivables, summary.dec31AssetSnapshot.openReceivablesRp)}
          <div className="border-t border-border-subtle mt-2 pt-1.5">
            {row(copy.totalAssets, summary.dec31AssetSnapshot.totalAssetsRp, true)}
          </div>
        </div>

        <div className="rounded-md border border-border-subtle bg-surface-subtle/30 p-3.5 space-y-1">
          <div className="text-xs font-sans font-semibold text-text-primary mb-2">
            {copy.liabTitle}
          </div>
          {row(copy.paylater, summary.dec31LiabilitySnapshot.paylaterRemainingRp)}
          {row(copy.personalDebt, summary.dec31LiabilitySnapshot.personalDebtRemainingRp)}
          {row(copy.cc, summary.dec31LiabilitySnapshot.creditCardRemainingRp)}
          <div className="border-t border-border-subtle mt-2 pt-1.5">
            {row(copy.totalLiab, summary.dec31LiabilitySnapshot.unsettledRemainingRp, true)}
          </div>
        </div>
      </div>
    </section>
  );
}
