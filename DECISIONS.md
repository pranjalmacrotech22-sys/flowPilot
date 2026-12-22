# Architectural Decisions

This document records the key architectural and technology choices made for **FlowPilot**, along with known trade-offs and free-tier constraints.

## 1. Monorepo with npm Workspaces

- **Decision:** Keep `frontend/` and `backend/` in a single Git repository managed by npm workspaces.
- **Reason:** Simplifies local setup, CI execution, and code review for a three-day assessment while preserving clean deployment boundaries (Vercel for frontend, Render or similar for backend).
- **Trade-off:** Shared lockfile at the root; individual services still maintain independent `package.json`, `tsconfig.json`, and build pipelines.

## 2. Layered Backend Architecture

- **Decision:** Structure backend code as `Routes -> Controllers -> Services -> Data Models`, keeping `src/app.ts` decoupled from `src/server.ts`.
- **Reason:** Separating Express app construction from HTTP server startup allows Supertest to test routes without opening network ports or requiring live background processes. Keeping business logic in services improves readability and testability.

## 3. MongoDB Atlas & Mongoose

- **Decision:** Use MongoDB Atlas with Mongoose ODM.
- **Reason:** Aligns with the MERN assessment stack, provides a generous free tier, and pairs naturally with flexible audit report documents and Agenda job persistence.

## 4. Agenda Instead of Redis-Based Queues (Planned)

- **Decision:** Use **Agenda** backed by MongoDB for persistent background audit jobs rather than Bull/BullMQ with Redis.
- **Reason:**
  - Eliminates the need to provision, secure, and pay for a separate Redis instance.
  - Reuses the existing MongoDB Atlas cluster as the single source of truth for both application state and job scheduling.
  - Simplifies local development and deployment within free-tier limits.
- **Trade-off:** MongoDB polling is less throughput-oriented than Redis pub/sub, which is completely acceptable for the modest job volume of this SaaS assessment.

## 5. Free-Tier Hosting Limitations

- **Sleeping Services:** Free-tier backend hosts (such as Render) spin down after periods of inactivity. When the service sleeps, **Agenda workers stop executing scheduled audits** until an inbound HTTP request wakes the process.
- **Mitigation:** Document this limitation transparently, ensure job definitions are idempotent and recover overdue runs on startup, and avoid claiming guaranteed cron precision on free-tier hosting.
- **Cold Starts & Quotas:** Initial requests after idle periods may experience elevated latency. Gemini API free tier and MongoDB Atlas M0 also enforce rate and storage limits that later phases should handle gracefully with retry/backoff and clear user-facing errors.

## 6. Consistent API Response & Error Contract

- **Decision:** Wrap all `/api/v1` responses in a predictable envelope (`success`, `message`, `data`, `meta` on success; `success: false`, `error: { code, message, details? }`, `meta` on error).
- **Reason:** Enables the frontend Axios client to normalize errors consistently and simplifies integration testing.

## 7. Next.js App Router + Tailwind + Shadcn Conventions

- **Decision:** Use Next.js App Router with strict TypeScript, Tailwind CSS design tokens, and lightweight Shadcn-style UI primitives.
- **Reason:** Fast development velocity, accessible component patterns, clean light-theme SaaS visual hierarchy inspired by Linear/Vercel/Stripe, and zero runtime CSS bloat.

## 8. MongoDB Schema Design: Embedding vs Referencing (Phase 2)

- **Referenced collections:** `User`, `RefreshSession`, `PasswordResetToken`, `Subscription`, `Website`, `AuditRun`, `AuditReport`, `AIRecommendation`, `PaymentTransaction`, `WebhookEvent`.
  - Prevents unbounded document growth (e.g., audit history, sessions, payment logs).
  - Enables independent indexing, TTL expiry, and atomic single-document claims.
- **Embedded typed subdocuments:** `categoryScores`, `summary`, `pages` (capped at homepage + 5 internal pages), and `issues` inside `AuditReport`; `recommendations` inside `AIRecommendation`.
  - Always read together as a single snapshot.
  - Raw HTML is intentionally excluded to keep report documents small and bounded.

