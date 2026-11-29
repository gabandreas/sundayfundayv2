# Sunday Funday ERP

Deterministic Personal Finance, Cashflow Pacing, and Credit Cycle Allocation Platform.

Live Production App: [https://erp.sundayfunday.online/login](https://erp.sundayfunday.online/login)

![Sunday Funday ERP Demo Overview](docs/assets/overview-demo.png)

Sunday Funday ERP is a full-stack multi-tenant financial engineering system built around a deterministic integer calculation core, payday-to-payday consumption windows, 12-month credit/PayLater cutoff modeling, statement reconciliation, and an auditable AI co-pilot.

---

## 1. Live Demonstration Sandbox Access

Reviewers and recruiters can inspect the live production workspace directly without local setup:

| Parameter | Value |
| :--- | :--- |
| **Production URL** | `https://erp.sundayfunday.online/login` |
| **API Endpoint** | `https://api.sundayfunday.online` |
| **Account Name** | `demo` |
| **Username** | `guest` |
| **Password** | `Sandbox2026!` |
| **1-Click Access** | Click **"Explore Demo Sandbox ->"** on `/login` |
| **Role & Isolation** | `DEMO_SANDBOX` (`userId = 2`), strictly isolated from production accounts |

### Key Interactive Flows to Try
- **Privacy Masking:** Balances default to masked (`Rp .....`). Toggle reveal via topbar or `Alt+H` with password verification.
- **Payday-to-Payday Consumption Pacing:** Variable cycle window pacing, weekend weighting (`1.5x`), remaining safe-to-spend-today trajectory, and burn-status monitoring (`ON_TRACK`, `CAUTION`, `BURNING_FAST`).
- **Quick Entry Studio (`Ctrl+Shift+Space` / `+ Record`) & Record Expense:** 4 modes (`Daily`, `Routine`, `Split Bill`, `Refund`), category bucket tags, live daily pace impact preview, split ratios (`50/50`, `1/3`, `1/4`), and automatic receivable creation.
- **12-Month Rolling Debt Matrix & Payoff Optimizer:** Track installment slices, credit card & PayLater statement cutoffs, cell-level ledger inspection drawer, and payoff relief milestones.
- **Marquee Financial Co-Pilot (`Alt+M` / `/marquee`):** Multi-hop tool-calling agent with live ledger context hydration, confirmation cards for mutations, saved rule memory, and MCP server endpoint (`/api/marquee/mcp`).

---

## 2. Tri-Runtime System Architecture

```text
mondaymondayv2/
├── apps/
│   ├── web/                 # Next.js 16.4.6 (App Router + Turbopack, React 19, Tailwind v4)
│   │   ├── app/             # 28 routes across 8 consolidated hubs, EN / ID / ZH, Dark / Light
│   │   ├── components/      # Design System V4 primitives, OverlayPortal, SVG splines & dot-matrix charts
│   │   └── lib/             # Typed API clients & multi-tab ExcelJS export
│   ├── api/                 # NestJS 11.0.1 (Express, 25 controllers, Prisma 6.19.3 on PostgreSQL)
│   │   ├── bin/             # Bundled Linux amd64 Go engine binary for serverless sin1 execution
│   │   ├── prisma/          # 34-model multi-tenant PostgreSQL schema on Neon (sin1)
│   │   └── src/             # Strictly separated controller -> service -> selector layering
│   └── go-engine/           # Go 1.25.6 deterministic calculation engine
│       ├── cmd/engine/      # Persistent NDJSON worker + CLI bridge (25 commands)
│       └── internal/        # 18 tested financial packages + 640 adversarial fuzz vectors
└── scripts/                 # Zero-defect verification, red-team security audit, pentest, and Playwright/Puppeteer QA
```

### Core Engineering Pillars
1. **Deterministic Hybrid Calculation Engine (Go + TypeScript Parity):**
   - Whole-integer Rupiah arithmetic eliminates IEEE-754 floating-point drift.
   - Go `1.25.6` worker executes multi-period waterfalls, credit cutoffs, Monte Carlo stress tests, bisection goal solving (`internal/backsolver`), annualized portfolio return (`internal/portfolio`), PPh 21 / TER tax estimates (`internal/tax`), group split settlement (`internal/splitsolve`), notification evaluation (`internal/notifier`), and statement matching (`internal/reconciler`), verified against 60+ randomized Go-TS parity vectors and 640 adversarial fuzz vectors.
2. **Statement Vision OCR & RAM-Only Password PDF Reconciler:**
   - Reconciles up to 8 statement screenshots (Vision OCR) or password-protected PDFs decoded strictly in RAM alongside CSV/paste inputs (`BCA`, `Permata`, PayLater, Credit Card) with lock-safe routing across closed cycles.
3. **Marquee AI Co-Pilot & MCP Readiness:**
   - Multi-provider LLM router (`Gemini`, `OpenCode`, `DeepSeek`, `Groq`) with per-provider failure cooldown circuit breaker, fast casual path (`thinkingBudget: 0`), 25+ read/simulation/staging financial tools, AES-256-GCM encrypted user API keys, and Model Context Protocol endpoint (`/api/marquee/mcp`).
4. **2-Way Telegram Bot & Automated Hygiene Cron:**
   - Encrypted webhook bot (`@sundayfundayerp_bot`) for expense logging, inline bill settlements (`/bills`), `/pace`, `/undo`, and receipt OCR, paired with daily/weekly Vercel Cron digests (`CRON_SECRET` constant-time verification) and automated idle-session / audit-log / notification retention housekeeping.
5. **Defense-in-Depth Security (6 Verified Layers):**
   - Strict `WHERE userId = ...` tenant scoping, RBAC guards (`USER`, `ADMIN`, `SUPERADMIN`), per-user AI sliding-window rate limiting + login brute-force lockout (`429`), atomic PostgreSQL concurrency locks against double repayment, outbound DNS-rebinding SSRF guard (`ssrf-guard.util.ts`), fail-closed `AuthMiddleware`, CSP/HSTS/strict CORS allowlists, and `AES-256-GCM` credential storage.

---

## 3. Local Development & Verification Matrix

### Prerequisites
- Node.js 20+ (or 24.x), Bun 1.4+, Go 1.25+, and PostgreSQL 16 (or Neon Cloud)

### Local Run
```bash
# Install workspace dependencies
npm install

# Run API (port 3001) & Web (port 3000 via Bun)
cd apps/api && npm run start:dev
npm run dev:web:bun
```

### Automated Quality & Security Suites
```bash
# 1. Go math engine unit & 640-vector adversarial fuzz suite (18 packages)
npm run erp:go:test

# 2. NestJS Jest backend, parity & static design/copy audit suites (51 suites, 354 tests)
cd apps/api && npx jest --no-cache

# 3. Frontend production TypeScript & Next.js build (28 routes via Bun)
npm run build:web:bun

# 4. Zero-defect invariant harness (Go + Jest + Golden Ledger parity checks)
npm run erp:verify

# 5. Security & penetration testing (static + live red-team probes)
npm run erp:security:audit -- --live
npx tsx scripts/erp-pentest.ts --live

# 6. Multi-viewport visual QA, UX E2E & bug bounty harness
npm run erp:bounty -- --live
npm run erp:ux:e2e
npm run erp:visual:qa
```
