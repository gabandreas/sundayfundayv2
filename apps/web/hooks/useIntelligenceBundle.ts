"use client";

import { useEffect, useRef, useState } from "react";
import {
  IntelligenceBundleResponse,
  fetchIntelligenceBundle,
  getCached,
  setCached,
} from "@/lib/api";

/**
 * Period-scoped intelligence bundle loader resilient to Next.js client navigation
 * and transient auth/network races. Never gets wiped by parent `usePeriodSlice`
 * cache updates, seeds synchronously from cache or SSR `initialData`, and performs
 * one clean automatic retry if the initial fetch returns null.
 */
export function useIntelligenceBundle(
  month: number,
  year: number,
  revisionTick: number = 0,
  initialData?: IntelligenceBundleResponse | null,
): {
  intel: IntelligenceBundleResponse | null;
  isLoading: boolean;
} {
  const cacheKey = `intelligence:${month}:${year}:0`;
  const [intel, setIntel] = useState<IntelligenceBundleResponse | null>(() => {
    if (initialData) return initialData;
    return getCached<IntelligenceBundleResponse | null>(cacheKey) ?? null;
  });
  const [isLoading, setIsLoading] = useState<boolean>(() => !intel);
  const latestKeyRef = useRef<string>("");

  useEffect(() => {
    if (initialData) {
      setCached(cacheKey, initialData);
      setIntel(initialData);
      setIsLoading(false);
    }
  }, [cacheKey, initialData]);

  useEffect(() => {
    let active = true;
    const reqKey = `${cacheKey}:r${revisionTick}`;
    latestKeyRef.current = reqKey;

    const cached = getCached<IntelligenceBundleResponse | null>(cacheKey);
    if (cached) {
      setIntel(cached);
      setIsLoading(false);
      if (revisionTick === 0) {
        return () => {
          active = false;
        };
      }
    } else {
      setIsLoading(true);
    }

    const load = async (attempt: number) => {
      const res = await fetchIntelligenceBundle(month, year);
      if (!active || latestKeyRef.current !== reqKey) return;
      if (res) {
        setCached(cacheKey, res);
        setIntel(res);
        setIsLoading(false);
        return;
      }
      if (attempt < 1) {
        setTimeout(() => {
          if (active && latestKeyRef.current === reqKey) {
            void load(attempt + 1);
          }
        }, 400);
      } else {
        setIsLoading(false);
      }
    };

    void load(0);

    return () => {
      active = false;
    };
  }, [cacheKey, month, year, revisionTick]);

  return { intel, isLoading };
}
