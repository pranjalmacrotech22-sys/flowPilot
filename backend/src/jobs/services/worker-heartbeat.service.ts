import { env } from '../../config/env';
import { WorkerHeartbeat } from '../../models';

export async function recordWorkerHeartbeat(
  workerId: string,
  extra?: { lastSchedulerRunAt?: Date; lastJobCompletedAt?: Date },
): Promise<void> {
  const now = new Date();
  const updateFields: Record<string, unknown> = {
    processRole: env.JOB_PROCESS_ROLE,
    concurrency: env.AUDIT_WORKER_CONCURRENCY,
    lastHeartbeatAt: now,
  };
  if (extra?.lastSchedulerRunAt) {
    updateFields.lastSchedulerRunAt = extra.lastSchedulerRunAt;
  }
  if (extra?.lastJobCompletedAt) {
    updateFields.lastJobCompletedAt = extra.lastJobCompletedAt;
  }

  await WorkerHeartbeat.updateOne(
    { workerId },
    { $set: updateFields },
    { upsert: true },
  );
}