## 9. Centralized Plan Policy & Serializable Unlimited Value

- **Decision:** Store plan limits in `backend/src/constants/plans.ts` using `maxWebsites: null` for Business unlimited websites (not `Infinity`, which serializes poorly to JSON).
- **Pricing assumption:** The assignment does not specify subscription prices. `demoMonthlyPriceMinor` stores configurable INR paise placeholders (`0`, `99900`, `299900`) for future billing phases.

## 10. Deterministic Downgrade & Concurrency Strategy

- **Downgrade policy:** Executed inside a MongoDB transaction (`applySubscriptionEntitlements`). Oldest active websites (`createdAt ASC, _id ASC`) remain active; excess websites are paused with `pauseReason = 'plan_limit'`; incompatible schedules are raised to the new plan minimum. Manually paused websites are never auto-reactivated on upgrade. All historical audit reports and AI recommendations are preserved.
- **Atomic quota enforcement:** `createWebsiteWithQuotaCheck` updates the user's `Subscription` document inside a transaction before counting active websites and inserting. In WiredTiger snapshot isolation, concurrent requests racing for the last slot serialize via write conflict so plan quotas cannot be bypassed.
- **Lock fencing:** `AuditRun` includes `lockOwner`, `lockedUntil`, and a monotonically increasing `lockVersion` so stale workers cannot overwrite newer results.

## 11. Token Storage & Webhook Deduplication

- **Tokens:** `RefreshSession` and `PasswordResetToken` store only SHA-256 hashes (`select: false`). TTL indexes handle background cleanup, while application queries always verify `expiresAt > now` and `usedAt === null` / `revokedAt === null`.
- **Webhooks:** `WebhookEvent` enforces a unique compound index on `{ provider, providerEventId }` and tracks `payloadHash` plus processing state (`received | processing | processed | failed`) without storing sensitive raw payloads.

## 12. Expected Scaling Bottlenecks at 10,000 Users

- **Scheduler scan load:** Periodic polling of `Website { status: 'active', nextAuditAt: { $lte: now } }` benefits from the compound index, but high-frequency Business schedules (15 min) require sharded or partitioned worker queues.
- **AuditReport storage growth:** At 10,000 users × multiple sites/day, historical reports dominate storage; future phases should add retention archival or compression to object storage for old reports.
- **MongoDB connection pooling & transactions:** High concurrency on free-tier clusters will hit connection and IOPS limits; upgrading replica set tier and tuning `maxPoolSize` would be required.
- **AI API rate limits:** Gemini free tier quotas will bottleneck concurrent post-audit recommendations, necessitating a bounded retry queue and backpressure.

## 13. Authentication Architecture Decisions (Phase 3)

- **Short-lived JWT access tokens (`15m`) in memory:** Reduces blast radius if exposed and avoids `localStorage`/`sessionStorage` XSS persistence.
- **Opaque random refresh tokens in `HttpOnly` cookies:** Easier to revoke instantaneously via MongoDB than stateless JWT refresh tokens; only SHA-256 digests are persisted.
- **Token rotation, reuse detection & family max lifetime (`30d`):** Each refresh atomically revokes the prior session and issues a replacement sharing `tokenFamilyId`. Presenting an already-revoked token revokes the entire family. `familyExpiresAt` caps indefinite session extension.
- **Single-flight refresh & cross-tab sync:** Frontend deduplicates concurrent refresh calls inside a tab via a shared promise and broadcasts `login`/`logout` events across tabs via `BroadcastChannel`. Only idempotent requests (`GET`/`HEAD`/`OPTIONS`) auto-retry after refresh.
- **Mocked email delivery:** `DevConsoleEmailProvider` logs reset links only in local development (never in production or test logs). Production deployment must plug in a real transactional email provider implementing the `EmailProvider` interface.
- **Same-site vs cross-site cookies:** Defaults to `SameSite=Lax` with `Origin` allowlist checks (`verifyCsrfOrigin`). In production, prefer hosting frontend and API under the same parent site or reverse proxy so third-party cookie restrictions do not block refresh requests.
- **Auth scaling:** `authenticate` verifies both session revocation and user status against MongoDB on each request for immediate revocation/disablement. At high scale, a short-lived Redis/LRU cache invalidated on revoke/disable can reduce primary DB reads.

