import type { Types } from 'mongoose';
import { env } from '../../config/env';
import type { AuditTrigger } from '../../constants/domain';
import { ERROR_CODES, HTTP_STATUS } from '../../constants/http';
import { AuditRun, Subscription, User, Website } from '../../models';
import {
  getJobPriority,
  getMinimumScheduleInterval,
  resolveEffectivePlan,
} from '../../services/plan-policy.service';
import { ensureDefaultSubscription } from '../../services/subscription-entitlement.service';
import { AppError } from '../../utils/app-error';
import { isMongoDuplicateKeyError } from '../../utils/database';

export function buildScheduledIdempotencyKey(
  websiteId: string | Types.ObjectId,
  scheduledFor: Date,
  trigger: AuditTrigger,
): string {
  // Minute-bucketed UTC key prevents duplicate scheduled occurrences across concurrent schedulers
  const bucket = scheduledFor.toISOString().slice(0, 16);
  return `${trigger}:${websiteId.toString()}:${bucket}`;
}

export interface ScheduleDueResult {
  scanned: number;
  queued: Array<{ auditRunId: string; priority: number }>;
  skipped: number;
}

/**
 * Finds active, non-deleted websites whose `nextAuditAt <= now`, creates
 * idempotent AuditRun records with subscription-derived priority, and advances
 * `nextAuditAt` (coalescing missed downtime occurrences into a single catch-up run).
 */
export async function scheduleDueAudits(
  now: Date = new Date(),
  batchSize: number = env.SCHEDULER_BATCH_SIZE,
): Promise<ScheduleDueResult> {
  const dueWebsites = await Website.find({
    status: 'active',
    deletedAt: null,
    nextAuditAt: { $lte: now },
  })
    .sort({ nextAuditAt: 1 })
    .limit(batchSize);

  const queued: Array<{ auditRunId: string; priority: number }> = [];
  let skipped = 0;

  for (const website of dueWebsites) {
    const [user, subscription] = await Promise.all([
      User.findById(website.userId).select('status').lean(),
      Subscription.findOne({ userId: website.userId }).lean(),
    ]);

    if (!user || user.status !== 'active') {
      skipped += 1;
      continue;
    }

    const effectivePlan = subscription
      ? resolveEffectivePlan(
          subscription.plan,
          subscription.status,
          subscription.currentPeriodEnd,
          now,
        )
      : 'free';

    const minInterval = getMinimumScheduleInterval(effectivePlan);
    const effectiveInterval = Math.max(website.scheduleIntervalMinutes, minInterval);
    const priority = getJobPriority(effectivePlan);

    // Avoid overlapping queued or running audits for the same website
    const activeRunExists = await AuditRun.exists({
      websiteId: website._id,
      status: { $in: ['queued', 'running'] },
    });

    const nextScheduledAt = new Date(now.getTime() + effectiveInterval * 60 * 1000);

    if (activeRunExists) {
      await Website.updateOne(
        { _id: website._id },
        {
          $set: {
            scheduleIntervalMinutes: effectiveInterval,
            nextAuditAt: nextScheduledAt,
          },
        },
      );
      skipped += 1;
      continue;
    }

    const scheduledFor = website.nextAuditAt ?? now;
    const idempotencyKey = buildScheduledIdempotencyKey(
      website._id,
      scheduledFor,
      'scheduled',
    );

    try {
      const run = await AuditRun.create({
        websiteId: website._id,
        userId: website.userId,
        idempotencyKey,
        trigger: 'scheduled',
        status: 'queued',
        priority,
        scheduledFor: now,
        maxAttempts: env.AUDIT_MAX_ATTEMPTS,
      });

      await Website.updateOne(
        { _id: website._id },
        {
          $set: {
            scheduleIntervalMinutes: effectiveInterval,
            nextAuditAt: nextScheduledAt,
          },
        },
      );

      queued.push({ auditRunId: run._id.toString(), priority });
    } catch (error) {
      if (isMongoDuplicateKeyError(error)) {
        skipped += 1;
      } else {
        throw error;
      }
    }
  }

  return { scanned: dueWebsites.length, queued, skipped };
}

/**
 * Queues a manual audit run for a user-owned website while enforcing active
 * account status, monitoring status, minimum subscription interval cooldown,
 * and single active audit per website.
 */
export async function queueManualAudit(
  userId: string,
  websiteId: string,
  now: Date = new Date(),
) {
  const website = await Website.findOne({
    _id: websiteId,
    userId,
    deletedAt: null,
  });

  if (!website) {
    throw new AppError(
      'Website not found',
      HTTP_STATUS.NOT_FOUND,
      ERROR_CODES.WEBSITE_NOT_FOUND,
    );
  }

  if (website.status !== 'active') {
    throw AppError.badRequest('Resume monitoring before running a manual audit.');
  }

  // Return existing queued/running run idempotently instead of duplicating
  const existingActive = await AuditRun.findOne({
    websiteId: website._id,
    userId,
    status: { $in: ['queued', 'running'] },
  });
  if (existingActive) {
    return {
      reused: true,
      auditRun: existingActive,
    };
  }

  const subscription = await ensureDefaultSubscription(website.userId);
  const effectivePlan = resolveEffectivePlan(
    subscription.plan,
    subscription.status,
    subscription.currentPeriodEnd,
    now,
  );
  const minInterval = getMinimumScheduleInterval(effectivePlan);
  const priority = getJobPriority(effectivePlan);

  if (website.lastAuditAt) {
    const elapsedMs = now.getTime() - website.lastAuditAt.getTime();
    const requiredMs = minInterval * 60 * 1000;
    if (elapsedMs < requiredMs) {
      const waitMinutes = Math.ceil((requiredMs - elapsedMs) / 60_000);
      throw new AppError(
        `Your ${effectivePlan} plan allows one audit every ${minInterval} minutes. Try again in ${waitMinutes} min.`,
        HTTP_STATUS.TOO_MANY_REQUESTS,
        ERROR_CODES.RATE_LIMIT_EXCEEDED,
      );
    }
  }

  const idempotencyKey = buildScheduledIdempotencyKey(website._id, now, 'manual');
  try {
    const run = await AuditRun.create({
      websiteId: website._id,
      userId: website.userId,
      idempotencyKey,
      trigger: 'manual',
      status: 'queued',
      priority,
      scheduledFor: now,
      maxAttempts: env.AUDIT_MAX_ATTEMPTS,
    });

    await Website.updateOne(
      { _id: website._id },
      { $set: { nextAuditAt: new Date(now.getTime() + minInterval * 60 * 1000) } },
    );

    return { reused: false, auditRun: run };
  } catch (error) {
    if (isMongoDuplicateKeyError(error)) {
      const dup = await AuditRun.findOne({ idempotencyKey });
      if (dup) {
        return { reused: true, auditRun: dup };
      }
    }
    throw error;
  }
}
