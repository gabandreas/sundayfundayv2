"use client";

import React from "react";

export interface BrandKineticLoaderProps {
  /** "splash" = full-screen cold boot/refresh/login emblem; "pane" = route/sub-view overlay loader. */
  variant?: "splash" | "pane";
  /** Optional concise status label (omitted by default on "splash" for an uncluttered mark). */
  label?: string;
  /** Pauses continuous keyframe playback when an overlay is inactive (data-active="false"). */
  active?: boolean;
  className?: string;
}

/**
 * Kinetic architectural brand loader featuring a hairline orbital ring around the
 * Folded Kinetic Ribbon "S" monogram, plus a GPU-composited hairline shuttle bar.
 */
export function BrandKineticLoader({
  variant = "splash",
  label,
  active = true,
  className = "",
}: BrandKineticLoaderProps) {
  const isSplash = variant === "splash";
  const ringSize = isSplash ? 64 : 52;
  const radius = isSplash ? 27 : 22;
  const center = ringSize / 2;
  const ribbonSize = isSplash ? 34 : 28;
  const trackWidth = isSplash ? "w-16 h-[1.5px]" : "w-28 h-[2px]";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label || "Loading"}
      className={`flex flex-col items-center justify-center select-none ${
        isSplash ? "gap-4" : "gap-3.5"
      } ${!active ? "sf-loader-paused" : ""} ${className}`}
    >
      <div
        className="relative flex items-center justify-center shrink-0"
        style={{ width: ringSize, height: ringSize }}
      >
        {/* Architectural hairline orbital arc */}
        <svg
          width={ringSize}
          height={ringSize}
          viewBox={`0 0 ${ringSize} ${ringSize}`}
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="sf-loader-orbit absolute inset-0"
          aria-hidden="true"
        >
          <circle
            cx={center}
            cy={center}
            r={radius}
            stroke="var(--erp-border-strong)"
            strokeWidth="1"
            opacity="0.55"
          />
          <circle
            cx={center}
            cy={center}
            r={radius}
            stroke="var(--erp-accent)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeDasharray={isSplash ? "44 126" : "36 104"}
          />
        </svg>

        {/* Folded Kinetic Ribbon "S" emblem with continuous stroke trace */}
        <svg
          width={ribbonSize}
          height={ribbonSize}
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="relative shrink-0"
          aria-hidden="true"
        >
          <path
            d="M17.25 6.75H9.5C7.15 6.75 5.5 8.15 5.5 10.1C5.5 11.78 6.82 12.82 9.1 13.18L14.9 14.1"
            stroke="var(--erp-text-primary)"
            strokeWidth="2.45"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="sf-loader-trace"
          />
          <path
            d="M8.75 11.65L15.25 13.6"
            stroke="var(--erp-accent)"
            strokeWidth="2.65"
            strokeLinecap="round"
            className="sf-loader-bridge"
          />
          <path
            d="M14.9 14.1C17.18 14.48 18.5 15.52 18.5 17.2C18.5 19.15 16.85 20.5 14.5 20.5H8.25"
            stroke="var(--erp-text-primary)"
            strokeWidth="2.45"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="sf-loader-trace"
          />
          <circle
            cx="6.4"
            cy="19.8"
            r="1.65"
            fill="var(--erp-accent)"
            className="sf-loader-node"
          />
        </svg>
      </div>

      {label ? (
        <p className="text-xs font-sans font-medium tracking-tight text-text-secondary">
          {label}
        </p>
      ) : (
        <span className="sr-only">Loading</span>
      )}

      <div className={`${trackWidth} rounded-full bg-surface-active overflow-hidden`}>
        <div className="erp-route-shuttle h-full rounded-full bg-accent" />
      </div>
    </div>
  );
}
