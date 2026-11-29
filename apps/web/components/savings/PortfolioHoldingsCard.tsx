"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, ChevronDown, ChevronUp } from "lucide-react";
import {
  createPortfolioHolding,
  deletePortfolioHolding,
  deletePortfolioTransaction,
  fetchPortfolioHoldings,
  PortfolioHoldingsResponse,
  recordPortfolioTransaction,
  updatePortfolioHolding,
} from "@/lib/api";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { formatCurrencyInput, formatRupiah, parseCurrencyInput } from "@/lib/utils";
import { useLanguage } from "@/context/LanguageContext";
import { useToast } from "@/context/ToastContext";
import { ErpDatePicker } from "@/components/primitives/ErpDatePicker";

export function PortfolioHoldingsCard() {
  const { isAmountsMasked } = usePrivacyMask();
  const maskRp = (n: number) => formatRupiah(n, isAmountsMasked);
  const { locale } = useLanguage();
  const { toast } = useToast();

  const [data, setData] = useState<PortfolioHoldingsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [assetClass, setAssetClass] = useState("MONEY_MARKET");
  const [institution, setInstitution] = useState("");
  const [costBasisRp, setCostBasisRp] = useState("");
  const [currentValueRp, setCurrentValueRp] = useState("");
  const [showAdvancedAdd, setShowAdvancedAdd] = useState(false);
  const [currencyCode, setCurrencyCode] = useState<"IDR" | "USD" | "SGD" | "EUR" | "XAU">("IDR");
  const [targetWeightPct, setTargetWeightPct] = useState("");

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editValueRp, setEditValueRp] = useState("");

  const [expandedTxId, setExpandedTxId] = useState<number | null>(null);
  const [txType, setTxType] = useState<"BUY" | "SELL" | "DIVIDEND" | "COUPON">("BUY");
  const [txAmountInput, setTxAmountInput] = useState("");
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [plannedTopUpInput, setPlannedTopUpInput] = useState("1.000.000");

  const plannedTopUpRp = parseCurrencyInput(plannedTopUpInput);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetchPortfolioHoldings(plannedTopUpRp);
    if (res) setData(res);
    setLoading(false);
  }, [plannedTopUpRp]);

  useEffect(() => {
    void load();
    const onMutated = () => void load();
    window.addEventListener("erp:data-mutated", onMutated);
    return () => window.removeEventListener("erp:data-mutated", onMutated);
  }, [load]);

  const copy =
    locale === "id"
      ? {
          title: "Portofolio Aset & Investasi",
          subtitle: "Catat reksa dana, obligasi/SBN, emas, deposito, atau saham terpisah dari kas operasional.",
          totalVal: "Total Nilai Saat Ini",
          costBasis: "Modal Awal",
          gain: "Imbal Hasil",
          annReturn: "Imbal Hasil Tahunan",
          addBtn: "Tambah Aset",
          moreOpts: "Mata Uang & Target Porsi",
          empty: "Belum ada aset investasi tercatat.",
          topUpGuide: "Panduan Top-Up Sesuai Target Porsi",
          topUpInput: "Rencana Top-Up (Rp)",
          activity: "Riwayat",
          logActivity: "Catat Aktivitas",
        }
      : locale === "zh"
        ? {
            title: "资产与投资持仓",
            subtitle: "记录货币基金、国债、黄金、定期存款或股票持仓，与日常现金分开核算。",
            totalVal: "当前总市值",
            costBasis: "投入成本",
            gain: "未实现盈亏",
            annReturn: "年化收益率",
            addBtn: "新增持仓",
            moreOpts: "币种与目标配置比例",
            empty: "暂未录入投资持仓记录。",
            topUpGuide: "按目标比例加仓参考",
            topUpInput: "计划追加金额 (Rp)",
            activity: "交易明细",
            logActivity: "记录交易",
          }
        : {
            title: "Investment Portfolio Holdings",
            subtitle: "Track mutual funds, bonds/SBN, gold, time deposits, and equities separately from daily cash.",
            totalVal: "Current Value",
            costBasis: "Amount Invested",
            gain: "Gain / Loss",
            annReturn: "Annualized Return",
            addBtn: "Add Holding",
            moreOpts: "Currency & Target Mix",
            empty: "No investment holdings recorded yet.",
            topUpGuide: "Target Mix Top-Up Guide",
            topUpInput: "Planned Top-Up (Rp)",
            activity: "Activity",
            logActivity: "Log Activity",
          };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cost = Math.round(Number(costBasisRp) || 0);
    const cur = Math.round(Number(currentValueRp) || cost);
    if (!name.trim() || cost < 0) return;
    const tgt = Number(targetWeightPct) || 0;
    const res = await createPortfolioHolding({
      name: name.trim(),
      assetClass,
      institution: institution.trim(),
      costBasisRp: cost,
      currentValueRp: cur,
      currencyCode,
      ...(tgt > 0 ? { targetWeightPct: tgt } : {}),
    });
    if (res.success) {
      setName("");
      setInstitution("");
      setCostBasisRp("");
      setCurrentValueRp("");
      setTargetWeightPct("");
      window.dispatchEvent(new Event("erp:data-mutated"));
      void load();
    } else {
      toast({ title: copy.title, description: res.error, variant: "error" });
    }
  };

  const handleUpdateValue = async (id: number) => {
    const val = Math.round(Number(editValueRp) || 0);
    const res = await updatePortfolioHolding(id, { currentValueRp: val });
    if (res.success) {
      setEditingId(null);
      window.dispatchEvent(new Event("erp:data-mutated"));
      void load();
    }
  };

  const handleAddTx = async (holdingId: number) => {
    const amt = parseCurrencyInput(txAmountInput);
    if (amt <= 0) return;
    const res = await recordPortfolioTransaction(holdingId, {
      type: txType,
      txDate,
      amountOriginal: amt,
    });
    if (res.success) {
      setTxAmountInput("");
      window.dispatchEvent(new Event("erp:data-mutated"));
      void load();
    } else {
      toast({ title: copy.logActivity, description: res.error, variant: "error" });
    }
  };

  return (
    <section className="rounded-xl erp-card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-subtle pb-3">
        <div>
          <h3 className="text-sm font-sans font-semibold text-text-primary">{copy.title}</h3>
          <p className="text-xs font-sans text-text-tertiary mt-0.5">{copy.subtitle}</p>
        </div>
        {data && (
          <div className="flex flex-wrap items-center gap-4 text-xs font-sans">
            <div>
              <span className="text-text-tertiary mr-1.5">{copy.totalVal}:</span>
              <span className="font-mono tabular-nums font-semibold text-text-primary">
                {maskRp(data.summary?.totalCurrentValueRp ?? 0)}
              </span>
            </div>
            <div>
              <span className="text-text-tertiary mr-1.5">{copy.gain}:</span>
              <span
                className={`font-mono tabular-nums font-semibold ${
                  (data.summary?.unrealizedGainLossRp ?? 0) >= 0
                    ? "text-delta-positive"
                    : "text-delta-negative"
                }`}
              >
                {maskRp(data.summary?.unrealizedGainLossRp ?? 0)} ({data.summary?.unrealizedReturnPct ?? 0}%)
              </span>
            </div>
            {data.summary?.overallAnnualizedReturnPct !== undefined && (
              <div>
                <span className="text-text-tertiary mr-1.5">{copy.annReturn}:</span>
                <span className="font-mono tabular-nums font-semibold text-accent">
                  {data.summary.overallAnnualizedReturnPct}%/yr
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      <form onSubmit={handleAdd} className="space-y-2.5 text-xs font-sans">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="RDPU / SBN / Gold"
            className="px-2.5 py-1.5 rounded border border-border bg-canvas text-text-primary"
          />
          <select
            value={assetClass}
            onChange={(e) => setAssetClass(e.target.value)}
            className="px-2.5 py-1.5 rounded border border-border bg-canvas font-sans text-text-primary"
          >
            <option value="MONEY_MARKET">Money Market</option>
            <option value="BONDS_SBN">Bonds / SBN</option>
            <option value="EQUITIES">Equities / ETF</option>
            <option value="GOLD_COMMODITY">Gold</option>
            <option value="TIME_DEPOSIT">Time Deposit</option>
          </select>
          <input
            type="text"
            value={institution}
            onChange={(e) => setInstitution(e.target.value)}
            placeholder="Bibit / blu / BCA"
            className="px-2.5 py-1.5 rounded border border-border bg-canvas text-text-primary"
          />
          <input
            type="number"
            min={0}
            value={costBasisRp}
            onChange={(e) => setCostBasisRp(e.target.value)}
            placeholder={copy.costBasis}
            className="px-2.5 py-1.5 rounded border border-border bg-canvas font-mono tabular-nums text-text-primary"
          />
          <input
            type="number"
            min={0}
            value={currentValueRp}
            onChange={(e) => setCurrentValueRp(e.target.value)}
            placeholder="Current Rp"
            className="px-2.5 py-1.5 rounded border border-border bg-canvas font-mono tabular-nums text-text-primary"
          />
          <button
            type="submit"
            className="erp-btn-primary inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{copy.addBtn}</span>
          </button>
        </div>

        <div>
          <button
            type="button"
            data-compact="true"
            onClick={() => setShowAdvancedAdd((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] text-text-tertiary hover:text-text-primary cursor-pointer"
          >
            {showAdvancedAdd ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            <span>{copy.moreOpts}</span>
          </button>

          {showAdvancedAdd && (
            <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-2.5 rounded border border-border-subtle bg-surface-subtle/30">
              <select
                value={currencyCode}
                onChange={(e) => setCurrencyCode(e.target.value as any)}
                className="px-2.5 py-1.5 rounded border border-border bg-canvas font-sans text-text-primary"
              >
                <option value="IDR">IDR (Rupiah)</option>
                <option value="USD">USD</option>
                <option value="SGD">SGD</option>
                <option value="EUR">EUR</option>
                <option value="XAU">Gold (g)</option>
              </select>
              <input
                type="number"
                min={0}
                max={100}
                value={targetWeightPct}
                onChange={(e) => setTargetWeightPct(e.target.value)}
                placeholder="Target Mix % (e.g. 50)"
                className="px-2.5 py-1.5 rounded border border-border bg-canvas font-mono tabular-nums text-text-primary"
              />
            </div>
          )}
        </div>
      </form>

      {loading && !data ? (
        <div className="p-4 text-center text-xs font-sans text-text-tertiary">Loading portfolio...</div>
      ) : !data || (data.holdings ?? []).length === 0 ? (
        <div className="p-4 text-center text-xs font-sans text-text-tertiary">{copy.empty}</div>
      ) : (
        <>
          <div className="erp-table-scroll rounded border border-border-subtle">
            <table className="w-full text-xs font-sans min-w-[680px]">
              <thead className="bg-surface-subtle text-text-tertiary border-b border-border-subtle">
                <tr>
                  <th className="py-2 px-3 text-left font-medium">Asset</th>
                  <th className="py-2 px-3 text-left font-medium">Mix</th>
                  <th className="py-2 px-3 text-right font-medium">{copy.costBasis}</th>
                  <th className="py-2 px-3 text-right font-medium">Current</th>
                  <th className="py-2 px-3 text-right font-medium">{copy.annReturn}</th>
                  <th className="py-2 px-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {(data.holdings ?? []).map((h) => (
                  <React.Fragment key={h.id}>
                    <tr className="hover:bg-surface-hover/50">
                      <td className="py-2 px-3 font-medium text-text-primary">
                        <div>
                          {h.name}
                          {h.currencyCode && h.currencyCode !== "IDR" ? (
                            <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-surface-subtle text-text-secondary">
                              {h.currencyCode}
                            </span>
                          ) : null}
                        </div>
                        {h.institution ? (
                          <span className="text-[11px] text-text-tertiary">{h.institution}</span>
                        ) : null}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-text-secondary">
                        {h.actualWeightPct ?? 0}%
                        {h.targetWeightPct ? ` / ${h.targetWeightPct}%` : ""}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-text-secondary">
                        {maskRp(h.costBasisRp)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-text-primary">
                        {editingId === h.id ? (
                          <span className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              value={editValueRp}
                              onChange={(e) => setEditValueRp(e.target.value)}
                              className="w-28 px-2 py-0.5 rounded border border-border bg-canvas font-mono tabular-nums text-xs"
                            />
                            <button
                              type="button"
                              data-compact="true"
                              onClick={() => handleUpdateValue(h.id)}
                              className="text-accent font-sans text-[11px] cursor-pointer"
                            >
                              Save
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            data-compact="true"
                            onClick={() => {
                              setEditingId(h.id);
                              setEditValueRp(String(h.currentValueRp));
                            }}
                            className="hover:underline cursor-pointer"
                          >
                            {maskRp(h.currentValueRp)}
                          </button>
                        )}
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-mono tabular-nums font-medium ${
                          (h.annualizedReturnPct ?? h.unrealizedReturnPct ?? 0) >= 0
                            ? "text-delta-positive"
                            : "text-delta-negative"
                        }`}
                      >
                        {h.annualizedReturnPct ?? h.unrealizedReturnPct ?? 0}%/yr
                      </td>
                      <td className="py-2 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            data-compact="true"
                            onClick={() => setExpandedTxId(expandedTxId === h.id ? null : h.id)}
                            className="px-2 py-0.5 rounded border border-border-subtle text-[11px] font-sans text-text-secondary hover:text-text-primary cursor-pointer"
                          >
                            {copy.activity} ({h.transactions?.length ?? 0})
                          </button>
                          <button
                            type="button"
                            data-compact="true"
                            onClick={() => deletePortfolioHolding(h.id).then(() => load())}
                            className="p-1 text-text-tertiary hover:text-urgency cursor-pointer"
                            aria-label="Delete holding"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    {expandedTxId === h.id && (
                      <tr className="bg-surface-subtle/30">
                        <td colSpan={6} className="p-3 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={txType}
                              onChange={(e) => setTxType(e.target.value as any)}
                              className="px-2 py-1 rounded border border-border bg-canvas text-xs font-sans text-text-primary"
                            >
                              <option value="BUY">Buy / Top-Up</option>
                              <option value="SELL">Sell / Redeem</option>
                              <option value="DIVIDEND">Dividend</option>
                              <option value="COUPON">Coupon / Interest</option>
                            </select>
                            <ErpDatePicker
                              value={txDate}
                              onChange={setTxDate}
                              compact
                              ariaLabel="Activity date"
                            />
                            <input
                              type="text"
                              inputMode="numeric"
                              value={txAmountInput}
                              onChange={(e) => setTxAmountInput(formatCurrencyInput(e.target.value))}
                              placeholder="Amount (Rp)"
                              className="w-36 px-2 py-1 rounded border border-border bg-canvas text-xs font-mono tabular-nums text-text-primary"
                            />
                            <button
                              type="button"
                              data-compact="true"
                              onClick={() => handleAddTx(h.id)}
                              className="erp-btn-primary px-3 py-1 rounded text-xs font-sans cursor-pointer"
                            >
                              {copy.logActivity}
                            </button>
                          </div>

                          {(h.transactions ?? []).length > 0 && (
                            <div className="divide-y divide-border-subtle border-t border-border-subtle pt-1">
                              {(h.transactions ?? []).map((tx) => (
                                <div key={tx.id} className="py-1 flex items-center justify-between text-[11px]">
                                  <span className="text-text-secondary">
                                    <span className="font-mono">{tx.txDate.slice(0, 10)}</span> · {tx.type}
                                  </span>
                                  <span className="inline-flex items-center gap-2">
                                    <span className="font-mono tabular-nums text-text-primary">
                                      {maskRp(tx.amountIdr)}
                                    </span>
                                    <button
                                      type="button"
                                      data-compact="true"
                                      onClick={() => deletePortfolioTransaction(tx.id).then(() => load())}
                                      className="text-text-tertiary hover:text-urgency cursor-pointer"
                                      aria-label="Remove activity"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {(data.topUpSuggestions ?? []).some((s) => s.suggestedTopUpRp > 0) && (
            <div className="rounded-md border border-border-subtle bg-surface-subtle/30 p-3.5 space-y-2 text-xs font-sans">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-text-primary">{copy.topUpGuide}</span>
                <div className="inline-flex items-center gap-2">
                  <span className="text-[11px] text-text-tertiary">{copy.topUpInput}:</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={plannedTopUpInput}
                    onChange={(e) => setPlannedTopUpInput(formatCurrencyInput(e.target.value))}
                    className="w-32 px-2 py-1 rounded border border-border bg-canvas font-mono tabular-nums text-xs text-text-primary"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                {(data.topUpSuggestions ?? [])
                  .filter((s) => s.suggestedTopUpRp > 0)
                  .map((s) => (
                    <div key={s.holdingId} className="px-2.5 py-1 rounded border border-border-subtle bg-surface">
                      <span className="text-text-secondary mr-1.5">{s.name}:</span>
                      <span className="font-mono tabular-nums font-semibold text-accent">
                        +{maskRp(s.suggestedTopUpRp)}
                      </span>
                      <span className="font-mono tabular-nums text-text-tertiary ml-1">
                        ({s.postTopUpWeightPct}%)
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
