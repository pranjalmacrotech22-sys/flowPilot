# FlowPilot Admin Panel & System Monitoring (Phase 10)

## Architecture

The Admin Panel uses the same authentication system and `routes → controllers → services → models` layered architecture as the rest of FlowPilot:

- **Authorization middleware** (`backend/src/middlewares/auth.ts`): Every `/api/v1/admin/*` route enforces `adminRateLimiter`, `authenticate`, `requireActiveAccount`, and `requireRole('admin')`.
- **Fresh DB verification**: `authenticate` loads the user's current `role` and `status` and verifies the `RefreshSession` is unrevoked and unexpired on every request — disabled admins and stale JWT role claims are blocked immediately.
- **Admin Activity Audit Log**: `AdminActivity` (`backend/src/models/admin-activity.model.ts`) records every administrative mutation (`USER_DISABLED`, `USER_ENABLED`, `ADMIN_PROVISIONED`, `ADMIN_PROMOTED`) without storing passwords or tokens.
- **Worker Heartbeat**: `WorkerHeartbeat` (`backend/src/models/worker-heartbeat.model.ts`) persists active worker identity, process role, concurrency, last heartbeat, last scheduler run, and last completed job timestamp with a 24-hour TTL index.

## Admin Provisioning (CLI)

Admin accounts cannot be created through public registration. Provision them via CLI:

```bash
ADMIN_EMAIL="admin@example.com" \
ADMIN_NAME="FlowPilot Admin" \
ADMIN_PASSWORD="StrongPassword123!" \
npm run seed:admin
```

- Passwords must be at least 12 characters with uppercase, lowercase, and numeric characters.
- Idempotent: existing admin accounts are **not** overwritten and their passwords are **not** reset.
- Existing normal users are **not** silently promoted; pass `--promote` explicitly to elevate an existing account.

## Admin API Endpoints (`/api/v1/admin`)

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/verify` | Confirm active admin access |
| GET | `/overview` | Aggregated platform KPIs (users, websites, audits, test-mode billing, AI) |
| GET | `/analytics?days=7\|30\|90` | UTC time-series trends and distributions |
| GET | `/activity` | Paginated admin audit logs |
| GET | `/users` | Searchable, filterable, sortable, paginated user list |
| GET | `/users/:id` | User profile, subscription, websites, payments, audits, activity |
| PATCH | `/users/:id/status` | Disable/enable account with optional reason |
| GET | `/subscriptions` | Read-only subscription monitoring |
| GET | `/subscriptions/:id` | Subscription detail and linked payments |
| GET | `/payments` | Razorpay Test Mode payment history |
| GET | `/websites` | Platform-wide website monitoring |
| GET | `/websites/:id` | Website operational metadata and recent audits |
| GET | `/audits` | Audit run monitoring with status/retry filters |
| GET | `/audits/:id` | Audit run detail and score summary |
| GET | `/jobs/summary` | Queue backlog, scheduler status, and worker heartbeats |
| GET | `/jobs/failed` | Paginated terminal failed audit jobs |
| GET | `/ai/summary` | Provider config, token counts, attempts, recent errors |
| GET | `/ai/generations` | Paginated AI recommendation generation records |
| GET | `/system/health` | Bounded status checks for API, MongoDB, workers, Razorpay, AI |

## Account Suspension & Reactivation Policy

When an admin **disables** an account:
1. Self-disable and disabling the last active admin are blocked.
2. Status updates atomically with optimistic concurrency check.
3. All active `RefreshSession` records are revoked immediately.
4. All `queued` `AuditRun` jobs for that user are cancelled (`ACCOUNT_DISABLED`).
5. Workers re-check account status before executing audits or AI jobs.
6. Historical websites, reports, payments, and audit logs are preserved.
7. **Billing note**: Disabling an account does **not** automatically cancel any recurring Razorpay subscription. The confirmation dialog clearly warns the administrator.

When an admin **enables** an account:
1. Login access is restored; revoked sessions remain revoked.
2. Manual and `plan_limit` website pauses are preserved.
3. Active websites without `nextAuditAt` become eligible for scheduling.
4. Current subscription entitlements apply immediately.

## Admin UI Routes

- `/admin/dashboard` — Platform overview & Recharts analytics
- `/admin/users` — User management table
- `/admin/users/[id]` — User detail & suspension controls
- `/admin/subscriptions` — Read-only subscriptions
- `/admin/payments` — Test-mode payments
- `/admin/websites` — Monitored websites
- `/admin/audits` — Audit runs
- `/admin/jobs` — Background jobs & worker heartbeats
- `/admin/ai` — AI usage & generation history
- `/admin/system` — System health indicators
- `/admin/activity` — Administrative activity logs
