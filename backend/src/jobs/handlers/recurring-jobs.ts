import { AuditRun, Subscription } from '../../models';
import { applySubscriptionEntitlements } from '../../services/subscription-entitlement.service';
import { enqueueAuditJob } from '../agenda.config';
import { recoverExpiredAuditLocks } from '../services/job-lock.service';
import { scheduleDueAudits } from '../services/scheduler.service';

export async function handleScheduleAuditsJob(): Promise<void> {
  const result = await scheduleDueAudits();
  for (const item of result.queued) {
    await enqueueAuditJob(item.auditRunId, item.priority);
  }
  if (result.queued.length > 0) {
    console.info(
      `[scheduler] Queued ${result.queued.length} due audit(s) (scanned=${result.scanned}, skipped=${result.skipped}).`,
    );
  }
}

export async function handleRecoverJobs(): Promise<void> {
  const { requeued, failed } = await recoverExpiredAuditLocks();
  if (requeued > 0 || failed > 0) {
    console.warn(`[recovery] Expired locks handled: requeued=${requeued}, failed=${failed}`);
  }

  // Re-enqueue orphaned queued AuditRuns whose retry time has arrived
  const now = new Date();
  const orphanedRuns = await AuditRun.find({
    status: 'queued',
    $or: [{ nextRetryAt: null }, { nextRetryAt: { $lte: now } }],
  })
    .sort({ priority: -1, scheduledFor: 1 })
    .limit(25)
    .select('_id priority')
    .lean();

  for (const run of orphanedRuns) {
    await enqueueAuditJob(run._id.toString(), run.priority);
  }
}

export async function handleReconcileSubscriptionsJob(): Promise<void> {
  const now = new Date();
  const expiredPaidSubs = await Subscription.find({
    plan: { $ne: 'free' },
    status: 'active',
    currentPeriodEnd: { $ne: null, $lte: now },
  })
    .limit(50)
    .select('userId');

  for (const sub of expiredPaidSubs) {
    await applySubscriptionEntitlements(sub.userId, now);
  }

  if (expiredPaidSubs.length > 0) {
    console.info(
      `[reconcile] Reconciled ${expiredPaidSubs.length} expired subscription(s).`,
    );
  }
}
