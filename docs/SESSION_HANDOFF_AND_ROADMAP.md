# Session Handoff & Enhancement Roadmap (`sundayfunday-erp`)

**Locked Baseline:** Design System V4 + Sprint 0 Hardening + Long Sprint Automation & Notification Center (`2026-11-29`)  
**Next Session Resume Instruction:** Read `AGENTS.md`, `docs/LIVE_LEDGER_STATE.md`, and this file to resume immediately from the locked Long Sprint baseline without re-discovery.

---

## 1. Hybrid Production Stack & Runtime Split

| Layer | Technology & Version | Role | Notes |
| --- | --- | --- | --- |
| **Web Frontend** | Next.js `16.4.6` (App Router + Turbopack), React `19.2.8`, Tailwind v4, ExcelJS | 8 Consolidated Hubs (`/`..`/preferences`), SSR + SWR Client Views | Dev & production builds run via **Bun `1.4.4`** (`npm run dev:web:bun`, `npm run build:web:bun`). `xlsx` removed cleanly. |
| **Backend API** | NestJS `11.0.1` (Express, 25 controllers), Prisma ORM `6.19.3` | Business mutations, strict selectors, auth/security, SSE notifications, cron, rules, Telegram, SMTP, Marquee AI | Runs on **Node.js `v24.11.1`** for full Prisma / Vercel serverless `sin1` stability (`apps/api/vercel.json`). |
| **Math Engine** | Go `1.25.6` (`18` tested packages, `25` CLI commands + `-cmd worker`) | Sub-ms persistent NDJSON worker + 8-goroutine batch + TS parity mirrors | Compiled Windows `.exe` + Linux `amd64` ELF (`npm run erp:go:build:all`). Includes `internal/notifier` & `internal/rules`. |
| **Database** | Neon Cloud PostgreSQL (`sin1`, 34 Prisma models) + Local PG mirror (`127.0.0.1:5432`) | `userId = 1` production ledger + `userId = 2` demo sandbox | Additive `ErpNotification` & `TransactionRule` models + encrypted Telegram config. Keep `npm run erp:doctor` at `0 Rp` drift. |

---

## 2. Local Credential Hygiene (Zero Hardcoded Secrets)

- Tracked E2E & QA scripts (`scripts/erp-ux-flow-e2e.ts`, `scripts/erp-visual-qa.ts`, `scripts/erp-bug-bounty.ts`, `scripts/erp-security-audit.ts`) read `ERP_U1_PASSWORD` and `SYS_ADMIN_PASSWORD` via `scripts/_env-auth.ts`.
- Keep local values inside gitignored `.env.local` at repo root (`ERP_U1_PASSWORD=...`, `SYS_ADMIN_PASSWORD=...`). Never hardcode user passwords into `.ts` test/script files.

---

## 3. One-Line Verification Matrix

1. `npm run erp:go:test` — All Go packages + `worker_test.go` + 640 adversarial vectors.
2. `npm run erp:security:audit` — Static security controls across API + Web.
3. `npm run erp:verify` — Full Go test + all NestJS Jest suites (incl. `design-system-v4.spec.ts` + `copy-and-design-audit.spec.ts`) + 11 User #1 Zero-Defect checks.
4. `npm run build:web:bun` — Full Next.js 28-route TypeScript & production bundle check.
5. `npm run erp:ux:e2e` & `npm run erp:visual:qa` — Headless DOM (`EN`/`ID`/`ZH`) + 20-capture visual / 7-hub x 6-viewport / laptop & mobile modal bounds QA.

---

## 4. Long-Sprint Roadmap Status

### Completed & Verified (`2026-12-03` — Sprint 11)
11. **SPayLater Installment Pricing, Full-Tenor Purchase Feasibility & Bank Cash Reality Sync:**
    - **Go `internal/cutoff` + TS Parity (`ComputeInstallmentPricing` / `computeInstallmentPricingTs`):** Exact Shopee SPayLater pricing supporting `0% Promo`, flat monthly interest (`2.45%/mo`), and `1%` handling fee (`handlingFeeRp + totalInterestRp + principal`, losslessly distributed across slices), plus read-only `MonthlyContext` evaluation across full tenor (`ERODES_SAVINGS` / `DEFICIT` / `TIGHT` / `SAFE`) and earliest safe checkout date recommendation (`recommendedSafeDateIso`).
    - **Quick Expense Cutoff Fix & Rate Selector (`RecordExpenseCard.tsx`):** Fixed PayLater auto-cutoff calculation (`DAYS_IN_MONTH - 15`, `day >= cutoff ? +1 : +0`), stopped overwriting backend cutoff routing on `AUTO`, and added `0% Promo` vs `2.45%/mo` + `+1% fee` controls.
    - **Purchase & Cutoff Simulator Upgrade (`SafeSpendSimulatorPanel.tsx` + `CreditPageClient.tsx`):** Full `EN` / `ID` / `ZH` trilingual check with GPU-composited verdict SVG animation, 1-click safe-date snap, full-tenor monthly breakdown cards, and direct `Save to Wishlist` / `Record to Installments` actions.
    - **Bank Balance Sync (`CashReconciliationModal.tsx` + `reconciliation.ts`):** Added read-only `bankContext` (latest daily expense date, unpaid bills, pending commitments) and `reservedNonOperationalCashRp` offset for bank-held Self-Reward cash across `EN` / `ID` / `ZH`.

