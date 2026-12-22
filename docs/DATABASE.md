# FlowPilot Database Architecture

This document describes the MongoDB/Mongoose schema implemented in **Phase 2**.
Full authentication endpoints, Razorpay integration, website crawling, Agenda job execution, and Gemini AI generation are planned for later phases.

## Entity-Relationship Diagram

```mermaid
erDiagram
    User ||--o{ RefreshSession : "has sessions"
    User ||--o{ PasswordResetToken : "requests reset"
    User ||--|| Subscription : "holds current"
    User ||--o{ Website : "owns"
    User ||--o{ PaymentTransaction : "makes"
    Subscription ||--o{ PaymentTransaction : "billed via"
    Website ||--o{ AuditRun : "executes"
    AuditRun ||--o| AuditReport : "produces"
    AuditReport ||--o| AIRecommendation : "summarized by"
    Website ||--o{ AuditReport : "tracks history"
    Website ||--o{ AIRecommendation : "tracks insights"

    User {
        ObjectId _id PK
        string name
        string email UK
        string passwordHash "select: false"
        string role "user | admin"
        string status "active | disabled"
        boolean emailVerified
        Date lastLoginAt
    }
    RefreshSession {
        ObjectId _id PK
        ObjectId userId FK
        string tokenHash UK "select: false"
        string tokenFamilyId
        Date expiresAt "TTL"
        Date revokedAt
        ObjectId replacedBySessionId FK
    }
    PasswordResetToken {
        ObjectId _id PK
        ObjectId userId FK
        string tokenHash UK "select: false"
        Date expiresAt "TTL"
        Date usedAt
    }
    Subscription {
        ObjectId _id PK
        ObjectId userId UK
        string plan "free | pro | business"
        string status "active | pending | past_due | cancelled | expired"
        string provider "none | razorpay | mock"
        string providerCustomerId "partial UK"
        string providerSubscriptionId "partial UK"
        boolean cancelAtPeriodEnd
    }
    Website {
        ObjectId _id PK
        ObjectId userId FK
        string name
        string normalizedUrl "UK with userId"
        string hostname
        string status "active | paused"
        string pauseReason "manual | plan_limit | account_disabled | null"
        int scheduleIntervalMinutes
        Date nextAuditAt
        number latestOverallScore "0..100"
    }
    AuditRun {
        ObjectId _id PK
        ObjectId websiteId FK
        ObjectId userId FK
        string idempotencyKey UK
        string trigger "scheduled | manual | retry"
        string status "queued | running | completed | failed | cancelled"
        int priority "0 standard | 10 business"
        int lockVersion "fencing token"
        Date lockedUntil
    }
    AuditReport {
        ObjectId _id PK
        ObjectId auditRunId UK
        ObjectId websiteId FK
        ObjectId userId FK
        number overallScore "0..100"
        object categoryScores
        object summary
        array pages "max 6 (home + 5 internal)"
        array issues "unique codes"
    }
    AIRecommendation {
        ObjectId _id PK
        ObjectId auditReportId UK
        ObjectId auditRunId FK
        ObjectId websiteId FK
        ObjectId userId FK
        string status "pending | processing | completed | failed | skipped"
        array recommendations
    }
    PaymentTransaction {
        ObjectId _id PK
        ObjectId userId FK
        ObjectId subscriptionId FK
        string provider
        string providerPaymentId "partial UK"
        int amount "minor units (paise)"
        string currency
        string status "pending | successful | failed | refunded"
    }
    WebhookEvent {
        ObjectId _id PK
        string provider "UK with providerEventId"
        string providerEventId
        string eventType
        string status "received | processing | processed | failed"
        string payloadHash
    }
```

## Collections & Key Indexes

