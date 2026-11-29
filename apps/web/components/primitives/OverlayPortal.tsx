"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";

interface OverlayPortalProps {
  children: React.ReactNode;
}

/**
 * Renders overlays directly into document.body so parent transform, filter,
 * or sticky/overflow containers never trap or clip fixed drawers and modals.
 */
export function OverlayPortal({ children }: OverlayPortalProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || typeof document === "undefined") {
    return null;
  }

  return createPortal(children, document.body);
}
