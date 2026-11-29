"use client";

import React, { useEffect, useState } from "react";
import { Download, ChevronDown, ChevronUp } from "lucide-react";
import {
  AnnualSptSummaryResponse,
  estimateAnnualTax,
  fetchAnnualSummary,
  saveTaxProfile,
  TaxEstimateResultDto,
  TaxProfilePayload,
} from "@/lib/api";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { formatCurrencyInput, formatRupiah, parseCurrencyInput } from "@/lib/utils";
import { useLanguage } from "@/context/LanguageContext";
import { useToast } from "@/context/ToastContext";

export function AnnualSptSummaryCard({ year }: { year: number }) {
  const { isAmountsMasked } = usePrivacyMask();
  const maskRp = (n: number) => formatRupiah(n, isAmountsMasked);
  const { locale } = useLanguage();
  const { toast } = useToast();

  const [summary, setSummary] = useState<AnnualSptSummaryResponse | null>(null);
  const [ptkpCode, setPtkpCode] = useState<TaxProfilePayload["ptkpCode"]>("TK/0");
  const [workMode, setWorkMode] = useState<TaxProfilePayload["workMode"]>("EMPLOYEE");
  const [hasNpwp, setHasNpwp] = useState<boolean>(true);
  const [freelanceGrossInput, setFreelanceGrossInput] = useState<string>("0");
  const [taxEst, setTaxEst] = useState<TaxEstimateResultDto | null>(null);
  const [showMonthlyTer, setShowMonthlyTer] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    fetchAnnualSummary(year).then((res) => {
      if (!active || !res) return;
      setSummary(res);
      if (res.taxProfile) {
        setPtkpCode(res.taxProfile.ptkpCode || "TK/0");
        setWorkMode(res.taxProfile.workMode || "EMPLOYEE");
        setHasNpwp(res.taxProfile.hasNpwp ?? true);
        setFreelanceGrossInput(
          formatCurrencyInput(res.taxProfile.annualFreelanceGrossRp ?? 0),
        );
      }
      if (res.taxEstimate) {
        setTaxEst(res.taxEstimate);
      }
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
          taxTitle: "Estimasi Pajak PPh 21 & Rekonsiliasi SPT",
          saveTax: "Simpan & Hitung Pajak",
          taxDue: "Estimasi Pajak Setahun",
          withheld: "Perkiraan Potongan TER",
          delta: "Selisih Akhir Tahun",
          exportCsv: "Unduh Ringkasan CSV",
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
            taxTitle: "年度个税 (PPh 21) 估算",
            saveTax: "保存并测算个税",
            taxDue: "年度应纳税额",
            withheld: "月度已预扣估算",
            delta: "年底补/退税差额",
            exportCsv: "导出税务汇总 CSV",
          }
        : {
            title: "Annual Income, Tax & Dec 31 Wealth Summary",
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
            taxTitle: "Annual Tax Estimate (PPh 21 / TER)",
            saveTax: "Save & Recalculate Tax",
            taxDue: "Estimated Annual Tax",
            withheld: "Estimated Monthly Withheld",
            delta: "Year-End Settlement Delta",
            exportCsv: "Export Tax Summary CSV",
          };

  const handleSaveAndRecalc = async () => {
    setSaving(true);
    const payload: TaxProfilePayload = {
      ptkpCode,
      workMode,
      hasNpwp,
      annualFreelanceGrossRp: parseCurrencyInput(freelanceGrossInput),
      freelanceUseNorma: true,
      freelanceNormaPct: 50,
    };
    await saveTaxProfile(payload);
    const est = await estimateAnnualTax({ ...payload, year });
    setSaving(false);
    if (est.success && est.data) {
      setTaxEst(est.data.taxEstimate);
      toast({ title: copy.taxTitle, description: `${ptkpCode} · ${workMode}`, variant: "success" });
    }
  };

  const handleExportTaxCsv = () => {
    const lines = [
      "Category,Metric,AmountIDR",
      `Income,GrossAnnualInflow,${summary.incomeSummary.grossAnnualInflowRp}`,
      `Assets,TotalAssetsDec31,${summary.dec31AssetSnapshot.totalAssetsRp}`,
      `Liabilities,TotalUnsettledDec31,${summary.dec31LiabilitySnapshot.unsettledRemainingRp}`,
      `Tax,AnnualTaxDue,${taxEst?.annualTaxDueRp ?? 0}`,
      `Tax,EstimatedWithheld,${taxEst?.estimatedWithheldRp ?? 0}`,
      `Tax,YearEndDelta,${taxEst?.yearEndDeltaRp ?? 0}`,
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `annual-tax-summary-${year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border-subtle pb-3">
        <div>
          <h3 className="text-sm font-sans font-semibold text-text-primary">{copy.title}</h3>
          <p className="text-xs font-sans text-text-tertiary mt-0.5">{copy.sub}</p>
        </div>
        <button
          type="button"
          data-compact="true"
          onClick={handleExportTaxCsv}
          className="erp-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-sans font-medium cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{copy.exportCsv}</span>
        </button>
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

      {/* Annual PPh 21 / TER Estimator */}
      <div className="rounded-md border border-border-subtle bg-surface-subtle/20 p-4 space-y-3 text-xs font-sans">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold text-text-primary">{copy.taxTitle}</div>
          {taxEst && (
            <span className="text-[11px] text-text-secondary">
              TER Category {taxEst.terCategory} · PTKP {maskRp(taxEst.ptkpRp)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
          <div>
            <label className="block text-[11px] text-text-tertiary mb-1">PTKP Status</label>
            <select
              value={ptkpCode}
              onChange={(e) => setPtkpCode(e.target.value as any)}
              className="w-full h-9 px-2.5 rounded border border-border bg-canvas font-sans text-text-primary"
            >
              <option value="TK/0">TK/0 (Single)</option>
              <option value="TK/1">TK/1</option>
              <option value="K/0">K/0 (Married, 0)</option>
              <option value="K/1">K/1 (Married, 1)</option>
              <option value="K/2">K/2 (Married, 2)</option>
              <option value="K/3">K/3 (Married, 3)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-text-tertiary mb-1">Work Mode</label>
            <select
              value={workMode}
              onChange={(e) => setWorkMode(e.target.value as any)}
              className="w-full h-9 px-2.5 rounded border border-border bg-canvas font-sans text-text-primary"
            >
              <option value="EMPLOYEE">Employee (TER)</option>
              <option value="FREELANCE">Freelance (50%)</option>
              <option value="BOTH">Employee + Freelance</option>
            </select>
          </div>
          {workMode !== "EMPLOYEE" && (
            <div>
              <label className="block text-[11px] text-text-tertiary mb-1">Annual Freelance Gross</label>
              <input
                type="text"
                inputMode="numeric"
                value={freelanceGrossInput}
                onChange={(e) => setFreelanceGrossInput(formatCurrencyInput(e.target.value))}
                className="w-full h-9 px-2.5 rounded border border-border bg-canvas font-mono tabular-nums text-text-primary"
              />
            </div>
          )}
          <label className="inline-flex h-9 items-center gap-2 cursor-pointer text-text-secondary whitespace-nowrap">
            <input
              type="checkbox"
              checked={hasNpwp}
              onChange={(e) => setHasNpwp(e.target.checked)}
            />
            <span>Registered NPWP / NIK</span>
          </label>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveAndRecalc}
            className="erp-btn-primary h-9 px-3 rounded font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {copy.saveTax}
          </button>
        </div>

        {taxEst && (
          <div className="space-y-2 pt-2 border-t border-border-subtle">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <div className="text-text-tertiary">{copy.taxDue}</div>
                <div className="font-mono tabular-nums font-semibold text-sm text-text-primary mt-0.5">
                  {maskRp(taxEst.annualTaxDueRp)}
                </div>
              </div>
              <div>
                <div className="text-text-tertiary">{copy.withheld}</div>
                <div className="font-mono tabular-nums font-semibold text-sm text-text-primary mt-0.5">
                  {maskRp(taxEst.estimatedWithheldRp)}
                </div>
              </div>
              <div>
                <div className="text-text-tertiary">{copy.delta}</div>
                <div
                  className={`font-mono tabular-nums font-semibold text-sm mt-0.5 ${
                    taxEst.yearEndDeltaRp > 1000
                      ? "text-caution"
                      : taxEst.yearEndDeltaRp < -1000
                        ? "text-delta-positive"
                        : "text-text-primary"
                  }`}
                >
                  {maskRp(taxEst.yearEndDeltaRp)}
                  {taxEst.recommendedMonthlyReserveRp > 0
                    ? ` (${maskRp(taxEst.recommendedMonthlyReserveRp)}/mo reserve)`
                    : ""}
                </div>
              </div>
            </div>

            <button
              type="button"
              data-compact="true"
              onClick={() => setShowMonthlyTer((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] text-accent hover:underline cursor-pointer"
            >
              {showMonthlyTer ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              <span>12-Month TER Breakdown</span>
            </button>

            {showMonthlyTer && (
              <div className="erp-table-scroll rounded border border-border-subtle">
                <table className="w-full text-[11px] min-w-[460px]">
                  <thead className="bg-surface-subtle text-text-tertiary border-b border-border-subtle">
                    <tr>
                      <th className="py-1.5 px-2.5 text-left font-medium">Month</th>
                      <th className="py-1.5 px-2.5 text-right font-medium">Gross Pay</th>
                      <th className="py-1.5 px-2.5 text-right font-medium">TER Rate</th>
                      <th className="py-1.5 px-2.5 text-right font-medium">Est. Tax</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {taxEst.monthlyBreakdown.map((m) => (
                      <tr key={m.month}>
                        <td className="py-1 px-2.5 font-mono tabular-nums text-text-secondary">
                          {String(m.month).padStart(2, "0")}/{year}
                        </td>
                        <td className="py-1 px-2.5 text-right font-mono tabular-nums text-text-primary">
                          {maskRp(m.grossRp)}
                        </td>
                        <td className="py-1 px-2.5 text-right font-mono tabular-nums text-text-secondary">
                          {m.terRatePct}%
                        </td>
                        <td className="py-1 px-2.5 text-right font-mono tabular-nums text-text-primary">
                          {maskRp(m.estimatedTerTaxRp)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
