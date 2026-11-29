"use client";

import React from "react";
import { useNavigation } from "@/context/NavigationContext";
import { useLanguage } from "@/context/LanguageContext";
import { BrandKineticLoader } from "@/components/primitives/BrandKineticLoader";

const ROUTE_LABEL_BY_PATH: Record<string, { EN: string; ID: string; ZH: string }> = {
  "/": { EN: "Overview", ID: "Ringkasan", ZH: "总览" },
  "/transactions": { EN: "Cashflow", ID: "Arus Kas", ZH: "收支明细" },
  "/payday-wizard": { EN: "Payday", ID: "Gajian", ZH: "发薪执行" },
  "/credit": { EN: "Bills & Credit", ID: "Tagihan & Kredit", ZH: "账单与信用" },
  "/plan": { EN: "Plan & Events", ID: "Rencana & Agenda", ZH: "预算规划" },
  "/allocations": { EN: "Plan & Events", ID: "Rencana & Agenda", ZH: "预算规划" },
  "/calendar": { EN: "Plan & Events", ID: "Rencana & Agenda", ZH: "预算规划" },
  "/wishlist": { EN: "Plan & Events", ID: "Rencana & Agenda", ZH: "预算规划" },
  "/savings": { EN: "Savings & Net Worth", ID: "Tabungan & Aset", ZH: "储蓄与净值" },
  "/reports": { EN: "Reports", ID: "Laporan", ZH: "财务报表" },
  "/audit": { EN: "Reports", ID: "Laporan", ZH: "财务报表" },
  "/preferences": { EN: "Preferences", ID: "Preferensi", ZH: "系统偏好" },
};

const ACTION_COPY: Record<"EN" | "ID" | "ZH", { prefix: string; fallback: string }> = {
  EN: { prefix: "Loading", fallback: "Switching view" },
  ID: { prefix: "Memuat", fallback: "Membuka halaman" },
  ZH: { prefix: "正在加载", fallback: "切换视图" },
};

/**
 * Right-pane-scoped transition loader synced with optimistic Sidebar selection.
 * Leaves the persistent Sidebar and top AppHeader stationary while giving smooth
 * branded feedback strictly inside the main content viewport.
 */
export function WorkspaceRouteOverlay() {
  const { isNavigating, pendingPath, pendingLabel } = useNavigation();
  const { language } = useLanguage();
  const lang: "EN" | "ID" | "ZH" = language === "ID" || language === "ZH" ? language : "EN";

  const mappedRoute = pendingPath ? ROUTE_LABEL_BY_PATH[pendingPath]?.[lang] : undefined;
  const resolvedLabel = mappedRoute ?? pendingLabel;
  const statusCopy = resolvedLabel
    ? `${ACTION_COPY[lang].prefix} ${resolvedLabel}`
    : ACTION_COPY[lang].fallback;

  return (
    <div
      data-testid="workspace-route-overlay"
      data-active={isNavigating ? "true" : "false"}
      aria-hidden={!isNavigating}
      className="erp-route-overlay print-hidden absolute inset-0 z-30 flex items-center justify-center bg-canvas/95"
    >
      <div className="erp-route-overlay-card px-6 py-5">
        <BrandKineticLoader variant="pane" label={statusCopy} active={isNavigating} />
      </div>
    </div>
  );
}
