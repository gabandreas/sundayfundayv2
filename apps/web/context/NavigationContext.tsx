"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useSearchParams } from "next/navigation";

interface NavigationContextValue {
  /** Destination pathname while a route change is in flight, synced immediately with the Sidebar. */
  pendingPath: string | null;
  /** Optional display title of the destination view for the right-pane transition loader. */
  pendingLabel: string | null;
  /** True while the right-pane overlay should be visible during route switching. */
  isNavigating: boolean;
  /** Manually announce an in-flight client transition (e.g. Sidebar or shortcut click). */
  startNavigation: (targetPath: string, label?: string | null) => void;
  /** Immediately clear the active transition state. */
  clearNavigation: () => void;
}

const NavigationContext = createContext<NavigationContextValue>({
  pendingPath: null,
  pendingLabel: null,
  isNavigating: false,
  startNavigation: () => {},
  clearNavigation: () => {},
});

/**
 * Coordinates optimistic Sidebar highlight state with a right-pane loading overlay.
 * Captures internal Next.js anchor transitions and Sidebar clicks so navigation feedback
 * stays strictly scoped inside the workspace pane without touching the persistent Sidebar.
 */
export function NavigationProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname ?? ""}?${searchParams?.toString() ?? ""}`;
  const prevRouteKeyRef = useRef(routeKey);

  const [pendingPath, setPendingPath] = useState<string | null>(null);
  const [pendingLabel, setPendingLabel] = useState<string | null>(null);
  const clearTimerRef = useRef<number | null>(null);
  const safetyTimerRef = useRef<number | null>(null);

  const clearAllTimers = useCallback(() => {
    if (clearTimerRef.current !== null) {
      window.clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
    if (safetyTimerRef.current !== null) {
      window.clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  }, []);

  const clearNavigation = useCallback(() => {
    clearAllTimers();
    setPendingPath(null);
    setPendingLabel(null);
  }, [clearAllTimers]);

  const startNavigation = useCallback(
    (targetPath: string, label?: string | null) => {
      const normalized = targetPath.split("?")[0] || "/";
      clearAllTimers();
      setPendingPath(normalized);
      setPendingLabel(label?.trim() ? label.trim() : null);

      safetyTimerRef.current = window.setTimeout(() => {
        setPendingPath(null);
        setPendingLabel(null);
      }, 6500);
    },
    [clearAllTimers],
  );

  // Settle transition shortly after Next.js commits the new URL/route
  useEffect(() => {
    if (prevRouteKeyRef.current !== routeKey) {
      prevRouteKeyRef.current = routeKey;
      if (pendingPath !== null) {
        clearAllTimers();
        clearTimerRef.current = window.setTimeout(() => {
          setPendingPath(null);
          setPendingLabel(null);
        }, 160);
      }
    }
  }, [routeKey, pendingPath, clearAllTimers]);

  // Capture internal anchor navigations (cards, header breadcrumbs, inline module links)
  useEffect(() => {
    const handleDocumentClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:")) {
        return;
      }

      try {
        const destUrl = new URL(anchor.href, window.location.origin);
        if (destUrl.origin !== window.location.origin) return;

        const currentFull = `${window.location.pathname}${window.location.search}`;
        const destFull = `${destUrl.pathname}${destUrl.search}`;
        if (destFull === currentFull) return;

        const navLabel =
          anchor.getAttribute("data-nav-label") ??
          anchor.querySelector("[data-nav-label]")?.textContent ??
          anchor.textContent;
        startNavigation(destUrl.pathname, navLabel && navLabel.length <= 40 ? navLabel : null);
      } catch {
        // Ignore malformed links
      }
    };

    document.addEventListener("click", handleDocumentClick, { capture: true });
    return () => {
      document.removeEventListener("click", handleDocumentClick, { capture: true });
      clearAllTimers();
    };
  }, [startNavigation, clearAllTimers]);

  const value = useMemo<NavigationContextValue>(
    () => ({
      pendingPath,
      pendingLabel,
      isNavigating: pendingPath !== null,
      startNavigation,
      clearNavigation,
    }),
    [pendingPath, pendingLabel, startNavigation, clearNavigation],
  );

  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>;
}

export function useNavigation(): NavigationContextValue {
  return useContext(NavigationContext);
}
