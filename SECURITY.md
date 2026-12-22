# Security Overview

This document distinguishes between security controls **implemented in Phase 1** and controls **planned for future phases**.

## Implemented Security Measures (Phase 1–Phase 3)

- **HTTP Security Headers:** Configured via `helmet()` on all Express responses (including `X-Content-Type-Options: nosniff`).
- **Explicit CORS Policy:** Allowed origins are strictly validated against the `CORS_ORIGINS` allowlist; disallowed browser origins are rejected with HTTP `403`.
- **Disabled `X-Powered-By`:** Both Express (`app.disable('x-powered-by')`) and Next.js (`poweredByHeader: false`) suppress framework fingerprinting headers.
- **Request Body Limits:** JSON and URL-encoded payload sizes are capped via `BODY_SIZE_LIMIT` (default `1mb`) to reduce abuse surface.
- **API Rate Limiting:** `/api/v1` routes use `express-rate-limit`; auth routes use stricter `authRateLimiter` limits to mitigate brute-force and enumeration attacks.
- **Environment Validation:** Environment variables are validated at startup with Zod; production refuses to start without `JWT_ACCESS_SECRET` (>= 32 chars).
- **Safe Request Logging:** Request logs record method, path (query string stripped), status code, duration, and correlation `X-Request-Id` — never request bodies, cookies, passwords, or tokens.
- **Centralized Error Handling:** Production responses suppress stack traces and internal error details.
- **Password Security (Phase 3):** Passwords are pre-hashed with SHA-256 (avoiding bcrypt's 72-byte truncation) and hashed with `bcryptjs` (configurable work factor, default `12`).
- **Session & Token Security (Phase 3):** `15m` HS256 JWT access tokens live only in frontend memory (`sub`, `sid`, `iss`, `aud`, `exp` strictly validated). Opaque refresh tokens live in `HttpOnly` cookies, are stored only as SHA-256 hashes, rotate atomically, enforce a `30d` family ceiling, and revoke the entire family on reuse.
- **CSRF Protection (Phase 3):** Cookie-authenticated state-changing endpoints (`/auth/refresh`, `/auth/logout`) enforce `SameSite=Lax` (configurable) plus `Origin`/`Referer` allowlist verification (`verifyCsrfOrigin`).
- **Password Reset Hardening (Phase 3):** Enumeration-safe responses, `15m` expiration, invalidation of previous unused tokens, atomic single-use consumption inside a transaction, and full session revocation after reset.
- **RBAC & Account Status Enforcement (Phase 3):** `authenticate`, `requireActiveAccount`, and `requireRole` query live MongoDB state so revoked sessions and disabled accounts lose access immediately.
- **Mass Assignment & Injection Prevention:** Zod validates and strips payloads; `PATCH /auth/profile` updates only `name`; registration always forces `role: 'user'`, `status: 'active'`, and Free plan.
- **Payment Data Restrictions (Phase 2):** `PaymentTransaction` stores amounts strictly in integer minor units (paise) and never stores card numbers, CVV, or payment credentials.
- **Seed Script Safeguards (Phase 2):** Seed credentials come solely from environment variables and refuse non-local/production databases without `ALLOW_REMOTE_SEED=true`.

## Planned Security Measures

### Authentication & Authorization (Phase 2)
- Password hashing using `bcryptjs` with strong salt rounds.
- Short-lived JWT access tokens and rotated refresh tokens (stored in `HttpOnly`, `Secure`, `SameSite` cookies).
- Role-based and resource-ownership authorization checks on every protected route.
- Stricter rate limits on login, registration, and password-reset endpoints.

### Subscription Webhook Verification (Billing Phase)
- Verify Razorpay webhook signatures using HMAC-SHA256 with `crypto.timingSafeEqual` against the raw request body.
- Enforce idempotency using event/payment IDs to prevent replay attacks and duplicate entitlement grants.

### SSRF Protection for Website Crawler (Auditing Phase)
- Allow only `http://` and `https://` URLs with explicit port restrictions.
- Resolve DNS before fetching and block loopback (`127.0.0.0/8`, `::1`), private RFC 1918 ranges, link-local metadata endpoints (`169.254.169.254`), and internal hostnames.
- Enforce strict request timeouts, redirect caps (re-validating each redirect target), and response byte limits.

## Known Security Gaps (Current Phase)

- No authentication or user session layer is implemented yet.
- Rate limiting currently uses an in-memory store (sufficient for single-instance local dev/assessment, not distributed horizontally).
- No audit log persistence or CSRF token protection is active yet.
- MongoDB Atlas connectivity and network allowlisting have not yet been verified against a live cluster.
