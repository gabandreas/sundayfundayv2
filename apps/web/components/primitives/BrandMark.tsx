import React from "react";

export type BrandMarkVariant = "mark" | "lockup" | "stamp" | "badge";

interface BrandMarkProps {
  size?: number;
  variant?: BrandMarkVariant;
  brandName?: string;
  animateWordmark?: boolean;
  className?: string;
  monochrome?: boolean;
  interactive?: boolean;
  loading?: boolean;
}

/**
 * Folded Kinetic Ribbon "S" brand system.
 * Sculpted architectural ribbon monogram framed by balanced geometric arcs,
 * diagonal emerald pivot, and terminal anchor node across mark, lockup, stamp, and badge variants.
 */
export function BrandMark({
  size = 22,
  variant = "mark",
  brandName = "sunday funday",
  animateWordmark = true,
  className = "",
  monochrome = false,
  interactive = false,
  loading = false,
}: BrandMarkProps) {
  const isMono = monochrome || variant === "stamp";
  const ink = isMono ? "currentColor" : "var(--erp-text-primary)";
  const accent = isMono ? "currentColor" : "var(--erp-accent)";

  const ribbonSvg = (iconSize: number) => (
    <svg
      width={iconSize}
      height={iconSize}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      aria-hidden="true"
    >
      {/* Subtle architectural frame accent */}
      <rect
        x="2"
        y="2"
        width="20"
        height="20"
        rx="5.5"
        stroke={ink}
        strokeOpacity={isMono ? "0.22" : "0.14"}
        strokeWidth="1.1"
      />
      {/* Upper folded ribbon sweep */}
      <path
        d="M16.8 6.8H10.2C8.05 6.8 6.6 7.95 6.6 9.65C6.6 11.15 7.8 12.05 9.9 12.4L14.2 13.15"
        stroke={ink}
        strokeWidth="2.35"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="sf-ribbon-fold"
      />
      {/* Diagonal emerald kinetic bridge */}
      <path
        d="M9.1 11.2L15.1 13.1"
        stroke={accent}
        strokeWidth="2.5"
        strokeLinecap="round"
        className="sf-ribbon-fold"
      />
      {/* Lower ribbon counter-return */}
      <path
        d="M14.2 13.15C16.25 13.52 17.4 14.42 17.4 15.95C17.4 17.68 15.95 18.8 13.8 18.8H8.8"
        stroke={ink}
        strokeWidth="2.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Precision emerald terminal node */}
      <circle
        cx="6.7"
        cy="18.35"
        r="1.5"
        fill={accent}
        className="sf-ribbon-dot"
      />
    </svg>
  );

  const kineticClasses = `${interactive ? "sf-brand-interactive" : ""} ${
    loading ? "sf-ribbon-loading" : ""
  }`;

  if (variant === "badge") {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-lg bg-[#111419] border border-[#1c1f27] text-[#f2f2ee] shrink-0 ${kineticClasses} ${className}`}
        style={{ width: size + 10, height: size + 10 }}
        aria-hidden="true"
      >
        {ribbonSvg(size)}
      </span>
    );
  }

  if (variant === "lockup") {
    return (
      <span
        className={`inline-flex items-center gap-2.5 min-w-0 select-none ${kineticClasses} ${className}`}
      >
        {ribbonSvg(size)}
        <span className="font-display text-[15px] font-semibold tracking-[-0.025em] text-text-primary truncate inline-flex items-baseline gap-1">
          <span className={animateWordmark ? "sf-wordmark-reveal" : undefined}>
            {brandName}
          </span>
          <span
            className="sf-wordmark-dot inline-block w-1.5 h-1.5 rounded-full shrink-0"
            style={{ backgroundColor: accent }}
            aria-hidden="true"
          />
        </span>
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center justify-center shrink-0 ${kineticClasses} ${className}`}>
      {ribbonSvg(size)}
    </span>
  );
}