| Model | Purpose | Key Indexes | Query Pattern Supported |
| --- | --- | --- | --- |
| `User` | Account identity, RBAC role, status | `{ email: 1 }` (unique), `{ role: 1, status: 1, createdAt: -1 }` | Login lookup, duplicate email prevention, admin listing |
| `RefreshSession` | Refresh token rotation & reuse detection | `{ tokenHash: 1 }` (unique), `{ userId: 1, revokedAt: 1, expiresAt: 1 }`, `{ tokenFamilyId: 1, revokedAt: 1 }`, `{ expiresAt: 1 }` (TTL) | Token rotation, logout-all-devices, family revocation, TTL cleanup |
| `PasswordResetToken` | Single-use hashed reset tokens | `{ tokenHash: 1 }` (unique), `{ userId: 1, usedAt: 1, expiresAt: 1 }`, `{ expiresAt: 1 }` (TTL) | Atomic reset token consumption, invalidation, TTL cleanup |
| `Subscription` | Single active entitlement record per user | `{ userId: 1 }` (unique), `{ provider: 1, providerSubscriptionId: 1 }` (partial unique), `{ provider: 1, providerCustomerId: 1 }` (partial unique), `{ plan: 1, status: 1, currentPeriodEnd: 1 }` | Entitlement check, webhook mapping, expiry scans |
| `Website` | Monitored websites & schedules | `{ userId: 1, normalizedUrl: 1 }` (unique), `{ userId: 1, status: 1, createdAt: 1 }`, `{ status: 1, nextAuditAt: 1 }` | Duplicate prevention per user, oldest-first downgrade policy, scheduler due scan |
| `AuditRun` | Persistent job queue & run history | `{ idempotencyKey: 1 }` (unique), `{ status: 1, priority: -1, scheduledFor: 1 }`, `{ status: 1, nextRetryAt: 1 }`, `{ status: 1, lockedUntil: 1 }`, `{ userId: 1, websiteId: 1, createdAt: -1 }` | Deduplication, priority claiming, retries, lock recovery, run history |
| `AuditReport` | Typed SEO/Perf/A11y/Tech report | `{ auditRunId: 1 }` (unique), `{ userId: 1, websiteId: 1, createdAt: -1 }` | One report per logical run, website score trend history |
| `AIRecommendation` | Structured AI fixes per report | `{ auditReportId: 1 }` (unique), `{ userId: 1, websiteId: 1, createdAt: -1 }`, `{ status: 1, updatedAt: 1 }` | Deduplication on retry, website history, retry queue |
| `PaymentTransaction` | Payment history in minor units | `{ provider: 1, providerPaymentId: 1 }` (partial unique), `{ userId: 1, createdAt: -1 }`, `{ subscriptionId: 1, createdAt: -1 }` | Duplicate payment prevention, billing history |
| `WebhookEvent` | Webhook deduplication & safe retries | `{ provider: 1, providerEventId: 1 }` (unique), `{ status: 1, receivedAt: 1 }` | Idempotent webhook ingestion, retry failed events |

## Subscription Lifecycle

```mermaid
stateDiagram-v2
    [*] --> active : New account (Free)
    active --> pending : Paid checkout initiated
    pending --> active : Verified payment event
    pending --> cancelled : Checkout abandoned/failed
    active --> past_due : Renewal payment failed
    past_due --> active : Payment retried & verified
    past_due --> expired : Grace period elapsed
    active --> cancelled : User cancels
    cancelled --> active : Re-subscribes & verified
    expired --> active : Re-subscribes & verified
```

Only `status = 'active'` grants paid entitlements; all other paid lifecycle states resolve to `free` via `resolveEffectivePlan()`.

## Historical AI Recommendation Visibility Policy

When a user downgrades from **Pro** or **Business** to **Free**:
- **New AI generation** is blocked (`canGenerateAIRecommendations('free') === false`).
- **Previously generated** `AIRecommendation` documents remain preserved in MongoDB (never deleted on downgrade).
- Historical recommendations remain readable as read-only records of past paid audits in future UI phases, clearly labeled as historical; re-running AI generation requires upgrading back to Pro or Business.

## AuditRun Lifecycle

```mermaid
stateDiagram-v2
    [*] --> queued : Scheduled / manual / retry
    queued --> running : Atomic claim (lockVersion++)
    running --> completed : Report saved + lockVersion matches
    running --> queued : Transient error (attemptCount < maxAttempts, backoff)
    running --> failed : Exhausted retries or permanent error
    queued --> cancelled : Website paused / user disabled
    running --> queued : Expired worker lock recovered
```
