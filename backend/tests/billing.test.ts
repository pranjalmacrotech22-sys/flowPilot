import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { PaymentTransaction, Subscription, Website, WebhookEvent } from '../src/models';
import { setBillingProviderForTesting } from '../src/providers/billing-provider.factory';
import { computeHmacSha256Hex } from '../src/providers/billing.provider';
import { MockBillingProvider } from '../src/providers/mock-billing.provider';
import { resolveEffectivePlan } from '../src/services/plan-policy.service';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from './helpers/test-db';

const TEST_WEBHOOK_SECRET = 'test-only-jwt-access-secret-minimum-32-chars-long';

async function registerUser(email: string, name = 'Billing User') {
  const res = await request(app).post('/api/v1/auth/register').send({
    name,
    email,
    password: 'StrongPassword123!',
  });
  return {
    token: res.body.data.accessToken as string,
    userId: res.body.data.user.id as string,
  };
}

describe('Phase 5 Subscription Billing & Webhook Security', () => {
  const mockProvider = new MockBillingProvider(TEST_WEBHOOK_SECRET);

  beforeAll(async () => {
    await startTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
    setBillingProviderForTesting(mockProvider);
  });

  afterEach(() => {
    setBillingProviderForTesting(null);
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('returns exact server-side plan catalog and minor-unit demo prices', async () => {
    const res = await request(app).get('/api/v1/billing/plans');
    expect(res.status).toBe(200);
    expect(res.body.data.providerMode).toBe('mock');

    const plans = res.body.data.plans as Array<{
      plan: string;
      demoMonthlyPriceMinor: number;
      maxWebsites: number | null;
      minAuditIntervalMinutes: number;
      aiRecommendationsEnabled: boolean;
      priorityQueue: boolean;
    }>;

    expect(plans.find((p) => p.plan === 'free')).toMatchObject({
      demoMonthlyPriceMinor: 0,
      maxWebsites: 1,
      minAuditIntervalMinutes: 1440,
      aiRecommendationsEnabled: false,
      priorityQueue: false,
    });
    expect(plans.find((p) => p.plan === 'pro')).toMatchObject({
      demoMonthlyPriceMinor: 49900,
      maxWebsites: 10,
      minAuditIntervalMinutes: 60,
      aiRecommendationsEnabled: true,
      priorityQueue: false,
    });
    expect(plans.find((p) => p.plan === 'business')).toMatchObject({
      demoMonthlyPriceMinor: 149900,
      maxWebsites: null,
      minAuditIntervalMinutes: 15,
      aiRecommendationsEnabled: true,
      priorityQueue: true,
    });
  });

  it('rejects unauthenticated checkout, invalid plans, and ignores client price tampering', async () => {
    const unauth = await request(app).post('/api/v1/billing/checkout').send({ plan: 'pro' });
    expect(unauth.status).toBe(401);

    const { token } = await registerUser('tamper@flowpilot.dev');

    const invalidPlan = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${token}`)
      .send({ plan: 'enterprise' });
    expect(invalidPlan.status).toBe(400);

    // Client attempts to tamper price/amount — backend ignores and enforces 49900
    const checkout = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${token}`)
      .send({ plan: 'pro', amount: 1, price: 0 });
    expect(checkout.status).toBe(201);
    expect(checkout.body.data.amount).toBe(49900);
    expect(checkout.body.data.reused).toBe(false);

    // Repeated checkout reuses pending checkout session (no duplicate subscription created)
    const checkoutAgain = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${token}`)
      .send({ plan: 'pro' });
    expect(checkoutAgain.status).toBe(201);
    expect(checkoutAgain.body.data.reused).toBe(true);
    expect(checkoutAgain.body.data.subscriptionId).toBe(checkout.body.data.subscriptionId);
  });

  it('verifies checkout signature, blocks cross-user verification, and records PaymentTransaction', async () => {
    const userA = await registerUser('buyer@flowpilot.dev');
    const userB = await registerUser('other@flowpilot.dev');

    const checkout = await request(app)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ plan: 'pro' });
    const subId = checkout.body.data.subscriptionId as string;
    const payId = checkout.body.data.mockCheckout.paymentId as string;
    const validSig = checkout.body.data.mockCheckout.signature as string;

    // Cross-user attempt rejected
    const crossVerify = await request(app)
      .post('/api/v1/billing/verify')
      .set('Authorization', `Bearer ${userB.token}`)
      .send({
        razorpayPaymentId: payId,
        razorpaySubscriptionId: subId,
        razorpaySignature: validSig,
      });
    expect(crossVerify.status).toBe(403);

    // Invalid signature rejected
    const badSig = await request(app)
      .post('/api/v1/billing/verify')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        razorpayPaymentId: payId,
        razorpaySubscriptionId: subId,
        razorpaySignature: 'a'.repeat(64),
      });
    expect(badSig.status).toBe(400);

    // Pending checkout does NOT grant paid entitlements
    const subBefore = await request(app)
      .get('/api/v1/billing/usage')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(subBefore.body.data.effectivePlan).toBe('free');

    // Valid signature activates Pro and records single PaymentTransaction
    const verified = await request(app)
      .post('/api/v1/billing/verify')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        razorpayPaymentId: payId,
        razorpaySubscriptionId: subId,
        razorpaySignature: validSig,
      });
    expect(verified.status).toBe(200);
    expect(verified.body.data.subscription.effectivePlan).toBe('pro');
    expect(await PaymentTransaction.countDocuments({ providerPaymentId: payId })).toBe(1);

    // Payment history returns the transaction
    const history = await request(app)
      .get('/api/v1/billing/payments')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(history.status).toBe(200);
    expect(history.body.data.items).toHaveLength(1);
    expect(history.body.data.items[0].amount).toBe(49900);
  });

  it('verifies raw-body webhook signatures, deduplicates concurrent deliveries, and ignores out-of-order events', async () => {
    const user = await registerUser('webhook@flowpilot.dev');
    await Subscription.updateOne(
      { userId: user.userId },
      {
        $set: {
          plan: 'free',
          status: 'active',
          provider: 'mock',
          pendingPlan: 'business',
          pendingProviderSubscriptionId: 'sub_test_wh_001',
        },
      },
    );

    const payloadObj = {
      event: 'subscription.charged',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        subscription: {
          entity: {
            id: 'sub_test_wh_001',
            status: 'active',
            current_start: Math.floor(Date.now() / 1000),
            current_end: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60,
            notes: { plan: 'business' },
          },
        },
        payment: {
          entity: {
            id: 'pay_test_wh_001',
            amount: 149900,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    };
    const rawBody = JSON.stringify(payloadObj);
    const validSignature = computeHmacSha256Hex(rawBody, TEST_WEBHOOK_SECRET);

    // Missing signature rejected
    const missingSig = await request(app)
      .post('/api/v1/billing/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .send(rawBody);
    expect(missingSig.status).toBe(401);

    // Invalid signature rejected
    const wrongSig = await request(app)
      .post('/api/v1/billing/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', '0'.repeat(64))
      .send(rawBody);
    expect(wrongSig.status).toBe(401);

    // Concurrent duplicate webhook deliveries create only ONE event & ONE payment
    const [wh1, wh2] = await Promise.all([
      request(app)
        .post('/api/v1/billing/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', validSignature)
        .set('X-Razorpay-Event-Id', 'evt_wh_unique_001')
        .send(rawBody),
      request(app)
        .post('/api/v1/billing/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', validSignature)
        .set('X-Razorpay-Event-Id', 'evt_wh_unique_001')
        .send(rawBody),
    ]);

    expect(wh1.status).toBe(200);
    expect(wh2.status).toBe(200);
    expect(await WebhookEvent.countDocuments({ providerEventId: 'evt_wh_unique_001' })).toBe(1);
    expect(await PaymentTransaction.countDocuments({ providerPaymentId: 'pay_test_wh_001' })).toBe(1);

    const upgradedSub = await Subscription.findOne({ userId: user.userId });
    expect(upgradedSub?.plan).toBe('business');
    expect(upgradedSub?.status).toBe('active');

    // Older out-of-order cancellation event MUST NOT overwrite newer active state
    const olderCancelObj = {
      event: 'subscription.cancelled',
      created_at: payloadObj.created_at - 3600,
      payload: {
        subscription: {
          entity: {
            id: 'sub_test_wh_001',
            status: 'cancelled',
          },
        },
      },
    };
    const olderRaw = JSON.stringify(olderCancelObj);
    const olderSig = computeHmacSha256Hex(olderRaw, TEST_WEBHOOK_SECRET);
    await request(app)
      .post('/api/v1/billing/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', olderSig)
      .set('X-Razorpay-Event-Id', 'evt_wh_older_cancel')
      .send(olderRaw);

    const stillActive = await Subscription.findOne({ userId: user.userId });
    expect(stillActive?.status).toBe('active');
    expect(stillActive?.plan).toBe('business');
  });

  it('handles Business downgrade to Free with 40 websites and expiration fallback', async () => {
    const user = await registerUser('downgrade@flowpilot.dev');
    await Subscription.updateOne(
      { userId: user.userId },
      {
        $set: {
          plan: 'business',
          status: 'active',
          provider: 'mock',
          providerSubscriptionId: 'sub_biz_down_1',
        },
      },
    );

    const baseTime = new Date('2026-01-01T00:00:00.000Z').getTime();
    await Website.insertMany(
      Array.from({ length: 40 }, (_, i) => ({
        userId: user.userId,
        name: `Site ${i + 1}`,
        url: `https://d-${i + 1}.example.com`,
        normalizedUrl: `https://d-${i + 1}.example.com`,
        hostname: `d-${i + 1}.example.com`,
        status: 'active',
        scheduleIntervalMinutes: 15,
        createdAt: new Date(baseTime + i * 1000),
      })),
    );

    const downRes = await request(app)
      .post('/api/v1/billing/change-plan')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ plan: 'free' });

    expect(downRes.status).toBe(200);
    expect(downRes.body.data.action).toBe('downgraded');
    expect(await Website.countDocuments({ userId: user.userId, status: 'active' })).toBe(1);
    expect(
      await Website.countDocuments({
        userId: user.userId,
        status: 'paused',
        pauseReason: 'plan_limit',
      }),
    ).toBe(39);

    // Expired paid subscription resolves to Free even without webhook
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    expect(resolveEffectivePlan('business', 'active', yesterday)).toBe('free');
  });
});
