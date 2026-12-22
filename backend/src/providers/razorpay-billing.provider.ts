import Razorpay from 'razorpay';
import { env } from '../config/env';
import type { SubscriptionPlan } from '../constants/domain';
import { PLAN_CONFIG } from '../constants/plans';
import { AppError } from '../utils/app-error';
import { ERROR_CODES, HTTP_STATUS } from '../constants/http';
import {
  computeHmacSha256Hex,
  mapRazorpaySubscriptionStatus,
  normalizeRazorpayWebhookPayload,
  timingSafeHexEqual,
  unixToDate,
  type BillingProvider,
  type NormalizedWebhookEvent,
  type ProviderPaymentRecord,
  type ProviderSubscriptionRecord,
} from './billing.provider';

function getPlanId(plan: Exclude<SubscriptionPlan, 'free'>): string {
  const planId =
    plan === 'pro' ? env.RAZORPAY_PRO_PLAN_ID : env.RAZORPAY_BUSINESS_PLAN_ID;
  if (!planId) {
    throw new AppError(
      `Razorpay ${plan} plan ID is not configured on the server`,
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      ERROR_CODES.INTERNAL_ERROR,
    );
  }
  return planId;
}

function mapRazorpayError(error: unknown, fallbackMessage: string): AppError {
  if (error instanceof AppError) {
    return error;
  }

  const rzpError = error as {
    statusCode?: number;
    error?: { description?: string; code?: string };
  } | null;

  const statusCode = rzpError?.statusCode;
  const description = rzpError?.error?.description;

  if (statusCode === 401) {
    return new AppError(
      'Razorpay authentication failed. Verify RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in backend/.env.',
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      ERROR_CODES.INTERNAL_ERROR,
    );
  }

  if (description) {
    return new AppError(
      `Razorpay error: ${description}`,
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.BAD_REQUEST,
    );
  }

  return new AppError(
    fallbackMessage,
    HTTP_STATUS.SERVICE_UNAVAILABLE,
    ERROR_CODES.INTERNAL_ERROR,
  );
}

export class RazorpayBillingProvider implements BillingProvider {
  public readonly name = 'razorpay' as const;
  public readonly isMock = false;
  private client: Razorpay | null = null;

  private getClient(): Razorpay {
    if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
      throw new AppError(
        'Razorpay Test Mode credentials are not configured on the server',
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        ERROR_CODES.INTERNAL_ERROR,
      );
    }

    if (!env.RAZORPAY_KEY_ID.startsWith('rzp_test_')) {
      throw new AppError(
        'Only Razorpay Test Mode keys are permitted',
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        ERROR_CODES.INTERNAL_ERROR,
      );
    }

    if (!this.client) {
      this.client = new Razorpay({
        key_id: env.RAZORPAY_KEY_ID,
        key_secret: env.RAZORPAY_KEY_SECRET,
      });
    }

