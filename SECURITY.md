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
- **Mass Assignment & Injection Prevention:** Zod validates and strips payloads; `PATCH /auth/profile` updates only `name`; registration always forces `role: 'user'`, `status: 'active'`, and Free plan.
- **Payment Data Restrictions (Phase 2):** `PaymentTransaction` stores amounts strictly in integer minor units (paise) and never stores card numbers, CVV, or payment credentials.
- **Seed Script Safeguards (Phase 2):** Seed credentials come solely from environment variables and refuse non-local/production databases without `ALLOW_REMOTE_SEED=true`.

## Planned Security Measures

### SSRF Protection for Website Crawler (Auditing Phase)
- Allow only `http://` and `https://` URLs with explicit port restrictions.
- Resolve DNS before fetching and block loopback (`127.0.0.0/8`, `::1`), private RFC 1918 ranges, link-local metadata endpoints (`169.254.169.254`), and internal hostnames.
- Enforce strict request timeouts, redirect caps (re-validating each redirect target), and response byte limits.

## Known Security Gaps (Current Phase)

- Rate limiting currently uses an in-memory store (sufficient for single-instance local dev/assessment, not distributed horizontally).
- Production email delivery is mocked (`DevConsoleEmailProvider`); plug in a real SMTP/API provider before production launch.
- Live Razorpay Test Mode checkout & webhook delivery have not yet been verified against real test keys.
- Rotate the MongoDB Atlas password shared during initial setup before deploying or submitting.
