# Sunday Funday ERP Design & Craftsmanship Contract

> **Master V4 Design System Spec:** See [`docs/DESIGN_SYSTEM_V4_MASTER_LOCK.md`](./docs/DESIGN_SYSTEM_V4_MASTER_LOCK.md) for the complete Dual-Theme token table, Multi-Variant Folded Kinetic Ribbon `"S"` logo specification, 8-Hub Feature Preservation Ledger, and Stitch V3 + Figma V4 visual lock.

## Art Direction Thesis: Equal-Quality Dual-Theme Fintech Terminal

Sunday Funday ERP ships **equal-grade Light and Dark modes** governed by a single architectural layout discipline:
- **Linear** governs layout discipline: restrained tonal rails (`#F2F1ED` Light / `#0D0F13` Dark), crisp hairline dividers (`#EFEEEA` Light / `#171A21` Dark), and zero unnecessary chrome.
- **Ramp** governs financial seriousness: confident tabular numeric weight, explicit charcoal card borders (`#1C1F27` in Dark — never white opacity lines; `#EAE8E2` + whisper shadow in Light), and muted terracotta (`#C2412D` / `#E06C53`) urgency strictly for unpaid obligations or shortfalls.
- **Sleek × Stripe Identity:** **Folded Kinetic Ribbon `"S"`** multi-variant brand mark paired with `Plus Jakarta Sans` headings/hero balances and `Inter` (`tabular-nums`) for UI copy and financial tables (`JetBrains Mono` reserved strictly for formulas/SQL).

## Color & Surface Cap (Hard Gate)

- **Obsidian Tonal Studio (Dark):** Canvas `#0A0B0E`, Sidebar `#0D0F13`, Card `#12141A`, Hover `#161922`, Active `#191C24`, Border `#1C1F27`, Divider `#171A21`, Text `#F2F2EE`, Positive `#22C58B`, Negative `#E06C53`, Caution `#E5A23C`.
- **Warm Alabaster Paper (Light):** Canvas `#F8F7F4`, Sidebar `#F2F1ED`, Card `#FFFFFF`, Hover `#EFECE6`, Active `#E9E7E1`, Border `#EAE8E2`, Divider `#EFEEEA`, Text `#14161A`, Positive `#15805B`, Negative `#C2412D`, Caution `#D97706`.
- **Forbidden Visual Patterns:** Zero decorative gradients, zero `backdrop-blur-*` glassmorphism, zero purple/violet accents, zero icon-inside-pastel-circle badges, zero blanket `rounded-2xl`/`rounded-3xl`, zero emojis anywhere in code or UI.

## Liveliness Toolkit & Hierarchy Laws

1. **One Focal Point Per Viewport:** Lead with the cycle header and centerpiece balance; auxiliary alerts stay compact and never form multi-banner walls.
2. **Hairline Structure Over Box-in-Box Nesting:** Replace stacked bordered sub-cards inside a card with clean hairline dividers (`divide-y`, `divide-x`, `border-t border-border-subtle`).
3. **One Signal Per State:** Never stack a background tint + bold chip + status border + explanatory paragraph to announce the same state.
4. **No All-Caps Labels or Prose Em-Dashes:** Keep labels in crisp Title Case or natural sentence case (`text-xs` / `11px`, zero Tailwind `uppercase`). Never use ` — ` em-dashes inside UI prose or AI responses (en-dash `–` is for date ranges like `28 Oct – 26 Nov`; `—` alone is strictly for empty numeric cells).

## Motion Tokens & Frequency Gate

All surfaces and controls share one canonical timing vocabulary defined in `apps/web/app/globals.css`:
- `--ease-out-quint: cubic-bezier(0.23, 1, 0.32, 1)`
- `--duration-press: 140ms`
- `--duration-surface: 180ms`

Rules:
- **Tactile Button Press:** Interactive `<button>` elements respond with `active:scale-[0.97]` (`scale: 0.97`) using `--ease-out-quint`.
- **Kinetic Brand Fold:** `.sf-ribbon-fold` and `.sf-ribbon-dot` provide subtle Sleek × Stripe hover/loading precision disabled automatically under `prefers-reduced-motion`.
- **Origin-Aware Disclosures:** Popovers and dropdowns scale cleanly (`0.96 -> 1`) from the edge anchored to their trigger (`transform-origin: top right` for right-aligned header menus) using `:is(:popover-open, .\:popover-open)` and `@starting-style`.
- **Frequency Gate (100+/Day Shortcut Rule):** High-frequency keyboard launchers (`Ctrl+K` Global Search) open instantaneously with **zero entry fade/zoom animation**.
- **Reduced Motion:** `@media (prefers-reduced-motion: reduce)` immediately disables transitions, transform scaling, and rail width animation.

## Accessibility & Keyboard Discipline

- **Never Strip Focus Without Replacement:** Global `:focus-visible` renders a high-contrast `2px solid var(--color-accent)` ring (`outline-offset: 2px`). Inputs with custom border rings pair `focus-visible:outline-none` with `focus-visible:ring-2` so keyboard focus is always obvious.
- **Landmarks & Skip Navigation:** `AppShell` provides an accessible skip-to-content link targeting `<main id="main-content" tabIndex={-1}>` and marks `<nav aria-label="Primary">` without repeating "navigation".
- **Active Page Indication:** Navigation items expose `aria-current="page"` paired with a calm active indicator so state never depends on color alone.
- **Tabular & Unwrapped Currency:** All currency amounts carry `erp-tabular-currency` (`font-variant-numeric: tabular-nums`, `whitespace-nowrap`) so `Rp` prefixes never split from numeric digits at `1024px–1440px`.
