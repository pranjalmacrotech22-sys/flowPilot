import { env } from '../config/env';
import type { BillingProvider } from './billing.provider';
import { MockBillingProvider } from './mock-billing.provider';
import { RazorpayBillingProvider } from './razorpay-billing.provider';

let cachedProvider: BillingProvider | null = null;

export function getBillingProvider(): BillingProvider {
  if (cachedProvider) {
    return cachedProvider;
  }

  cachedProvider =
    env.BILLING_PROVIDER === 'mock'
      ? new MockBillingProvider()
      : new RazorpayBillingProvider();

  return cachedProvider;
}

export function setBillingProviderForTesting(provider: BillingProvider | null): void {
  cachedProvider = provider;
}
