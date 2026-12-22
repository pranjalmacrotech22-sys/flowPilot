import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../config/env';
import type { SubscriptionPlan } from '../constants/domain';
import { ERROR_CODES, HTTP_STATUS } from '../constants/http';
import { PLAN_CONFIG, SUBSCRIPTION_PLANS_ORDER } from '../constants/plan-catalog';
import { PaymentTransaction, Subscription, User, WebhookEvent } from '../models';
import { getBillingProvider } from '../providers/billing-provider.factory';
import { MockBillingProvider } from '../providers/mock-billing.provider';
import { AppError } from '../utils/app-error';
import { isMongoDuplicateKeyError } from '../utils/database';
import { getBillingSubscription } from './dashboard.service';
import { resolveEffectivePlan } from './plan-policy.service';
import {
  applySubscriptionEntitlements,
  ensureDefaultSubscription,
} from './subscription-entitlement.service';

const PENDING_CHECKOUT_REUSE_MS = 30 * 60 * 1000;
const STALE_WEBHOOK_LOCK_MS = 5 * 60 * 1000;

function toObjectId(id: string): mongoose.Types.ObjectId {
  return new mongoose.Types.ObjectId(id);
}

export function getBillingPlans() {
  const provider = getBillingProvider();
  return {
    providerMode: provider.isMock ? 'mock' : 'test',
    provider: provider.name,
    currency: env.BILLING_CURRENCY,
    razorpayKeyId: provider.isMock ? null : provider.getPublicKeyId(),
    plans: SUBSCRIPTION_PLANS_ORDER.map((planKey) => PLAN_CONFIG[planKey]),
  };
}

export async function createCheckoutSession(
  userId: string,
  targetPlan: Exclude<SubscriptionPlan, 'free'>,
) {
  const uid = toObjectId(userId);
  const provider = getBillingProvider();
  const [user, existingSub] = await Promise.all([
    User.findById(uid).select('email status').lean(),
    ensureDefaultSubscription(uid),
  ]);

  if (!user || user.status !== 'active') {
    throw AppError.forbidden('Account is not eligible for checkout');
  }

  const effectivePlan = resolveEffectivePlan(
    existingSub.plan,
    existingSub.status,
    existingSub.currentPeriodEnd,
  );

  if (effectivePlan === targetPlan && existingSub.status === 'active') {
    throw new AppError(
      `You are already subscribed to the ${targetPlan} plan`,
      HTTP_STATUS.CONFLICT,
      ERROR_CODES.CONFLICT,
    );
  }

  const now = new Date();
  const canReusePending =
    existingSub.pendingPlan === targetPlan &&
    Boolean(existingSub.pendingProviderSubscriptionId) &&
    Boolean(existingSub.pendingCheckoutCreatedAt) &&
    now.getTime() - (existingSub.pendingCheckoutCreatedAt?.getTime() ?? 0) <
      PENDING_CHECKOUT_REUSE_MS;

  if (canReusePending && existingSub.pendingProviderSubscriptionId) {
    const planConfig = PLAN_CONFIG[targetPlan];
    const mockPaymentId = provider.isMock
      ? `mock_pay_${crypto.randomBytes(6).toString('hex')}`
      : undefined;
    const mockSignature =
      provider instanceof MockBillingProvider && mockPaymentId
        ? provider.signMockCheckout(
            existingSub.pendingProviderSubscriptionId,
            mockPaymentId,
          )
        : undefined;

    return {
      reused: true,
      providerMode: provider.isMock ? 'mock' : 'test',
      provider: provider.name,
      keyId: provider.getPublicKeyId(),
      subscriptionId: existingSub.pendingProviderSubscriptionId,
      plan: targetPlan,
      amount: planConfig.demoMonthlyPriceMinor,
      currency: env.BILLING_CURRENCY,
      mockCheckout:
        provider.isMock && mockPaymentId && mockSignature
          ? { paymentId: mockPaymentId, signature: mockSignature }
          : undefined,
    };
  }

  // Create provider subscription using strictly server-derived pricing/plan IDs
  const created = await provider.createSubscription({
    userId: uid.toString(),
    plan: targetPlan,
    email: user.email,
  });

  await Subscription.updateOne(
    { _id: existingSub._id },
    {
      $set: {
        provider: provider.name,
        pendingPlan: targetPlan,
        pendingProviderSubscriptionId: created.providerSubscriptionId,
        pendingCheckoutCreatedAt: now,
      },
    },
  );

  const mockPaymentId = provider.isMock
    ? `mock_pay_${crypto.randomBytes(6).toString('hex')}`
    : undefined;
  const mockSignature =
    provider instanceof MockBillingProvider && mockPaymentId
      ? provider.signMockCheckout(created.providerSubscriptionId, mockPaymentId)
      : undefined;

  return {
    reused: false,
    providerMode: provider.isMock ? 'mock' : 'test',
    provider: provider.name,
    keyId: provider.getPublicKeyId(),
    subscriptionId: created.providerSubscriptionId,
    plan: targetPlan,
    amount: created.amount,
    currency: created.currency,
    shortUrl: created.shortUrl,
    mockCheckout:
      provider.isMock && mockPaymentId && mockSignature
        ? { paymentId: mockPaymentId, signature: mockSignature }
        : undefined,
  };
}