### Completed & Verified (`2026-11-29`)
1. **Real-Time Actionable Notification Center (`/api/notifications`, SSE Stream + 1-Click Sync Actions):**
   - Go `internal/notifier` + TS parity (`evaluateNotifications`), `ErpNotification` with `(userId, dedupeKey)` spam prevention, SSE `GET /api/notifications/stream` + `BroadcastChannel` cross-tab sync, refactored `AppHeader` + `NotificationBellPopover` (`EN`/`ID`/`ZH`, Privacy Mask aware) with direct `Mark as Paid` & `Defer +1 Cycle` actions.
2. **Adaptive Per-User Cron Engine (`GET|POST /api/cron/{daily-digest,weekly-digest}`):**
   - Constant-time `CRON_SECRET` auth + `apps/api/vercel.json` cron schedules (`0 0 * * *` daily & `0 1 * * 0` weekly). Evaluates `M-1..M+1` bills & overdue obligations, suppresses empty reminder emails, and syncs HTML emails + in-app alerts + optional Telegram summaries.
3. **Smart Auto-Categorization & Merchant Rules Engine (`TransactionRule` + Go `internal/rules`):**
   - Priority keyword/negation matcher wired into Quick-Add, Statement Importer (`/import`), Marquee Tools, and Telegram Quick-Capture, with `MerchantRulesPanel` simulator & CRUD in `/preferences?tab=templates`.
4. **Full 2-Way Telegram Assistant & Receipt OCR (`@sundayfundayerp_bot`, `/api/telegram/*`):**
   - AES-256-GCM encrypted token, SHA-256 constant-time `X-Telegram-Bot-Api-Secret-Token`, strict `allowedChatId` guard (`detectChatId`, `registerWebhook`, `getWebhookInfo`), freeform text & `+bonus` income quick-add, `/start`, `/menu` inline keyboards, `/pace`, `/summary`, `/bills` with 1-tap `bill:paid` callbacks, `/undo` (`tx:undo`), Gemini Vision receipt OCR, and `TelegramQuickCapturePanel` in `/preferences?tab=notifications`.
5. **Automated Hygiene Engine (`HousekeepingService`, `/api/cron/housekeeping` & `/api/admin/hygiene/*`):**
   - Daily sweep integrated into `CronService.runDailyDigest`, non-serverless startup/12h background loop (`NODE_ENV !== 'test' && !VERCEL`), and Superadmin `/admin` (`Security & System Logs`): auto-revokes idle/stale `RefreshToken` sessions (`7d` idle enforced on refresh + read filtering / `30d` max age), physically deletes expired/revoked tokens older than `7d`, auto-purges `AuditLog` entries older than `180d` (6 months) + settled notifications older than `90d`, with `dryRun` preview, 1-click "Revoke Other Sessions", and manual cleanup.
6. **Quick Entry Studio & Reports Sequential Statement:**
   - Upgraded `QuickAddExpenseModal` (`Quick Entry Studio`) supporting `Auto`, `Expense`, `Split Bill`, `Income / Refund`, and `Receivable` modes, relative dates (`kemarin`, `yesterday`, `tgl 15`, `YYYY-MM-DD`), interactive `Method`/`Tenor`/`Pool`/`Date` override chips, matched rule badge, closed-loop Split Bill -> `Receivable` -> automatic `OPERATIONAL_REFUND` settlement, and live Safe-to-Spend impact / Billing Cycle Landing preview.
   - Fixed `/reports` (`ReportsClientView.tsx`) default tab to `Full Statement (1–5)` (`"all"`) so `Step 1 -> Step 5` render sequentially without skipping steps.
