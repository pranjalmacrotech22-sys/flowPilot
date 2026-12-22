# FlowPilot Background Jobs & Scheduling

This document describes the **Phase 8** persistent MongoDB-backed job system built with **Agenda**.

## Architecture

- **Combined mode (`JOB_PROCESS_ROLE=combined`):** API + Agenda scheduler + background worker in one process (default for local dev and compatible free-tier hosting).
- **Separate mode (`api` / `worker`):** Run `npm run start:api` and `npm run start:worker` independently against the shared MongoDB replica set.
- **Persistent storage:** Agenda stores jobs in `agendaJobs` while domain lifecycle, retries, locks, and history live in `AuditRun`.

## Job State Machine

```mermaid
stateDiagram-v2
    [*] --> queued : Scheduled / Manual / Initial
    queued --> running : Atomic claim (lockVersion++)
    running --> completed : Report saved idempotently
    running --> queued : Retryable failure (exp backoff + jitter)
    running --> failed : Permanent failure or maxAttempts reached
    queued --> cancelled : Website paused / deleted / user disabled
    running --> queued : Expired lock recovered
```

## Key Guarantees

- **Idempotency:** Minute-bucketed UTC `idempotencyKey` (`unique` index on `AuditRun`) prevents duplicate scheduled occurrences across concurrent schedulers.
- **Locking & Fencing:** `claimAuditRunLock` atomically checks single-active-audit-per-website, sets `lockOwner`, `lockedUntil`, and increments `lockVersion`. Heartbeat renews locks every `30s`.
- **Priority Queue:** Business plan jobs receive priority `10`; Free/Pro receive `0`. Entitlements are re-checked both when scheduling and before executing.
- **Retry Policy:** Up to `3` total attempts (`AUDIT_MAX_ATTEMPTS`) with persisted `nextRetryAt`: `60s`, `120s`, capped at `900s`, plus `0–20%` jitter.
- **Recovery:** `audit.recover_stale` reclaims expired worker locks and re-enqueues orphaned `queued` runs every `60s`.
- **Free-tier caveat:** Sleeping free-tier hosts pause background workers while idle. Missed schedules coalesce into a single catch-up run upon wake rather than flooding the queue.

## Commands

```bash
npm run dev              # Combined API + worker + frontend
npm run dev:api          # API only
npm run dev:worker       # Worker + scheduler only
npm run start:api        # Production API only
npm run start:worker     # Production worker only
npm run start:combined   # Production combined mode
```
