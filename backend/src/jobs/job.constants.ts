export const JOB_NAMES = {
  SCHEDULE_AUDITS: 'audit.schedule_due',
  EXECUTE_AUDIT: 'audit.execute',
  RECOVER_JOBS: 'audit.recover_stale',
  RECONCILE_SUBSCRIPTIONS: 'billing.reconcile_subscriptions',
  GENERATE_AI_RECOMMENDATIONS: 'ai.generate_recommendations',
} as const;

export const AGENDA_COLLECTION = 'agendaJobs';

export const JOB_PRIORITY_LABELS = {
  NORMAL: 0,
  HIGH: 10,
} as const;
