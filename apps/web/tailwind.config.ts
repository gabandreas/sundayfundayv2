import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "var(--erp-canvas)",
        surface: {
          subtle: "var(--erp-surface-subtle)",
          DEFAULT: "var(--erp-surface)",
          elevated: "var(--erp-surface-elevated)",
          hover: "var(--erp-surface-hover)",
          active: "var(--erp-surface-active)",
        },
        border: {
          subtle: "var(--erp-border-subtle)",
          DEFAULT: "var(--erp-border)",
          strong: "var(--erp-border-strong)",
        },
        text: {
          primary: "var(--erp-text-primary)",
          secondary: "var(--erp-text-secondary)",
          tertiary: "var(--erp-text-tertiary)",
          disabled: "var(--erp-text-disabled)",
        },
        accent: "var(--erp-accent)",
        positive: "var(--erp-positive)",
        negative: "var(--erp-negative)",
        delta: {
          positive: "var(--erp-positive)",
          negative: "var(--erp-negative)",
        },
        caution: {
          DEFAULT: "var(--erp-caution)",
        },
        urgency: {
          DEFAULT: "var(--erp-urgency)",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        display: [
          "var(--font-plus-jakarta-sans)",
          "var(--font-inter)",
          "system-ui",
          "sans-serif",
        ],
        mono: ["var(--font-jetbrains-mono)", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