export async function verifyCheckoutPayment(
  userId: string,
  input: {
    razorpayPaymentId: string;
    razorpaySubscriptionId: string;
    razorpaySignature: string;
  },
) {
  const uid = toObjectId(userId);
  const provider = getBillingProvider();
  const subscription = await Subscription.findOne({ userId: uid });

  if (!subscription) {
    throw AppError.notFound('Subscription record not found');
  }

  // Confirm the submitted subscription ID matches the server-stored pending or current ID
  const matchesPending =
    subscription.pendingProviderSubscriptionId === input.razorpaySubscriptionId;
  const matchesCurrent =
    subscription.providerSubscriptionId === input.razorpaySubscriptionId;

  if (!matchesPending && !matchesCurrent) {
    throw AppError.forbidden('Subscription does not belong to this account');
  }

  const storedSubscriptionId = input.razorpaySubscriptionId;
  const signatureValid = provider.verifyCheckoutSignature({
    storedSubscriptionId,
    paymentId: input.razorpayPaymentId,
    signature: input.razorpaySignature,
  });

  if (!signatureValid) {
    throw AppError.badRequest('Invalid checkout payment signature');
  }

  // Reject payment ID reuse across different users/records
  const existingTx = await PaymentTransaction.findOne({
    provider: provider.name,
    providerPaymentId: input.razorpayPaymentId,
  });
  if (existingTx && existingTx.userId.toString() !== uid.toString()) {
    throw AppError.forbidden('Payment identifier has already been used');
  }

  // Reconcile authoritative state from provider
  const authoritative = await provider.fetchSubscription(storedSubscriptionId);
  const activatedPlan: SubscriptionPlan =
    (matchesPending ? subscription.pendingPlan : subscription.plan) ?? subscription.plan;
  const now = new Date();
  const planConfig = PLAN_CONFIG[activatedPlan];

  const dbSession = await mongoose.startSession();
  try {
    await dbSession.withTransaction(async () => {
      const updateSet: Record<string, unknown> = {
        provider: provider.name,
        providerSubscriptionId: storedSubscriptionId,
        providerCustomerId:
          authoritative.providerCustomerId ?? subscription.providerCustomerId,
        status: authoritative.status,
        currentPeriodStart: authoritative.currentPeriodStart ?? now,
        currentPeriodEnd:
          authoritative.currentPeriodEnd ??
          new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
        cancelAtPeriodEnd: authoritative.cancelAtPeriodEnd,
        lastProviderEventAt: now,
      };

      if (authoritative.status === 'active') {
        updateSet.plan = activatedPlan;
        updateSet.pendingPlan = null;
        updateSet.pendingProviderSubscriptionId = null;
        updateSet.pendingCheckoutCreatedAt = null;
        updateSet.cancelledAt = null;
      }

      await Subscription.updateOne(
        { _id: subscription._id },
        { $set: updateSet },
        { session: dbSession },
      );

      if (!existingTx) {
        await PaymentTransaction.create(
          [
            {
              userId: uid,
              subscriptionId: subscription._id,
              provider: provider.name,
              providerPaymentId: input.razorpayPaymentId,
              providerOrderId: null,
              amount: planConfig.demoMonthlyPriceMinor,
              currency: env.BILLING_CURRENCY,
              status: authoritative.status === 'active' ? 'successful' : 'pending',
              failureReason: null,
              paidAt: authoritative.status === 'active' ? now : null,
            },
          ],
          { session: dbSession },
        );
      }
    });
  } catch (error) {
    if (!isMongoDuplicateKeyError(error)) {
      throw error;
    }
  } finally {
    await dbSession.endSession();
  }

  await applySubscriptionEntitlements(uid, now);
  return getBillingSubscription(userId);
}

