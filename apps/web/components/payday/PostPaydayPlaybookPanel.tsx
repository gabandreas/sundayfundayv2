"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ShieldAlert, ArrowRight } from "lucide-react";
import { PaydayPlaybookResponse, postPaydayPlaybook } from "@/lib/api";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { formatRupiah } from "@/lib/utils";
import { usePerspective } from "@/context/PerspectiveContext";
import { useLanguage } from "@/context/LanguageContext";

interface PostPaydayPlaybookPanelProps {
  month: number;
  year: number;
}

const REGIME_LABELS: Record<string, Record<"en" | "id" | "zh", string>> = {
  MULTI_WAVE: {
    en: "Two-Wave Cashflow (Salary + THR)",
    id: "Arus Kas 2 Gelombang (Gaji + THR)",
    zh: "双波段现金流（工资 + 津贴）",
  },
  TIGHT_DEFICIT: {
    en: "Tight Liquidity: Daily Living Protected First",
    id: "Likuiditas Ketat: Uang Harian Diamankan Dulu",
    zh: "现金偏紧: 优先保障日常开支",
  },
  HEALTHY_SURPLUS: {
    en: "Full Coverage + Surplus Available",
    id: "Semua Tagihan Tertutup + Ada Sisa Dana",
    zh: "全额覆盖账单且有结余",
  },
};

const GROUP_LABELS: Record<string, Record<"en" | "id" | "zh", string>> = {
  LIVING_AND_ROUTINE_SHIELD: {
    en: "Operational Shield",
    id: "Kas Operasional Dilindungi",
    zh: "基本运营与日常保护金",
  },
  PAY_NOW_WAVE1: {
    en: "Pay First (Wave 1)",
    id: "Bayar Duluan (Gelombang 1)",
    zh: "优先支付 (第一波)",
  },
  WAIT_WAVE2_OR_DUE: {
    en: "Hold for Wave 2 / Due Date",
    id: "Tahan ke Gelombang 2 / Jatuh Tempo",
    zh: "留待第二波或到期日支付",
  },
  SAVINGS_AND_SURPLUS: {
    en: "Core Savings & Surplus",
    id: "Tabungan Inti & Sisa Dana",
    zh: "核心储蓄与结余资金",
  },
};

