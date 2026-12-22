# Testing Guide

## Architecture
FlowPilot uses **Vitest** + **Supertest** + **MongoMemoryReplSet** (`wiredTiger`) for isolated backend unit and integration tests. Tests never touch production or Atlas credentials (`MONGODB_URI: ''` in `backend/vitest.config.ts`).

## Commands

```bash
# Run all backend tests
npm run test

# Run a single test file
npm run test --workspace=backend -- tests/admin.test.ts

# Lint, typecheck, and build both workspaces
npm run lint
npm run typecheck
npm run build
```

## Test Suites (`backend/tests/`)
- `health.test.ts` (4) — health check, 404, error envelope
- `plan-policy.test.ts` (5) — Free/Pro/Business limits, intervals, priorities, AI flag
- `models-and-business-rules.test.ts` (8) — schema indexes, concurrency quota, downgrade policy
- `auth.test.ts` (8) — register, login, refresh rotation, reuse detection, reset, logout
- `dashboard.test.ts` (4) — overview KPIs, ownership isolation, pagination
- `billing.test.ts` (5) — plans, checkout tamper block, HMAC verify, webhook dedupe
- `websites-and-ssrf.test.ts` (4) — URL normalize, SSRF blocks, CRUD lifecycle, quota
- `audit-engine.test.ts` (4) — robots.txt, link discovery, analyzers, scoring
- `background-jobs.test.ts` (3) — locks, idempotency, retries, disabled account guard
- `ai-recommendations.test.ts` (2) — report sanitizer, deterministic cache, JSON validation
- `admin.test.ts` (4) — RBAC 401/403, self-disable/last-admin guards, session revoke, aggregations

## CI Strategy
GitHub Actions (`.github/workflows/ci.yml`) runs `npm ci`, lint, typecheck, `npm run test` (isolated in-memory MongoDB, zero live external API keys), and full production builds for both workspaces.
