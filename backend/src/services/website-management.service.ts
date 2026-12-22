import mongoose from 'mongoose';
import { ERROR_CODES, HTTP_STATUS } from '../constants/http';
import { AuditRun, Subscription, Website } from '../models';
import { AppError } from '../utils/app-error';
import { isMongoDuplicateKeyError } from '../utils/database';
import { normalizeWebsiteUrl } from '../utils/url-normalizer';
import {
  canActivateWebsite,
  canAddWebsite,
  canSetAuditSchedule,
  getMinimumScheduleInterval,
  resolveEffectivePlan,
} from './plan-policy.service';
import type { DnsLookupFn } from './secure-http-client.service';
import { ensureDefaultSubscription } from './subscription-entitlement.service';
import { validatePublicWebsite } from './website-validation.service';

function toObjectId(id: string): mongoose.Types.ObjectId {
  return new mongoose.Types.ObjectId(id);
}

function serializeWebsite(doc: {
  _id: mongoose.Types.ObjectId;
  name: string;
  url: string;
  normalizedUrl: string;
  finalUrl: string | null;
  hostname: string;
  status: string;
  pauseReason: string | null;
  scheduleIntervalMinutes: number;
  validationStatus: string;
  lastValidatedAt: Date | null;
  lastValidationStatusCode: number | null;
  lastAuditAt: Date | null;
  nextAuditAt: Date | null;
  latestOverallScore: number | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: doc._id.toString(),
    name: doc.name,
    url: doc.url,
    normalizedUrl: doc.normalizedUrl,
    finalUrl: doc.finalUrl,
    hostname: doc.hostname,
    status: doc.status,
    pauseReason: doc.pauseReason,
    scheduleIntervalMinutes: doc.scheduleIntervalMinutes,
    validationStatus: doc.validationStatus,
    lastValidatedAt: doc.lastValidatedAt,
    lastValidationStatusCode: doc.lastValidationStatusCode,
    lastAuditAt: doc.lastAuditAt,
    nextAuditAt: doc.nextAuditAt,
    latestOverallScore: doc.latestOverallScore,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export async function createVerifiedWebsite(
  userId: string,
  input: { name: string; url: string; scheduleIntervalMinutes?: number },
  options?: { dnsLookup?: DnsLookupFn },
) {
  const uid = toObjectId(userId);
  const subscription = await ensureDefaultSubscription(uid);
  const effectivePlan = resolveEffectivePlan(
    subscription.plan,
    subscription.status,
    subscription.currentPeriodEnd,
  );

  const normalized = normalizeWebsiteUrl(input.url);
  const existing = await Website.findOne({
    userId: uid,
    normalizedUrl: normalized.normalizedUrl,
    deletedAt: null,
  })
    .select('_id')
    .lean();

  if (existing) {
    throw new AppError(
      'You are already monitoring this website URL.',
      HTTP_STATUS.CONFLICT,
      ERROR_CODES.DUPLICATE_WEBSITE,
    );
  }

  // Pre-check quota and schedule before making outbound validation request
  const preActiveCount = await Website.countDocuments({
    userId: uid,
    deletedAt: null,
    status: 'active',
  });
  if (!canAddWebsite(effectivePlan, preActiveCount)) {
    throw new AppError(
      `Website limit reached for the ${effectivePlan} plan. Upgrade or pause/remove an existing website.`,
      HTTP_STATUS.FORBIDDEN,
      ERROR_CODES.WEBSITE_LIMIT_REACHED,
    );
  }

  const minInterval = getMinimumScheduleInterval(effectivePlan);
  const requestedInterval = input.scheduleIntervalMinutes ?? minInterval;
  if (!canSetAuditSchedule(effectivePlan, requestedInterval)) {
    throw new AppError(
      `Minimum audit interval for the ${effectivePlan} plan is ${minInterval} minutes.`,
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.INVALID_AUDIT_INTERVAL,
    );
  }

  // Live SSRF-safe validation before saving
  const validation = await validatePublicWebsite(normalized.normalizedUrl, {
    dnsLookup: options?.dnsLookup,
  });

  // Atomically recheck quota & uniqueness inside a MongoDB transaction
  const session = await mongoose.startSession();
  let created = null;

  try {
    await session.withTransaction(async () => {
      // Touch Subscription doc to serialize concurrent website creations per user
      const lockedSub = await Subscription.findOneAndUpdate(
        { userId: uid },
        { $set: { updatedAt: new Date() } },
        { new: true, session },
      );
      if (!lockedSub) {
        throw AppError.notFound('Subscription record not found');
      }

      const activePlan = resolveEffectivePlan(
        lockedSub.plan,
        lockedSub.status,
        lockedSub.currentPeriodEnd,
      );
      const activeCount = await Website.countDocuments({
        userId: uid,
        deletedAt: null,
        status: 'active',
      }).session(session);

      if (!canAddWebsite(activePlan, activeCount)) {
        throw new AppError(
          `Website limit reached for the ${activePlan} plan.`,
          HTTP_STATUS.FORBIDDEN,
          ERROR_CODES.WEBSITE_LIMIT_REACHED,
        );
      }

      // Make the newly verified website immediately eligible for the persistent scheduler
      const nextAuditAt = new Date();
      const [doc] = await Website.create(
        [
          {
            userId: uid,
            name: input.name.trim(),
            url: validation.originalUrl,
            normalizedUrl: validation.normalizedUrl,
            finalUrl: validation.finalUrl,
            hostname: validation.hostname,
            status: 'active',
            pauseReason: null,
            scheduleIntervalMinutes: requestedInterval,
            validationStatus: 'verified',
            lastValidatedAt: validation.validatedAt,
            lastValidationStatusCode: validation.httpStatusCode,
            nextAuditAt,
            deletedAt: null,
          },
        ],
        { session },
      );
      created = doc ?? null;
    });
  } catch (error) {
    if (isMongoDuplicateKeyError(error)) {
      throw new AppError(
        'You are already monitoring this website URL.',
        HTTP_STATUS.CONFLICT,
        ERROR_CODES.DUPLICATE_WEBSITE,
      );
    }
    throw error;
  } finally {
    await session.endSession();
  }

  if (!created) {
    throw new AppError('Failed to save website');
  }

  return serializeWebsite(created);
}

export async function updateWebsite(
  userId: string,
  websiteId: string,
  input: { name?: string; scheduleIntervalMinutes?: number },
) {
  const uid = toObjectId(userId);
  const wid = toObjectId(websiteId);

  const website = await Website.findOne({ _id: wid, userId: uid, deletedAt: null });
  if (!website) {
    throw new AppError(
      'Website not found',
      HTTP_STATUS.NOT_FOUND,
      ERROR_CODES.WEBSITE_NOT_FOUND,
    );
  }

  if (input.name !== undefined) {
    website.name = input.name.trim();
  }

  if (input.scheduleIntervalMinutes !== undefined) {
    const sub = await ensureDefaultSubscription(uid);
    const effectivePlan = resolveEffectivePlan(
      sub.plan,
      sub.status,
      sub.currentPeriodEnd,
    );
    const minInterval = getMinimumScheduleInterval(effectivePlan);
    if (!canSetAuditSchedule(effectivePlan, input.scheduleIntervalMinutes)) {
      throw new AppError(
        `Minimum audit interval for the ${effectivePlan} plan is ${minInterval} minutes.`,
        HTTP_STATUS.BAD_REQUEST,
        ERROR_CODES.INVALID_AUDIT_INTERVAL,
      );
    }
    website.scheduleIntervalMinutes = input.scheduleIntervalMinutes;
    if (website.status === 'active') {
      website.nextAuditAt = new Date(
        Date.now() + input.scheduleIntervalMinutes * 60 * 1000,
      );
    }
  }

  await website.save();
  return serializeWebsite(website);
}

export async function pauseWebsite(userId: string, websiteId: string) {
  const uid = toObjectId(userId);
  const wid = toObjectId(websiteId);

  const website = await Website.findOneAndUpdate(
    { _id: wid, userId: uid, deletedAt: null },
    {
      $set: {
        status: 'paused',
        pauseReason: 'manual',
        nextAuditAt: null,
      },
    },
    { new: true },
  );

  if (!website) {
    throw new AppError(
      'Website not found',
      HTTP_STATUS.NOT_FOUND,
      ERROR_CODES.WEBSITE_NOT_FOUND,
    );
  }

  return serializeWebsite(website);
}

export async function resumeWebsite(userId: string, websiteId: string) {
  const uid = toObjectId(userId);
  const wid = toObjectId(websiteId);
  const session = await mongoose.startSession();
  let updated = null;

  try {
    await session.withTransaction(async () => {
      const lockedSub = await Subscription.findOneAndUpdate(
        { userId: uid },
        { $set: { updatedAt: new Date() } },
        { new: true, session },
      );
      if (!lockedSub) {
        throw AppError.notFound('Subscription record not found');
      }

      const website = await Website.findOne({
        _id: wid,
        userId: uid,
        deletedAt: null,
      }).session(session);

      if (!website) {
        throw new AppError(
          'Website not found',
          HTTP_STATUS.NOT_FOUND,
          ERROR_CODES.WEBSITE_NOT_FOUND,
        );
      }

      // Idempotent if already active
      if (website.status === 'active') {
        updated = website;
        return;
      }

      const effectivePlan = resolveEffectivePlan(
        lockedSub.plan,
        lockedSub.status,
        lockedSub.currentPeriodEnd,
      );
      const activeCount = await Website.countDocuments({
        userId: uid,
        deletedAt: null,
        status: 'active',
      }).session(session);

      if (!canActivateWebsite(effectivePlan, activeCount)) {
        throw new AppError(
          `Website limit reached for the ${effectivePlan} plan. Upgrade or pause another website first.`,
          HTTP_STATUS.FORBIDDEN,
          ERROR_CODES.WEBSITE_LIMIT_REACHED,
        );
      }

      const minInterval = getMinimumScheduleInterval(effectivePlan);
      if (website.scheduleIntervalMinutes < minInterval) {
        website.scheduleIntervalMinutes = minInterval;
      }

      website.status = 'active';
      website.pauseReason = null;
      website.nextAuditAt = new Date(
        Date.now() + website.scheduleIntervalMinutes * 60 * 1000,
      );
      await website.save({ session });
      updated = website;
    });
  } finally {
    await session.endSession();
  }

  if (!updated) {
    throw AppError.notFound('Website not found');
  }

  return serializeWebsite(updated);
}

export async function softDeleteWebsite(userId: string, websiteId: string) {
  const uid = toObjectId(userId);
  const wid = toObjectId(websiteId);
  const now = new Date();

  const website = await Website.findOneAndUpdate(
    { _id: wid, userId: uid, deletedAt: null },
    {
      $set: {
        deletedAt: now,
        status: 'paused',
        pauseReason: 'manual',
        nextAuditAt: null,
      },
    },
    { new: true },
  );

  if (!website) {
    // Safe/idempotent if already deleted for the same user
    const alreadyDeleted = await Website.findOne({ _id: wid, userId: uid })
      .select('_id')
      .lean();
    if (alreadyDeleted) {
      return { id: websiteId, deleted: true };
    }
    throw new AppError(
      'Website not found',
      HTTP_STATUS.NOT_FOUND,
      ERROR_CODES.WEBSITE_NOT_FOUND,
    );
  }

  // Cancel any queued audit runs for this website so workers skip it
  await AuditRun.updateMany(
    { websiteId: wid, userId: uid, status: 'queued' },
    { $set: { status: 'cancelled' } },
  );

  return { id: website._id.toString(), deleted: true };
}
