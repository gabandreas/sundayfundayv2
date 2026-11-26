"use client";

import React from "react";
import { usePerspective } from "@/context/PerspectiveContext";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { formatRupiah } from "@/lib/utils";
import { useLanguage } from "@/context/LanguageContext";

export function MultiWalletMirrorCard() {
  const { studioConfig } = usePerspective();
  const { isAmountsMasked } = usePrivacyMask();
  const maskRp = (n: number) => formatRupiah(n, isAmountsMasked);
  const { locale } = useLanguage();

  if (!studioConfig?.enableMultiWalletMirror) {
    return null;
  }

  const accounts = studioConfig.assetAccountsTable ?? [];
  const totalBalance = accounts.reduce((s, a) => s + Math.round(Number(a.balanceRp) || 0), 0);

  const title =
    locale === "id"
      ? "Cermin Saldo Multi-Rekening"
      : locale === "zh"
        ? "多账户余额镜像"
        : "Multi-Wallet Balance Mirror";

  return (
    <section className="rounded-lg border border-border bg-surface p-5 space-y-3">
      <div className="flex items-center justify-between border-b border-border-subtle pb-2.5">
        <h3 className="text-sm font-sans font-semibold text-text-primary">{title}</h3>
        <span className="font-mono tabular-nums text-sm font-semibold text-text-primary">
          {maskRp(totalBalance)}
        </span>
      </div>

      {accounts.length === 0 ? (
        <p className="text-xs font-sans text-text-tertiary">
          No active bank accounts configured under Preferences.
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-sans">
          {accounts.map((acc) => (
            <div
              key={acc.id}
              className="rounded-md border border-border-subtle bg-surface-subtle/30 p-3 flex flex-col justify-between gap-1"
            >
              <div className="font-medium text-text-primary truncate">{acc.name}</div>
              <div className="text-[11px] text-text-tertiary">{acc.institution || acc.accountType}</div>
              <div className="font-mono tabular-nums text-sm font-semibold text-text-primary pt-1">
                {maskRp(acc.balanceRp)}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