export async function changePlan(userId: string, targetPlan: SubscriptionPlan) {
  const uid = toObjectId(userId);
  const provider = getBillingProvider();
  const subscription = await ensureDefaultSubscription(uid);

  const effectivePlan = resolveEffectivePlan(
    subscription.plan,
    subscription.status,
    subscription.currentPeriodEnd,
  );

  if (effectivePlan === targetPlan) {
    throw new AppError(
      `Account is already on the ${targetPlan} plan`,
      HTTP_STATUS.CONFLICT,
      ERROR_CODES.CONFLICT,
    );
  }

  // Upgrades or switching from Free to a paid plan always go through verified checkout
  if (targetPlan === 'business' || (targetPlan === 'pro' && effectivePlan === 'free')) {
    return {
      action: 'checkout_required' as const,
      checkout: await createCheckoutSession(userId, targetPlan),
    };
  }

  // Downgrade to Free: cancel provider subscription if active, apply Free entitlements
  if (targetPlan === 'free') {
    if (subscription.providerSubscriptionId && subscription.status === 'active') {
      const updated = await provider.cancelSubscription(
        subscription.providerSubscriptionId,
        false,
      );
      subscription.status = updated.status;
      subscription.cancelledAt = updated.cancelledAt ?? new Date();
      subscription.cancelAtPeriodEnd = false;
    }
    subscription.plan = 'free';
    subscription.status = 'active';
    subscription.pendingPlan = null;
    subscription.pendingProviderSubscriptionId = null;
    subscription.pendingCheckoutCreatedAt = null;
    await subscription.save();

    const entitlements = await applySubscriptionEntitlements(uid);
    return {
      action: 'downgraded' as const,
      entitlements,
      billing: await getBillingSubscription(userId),
    };
  }

  // Downgrade Business -> Pro
  if (subscription.providerSubscriptionId) {
    await provider.updateSubscription(subscription.providerSubscriptionId, 'pro');
  }
  subscription.plan = 'pro';
  subscription.status = 'active';
  await subscription.save();

  const entitlements = await applySubscriptionEntitlements(uid);
  return {
    action: 'downgraded' as const,
    entitlements,
    billing: await getBillingSubscription(userId),
  };
}

export async function cancelCurrentSubscription(
  userId: string,
  cancelAtCycleEnd: boolean,
) {
  const uid = toObjectId(userId);
  const provider = getBillingProvider();
  const subscription = await ensureDefaultSubscription(uid);

  if (subscription.plan === 'free' || !subscription.providerSubscriptionId) {
    throw AppError.badRequest('There is no active paid subscription to cancel');
  }

  const cancelled = await provider.cancelSubscription(
    subscription.providerSubscriptionId,
    cancelAtCycleEnd,
  );

  subscription.cancelAtPeriodEnd = cancelAtCycleEnd;
  subscription.cancelledAt = cancelled.cancelledAt ?? new Date();
  if (!cancelAtCycleEnd) {
    subscription.status = 'cancelled';
    subscription.plan = 'free';
  }
  subscription.lastProviderEventAt = new Date();
  await subscription.save();

  if (!cancelAtCycleEnd) {
    await applySubscriptionEntitlements(uid);
  }

  return getBillingSubscription(userId);
}

