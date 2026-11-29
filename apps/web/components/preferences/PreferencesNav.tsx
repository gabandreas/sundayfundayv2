"use client";

import React, { useRef } from "react";
import { PreferencesTabKey, handleTabListKeyDown } from "@/lib/tabs";
import { useLanguage } from "@/context/LanguageContext";

const PREFERENCES_TABS: Array<{
  id: PreferencesTabKey;
  labels: Record<"en" | "id" | "zh", string>;
}> = [
  {
    id: "formula",
    labels: {
      en: "Formula & Priority",
      id: "Formula & Prioritas",
      zh: "公式与优先级",
    },
  },
  {
    id: "instruments",
    labels: {
      en: "Methods & Accounts",
      id: "Metode & Rekening",
      zh: "支付方式与账户",
    },
  },
  {
    id: "templates",
    labels: {
      en: "Routine & Buckets",
      id: "Rutin & Pos Dana",
      zh: "常规账单与预算池",
    },
  },
  {
    id: "display",
    labels: {
      en: "Display, Account & AI",
      id: "Tampilan, Akun & AI",
      zh: "显示、账户与 AI",
    },
  },
  {
    id: "notifications",
    labels: {
      en: "Alerts & Email",
      id: "Pengingat & Email",
      zh: "提醒与邮件",
    },
  },
  {
    id: "backup",
    labels: {
      en: "Backup & Restore",
      id: "Cadangan & Pulihkan",
      zh: "备份与恢复",
    },
  },
];

interface PreferencesNavProps {
  currentTab: PreferencesTabKey;
  onSelectTab: (tab: PreferencesTabKey) => void;
  hideFormula?: boolean;
}

export function PreferencesNav({
  currentTab,
  onSelectTab,
  hideFormula = false,
}: PreferencesNavProps) {
  const { locale } = useLanguage();
  const safeLoc = locale === "id" || locale === "zh" ? locale : "en";
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const visibleTabs = hideFormula
    ? PREFERENCES_TABS.filter((tab) => tab.id !== "formula")
    : PREFERENCES_TABS;

  return (
    <div
      role="tablist"
      aria-label={
        safeLoc === "id"
          ? "Bagian pengaturan"
          : safeLoc === "zh"
            ? "设置分类"
            : "Configuration sections"
      }
      className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-border"
    >
      {visibleTabs.map((tab, idx) => {
        const isActive = currentTab === tab.id;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            id={`preferences-tab-${tab.id}`}
            role="tab"
            type="button"
            aria-selected={isActive}
            aria-controls={`preferences-panel-${tab.id}`}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onSelectTab(tab.id)}
            onKeyDown={(e) =>
              handleTabListKeyDown(
                e,
                visibleTabs.map((t) => t.id),
                idx,
                onSelectTab,
                tabRefs,
              )
            }
            className={`pb-3 text-xs font-medium font-sans transition-colors border-b-2 -mb-px whitespace-nowrap cursor-pointer ${
              isActive
                ? "border-accent text-text-primary"
                : "border-transparent text-text-tertiary hover:text-text-secondary"
            }`}
          >
            {tab.labels[safeLoc]}
          </button>
        );
      })}
    </div>
  );
}
