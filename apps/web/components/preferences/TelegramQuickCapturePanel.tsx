"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Link2, Loader2, Radar, Send } from "lucide-react";
import {
  detectTelegramChatId,
  fetchTelegramConfig,
  fetchTelegramWebhookInfo,
  registerTelegramWebhook,
  sendTelegramTestPing,
  TelegramConfigSummary,
  updateTelegramConfig,
} from "@/lib/api";
import { useLanguage } from "@/context/LanguageContext";
import { useToast } from "@/context/ToastContext";

export function TelegramQuickCapturePanel() {
  const { locale, t } = useLanguage();
  const { toast } = useToast();

  const [config, setConfig] = useState<TelegramConfigSummary | null>(null);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookPendingCount, setWebhookPendingCount] = useState(0);
  const [webhookLastError, setWebhookLastError] = useState("");
  const [publicApiUrl, setPublicApiUrl] = useState("https://sundayfunday-api.vercel.app");

  const [botTokenInput, setBotTokenInput] = useState("");
  const [chatIdInput, setChatIdInput] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [notifyOnCron, setNotifyOnCron] = useState(false);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pinging, setPinging] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [registering, setRegistering] = useState(false);

  const load = useCallback(async () => {
    const [res, info] = await Promise.all([
      fetchTelegramConfig(),
      fetchTelegramWebhookInfo(),
    ]);
    if (res) {
      setConfig(res);
      setChatIdInput(res.allowedChatId || "");
      setEnabled(res.enabled);
      setNotifyOnCron(res.notifyOnCron);
    }
    if (info) {
      setWebhookUrl(info.url);
      setWebhookPendingCount(info.pendingUpdateCount);
      setWebhookLastError(info.lastErrorMessage);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await updateTelegramConfig({
      ...(botTokenInput.trim() ? { botToken: botTokenInput.trim() } : {}),
      allowedChatId: chatIdInput.trim(),
      enabled,
      notifyOnCron,
    });
    setSaving(false);

    if (!res.success || !res.config) {
      toast({
        title: t("telegram.title"),
        description: res.error || "Failed to save Telegram settings",
        variant: "error",
      });
      return;
    }

    setConfig(res.config);
    setBotTokenInput("");
    if (res.config.webhookSecret) {
      setRevealedSecret(res.config.webhookSecret);
    }
    toast({
      title: t("telegram.title"),
      description: "Telegram settings encrypted and saved.",
      variant: "success",
    });
  };

  const handleDetectChatId = async () => {
    setDetecting(true);
    const res = await detectTelegramChatId();
    setDetecting(false);
    if (!res.success) {
      toast({ title: t("telegram.title"), description: res.error || "Detection failed", variant: "error" });
      return;
    }
    if (!res.detected) {
      toast({
        title: t("telegram.title"),
        description: res.message || "Tap Start in Telegram first, then retry.",
        variant: "info",
      });
      return;
    }
    setChatIdInput(res.allowedChatId || "");
    setEnabled(true);
    await load();
    toast({
      title: t("telegram.title"),
      description: `Detected Chat ID ${res.allowedChatId} and enabled quick-capture.`,
      variant: "success",
    });
  };

  const handleRegisterWebhook = async () => {
    if (!publicApiUrl.trim()) return;
    setRegistering(true);
    const res = await registerTelegramWebhook(publicApiUrl.trim());
    setRegistering(false);
    if (!res.success) {
      toast({ title: t("telegram.title"), description: res.error || "Webhook registration failed", variant: "error" });
      return;
    }
    await load();
    toast({
      title: t("telegram.title"),
      description: `2-Way webhook registered: ${res.webhookUrl}`,
      variant: "success",
    });
  };

  const handleTestPing = async (dryRun: boolean) => {
    setPinging(true);
    const res = await sendTelegramTestPing({ dryRun });
    setPinging(false);
    if (!res.success) {
      toast({
        title: t("telegram.title"),
        description: res.error || "Ping failed",
        variant: "error",
      });
      return;
    }
    toast({
      title: dryRun ? "Telegram Dry-Run Preview" : "Telegram Test Sent",
      description: res.previewText || "Message delivered.",
      variant: "success",
    });
  };

  const copy =
    locale === "id"
      ? {
          detect: "Deteksi Chat ID",
          register: "Aktifkan Webhook 2-Arah",
          cmds: "Perintah aktif: /pace, /bills (plus tombol Tandai Lunas), /summary, /undo, /menu, teks bebas & foto struk.",
        }
      : locale === "zh"
        ? {
            detect: "自动识别 Chat ID",
            register: "注册双向 Webhook",
            cmds: "支持指令: /pace, /bills (含一键标为已付), /summary, /undo, /menu, 自然文本及小票拍照 OCR。",
          }
        : {
            detect: "Auto-Detect Chat ID",
            register: "Register 2-Way Webhook",
            cmds: "Supported commands: /pace, /bills (with 1-tap Mark Paid buttons), /summary, /undo, /menu, text entries & receipt photos.",
          };

  return (
    <section className="erp-card rounded-xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-sans font-semibold text-text-primary">
            {t("telegram.title")}
          </h3>
          <p className="text-xs font-sans text-text-tertiary mt-1 max-w-2xl">
            {t("telegram.subtitle")}
          </p>
          <p className="text-[11px] font-sans text-text-secondary mt-1">
            {copy.cmds}
          </p>
        </div>

        {webhookUrl && (
          <span className="inline-flex items-center gap-1.5 text-xs font-sans font-medium text-positive shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Webhook Active</span>
          </span>
        )}
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1.5 text-xs font-sans">
            <span className="text-text-secondary font-medium">
              Telegram Token {config?.hasBotToken ? `(Saved: ${config.botTokenPreview})` : ""}
            </span>
            <input
              type="password"
              value={botTokenInput}
              onChange={(e) => setBotTokenInput(e.target.value)}
              placeholder={config?.hasBotToken ? "Leave blank to keep existing encrypted token" : "123456:ABC-DEF..."}
              className="w-full px-3 py-2 rounded-lg border border-border-subtle bg-canvas text-xs font-mono text-text-primary placeholder:text-text-disabled"
            />
          </label>

          <label className="space-y-1.5 text-xs font-sans">
            <span className="text-text-secondary font-medium">Allowed Telegram Chat ID</span>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={chatIdInput}
                onChange={(e) => setChatIdInput(e.target.value)}
                placeholder="e.g. 8663099815"
                className="flex-1 px-3 py-2 rounded-lg border border-border-subtle bg-canvas text-xs font-mono text-text-primary placeholder:text-text-disabled"
              />
              <button
                type="button"
                disabled={detecting || !config?.hasBotToken}
                onClick={handleDetectChatId}
                className="erp-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-sans font-medium cursor-pointer disabled:opacity-50 shrink-0"
              >
                {detecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Radar className="w-3.5 h-3.5" />}
                <span>{copy.detect}</span>
              </button>
            </div>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs font-sans">
          <label className="inline-flex items-center gap-2 cursor-pointer text-text-primary">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="rounded border-border-strong"
            />
            <span>Enable Telegram Quick-Capture</span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer text-text-primary">
            <input
              type="checkbox"
              checked={notifyOnCron}
              onChange={(e) => setNotifyOnCron(e.target.checked)}
              className="rounded border-border-strong"
            />
            <span>Mirror Daily Bill Alerts to Telegram</span>
          </label>
        </div>

        {config && (
          <div className="p-3.5 rounded-lg bg-surface-subtle border border-border-subtle space-y-2.5 text-xs font-sans">
            <div className="flex flex-wrap items-center justify-between gap-2 text-text-secondary">
              <span>
                Webhook Path:{" "}
                <code className="font-mono text-text-primary">{config.webhookPath}</code>
              </span>
              {webhookUrl && (
                <span className="font-mono text-[11px] text-positive truncate max-w-sm">
                  {webhookUrl} (pending: {webhookPendingCount})
                </span>
              )}
            </div>
            {webhookLastError && (
              <div className="text-[11px] text-caution">
                Last Telegram delivery note: {webhookLastError}
              </div>
            )}
            {revealedSecret && (
              <div className="text-caution">
                Webhook Secret Token:{" "}
                <code className="font-mono">{revealedSecret}</code>
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <input
                type="url"
                value={publicApiUrl}
                onChange={(e) => setPublicApiUrl(e.target.value)}
                placeholder="https://sundayfunday-api.vercel.app"
                className="flex-1 px-3 py-1.5 rounded-lg border border-border-subtle bg-canvas text-xs font-mono text-text-primary"
              />
              <button
                type="button"
                disabled={registering || !config.hasBotToken}
                onClick={handleRegisterWebhook}
                className="erp-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans font-medium cursor-pointer disabled:opacity-50 shrink-0"
              >
                {registering ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
                <span>{copy.register}</span>
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={saving}
            className="erp-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-sans font-medium cursor-pointer disabled:opacity-50"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Save Telegram Settings</span>
          </button>

          <button
            type="button"
            disabled={pinging || !config?.hasBotToken || !config?.allowedChatId}
            onClick={() => handleTestPing(true)}
            className="erp-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-sans font-medium cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Preview Ping</span>
          </button>

          <button
            type="button"
            disabled={pinging || !config?.hasBotToken || !config?.allowedChatId}
            onClick={() => handleTestPing(false)}
            className="erp-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-sans font-medium cursor-pointer disabled:opacity-50"
          >
            <span>Send Live Ping</span>
          </button>
        </div>
      </form>
    </section>
  );
}
