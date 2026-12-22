import { env } from '../../config/env';
import { AuditRun } from '../../models';
import { executeAudit } from '../../services/audit/audit.service';
import { enqueueAIRecommendationJob, enqueueAuditJob } from '../agenda.config';
import {
  claimAuditRunLock,
  generateWorkerId,
  releaseAuditRunLock,
  renewAuditRunLock,
} from '../services/job-lock.service';
import { calculateRetryDelayMs, shouldRetryAudit } from '../services/retry.service';
import { recordWorkerHeartbeat } from '../services/worker-heartbeat.service';

export interface ExecuteAuditJobPayload {
  auditRunId: string;
}

export async function handleExecuteAuditJob(
  payload: ExecuteAuditJobPayload,
  workerId: string = generateWorkerId(),
): Promise<void> {
  const claimed = await claimAuditRunLock(payload.auditRunId, workerId);
  if (!claimed) {
    return;
  }

  const lockVersion = claimed.lockVersion;
  let lostLock = false;

  const heartbeat = setInterval(() => {
    void renewAuditRunLock(claimed._id, workerId, lockVersion).then((stillHeld) => {
      if (!stillHeld) {
        lostLock = true;
      }
    });
  }, env.AUDIT_LOCK_HEARTBEAT_MS);
  heartbeat.unref();

  try {
    console.info(
      `[worker] Claimed auditRun=${claimed._id.toString()} attempt=${claimed.attemptCount} lockV=${lockVersion}`,
    );

    const result = await executeAudit(claimed._id.toString(), {
      lockOwner: workerId,
      lockVersion,
    });

    if (lostLock) {
      console.warn(
        `[worker] Lost lock during execution for auditRun=${claimed._id.toString()}; skipping post-run updates.`,
      );
      return;
    }

    if (result.status === 'failed') {
      if (shouldRetryAudit(result.retryable, claimed.attemptCount, claimed.maxAttempts)) {
        const delayMs = calculateRetryDelayMs(claimed.attemptCount);
        const nextRetryAt = new Date(Date.now() + delayMs);

        await AuditRun.updateOne(
          { _id: claimed._id, lockOwner: workerId, lockVersion },
          {
            $set: {
              status: 'queued',
              nextRetryAt,
              lockOwner: null,
              lockedUntil: null,
              errorCode: result.errorCode ?? 'RETRYABLE_ERROR',
              errorMessage: result.errorMessage ?? 'Temporary failure; retry scheduled.',
            },
          },
        );

        await enqueueAuditJob(claimed._id.toString(), claimed.priority, nextRetryAt);
        console.info(
          `[worker] Scheduled retry for auditRun=${claimed._id.toString()} at ${nextRetryAt.toISOString()}`,
        );
        return;
      }

      console.warn(
        `[worker] Terminal failure auditRun=${claimed._id.toString()} code=${result.errorCode}`,
      );
      return;
    }

    console.info(
      `[worker] Completed auditRun=${claimed._id.toString()} score=${result.overallScore} duration=${result.durationMs}ms`,
    );
    await recordWorkerHeartbeat(workerId, { lastJobCompletedAt: new Date() }).catch(() => undefined);

    if (env.AI_ENABLED && result.reportId) {
      await enqueueAIRecommendationJob(result.reportId, claimed.priority);
    }
  } finally {
    clearInterval(heartbeat);
    await releaseAuditRunLock(claimed._id, workerId, lockVersion);
  }
}