    return this.client;
  }

  getPublicKeyId(): string | null {
    return env.RAZORPAY_KEY_ID ?? null;
  }

  async createSubscription(input: {
    userId: string;
    plan: Exclude<SubscriptionPlan, 'free'>;
    email: string;
  }) {
    const client = this.getClient();
    const providerPlanId = getPlanId(input.plan);
    const planConfig = PLAN_CONFIG[input.plan];

    try {
      const created = await client.subscriptions.create({
        plan_id: providerPlanId,
        total_count: 12,
        customer_notify: 0,
        notes: {
          userId: input.userId,
          plan: input.plan,
          email: input.email,
        },
      });

      return {
        providerSubscriptionId: created.id,
        providerPlanId,
        amount: planConfig.demoMonthlyPriceMinor,
        currency: env.BILLING_CURRENCY,
        shortUrl: created.short_url ?? null,
      };
    } catch (error) {
      throw mapRazorpayError(error, 'Failed to create Razorpay subscription');
    }
  }

  async fetchSubscription(
    providerSubscriptionId: string,
  ): Promise<ProviderSubscriptionRecord> {
    const client = this.getClient();
    const sub = await client.subscriptions.fetch(providerSubscriptionId);

    return {
      providerSubscriptionId: sub.id,
      providerCustomerId: sub.customer_id ?? null,
      status: mapRazorpaySubscriptionStatus(sub.status),
      currentPeriodStart: unixToDate(sub.current_start),
      currentPeriodEnd: unixToDate(sub.current_end),
      cancelAtPeriodEnd: Boolean(sub.end_at && sub.status === 'active'),
      cancelledAt: unixToDate(sub.ended_at),
    };
  }

  async updateSubscription(
    providerSubscriptionId: string,
    targetPlan: Exclude<SubscriptionPlan, 'free'>,
  ): Promise<ProviderSubscriptionRecord> {
    const client = this.getClient();
    const providerPlanId = getPlanId(targetPlan);
    const updated = await client.subscriptions.update(providerSubscriptionId, {
      plan_id: providerPlanId,
      schedule_change_at: 'cycle_end',
    });

    return {
      providerSubscriptionId: updated.id,
      providerCustomerId: updated.customer_id ?? null,
      status: mapRazorpaySubscriptionStatus(updated.status),
      currentPeriodStart: unixToDate(updated.current_start),
      currentPeriodEnd: unixToDate(updated.current_end),
      cancelAtPeriodEnd: false,
      cancelledAt: unixToDate(updated.ended_at),
    };
  }

  async cancelSubscription(
    providerSubscriptionId: string,
    cancelAtCycleEnd: boolean,
  ): Promise<ProviderSubscriptionRecord> {
    const client = this.getClient();
    const cancelled = await client.subscriptions.cancel(
      providerSubscriptionId,
      cancelAtCycleEnd,
    );

    return {
      providerSubscriptionId: cancelled.id,
      providerCustomerId: cancelled.customer_id ?? null,
      status: mapRazorpaySubscriptionStatus(cancelled.status),
      currentPeriodStart: unixToDate(cancelled.current_start),
      currentPeriodEnd: unixToDate(cancelled.current_end),
      cancelAtPeriodEnd: cancelAtCycleEnd,
      cancelledAt: unixToDate(cancelled.ended_at) ?? new Date(),
    };
  }

  async fetchPayment(providerPaymentId: string): Promise<ProviderPaymentRecord> {
    const client = this.getClient();
    const payment = await client.payments.fetch(providerPaymentId);

    const status =
      payment.status === 'captured'
        ? 'successful'
        : payment.status === 'failed'
          ? 'failed'
          : payment.status === 'refunded'
            ? 'refunded'
            : 'pending';

    return {
      providerPaymentId: payment.id,
      providerOrderId: payment.order_id ?? null,
      amount: typeof payment.amount === 'number' ? Math.round(payment.amount) : 0,
      currency: payment.currency?.toUpperCase() ?? env.BILLING_CURRENCY,
      status,
      failureReason: payment.error_description ?? null,
      paidAt:
        status === 'successful'
          ? unixToDate(payment.created_at) ?? new Date()
          : null,
    };
  }

  verifyCheckoutSignature(input: {
    storedSubscriptionId: string;
    paymentId: string;
    signature: string;
  }): boolean {
    if (!env.RAZORPAY_KEY_SECRET) {
      return false;
    }

    // Razorpay Subscriptions signature format: HMAC_SHA256(payment_id + "|" + subscription_id)
    const body = `${input.paymentId}|${input.storedSubscriptionId}`;
    const expected = computeHmacSha256Hex(body, env.RAZORPAY_KEY_SECRET);
    return timingSafeHexEqual(expected, input.signature);
  }

  verifyWebhookSignature(rawBody: Buffer, signature: string): boolean {
    if (!env.RAZORPAY_WEBHOOK_SECRET || !signature) {
      return false;
    }

    const expected = computeHmacSha256Hex(rawBody, env.RAZORPAY_WEBHOOK_SECRET);
    return timingSafeHexEqual(expected, signature);
  }

  normalizeWebhookEvent(
    payload: Record<string, unknown>,
    eventIdHeader?: string,
  ): NormalizedWebhookEvent {
    return normalizeRazorpayWebhookPayload(payload, eventIdHeader);
  }
}
