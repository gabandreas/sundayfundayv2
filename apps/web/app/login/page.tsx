"use client";

import React, { useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { LanguageSwitcher } from "@/components/shell/LanguageSwitcher";
import { ThemeSwitcher } from "@/components/shell/ThemeSwitcher";
import { BrandMark } from "@/components/primitives/BrandMark";
import { BrandKineticLoader } from "@/components/primitives/BrandKineticLoader";
import {
  Lock,
  User,
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Clock,
  CheckCircle2,
  Loader2,
} from "lucide-react";

function LoginForm() {
  const { login, demoLogin } = useAuth();
  const { t } = useLanguage();
  const searchParams = useSearchParams();
  const isExpired = searchParams.get("expired") === "1";
  const isSignedOut = searchParams.get("signedOut") === "1";
  const isPasswordReset = searchParams.get("reset") === "1";
  const nextPath = searchParams.get("next");

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [requiresPin, setRequiresPin] = useState(false);
  const [detectedIp, setDetectedIp] = useState<string | null>(null);
  const [securityPin, setSecurityPin] = useState("");
  const [trustIp, setTrustIp] = useState(true);
  const [ipLabel, setIpLabel] = useState("");

  const [isLoading, setIsLoading] = useState(false);
  const [isDemoLoading, setIsDemoLoading] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading || isDemoLoading) return;
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const res = await login({
        username: username.trim(),
        password,
        securityPin: requiresPin ? securityPin.trim() : undefined,
        trustIp: requiresPin ? trustIp : undefined,
        ipLabel: requiresPin ? ipLabel.trim() || undefined : undefined,
        nextPath,
      });

      if (res.requiresPin) {
        setRequiresPin(true);
        setDetectedIp(res.detectedIp || null);
        setErrorMessage(
          res.message ||
            "Unrecognized network IP. Enter your 6-digit Security PIN to continue.",
        );
      } else {
        setIsTransitioning(true);
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Invalid username or password.");
      setIsTransitioning(false);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    if (isLoading || isDemoLoading) return;
    setIsDemoLoading(true);
    setErrorMessage(null);
    try {
      await demoLogin();
      setIsTransitioning(true);
    } catch (err: any) {
      setIsTransitioning(false);
      setErrorMessage(err.message || "Failed to launch Demo Sandbox.");
    } finally {
      setIsDemoLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-canvas text-text-primary relative">
      {isTransitioning && (
        <div
          data-testid="login-transition-loader"
          className="fixed inset-0 z-50 bg-canvas flex items-center justify-center erp-backdrop-enter"
        >
          <BrandKineticLoader variant="splash" />
        </div>
      )}
      {/* Left 52%: Calm Sign-In Workspace */}
      <div className="w-full lg:w-[52%] flex flex-col justify-between p-6 sm:p-10 lg:px-14 lg:py-10 bg-canvas">
        <div className="flex items-center justify-between gap-3">
          <BrandMark size={22} variant="lockup" interactive loading={isLoading || isTransitioning} />
          <div className="flex items-center gap-2">
            <ThemeSwitcher variant="compact" />
            <LanguageSwitcher compact />
          </div>
        </div>

        <div className="w-full max-w-[380px] mx-auto my-10 lg:my-0 space-y-6">
          <div className="space-y-1.5 erp-stagger-1">
            <h1 className="text-2xl sm:text-[28px] font-display font-semibold text-text-primary tracking-tight leading-tight">
              {requiresPin ? t("auth.pinTitle") : t("auth.signInTitle")}
            </h1>
            <p className="text-xs font-sans text-text-secondary">
              {requiresPin
                ? `IP: ${detectedIp || "Unknown"}`
                : t("auth.signInSubtitle")}
            </p>
          </div>

          {isPasswordReset && !errorMessage && (
            <div
              role="status"
              aria-live="polite"
              className="p-3 rounded-lg erp-callout-positive erp-section-reveal flex items-start gap-2.5 text-xs text-delta-positive"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-relaxed">{t("auth.resetSuccessNotice")}</div>
            </div>
          )}

          {isSignedOut && !errorMessage && !isPasswordReset && (
            <div
              role="status"
              aria-live="polite"
              className="p-3 rounded-lg border border-border bg-surface-subtle erp-section-reveal flex items-start gap-2.5 text-xs text-text-secondary"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-delta-positive" />
              <div className="leading-relaxed">{t("auth.signedOutNotice")}</div>
            </div>
          )}

          {isExpired && !errorMessage && !isSignedOut && !isPasswordReset && (
            <div
              role="status"
              aria-live="polite"
              className="p-3 rounded-lg erp-callout-caution erp-section-reveal flex items-start gap-2.5 text-xs text-caution"
            >
              <Clock className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-relaxed">{t("auth.sessionExpired")}</div>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              aria-live="assertive"
              className="p-3 rounded-lg border border-negative/30 bg-negative/10 erp-section-reveal flex items-start gap-2.5 text-xs text-negative"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-relaxed">{errorMessage}</div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 erp-stagger-2">
            {!requiresPin ? (
              <>
                <div>
                  <label
                    htmlFor="signin-username"
                    className="block text-xs font-medium text-text-secondary mb-1.5"
                  >
                    {t("auth.username")}
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 absolute left-3 top-2.5 text-text-tertiary pointer-events-none" />
                    <input
                      id="signin-username"
                      type="text"
                      name="username"
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      enterKeyHint="next"
                      autoFocus
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder={t("auth.usernamePlaceholder")}
                      className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-border bg-surface text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-border-strong font-sans"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="signin-password"
                      className="block text-xs font-medium text-text-secondary"
                    >
                      {t("auth.password")}
                    </label>
                    <Link
                      href="/forgot-password"
                      className="text-[11px] text-text-tertiary hover:text-text-primary transition-colors"
                    >
                      {t("auth.forgotPassword")}
                    </Link>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3 top-2.5 text-text-tertiary pointer-events-none" />
                    <input
                      id="signin-password"
                      type={showPassword ? "text" : "password"}
                      name="password"
                      autoComplete="current-password"
                      enterKeyHint="done"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t("auth.passwordPlaceholder")}
                      className="w-full pl-9 pr-10 py-2 text-xs rounded-lg border border-border bg-surface text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-border-strong font-sans"
                    />
                    <button
                      type="button"
                      aria-pressed={showPassword}
                      aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-2 text-text-tertiary hover:text-text-primary transition-colors p-0.5 cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="p-4 rounded-xl border border-border-strong bg-surface space-y-4">
                <div>
                  <label
                    htmlFor="signin-security-pin"
                    className="block text-xs font-medium text-text-primary mb-1.5"
                  >
                    {t("auth.securityPin")}
                  </label>
                  <input
                    id="signin-security-pin"
                    name="securityPin"
                    type="password"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    enterKeyHint="done"
                    maxLength={6}
                    pattern="\d{6}"
                    autoFocus
                    required
                    value={securityPin}
                    onChange={(e) => setSecurityPin(e.target.value.replace(/\D/g, ""))}
                    placeholder="••••••"
                    className="w-full px-3 py-2 text-center tracking-[0.5em] text-sm font-sans erp-tabular-currency rounded-lg border border-border bg-canvas text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-border-strong"
                  />
                  <p className="text-[11px] text-text-tertiary mt-1">
                    {t("auth.securityPinHint")}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="signin-device-label"
                    className="block text-xs font-medium text-text-secondary mb-1"
                  >
                    {t("auth.deviceLabel")}
                  </label>
                  <input
                    id="signin-device-label"
                    name="ipLabel"
                    type="text"
                    value={ipLabel}
                    onChange={(e) => setIpLabel(e.target.value)}
                    placeholder={t("auth.devicePlaceholder")}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-border bg-canvas text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-border-strong font-sans"
                  />
                </div>

                <label className="flex items-center gap-2 cursor-pointer text-xs text-text-secondary">
                  <input
                    type="checkbox"
                    checked={trustIp}
                    onChange={(e) => setTrustIp(e.target.checked)}
                    className="rounded border-border text-text-primary focus:ring-0"
                  />
                  <span>{t("auth.trustIp")}</span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setRequiresPin(false);
                    setSecurityPin("");
                    setErrorMessage(null);
                  }}
                  className="text-[11px] text-text-tertiary hover:text-text-secondary underline cursor-pointer"
                >
                  {t("auth.backToLogin")}
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading || isDemoLoading || (isTransitioning && !isDemoLoading)}
              className="w-full mt-2 py-2.5 px-4 rounded-lg font-medium text-xs erp-btn-primary flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              <span>
                {isTransitioning && !isDemoLoading
                  ? t("auth.transitioning")
                  : isLoading
                  ? t("auth.authenticating")
                  : requiresPin
                  ? t("auth.verifyPin")
                  : t("auth.signInBtn")}
              </span>
              {isLoading || (isTransitioning && !isDemoLoading) ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ArrowRight className="w-3.5 h-3.5" />
              )}
            </button>
          </form>

          <div className="pt-5 border-t border-border-subtle space-y-2.5 erp-stagger-3">
            <div className="text-[11px] font-sans text-text-tertiary text-center">
              {t("auth.demoEyebrow")}
            </div>
            <button
              type="button"
              onClick={handleDemoLogin}
              disabled={isLoading || isDemoLoading}
              className="w-full py-2 px-3 text-xs rounded-lg erp-btn-secondary flex items-center justify-center gap-1.5 font-sans font-medium cursor-pointer disabled:opacity-50"
            >
              <span>
                {isDemoLoading ? t("auth.transitioning") : `${t("auth.demoBtn")} \u2192`}
              </span>
              {isDemoLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] font-sans text-text-tertiary">
          <span>Sunday Funday · Encrypted personal ledger</span>
          <span>EN · ID · ZH</span>
        </div>
      </div>

      {/* Right 48%: Architectural Obsidian Studio Preview Surface */}
      <div className="hidden lg:flex lg:w-[48%] bg-[#0d0f13] border-l border-[#1c1f27] p-12 flex-col items-center justify-center">
        <div className="w-full max-w-[400px] space-y-5 erp-stagger-2">
          <div className="rounded-xl bg-[#12141a] border border-[#1c1f27] p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#8c929e]">Safe to spend today</span>
              <span className="inline-flex items-center gap-1.5 text-[#22c58b] font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-[#22c58b]" />
                Active
              </span>
            </div>

            <div>
              <div className="font-display text-4xl font-semibold text-[#f2f2ee] tracking-[-0.03em] erp-tabular-currency">
                Rp 68.500
              </div>
              <p className="text-xs text-[#8c929e] mt-1">
                Rp 1.370.000 remaining pool · 20 days left
              </p>
            </div>

            <div className="space-y-2">
              <svg viewBox="0 0 340 92" className="w-full h-24 overflow-visible" aria-hidden="true">
                <defs>
                  <linearGradient id="loginSplineGrad" x1="0" y1="0" x2="0" y2="92" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#22c58b" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#22c58b" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path
                  d="M 0 74 C 68 70, 120 22, 180 22 C 235 22, 285 44, 340 50 L 340 92 L 0 92 Z"
                  fill="url(#loginSplineGrad)"
                />
                <line
                  x1="180"
                  y1="22"
                  x2="180"
                  y2="92"
                  stroke="#5b616e"
                  strokeOpacity="0.4"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <path
                  d="M 0 74 C 68 70, 120 22, 180 22 C 235 22, 285 44, 340 50"
                  fill="none"
                  stroke="#22c58b"
                  strokeWidth="2"
                  strokeLinecap="round"
                  className="erp-spline-draw"
                />
                <circle cx="180" cy="22" r="4.5" fill="#12141a" stroke="#22c58b" strokeWidth="2" />
              </svg>
              <div className="flex items-center justify-between text-[11px] text-[#5b616e] erp-tabular-currency">
                <span>27 Nov</span>
                <span>12 Dec</span>
                <span>26 Dec</span>
              </div>
            </div>

            <div className="pt-4 border-t border-[#171a21] flex items-center justify-between text-xs">
              <div>
                <div className="text-[#5b616e]">Take-home inflow</div>
                <div className="text-[#f2f2ee] font-medium erp-tabular-currency mt-0.5">
                  Rp 9.376.925
                </div>
              </div>
              <div className="text-right">
                <div className="text-[#5b616e]">Next cycle</div>
                <div className="text-[#22c58b] font-medium mt-0.5">27 Dec 2026</div>
              </div>
            </div>
          </div>

          <p className="text-xs text-center text-[#8c929e] leading-relaxed">
            Deterministic payroll, debt horizon, and daily pacing in one ledger.
          </p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-screen w-full bg-canvas">
      <Suspense
        fallback={
          <div className="min-h-screen w-full bg-canvas flex items-center justify-center">
            <BrandKineticLoader variant="splash" />
          </div>
        }
      >
        <LoginForm />
      </Suspense>
    </div>
  );
}
