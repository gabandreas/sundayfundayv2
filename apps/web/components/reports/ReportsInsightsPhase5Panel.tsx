"use client";

import React, { useEffect, useState } from "react";
import { fetchReportInsightsDetail, ReportInsightsDetailResponse } from "@/lib/api";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { formatRupiah } from "@/lib/utils";
import { useLanguage } from "@/context/LanguageContext";

interface ReportsInsightsPhase5PanelProps {
  month: number;
  year: number;
}

export function ReportsInsightsPhase5Panel({ month, year }: ReportsInsightsPhase5PanelProps) {
  const { isAmountsMasked } = usePrivacyMask();
  const maskRp = (n: number) => formatRupiah(n, isAmountsMasked);
  const { locale } = useLanguage();
  const [detail, setDetail] = useState<ReportInsightsDetailResponse | null>(null);

  useEffect(() => {
    let active = true;
    fetchReportInsightsDetail(month, year).then((res) => {
      if (active && res) setDetail(res);
    });
    return () => {
      active = false;
    };
  }, [month, year]);

  if (!detail) {
    return (
      <div className="rounded-lg border border-border bg-surface p-4 text-xs font-sans text-text-tertiary">
        Analyzing cycle spending breakdown and cost of debt...
      </div>
    );
  }

  const maxLeakRp = Math.max(1, ...(detail.spendingLeaks.map((s) => s.amountRp) || [1]));
  const maxDayRp = Math.max(1, ...(detail.weekdayBurn.map((w) => w.totalRp) || [1]));

  const copy =
    locale === "id"
      ? {
          leaks: "Kebocoran Pengeluaran",
          burn: "Pola Belanja per Hari (Senin-Minggu)",
          costOfDebt: "Biaya Bunga & Admin Utang",
          monthlyFees: "Bulan Ini",
          ytdFees: "Kumulatif Tahun Berjalan",
          noLeaks: "Belum ada transaksi pengeluaran tercatat di periode ini.",
        }
      : locale === "zh"
        ? {
            leaks: "零散消费漏斗",
            burn: "周一至周日支出分布",
            costOfDebt: "利息与手续费成本",
            monthlyFees: "本周期费用",
            ytdFees: "年度累计",
            noLeaks: "当前账期暂无可分析消费记录。",
          }
        : {
            leaks: "Spending Leaks",
            burn: "Daily Burn by Weekday",
            costOfDebt: "Cost of Debt",
            monthlyFees: "This Cycle",
            ytdFees: "Year-to-Date",
            noLeaks: "No analyzed transactions recorded for this period yet.",
          };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-5 rounded-lg border border-border bg-surface p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-sans font-semibold text-text-primary">{copy.leaks}</h3>
          <span className="font-mono tabular-nums text-xs text-text-secondary">
            {maskRp(detail.totalAnalyzedSpendRp)}
          </span>
        </div>
        {detail.spendingLeaks.length === 0 ? (
          <p className="text-xs font-sans text-text-tertiary py-3">{copy.noLeaks}</p>
        ) : (
          <div className="space-y-2.5">
            {detail.spendingLeaks.slice(0, 6).map((item) => {
              const pct = Math.max(4, Math.round((item.amountRp / maxLeakRp) * 100));
              return (
                <div key={item.category} className="space-y-1 text-xs font-sans">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-text-primary truncate">{item.category}</span>
                    <span className="font-mono tabular-nums text-text-secondary shrink-0">
                      {maskRp(item.amountRp)} ({item.sharePct}%)
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-surface-subtle overflow-hidden">
                    <div className="h-full bg-accent rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="lg:col-span-4 rounded-lg border border-border bg-surface p-4 space-y-3">
        <h3 className="text-xs font-sans font-semibold text-text-primary">{copy.burn}</h3>
        <div className="grid grid-cols-7 gap-1.5 pt-1 items-end h-28">
          {detail.weekdayBurn.map((w) => {
            const barH = w.totalRp > 0 ? Math.max(12, Math.round((w.totalRp / maxDayRp) * 76)) : 4;
            return (
              <div key={w.dayIndex} className="flex flex-col items-center justify-end h-full gap-1">
                <div
                  title={`${w.dayLabel}: ${maskRp(w.totalRp)}`}
                  className={`w-full rounded-t ${w.totalRp > 0 ? "bg-accent/75" : "bg-surface-subtle"}`}
                  style={{ height: `${barH}px` }}
                />
                <span className="text-[10px] font-sans text-text-tertiary">{w.dayLabel}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="lg:col-span-3 rounded-lg border border-border bg-surface p-4 flex flex-col justify-between gap-3">
        <h3 className="text-xs font-sans font-semibold text-text-primary">{copy.costOfDebt}</h3>
        <div className="space-y-2.5 text-xs font-sans">
          <div>
            <div className="text-text-tertiary">{copy.monthlyFees}</div>
            <div className="font-mono tabular-nums text-lg font-semibold text-caution mt-0.5">
              {maskRp(detail.costOfDebt.monthlyBankFeesAndInterestRp)}
            </div>
          </div>
          <div className="pt-2 border-t border-border-subtle">
            <div className="text-text-tertiary">{copy.ytdFees}</div>
            <div className="font-mono tabular-nums text-sm font-semibold text-text-primary mt-0.5">
              {maskRp(detail.costOfDebt.ytdBankFeesAndInterestRp)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