export function PostPaydayPlaybookPanel({ month, year }: PostPaydayPlaybookPanelProps) {
  const { isAmountsMasked } = usePrivacyMask();
  const maskRp = (n: number) => formatRupiah(n, isAmountsMasked);
  const { studioConfig } = usePerspective();
  const { locale } = useLanguage();

  const [playbook, setPlaybook] = useState<PaydayPlaybookResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [earlyPayRp, setEarlyPayRp] = useState(0);
  const [survivalDailyRp, setSurvivalDailyRp] = useState<number>(
    studioConfig?.minimumSurvivalDailyRp ?? 35000
  );

  useEffect(() => {
    if (studioConfig?.minimumSurvivalDailyRp) {
      setSurvivalDailyRp(studioConfig.minimumSurvivalDailyRp);
    }
  }, [studioConfig?.minimumSurvivalDailyRp]);

  const loadPlaybook = useCallback(async () => {
    setLoading(true);
    const res = await postPaydayPlaybook({
      month,
      year,
      spaylaterEarlyPayAmount: earlyPayRp,
      minimumSurvivalDailyRpOverride: survivalDailyRp,
    });
    if (res) setPlaybook(res);
    setLoading(false);
  }, [month, year, earlyPayRp, survivalDailyRp]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadPlaybook();
    }, 120);
    return () => clearTimeout(timer);
  }, [loadPlaybook]);

  useEffect(() => {
    const onMutated = () => void loadPlaybook();
    window.addEventListener("erp:data-mutated", onMutated);
    return () => window.removeEventListener("erp:data-mutated", onMutated);
  }, [loadPlaybook]);

  const copy =
    locale === "id"
      ? {
          heading: "Strategi Pembayaran Pasca-Gajian",
          sub: "Amankan uang makan dan transport terlebih dahulu sebelum membagi pembayaran tagihan agar operasional tidak kosong sebelum gajian berikutnya.",
          earlyPayLabel: "Cicilan PayLater Dibayar di Gelombang 1",
          floorLabel: "Batas Minimum Harian (Rp/hari)",
          shield: "Kas Operasional Dilindungi",
          unsettled: "Tagihan Belum Lunas",
          lowestCash: "Saldo Terendah",
          dailyRate: "Uang Harian",
          covered: "Tagihan Tertutup",
          shortfall: "Kekurangan",
          recommended: "Direkomendasikan",
          alternative: "Alternatif",
          settledTag: "Lunas",
        }
      : locale === "zh"
        ? {
            heading: "发薪后付款分配策略",
            sub: "先锁定通勤与每日生活费，再按到期顺序安排还债与储蓄，避免账单付清后月中现金断裂。",
            earlyPayLabel: "第一波提前结清 PayLater 金额",
            floorLabel: "最低每日生活下限 (Rp/天)",
            shield: "基本运营与日常保护金",
            unsettled: "未结清账单",
            lowestCash: "周期最低现金",
            dailyRate: "每日可用额度",
            covered: "已覆盖账单",
            shortfall: "资金缺口",
            recommended: "推荐方案",
            alternative: "备选方案",
            settledTag: "已结清",
          }
        : {
            heading: "Post-Payday Payment Strategy",
            sub: "Lock commute and daily living cash before paying bills so operational cash never runs dry mid-cycle.",
            earlyPayLabel: "Early PayLater Settlement (Wave 1)",
            floorLabel: "Daily Survival Floor (Rp/day)",
            shield: "Operational Shield",
            unsettled: "Unsettled Bills",
            lowestCash: "Lowest Cash Point",
            dailyRate: "Daily Living Rate",
            covered: "Bills Covered",
            shortfall: "Shortfall",
            recommended: "Recommended",
            alternative: "Alternative",
            settledTag: "Settled",
          };

  const paylaterGroup = playbook?.groups.find((g) => g.key === "WAIT_WAVE2_OR_DUE");
  const maxEarlyPay = paylaterGroup
    ? paylaterGroup.items
        .filter((i) => i.category === "PAYLATER" && !i.isSettled)
        .reduce((s, i) => s + i.amountRp, 0)
    : 0;

  return (
    <section className="rounded-lg border border-border bg-surface p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-subtle pb-4">
        <div>
          <h2 className="text-sm font-sans font-semibold text-text-primary">{copy.heading}</h2>
          <p className="text-xs font-sans text-text-secondary mt-0.5 max-w-3xl">{copy.sub}</p>
        </div>
        {playbook && (
          <span className="px-2.5 py-1 rounded border border-border-subtle bg-surface-subtle text-xs font-sans font-medium text-text-primary">
            {REGIME_LABELS[playbook.regime]?.[locale] ?? playbook.regime}
          </span>
        )}
      </div>

      {/* Controls: Survival Daily Floor + Multi-Wave SPayLater Early Split */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-sans">
        <div className="rounded-md border border-border-subtle bg-surface-subtle/40 p-3">
          <div className="text-text-tertiary">{copy.shield}</div>
          <div className="font-mono tabular-nums text-base font-semibold text-text-primary mt-1">
            {playbook ? maskRp(playbook.operationalShieldRp) : "—"}
          </div>
        </div>

        <div className="rounded-md border border-border-subtle bg-surface-subtle/40 p-3">
          <div className="text-text-tertiary">{copy.unsettled}</div>
          <div className="font-mono tabular-nums text-base font-semibold text-caution mt-1">
            {playbook ? maskRp(playbook.unsettledObligationsRp) : "—"}
          </div>
        </div>

        <div className="rounded-md border border-border-subtle bg-surface-subtle/40 p-3 space-y-1.5">
          <label htmlFor="playbook-floor-input" className="text-text-tertiary block">
            {copy.floorLabel}
          </label>
          <input
            id="playbook-floor-input"
            type="number"
            min={10000}
            step={5000}
            value={survivalDailyRp}
            onChange={(e) => setSurvivalDailyRp(Math.max(0, Number(e.target.value) || 0))}
            className="w-full px-2.5 py-1 rounded border border-border bg-canvas font-mono tabular-nums text-xs text-text-primary"
          />
        </div>

        {playbook && (playbook.context.wave2InflowRp > 0 || maxEarlyPay > 0) && (
          <div className="rounded-md border border-border-subtle bg-surface-subtle/40 p-3 space-y-1.5">
            <div className="flex items-center justify-between text-text-tertiary">
              <span>{copy.earlyPayLabel}</span>
              <span className="font-mono tabular-nums text-text-primary font-medium">
                {maskRp(earlyPayRp)}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {[0, 0.5, 1].map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  data-compact="true"
                  onClick={() => setEarlyPayRp(Math.round(maxEarlyPay * ratio))}
                  className="px-2 py-0.5 rounded border border-border-subtle bg-canvas text-[11px] font-sans text-text-secondary hover:text-text-primary cursor-pointer"
                >
                  {Math.round(ratio * 100)}%
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Side-by-Side 2 Strategy Comparison Cards */}
      {loading && !playbook ? (
        <div className="p-6 text-center text-xs font-sans text-text-tertiary">
          Calculating post-payday schedule...
        </div>
      ) : playbook ? (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {playbook.strategies.map((st) => (
              <div
                key={st.key}
                className={`rounded-lg border p-4 space-y-3 ${
                  st.recommended
                    ? "border-accent/60 bg-[rgba(16,183,141,0.04)]"
                    : "border-border-subtle bg-surface-subtle/30"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-sans font-semibold text-text-primary">
                      {st.title}
                    </div>
                    <div className="text-[11px] font-sans text-text-tertiary mt-0.5">
                      {st.subtitle}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-sans font-medium shrink-0 ${
                      st.recommended
                        ? "bg-accent/15 text-accent"
                        : "bg-surface border border-border-subtle text-text-secondary"
                    }`}
                  >
                    {st.recommended ? copy.recommended : copy.alternative}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs">
                  <div>
                    <div className="text-[11px] font-sans text-text-tertiary">{copy.dailyRate}</div>
                    <div className="font-mono tabular-nums font-semibold text-text-primary mt-0.5">
                      {maskRp(st.dailyLivingRateRp)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-sans text-text-tertiary">{copy.lowestCash}</div>
                    <div
                      className={`font-mono tabular-nums font-semibold mt-0.5 ${
                        st.lowestCashPointRp < 0 ? "text-urgency" : "text-delta-positive"
                      }`}
                    >
                      {maskRp(st.lowestCashPointRp)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-sans text-text-tertiary">{copy.covered}</div>
                    <div className="font-mono tabular-nums font-semibold text-text-primary mt-0.5">
                      {maskRp(st.billsCoveredRp)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-sans text-text-tertiary">{copy.shortfall}</div>
                    <div
                      className={`font-mono tabular-nums font-semibold mt-0.5 ${
                        st.shortfallRp > 0 ? "text-urgency" : "text-text-secondary"
                      }`}
                    >
                      {maskRp(st.shortfallRp)}
                    </div>
                  </div>
                </div>

                <p className="text-[11px] font-sans text-text-secondary leading-relaxed border-t border-border-subtle pt-2">
                  {st.summaryNote}
                </p>
              </div>
            ))}
          </div>

          {/* 4 Action Buckets */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {playbook.groups.map((grp) => (
              <div
                key={grp.key}
                className="rounded-md border border-border-subtle bg-surface-subtle/20 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between border-b border-border-subtle pb-2">
                  <span className="text-xs font-sans font-semibold text-text-primary">
                    {GROUP_LABELS[grp.key]?.[locale] ?? grp.key}
                  </span>
                  <span className="font-mono tabular-nums text-xs font-semibold text-text-primary">
                    {maskRp(grp.totalRp)}
                  </span>
                </div>
                <div className="space-y-2">
                  {grp.items.length === 0 ? (
                    <div className="text-[11px] font-sans text-text-tertiary py-1">—</div>
                  ) : (
                    grp.items.map((item, idx) => (
                      <div
                        key={`${grp.key}-${idx}-${item.title}`}
                        className="flex items-start justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-sans text-text-primary font-medium truncate">
                            {item.isSettled ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-delta-positive shrink-0" />
                            ) : item.recommendedAction === "COMPRESS_OR_PARTIAL" ? (
                              <ShieldAlert className="w-3.5 h-3.5 text-caution shrink-0" />
                            ) : (
                              <ArrowRight className="w-3 h-3 text-text-tertiary shrink-0" />
                            )}
                            <span className="truncate">{item.title}</span>
                          </div>
                          <div className="text-[11px] font-sans text-text-tertiary pl-5">
                            <span className="font-mono tabular-nums">{item.dueDateIso}</span> ·{" "}
                            {item.isSettled ? copy.settledTag : item.reason}
                          </div>
                        </div>
                        <span className="font-mono tabular-nums font-medium text-text-primary shrink-0">
                          {maskRp(item.amountRp)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
