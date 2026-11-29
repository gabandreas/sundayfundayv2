"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, Trash2, Zap } from "lucide-react";
import {
  createTransactionRule,
  deleteTransactionRule,
  fetchTransactionRules,
  seedDefaultTransactionRules,
  testTransactionRule,
  TransactionRuleDto,
  updateTransactionRule,
} from "@/lib/api";
import { useLanguage } from "@/context/LanguageContext";
import { useToast } from "@/context/ToastContext";

export function MerchantRulesPanel() {
  const { locale, t } = useLanguage();
  const { toast } = useToast();

  const [rules, setRules] = useState<TransactionRuleDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const [testLabel, setTestLabel] = useState("");
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [pattern, setPattern] = useState("");
  const [targetType, setTargetType] = useState<"EXPENSE" | "ROUTINE_BILL" | "CREDIT_CARD" | "PAYLATER">("EXPENSE");
  const [targetCategory, setTargetCategory] = useState("Daily Food & Coffee");
  const [fixedEssential, setFixedEssential] = useState<"" | "TRANSPORT" | "INTERNET" | "VAPE" | "HAIRCUT">("");
  const [priority, setPriority] = useState("50");
  const [saving, setSaving] = useState(false);

  const loadRules = useCallback(async () => {
    setLoading(true);
    const list = await fetchTransactionRules();
    setRules(list);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  const handleSeed = async () => {
    setSeeding(true);
    const res = await seedDefaultTransactionRules();
    setSeeding(false);
    if (res) {
      setRules(res.rules);
      toast({
        title: t("rules.title"),
        description:
          res.seededCount > 0
            ? `${res.seededCount} starter rules added.`
            : "Rules already present.",
        variant: "success",
      });
    }
  };

  const handleTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testLabel.trim()) return;
    setTesting(true);
    const res = await testTransactionRule({ label: testLabel.trim() });
    setTesting(false);
    if (!res || !res.matched) {
      setTestResult(
        locale === "id"
          ? "Tidak ada aturan yang cocok."
          : locale === "zh"
            ? "未匹配到任何规则。"
            : "No rule matched this description."
      );
      return;
    }
    setTestResult(
      `${res.ruleName} -> ${res.targetCategory}${
        res.fixedEssentialCategory ? ` (${res.fixedEssentialCategory})` : ""
      }`
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !pattern.trim() || !targetCategory.trim()) return;
    setSaving(true);
    const res = await createTransactionRule({
      name: name.trim(),
      pattern: pattern.trim(),
      targetType,
      targetCategory: targetCategory.trim(),
      fixedEssentialCategory: fixedEssential || undefined,
      priority: Math.min(999, Math.max(1, parseInt(priority, 10) || 50)),
      isActive: true,
    });
    setSaving(false);
    if (!res.success || !res.rule) {
      toast({ title: t("rules.title"), description: res.error || "Failed", variant: "error" });
      return;
    }
    setRules((prev) => [...prev, res.rule!].sort((a, b) => a.priority - b.priority));
    setName("");
    setPattern("");
    setShowCreate(false);
    toast({ title: t("rules.title"), description: `Created ${res.rule.name}`, variant: "success" });
  };

  const handleToggleActive = async (rule: TransactionRuleDto) => {
    const res = await updateTransactionRule(rule.id, { isActive: !rule.isActive });
    if (res.success && res.rule) {
      setRules((prev) => prev.map((r) => (r.id === rule.id ? res.rule! : r)));
    }
  };

  const handleDelete = async (rule: TransactionRuleDto) => {
    const ok = await deleteTransactionRule(rule.id);
    if (ok) {
      setRules((prev) => prev.filter((r) => r.id !== rule.id));
    }
  };

  const labels =
    locale === "id"
      ? { name: "Nama Aturan", pattern: "Kata Kunci (pisah |, ! untuk kecualikan)", cat: "Kategori Tujuan", channel: "Jenis Target", routine: "Pos Rutin Opsional", hits: "Terpakai", cancel: "Batal", save: "Simpan Aturan" }
      : locale === "zh"
        ? { name: "规则名称", pattern: "关键词（| 分隔，! 排除）", cat: "目标分类", channel: "目标类型", routine: "关联日常预算项", hits: "命中次数", cancel: "取消", save: "保存规则" }
        : { name: "Rule Name", pattern: "Keywords (| separated, ! to exclude)", cat: "Target Category", channel: "Target Type", routine: "Routine Envelope (Optional)", hits: "Hits", cancel: "Cancel", save: "Save Rule" };

  return (
    <section className="erp-card rounded-xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-sans font-semibold text-text-primary">
            {t("rules.title")}
          </h3>
          <p className="text-xs font-sans text-text-tertiary mt-1 max-w-2xl">
            {t("rules.subtitle")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {rules.length === 0 && !loading && (
            <button
              type="button"
              onClick={handleSeed}
              disabled={seeding}
              className="erp-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans font-medium cursor-pointer disabled:opacity-50"
            >
              {seeding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
              <span>{t("rules.seedDefaults")}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="erp-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t("rules.add")}</span>
          </button>
        </div>
      </div>

      {/* Live Rule Simulator */}
      <form onSubmit={handleTest} className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={testLabel}
          onChange={(e) => setTestLabel(e.target.value)}
          placeholder={t("rules.testPlaceholder")}
          className="flex-1 px-3 py-2 rounded-lg border border-border-subtle bg-canvas text-xs font-sans text-text-primary placeholder:text-text-disabled focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        />
        <button
          type="submit"
          disabled={testing || !testLabel.trim()}
          className="erp-btn-secondary px-3.5 py-2 rounded-lg text-xs font-sans font-medium cursor-pointer disabled:opacity-50 shrink-0"
        >
          {testing ? "..." : t("rules.testBtn")}
        </button>
      </form>
      {testResult && (
        <div className="px-3 py-2 rounded-lg bg-surface-subtle border border-border-subtle text-xs font-sans text-text-primary">
          {testResult}
        </div>
      )}

      {/* Create Rule Inline Form */}
      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="p-4 rounded-xl border border-border-strong bg-canvas/50 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 text-xs font-sans">
              <span className="text-text-secondary font-medium">{labels.name}</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Commuter Transit"
                required
                className="w-full px-3 py-2 rounded-lg border border-border-subtle bg-surface text-xs font-sans text-text-primary"
              />
            </label>
            <label className="space-y-1 text-xs font-sans">
              <span className="text-text-secondary font-medium">{labels.pattern}</span>
              <input
                type="text"
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
                placeholder="krl|mrt|gojek|!gofood"
                required
                className="w-full px-3 py-2 rounded-lg border border-border-subtle bg-surface text-xs font-mono text-text-primary"
              />
            </label>
            <label className="space-y-1 text-xs font-sans">
              <span className="text-text-secondary font-medium">{labels.cat}</span>
              <input
                type="text"
                value={targetCategory}
                onChange={(e) => setTargetCategory(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-lg border border-border-subtle bg-surface text-xs font-sans text-text-primary"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-xs font-sans">
                <span className="text-text-secondary font-medium">{labels.channel}</span>
                <select
                  value={targetType}
                  onChange={(e) => setTargetType(e.target.value as any)}
                  className="w-full px-2.5 py-2 rounded-lg border border-border-subtle bg-surface text-xs font-sans text-text-primary"
                >
                  <option value="EXPENSE">Cash Expense</option>
                  <option value="ROUTINE_BILL">Routine Envelope</option>
                  <option value="CREDIT_CARD">Credit Card</option>
                  <option value="PAYLATER">PayLater</option>
                </select>
              </label>
              <label className="space-y-1 text-xs font-sans">
                <span className="text-text-secondary font-medium">{labels.routine}</span>
                <select
                  value={fixedEssential}
                  onChange={(e) => setFixedEssential(e.target.value as any)}
                  className="w-full px-2.5 py-2 rounded-lg border border-border-subtle bg-surface text-xs font-sans text-text-primary"
                >
                  <option value="">None</option>
                  <option value="TRANSPORT">Transport</option>
                  <option value="INTERNET">Internet</option>
                  <option value="VAPE">Vape / Coffee</option>
                  <option value="HAIRCUT">Haircut</option>
                </select>
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs font-sans text-text-secondary">
              <span>Priority</span>
              <input
                type="number"
                min={1}
                max={999}
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-20 px-2.5 py-1 rounded border border-border-subtle bg-surface text-xs font-mono tabular-nums text-text-primary"
              />
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="erp-btn-secondary px-3 py-1.5 rounded-lg text-xs font-sans font-medium cursor-pointer"
              >
                {labels.cancel}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="erp-btn-primary px-3.5 py-1.5 rounded-lg text-xs font-sans font-medium cursor-pointer disabled:opacity-50"
              >
                {saving ? "..." : labels.save}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Rules List */}
      {loading ? (
        <div className="py-6 text-xs font-sans text-text-tertiary flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading rules...</span>
        </div>
      ) : rules.length === 0 ? (
        <p className="text-xs font-sans text-text-tertiary py-3">{t("rules.noRules")}</p>
      ) : (
        <div className="divide-y divide-border-subtle border border-border-subtle rounded-lg overflow-hidden">
          {rules.map((r) => (
            <div
              key={r.id}
              className={`px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 ${
                r.isActive ? "bg-surface" : "bg-canvas/40 opacity-65"
              }`}
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-mono tabular-nums text-text-tertiary">
                    #{r.priority}
                  </span>
                  <span className="text-xs font-sans font-semibold text-text-primary">
                    {r.name}
                  </span>
                  <span className="text-[11px] font-sans text-accent">
                    {r.targetCategory}
                  </span>
                  {r.fixedEssentialCategory && (
                    <span className="text-[11px] font-sans text-text-secondary">
                      ({r.fixedEssentialCategory})
                    </span>
                  )}
                </div>
                <p className="text-[11px] font-mono text-text-tertiary truncate max-w-xl">
                  {r.pattern}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] font-mono tabular-nums text-text-tertiary">
                  {labels.hits}: {r.hitCount}
                </span>
                <button
                  type="button"
                  data-compact="true"
                  onClick={() => handleToggleActive(r)}
                  className={`px-2.5 py-1 rounded text-[11px] font-sans font-medium cursor-pointer transition-colors ${
                    r.isActive
                      ? "bg-positive/15 text-positive"
                      : "bg-surface-subtle text-text-tertiary"
                  }`}
                >
                  {r.isActive ? "Active" : "Paused"}
                </button>
                <button
                  type="button"
                  data-compact="true"
                  onClick={() => handleDelete(r)}
                  aria-label={`Delete ${r.name}`}
                  className="p-1.5 rounded text-text-tertiary hover:text-danger hover:bg-danger/10 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
