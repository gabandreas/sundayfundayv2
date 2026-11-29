"use client";

import React, { useState } from "react";
import { BellRing, Loader2, RefreshCw } from "lucide-react";
import { sendDueReminders, syncNotifications } from "@/lib/api";
import { useLanguage } from "@/context/LanguageContext";
import { useToast } from "@/context/ToastContext";

export function CronDigestControlCard() {
  const { locale } = useLanguage();
  const { toast } = useToast();
  const [syncing, setSyncing] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [lastOutcome, setLastOutcome] = useState<string | null>(null);

  const copy =
    locale === "id"
      ? {
          title: "Jadwal Cron Adaptif & Sinkronisasi Notifikasi",
          subtitle: "Evaluasi otomatis setiap hari pukul 07:00 WIB dan Ringkasan Mingguan setiap Minggu 08:00 WIB mengikuti jatuh tempo & cutoff di workspace Anda.",
          syncBtn: "Sinkronkan Notifikasi Sekarang",
          previewBtn: "Uji Cek Tagihan (Dry-Run)",
        }
      : locale === "zh"
        ? {
            title: "自适应定时任务与通知同步",
            subtitle: "每日 07:00 WIB 自动扫描未结账单与止损提醒，每周日 08:00 WIB 生成消费节奏简报。",
            syncBtn: "立即检查并同步通知",
            previewBtn: "试运行账单检查 (Dry-Run)",
          }
        : {
            title: "Adaptive Cron Schedule & Notification Sync",
            subtitle: "Evaluates your workspace daily at 07:00 WIB and sends a Weekly Pace Digest every Sunday at 08:00 WIB based on your real due dates and cutoff rules.",
            syncBtn: "Sync Notifications Now",
            previewBtn: "Run Due-Date Dry-Run",
          };

  const handleSyncNow = async () => {
    setSyncing(true);
    const res = await syncNotifications({ includeWeeklyDigest: true });
    setSyncing(false);
    window.dispatchEvent(new Event("erp:data-mutated"));
    if (res) {
      const msg = `Synced: +${res.createdCount} created, ${res.autoResolvedCount} auto-resolved.`;
      setLastOutcome(msg);
      toast({ title: copy.title, description: msg, variant: "success" });
    }
  };

  const handleDryRun = async () => {
    setPreviewing(true);
    const emailLocale = locale === "id" ? "ID" : locale === "zh" ? "ZH" : "EN";
    const res = await sendDueReminders({ locale: emailLocale, dryRun: true });
    setPreviewing(false);
    if (res.success) {
      const msg = `Dry-Run: ${res.upcomingCount ?? 0} due items detected (${res.cashSufficient ? "Cash sufficient" : "Reserve notice"}).`;
      setLastOutcome(msg);
      toast({ title: copy.title, description: msg, variant: "success" });
    } else {
      toast({ title: copy.title, description: res.error || "Check failed", variant: "error" });
    }
  };

  return (
    <section className="erp-card rounded-xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-sans font-semibold text-text-primary">
            {copy.title}
          </h3>
          <p className="text-xs font-sans text-text-tertiary mt-1 max-w-2xl">
            {copy.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDryRun}
            disabled={previewing}
            className="erp-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans font-medium cursor-pointer disabled:opacity-50"
          >
            {previewing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BellRing className="w-3.5 h-3.5" />}
            <span>{copy.previewBtn}</span>
          </button>
          <button
            type="button"
            onClick={handleSyncNow}
            disabled={syncing}
            className="erp-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans font-medium cursor-pointer disabled:opacity-50"
          >
            {syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>{copy.syncBtn}</span>
          </button>
        </div>
      </div>

      {lastOutcome && (
        <p className="text-xs font-sans text-text-secondary bg-surface-subtle border border-border-subtle rounded-lg px-3 py-2">
          {lastOutcome}
        </p>
      )}
    </section>
  );
}
