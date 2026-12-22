import type { Job } from 'agenda';
import { env } from '../config/env';
import { createAgendaInstance, stopAgendaInstance } from './agenda.config';
import { JOB_NAMES } from './job.constants';
import {
  handleExecuteAuditJob,
  type ExecuteAuditJobPayload,
} from './handlers/execute-audit.job';
import {
  handleGenerateAIRecommendationsJob,
  type GenerateAIJobPayload,
} from './handlers/generate-ai-recommendations.job';
import {
  handleReconcileSubscriptionsJob,
  handleRecoverJobs,
  handleScheduleAuditsJob,
} from './handlers/recurring-jobs';
import { generateWorkerId } from './services/job-lock.service';
import { recordWorkerHeartbeat } from './services/worker-heartbeat.service';

const workerId = generateWorkerId();
let heartbeatTimer: NodeJS.Timeout | null = null;

export async function startBackgroundJobs(): Promise<boolean> {
  if (!env.ENABLE_BACKGROUND_JOBS || !env.MONGODB_URI) {
    console.info(
      '[jobs] Background jobs disabled (ENABLE_BACKGROUND_JOBS=false or MONGODB_URI missing).',
    );
    return false;
  }

  const agenda = createAgendaInstance(env.MONGODB_URI);

  agenda.define(
    JOB_NAMES.EXECUTE_AUDIT,
    { concurrency: env.AUDIT_WORKER_CONCURRENCY, lockLifetime: env.AUDIT_JOB_LOCK_MS },
    async (job: Job<ExecuteAuditJobPayload>) => {
      const auditRunId = job.attrs.data?.auditRunId;
      if (typeof auditRunId === 'string') {
        await handleExecuteAuditJob({ auditRunId }, workerId);
      }
    },
  );

  agenda.define(JOB_NAMES.SCHEDULE_AUDITS, { concurrency: 1 }, async () => {
    await handleScheduleAuditsJob();
    await recordWorkerHeartbeat(workerId, { lastSchedulerRunAt: new Date() }).catch(() => undefined);
  });

  agenda.define(JOB_NAMES.RECOVER_JOBS, { concurrency: 1 }, async () => {
    await handleRecoverJobs();
  });

  agenda.define(JOB_NAMES.RECONCILE_SUBSCRIPTIONS, { concurrency: 1 }, async () => {
    await handleReconcileSubscriptionsJob();
  });

  agenda.define(
    JOB_NAMES.GENERATE_AI_RECOMMENDATIONS,
    { concurrency: env.AI_WORKER_CONCURRENCY, lockLifetime: env.AI_REQUEST_TIMEOUT_MS + 30_000 },
    async (job: Job<GenerateAIJobPayload>) => {
      const auditReportId = job.attrs.data?.auditReportId;
      if (typeof auditReportId === 'string') {
        await handleGenerateAIRecommendationsJob({ auditReportId });
      }
    },
  );

  await agenda.start();
  await recordWorkerHeartbeat(workerId).catch(() => undefined);

  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
  }
  heartbeatTimer = setInterval(() => {
    void recordWorkerHeartbeat(workerId).catch(() => undefined);
  }, 30_000);
  heartbeatTimer.unref();

  // Idempotent recurring job registration (replaces previous definitions cleanly)
  await agenda.every(
    `${env.SCHEDULER_INTERVAL_SECONDS} seconds`,
    JOB_NAMES.SCHEDULE_AUDITS,
  );
  await agenda.every(
    `${env.JOB_RECOVERY_INTERVAL_SECONDS} seconds`,
    JOB_NAMES.RECOVER_JOBS,
  );
  await agenda.every('10 minutes', JOB_NAMES.RECONCILE_SUBSCRIPTIONS);

  console.info(
    `[jobs] Agenda worker started (${workerId}, role=${env.JOB_PROCESS_ROLE}, concurrency=${env.AUDIT_WORKER_CONCURRENCY}).`,
  );
  return true;
}

export async function stopBackgroundJobs(): Promise<void> {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  await stopAgendaInstance();
  console.info('[jobs] Agenda worker stopped.');
}
