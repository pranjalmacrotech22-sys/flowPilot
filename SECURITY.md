# Security Overview

This document distinguishes between security controls **implemented in Phase 1** and controls **planned for future phases**.

## Implemented Security Measures (Phase 1–Phase 5)

- **HTTP Security Headers:** Configured via `helmet()` on all Express responses (including `X-Content-Type-Options: nosniff`).
- **Explicit CORS Policy:** Allowed origins are strictly validated against the `CORS_ORIGINS` allowlist; disallowed browser origins are rejected with HTTP `403`.
- **Disabled `X-Powered-By`:** Both Express (`app.disable('x-powered-by')`) and Next.js (`poweredByHeader: false`) suppress framework fingerprinting headers.
- **Request Body Limits:** JSON and URL-encoded payload sizes are capped via `BODY_SIZE_LIMIT` (default `1mb`); Razorpay webhook raw body is capped at `512kb`.
- **API Rate Limiting:** `/api/v1` routes use `express-rate-limit`; auth and billing mutation routes use stricter `authRateLimiter` limits.
- **Environment Validation:** Environment variables are validated at startup with Zod; production refuses to start without `JWT_ACCESS_SECRET` (>= 32 chars) and **rejects any non-test Razorpay key** (must start with `rzp_test_`).
- **Safe Request Logging:** Request logs record method, path (query string stripped), status code, duration, and correlation `X-Request-Id` — never request bodies, cookies, passwords, tokens, or payment payloads.
- **Centralized Error Handling:** Production responses suppress stack traces and internal error details.
- **Password Security (Phase 3):** Passwords are pre-hashed with SHA-256 (avoiding bcrypt's 72-byte truncation) and hashed with `bcryptjs` (configurable work factor, default `12`).
- **Session & Token Security (Phase 3):** `15m` HS256 JWT access tokens live only in frontend memory (`sub`, `sid`, `iss`, `aud`, `exp` strictly validated). Opaque refresh tokens live in `HttpOnly` cookies, are stored only as SHA-256 hashes, rotate atomically, enforce a `30d` family ceiling, and revoke the entire family on reuse.
- **CSRF Protection (Phase 3):** Cookie-authenticated state-changing endpoints (`/auth/refresh`, `/auth/logout`) enforce `SameSite=Lax` (configurable) plus `Origin`/`Referer` allowlist verification (`verifyCsrfOrigin`).
- **Password Reset Hardening (Phase 3):** Enumeration-safe responses, `15m` expiration, invalidation of previous unused tokens, atomic single-use consumption inside a transaction, and full session revocation after reset.
- **RBAC & Account Status Enforcement (Phase 3):** `authenticate`, `requireActiveAccount`, and `requireRole` query live MongoDB state so revoked sessions and disabled accounts lose access immediately.
- **Dashboard Authorization & Ownership Isolation (Phase 4):** Every read-only dashboard, website, audit, recommendation, and billing endpoint enforces `authenticate` + `requireActiveAccount` and scopes all MongoDB queries strictly to `userId: req.user.id` with Zod-validated query params and bounded pagination (`limit <= 50`).
- **Safe Client Storage (Phase 4):** No auth tokens, PII, or cached API responses are written to `localStorage`/`sessionStorage`; only the UI preference `flowpilot.sidebar.collapsed` is persisted locally.
- **Payment & Webhook Security (Phase 5):** Server-derived prices and plan IDs only; Razorpay Test Mode enforced (`rzp_test_*`); checkout verification uses `HMAC_SHA256(payment_id|subscription_id)` with `crypto.timingSafeEqual` plus ownership checks; webhook endpoint uses `express.raw()` mounted before `express.json()`, timing-safe HMAC verification, unique `(provider, providerEventId)` deduplication, stale-lock recovery, and out-of-order timestamp protection. Secrets are never exposed via `NEXT_PUBLIC_*`.
- **SSRF Protection & Outbound Request Hardening (Phase 6):** `secure-http-client.service.ts` rejects non-HTTP(S) schemes, embedded credentials, non-standard ports, internal/local hostnames, and any DNS resolution containing non-public IPv4, IPv6, or IPv4-mapped IPv6 addresses (via `ipaddr.js`). Validated IPs are pinned into the socket `lookup` callback to prevent DNS rebinding while keeping TLS verification enabled. Redirects are capped (5), loop-checked, and re-validated per hop. Environment proxies are ignored, cookies/auth headers are never forwarded, and decompressed response bodies are byte-capped.
- **Audit Engine Security (Phase 7):** Every crawl request (homepage, internal pages, `robots.txt`, `sitemap.xml`) routes through `performSecureHttpRequest`. XML parsing disables external entities (`processEntities: false`). Raw HTML is never persisted in MongoDB. Audit execution is decoupled from public HTTP endpoints (triggered via CLI in Phase 7 and Agenda workers in Phase 8).
- **Background Worker Security (Phase 8):** Manual audit triggers (`POST /websites/:id/audits`) verify authentication, ownership, monitoring status, and plan cooldowns — never executing crawls inline. Workers re-verify user status and effective subscription entitlements before every run, enforce concurrency caps, lock fencing (`lockVersion`), and bounded retries. Internal lock owners and worker diagnostics are excluded from public API responses.
- **AI Security & Prompt Injection Defense (Phase 9):** API keys (`GEMINI_API_KEY`, `GROQ_API_KEY`) stay strictly server-side. Only sanitized, compacted structured audit JSON is sent (zero raw HTML, tokens, cookies, or secrets). System prompts separate untrusted website metadata from instructions. Zod validates every AI response, strips hallucinated issue codes, and renders output strictly as text (never executed or auto-applied).
- **Mass Assignment & Injection Prevention:** Zod validates and strips payloads; `PATCH /auth/profile` updates only `name`; registration always forces `role: 'user'`, `status: 'active'`, and Free plan.
- **Payment Data Restrictions (Phase 2):** `PaymentTransaction` stores amounts strictly in integer minor units (paise) and never stores card numbers, CVV, or payment credentials.
- **Seed Script Safeguards (Phase 2):** Seed credentials come solely from environment variables and refuse non-local/production databases without `ALLOW_REMOTE_SEED=true`.

## Phase 11 Security Audit Summary

### Verified Security Controls
- **No tracked secrets:** `git ls-files` verified zero `.env`, `node_modules`, `.next`, `dist`, or `coverage` artifacts tracked.
- **No dangerous DOM/eval patterns:** Static scan found zero `dangerouslySetInnerHTML`, `innerHTML`, `eval(`, `new Function`, or hardcoded `rzp_live_`/`gsk_`/`AIzaSy` keys in `frontend/src` or `backend/src`.
- **Frontend security headers** (`frontend/next.config.ts`): `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `poweredByHeader: false`.
- **Backend hardening:** Helmet, explicit CORS allowlist, `1mb` body limit, `X-Request-Id` correlation IDs, per-surface rate limiters (`api`, `auth`, `admin`), Zod validation, SHA-256 + bcrypt password hashing, JWT algorithm check, HttpOnly refresh cookies with rotation & reuse detection, fresh DB role/status check on every request, `ipaddr.js` DNS-pinned SSRF protection, raw-body Razorpay HMAC webhook verification, sanitized AI inputs (no raw HTML), and immutable `AdminActivity` logs.

### Dependency Audit (`npm audit --omit=dev`)
Actual scan reported **14 vulnerabilities (5 moderate, 6 high, 3 critical)** — all tied to major-version upgrades (`agenda@5` → `6`, `cheerio@1` → `0.22`, `next@15` → `16`, `zod@3` → `4`, `mongoose` → `mongodb` driver). `npm audit fix --force` was intentionally **not** run to avoid breaking changes ahead of deployment.

| Package | Severity | Practical Mitigation |
|---|---|---|
| `mongodb` / `mongoose` | Critical | Atlas SRV host is static in server env (not user-controlled); OIDC auth is unused. Plan upgrade to latest `mongoose` post-assessment. |
| `parse5` / `cheerio` | High | Crawler enforces 2 MB HTML cap and 10s timeout per page. |
| `postcss` / `next` | High | Build-time CSS only; no user-submitted CSS processed. Plan upgrade to Next 16 when ecosystem stabilizes. |
| `zod` | High | Bounded request body (`1mb`) and explicit `.max()` caps on arrays/strings/pagination. |
| `cron-parser` / `agenda` | Moderate | Cron expressions are hardcoded server-side intervals only. |
| `css-what` | Moderate | Selectors are hardcoded in analyzers, never user-supplied. |

### Pre-Submission Checklist
- Rotate any credentials pasted during development (`MONGODB_URI`, `RAZORPAY_KEY_SECRET`, `GROQ_API_KEY`).
- Delete demo accounts (`admin-demo@flowpilot.dev`, `user-demo@flowpilot.dev`) before any public production use.
- Set a persistent `JWT_ACCESS_SECRET` (>= 32 chars) in production and `RAZORPAY_WEBHOOK_SECRET` once the public webhook URL is configured.

### SSRF Protection for Website Crawler (Auditing Phase)
- Allow only `http://` and `https://` URLs with explicit port restrictions.
- Resolve DNS before fetching and block loopback (`127.0.0.0/8`, `::1`), private RFC 1918 ranges, link-local metadata endpoints (`169.254.169.254`), and internal hostnames.
- Enforce strict request timeouts, redirect caps (re-validating each redirect target), and response byte limits.

## Known Security Gaps (Current Phase)

- Rate limiting currently uses an in-memory store (sufficient for single-instance local dev/assessment, not distributed horizontally).
- Production email delivery is mocked (`DevConsoleEmailProvider`); plug in a real SMTP/API provider before production launch.
- Live Razorpay Test Mode checkout & webhook delivery have not yet been verified against real test keys.
- Rotate the MongoDB Atlas password shared during initial setup before deploying or submitting.
