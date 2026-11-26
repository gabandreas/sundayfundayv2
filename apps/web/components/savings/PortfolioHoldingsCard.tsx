"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  createPortfolioHolding,
  deletePortfolioHolding,
  fetchPortfolioHoldings,
  PortfolioHoldingsResponse,
  updatePortfolioHolding,
} from "@/lib/api";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { formatRupiah } from "@/lib/utils";
import { useLanguage } from "@/context/LanguageContext";
import { useToast } from "@/context/ToastContext";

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
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editValueRp, setEditValueRp] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetchPortfolioHoldings();
    if (res) setData(res);
    setLoading(false);
  }, []);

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
          addBtn: "Tambah Aset",
          empty: "Belum ada aset investasi tercatat.",
        }
      : locale === "zh"
        ? {
            title: "资产与投资持仓",
            subtitle: "记录货币基金、国债、黄金、定期存款或股票持仓，与日常经营现金分开核算。",
            totalVal: "当前总市值",
            costBasis: "投入成本",
            gain: "未实现盈亏",
            addBtn: "新增持仓",
            empty: "暂未录入投资持仓记录。",
          }
        : {
            title: "Investment Portfolio Holdings",
            subtitle: "Track mutual funds, bonds/SBN, gold, time deposits, and equities separately from liquid cash.",
            totalVal: "Current Portfolio Value",
            costBasis: "Cost Basis",
            gain: "Unrealized Gain",
            addBtn: "Add Holding",
            empty: "No investment holdings recorded yet.",
          };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cost = Math.round(Number(costBasisRp) || 0);
    const cur = Math.round(Number(currentValueRp) || cost);
    if (!name.trim() || cost < 0) return;
    const res = await createPortfolioHolding({
      name: name.trim(),
      assetClass,
      institution: institution.trim(),
      costBasisRp: cost,
      currentValueRp: cur,
    });
    if (res.success) {
      setName("");
      setInstitution("");
      setCostBasisRp("");
      setCurrentValueRp("");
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

  return (
    <section className="rounded-lg border border-border bg-surface p-5 space-y-4">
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
          </div>
        )}
      </div>

      <form
        onSubmit={handleAdd}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end text-xs font-sans"
      >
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
          className="px-2.5 py-1.5 rounded border border-border bg-canvas text-text-primary"
        >
          <option value="MONEY_MARKET">Money Market</option>
          <option value="BONDS_SBN">Bonds / SBN</option>
          <option value="EQUITIES">Equities / IDX</option>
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
      </form>

      {loading && !data ? (
        <div className="p-4 text-center text-xs font-sans text-text-tertiary">Loading portfolio...</div>
      ) : !data || (data.holdings ?? []).length === 0 ? (
        <div className="p-4 text-center text-xs font-sans text-text-tertiary">{copy.empty}</div>
      ) : (
        <div className="erp-table-scroll rounded border border-border-subtle">
          <table className="w-full text-xs font-sans min-w-[600px]">
            <thead className="bg-surface-subtle text-text-tertiary border-b border-border-subtle">
              <tr>
                <th className="py-2 px-3 text-left font-medium">Asset</th>
                <th className="py-2 px-3 text-left font-medium">Class</th>
                <th className="py-2 px-3 text-right font-medium">{copy.costBasis}</th>
                <th className="py-2 px-3 text-right font-medium">Current</th>
                <th className="py-2 px-3 text-right font-medium">{copy.gain}</th>
                <th className="py-2 px-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {(data.holdings ?? []).map((h) => (
                <tr key={h.id} className="hover:bg-surface-hover/50">
                  <td className="py-2 px-3 font-medium text-text-primary">
                    {h.name}
                    {h.institution ? (
                      <span className="text-[11px] text-text-tertiary ml-1.5">· {h.institution}</span>
                    ) : null}
                  </td>
                  <td className="py-2 px-3 text-text-secondary">{h.assetClass}</td>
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
                      (h.unrealizedGainLossRp ?? 0) >= 0 ? "text-delta-positive" : "text-delta-negative"
                    }`}
                  >
                    {maskRp(h.unrealizedGainLossRp ?? 0)}
                  </td>
                  <td className="py-2 px-3 text-right">
                    <button
                      type="button"
                      data-compact="true"
                      onClick={() => deletePortfolioHolding(h.id).then(() => load())}
                      className="p-1 text-text-tertiary hover:text-urgency cursor-pointer"
                      aria-label="Delete holding"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
