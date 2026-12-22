import mongoose, { type ClientSession, type Types } from 'mongoose';
import type { SubscriptionPlan } from '../constants/domain';
import { DEFAULT_PLAN } from '../constants/plans';
import { Subscription, User, Website } from '../models';
import { AppError } from '../utils/app-error';
import {
  canGenerateAIRecommendations,
  getJobPriority,
  getMinimumScheduleInterval,
  getPlanLimits,
  resolveEffectivePlan,
} from './plan-policy.service';

export interface ApplyEntitlementsResult {
  userId: string;
  effectivePlan: SubscriptionPlan;
  keptActiveWebsiteIds: string[];
  pausedWebsiteIds: string[];
  adjustedScheduleWebsiteIds: string[];
}

/**
 * Idempotently ensures a user has a default Free subscription record.
 */
export async function ensureDefaultSubscription(
  userId: Types.ObjectId,
  session?: ClientSession,
) {
  const existing = await Subscription.findOne({ userId }).session(session ?? null);
  if (existing) {
    return existing;
  }

  const [created] = await Subscription.create(
    [
      {
        userId,
        plan: DEFAULT_PLAN,
        status: 'active',
        provider: 'none',
      },
    ],
    session ? { session } : undefined,
  );

  if (!created) {
    throw new AppError('Failed to initialize default subscription');
  }

  return created;
}

/**
 * Deterministically and idempotently applies the user's effective subscription
 * entitlements across their websites inside a MongoDB transaction.
 *
 * Downgrade policy:
 * - All website records, audit reports, and historical AI recommendations are preserved.
 * - Oldest eligible active websites (sorted by `createdAt ASC, _id ASC`) remain active.
 * - Excess active websites are paused with `pauseReason = 'plan_limit'` and `nextAuditAt = null`.
 * - Incompatible `scheduleIntervalMinutes` are raised to the plan minimum.
 * - Manually paused websites are NEVER automatically reactivated on upgrade.
 */
export async function applySubscriptionEntitlements(
  userId: Types.ObjectId,
  now: Date = new Date(),
): Promise<ApplyEntitlementsResult> {
  const session = await mongoose.startSession();
  let result: ApplyEntitlementsResult | null = null;

  try {
    await session.withTransaction(async () => {
      const subscription = await Subscription.findOne({ userId }).session(session);
      const effectivePlan = subscription
        ? resolveEffectivePlan(subscription.plan, subscription.status)
        : DEFAULT_PLAN;

      const limits = getPlanLimits(effectivePlan);
      const minInterval = getMinimumScheduleInterval(effectivePlan);

      const activeWebsites = await Website.find({
        userId,
        deletedAt: null,
        status: 'active',
      })
        .sort({ createdAt: 1, _id: 1 })
        .session(session);

      const keptActiveWebsites =
        limits.maxWebsites === null
          ? activeWebsites
          : activeWebsites.slice(0, limits.maxWebsites);
      const excessWebsites =
        limits.maxWebsites === null ? [] : activeWebsites.slice(limits.maxWebsites);

      const pausedWebsiteIds: string[] = [];
      if (excessWebsites.length > 0) {
        const idsToPause = excessWebsites.map((site) => site._id);
        await Website.updateMany(
          { _id: { $in: idsToPause }, userId, status: 'active' },
          {
            $set: {
              status: 'paused',
              pauseReason: 'plan_limit',
              nextAuditAt: null,
            },
          },
          { session },
        );
        pausedWebsiteIds.push(...idsToPause.map((id) => id.toString()));
      }

      const adjustedScheduleWebsiteIds: string[] = [];
      for (const site of keptActiveWebsites) {
        if (site.scheduleIntervalMinutes < minInterval) {
          const nextAuditAt = new Date(now.getTime() + minInterval * 60 * 1000);
          await Website.updateOne(
            { _id: site._id, userId },
            {
              $set: {
                scheduleIntervalMinutes: minInterval,
                nextAuditAt,
              },
            },
            { session },
          );
          adjustedScheduleWebsiteIds.push(site._id.toString());
        }
      }

      result = {
        userId: userId.toString(),
        effectivePlan,
        keptActiveWebsiteIds: keptActiveWebsites.map((site) => site._id.toString()),
        pausedWebsiteIds,
        adjustedScheduleWebsiteIds,
      };
    });
  } finally {
    await session.endSession();
  }

  if (!result) {
    throw new AppError('Failed to apply subscription entitlements');
  }

  return result;
}

export interface ExecutionEntitlementCheck {
  allowed: boolean;
  reason?: 'user_not_found' | 'account_disabled' | 'website_not_found' | 'website_paused';
  effectivePlan: SubscriptionPlan;
  aiEnabled: boolean;
  priority: number;
}

/**
 * Rechecks user status, website status, and subscription entitlements before
 * executing a queued background audit job.
 */
export async function checkAuditExecutionEntitlement(
  userId: Types.ObjectId,
  websiteId: Types.ObjectId,
): Promise<ExecutionEntitlementCheck> {
  const [user, subscription, website] = await Promise.all([
    User.findById(userId).select('status').lean(),
    Subscription.findOne({ userId }).select('plan status').lean(),
    Website.findOne({ _id: websiteId, userId }).select('status').lean(),
  ]);

  const effectivePlan = subscription
    ? resolveEffectivePlan(subscription.plan, subscription.status)
    : DEFAULT_PLAN;

  if (!user) {
    return {
      allowed: false,
      reason: 'user_not_found',
      effectivePlan,
      aiEnabled: false,
      priority: getJobPriority(effectivePlan),
    };
  }

  if (user.status !== 'active') {
    return {
      allowed: false,
      reason: 'account_disabled',
      effectivePlan,
      aiEnabled: false,
      priority: getJobPriority(effectivePlan),
    };
  }

  if (!website) {
    return {
      allowed: false,
      reason: 'website_not_found',
      effectivePlan,
      aiEnabled: false,
      priority: getJobPriority(effectivePlan),
    };
  }

  if (website.status !== 'active') {
    return {
      allowed: false,
      reason: 'website_paused',
      effectivePlan,
      aiEnabled: canGenerateAIRecommendations(effectivePlan),
      priority: getJobPriority(effectivePlan),
    };
  }

  return {
    allowed: true,
    effectivePlan,
    aiEnabled: canGenerateAIRecommendations(effectivePlan),
    priority: getJobPriority(effectivePlan),
  };
}
