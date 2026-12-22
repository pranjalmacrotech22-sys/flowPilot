import { Agenda } from 'agenda';
import { env } from '../config/env';
import { AGENDA_COLLECTION, JOB_NAMES } from './job.constants';

let agendaInstance: Agenda | null = null;

export function getAgenda(): Agenda | null {
  return agendaInstance;
}

export function createAgendaInstance(mongoUri: string): Agenda {
  const agenda = new Agenda({
    db: {
      address: mongoUri,
      collection: AGENDA_COLLECTION,
    },
    processEvery: `${Math.max(1, Math.round(env.JOB_POLL_INTERVAL_MS / 1000))} seconds`,
    maxConcurrency: env.AUDIT_WORKER_CONCURRENCY,
    defaultConcurrency: env.AUDIT_WORKER_CONCURRENCY,
    defaultLockLifetime: env.AUDIT_JOB_LOCK_MS,
  });

  agenda.on('error', (error) => {
    console.error('[agenda] Error:', error instanceof Error ? error.message : error);
  });

  agendaInstance = agenda;
  return agenda;
}

export async function enqueueAuditJob(
  auditRunId: string,
  priority: number,
  runAt?: Date,
): Promise<void> {
  if (!agendaInstance) {
    return;
  }

  const job = agendaInstance.create(JOB_NAMES.EXECUTE_AUDIT, { auditRunId });
  job.priority(priority >= 10 ? 'high' : 'normal');
  job.unique({ 'data.auditRunId': auditRunId });
  if (runAt && runAt.getTime() > Date.now()) {
    job.schedule(runAt);
  } else {
    job.schedule(new Date());
  }
  await job.save();
}

export async function enqueueAIRecommendationJob(
  auditReportId: string,
  priority: number,
  runAt?: Date,
): Promise<void> {
  if (!agendaInstance) {
    return;
  }

  const job = agendaInstance.create(JOB_NAMES.GENERATE_AI_RECOMMENDATIONS, {
    auditReportId,
  });
  job.priority(priority >= 10 ? 'high' : 'normal');
  job.unique({ 'data.auditReportId': auditReportId });
  if (runAt && runAt.getTime() > Date.now()) {
    job.schedule(runAt);
  } else {
    job.schedule(new Date());
  }
  await job.save();
}

export async function stopAgendaInstance(): Promise<void> {
  if (!agendaInstance) {
    return;
  }
  const instance = agendaInstance;
  agendaInstance = null;
  await instance.stop();
}
