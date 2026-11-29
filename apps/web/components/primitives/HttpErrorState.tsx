"use client";

import React from "react";
import Link from "next/link";
import { RotateCcw, ArrowLeft, LogIn, ArrowUpRight } from "lucide-react";
import { BrandMark } from "@/components/primitives/BrandMark";
import { useLanguage } from "@/context/LanguageContext";

export type SupportedHttpStatusCode = 401 | 403 | 404 | 429 | 500 | 502 | 503;

interface LocalizedCopy {
  codeLabel: string;
  title: string;
  description: string;
}

interface ErrorCatalogEntry {
  accentClass: string;
  barClass: string;
  locales: Record<"en" | "id" | "zh", LocalizedCopy>;
}

const ERROR_CATALOG: Record<SupportedHttpStatusCode, ErrorCatalogEntry> = {
  401: {
    accentClass: "text-caution",
    barClass: "bg-caution",
    locales: {
      en: {
        codeLabel: "Session expired",
        title: "Authentication required",
        description: "Your session token has expired or is missing. Sign in again to resume ledger access.",
      },
      id: {
        codeLabel: "Sesi berakhir",
        title: "Perlu masuk ulang",
        description: "Sesi Anda telah berakhir atau tidak tersedia. Masuk kembali untuk melanjutkan ke akun.",
      },
      zh: {
        codeLabel: "会话已过期",
        title: "需要重新登录",
        description: "您的登录会话已失效或缺失，请重新登录以恢复账本访问。",
      },
    },
  },
  403: {
    accentClass: "text-urgency",
    barClass: "bg-urgency",
    locales: {
      en: {
        codeLabel: "Access restricted",
        title: "Permission required",
        description: "This route requires higher workspace privileges or a verified network Security PIN.",
      },
      id: {
        codeLabel: "Akses dibatasi",
        title: "Izin diperlukan",
        description: "Halaman ini memerlukan hak akses lebih tinggi atau verifikasi PIN keamanan jaringan.",
      },
      zh: {
        codeLabel: "访问受限",
        title: "权限不足",
        description: "此页面需要更高权限或通过可信网络 PIN 验证。",
      },
    },
  },
  404: {
    accentClass: "text-text-secondary",
    barClass: "bg-accent",
    locales: {
      en: {
        codeLabel: "Page not found",
        title: "Route does not exist",
        description: "The requested period, page, or resource is not available in this workspace.",
      },
      id: {
        codeLabel: "Halaman tidak ditemukan",
        title: "Rute tidak tersedia",
        description: "Periode, halaman, atau data yang Anda cari tidak ada di ruang kerja ini.",
      },
      zh: {
        codeLabel: "页面未找到",
        title: "路由不存在",
        description: "请求的账期、页面或资源在当前工作区中不存在。",
      },
    },
  },
  429: {
    accentClass: "text-caution",
    barClass: "bg-caution",
    locales: {
      en: {
        codeLabel: "Rate limit active",
        title: "Too many requests",
        description: "Request volume exceeded the safety threshold. Wait a short moment before retrying.",
      },
      id: {
        codeLabel: "Batas permintaan",
        title: "Terlalu banyak permintaan",
        description: "Frekuensi permintaan melewati batas aman. Tunggu sebentar sebelum mencoba lagi.",
      },
      zh: {
        codeLabel: "触发限流",
        title: "请求过于频繁",
        description: "请求频率已超出安全阈值，请稍等片刻后重试。",
      },
    },
  },
  500: {
    accentClass: "text-urgency",
    barClass: "bg-urgency",
    locales: {
      en: {
        codeLabel: "Application fault",
        title: "Something went wrong",
        description: "An internal error interrupted rendering. No financial balances were altered.",
      },
      id: {
        codeLabel: "Gangguan aplikasi",
        title: "Terjadi kesalahan sistem",
        description: "Gangguan internal menghentikan tampilan halaman. Saldo keuangan Anda tetap aman.",
      },
      zh: {
        codeLabel: "应用异常",
        title: "系统遇到问题",
        description: "内部异常中断了页面加载，您的账本余额未受任何修改。",
      },
    },
  },
  502: {
    accentClass: "text-urgency",
    barClass: "bg-urgency",
    locales: {
      en: {
        codeLabel: "Upstream unreachable",
        title: "API gateway unavailable",
        description: "The web interface could not reach the API service cleanly.",
      },
      id: {
        codeLabel: "Koneksi API terputus",
        title: "Server API tidak merespons",
        description: "Antarmuka web tidak mendapat respons valid dari layanan API.",
      },
      zh: {
        codeLabel: "网关异常",
        title: "API 服务无响应",
        description: "前端未能从 API 服务获得有效响应。",
      },
    },
  },
  503: {
    accentClass: "text-caution",
    barClass: "bg-caution",
    locales: {
      en: {
        codeLabel: "Service paused",
        title: "Temporarily unavailable",
        description: "The API service or database pool is warming up. Retry in a few seconds.",
      },
      id: {
        codeLabel: "Layanan sibuk",
        title: "Sementara tidak tersedia",
        description: "Layanan API atau database sedang bersiap. Coba muat ulang beberapa detik lagi.",
      },
      zh: {
        codeLabel: "服务暂停",
        title: "暂时不可用",
        description: "API 或数据库连接池正在恢复，请几秒后重试。",
      },
    },
  },
};

