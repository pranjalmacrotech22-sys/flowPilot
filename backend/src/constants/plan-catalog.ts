import { PLAN_CONFIG } from './plans';
import type { SubscriptionPlan } from './domain';

export { PLAN_CONFIG };

export const SUBSCRIPTION_PLANS_ORDER: readonly SubscriptionPlan[] = [
  'free',
  'pro',
  'business',
] as const;
