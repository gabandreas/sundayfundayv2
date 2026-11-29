"use client";

import React from "react";

export type MarqueeRobotState = "idle" | "thinking" | "analyzing" | "confirmed";

interface MarqueeRobotAvatarProps {
  state?: MarqueeRobotState;
  size?: number;
  className?: string;
}

/**
 * Architectural precision compass-aperture emblem for Marquee Financial Co-Pilot.
 * Machined octagonal housing, calibrated axis ticks, rotating kinetic reticle during
 * thinking/analyzing states, and a focused diamond core matching Sunday Funday's aesthetic.
 */
export function MarqueeRobotAvatar({
  state = "idle",
  size = 24,
  className = "",
}: MarqueeRobotAvatarProps) {
  const isBusy = state === "thinking" || state === "analyzing";
  const accentColor =
    state === "analyzing"
      ? "#e59b2c"
      : state === "thinking"
        ? "#38bdf8"
        : "var(--erp-accent, #22c58b)";

  return (
    <span
      data-marquee-state={state}
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 32 32"
        width={size}
        height={size}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="overflow-visible"
      >
        {/* Machined octagonal outer bezel */}
        <path
          d="M11 3.5H21L28.5 11V21L21 28.5H11L3.5 21V11L11 3.5Z"
          fill="var(--erp-canvas)"
          stroke={isBusy ? accentColor : "var(--erp-border-strong)"}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Calibrated cardinal crosshair ticks */}
        <path
          d="M16 6.2V8.2M16 23.8V25.8M6.2 16H8.2M23.8 16H25.8"
          stroke="var(--erp-text-tertiary)"
          strokeOpacity="0.65"
          strokeWidth="1.25"
          strokeLinecap="round"
        />

        {/* Rotating segmented aperture ring when thinking/analyzing */}
        <g className={isBusy ? "marquee-orbit-spin" : "marquee-ring-breathe"}>
          <path
            d="M16 9.2A6.8 6.8 0 0 1 22.8 16"
            stroke={accentColor}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M16 22.8A6.8 6.8 0 0 1 9.2 16"
            stroke={isBusy ? accentColor : "var(--erp-text-secondary)"}
            strokeOpacity={isBusy ? "0.85" : "0.55"}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </g>

        {/* Sculpted central compass diamond & telemetry core */}
        <path
          d="M16 11.4L20.6 16L16 20.6L11.4 16L16 11.4Z"
          fill={accentColor}
          fillOpacity={isBusy ? "0.22" : "0.14"}
          stroke={accentColor}
          strokeWidth="1.45"
          strokeLinejoin="round"
          className={isBusy || state === "confirmed" ? "marquee-core-pulse" : ""}
        />
        <circle
          cx="16"
          cy="16"
          r="2"
          fill={accentColor}
        />
      </svg>
    </span>
  );
}