export function inferHttpStatusFromError(err?: Error & { digest?: string; statusCode?: number }): SupportedHttpStatusCode {
  if (!err) return 500;
  if (typeof err.statusCode === "number" && err.statusCode in ERROR_CATALOG) {
    return err.statusCode as SupportedHttpStatusCode;
  }
  const msg = (err.message || "").toLowerCase();
  if (msg.includes("401") || msg.includes("unauthorized") || msg.includes("session expired")) {
    return 401;
  }
  if (msg.includes("403") || msg.includes("forbidden") || msg.includes("access denied")) {
    return 403;
  }
  if (msg.includes("404") || msg.includes("not found")) {
    return 404;
  }
  if (msg.includes("429") || msg.includes("too many")) {
    return 429;
  }
  if (msg.includes("502") || msg.includes("bad gateway")) {
    return 502;
  }
  if (msg.includes("503") || msg.includes("unavailable") || msg.includes("p1001") || msg.includes("timeout")) {
    return 503;
  }
  return 500;
}

interface HttpErrorStateProps {
  statusCode: SupportedHttpStatusCode;
  detailMessage?: string;
  digest?: string;
  onRetry?: () => void;
}

const DOT_ROWS = [0, 1, 2, 3, 4];
const DOT_COLS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

export function HttpErrorState({
  statusCode,
  detailMessage,
  digest,
  onRetry,
}: HttpErrorStateProps) {
  const { locale } = useLanguage();
  const safeLoc = locale === "id" || locale === "zh" ? locale : "en";
  const entry = ERROR_CATALOG[statusCode] ?? ERROR_CATALOG[500];
  const copy = entry.locales[safeLoc];

  const ui =
    safeLoc === "id"
      ? {
          retry: "Coba Lagi",
          signIn: "Masuk Akun",
          home: "Kembali ke Ringkasan",
          quickJump: "Akses cepat halaman utama",
          overview: "Ringkasan",
          cashflow: "Arus Kas",
          credit: "Tagihan & Kredit",
          preferences: "Preferensi",
        }
      : safeLoc === "zh"
        ? {
            retry: "重试请求",
            signIn: "重新登录",
            home: "返回财务概览",
            quickJump: "常用工作区入口",
            overview: "财务概览",
            cashflow: "流水与对账",
            credit: "账单与信用",
            preferences: "偏好设置",
          }
        : {
            retry: "Retry Request",
            signIn: "Sign In",
            home: "Return to Overview",
            quickJump: "Quick workspace navigation",
            overview: "Overview",
            cashflow: "Cashflow & Ledger",
            credit: "Bills & Credit",
            preferences: "Preferences",
          };

  return (
    <div className="min-h-[82dvh] w-full flex items-center justify-center px-4 sm:px-6 py-12 bg-canvas text-text-primary">
      <div className="erp-section-reveal w-full max-w-lg rounded-xl border border-border-strong bg-surface overflow-hidden shadow-2xl">
        <div className={`h-0.5 w-full ${entry.barClass}`} />

        <div className="p-6 sm:p-7 space-y-6">
          <div className="flex items-center justify-between gap-3 border-b border-border-subtle pb-4">
            <BrandMark size={18} variant="lockup" />
            <span className={`text-xs font-sans font-medium ${entry.accentClass}`}>
              Status {statusCode} · {copy.codeLabel}
            </span>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="font-display text-5xl sm:text-6xl font-semibold tracking-tight tabular-nums leading-none text-text-primary">
                {statusCode}
              </div>
              <h1 className="text-base font-sans font-semibold text-text-primary pt-1">
                {copy.title}
              </h1>
            </div>

            <div
              aria-hidden="true"
              className="hidden sm:grid gap-[5px] shrink-0 opacity-75"
              style={{ gridTemplateColumns: `repeat(${DOT_COLS.length}, 6px)` }}
            >
              {DOT_ROWS.map((r) =>
                DOT_COLS.map((c) => {
                  const active = (r + c) % 3 === 0 || (statusCode === 404 && r === 2 && c >= 3 && c <= 6);
                  return (
                    <span
                      key={`${r}-${c}`}
                      className={`w-1.5 h-1.5 rounded-[1.5px] ${
                        active ? "bg-accent/55" : "bg-surface-subtle"
                      }`}
                    />
                  );
                }),
              )}
            </div>
          </div>

          <p className="text-xs font-sans text-text-secondary leading-relaxed">
            {copy.description}
          </p>

          {(detailMessage || digest) && (
            <div className="rounded-lg border border-border-subtle bg-surface-subtle p-3 space-y-1 text-[11px] text-text-tertiary">
              {detailMessage && (
                <div className="font-sans text-text-secondary break-words">{detailMessage}</div>
              )}
              {digest && <div className="font-mono">Trace Digest: {digest}</div>}
            </div>
          )}

          {statusCode === 404 && (
            <div className="pt-1 space-y-2">
              <div className="text-[11px] font-sans text-text-tertiary">{ui.quickJump}</div>
              <div className="grid grid-cols-2 gap-2 text-xs font-sans">
                {[
                  { href: "/", label: ui.overview },
                  { href: "/calendar", label: ui.cashflow },
                  { href: "/credit", label: ui.credit },
                  { href: "/preferences", label: ui.preferences },
                ].map((linkItem) => (
                  <Link
                    key={linkItem.href}
                    href={linkItem.href}
                    className="flex items-center justify-between px-3 py-2 rounded-lg border border-border-subtle bg-surface-subtle/60 hover:bg-surface-hover hover:border-border-strong text-text-secondary hover:text-text-primary transition-colors"
                  >
                    <span>{linkItem.label}</span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-text-tertiary" />
                  </Link>
                ))}
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-border-subtle flex flex-wrap items-center gap-2.5">
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="erp-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-sans font-medium cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{ui.retry}</span>
              </button>
            )}

            {statusCode === 401 ? (
              <Link
                href="/login"
                className="erp-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-sans font-medium"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{ui.signIn}</span>
              </Link>
            ) : (
              <Link
                href="/"
                className="erp-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-sans font-medium"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{ui.home}</span>
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