7. **General Personal Finance, Statement Parsing & Design System V4 Polish (`2026-11-29`):**
   - **Hardened Statement Reconciler (`BANK_ACCOUNT` + `CREDIT_CARD` / `PAYLATER` / `PERSONAL_DEBT`):** Go reconciler + `pdf-statement.util.ts` support UTF-8 BOM, semicolon/comma/tab/pipe CSVs, two-date CC lines, EN/ID month names (`Mei`/`Agu`/`Okt`/`Des`), separate `Debit`/`Kredit`/`Saldo` columns, RAM-only password PDF unlock, multi-stage scanning progress UI, and inline Gemini API Key setup guidance when scanning screenshots without a configured key.
   - **Toasts, 404/Error Pages, Login Choreography & Selective Dot-Matrix Sparkline:** Discrete enter/exit toast stack (`ToastViewport.tsx`), trilingual `HttpErrorState` + `global-error.tsx`, staggered GPU-composited Login choreography & spline draw-in (`prefers-reduced-motion` guarded), trilingual `PreferencesNav`, and selective `MiniDotMatrixSpark` beneath Savings Reserve balance.
   - **Goal Target Planner (`internal/backsolver`) + `DotMatrixChart`:** Bisection planner in `/allocations?sub=scenarios` computing required monthly saving, safe daily cap, and extra income gap with a quantized dot-matrix progress visualization.
   - **Multi-Currency Portfolio & Annualized Return (`internal/portfolio` + `PortfolioTransaction`):** Buy/Sell/Dividend/Coupon activity logs, annualized cashflow return, and no-sell Target Mix top-up suggestions inside `/savings`.
   - **Annual PPh 21 & TER Tax Estimator (`internal/tax`):** PP 58/2023 Categories A/B/C + Pasal 17 UU HPP reconciliation + Freelance Norma/50% estimator + CSV summary export inside `/reports`.
   - **Per-Person Summary, Polite Reminders & Group Split Calculator (`internal/splitsolve`):** Integrated cleanly into `ReceivablesPanel` without duplicating sidebar menus.
8. **Final Pre-Deployment Master Polish (`2026-11-29`):**
   - **Reliable `ProgressiveSection` & SSR Intelligence Hydration (`useIntelligenceBundle`):** Fixed disappearing `View trajectory` section across client-side navigations by fetching intelligence in SSR (`apps/web/app/page.tsx`) + independent retryable hook across Overview, Savings, Credit, Allocations, and Payroll.
   - **Fast Statement Vision OCR + Live Scan UX:** Added 5-minute model cooldown circuit breaker + `gemini-3.6-flash`-first order + `fastJson` (`thinkingBudget: 0` with auto-fallback) in `gemini-client.util.ts`, client `<canvas>` 1600px JPEG resize/compression, live elapsed stopwatch, thumbnail scan beam, 4-stage pipeline checklist, and real scan speed badge.
   - **Marquee Co-Pilot Intelligence, Conversational Unshackling & Emblem Overhaul:** Added `casual_conversation` + `strategic_financial_advice` (deep hydration of `dueDay`, `installmentIndex/tenorMonths`, `thrAmount`/`bonusAmount`, open receivables, portfolio holdings, and category caps), relaxed benign off-topic guardrails so random prompts ("are you a footballer") answer naturally without `Safe to spend` dumps while keeping security/SQL/shell refusal strict, added 1-click `Enable Cloud AI` header activator + server-side `TIER1_ONLY -> AUTO` key promotion, redesigned `MarqueeRobotAvatar` into a precision compass-aperture mark + refined `BrandMark` & `icon.svg`.
   - **Monthly Category Spending Caps (`CategoryBudgetsCard`):** Added per-category monthly spending caps (`Food`, `Coffee`, `Transport`, `Groceries`, `Shopping`, `Health`, or custom) cleanly inside `Plan & Events` (`/allocations`) backed by `studioConfig.categoryBudgets` (zero menu bloat, zero DB migration).
   - **Superadmin-Configurable Retention Policy, Per-User AI Rate Limits & `sundayfunday.online` Subdomain Readiness:** Added persistent `PATCH /api/admin/hygiene/policy` (`sessionIdleRevokeDays`, `auditLogRetentionDays`, `notificationRetentionDays`), live DB row counts & `lastSweepAtIso` in `/admin`, per-user sliding-window quotas (`extract-visual`: 20 req / 15m, `marquee/chat*`: 60 req / 15m), `STATEMENT_RECONCILIATION_APPLIED` audit logging, raised `express.json` payload cap to `8mb` for multi-screenshot reconciliation, and allowlisted exact custom subdomain origins (`https://erp.sundayfunday.online`, `https://app.sundayfunday.online`, `https://api.sundayfunday.online`, `https://sundayfunday.online`) in API CORS + Web CSP.

