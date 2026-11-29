# Sunday Funday ERP — Design System V4 Master Lock

**Locked:** 2026-11-28  
**Design References:** Stitch V3 Project (`4357923038528431419`) + Figma V4.3 Master (`7lLdEkGwI6i0744YAuhKWb`)  
**Runtime & Build Tooling:** Bun (`1.4.4`) + Next.js App Router (`apps/web`) + NestJS (`apps/api`) + Go Engine (`apps/go-engine`)

---

## 1. Dual-Theme Surface & Color Tokens (Equal First-Class Craft)

Every surface, border, text role, and semantic accent resolves through non-circular CSS variables (`--erp-*`) bound inside `@theme inline` in `apps/web/app/globals.css`. No hardcoded hex fills may break Light Mode contrast or introduce bright white grid lines on Dark Mode.

| Token | CSS Variable | Light (`Warm Alabaster Paper`) | Dark (`Obsidian Tonal Studio`) | Role |
| --- | --- | --- | --- | --- |
| Canvas | `--erp-canvas` | `#F8F7F4` | `#0A0B0E` | Primary page canvas |
| Sidebar / Tonal Rail | `--erp-surface-subtle` | `#F2F1ED` | `#0D0F13` | Persistent rail & table headers |
| Elevated Surface / Card | `--erp-surface` | `#FFFFFF` | `#12141A` | Cards, sheets, modals |
| Hover Surface | `--erp-surface-hover` | `#EFECE6` | `#161922` | Interactive hover & row tint |
| Active Nav Pill | `--erp-surface-active` | `#E9E7E1` | `#191C24` | Active route pill & tabs |
| Structural Border | `--erp-border-subtle` | `#EAE8E2` | `#1C1F27` | Card perimeter (never bright white on Dark) |
| Row Hairline Divider | `--erp-border-divider` | `#EFEEEA` | `#171A21` | Internal horizontal & vertical hairlines |
| Primary Ink | `--erp-text-primary` | `#14161A` | `#F2F2EE` | Headings, hero metrics, primary amounts |
| Secondary Text | `--erp-text-secondary` | `#555A64` | `#8C929E` | Nav labels, subtitles, column titles |
| Muted Meta | `--erp-text-tertiary` | `#858B96` | `#5B616E` | Axis labels, timestamps, muted counts |
| Positive / Emerald | `--erp-accent` | `#15805B` | `#22C58B` | Folded mark fold, active cycle, inflows |
| Negative / Terracotta | `--erp-negative` | `#C2412D` | `#E06C53` | Unpaid obligations, shortfall, debt bar |
| Caution / Amber | `--erp-caution` | `#D97706` | `#E5A23C` | Caution pace, active cycle indicator |
| Urgency / Hard Block | `--erp-urgency` | `#DC2626` | `#FF4D4F` | Hard deficit block / lock states |

---

## 2. Typography Architecture

- **Display / Headings & Hero Numbers (`--font-display`):** `Plus Jakarta Sans` (`400`, `500`, `600`, `700`). Centerpiece numbers (`Safe to spend today`, `Total monthly income`, `December obligations`, `Confirmed savings`) use `SemiBold` (`600`) with tight `-0.03em` letter-spacing.
- **UI Body, Labels & Tabular Currency (`--font-sans`):** `Inter` (`400`, `500`, `600`, `700`) with `font-variant-numeric: tabular-nums` and `white-space: nowrap` via `.erp-tabular-currency`. Currency cells reserve sufficient column width (`>= 116px`) so figures like `+Rp 9.376.925` never wrap across lines.
- **Code / DSL Formulas / SQL (`--font-mono`):** `JetBrains Mono` strictly reserved for technical Formula DSL expressions, CSV field previews, and SQL admin tooling.
- **Anti-Slop Rule:** Zero `uppercase` eyebrows on UI headings or table headers; use calm Sentence case or Title Case across `EN`, `ID`, and `ZH`.

---

## 3. Multi-Variant Brand System — Folded Kinetic Ribbon (`"S"`)

Implemented in `apps/web/components/primitives/BrandMark.tsx`, inspired by Sleek × Stripe geometric versatility:

- **Specimen Geometry:** Continuous sculpted `"S"` loop (`#14161A` Light / `#F2F2EE` Dark) bisected by an emerald diagonal fold and anchored with an emerald dot (`#15805B` Light / `#22C58B` Dark).
- **4 Production Variants (`variant`):**
  1. `mark`: Icon-only mark (`16px`, `20px`, `24px`, `32px`) tuned for collapsed rail, mobile header, and favicon (`icon.svg` / `apple-icon.tsx`).
  2. `lockup`: Icon + lowercase **`sunday funday`** wordmark (`Plus Jakarta Sans` SemiBold, `-0.025em`) + trailing emerald dot `.` for expanded Sidebar and Split Sign-In.
  3. `stamp`: 1-color monochrome specimen (`currentColor`) for print invoices, PDF exports, and understated surface watermarks.
  4. `badge`: Contained rounded tile specimen (`24px`–`40px`) for app manifest / Apple Touch Icon / auth surfaces.
