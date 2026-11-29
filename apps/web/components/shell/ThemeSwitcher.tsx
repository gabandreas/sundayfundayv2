"use client";

import React from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { ThemeMode, useTheme } from "@/context/ThemeContext";
import { useLanguage } from "@/context/LanguageContext";

interface ThemeSwitcherProps {
  variant?: "compact" | "segmented";
  className?: string;
}

const LABELS: Record<"en" | "id" | "zh", Record<ThemeMode, string>> = {
  en: { light: "Light", dark: "Dark", system: "System" },
  id: { light: "Terang", dark: "Gelap", system: "Sistem" },
  zh: { light: "浅色", dark: "深色", system: "跟随系统" },
};

export function ThemeSwitcher({
  variant = "compact",
  className = "",
}: ThemeSwitcherProps) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const { locale } = useLanguage();
  const copy = LABELS[locale] ?? LABELS.en;

  if (variant === "segmented") {
    const options: Array<{ key: ThemeMode; label: string; icon: typeof Sun }> = [
      { key: "light", label: copy.light, icon: Sun },
      { key: "dark", label: copy.dark, icon: Moon },
      { key: "system", label: copy.system, icon: Monitor },
    ];

    return (
      <div
        role="radiogroup"
        aria-label="Theme preference"
        className={`inline-flex items-center p-0.5 rounded-lg bg-surface-subtle border border-border ${className}`}
      >
        {options.map(({ key, label, icon: Icon }) => {
          const active = theme === key;
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setTheme(key)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-sans font-medium transition-colors cursor-pointer ${
                active
                  ? "bg-surface text-text-primary border border-border shadow-xs"
                  : "text-text-secondary hover:text-text-primary border border-transparent"
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.7} aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label="Switch color theme"
      className={`inline-flex items-center h-8 p-0.5 rounded-lg bg-surface-subtle border border-border shrink-0 ${className}`}
    >
      <button
        type="button"
        data-compact="true"
        onClick={() => setTheme("light")}
        aria-label={copy.light}
        aria-pressed={resolvedTheme === "light"}
        title={`${copy.light}`}
        className={`inline-flex items-center justify-center w-7 h-7 rounded-md transition-colors cursor-pointer ${
          resolvedTheme === "light"
            ? "bg-surface text-text-primary shadow-xs"
            : "text-text-tertiary hover:text-text-primary"
        }`}
      >
        <Sun className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
      </button>
      <button
        type="button"
        data-compact="true"
        onClick={() => setTheme("dark")}
        aria-label={copy.dark}
        aria-pressed={resolvedTheme === "dark"}
        title={`${copy.dark}`}
        className={`inline-flex items-center justify-center w-7 h-7 rounded-md transition-colors cursor-pointer ${
          resolvedTheme === "dark"
            ? "bg-surface-active text-text-primary"
            : "text-text-tertiary hover:text-text-primary"
        }`}
      >
        <Moon className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