9. **OverlayPortal Stacking Fix, Record Expense Studio & Marquee Cloud AI Latency Fix (`2026-11-29`):**
   - **Global `OverlayPortal` (`z-[60]`) + `/credit` Compaction:** Eliminated CSS stacking-context traps from `.erp-tab-panel-enter` (`animation-fill-mode: backwards`) and portaled `MatrixCellDrawer`, `ReportDrillDownDrawer`, and all modal overlays to `document.body` via `OverlayPortal` with `Escape` close support and `[DRAWER LAYER PASS]` verification in `scripts/erp-visual-qa.ts`. Added 5-row active plan toggle + collapsed `singlePeriodItems` disclosure in `LiabilityMatrixTable.tsx`.
   - **Record Expense Card & Quick Entry Studio Upgrade + `bucketKey` Persistence:** Added 4 modes (`Daily`, `Routine`, `Split Bill`, `Refund`), Today/Yesterday + `ErpDatePicker` across all modes, smart category pills (`bucketKey`), `15k`–`250k` quick chips, Split Bill `50/50 | 1/3 | 1/4` + live impact/work-hour preview in `RecordExpenseCard.tsx`, plus `CUSTOM` date picker, quick chips, category override tags, and `sessionStorage` recent-repeat chips in `QuickAddExpenseModal.tsx`. Wired `bucketKey` across `finance.service.ts` (`commitQuickAdd`) and `CategoryBudgetsCard.tsx`.
   - **Marquee Cloud AI Circuit Breaker & EN/ID/ZH Polish:** Added per-provider cooldown circuit breaker (`401`/`403` 10m, `429`/`5xx` 3m) + `resetMarqueeProviderCircuitBreaker()`, `casual_conversation` fast-path (`thinkingBudget: 0`, tools omitted, concise prompt -> `~2.4s` live response), and `content: null` on Turn-2 `tool_calls` assistant messages in `marquee-llm.service.ts`. Removed duplicate drawer header indicator and localized Marquee right-rail capabilities & memory hints across EN/ID/ZH.
   - **Verification Gates:** Go tests (640 fuzz vectors) PASS, API Jest (`51/51` suites, `353/353` tests) PASS, API & Bun Web builds PASS, `erp:security:audit -- --live` PASS (`7/7` static + `9/9` live), `erp-pentest.ts --live` PASS (`8/8`), `erp:verify` PASS (`11/11`), `erp-bug-bounty.ts` (live & local) PASS, `erp:ux:e2e` PASS (`8/8`), `erp:visual:qa` PASS (`20/20` + `[DRAWER LAYER PASS]`), and 5 `qa_final_v4/` screenshots visually verified.
10. **Production Deployment (`sin1` Vercel) & Custom Subdomains (`2026-11-29`):**
    - Deployed `sundayfunday-api` (`dpl_F3cDRcBfoPU5Qwxd83of6hTwgmam` -> `https://sundayfunday-api.vercel.app`) and `sundayfunday-erp` (`dpl_C4xnfJPmFEoTTkePZBkH3bbXFaTD` -> `https://sundayfunday-erp.vercel.app`) on Vercel `sin1` with lean `.vercelignore` excludes, updated Linux Go ELF (`apps/api/bin/go-engine-linux`), encrypted `CRON_SECRET`, and allowlisted `CORS_ORIGIN` + CSP for `erp.sundayfunday.online` / `api.sundayfunday.online`.
    - Bound `api.sundayfunday.online` and `erp.sundayfunday.online` to the respective Vercel projects (keeping root `sundayfunday.online` free for future projects).
    - Verified live production gates: `/login` HTTP 200 + updated CSP, `erp:security:audit -- --live` (`7/7 + 9/9` PASS), `erp-pentest.ts --live` (`8/8` PASS), `erp:bounty -- --live` (`Layers 1–3` PASS), `erp-ux-flow-e2e.ts --live` (`8/8` PASS), and 3 `qa_prod_deploy/` screenshots visually verified.

### Upcoming Enhancement Candidates (Ready Next)
1. **Wealth & Multi-Currency Analytics (`PortfolioHolding` + Go `internal/portfolio` XIRR):**
   - Extend `/savings` with `IDR`/`USD`/`SGD` conversion, cost-basis vs market value, unrealized P&L, target allocation rebalancing, and Go-computed XIRR.
2. **Connected Split-Bill -> Receivable -> Operational Refund Loop:**
   - Add one-tap `"Split Bill / Talangan"` mode on Quick-Add linking `Transaction` -> `Receivable`, automatically crediting an `OPERATIONAL_REFUND` back into daily pacing when settled.
