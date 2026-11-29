# Security Hardening & Ethical-Hack Audit Playbook (`mondaymondayv2`)

**Mandatory Pre-Flight Reading:** Read this playbook alongside `AGENTS.md`, `docs/SESSION_HANDOFF_AND_ROADMAP.md`, `docs/FINANCIAL_DOMAIN_RULES.md`, and `docs/TDD_AND_ERROR_CATALOG.md` before building any new endpoint, external integration, file parser, webhook, UI route, or frontend component.

---

## 1. Non-Negotiable Preventive Security Rules

### 1.1 Outbound Network & SSRF Prevention
- Every server-side outbound HTTP request (`fetch`, webhook dispatch, LLM endpoint, JWKS fetch) MUST validate the target URL with `assertSafeExternalUrl` (on config save) and `assertSafeExternalUrlWithDns` (immediately before network I/O) from [`apps/api/src/common/ssrf-guard.util.ts`](../apps/api/src/common/ssrf-guard.util.ts).
- Required rules:
  - Strictly `https:` scheme only (`http:`, `file:`, `javascript:`, `data:` rejected).
  - No embedded credentials (`user:pass@host`) and no raw private/loopback/link-local IPs (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `100.64.0.0/10`, `0.0.0.0/8`, `::1`, `fe80::/10`, `fc00::/7`, IPv4-mapped IPv6).
  - DNS resolution must not yield private/loopback IPs (blocks DNS rebinding).
  - Always pass `redirect: 'error'` and an explicit `AbortSignal.timeout(...)` on outbound `fetch` calls.
  - Never reflect raw upstream error response text back to the client.

### 1.2 Strict CORS & Origin Validation
- Never allow wildcard regexes over shared multi-tenant PaaS domains (such as `*.vercel.app` or unanchored `sundayfunday-*.vercel.app`).
- In [`apps/api/src/main.ts`](../apps/api/src/main.ts), `isAllowedCorsOrigin` allows strictly:
  - Exact production origins (`https://sundayfunday-erp.vercel.app`, `https://sundayfunday-api.vercel.app`),
  - Strictly org-scoped Vercel preview URLs (`/^https:\/\/sundayfunday-[a-z0-9-]+-sundayfunday-org\.vercel\.app$/`),
  - Explicit `CORS_ORIGIN` entries,
  - `localhost` / `127.0.0.1` ONLY when `NODE_ENV !== 'production'`.

### 1.3 Security Headers & Content Security Policy (CSP)
- Both API (`applySecurityMiddleware` in `apps/api/src/main.ts`) and Web (`headers()` in [`apps/web/next.config.ts`](../apps/web/next.config.ts)) MUST enforce:
  - `X-Powered-By` disabled (`poweredByHeader: false` and `app.disable('x-powered-by')`),
  - `X-Frame-Options: DENY` and `frame-ancestors 'none'`,
  - `X-Content-Type-Options: nosniff`,
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains`,
  - `Referrer-Policy: strict-origin-when-cross-origin`,
  - `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`,
  - Explicit `Content-Security-Policy` blocking `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, and untrusted `connect-src`.

### 1.4 Authentication, Secret Comparison & Session Lifecycle
- Every new controller and route is **authenticated by default** using `getUserIdOrThrow(req)` and scoped by `userId` from the verified JWT/session — NEVER trust body/query `userId` for authorization.
- Secret / webhook / cron comparisons (such as `X-Cron-Secret`) MUST use `constantTimeSecretEquals` (`crypto.timingSafeEqual` over fixed-length SHA-256 digests).
- Auth bypasses, seeded `NODE_ENV === 'test'` fallbacks, and brute-force exemptions must NEVER activate in `production`.
- Session hygiene policy (`AuthService` + `HousekeepingService`): access tokens expire in `30m`, idle refresh tokens are auto-revoked after configurable inactivity (default `7d`, bounds `1..90d`, `AUTO_IDLE_REVOKE`) with `30d` absolute cap, expired/revoked tokens are physically purged after `7d`, and `AuditLog` rows older than configurable retention (default `180d` / 6 months, bounds `30..730d`) auto-purge via `/api/cron/daily-digest` and a non-serverless 12h sweep. Retention policy is configurable by Superadmin via `PATCH /api/admin/hygiene/policy` (`HYGIENE_POLICY_UPDATED` audited).
- Per-user sliding-window endpoint rate limits (`RateLimiterService.checkEndpointQuota`): `POST /api/finance/reconciler/extract-visual` capped at `20 req / 15 min` per `userId`, and `POST /api/marquee/chat` + `/chat/stream` capped at `60 req / 15 min` per `userId` (`429 Too Many Requests` on burst). Statement reconciliation applies record `STATEMENT_RECONCILIATION_APPLIED` in `AuditLog`.

### 1.5 Multi-Tenant Isolation & Financial Concurrency Safety
- Every mutable service (`create`/`update`/`delete`/`recordPayment`) MUST verify `existing.userId === userId` (`ForbiddenException` on mismatch).
- Multi-step balance updates and partial repayments (`ReceivablesService.recordPayment`, `CreditService`, `SnapshotsService`) MUST execute inside `prisma.$transaction(...)` with PostgreSQL advisory/row locks (`pg_advisory_xact_lock`) so concurrent requests cannot double-pay or exceed principal.
- All DTO numeric amounts MUST enforce realistic `@Min(...)` and `@Max(...)` bounds (`class-validator` + `ValidationPipe({ whitelist: true, transform: true })`).

