"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  Check,
  KeyRound,
  EyeOff,
  Eye,
  Globe,
  MonitorSmartphone,
  LogOut,
  Trash2,
  Download,
} from "lucide-react";
import {
  ActiveSessionRecord,
  DisplayPreferencesConfig,
  ModularStudioConfig,
  PrivacyPreferencesConfig,
  changeAccountPassword,
  exportDatabaseBackup,
  listActiveSessionsApi,
  revokeSessionApi,
  revokeOtherSessionsApi,
  logoutAllDevicesApi,
} from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { usePerspective } from "@/context/PerspectiveContext";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { useToast } from "@/context/ToastContext";
import { ThemeSwitcher } from "@/components/shell/ThemeSwitcher";

function meetsPasswordPolicy(password: string): boolean {
  return (
    password.length >= 10 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /\d/.test(password)
  );
}

export function AccountDisplayPanel({ initialConfig }: { initialConfig?: ModularStudioConfig }) {
  const { user, applySessionBundle, logout } = useAuth();
  const { locale, setLocale } = useLanguage();
  const { studioConfig, updateStudioConfig } = usePerspective();
  const { isAmountsMasked, toggleMask, hideFigures } = usePrivacyMask();
  const { toast } = useToast();

  const active = studioConfig ?? initialConfig;

  const [displayPrefs, setDisplayPrefs] = useState<DisplayPreferencesConfig>(() => ({
    defaultLanguage: active?.displayPreferences?.defaultLanguage ?? (locale as "en" | "id" | "zh") ?? "en",
    numberFormat: active?.displayPreferences?.numberFormat ?? "id-ID",
    uiDensity: active?.displayPreferences?.uiDensity ?? "COMMAND_COCKPIT",
    hidePriorityCodesInUi: active?.displayPreferences?.hidePriorityCodesInUi ?? true,
  }));

  const [privacyPrefs, setPrivacyPrefs] = useState<PrivacyPreferencesConfig>(() => ({
    maskBalancesByDefault: active?.privacyPreferences?.maskBalancesByDefault ?? false,
    requirePasswordToReveal: active?.privacyPreferences?.requirePasswordToReveal ?? false,
  }));
  const [survivalDailyRp, setSurvivalDailyRp] = useState<number>(
    active?.minimumSurvivalDailyRp ?? 35000,
  );
  const [enableMultiWalletMirror, setEnableMultiWalletMirror] = useState<boolean>(
    Boolean(active?.enableMultiWalletMirror),
  );

  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsMsg, setPrefsMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [sessions, setSessions] = useState<ActiveSessionRecord[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [exportingData, setExportingData] = useState(false);

  const handleExportMyData = async () => {
    setExportingData(true);
    const res = await exportDatabaseBackup();
    setExportingData(false);
    if (!res.success || !res.data) {
      toast({
        title: locale === "id" ? "Ekspor gagal" : locale === "zh" ? "导出失败" : "Export failed",
        description: res.error || "Unable to export personal ledger data.",
        variant: "error",
      });
      return;
    }
    const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sunday-funday-my-ledger-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast({
      title: locale === "id" ? "Data pribadi diunduh" : locale === "zh" ? "个人账本已导出" : "Personal data exported",
      description:
        locale === "id"
          ? "File JSON berisi catatan keuangan Anda (kunci API dan sandi telah disamarkan)."
          : locale === "zh"
            ? "已下载您的个人财务 JSON 副本（API 密钥与敏感凭据已自动脱敏）。"
            : "Downloaded your personal ledger JSON (API keys and credentials are redacted).",
      variant: "success",
    });
  };

  useEffect(() => {
    if (active?.displayPreferences) {
      setDisplayPrefs(active.displayPreferences);
    }
    if (active?.privacyPreferences) {
      setPrivacyPrefs(active.privacyPreferences);
    }
    if (typeof active?.minimumSurvivalDailyRp === "number") {
      setSurvivalDailyRp(active.minimumSurvivalDailyRp);
    }
    if (typeof active?.enableMultiWalletMirror === "boolean") {
      setEnableMultiWalletMirror(active.enableMultiWalletMirror);
    }
  }, [active]);

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    try {
      const list = await listActiveSessionsApi();
      setSessions(Array.isArray(list) ? list : []);
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.id && user.id !== 2) {
      void loadSessions();
    }
  }, [user?.id, loadSessions]);

  const handleSaveDisplayAndPrivacy = async () => {
    setSavingPrefs(true);
    setPrefsMsg(null);
    await updateStudioConfig({
      displayPreferences: displayPrefs,
      privacyPreferences: privacyPrefs,
      minimumSurvivalDailyRp: Math.max(10000, Math.round(survivalDailyRp || 35000)),
      enableMultiWalletMirror,
    });
    if (
      displayPrefs.defaultLanguage === "en" ||
      displayPrefs.defaultLanguage === "id" ||
      displayPrefs.defaultLanguage === "zh"
    ) {
      setLocale(displayPrefs.defaultLanguage);
    }
    if (privacyPrefs.maskBalancesByDefault) {
      hideFigures();
    } else if (isAmountsMasked) {
      toggleMask();
    }
    setSavingPrefs(false);
    setPrefsMsg({ ok: true, text: "Display & privacy defaults saved." });
    toast({
      title: "Display preferences saved",
      description: "Language and masking defaults updated.",
      variant: "success",
    });
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMsg(null);
    if (!currentPassword || !newPassword) {
      setPasswordMsg({ ok: false, text: "Enter both your current password and a new password." });
      return;
    }
    if (!meetsPasswordPolicy(newPassword)) {
      setPasswordMsg({
        ok: false,
        text: "New password must be at least 10 characters with uppercase, lowercase, and a number.",
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMsg({ ok: false, text: "New password and confirmation do not match." });
      return;
    }

    setSavingPassword(true);
    const res = await changeAccountPassword({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    setSavingPassword(false);

    if (!res.success) {
      setPasswordMsg({ ok: false, text: res.error || "Failed to update password." });
      return;
    }

    if (res.accessToken && res.user) {
      applySessionBundle({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
        user: res.user,
      });
    }

    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPasswordMsg({ ok: true, text: res.message || "Password updated cleanly." });
    void loadSessions();
  };

  const handleRevokeSession = async (sessionId: string) => {
    setSessionNotice(null);
    try {
      await revokeSessionApi(sessionId);
      setSessions((prev) => prev.filter((s) => s.sessionId !== sessionId));
      setSessionNotice("Device session revoked.");
      toast({
        title: "Session revoked",
        description: "The selected device has been signed out.",
        variant: "success",
      });
    } catch (err: any) {
      setSessionNotice(err?.message || "Failed to revoke session.");
    }
  };

  const handleRevokeOtherSessions = async () => {
    setSessionNotice(null);
    try {
      const res = await revokeOtherSessionsApi();
      setSessions((prev) => prev.filter((s) => s.isCurrent));
      const msg =
        res.revokedCount > 0
          ? `Revoked ${res.revokedCount} other session(s). This browser remains signed in.`
          : "No other active sessions found.";
      setSessionNotice(msg);
      toast({
        title: "Other sessions revoked",
        description: msg,
        variant: "success",
      });
    } catch (err: any) {
      setSessionNotice(err?.message || "Failed to revoke other sessions.");
    }
  };

  const handleSignOutAllDevices = async () => {
    setSessionNotice(null);
    try {
      await logoutAllDevicesApi();
      await logout(false);
    } catch (err: any) {
      setSessionNotice(err?.message || "Failed to sign out all devices.");
    }
  };

  const isDemoSandbox = user?.id === 2;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 7 Cols: Language, Display & Privacy Defaults */}
        <section className="lg:col-span-7 rounded-lg border border-border bg-surface p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border-subtle">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-delta-positive shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-text-primary font-sans">
                  Display, Language &amp; Privacy Defaults
                </h3>
                <p className="text-xs text-text-tertiary mt-0.5">
                  Configure interface language, density mode, and startup balance masking behavior.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={savingPrefs}
              onClick={handleSaveDisplayAndPrivacy}
              className="erp-btn-primary px-3 py-1.5 rounded text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              {savingPrefs ? "Saving..." : "Save Defaults"}
            </button>
          </div>

          {prefsMsg && (
            <div className="px-3 py-2 rounded border border-delta-positive/40 bg-[rgba(16,183,141,0.08)] text-xs text-delta-positive flex items-center gap-2">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{prefsMsg.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5 sm:col-span-2">
              <span className="text-text-secondary font-medium block">Appearance Theme</span>
              <ThemeSwitcher variant="segmented" />
            </div>

            <label className="space-y-1.5">
              <span className="text-text-secondary font-medium block">Interface Language</span>
              <select
                value={displayPrefs.defaultLanguage}
                onChange={(e) =>
                  setDisplayPrefs({
                    ...displayPrefs,
                    defaultLanguage: e.target.value as "en" | "id" | "zh",
                  })
                }
                className="w-full px-2.5 py-1.5 rounded bg-canvas border border-border text-text-primary"
              >
                <option value="en">English (EN)</option>
                <option value="id">Bahasa Indonesia (ID)</option>
                <option value="zh">简体中文 (ZH)</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-text-secondary font-medium block">Number Grouping Format</span>
              <select
                value={displayPrefs.numberFormat}
                onChange={(e) =>
                  setDisplayPrefs({
                    ...displayPrefs,
                    numberFormat: e.target.value as "id-ID" | "en-US",
                  })
                }
                className="w-full px-2.5 py-1.5 rounded bg-canvas border border-border text-text-primary"
              >
                <option value="id-ID">Indonesian (Rp 1.500.000)</option>
                <option value="en-US">International (Rp 1,500,000)</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-text-secondary font-medium block">Workspace Density</span>
              <select
                value={displayPrefs.uiDensity}
                onChange={(e) =>
                  setDisplayPrefs({
                    ...displayPrefs,
                    uiDensity: e.target.value as "COMMAND_COCKPIT" | "SIMPLE_CLARITY",
                  })
                }
                className="w-full px-2.5 py-1.5 rounded bg-canvas border border-border text-text-primary"
              >
                <option value="COMMAND_COCKPIT">Detailed ERP Tables</option>
                <option value="SIMPLE_CLARITY">Focused Clarity</option>
              </select>
            </label>

            <div className="space-y-2 pt-1">
              <span className="text-text-secondary font-medium block">Active Balance Mask</span>
              <button
                type="button"
                onClick={() => toggleMask()}
                className="erp-btn-secondary inline-flex items-center gap-2 px-3 py-1.5 rounded text-xs cursor-pointer"
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>
                  {isAmountsMasked
                    ? "Currently Masked (Click to Reveal)"
                    : "Currently Visible (Click to Mask)"}
                </span>
              </button>
            </div>
          </div>

          <div className="pt-2 border-t border-border-subtle space-y-2 text-xs">
            <label className="flex items-center gap-2 text-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={privacyPrefs.maskBalancesByDefault}
                onChange={(e) =>
                  setPrivacyPrefs({ ...privacyPrefs, maskBalancesByDefault: e.target.checked })
                }
              />
              <span>Mask currency amounts automatically when a new browser session opens</span>
            </label>
            <label className="flex items-center gap-2 text-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={displayPrefs.hidePriorityCodesInUi}
                onChange={(e) =>
                  setDisplayPrefs({ ...displayPrefs, hidePriorityCodesInUi: e.target.checked })
                }
              />
              <span>Use plain financial labels across cards and tables</span>
            </label>
            <label className="flex items-center gap-2 text-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={enableMultiWalletMirror}
                onChange={(e) => setEnableMultiWalletMirror(e.target.checked)}
              />
              <span>Show Multi-Wallet Balance Mirror in Savings &amp; Net Worth</span>
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label htmlFor="survival-floor-input" className="text-text-secondary">
                Minimum Daily Survival Floor (Post-Payday Playbook)
              </label>
              <input
                id="survival-floor-input"
                type="number"
                min={10000}
                step={5000}
                value={survivalDailyRp}
                onChange={(e) => setSurvivalDailyRp(Number(e.target.value) || 35000)}
                className="w-36 px-2.5 py-1 rounded bg-canvas border border-border font-mono tabular-nums text-xs text-text-primary"
              />
            </div>
          </div>
        </section>

        {/* Right 5 Cols: Account Password Change */}
        <section className="lg:col-span-5 rounded-lg border border-border bg-surface p-5 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-border-subtle">
            <KeyRound className="w-4 h-4 text-caution shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-text-primary font-sans">
                Account Security &amp; Password
              </h3>
              <p className="text-xs text-text-tertiary mt-0.5">
                {user?.email || "Active Account"}
              </p>
            </div>
          </div>

          {isDemoSandbox ? (
            <div className="p-3 rounded erp-callout-caution text-xs text-caution">
              Demo Sandbox password changes are disabled so evaluators can continue signing in cleanly.
            </div>
          ) : (
            <form onSubmit={handleChangePassword} className="space-y-3 text-xs">
              {passwordMsg && (
                <div
                  role={passwordMsg.ok ? "status" : "alert"}
                  className={`px-3 py-2 rounded border text-xs ${
                    passwordMsg.ok
                      ? "border-delta-positive/40 bg-[rgba(16,183,141,0.08)] text-delta-positive"
                      : "border-delta-negative/40 bg-[rgba(224,108,83,0.08)] text-delta-negative"
                  }`}
                >
                  {passwordMsg.text}
                </div>
              )}

              <div>
                <label
                  htmlFor="acct-current-password"
                  className="text-text-secondary font-medium block mb-1"
                >
                  Current Password
                </label>
                <div className="relative">
                  <input
                    id="acct-current-password"
                    name="current-password"
                    type={showCurrent ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full pl-2.5 pr-9 py-1.5 rounded bg-canvas border border-border text-text-primary font-mono"
                  />
                  <button
                    type="button"
                    aria-pressed={showCurrent}
                    aria-label={showCurrent ? "Hide current password" : "Show current password"}
                    onClick={() => setShowCurrent((p) => !p)}
                    className="absolute right-2 top-1.5 text-text-tertiary hover:text-text-primary p-0.5 cursor-pointer"
                  >
                    {showCurrent ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="acct-new-password"
                  className="text-text-secondary font-medium block mb-1"
                >
                  New Password
                </label>
                <div className="relative">
                  <input
                    id="acct-new-password"
                    name="new-password"
                    type={showNew ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    minLength={10}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full pl-2.5 pr-9 py-1.5 rounded bg-canvas border border-border text-text-primary font-mono"
                  />
                  <button
                    type="button"
                    aria-pressed={showNew}
                    aria-label={showNew ? "Hide new password" : "Show new password"}
                    onClick={() => setShowNew((p) => !p)}
                    className="absolute right-2 top-1.5 text-text-tertiary hover:text-text-primary p-0.5 cursor-pointer"
                  >
                    {showNew ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <p className="text-[11px] text-text-tertiary mt-1">
                  Minimum 10 characters with uppercase, lowercase, and a number.
                </p>
              </div>

              <div>
                <label
                  htmlFor="acct-confirm-password"
                  className="text-text-secondary font-medium block mb-1"
                >
                  Confirm New Password
                </label>
                <div className="relative">
                  <input
                    id="acct-confirm-password"
                    name="confirm-password"
                    type={showConfirm ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    minLength={10}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full pl-2.5 pr-9 py-1.5 rounded bg-canvas border border-border text-text-primary font-mono"
                  />
                  <button
                    type="button"
                    aria-pressed={showConfirm}
                    aria-label={showConfirm ? "Hide confirmation password" : "Show confirmation password"}
                    onClick={() => setShowConfirm((p) => !p)}
                    className="absolute right-2 top-1.5 text-text-tertiary hover:text-text-primary p-0.5 cursor-pointer"
                  >
                    {showConfirm ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingPassword}
                className="erp-btn-primary w-full py-2 rounded text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                {savingPassword ? "Updating Password..." : "Update Password"}
              </button>
            </form>
          )}
        </section>
      </div>

      {/* Active Sessions & Devices */}
      {!isDemoSandbox && (
        <section className="rounded-lg border border-border bg-surface p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border-subtle">
            <div className="flex items-center gap-2">
              <MonitorSmartphone className="w-4 h-4 text-text-secondary shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-text-primary font-sans">
                  {locale === "id"
                    ? "Sesi & Perangkat Aktif"
                    : locale === "zh"
                      ? "活跃会话与设备"
                      : "Active Sessions & Devices"}
                </h3>
                <p className="text-xs text-text-tertiary mt-0.5">
                  {locale === "id"
                    ? "Tinjau perangkat yang masuk. Sesi diam dicabut otomatis setelah 7 hari (maks 30 hari) dan dibersihkan otomatis."
                    : locale === "zh"
                      ? "查看已登录设备。闲置超过 7 天的会话将自动吊销（最长 30 天），过期记录自动清理。"
                      : "Review signed-in devices. Idle sessions auto-revoke after 7 days (30 days max lifetime) and expired records auto-purge."}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {sessions.some((s) => !s.isCurrent) && (
                <button
                  type="button"
                  onClick={handleRevokeOtherSessions}
                  className="erp-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs text-text-primary cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {locale === "id"
                      ? "Cabut Sesi Lain"
                      : locale === "zh"
                        ? "吊销其他会话"
                        : "Revoke Other Sessions"}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={handleSignOutAllDevices}
                className="erp-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs text-negative cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>
                  {locale === "id"
                    ? "Keluar Semua Perangkat"
                    : locale === "zh"
                      ? "全部设备登出"
                      : "Sign Out All Devices"}
                </span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-2 rounded border border-border-subtle bg-surface-subtle/50 text-[11px] font-sans text-text-secondary">
            <span>
              {locale === "id"
                ? "Token akses: 30 menit"
                : locale === "zh"
                  ? "访问令牌: 30 分钟"
                  : "Access token: 30m"}
            </span>
            <span className="text-text-disabled">/</span>
            <span>
              {locale === "id"
                ? "Auto-cabut jika diam: 7 hari"
                : locale === "zh"
                  ? "闲置自动吊销: 7 天"
                  : "Idle auto-revoke: 7d"}
            </span>
            <span className="text-text-disabled">/</span>
            <span>
              {locale === "id"
                ? "Masa berlaku maks: 30 hari"
                : locale === "zh"
                  ? "最长有效期: 30 天"
                  : "Max lifetime: 30d"}
            </span>
            <span className="text-text-disabled">/</span>
            <span>
              {locale === "id"
                ? "Hapus permanen kedaluwarsa: 7 hari"
                : locale === "zh"
                  ? "过期记录清理: 7 天"
                  : "Expired token purge: 7d"}
            </span>
          </div>

          {sessionNotice && (
            <div className="px-3 py-2 rounded border border-border bg-surface-subtle text-xs text-text-secondary">
              {sessionNotice}
            </div>
          )}

          {sessionsLoading ? (
            <div className="text-xs font-sans text-text-tertiary py-2">Loading sessions...</div>
          ) : sessions.length === 0 ? (
            <div className="text-xs text-text-tertiary py-2">
              {locale === "id"
                ? "Belum ada sesi aktif yang tercatat."
                : locale === "zh"
                  ? "暂无活跃会话记录。"
                  : "No active refresh-tracked sessions recorded yet."}
            </div>
          ) : (
            <div className="divide-y divide-border-subtle">
              {sessions.map((s) => {
                const autoRevokeDate = s.idleRevokeAt || s.expiresAt;
                return (
                  <div
                    key={s.sessionId}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 font-medium text-text-primary">
                        <span>{s.deviceName}</span>
                        <span className="px-1.5 py-0.5 rounded border border-border text-[10px] font-sans text-text-tertiary">
                          {s.platform}
                        </span>
                        {s.isCurrent && (
                          <span className="px-1.5 py-0.5 rounded border border-delta-positive/30 bg-[rgba(16,183,141,0.08)] text-[10px] font-sans text-delta-positive">
                            {locale === "id"
                              ? "Sesi Saat Ini"
                              : locale === "zh"
                                ? "当前会话"
                                : "Current Session"}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-text-tertiary mt-0.5">
                        IP: {s.clientIp || "Unknown"} · Last active{" "}
                        {new Date(s.lastUsedAt).toLocaleString()} · Auto-revoke{" "}
                        {new Date(autoRevokeDate).toLocaleDateString()}
                      </div>
                    </div>
                    {!s.isCurrent && (
                      <button
                        type="button"
                        onClick={() => handleRevokeSession(s.sessionId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border text-[11px] text-text-secondary hover:text-negative hover:border-negative/40 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Revoke</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Personal Data Portability (US Personal Finance ERP Standard) */}
      <section className="rounded-lg border border-border-subtle bg-surface p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h3 className="text-sm font-sans font-semibold text-text-primary">
            {locale === "id"
              ? "Portabilitas Data Pribadi (Ekspor JSON)"
              : locale === "zh"
                ? "个人财务数据导出 (JSON)"
                : "Personal Data Portability (Export JSON)"}
          </h3>
          <p className="text-xs font-sans text-text-tertiary leading-relaxed">
            {locale === "id"
              ? "Unduh salinan lengkap seluruh periode, transaksi, tagihan, target tabungan, dan log akun Anda kapan saja. Kunci API dan kredensial otomatis disamarkan."
              : locale === "zh"
                ? "随时下载您的完整账期、交易明细、账单与储蓄记录副本。所有 API 密钥与敏感凭据会自动脱敏。"
                : "Download a complete JSON copy of your snapshots, transactions, bills, savings goals, and account ledger anytime. Encrypted API keys and credentials are redacted automatically."}
          </p>
        </div>
        <button
          type="button"
          disabled={exportingData}
          onClick={() => void handleExportMyData()}
          className="erp-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-sans font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>
            {exportingData
              ? locale === "id"
                ? "Menyiapkan..."
                : locale === "zh"
                  ? "导出中..."
                  : "Exporting..."
              : locale === "id"
                ? "Unduh Data Saya (JSON)"
                : locale === "zh"
                  ? "导出我的账本 (JSON)"
                  : "Export My Data (JSON)"}
          </span>
        </button>
      </section>
    </div>
  );
}
