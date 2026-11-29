"use client";

import React, { useEffect, useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";

export interface ProgressiveSectionProps {
  title: string;
  summary?: React.ReactNode;
  actionLabel?: string;
  collapseLabel?: string;
  tone?: "default" | "caution" | "negative";
  defaultOpen?: boolean;
  variant?: "hairline" | "card";
  children: React.ReactNode;
}

/**
 * Progressive disclosure wrapper with interruptible CSS grid-row collapse/expand
 * and always-visible live summary so users scan metrics before expanding details.
 */
export function ProgressiveSection({
  title,
  summary,
  actionLabel,
  collapseLabel,
  tone = "default",
  defaultOpen = false,
  variant = "hairline",
  children,
}: ProgressiveSectionProps) {
  const { locale } = useLanguage();
  const [open, setOpen] = useState<boolean>(defaultOpen);
  const contentId = useId();

  useEffect(() => {
    if (defaultOpen) {
      setOpen(true);
    }
  }, [defaultOpen]);

  const resolvedAction =
    actionLabel ??
    (locale === "id"
      ? "Lihat detail"
      : locale === "zh"
        ? "查看详情"
        : "View details");

  const resolvedCollapse =
    collapseLabel ??
    (locale === "id" ? "Tutup" : locale === "zh" ? "收起" : "Hide");

  const outerClass =
    variant === "card"
      ? "rounded-xl erp-card overflow-hidden transition-colors"
      : "rounded-xl border border-border-subtle/80 bg-surface/55 hover:border-border transition-colors overflow-hidden";

  const triggerClass =
    variant === "card"
      ? "w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-surface-subtle/50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45"
      : "w-full px-4 py-3 flex items-center justify-between gap-4 text-left hover:bg-surface-subtle/45 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45";

  const bodyClass =
    variant === "card"
      ? "border-t border-border-subtle p-5 erp-disclosure-body"
      : "border-t border-border-subtle/70 px-4 pt-3.5 pb-4 erp-disclosure-body";

  return (
    <section className={outerClass}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen((prev) => !prev)}
        className={triggerClass}
      >
        <div className="min-w-0 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <span className="inline-flex items-center gap-2 text-xs sm:text-[13px] font-medium font-sans text-text-primary">
            <span
              aria-hidden="true"
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                tone === "negative"
                  ? "bg-negative"
                  : tone === "caution"
                    ? "bg-caution"
                    : open
                      ? "bg-accent"
                      : "bg-border-strong"
              }`}
            />
            <span>{title}</span>
          </span>
          {summary && (
            <span className="text-xs font-sans text-text-tertiary truncate max-w-full">
              {summary}
            </span>
          )}
        </div>

        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-border-subtle bg-surface-subtle/60 text-[11px] font-sans font-medium text-text-secondary shrink-0">
          <span>{open ? resolvedCollapse : resolvedAction}</span>
          <ChevronDown
            aria-hidden="true"
            className={`w-3.5 h-3.5 transition-transform duration-200 ${
              open ? "rotate-180" : "rotate-0"
            }`}
          />
        </span>
      </button>

      <div
        id={contentId}
        data-open={open ? "true" : "false"}
        aria-hidden={!open}
        className="erp-disclosure-grid"
      >
        <div className="erp-disclosure-inner">
          <div className={bodyClass}>{children}</div>
        </div>
      </div>
    </section>
  );
}