### 1.6 XSS, Open-Redirect, File Upload & Spreadsheet Neutralization
- Email HTML templates and user links MUST escape all interpolated strings (`escapeHtml`) and pass URL href attributes through `sanitizeSafeHrefUrl` (allowing strictly `http:`/`https:`, stripping `javascript:`/`data:`/`vbscript:`).
- Frontend middleware ([`apps/web/middleware.ts`](../apps/web/middleware.ts)) MUST validate `next` redirects against `//`, `/\`, control chars, and protocol prefixes, and only bypass auth for an explicit allowlist of static file extensions (never `pathname.includes(".")`).
- Image/vision uploads (`extractVisualStatementDiff`) MUST enforce strict MIME allowlist (`image/jpeg`, `image/png`, `image/webp` — never `image/svg+xml`) and payload size bounds.
- Generated `.xlsx` / `.csv` exports ([`apps/api/src/email/email.workbook.ts`](../apps/api/src/email/email.workbook.ts)) MUST pass string cell values through `neutralizeSpreadsheetCell` to prefix leading `=`, `+`, `-`, `@`, `\t`, `\r` with `'`.

### 1.7 AI / LLM Co-Pilot Safety (`Marquee` & Vision Parsers)
- All AI tool executions MUST derive `userId` strictly from the verified request session, never from LLM arguments.
- Never use `eval`, `new Function`, or unsandboxed shell execution in NLU/tool handlers.
- Never disclose stored credentials, encrypted blobs, database URLs, or cross-tenant data even under prompt-injection payloads.

---

## 2. Audit & Hardening Log (2026-11-28 Baseline)

| Finding | Severity | Remediation Implemented |
| :--- | :---: | :--- |
| Permissive Vercel regex CORS allowing untrusted `sundayfunday-*.vercel.app` origins with credentials + localhost allowed in prod regex | High | Scoped preview regex to `sundayfunday-org`, exact-matched prod domains, gated `localhost` off in `production` ([`main.ts`](../apps/api/src/main.ts)) |
| Missing `Content-Security-Policy`, `X-Frame-Options`, `HSTS`, `Permissions-Policy`, and `poweredByHeader: false` on Next.js web app | Medium-High | Added strict security headers + CSP + `poweredByHeader: false` in [`next.config.ts`](../apps/web/next.config.ts) |
| Next.js `16.3.4` + transitive Express dependencies (`body-parser`, `proxy-addr`, `brace-expansion`, `qs`, `source-map-js`) exposed to public CVEs | Critical/High | Upgraded `next` & `eslint-config-next` to `16.4.6` and updated transitive packages (`npm audit` clean of Critical & Next.js advisories) |
| Unvalidated outbound URLs (`killSwitchWebhookUrl`, `opencodeBaseUrl`, LLM fetch) vulnerable to SSRF & unguarded `cancelUrl` in email HTML | High | Created [`ssrf-guard.util.ts`](../apps/api/src/common/ssrf-guard.util.ts), wired DNS-verified SSRF checks + `redirect: 'error'` + timeouts in Credit & Marquee services, and sanitized `<a href>` |
| Non-constant-time `X-Cron-Secret` comparison in `EmailController` | Low-Medium | Replaced with `constantTimeSecretEquals` in [`email.controller.ts`](../apps/api/src/email/email.controller.ts) |
| Uncapped concurrent receivable repayments (`ReceivablesService.recordPayment`), missing negative guard on `PortfolioService.update`, missing `@Max` bounds | Medium | Wrapped `recordPayment` in `$transaction` + `pg_advisory_xact_lock`, added negative check & DTO `@Max` bounds |
| Unfiltered vision MIME types (`image/svg+xml` risk) in `extractVisualStatementDiff` | Medium | Enforced strict PNG/JPEG/WebP allowlist & 6M char base64 cap in [`finance.selectors.ts`](../apps/api/src/finance/finance.selectors.ts) |
| Next.js middleware `pathname.includes(".")` route bypass risk & backslash `next` redirect risk | Medium | Replaced dot-check with explicit static extension regex & hardened `buildSafeNextParam` in [`middleware.ts`](../apps/web/middleware.ts) |
| Unneutralized user strings in Excel workbook exports | Low-Medium | Applied `neutralizeSpreadsheetCell` across string cells in [`email.workbook.ts`](../apps/api/src/email/email.workbook.ts) |
| Pre-auth DTO schema enumeration (`400` before `401` when NestJS `ValidationPipe` executes prior to handler-level `getUserIdOrThrow`) & unauthenticated `/api/auth/reset-demo` | Medium | Enforced fail-closed pre-validation auth in [`auth.middleware.ts`](../apps/api/src/auth/auth.middleware.ts) via explicit `PUBLIC_UNAUTH_API_ROUTES` allowlist and gated `resetDemo` behind `getUserIdOrThrow` |

---

## 3. Mandatory Verification Gate

Run after any security, auth, API, dependency, or frontend header change:
- **Static & Unit Gate:** `npm run erp:security:audit` and `cd apps/api && npx jest --no-cache`
- **Live Authorized Red-Team Gate:** `npm run erp:security:audit -- --live` and `npx tsx scripts/erp-pentest.ts --live`
  - Destructive mutation tests execute exclusively against Demo Sandbox (`userId = 2`) and restore via `/api/auth/reset-demo`.
  - User #1 (`cheeseburger`) is strictly read-only / IDOR-boundary asserted.
