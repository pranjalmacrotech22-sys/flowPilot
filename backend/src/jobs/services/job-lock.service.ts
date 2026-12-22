import crypto from 'node:crypto';
import type { Types } from 'mongoose';
import { env } from '../../config/env';
import { AuditRun, type AuditRunDocument } from '../../models';

export function generateWorkerId(): string {
  return `worker-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
}

/**
 * Atomically claims a queued AuditRun using MongoDB findOneAndUpdate,
 * enforcing at most one active running audit per website and incrementing
 * `lockVersion` as a fencing token.
 */
export async function claimAuditRunLock(
  auditRunId: string | Types.ObjectId,
  workerId: string,
  lockMs: number = env.AUDIT_JOB_LOCK_MS,
): Promise<AuditRunDocument | null> {
  const now = new Date();
  const lockedUntil = new Date(now.getTime() + lockMs);

  const target = await AuditRun.findById(auditRunId).select('websiteId status nextRetryAt').lean();
  if (!target || target.status !== 'queued') {
    return null;
  }

  if (target.nextRetryAt && target.nextRetryAt.getTime() > now.getTime()) {
    return null;
  }

  // Prevent overlapping running audits for the same website
  const anotherRunning = await AuditRun.exists({
    websiteId: target.websiteId,
    _id: { $ne: target._id },
    status: 'running',
    lockedUntil: { $gt: now },
  });
  if (anotherRunning) {
    return null;
  }

  return AuditRun.findOneAndUpdate(
    {
      _id: target._id,
      status: 'queued',
      $or: [{ nextRetryAt: null }, { nextRetryAt: { $lte: now } }],
    },
    {
      $set: {
        status: 'running',
        lockOwner: workerId,
        lockedUntil,
        startedAt: now,
        nextRetryAt: null,
        errorCode: null,
        errorMessage: null,
      },
      $inc: {
        attemptCount: 1,
        lockVersion: 1,
      },
    },
    { new: true },
  );
}

/**
 * Renews a held lock only if both `lockOwner` and `lockVersion` still match.
 */
export async function renewAuditRunLock(
  auditRunId: string | Types.ObjectId,
  workerId: string,
  lockVersion: number,
  lockMs: number = env.AUDIT_JOB_LOCK_MS,
): Promise<boolean> {
  const updated = await AuditRun.findOneAndUpdate(
    {
      _id: auditRunId,
      status: 'running',
      lockOwner: workerId,
      lockVersion,
    },
    {
      $set: {
        lockedUntil: new Date(Date.now() + lockMs),
      },
    },
    { new: true },
  );

  return Boolean(updated);
}

/**
 * Releases lock fields if still owned by this worker + fencing token.
 */
export async function releaseAuditRunLock(
  auditRunId: string | Types.ObjectId,
  workerId: string,
  lockVersion: number,
): Promise<void> {
  await AuditRun.updateOne(
    {
      _id: auditRunId,
      lockOwner: workerId,
      lockVersion,
    },
    {
      $set: {
        lockOwner: null,
        lockedUntil: null,
      },
    },
  );
}

/**
 * Recovers running AuditRuns whose worker lock has expired (e.g. crash/SIGKILL).
 * Requeues if attempts remain; otherwise marks terminal `failed`.
 */
export async function recoverExpiredAuditLocks(now: Date = new Date()): Promise<{
  requeued: number;
  failed: number;
}> {
  const expiredRuns = await AuditRun.find({
    status: 'running',
    lockedUntil: { $lte: now },
  }).limit(50);

  let requeued = 0;
  let failed = 0;

  for (const run of expiredRuns) {
    if (run.attemptCount < run.maxAttempts) {
      const updated = await AuditRun.findOneAndUpdate(
        { _id: run._id, status: 'running', lockVersion: run.lockVersion },
        {
          $set: {
            status: 'queued',
            lockOwner: null,
            lockedUntil: null,
            nextRetryAt: now,
            errorCode: 'LOCK_EXPIRED_RECOVERED',
            errorMessage: 'Previous worker lock expired; audit requeued for recovery.',
          },
          $inc: { lockVersion: 1 },
        },
        { new: true },
      );
      if (updated) requeued += 1;
    } else {
      const updated = await AuditRun.findOneAndUpdate(
        { _id: run._id, status: 'running', lockVersion: run.lockVersion },
        {
          $set: {
            status: 'failed',
            lockOwner: null,
            lockedUntil: null,
            completedAt: now,
            errorCode: 'MAX_ATTEMPTS_EXCEEDED',
            errorMessage: 'Audit failed after exhausting maximum recovery attempts.',
          },
          $inc: { lockVersion: 1 },
        },
        { new: true },
      );
      if (updated) failed += 1;
    }
  }

  return { requeued, failed };
}