- **Subtle Kinetic Interaction:** `.sf-ribbon-fold` and `.sf-ribbon-dot` trigger crisp GPU-composited hover glide (`180ms cubic-bezier(0.23, 1, 0.32, 1)`) and clean loading shimmer when `loading={true}`, automatically disabled under `@media (prefers-reduced-motion: reduce)`.

---

## 4. 8-Hub Layout & Feature Preservation Ledger

Every existing feature stays intact; visual clutter or redundant boxes are consolidated without removing domain power:

1. **Overview (`/`):** Open-canvas `Safe to spend today` hero + smooth SVG spline curve + `Cycle summary` card (`Payday execution checklist` link integrated cleanly) + 3-column hairline metric strip + `Recent activity` + `Bill settlement checklist` + `Upcoming bills`. Consolidated: removes redundant mid-page promo box without losing quick-entry, target revision, bank balance sync, kill-switch alerts, deficit alerts, or period closing modal.
2. **Cashflow & Ledger (`/calendar`):** Sub-tabs (`Calendar`, `Ledger`, `Import CSV`), verdict strip, unified `CashRadarCalendarClient` (`cycleStartIso`, sub-items, lowest cash point), searchable ledger table, receivables, and Excel export.
3. **Income & Payday (`/payroll`):** Sub-tabs (`Payslip`, `Closing`, `Life energy`), hero take-home display, execution progress bar, Linear-style 8-step `Payday & Closing` checklist (`accumulationLedger`), payroll formula breakdown, and THR estimator.
4. **Bills & Credit (`/credit`):** Preserves 100% of the enhanced **12-Month Rolling Debt Matrix** (`InlineBulkBillCell`, `MatrixCellDrawer`, `SafeSpendSimulatorPanel`, `BridgeLoanModal`, `accelerateBridgeLoan`, `Bank Reservation Checklist`, `Active Multi-Month Installment Plans`, `Single-Period Bills`) AND elevates it with an **Open-Canvas Hero + 6-Month Payoff Cliff Trajectory (`data-testid="bills-payoff-cliff"`)** above the matrix, plus sub-tabs (`Matrix`, `Commitments`, `Simulator`) and Card Statements.
5. **Plan & Events (`/allocations`):** Sub-tabs (`Plan`, `Events`, `Scenarios`), replaces cramped donut chart + duplicated 2×2 boxes with an **Open-Canvas Horizontal Gapped Segmented Allocation Bar (`data-testid="allocations-segmented-bar"`)** + **4-Column Breakdown** while preserving `FixedEssentialsTable`, `Forward 3-Cycle Waterfall`, `Interactive Living Quota Planner`, revision log, `SinkingFundsPanel`, `TripEventsPlannerPanel`, `ScenarioLabClient`, and `CreditWishlistEmbed`.
6. **Savings & Net Worth (`/savings`):** Sub-tabs (`Pockets`, `Runway`), upgrades cramped inline pocket rows into a **Spacious 3-Column Pocket Card Grid (`grid-cols-1 md:grid-cols-2 xl:grid-cols-3`)** with clean `Fill unallocated` & on-demand per-card `Edit` expansion while preserving pool conservation math, `add/remove`, `Save Split`, `MultiWalletMirrorCard`, `PortfolioHoldingsCard`, `SavingsTransactionsTable`, and `WealthTargetPlannerCard`.
7. **Reports & Insights (`/reports`):** Sub-tabs (`Summary`, `Insights`, `Export`), discipline score hero, dual-series equity comparison, spending breakdown, Annual SPT Summary, Audit tabs, and Excel export.
8. **Preferences Studio (`/preferences`):** Attio two-pane studio with 6 sub-modules (`Formula`, `Instruments`, `Templates`, `Display` including `Light / Dark / System` ThemeSwitcher, `Notifications`, `Backup`).
9. **Auth & Marquee (`/login`, Drawer):** 52/48 Architectural Dual-Tone Split `/login` (preserving IP Security PIN, `/forgot-password`, Demo Sandbox) + clean docked `Marquee` drawer (`dialog.marquee-drawer`, `MarqueeFloatingLauncher`, `MarqueeRobotAvatar`, zero dev leakage).

---

## 5. Responsive, Trilingual & Verification Laws

