"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Send, X, ArrowUpRight, RotateCcw, Copy, Check } from "lucide-react";
import { MarqueeRobotAvatar } from "@/components/primitives/MarqueeRobotAvatar";
import {
  MarqueeChatResponse,
  MarqueeStreamStatusEvent,
  MarqueeUiContextResponse,
  fetchMarqueeUiContext,
  sendMarqueeChat,
  sendMarqueeChatStream,
  updateMarqueeConfig,
} from "@/lib/api";
import { usePeriod } from "@/context/PeriodContext";
import { useLanguage } from "@/context/LanguageContext";
import { useToast } from "@/context/ToastContext";
import { MarqueeResponseCards, MarqueeTypingBubble } from "./MarqueeResponseCards";

interface MarqueeCoPilotDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  text: string;
  response?: MarqueeChatResponse;
}

const FALLBACK_PROMPTS = [
  "Safe to spend today?",
  "Log coffee 45k cash",
  "Run 12-month cashflow stress test",
  "Review upcoming bills this month",
  "Check my savings progress & goals",
  "Search recent spending history",
];

const ROUTE_DISPLAY_LABELS: Record<string, Record<"en" | "id" | "zh", string>> = {
  "/": { en: "Overview", id: "Ringkasan", zh: "总览" },
  "/calendar": { en: "Cashflow & Ledger", id: "Arus Kas & Buku Besar", zh: "现金流与账本" },
  "/payroll": { en: "Income & Payday", id: "Pemasukan & Gajian", zh: "收入与发薪" },
  "/credit": { en: "Bills & Credit", id: "Tagihan & Kredit", zh: "账单与信用" },
  "/allocations": { en: "Plan & Events", id: "Anggaran & Acara", zh: "预算与活动" },
  "/savings": { en: "Savings & Net Worth", id: "Tabungan & Aset", zh: "储蓄与净资产" },
  "/reports": { en: "Reports & Insights", id: "Laporan & Pajak", zh: "报表与税务" },
  "/preferences": { en: "Preferences", id: "Preferensi", zh: "偏好设置" },
  "/admin": { en: "Platform Admin", id: "Admin Platform", zh: "平台管理" },
  "/marquee": { en: "Marquee Workspace", id: "Ruang Marquee", zh: "Marquee 工作台" },
};

