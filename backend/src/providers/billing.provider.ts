import crypto from 'node:crypto';
import type {
  PaymentProvider,
  PaymentTransactionStatus,
  SubscriptionPlan,
  SubscriptionStatus,
} from '../constants/domain';

export interface ProviderSubscriptionRecord {
  providerSubscriptionId: string;
  providerCustomerId: string | null;
  status: SubscriptionStatus;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  cancelledAt: Date | null;
}

export interface ProviderPaymentRecord {
  providerPaymentId: string;
  providerOrderId: string | null;
  amount: number;
  currency: string;
  status: PaymentTransactionStatus;
  failureReason: string | null;
  paidAt: Date | null;
}

export interface NormalizedWebhookEvent {
  eventId: string;
  eventType: string;
  occurredAt: Date;
  providerSubscriptionId: string | null;
  providerCustomerId: string | null;
  subscriptionStatus: SubscriptionStatus | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean | null;
  payment: ProviderPaymentRecord | null;
  targetPlan: SubscriptionPlan | null;
}

export interface BillingProvider {
  readonly name: PaymentProvider;
  readonly isMock: boolean;
  getPublicKeyId(): string | null;
  createSubscription(input: {
    userId: string;
    plan: Exclude<SubscriptionPlan, 'free'>;
    email: string;
  }): Promise<{
    providerSubscriptionId: string;
    providerPlanId: string;
    amount: number;
    currency: string;
    shortUrl: string | null;
  }>;
  fetchSubscription(providerSubscriptionId: string): Promise<ProviderSubscriptionRecord>;
  updateSubscription(
    providerSubscriptionId: string,
    targetPlan: Exclude<SubscriptionPlan, 'free'>,
  ): Promise<ProviderSubscriptionRecord>;
  cancelSubscription(
    providerSubscriptionId: string,
    cancelAtCycleEnd: boolean,
  ): Promise<ProviderSubscriptionRecord>;
  fetchPayment(providerPaymentId: string): Promise<ProviderPaymentRecord>;
  verifyCheckoutSignature(input: {
    storedSubscriptionId: string;
    paymentId: string;
    signature: string;
  }): boolean;
  verifyWebhookSignature(rawBody: Buffer, signature: string): boolean;
  normalizeWebhookEvent(
    payload: Record<string, unknown>,
    eventIdHeader?: string,
  ): NormalizedWebhookEvent;
}

export function computeHmacSha256Hex(payload: string | Buffer, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

export function timingSafeHexEqual(expectedHex: string, receivedHex: string): boolean {
  if (!/^[0-9a-fA-F]+$/.test(receivedHex) || expectedHex.length !== receivedHex.length) {
    return false;
  }

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const receivedBuf = Buffer.from(receivedHex, 'hex');
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

export function mapRazorpaySubscriptionStatus(rawStatus: string): SubscriptionStatus {
  switch (rawStatus) {
    case 'active':
    case 'authenticated':
      return 'active';
    case 'pending':
      return 'past_due';
    case 'halted':
      return 'past_due';
    case 'cancelled':
      return 'cancelled';
    case 'completed':
    case 'expired':
      return 'expired';
    default:
      return 'pending';
  }
}

export function unixToDate(value: unknown): Date | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return new Date(value * 1000);
  }
  return null;
}

export function normalizeRazorpayWebhookPayload(
  payload: Record<string, unknown>,
  eventIdHeader?: string,
): NormalizedWebhookEvent {
  const eventType = typeof payload.event === 'string' ? payload.event : 'unknown';
  const createdAt = unixToDate(payload.created_at) ?? new Date();

  const innerPayload = (payload.payload ?? {}) as Record<string, unknown>;
  const subEntity = (
    (innerPayload.subscription as { entity?: Record<string, unknown> } | undefined)?.entity ??
    null
  );
  const payEntity = (
    (innerPayload.payment as { entity?: Record<string, unknown> } | undefined)?.entity ??
    null
  );

  const providerSubscriptionId =
    typeof subEntity?.id === 'string' ? subEntity.id : null;
  const providerCustomerId =
    typeof subEntity?.customer_id === 'string' ? subEntity.customer_id : null;

  const rawSubStatus = typeof subEntity?.status === 'string' ? subEntity.status : null;
  let subscriptionStatus: SubscriptionStatus | null = rawSubStatus
    ? mapRazorpaySubscriptionStatus(rawSubStatus)
    : null;

  let cancelAtPeriodEnd: boolean | null = null;
  if (eventType === 'subscription.activated' || eventType === 'subscription.charged') {
    subscriptionStatus = 'active';
    cancelAtPeriodEnd = false;
  } else if (eventType === 'subscription.pending' || eventType === 'subscription.halted') {
    subscriptionStatus = 'past_due';
  } else if (eventType === 'subscription.cancelled') {
    subscriptionStatus = 'cancelled';
  } else if (eventType === 'subscription.completed') {
    subscriptionStatus = 'expired';
  }

  const notes = (subEntity?.notes ?? {}) as Record<string, unknown>;
  const rawPlanNote = typeof notes.plan === 'string' ? notes.plan : null;
  const targetPlan: SubscriptionPlan | null =
    rawPlanNote === 'pro' || rawPlanNote === 'business' || rawPlanNote === 'free'
      ? rawPlanNote
      : null;

  let payment: ProviderPaymentRecord | null = null;
  if (payEntity && typeof payEntity.id === 'string') {
    const rawPayStatus = typeof payEntity.status === 'string' ? payEntity.status : '';
    const status: PaymentTransactionStatus =
      rawPayStatus === 'captured' || eventType === 'subscription.charged'
        ? 'successful'
        : rawPayStatus === 'failed' || eventType === 'payment.failed'
          ? 'failed'
          : rawPayStatus === 'refunded'
            ? 'refunded'
            : 'pending';

    payment = {
      providerPaymentId: payEntity.id,
      providerOrderId: typeof payEntity.order_id === 'string' ? payEntity.order_id : null,
      amount: typeof payEntity.amount === 'number' ? Math.round(payEntity.amount) : 0,
      currency:
        typeof payEntity.currency === 'string'
          ? payEntity.currency.toUpperCase()
          : 'INR',
      status,
      failureReason:
        typeof payEntity.error_description === 'string'
          ? payEntity.error_description
          : null,
      paidAt:
        status === 'successful'
          ? unixToDate(payEntity.created_at) ?? createdAt
          : null,
    };
  }

  const fallbackIdSource = `${eventType}:${providerSubscriptionId ?? 'none'}:${payment?.providerPaymentId ?? 'none'}:${createdAt.getTime()}`;
  const eventId =
    eventIdHeader && eventIdHeader.trim().length > 0
      ? eventIdHeader.trim()
      : `derived_${crypto.createHash('sha256').update(fallbackIdSource).digest('hex').slice(0, 32)}`;

  return {
    eventId,
    eventType,
    occurredAt: createdAt,
    providerSubscriptionId,
    providerCustomerId,
    subscriptionStatus,
    currentPeriodStart: unixToDate(subEntity?.current_start),
    currentPeriodEnd: unixToDate(subEntity?.current_end),
    cancelAtPeriodEnd,
    payment,
    targetPlan,
  };
}