export async function listPayments(
  userId: string,
  params: { page: number; limit: number },
) {
  const uid = toObjectId(userId);
  const skip = (params.page - 1) * params.limit;

  const [items, total] = await Promise.all([
    PaymentTransaction.find({ userId: uid })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(params.limit)
      .select('provider providerPaymentId amount currency status failureReason paidAt createdAt')
      .lean(),
    PaymentTransaction.countDocuments({ userId: uid }),
  ]);

  return {
    items: items.map((tx) => ({
      id: tx._id.toString(),
      provider: tx.provider,
      providerPaymentId: tx.providerPaymentId,
      amount: tx.amount,
      currency: tx.currency,
      status: tx.status,
      failureReason: tx.failureReason,
      paidAt: tx.paidAt,
      createdAt: tx.createdAt,
    })),
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
}

export async function processRazorpayWebhook(input: {
  rawBody: Buffer;
  signature: string | undefined;
  eventIdHeader?: string;
}) {
  const provider = getBillingProvider();

  if (!input.signature || !provider.verifyWebhookSignature(input.rawBody, input.signature)) {
    throw AppError.unauthorized('Invalid webhook signature');
  }

  let parsedPayload: Record<string, unknown>;
  try {
    parsedPayload = JSON.parse(input.rawBody.toString('utf8')) as Record<string, unknown>;
  } catch {
    throw AppError.badRequest('Malformed webhook JSON payload');
  }

  const normalized = provider.normalizeWebhookEvent(parsedPayload, input.eventIdHeader);
  const payloadHash = crypto.createHash('sha256').update(input.rawBody).digest('hex');
  const now = new Date();
  const staleThreshold = new Date(now.getTime() - STALE_WEBHOOK_LOCK_MS);

  // Atomically register or reclaim the webhook event for idempotent processing
  let webhookDoc = null;
  try {
    webhookDoc = await WebhookEvent.create({
      provider: provider.name,
      providerEventId: normalized.eventId,
      eventType: normalized.eventType,
      status: 'processing',
      payloadHash,
      attemptCount: 1,
      receivedAt: now,
    });
  } catch (error) {
    if (!isMongoDuplicateKeyError(error)) {
      throw error;
    }

    const existing = await WebhookEvent.findOne({
      provider: provider.name,
      providerEventId: normalized.eventId,
    });

    if (existing?.status === 'processed') {
      return { status: 'duplicate' as const, eventId: normalized.eventId };
    }

    webhookDoc = await WebhookEvent.findOneAndUpdate(
      {
        provider: provider.name,
        providerEventId: normalized.eventId,
        $or: [
          { status: 'failed' },
          { status: 'received' },
          { status: 'processing', updatedAt: { $lt: staleThreshold } },
        ],
      },
      {
        $set: { status: 'processing', errorMessage: null },
        $inc: { attemptCount: 1 },
      },
      { new: true },
    );

    if (!webhookDoc) {
      return { status: 'duplicate' as const, eventId: normalized.eventId };
    }
  }

  try {
    if (normalized.providerSubscriptionId) {
      const subscription = await Subscription.findOne({
        $or: [
          { providerSubscriptionId: normalized.providerSubscriptionId },
          { pendingProviderSubscriptionId: normalized.providerSubscriptionId },
        ],
      });

      if (subscription) {
        // Ignore out-of-order events older than last applied authoritative event
        const isOutOfOrder =
          Boolean(subscription.lastProviderEventAt) &&
          normalized.occurredAt.getTime() <
            (subscription.lastProviderEventAt?.getTime() ?? 0);

        if (!isOutOfOrder) {
          const updateFields: Record<string, unknown> = {
            lastProviderEventAt: normalized.occurredAt,
            providerSubscriptionId: normalized.providerSubscriptionId,
          };

          if (normalized.providerCustomerId) {
            updateFields.providerCustomerId = normalized.providerCustomerId;
          }
          if (normalized.subscriptionStatus) {
            updateFields.status = normalized.subscriptionStatus;
          }
          if (normalized.currentPeriodStart) {
            updateFields.currentPeriodStart = normalized.currentPeriodStart;
          }
          if (normalized.currentPeriodEnd) {
            updateFields.currentPeriodEnd = normalized.currentPeriodEnd;
          }
          if (normalized.cancelAtPeriodEnd !== null) {
            updateFields.cancelAtPeriodEnd = normalized.cancelAtPeriodEnd;
          }
          if (normalized.targetPlan) {
            updateFields.plan = normalized.targetPlan;
          } else if (
            normalized.subscriptionStatus === 'active' &&
            subscription.pendingPlan
          ) {
            updateFields.plan = subscription.pendingPlan;
            updateFields.pendingPlan = null;
            updateFields.pendingProviderSubscriptionId = null;
            updateFields.pendingCheckoutCreatedAt = null;
          }

          await Subscription.updateOne(
            { _id: subscription._id },
            { $set: updateFields },
          );

          await applySubscriptionEntitlements(subscription.userId, now);
        }

        // Persist payment record idempotently when present
        if (normalized.payment) {
          try {
            await PaymentTransaction.create({
              userId: subscription.userId,
              subscriptionId: subscription._id,
              provider: provider.name,
              providerPaymentId: normalized.payment.providerPaymentId,
              providerOrderId: normalized.payment.providerOrderId,
              amount: normalized.payment.amount,
              currency: normalized.payment.currency,
              status: normalized.payment.status,
              failureReason: normalized.payment.failureReason,
              paidAt: normalized.payment.paidAt,
            });
          } catch (txError) {
            if (!isMongoDuplicateKeyError(txError)) {
              throw txError;
            }
          }
        }
      }
    }

    await WebhookEvent.updateOne(
      { _id: webhookDoc._id },
      { $set: { status: 'processed', processedAt: new Date(), errorMessage: null } },
    );

    return { status: 'processed' as const, eventId: normalized.eventId };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Webhook processing failed';
    await WebhookEvent.updateOne(
      { _id: webhookDoc._id },
      { $set: { status: 'failed', errorMessage: message.slice(0, 1000) } },
    );
    throw error;
  }
}