- **Viewports:** Verified cleanly at `375px–430px` mobile (docked bottom nav, `44px` coarse targets), `768px–1024px` tablet slide-over drawer, `1280px` laptop, and `1440px+` desktop with zero horizontal overflow.
- **Trilingual Parity:** Complete human copy across `EN`, natural Jakarta `ID`, and `ZH` (`LanguageContext`), zero emojis, zero banned jargon (`Vault` -> `Emergency Fund` / `Savings Reserve`), zero `backdrop-blur`, zero bare `outline-none`, zero `bg-text-primary text-canvas`.
- **Frontend Tooling:** Run installs, typechecks, and production Next.js builds via **Bun** (`npm run build:web:bun`), backed by full Jest (`copy-and-design-audit.spec.ts` + `design-system-v4.spec.ts`), Go (`npm run erp:go:test`), `verify-zero-defect-erp.ts`, security audit, and headless Playwright/Puppeteer visual inspection (`npm run erp:visual:qa`).

---

## 6. Kinetic Brand Loader, Right-Pane Overlay & Interactive Controls

- **Kinetic Brand & Transition System (`BrandKineticLoader.tsx` + `WorkspaceRouteOverlay.tsx` + `globals.css`):**
  - Replaces legacy top hairline bar and static grey skeleton flashes with the `BrandKineticLoader` orbital ribbon spinner inside full-page loading (`app/loading.tsx`), logout feedback, and right-pane route transitions (`WorkspaceRouteOverlay` stays strictly right of `Sidebar` and syncs optimistic `aria-current="page"` immediately on link click).
  - Sidebar desktop header reveals the Sleek Option A SVG geometric fold + staggered `sunday funday .` wordmark on initial mount (suppressed cleanly under `@media (prefers-reduced-motion: reduce)`).
  - Tab wrappers (`.erp-tab-panel-enter`) animate strictly via `opacity` (zero `transform`) so viewport-fixed children inside tabs never get trapped inside a containing block.
- **Custom Precision Sliders (`ErpRangeSlider.tsx` -> Backend/Go Engines):**
  - Every simulation/quota slider uses `.erp-range-input` (recessed track + emerald active fill + tactile ringed thumb) alongside formatted `Rp` text inputs (`formatCurrencyInput`/`parseCurrencyInput`):
    1. `Plan & Events -> Interactive Living Quota Planner` (`AllocationsClientView.tsx`): deterministic waterfall & `lifeenergy` hourly wage tradeoff preview -> commits via `POST /api/snapshots/:id/budget-revision`.
    2. `Income & Payday -> Split-Bill Planner` (`PaydayTimelineSimulator.tsx`): 2-wave salary vs THR liquidity simulation -> Go `timeline` engine (`POST /api/finance/timeline-simulate`).
    3. `Plan & Events -> What-If & Monte Carlo Levers` (`ScenarioLabClient.tsx`): 3 economic levers -> Go `forecaster` (`POST /api/scenarios/simulate`); 3 volatility/shock levers -> Go `montecarlo` 2,000-trial stress test (`POST /api/scenarios/stress-test`).

---

## 7. Viewport-Clamped Modals & Executive Reports Curve Standards

- **Viewport-Clamped Responsive Modals:**
  - Centered overlay dialogs (`ClosePeriodModal`, `BudgetRevisionModal`, `CashReconciliationModal`, `BridgeLoanModal`, `CoreSavingsCard`, `SavingsAccumulationTable`, `SavingsGoalsCard`, `ConvertToContractModal`, `LedgerClientView`, `SyncCurrentPeriodCard`, `CustomRuleRequestModal`, `VerifyPasswordModal`) enforce `max-h-[85dvh]` or `max-h-[86dvh]` with `overflow-y-auto` bodies (and sticky header/footer on multi-section modals like `ClosePeriodModal` and `BridgeLoanModal`) so Laptop `1280x720` and Mobile `375x812` never clip primary actions.
- **Executive `/reports` Smooth Splines & Stacked Rhythm (`ReportsClientView.tsx` + `ReportsEquityChart.tsx` + `ReportsSpendingBreakdown.tsx`):**
  - `ReportsEquityChart` spans full width above the breakdown/discipline grid, rendering Fritsch-Carlson monotone cubic Hermite Bezier (`C`) curves with theme-aware `--erp-*` strokes, active halo dot, and automatic X-axis tick thinning (`ordered.length > 8`, `Dec '26` compact labels) to avoid crowded horizontal axis overlap.
- **Action Button Uniformity & Async Feedback:** All CTA `<button>` elements use `font-sans font-medium` (reserving `font-mono tabular-nums` strictly for numeric figures/dates/counters) and display `Loader2` / spinning state on mutating `POST` requests.
