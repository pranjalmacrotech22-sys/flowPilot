# FlowPilot Subscription Billing Architecture

This document describes the **Phase 5** subscription billing system using Razorpay Test Mode (with an explicit `MockBillingProvider` fallback).

> **Verification notice:** Automated tests verify the full checkout, signature verification, raw-body webhook HMAC, deduplication, out-of-order rejection, downgrade, and expiration logic using `MockBillingProvider` and an isolated wiredTiger replica set. Live Razorpay Test Mode checkout and webhook delivery require your `rzp_test_*` credentials, test plan IDs, and webhook secret in `backend/.env`.

## Plan Matrix & Demo Pricing

Pricing is **not** specified in the assessment PDF; INR monthly demo prices are configurable project assumptions stored in integer minor units (paise):

| Feature | Free | Pro | Business |
| --- | --- | --- | --- |
| Monthly price (demo) | ₹0 (`0` paise) | ₹499 (`49900` paise) | ₹1,499 (`149900` paise) |
| Active website limit | `1` | `10` | `Unlimited` (`null`) |
| Min audit interval | `1440` min (daily) | `60` min (hourly) | `15` min |
| AI recommendations | Disabled | Enabled | Enabled |
| Queue priority | Standard (`0`) | Standard (`0`) | Priority (`10`) |

## Subscription State Machine

```mermaid
stateDiagram-v2
    [*] --> active : New account (Free)
    active --> pending : Checkout initiated (pendingPlan set)
    pending --> active : Verified checkout / subscription.activated / subscription.charged
    active --> past_due : subscription.pending / subscription.halted
    past_due --> active : subscription.charged
    active --> cancelled : Cancellation confirmed
    past_due --> expired : subscription.completed / period elapsed
```

### Effective Entitlement Policy (`resolveEffectivePlan`)
- Only `status === 'active'` **and** unexpired `currentPeriodEnd > now` (when present) grants paid entitlements.
- `pending`, `past_due`, `cancelled`, and `expired` paid subscriptions automatically resolve to `free` until verified provider events restore active state.
- On delayed/missed webhooks, expired paid subscriptions still fall back to `free` immediately at request/worker time.

## Checkout Sequence Diagram

```mermaid
sequenceDiagram
    participant U as User (Next.js)
    participant API as Backend (/api/v1/billing)
    participant P as BillingProvider (Razorpay Test / Mock)
    participant DB as MongoDB

    U->>API: POST /checkout { plan: "pro" | "business" }
    API->>API: Validate plan, derive price & plan_id server-side
    API->>DB: Check reusable pending checkout (30 min window)
    API->>P: createSubscription(plan_id)
    API->>DB: Store pendingPlan & pendingProviderSubscriptionId
    API-->>U: { subscriptionId, keyId, amount, currency }
    U->>P: User completes Razorpay Test Mode Checkout
    U->>API: POST /verify { paymentId, subscriptionId, signature }
    API->>API: Verify HMAC_SHA256(payment_id|subscription_id) timing-safe
    API->>P: fetchSubscription(subscriptionId) (authoritative state)
    API->>DB: Transaction: update Subscription + create PaymentTransaction
    API->>DB: applySubscriptionEntitlements(userId)
    API-->>U: Reconciled subscription & usage
```

## Webhook Sequence Diagram

```mermaid
sequenceDiagram
    participant R as Razorpay
    participant API as POST /api/v1/billing/webhooks/razorpay
    participant DB as MongoDB

    R->>API: Raw JSON body + X-Razorpay-Signature + X-Razorpay-Event-Id
    Note over API: Mounted BEFORE express.json() via express.raw()
    API->>API: Verify HMAC_SHA256(rawBody, RAZORPAY_WEBHOOK_SECRET) timing-safe
    alt Invalid or missing signature
        API-->>R: 401 Unauthorized
    end
    API->>DB: Atomic insert/claim WebhookEvent (unique provider+providerEventId)
    alt Already processed or active lock
        API-->>R: 200 duplicate
    end
    API->>API: Compare occurredAt vs lastProviderEventAt (ignore out-of-order)
    API->>DB: Update Subscription, apply entitlements, insert PaymentTransaction (dup-safe)
    API->>DB: Mark WebhookEvent status = "processed"
    API-->>R: 200 OK
```

## Downgrade & Cancellation Behavior

- **Business → Free:** Keeps oldest active website (`createdAt ASC, _id ASC`), pauses remaining active websites with `pauseReason = 'plan_limit'`, raises interval to `1440` min, preserves all audit reports and historical AI recommendations, blocks new AI generation.
- **Business → Pro:** Keeps up to `10` oldest active websites, raises interval to `60` min, removes priority queue flag, retains AI access.
- **Manually paused websites:** Never auto-reactivated on upgrade.
- **Cancellation:** Default `cancelAtCycleEnd: true` schedules cancellation at end of current paid period; immediate cancellation applies Free entitlements right away.

## Manual Razorpay Test Mode Setup

1. Log in to the Razorpay Dashboard and switch to **Test Mode**.
2. Go to **Settings → API Keys** and generate a Test Key pair (`rzp_test_...`).
3. Go to **Subscriptions → Plans** and create two monthly INR plans:
   - Pro: `₹499 / month` → copy its `plan_...` ID to `RAZORPAY_PRO_PLAN_ID`.
   - Business: `₹1,499 / month` → copy its `plan_...` ID to `RAZORPAY_BUSINESS_PLAN_ID`.
4. Go to **Settings → Webhooks** and create a webhook pointing to `<public-url>/api/v1/billing/webhooks/razorpay` (for local testing use `ngrok` or Cloudflare Tunnel) with secret `RAZORPAY_WEBHOOK_SECRET`.
5. Subscribe to events: `subscription.activated`, `subscription.charged`, `subscription.updated`, `subscription.pending`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`, `payment.failed`.
6. Update `backend/.env`:
   ```env
   BILLING_PROVIDER=razorpay
   BILLING_MODE=test
   BILLING_CURRENCY=INR
   RAZORPAY_KEY_ID=rzp_test_...
   RAZORPAY_KEY_SECRET=...
   RAZORPAY_WEBHOOK_SECRET=...
   RAZORPAY_PRO_PLAN_ID=plan_...
   RAZORPAY_BUSINESS_PLAN_ID=plan_...
   ```
7. Use Razorpay's official test cards/UPI methods from their docs to complete test checkouts. Never enter real payment details.
8. To test offline without Razorpay credentials, set `BILLING_PROVIDER=mock` explicitly — the UI will clearly display **Mock Billing Mode**.

## Troubleshooting

- **`401 Invalid webhook signature`:** Confirm the raw body parser route (`razorpayWebhookRouter`) is mounted before `express.json()` and that `RAZORPAY_WEBHOOK_SECRET` matches the Razorpay Dashboard.
- **`Only Razorpay Test Mode keys are permitted`:** Ensure `RAZORPAY_KEY_ID` starts with `rzp_test_` (live keys are intentionally blocked).
- **`Razorpay pro plan ID is not configured`:** Add `RAZORPAY_PRO_PLAN_ID` / `RAZORPAY_BUSINESS_PLAN_ID` in `backend/.env` and restart the server.