## 14. Dashboard Architecture & Data-Fetching Decisions (Phase 4)

- **Lightweight fetch layer vs TanStack Query:** Uses typed service helpers on top of the existing single-flight Axios client with explicit loading, empty, and error states. Avoids extra bundle weight and dependency overhead for a three-day assessment while remaining easy to upgrade if client caching requirements expand.
- **MongoDB aggregation for overview & trends:** `getDashboardOverview` and `getHealthTrends` compute real counts, latest-per-website issue totals, and date-bucketed score averages on the server using existing ownership indexes. Missing audit data returns `null` rather than `0` so new accounts are never misrepresented as failing.
- **Score presentation bands:** Presentation-only classifications used in `ScoreRing`: `90–100` Excellent, `70–89` Good, `50–69` Needs improvement, `<50` Poor.
- **Lazy-loaded charts:** Recharts `HealthTrendChart` is dynamically imported with `ssr: false` to keep initial route payloads lean and avoid SSR hydration warnings.
- **Sidebar preference:** Only the non-sensitive boolean `flowpilot.sidebar.collapsed` is stored in `localStorage`.
- **Implemented vs deferred:** Phase 4 delivers full read-only dashboard views, real profile/password/session management, and reusable dialogs. Website creation/SSRF crawling, Agenda scheduling, AI generation, and admin user mutations remain intentionally deferred.

## 15. Subscription Billing & Webhook Decisions (Phase 5)

- **Why Razorpay:** Native INR support, straightforward Test Mode subscriptions API, official Node.js SDK, and well-suited for the Edgelink assessment.
- **Demo pricing assumptions:** Assignment PDF does not specify pricing. Configurable minor-unit placeholders are set to Free `0` paise (`₹0`), Pro `49900` paise (`₹499/mo`), and Business `149900` paise (`₹1,499/mo`).
- **Provider abstraction:** `BillingProvider` separates `RazorpayBillingProvider` and `MockBillingProvider`. Both use the exact same checkout verification, webhook normalization, state machine, and entitlement services. The app never silently falls back to mock mode on Razorpay errors; mock mode requires explicit `BILLING_PROVIDER=mock`.
- **Checkout & webhook verification:** Checkout uses the subscription-specific `HMAC_SHA256(payment_id|subscription_id)` format with `crypto.timingSafeEqual`. Webhooks mount `express.raw()` **before** `express.json()` so HMAC runs over exact request bytes.
- **Webhook idempotency & out-of-order safety:** `WebhookEvent` enforces unique `(provider, providerEventId)` with atomic claims and 5-minute stale lock recovery. Events older than `lastProviderEventAt` are ignored to prevent state regressions.
- **Payment failure & expiration policy:** `pending`/`halted` map to `past_due`; only `active` and unexpired `currentPeriodEnd` grant paid entitlements. Delayed webhooks cannot preserve paid access indefinitely.
- **Upgrade/downgrade & cancellation:** Upgrades go through verified checkout. Downgrades apply deterministically inside a transaction via `applySubscriptionEntitlements` (oldest active websites kept, excess paused with `pauseReason = 'plan_limit'`). Cancellation defaults to `cancelAtCycleEnd: true`.
- **Scaling & limitations:** High webhook bursts should eventually enqueue onto a durable worker after atomic ingestion. Live Razorpay checkout remains unverified until `rzp_test_*` credentials are provided.

## 16. Website Management, URL Validation & SSRF Decisions (Phase 6)

