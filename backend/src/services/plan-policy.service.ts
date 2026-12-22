import type { SubscriptionPlan, SubscriptionStatus } from '../constants/domain';
import { DEFAULT_PLAN, PLAN_CONFIG, type PlanLimits } from '../constants/plans';

/**
 * Returns the effective plan whose entitlements apply right now.
 * Only an `active` paid subscription grants paid entitlements; all other
 * lifecycle states (`pending`, `past_due`, `cancelled`, `expired`) fall back
 * to the Free plan until verified provider events restore active status.
 */
export function resolveEffectivePlan(
  plan: SubscriptionPlan,
  status: SubscriptionStatus,
): SubscriptionPlan {
  if (plan === 'free') {
    return 'free';
  }
  return status === 'active' ? plan : DEFAULT_PLAN;
}

export function getPlanLimits(plan: SubscriptionPlan): PlanLimits {
  return PLAN_CONFIG[plan];
}

export function canAddWebsite(plan: SubscriptionPlan, currentActiveCount: number): boolean {
  const { maxWebsites } = getPlanLimits(plan);
  if (maxWebsites === null) {
    return true;
  }
  return currentActiveCount < maxWebsites;
}

export function canActivateWebsite(
  plan: SubscriptionPlan,
  currentActiveCount: number,
): boolean {
  return canAddWebsite(plan, currentActiveCount);
}

export function getMinimumScheduleInterval(plan: SubscriptionPlan): number {
  return getPlanLimits(plan).minAuditIntervalMinutes;
}

export function canSetAuditSchedule(
  plan: SubscriptionPlan,
  intervalMinutes: number,
): boolean {
  if (!Number.isInteger(intervalMinutes) || intervalMinutes <= 0) {
    return false;
  }
  return intervalMinutes >= getMinimumScheduleInterval(plan);
}

export function canGenerateAIRecommendations(plan: SubscriptionPlan): boolean {
  return getPlanLimits(plan).aiRecommendationsEnabled;
}

export function getJobPriority(plan: SubscriptionPlan): number {
  return getPlanLimits(plan).jobPriority;
}
