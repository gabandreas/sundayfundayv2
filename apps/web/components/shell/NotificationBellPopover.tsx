"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  Check,
  CheckCheck,
  Clock,
  ExternalLink,
  Loader2,
  RefreshCw,
  X,
} from "lucide-react";
import {
  ErpNotificationActionType,
  ErpNotificationItem,
  executeNotificationAction,
  fetchNotifications,
  getNotificationsAuthHeaders,
  getNotificationsStreamEndpoint,
  markAllNotificationsRead,
  markNotificationRead,
  syncNotifications,
} from "@/lib/api";
import { useLanguage } from "@/context/LanguageContext";
import { usePrivacyMask } from "@/context/PrivacyMaskContext";
import { useToast } from "@/context/ToastContext";
import { formatRupiah } from "@/lib/utils";

const BROADCAST_CHANNEL_NAME = "sunday-funday-notifications";

export function NotificationBellPopover() {
  const router = useRouter();
  const { locale, t } = useLanguage();
  const { isAmountsMasked } = usePrivacyMask();
  const { toast } = useToast();

  const [isOpen, setIsOpen] = useState(false);
  const [filterTab, setFilterTab] = useState<"UNREAD" | "ALL">("UNREAD");
  const [items, setItems] = useState<ErpNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [urgentCount, setUrgentCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);

  const loadList = useCallback(async (tabMode: "UNREAD" | "ALL" = filterTab) => {
    setLoading(true);
    const res = await fetchNotifications(tabMode, 40);
    setLoading(false);
    if (res) {
      setItems(res.items);
      setUnreadCount(res.unreadCount);
      setUrgentCount(res.urgentCount);
    }
  }, [filterTab]);

  const broadcastSync = useCallback(() => {
    try {
      channelRef.current?.postMessage({ type: "REFRESH_NOTIFICATIONS" });
    } catch {
      // Ignore BroadcastChannel errors
    }
  }, []);

  useEffect(() => {
    loadList(filterTab);
  }, [filterTab, loadList]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if ("BroadcastChannel" in window) {
      const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      ch.onmessage = (ev) => {
        if (ev?.data?.type === "REFRESH_NOTIFICATIONS") {
          loadList(filterTab);
        }
      };
      channelRef.current = ch;
    }

    const onMutated = () => loadList(filterTab);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        loadList(filterTab);
      }
    };
    window.addEventListener("erp:data-mutated", onMutated);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.removeEventListener("erp:data-mutated", onMutated);
      document.removeEventListener("visibilitychange", onVisibility);
      channelRef.current?.close();
      channelRef.current = null;
    };
  }, [filterTab, loadList]);

  // Authenticated SSE stream via streaming fetch() (never puts JWT in URL query params)
  useEffect(() => {
    let aborted = false;
    let controller: AbortController | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let retryDelayMs = 2000;

    const connectStream = async () => {
      if (aborted) return;
      controller = new AbortController();
      try {
        const headers = await getNotificationsAuthHeaders();
        if (!headers.Authorization) {
          return;
        }
        const res = await fetch(getNotificationsStreamEndpoint(), {
          headers,
          signal: controller.signal,
          cache: "no-store",
        });
        if (!res.ok || !res.body) {
          throw new Error(`SSE status ${res.status}`);
        }
        setLiveConnected(true);
        retryDelayMs = 2000;

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (!aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";
          for (const frame of frames) {
            if (!frame.trim() || frame.startsWith(":")) continue;
            if (frame.includes("event: notification")) {
              loadList(filterTab);
            }
          }
        }
      } catch {
        setLiveConnected(false);
        if (!aborted) {
          reconnectTimer = setTimeout(connectStream, retryDelayMs);
          retryDelayMs = Math.min(30000, retryDelayMs * 2);
        }
      }
    };

    connectStream();

    return () => {
      aborted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      controller?.abort();
    };
  }, [filterTab, loadList]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [isOpen]);

  const handleManualSync = async () => {
    if (syncing) return;
    setSyncing(true);
    await syncNotifications({ includeWeeklyDigest: false });
    await loadList(filterTab);
    broadcastSync();
    setSyncing(false);
  };

  const handleMarkAllRead = async () => {
    const ok = await markAllNotificationsRead();
    if (ok) {
      await loadList(filterTab);
      broadcastSync();
    }
  };

  const handleAction = async (
    item: ErpNotificationItem,
    action: ErpNotificationActionType
  ) => {
    if (busyId !== null) return;
    setBusyId(item.id);
    const res = await executeNotificationAction(item.id, action);
    setBusyId(null);

    if (!res.success) {
      toast({
        title: t("notif.title"),
        description: res.error || "Action failed",
        variant: "error",
      });
      return;
    }

    if (action === "MARK_PAID" || action === "DEFER_NEXT_CYCLE") {
      window.dispatchEvent(new Event("erp:data-mutated"));
      router.refresh();
    }
    await loadList(filterTab);
    broadcastSync();

    const okLabel =
      action === "MARK_PAID"
        ? t("notif.action.markPaid")
        : action === "DEFER_NEXT_CYCLE"
          ? t("notif.action.deferCycle")
          : action === "SNOOZE_24H"
            ? t("notif.action.snooze")
            : t("notif.action.dismiss");
    toast({
      title: okLabel,
      description: item.title,
      variant: "success",
    });
  };

  const handleDeepLink = async (item: ErpNotificationItem) => {
    const deepLink = item.actionPayloadJson?.deepLink;
    if (item.status === "UNREAD") {
      await markNotificationRead(item.id);
      await loadList(filterTab);
    }
    setIsOpen(false);
    if (typeof deepLink === "string" && deepLink.startsWith("/")) {
      router.push(deepLink);
    }
  };

  const formatTimestamp = (iso: string) => {
    try {
      return new Intl.DateTimeFormat(locale === "id" ? "id-ID" : locale === "zh" ? "zh-CN" : "en-US", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(iso));
    } catch {
      return iso.slice(0, 10);
    }
  };

  const renderMaskedText = (text: string) => {
    if (!isAmountsMasked) return text;
    return text.replace(/Rp\s?[0-9.,]+/g, "Rp •••••");
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        data-compact="true"
        onClick={() => {
          const next = !isOpen;
          setIsOpen(next);
          if (next) loadList(filterTab);
        }}
        aria-label={t("notif.title")}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className="relative inline-flex items-center justify-center w-8 h-8 rounded-lg border border-border-subtle bg-surface hover:bg-surface-hover text-text-secondary hover:text-text-primary transition-colors cursor-pointer"
        title={t("notif.title")}
      >
        <Bell className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            className={`absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-mono tabular-nums font-semibold flex items-center justify-center border border-canvas ${
              urgentCount > 0
                ? "bg-danger text-white"
                : "bg-accent text-white"
            }`}
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label={t("notif.title")}
          className="fixed sm:absolute right-2 sm:right-0 top-14 sm:top-10 z-50 w-[min(94vw,400px)] max-h-[75dvh] rounded-xl erp-card bg-surface border border-border-strong shadow-xl flex flex-col overflow-hidden"
        >
          {/* Sticky Popover Header */}
          <div className="px-4 py-3 border-b border-border-subtle flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-sm font-sans font-semibold text-text-primary truncate">
                {t("notif.title")}
              </h2>
              {liveConnected && (
                <span
                  className="w-2 h-2 rounded-full bg-positive shrink-0"
                  title={t("notif.liveConnected")}
                />
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                data-compact="true"
                onClick={handleManualSync}
                disabled={syncing}
                title={t("notif.sync")}
                aria-label={t("notif.sync")}
                className="p-1.5 rounded-md text-text-tertiary hover:text-text-primary hover:bg-surface-hover transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              </button>
              <button
                type="button"
                data-compact="true"
                onClick={() => setIsOpen(false)}
                aria-label={t("notif.action.dismiss")}
                className="p-1.5 rounded-md text-text-tertiary hover:text-text-primary hover:bg-surface-hover transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Filter Tabs + Mark All Read */}
          <div className="px-4 py-2 border-b border-border-subtle flex items-center justify-between gap-2 shrink-0 bg-canvas/40">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-surface-subtle border border-border-subtle">
              {(["UNREAD", "ALL"] as const).map((tab) => {
                const active = filterTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    data-compact="true"
                    onClick={() => setFilterTab(tab)}
                    className={`px-2.5 py-1 rounded-md text-xs font-sans font-medium transition-colors cursor-pointer ${
                      active
                        ? "bg-surface text-text-primary shadow-xs"
                        : "text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    {tab === "UNREAD"
                      ? `${t("notif.unread")} (${unreadCount})`
                      : t("notif.all")}
                  </button>
                );
              })}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                data-compact="true"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-sans font-medium text-accent hover:bg-accent/10 transition-colors cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>{t("notif.markAllRead")}</span>
              </button>
            )}
          </div>

          {/* Notification Feed */}
          <div className="flex-1 overflow-y-auto divide-y divide-border-subtle">
            {loading && items.length === 0 ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs font-sans text-text-tertiary">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{t("notif.sync")}...</span>
              </div>
            ) : items.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs font-sans text-text-tertiary">
                {filterTab === "UNREAD" ? t("notif.emptyUnread") : t("notif.emptyAll")}
              </div>
            ) : (
              items.map((item) => {
                const payload = item.actionPayloadJson ?? {};
                const canMarkPaid =
                  item.status !== "ACTIONED" &&
                  Boolean(payload.lineItemId || payload.kind === "CREDIT_CARD_BULK");
                const canDefer =
                  item.status !== "ACTIONED" && Boolean(payload.lineItemId);
                const deepLink = typeof payload.deepLink === "string" ? payload.deepLink : null;
                const amountRp = Number(payload.amountRp ?? 0);

                const stripeColor =
                  item.severity === "URGENCY"
                    ? "border-l-danger"
                    : item.severity === "CAUTION"
                      ? "border-l-caution"
                      : "border-l-accent";

                return (
                  <div
                    key={item.id}
                    className={`p-3.5 border-l-2 ${stripeColor} ${
                      item.status === "UNREAD" ? "bg-surface" : "bg-canvas/30 opacity-85"
                    } space-y-2`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-sans font-semibold text-text-primary leading-snug">
                        {renderMaskedText(item.title)}
                      </p>
                      <span className="text-[11px] font-sans text-text-tertiary shrink-0">
                        {formatTimestamp(item.createdAt)}
                      </span>
                    </div>

                    <p className="text-xs font-sans text-text-secondary leading-relaxed">
                      {renderMaskedText(item.body)}
                    </p>

                    {amountRp > 0 && (
                      <div className="text-xs font-mono tabular-nums font-semibold text-text-primary">
                        {formatRupiah(amountRp, isAmountsMasked)}
                      </div>
                    )}

                    {/* 1-Click Direct Actions */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {canMarkPaid && (
                        <button
                          type="button"
                          data-compact="true"
                          disabled={busyId === item.id}
                          onClick={() => handleAction(item, "MARK_PAID")}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-positive/15 text-positive hover:bg-positive/25 text-[11px] font-sans font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {busyId === item.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Check className="w-3 h-3" />
                          )}
                          <span>{t("notif.action.markPaid")}</span>
                        </button>
                      )}

                      {canDefer && (
                        <button
                          type="button"
                          data-compact="true"
                          disabled={busyId === item.id}
                          onClick={() => handleAction(item, "DEFER_NEXT_CYCLE")}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border-subtle bg-surface-subtle hover:bg-surface-hover text-[11px] font-sans font-medium text-text-secondary transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <span>{t("notif.action.deferCycle")}</span>
                        </button>
                      )}

                      {item.status !== "ACTIONED" && (
                        <button
                          type="button"
                          data-compact="true"
                          disabled={busyId === item.id}
                          onClick={() => handleAction(item, "SNOOZE_24H")}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border-subtle bg-surface-subtle hover:bg-surface-hover text-[11px] font-sans font-medium text-text-tertiary hover:text-text-primary transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Clock className="w-3 h-3" />
                          <span>{t("notif.action.snooze")}</span>
                        </button>
                      )}

                      {deepLink && (
                        <button
                          type="button"
                          data-compact="true"
                          onClick={() => handleDeepLink(item)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-sans font-medium text-accent hover:bg-accent/10 transition-colors cursor-pointer ml-auto"
                        >
                          <span>{t("notif.action.open")}</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      )}

                      {item.status === "ACTIONED" && (
                        <span className="text-[11px] font-sans font-medium text-positive">
                          {t("notif.actioned")}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