- **URL normalization scope:** Monitoring is scoped to the normalized starting URL (origin + path + query; fragments/default ports stripped; `https://` defaulted). Partial unique index `{ userId, normalizedUrl }` filtered by `{ deletedAt: null }` lets soft-deleted websites be re-added cleanly.
- **No in-place URL editing:** Restricting `PATCH /websites/:id` to `name` and `scheduleIntervalMinutes` guarantees existing `AuditReport` records always correspond to the exact destination URL they crawled.
- **Soft deletion:** Sets `deletedAt`, pauses monitoring, cancels queued `AuditRun` jobs, releases active quota immediately, and retains audit history.
- **SSRF defense & DNS rebinding protection:** `secure-http-client.service.ts` resolves all DNS records via `dns.promises.lookup`, validates every IP via `ipaddr.js` (`range() === 'unicast'`, unwrapping IPv4-mapped IPv6), and pins the validated IP into Node's `http`/`https` `lookup` callback while preserving TLS SNI and certificate verification. Redirects are manually validated hop-by-hop (max 5).
- **Optimistic UI:** Pause/resume updates optimistically with rollback on API errors; website creation waits for verified backend confirmation before displaying success.

## 17. Website Audit Engine Decisions (Phase 7)

- **Cheerio + direct HTTP over headless browsers:** Lightweight, fast, free-tier friendly, and avoids Chromium memory overhead. Clearly documented that client-side JS-rendered content and browser Core Web Vitals (LCP/INP/CLS) are not measured.
- **Crawl caps:** Homepage + up to 5 internal pages (6 total), concurrency 2, 10s request timeout, 2 MB HTML cap, 512 KB robots.txt cap, max 5 redirects.
- **robots.txt & sitemap.xml:** Honors `FlowPilotBot` directives before fetching pages; parses XML with `processEntities: false` to block XXE.
- **Deterministic weighted scoring:** SEO 35%, Performance 25%, Accessibility 20%, Technical Health 20%. Unmeasured/non-applicable rules are excluded from denominators.
- **Idempotent persistence:** One `AuditReport` per `AuditRun` (`auditRunId` unique index); website `latestOverallScore` updates only when the run is not stale relative to `lastAuditAt`.
- **PageSpeed Insights omitted:** Direct HTTP measurements avoid external quota flakiness for the assessment.

## 18. Persistent Background Jobs & Scheduling Decisions (Phase 8)

- **Agenda + MongoDB:** Avoids Redis infrastructure overhead and fits free-tier constraints while persisting schedules across restarts.
- **Process roles:** Supports `combined` (local dev / single-service hosting), `api`, and `worker` modes.
- **Coalesced catch-up scheduling:** Missed intervals during downtime coalesce into one catch-up run (`nextAuditAt = now + interval`) instead of flooding the queue.
- **Locking & fencing tokens:** Application-level `lockOwner`, `lockedUntil`, heartbeat renewal (`30s`), and monotonically increasing `lockVersion` prevent stale workers from overwriting recovered runs.
- **Explicit retries:** Transient failures retry up to 3 attempts with persisted `nextRetryAt` and exponential backoff (`60s` → `120s`, max `900s`) plus `0–20%` jitter.
- **Manual audit policy:** `POST /websites/:id/audits` returns `202 Accepted`, reuses active queued/running runs, and enforces plan minimum intervals.
- **Scaling note:** At 10,000 users, MongoDB job polling becomes the first bottleneck; migrate workers to separate processes with partitioned queues.

## 19. AI Recommendations Architecture Decisions (Phase 9)

- **Gemini + Groq provider abstraction:** Supports official `@google/genai` (`gemini-2.5-flash`) as primary and Groq free-tier (`llama-3.3-70b-versatile`) via `AI_PROVIDER=groq` using the user's configured free key. Never silently switches to paid billing.
- **Structured audit report input (no raw HTML):** Dramatically reduces tokens, eliminates unnecessary PII/markup exposure, and anchors recommendations strictly to measured findings.
- **Prompt injection & hallucination controls:** Versioned system prompt treats website fields as untrusted data; Zod validates JSON output and strips any `relatedIssueCodes` not present in the actual report.
- **MongoDB caching by `inputHash`:** Reuses completed recommendations for identical `(auditReportId, inputHash, promptVersion)` without needing Redis.
- **Separate AI concurrency:** `AI_WORKER_CONCURRENCY=1` prevents slow or rate-limited AI calls from blocking core website audits.