function isPointInsideRect(x: number, y: number, rect: DOMRect): boolean {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

export function MarqueeCoPilotDrawer({ isOpen, onClose }: MarqueeCoPilotDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pointerDownInsideRef = useRef<boolean>(true);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeSubTab = searchParams?.get("sub") ?? null;

  const { month, year, refreshPeriod } = usePeriod();
  const { locale } = useLanguage();
  const { toast } = useToast();

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [liveStatus, setLiveStatus] = useState<MarqueeStreamStatusEvent | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [confirmedPulse, setConfirmedPulse] = useState(false);
  const [contextData, setContextData] = useState<MarqueeUiContextResponse | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activatingCloud, setActivatingCloud] = useState(false);

  const handleEnableCloudAi = async () => {
    if (activatingCloud) return;
    setActivatingCloud(true);
    try {
      const updated = await updateMarqueeConfig({ provider: "AUTO" });
      if (updated) {
        const refreshed = await fetchMarqueeUiContext(month, year, locale);
        if (refreshed) setContextData(refreshed);
        toast({
          title:
            locale === "id"
              ? "Cloud AI diaktifkan"
              : locale === "zh"
                ? "已启用云端 AI"
                : "Cloud AI enabled",
          description:
            locale === "id"
              ? "Marquee kini menggunakan penalaran penuh dan obrolan alami."
              : locale === "zh"
                ? "Marquee 现已开启完整对话与深度财务分析。"
                : "Marquee is now using full conversational reasoning and strategic analysis.",
          variant: "success",
        });
      }
    } finally {
      setActivatingCloud(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    void fetchMarqueeUiContext(month, year, locale).then((ctx) => {
      if (active && ctx) setContextData(ctx);
    });
    return () => {
      active = false;
    };
  }, [isOpen, month, year, locale]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (isOpen && !dlg.open) {
      dlg.showModal();
      setTimeout(() => inputRef.current?.focus(), 20);
    } else if (!isOpen && dlg.open) {
      dlg.close();
    }
  }, [isOpen]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, sending]);

  const handleSubmit = async (promptText?: string) => {
    const msg = (promptText ?? input).trim();
    if (!msg || sending) return;

    const userItem: ChatMessageItem = {
      id: `u-${Date.now()}`,
      role: "user",
      text: msg,
    };
    setMessages((prev) => [...prev, userItem]);
    if (!promptText) setInput("");
    setSending(true);
    setLiveStatus({
      type: "status",
      phase: "THINKING",
      label: locale === "id" ? "Sedang berpikir..." : locale === "zh" ? "正在思考..." : "Thinking...",
      detail: locale === "id" ? "Membaca permintaan & konteks siklus" : locale === "zh" ? "正在解析指令与当前账期" : "Reading prompt & active cycle",
      timestamp: new Date().toISOString(),
    });

    try {
      const historySnapshot = messages
        .slice(-8)
        .map((m) => ({ role: m.role, text: m.text }));
      const res = await sendMarqueeChatStream(
        {
          message: msg,
          month,
          year,
          locale,
          activeRoute: pathname || "/",
          activeSubTab,
          history: historySnapshot,
        },
        (statusEv) => {
          setLiveStatus(statusEv);
        },
      );
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: res?.summary || "Unable to evaluate query right now.",
          response: res ?? undefined,
        },
      ]);
    } finally {
      setSending(false);
      setLiveStatus(null);
    }
  };

  const handleConfirmPending = async (msgId: string, res: MarqueeChatResponse) => {
    if (!res.pendingAction) return;
    setConfirmingId(msgId);
    try {
      const committed = await sendMarqueeChat({
        message: res.summary,
        confirm: true,
        pendingAction: res.pendingAction,
        month,
        year,
        locale,
        activeRoute: pathname || "/",
        activeSubTab,
      });
      if (committed) {
        setMessages((prev) => [
          ...prev,
          {
            id: `c-${Date.now()}`,
            role: "assistant",
            text: committed.summary,
            response: committed,
          },
        ]);
        refreshPeriod();
        setConfirmedPulse(true);
        setTimeout(() => setConfirmedPulse(false), 2200);
        toast({
          title: "Ledger updated",
          description: committed.summary,
          variant: "success",
        });
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("erp:data-mutated"));
        }
      }
    } finally {
      setConfirmingId(null);
    }
  };

  const handleCancelPending = (msgId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.response
          ? {
              ...m,
              response: {
                ...m.response,
                pendingAction: undefined,
                summary: `${m.response.summary} (Cancelled before write)`,
              },
            }
          : m,
      ),
    );
  };

  const robotState = confirmedPulse
    ? "confirmed"
    : confirmingId || liveStatus?.phase === "ANALYZING"
      ? "analyzing"
      : sending
        ? "thinking"
        : "idle";

  const quickPrompts = contextData?.suggestedPrompts?.length
    ? contextData.suggestedPrompts
    : FALLBACK_PROMPTS;
  const activeReminders =
    messages[messages.length - 1]?.response?.proactiveReminders ??
    (contextData?.proactiveReminders?.length
      ? contextData.proactiveReminders
      : [
          {
            id: "digest-pace",
            tone: "positive" as const,
            text: `Check ${String(month).padStart(2, "0")}/${year} daily safe-to-spend & remaining living cash`,
            prompt: "Safe to spend today?",
          },
          {
            id: "digest-due",
            tone: "default" as const,
            text: "Review upcoming bills this cycle",
            prompt: "Review upcoming bills this month",
          },
          {
            id: "digest-stress",
            tone: "caution" as const,
            text: "Run 12-month cashflow stress test",
            prompt: "Run 12-month cashflow stress test",
          },
        ]);

  const periodTag = `${String(month).padStart(2, "0")}/${year}`;
  const routeLabel =
    ROUTE_DISPLAY_LABELS[pathname || "/"]?.[locale] ??
    ROUTE_DISPLAY_LABELS["/"][locale];
  const handleCopyReply = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // Clipboard blocked in non-HTTPS context
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="marquee-drawer shadow-2xl"
      aria-labelledby="marquee-drawer-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        const rect = dialogRef.current?.getBoundingClientRect();
        if (!rect) return;
        pointerDownInsideRef.current = isPointInsideRect(e.clientX, e.clientY, rect);
      }}
      onPointerUp={(e) => {
        if (pointerDownInsideRef.current) return;
        const rect = dialogRef.current?.getBoundingClientRect();
        if (!rect) return;
        if (!isPointInsideRect(e.clientX, e.clientY, rect)) {
          onClose();
        }
      }}
    >
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-border flex items-center justify-between gap-2 shrink-0 bg-canvas">
        <div className="flex items-center gap-2.5 min-w-0">
          <MarqueeRobotAvatar state={robotState} size={26} />
          <div className="min-w-0">
            <h2
              id="marquee-drawer-title"
              className="text-xs font-sans font-semibold text-text-primary truncate flex items-center gap-2"
            >
              <span>
                {locale === "id"
                  ? "Marquee Asisten Keuangan"
                  : locale === "zh"
                    ? "Marquee 财务助手"
                    : "Marquee Financial Co-Pilot"}
              </span>
            </h2>
            <div className="text-[11px] font-sans text-text-tertiary truncate flex items-center gap-1.5 mt-0.5">
              <span className="font-mono tabular-nums">{periodTag}</span>
              <span>·</span>
              <span className="truncate">{routeLabel}</span>
              {contextData?.cloudAiActive ? (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-delta-positive font-medium shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-delta-positive" aria-hidden="true" />
                    {locale === "id" ? "AI Cloud" : locale === "zh" ? "云端 AI" : "Cloud AI"}
                  </span>
                </>
              ) : contextData?.hasAnyCloudKey ? (
                <>
                  <span>·</span>
                  <button
                    type="button"
                    data-compact="true"
                    disabled={activatingCloud}
                    onClick={() => void handleEnableCloudAi()}
                    className="inline-flex items-center gap-1 text-delta-positive hover:underline font-medium shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {activatingCloud
                      ? locale === "id"
                        ? "Mengaktifkan..."
                        : locale === "zh"
                          ? "启用中..."
                          : "Enabling..."
                      : locale === "id"
                        ? "Aktifkan AI Cloud"
                        : locale === "zh"
                          ? "启用云端 AI"
                          : "Enable Cloud AI"}
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {messages.length > 0 && (
            <button
              type="button"
              data-compact="true"
              onClick={() => setMessages([])}
              aria-label={locale === "id" ? "Bersihkan chat" : locale === "zh" ? "清空对话" : "Clear conversation"}
              title={locale === "id" ? "Bersihkan chat" : locale === "zh" ? "清空对话" : "Clear conversation"}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border text-[11px] font-sans text-text-secondary hover:text-text-primary cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{locale === "id" ? "Reset" : locale === "zh" ? "清空" : "Clear"}</span>
            </button>
          )}
          <Link
            href="/marquee"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border text-[11px] font-sans text-text-secondary hover:text-text-primary"
          >
            <span>{locale === "id" ? "Layar Penuh" : locale === "zh" ? "全屏" : "Expand"}</span>
            <ArrowUpRight className="w-3 h-3" />
          </Link>
          <button
            type="button"
            data-compact="true"
            onClick={onClose}
            aria-label="Close Marquee drawer"
            className="p-1.5 rounded text-text-tertiary hover:text-text-primary hover:bg-surface-hover cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-surface">
        {/* Proactive Paycycle Digest Strip */}
        <div className="rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 space-y-2 shadow-[var(--erp-card-shadow)]">
          <div className="flex items-center justify-between text-[11px] font-sans text-text-tertiary">
            <span>
              {locale === "id"
                ? "Ringkasan Siklus"
                : locale === "zh"
                  ? "本期速览"
                  : "Cycle Digest"}{" "}
              · <span className="font-mono tabular-nums">{periodTag}</span>
            </span>
            <span className="font-mono text-[10px]">Alt+M</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {activeReminders.map((rem) => (
              <button
                key={rem.id}
                type="button"
                data-compact="true"
                onClick={() => void handleSubmit(rem.prompt)}
                className={`text-left px-2.5 py-1 rounded-md text-[11px] font-sans transition-colors cursor-pointer ${
                  rem.tone === "caution"
                    ? "erp-callout-caution text-caution"
                    : rem.tone === "positive"
                      ? "erp-callout-positive text-delta-positive"
                      : "border border-border bg-surface text-text-secondary hover:text-text-primary"
                }`}
              >
                {rem.text}
              </button>
            ))}
          </div>
        </div>

        {messages.length === 0 ? (
          <div className="space-y-3">
            <div className="border-b border-border-subtle pb-3 text-xs font-sans text-text-secondary space-y-1">
              <div className="font-semibold text-text-primary">
                {locale === "id"
                  ? `Asisten keuangan aktif untuk ${periodTag}`
                  : locale === "zh"
                    ? `${periodTag} 实时账本助手`
                    : `Live ledger assistant for ${periodTag}`}
              </div>
              <p className="text-[11px] text-text-tertiary leading-relaxed">
                {locale === "id"
                  ? "Diskusikan prioritas cicilan, strategi tabungan & THR, catat pengeluaran cepat, cek tagihan jatuh tempo, atau ngobrol santai."
                  : locale === "zh"
                    ? "可随时讨论还款优先级、储蓄与奖金时机、快速记账、查看待付账单，或自由对话。"
                    : "Ask payoff order or savings & bonus timing, log expenses in plain text, check upcoming bills, or chat naturally."}
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-sans font-medium text-text-tertiary">
                {locale === "id"
                  ? "Contoh pertanyaan"
                  : locale === "zh"
                    ? "快捷指令"
                    : "Suggested prompts"}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {quickPrompts.map((q) => (
                  <button
                    key={q}
                    type="button"
                    data-compact="true"
                    onClick={() => void handleSubmit(q)}
                    className="px-2.5 py-1.5 rounded-md border border-border bg-canvas hover:bg-surface-hover text-xs font-sans text-text-secondary hover:text-text-primary transition-colors cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <>
            {messages.map((item) => (
              <div
                key={item.id}
                className={`marquee-msg-enter rounded-xl px-3.5 py-2.5 space-y-2 ${
                  item.role === "user"
                    ? "border border-border bg-surface-elevated ml-8"
                    : "border border-border-subtle bg-canvas mr-2 shadow-[var(--erp-card-shadow)]"
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-sans font-medium text-text-tertiary">
                  <span className="inline-flex items-center gap-1.5">
                    {item.role === "assistant" && (
                      <MarqueeRobotAvatar state="idle" size={16} />
                    )}
                    <span>
                      {item.role === "user"
                        ? locale === "id"
                          ? "Anda"
                          : locale === "zh"
                            ? "你"
                            : "You"
                        : "Marquee"}
                    </span>
                  </span>
                  <div className="flex items-center gap-2">
                    {item.role === "assistant" && (
                      <button
                        type="button"
                        data-compact="true"
                        onClick={() => void handleCopyReply(item.id, item.response?.summary || item.text)}
                        aria-label="Copy reply"
                        className="text-text-tertiary hover:text-text-primary transition-colors cursor-pointer"
                      >
                        {copiedId === item.id ? (
                          <Check className="w-3 h-3 text-delta-positive" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    )}
                    {item.response?.hydratedContext?.periodTag && (
                      <span className="font-mono tabular-nums text-[10px] text-text-tertiary/80">
                        {item.response.hydratedContext.periodTag}
                      </span>
                    )}
                  </div>
                </div>
                {item.response ? (
                  <MarqueeResponseCards
                    response={item.response}
                    busyConfirm={confirmingId === item.id}
                    onConfirm={(r) => void handleConfirmPending(item.id, r)}
                    onCancelPending={() => handleCancelPending(item.id)}
                  />
                ) : (
                  <div className="text-xs font-sans text-text-primary">{item.text}</div>
                )}
              </div>
            ))}
            {sending && (
              <MarqueeTypingBubble status={liveStatus} robotState={robotState} />
            )}
          </>
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Composer Footer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
        className="p-3 border-t border-border bg-canvas flex items-center gap-2 shrink-0"
      >
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            locale === "id"
              ? "Tanya atau catat pengeluaran (mis. kopi 35rb)..."
              : locale === "zh"
                ? "询问或快速记账（如 咖啡 35k）..."
                : "Ask or log an expense (e.g. coffee 45k)..."
          }
          className="flex-1 bg-surface border border-border rounded px-3 py-2 text-xs font-sans text-text-primary placeholder:text-text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/45 focus:border-border-strong"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          aria-label="Send to Marquee"
          className="px-3 py-2 rounded erp-btn-primary hover:opacity-90 disabled:opacity-40 cursor-pointer inline-flex items-center gap-1.5 text-xs font-sans font-medium"
        >
          <Send className="w-3.5 h-3.5" />
          <span>
            {sending
              ? "..."
              : locale === "id"
                ? "Kirim"
                : locale === "zh"
                  ? "发送"
                  : "Send"}
          </span>
        </button>
      </form>
    </dialog>
  );
}
