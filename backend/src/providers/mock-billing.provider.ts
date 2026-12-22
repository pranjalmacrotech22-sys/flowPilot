import crypto from 'node:crypto';
import { env } from '../config/env';
import type { SubscriptionPlan } from '../constants/domain';
import { PLAN_CONFIG } from '../constants/plans';
import {
  computeHmacSha256Hex,
  normalizeRazorpayWebhookPayload,
  timingSafeHexEqual,
  type BillingProvider,
  type NormalizedWebhookEvent,
  type ProviderPaymentRecord,
  type ProviderSubscriptionRecord,
} from './billing.provider';

/**
 * Explicit mock billing provider for local/offline assessment verification when
 * Razorpay Test Mode credentials are not configured.
 * Uses the exact same checkout verification, webhook normalization, state machine,
 * and entitlement services as `RazorpayBillingProvider`.
 */
export class MockBillingProvider implements BillingProvider {
  public readonly name = 'mock' as const;
  public readonly isMock = true;
  private readonly secret: string;

  constructor(secret?: string) {
    this.secret = secret ?? env.RAZORPAY_KEY_SECRET ?? env.JWT_ACCESS_SECRET;
  }

  getPublicKeyId(): string | null {
    return null;
  }

  async createSubscription(input: {
    userId: string;
    plan: Exclude<SubscriptionPlan, 'free'>;
  }) {
    const planConfig = PLAN_CONFIG[input.plan];
    const providerSubscriptionId = `mock_sub_${crypto.randomBytes(8).toString('hex')}`;

    return {
      providerSubscriptionId,
      providerPlanId: `mock_plan_${input.plan}`,
      amount: planConfig.demoMonthlyPriceMinor,
      currency: env.BILLING_CURRENCY,
      shortUrl: null,
    };
  }

  async fetchSubscription(
    providerSubscriptionId: string,
  ): Promise<ProviderSubscriptionRecord> {
    const now = new Date();
    return {
      providerSubscriptionId,
      providerCustomerId: null,
      status: 'active',
      currentPeriodStart: now,
      currentPeriodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      cancelAtPeriodEnd: false,
      cancelledAt: null,
    };
  }

  async updateSubscription(
    providerSubscriptionId: string,
  ): Promise<ProviderSubscriptionRecord> {
    return this.fetchSubscription(providerSubscriptionId);
  }

  async cancelSubscription(
    providerSubscriptionId: string,
    cancelAtCycleEnd: boolean,
  ): Promise<ProviderSubscriptionRecord> {
    const now = new Date();
    return {
      providerSubscriptionId,
      providerCustomerId: null,
      status: cancelAtCycleEnd ? 'active' : 'cancelled',
      currentPeriodStart: now,
      currentPeriodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      cancelAtPeriodEnd: cancelAtCycleEnd,
      cancelledAt: now,
    };
  }

  async fetchPayment(providerPaymentId: string): Promise<ProviderPaymentRecord> {
    return {
      providerPaymentId,
      providerOrderId: null,
      amount: 0,
      currency: env.BILLING_CURRENCY,
      status: 'successful',
      failureReason: null,
      paidAt: new Date(),
    };
  }

  signMockCheckout(storedSubscriptionId: string, paymentId: string): string {
    return computeHmacSha256Hex(`${paymentId}|${storedSubscriptionId}`, this.secret);
  }

  verifyCheckoutSignature(input: {
    storedSubscriptionId: string;
    paymentId: string;
    signature: string;
  }): boolean {
    const expected = computeHmacSha256Hex(
      `${input.paymentId}|${input.storedSubscriptionId}`,
      this.secret,
    );
    return timingSafeHexEqual(expected, input.signature);
  }

  verifyWebhookSignature(rawBody: Buffer, signature: string): boolean {
    const webhookSecret = env.RAZORPAY_WEBHOOK_SECRET ?? this.secret;
    const expected = computeHmacSha256Hex(rawBody, webhookSecret);
    return timingSafeHexEqual(expected, signature);
  }

  normalizeWebhookEvent(
    payload: Record<string, unknown>,
    eventIdHeader?: string,
  ): NormalizedWebhookEvent {
    return normalizeRazorpayWebhookPayload(payload, eventIdHeader);
  }
}
