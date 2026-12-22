import mongoose, { type Types } from 'mongoose';
import { Subscription, Website, type WebsiteDocument } from '../models';
import { ERROR_CODES, HTTP_STATUS } from '../constants/http';
import { AppError } from '../utils/app-error';
import { isMongoDuplicateKeyError } from '../utils/database';
import { normalizeWebsiteUrl } from '../utils/url-normalizer';
import {
  canAddWebsite,
  canSetAuditSchedule,
  getMinimumScheduleInterval,
  resolveEffectivePlan,
} from './plan-policy.service';

export interface CreateWebsiteInput {
  userId: Types.ObjectId;
  name: string;
  url: string;
  scheduleIntervalMinutes?: number;
}

/**
 * Concurrency-safe website creation enforcing server-side subscription quotas.
 *
 * Strategy:
 * Runs inside a MongoDB transaction and performs a conditional update on the
 * user's Subscription document first (acquiring a document-level write conflict
 * lock in WiredTiger snapshot isolation). Concurrent requests racing for the
 * last Free/Pro slot serialize cleanly so quota cannot be bypassed.
 */
export async function createWebsiteWithQuotaCheck(
  input: CreateWebsiteInput,
): Promise<WebsiteDocument> {
  const { originalUrl, normalizedUrl, hostname } = normalizeWebsiteUrl(input.url);
  const session = await mongoose.startSession();
  let createdWebsite: WebsiteDocument | null = null;

  try {
    await session.withTransaction(async () => {
      // Touch the Subscription document to serialize concurrent quota checks per user
      const subscription = await Subscription.findOneAndUpdate(
        { userId: input.userId },
        { $set: { updatedAt: new Date() } },
        { new: true, session },
      );

      if (!subscription) {
        throw AppError.notFound('Subscription record not found for user');
      }

      const effectivePlan = resolveEffectivePlan(subscription.plan, subscription.status);
      const activeCount = await Website.countDocuments({
        userId: input.userId,
        status: 'active',
      }).session(session);

      if (!canAddWebsite(effectivePlan, activeCount)) {
        throw new AppError(
          `Website limit reached for the ${effectivePlan} plan`,
          HTTP_STATUS.FORBIDDEN,
          ERROR_CODES.FORBIDDEN,
        );
      }

      const minInterval = getMinimumScheduleInterval(effectivePlan);
      const requestedInterval = input.scheduleIntervalMinutes ?? minInterval;

      if (!canSetAuditSchedule(effectivePlan, requestedInterval)) {
        throw AppError.badRequest(
          `Minimum audit interval for the ${effectivePlan} plan is ${minInterval} minutes`,
        );
      }

      const nextAuditAt = new Date(Date.now() + requestedInterval * 60 * 1000);

      const [website] = await Website.create(
        [
          {
            userId: input.userId,
            name: input.name.trim(),
            url: originalUrl,
            normalizedUrl,
            hostname,
            status: 'active',
            pauseReason: null,
            scheduleIntervalMinutes: requestedInterval,
            nextAuditAt,
          },
        ],
        { session },
      );

      createdWebsite = website ?? null;
    });
  } catch (error) {
    if (isMongoDuplicateKeyError(error)) {
      throw new AppError(
        'You are already monitoring this website URL',
        HTTP_STATUS.CONFLICT,
        ERROR_CODES.CONFLICT,
      );
    }
    throw error;
  } finally {
    await session.endSession();
  }

  if (!createdWebsite) {
    throw new AppError('Failed to create website');
  }

  return createdWebsite;
}
