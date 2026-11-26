"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Wallet, Plus, ReceiptText, Menu } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { usePeriod } from "@/context/PeriodContext";

interface MobileBottomNavProps {
  onOpenMenu: () => void;
}

export function MobileBottomNav({ onOpenMenu }: MobileBottomNavProps) {
  const pathname = usePathname();
  const { month, year } = usePeriod();
  const { locale } = useLanguage();

  const labels =
    locale === "id"
      ? {
          overview: "Ringkasan",
          cashflow: "Kas",
          quickAdd: "Catat Cepat",
          bills: "Tagihan",
          menu: "Menu",
        }
      : locale === "zh"
        ? {
            overview: "总览",
            cashflow: "现金流",
            quickAdd: "快速记账",
            bills: "账单",
            menu: "菜单",
          }
        : {
            overview: "Overview",
            cashflow: "Cashflow",
            quickAdd: "Quick Add",
            bills: "Bills",
            menu: "Menu",
          };

  const withPeriod = (href: string) => `${href}?month=${month}&year=${year}`;

  const itemClass = (active: boolean) =>
    `flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-sans font-medium transition-colors min-h-[44px] ${
      active ? "text-accent" : "text-text-secondary hover:text-text-primary"
    }`;

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="print-hidden lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-border-subtle bg-canvas erp-mobile-bottom-nav flex items-center justify-around px-2"
    >
      <Link href={withPeriod("/")} className={itemClass(pathname === "/")}>
        <LayoutDashboard className="w-4 h-4 shrink-0" />
        <span className="truncate">{labels.overview}</span>
      </Link>

      <Link href={withPeriod("/calendar")} className={itemClass(pathname.startsWith("/calendar"))}>
        <Wallet className="w-4 h-4 shrink-0" />
        <span className="truncate">{labels.cashflow}</span>
      </Link>

      <button
        type="button"
        onClick={() => window.dispatchEvent(new Event("erp:quick-add-open"))}
        className="mx-1 -mt-3 inline-flex items-center justify-center w-11 h-11 rounded-full bg-accent text-canvas shadow-md cursor-pointer hover:opacity-90 transition-opacity shrink-0"
        title={labels.quickAdd}
        aria-label={labels.quickAdd}
      >
        <Plus className="w-5 h-5" />
      </button>

      <Link href={withPeriod("/credit")} className={itemClass(pathname.startsWith("/credit"))}>
        <ReceiptText className="w-4 h-4 shrink-0" />
        <span className="truncate">{labels.bills}</span>
      </Link>

      <button
        type="button"
        onClick={onOpenMenu}
        className={itemClass(false)}
        aria-label={labels.menu}
      >
        <Menu className="w-4 h-4 shrink-0" />
        <span className="truncate">{labels.menu}</span>
      </button>
    </nav>
  );
}
