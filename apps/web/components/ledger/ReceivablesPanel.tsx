"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, CheckCircle2 } from "lucide-react";
import {
  createReceivable,
  deleteReceivable,
  fetchReceivables,
  ReceivablesResponse,
  recordReceivablePayment,
  updateReceivableStatus,
} from "@/lib/api";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { formatRupiah } from "@/lib/utils";
import { useLanguage } from "@/context/LanguageContext";
import { useToast } from "@/context/ToastContext";
import { ErpDatePicker } from "@/components/primitives/ErpDatePicker";

export function ReceivablesPanel() {
  const { isAmountsMasked } = usePrivacyMask();
  const maskRp = (n: number) => formatRupiah(n, isAmountsMasked);
  const { locale } = useLanguage();
  const { toast } = useToast();

  const [data, setData] = useState<ReceivablesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [counterparty, setCounterparty] = useState("");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("PEER_LOAN");
  const [principalRp, setPrincipalRp] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [payingId, setPayingId] = useState<number | null>(null);
  const [paymentAmountRp, setPaymentAmountRp] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetchReceivables();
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
          outstanding: "Total Piutang Aktif",
          collected: "Sudah Tertagih",
          issued: "Total Dipinjamkan",
          addHeading: "Tambah Piutang",
          counterparty: "Nama / Pihak",
          title: "Keperluan",
          amount: "Nominal (Rp)",
          due: "Perkiraan Kembali",
          addBtn: "Tambah Piutang",
          recordPay: "Catat Pelunasan",
          writeOff: "Hapus Buku",
          empty: "Belum ada piutang aktif atau talangan tercatat.",
        }
      : locale === "zh"
        ? {
            outstanding: "待收回总额",
            collected: "已收回金额",
            issued: "累计借出 / 代垫",
            addHeading: "新增应收记录",
            counterparty: "借款人 / 对方",
            title: "用途说明",
            amount: "金额 (Rp)",
            due: "预计归还日",
            addBtn: "新增应收记录",
            recordPay: "登记收款",
            writeOff: "核销",
            empty: "暂无应收账款或代垫记录。",
          }
        : {
            outstanding: "Outstanding Owed",
            collected: "Collected",
            issued: "Total Issued",
            addHeading: "Add Receivable",
            counterparty: "Counterparty",
            title: "Description",
            amount: "Principal (Rp)",
            due: "Expected Due Date",
            addBtn: "Add Receivable",
            recordPay: "Record Payment",
            writeOff: "Write Off",
            empty: "No active receivables or peer reimbursements recorded.",
          };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.round(Number(principalRp) || 0);
    if (!counterparty.trim() || !title.trim() || amt < 100) return;
    setSubmitting(true);
    const res = await createReceivable({
      counterparty: counterparty.trim(),
      title: title.trim(),
      category,
      principalRp: amt,
      issuedDate: new Date().toISOString().slice(0, 10),
      expectedDueDate: dueDate || undefined,
    });
    setSubmitting(false);
    if (res.success) {
      setCounterparty("");
      setTitle("");
      setPrincipalRp("");
      setDueDate("");
      window.dispatchEvent(new Event("erp:data-mutated"));
      void load();
    } else {
      toast({ title: copy.addHeading, description: res.error, variant: "error" });
    }
  };

  const handleRecordPayment = async (id: number) => {
    const amt = Math.round(Number(paymentAmountRp) || 0);
    if (amt <= 0) return;
    const res = await recordReceivablePayment(id, { amountRp: amt });
    if (res.success) {
      setPayingId(null);
      setPaymentAmountRp("");
      window.dispatchEvent(new Event("erp:data-mutated"));
      void load();
    } else {
      toast({ title: copy.recordPay, description: res.error, variant: "error" });
    }
  };

  return (
    <div className="space-y-5">
      {data && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-sans">
          <div className="rounded-lg border border-border bg-surface p-4">
            <div className="text-text-tertiary">{copy.outstanding}</div>
            <div className="font-mono tabular-nums text-lg font-semibold text-caution mt-1">
              {maskRp(data.summary?.totalOpenRp ?? 0)}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-surface p-4">
            <div className="text-text-tertiary">{copy.collected}</div>
            <div className="font-mono tabular-nums text-lg font-semibold text-delta-positive mt-1">
              {maskRp(data.summary?.collectedTotalRp ?? 0)}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-surface p-4">
            <div className="text-text-tertiary">{copy.issued}</div>
            <div className="font-mono tabular-nums text-lg font-semibold text-text-primary mt-1">
              {maskRp(
                (data.summary?.totalOpenRp ?? 0) +
                  (data.summary?.collectedTotalRp ?? 0) +
                  (data.summary?.writtenOffTotalRp ?? 0),
              )}
            </div>
          </div>
        </div>
      )}

      <form
        onSubmit={handleCreate}
        className="rounded-lg border border-border bg-surface p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end text-xs font-sans"
      >
        <div>
          <label className="text-[11px] text-text-tertiary block mb-1">{copy.counterparty}</label>
          <input
            type="text"
            value={counterparty}
            onChange={(e) => setCounterparty(e.target.value)}
            placeholder="Dika / Kantor"
            className="w-full px-2.5 py-1.5 rounded border border-border bg-canvas text-text-primary"
          />
        </div>
        <div>
          <label className="text-[11px] text-text-tertiary block mb-1">{copy.title}</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Dinner split / Reimbursement"
            className="w-full px-2.5 py-1.5 rounded border border-border bg-canvas text-text-primary"
          />
        </div>
        <div>
          <label className="text-[11px] text-text-tertiary block mb-1">Category</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded border border-border bg-canvas text-text-primary"
          >
            <option value="PEER_LOAN">Peer Loan</option>
            <option value="OFFICE_REIMBURSE">Office Reimburse</option>
            <option value="FAMILY_SUPPORT">Family Support</option>
            <option value="DEPOSIT_REFUND">Deposit / Refund</option>
          </select>
        </div>
        <div>
          <label className="text-[11px] text-text-tertiary block mb-1">{copy.amount}</label>
          <input
            type="number"
            min={100}
            value={principalRp}
            onChange={(e) => setPrincipalRp(e.target.value)}
            placeholder="150000"
            className="w-full px-2.5 py-1.5 rounded border border-border bg-canvas font-mono tabular-nums text-text-primary"
          />
        </div>
        <div>
          <label className="text-[11px] text-text-tertiary block mb-1">{copy.due}</label>
          <ErpDatePicker
            value={dueDate}
            onChange={setDueDate}
            allowClear
            compact
            ariaLabel={copy.due}
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="erp-btn-primary inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded font-medium cursor-pointer disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{copy.addBtn}</span>
        </button>
      </form>

      <div className="rounded-lg border border-border bg-surface overflow-hidden">
        {loading && !data ? (
          <div className="p-6 text-center text-xs font-sans text-text-tertiary">Loading receivables...</div>
        ) : !data || data.items.length === 0 ? (
          <div className="p-8 text-center text-xs font-sans text-text-tertiary">{copy.empty}</div>
        ) : (
          <div className="erp-table-scroll">
            <table className="w-full text-xs font-sans min-w-[660px]">
              <thead className="bg-surface-subtle text-text-tertiary border-b border-border-subtle">
                <tr>
                  <th className="py-2.5 px-3 text-left font-medium">{copy.counterparty}</th>
                  <th className="py-2.5 px-3 text-left font-medium">{copy.title}</th>
                  <th className="py-2.5 px-3 text-right font-medium">Principal</th>
                  <th className="py-2.5 px-3 text-right font-medium">Remaining</th>
                  <th className="py-2.5 px-3 text-left font-medium">Status</th>
                  <th className="py-2.5 px-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {data.items.map((item) => (
                  <React.Fragment key={item.id}>
                    <tr className="hover:bg-surface-hover/50">
                      <td className="py-2.5 px-3 font-medium text-text-primary">
                        {item.counterparty}
                      </td>
                      <td className="py-2.5 px-3 text-text-secondary">
                        <div>{item.title}</div>
                        <div className="text-[11px] font-mono tabular-nums text-text-tertiary">
                          {item.issuedDate.slice(0, 10)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-text-secondary">
                        {maskRp(item.principalRp)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-text-primary">
                        {maskRp(item.remainingRp)}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                            item.status === "SETTLED"
                              ? "bg-delta-positive/10 text-delta-positive"
                              : item.status === "WRITTEN_OFF"
                                ? "bg-surface-subtle text-text-tertiary"
                                : "bg-caution/10 text-caution"
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {item.status !== "SETTLED" && item.status !== "WRITTEN_OFF" && (
                            <>
                              <button
                                type="button"
                                data-compact="true"
                                onClick={() => {
                                  setPayingId(payingId === item.id ? null : item.id);
                                  setPaymentAmountRp(String(item.remainingRp));
                                }}
                                className="px-2 py-1 rounded border border-border-subtle text-[11px] text-accent hover:bg-surface-hover cursor-pointer"
                              >
                                {copy.recordPay}
                              </button>
                              <button
                                type="button"
                                data-compact="true"
                                onClick={() =>
                                  updateReceivableStatus(item.id, "WRITTEN_OFF").then(() => load())
                                }
                                className="px-2 py-1 rounded border border-border-subtle text-[11px] text-text-tertiary hover:text-text-primary cursor-pointer"
                              >
                                {copy.writeOff}
                              </button>
                            </>
                          )}
                          {item.status === "SETTLED" && (
                            <CheckCircle2 className="w-4 h-4 text-delta-positive" />
                          )}
                          <button
                            type="button"
                            data-compact="true"
                            onClick={() => deleteReceivable(item.id).then(() => load())}
                            className="p-1 text-text-tertiary hover:text-urgency cursor-pointer"
                            aria-label="Delete receivable"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    {payingId === item.id && (
                      <tr className="bg-surface-subtle/40">
                        <td colSpan={6} className="py-2 px-3">
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <input
                              type="number"
                              min={1}
                              value={paymentAmountRp}
                              onChange={(e) => setPaymentAmountRp(e.target.value)}
                              className="w-36 px-2.5 py-1 rounded border border-border bg-canvas font-mono tabular-nums text-xs text-text-primary"
                            />
                            <button
                              type="button"
                              data-compact="true"
                              onClick={() => handleRecordPayment(item.id)}
                              className="erp-btn-primary px-3 py-1 rounded text-xs font-medium cursor-pointer"
                            >
                              Save Payment
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
