'use client';

import { useCallback, useEffect, useState } from 'react';
import { ListChecks, RefreshCw } from 'lucide-react';
import { MetricCard, PageHeader, StatusBadge } from '@/components/dashboard/dashboard-widgets';
import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { fetchAdminFailedJobs, fetchAdminJobsSummary } from '@/services/admin.service';
import type { AdminAuditsResponse, AdminJobsSummaryResponse } from '@/types/admin';

export default function AdminJobsPage() {
  const [summary, setSummary] = useState<AdminJobsSummaryResponse | null>(null);
  const [failedJobs, setFailedJobs] = useState<AdminAuditsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [s, f] = await Promise.all([
        fetchAdminJobsSummary(),
        fetchAdminFailedJobs(1, 15),
      ]);
      setSummary(s);
      setFailedJobs(f);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load job summary.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Background Jobs"
        description="Agenda MongoDB queue backlog, worker heartbeats, and recent failed jobs."
        actions={
          <Button size="sm" variant="outline" onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      {error ? <ErrorState description={error} onRetry={() => void load()} /> : null}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Pending Audits"
          value={summary?.queues.pendingAuditJobs ?? 0}
          helper={
            summary?.queues.oldestQueuedAgeSeconds !== null &&
            summary?.queues.oldestQueuedAgeSeconds !== undefined
              ? `Oldest: ${summary.queues.oldestQueuedAgeSeconds}s ago`
              : 'Queue clear'
          }
          icon={ListChecks}
          isLoading={isLoading}
        />
        <MetricCard
          label="Running Audits"
          value={summary?.queues.runningAuditJobs ?? 0}
          helper={`Retry pending: ${summary?.queues.retryPendingAuditJobs ?? 0}`}
          icon={ListChecks}
          isLoading={isLoading}
        />
        <MetricCard
          label="Pending AI Jobs"
          value={summary?.queues.pendingAIJobs ?? 0}
          helper={`Running: ${summary?.queues.runningAIJobs ?? 0}`}
          icon={ListChecks}
          isLoading={isLoading}
        />
        <MetricCard
          label="Failed Jobs"
          value={(summary?.queues.failedAuditJobs ?? 0) + (summary?.queues.failedAIJobs ?? 0)}
          helper={`Audits: ${summary?.queues.failedAuditJobs ?? 0} · AI: ${summary?.queues.failedAIJobs ?? 0}`}
          icon={ListChecks}
          isLoading={isLoading}
        />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Worker Heartbeats</CardTitle>
          <CardDescription>
            Last scheduler run:{' '}
            {summary?.scheduler.lastRunAt
              ? formatDateTime(summary.scheduler.lastRunAt)
              : 'Not yet recorded'}{' '}
            · Concurrency: {summary?.workerConfig.auditWorkerConcurrency ?? '—'} audit /{' '}
            {summary?.workerConfig.aiWorkerConcurrency ?? '—'} AI
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : !summary || summary.workers.length === 0 ? (
            <EmptyState
              icon={ListChecks}
              title="No active worker heartbeats"
              description="Worker heartbeats are recorded every 30 seconds while background jobs run."
            />
          ) : (
            <ul className="divide-y divide-border text-sm">
              {summary.workers.map((w) => (
                <li key={w.workerId} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <p className="font-mono text-xs font-medium text-foreground">{w.workerId}</p>
                    <p className="text-xs text-muted-foreground">
                      Role: {w.processRole} · Concurrency: {w.concurrency} · Heartbeat:{' '}
                      {formatDateTime(w.lastHeartbeatAt)}
                    </p>
                  </div>
                  <StatusBadge status={w.isStale ? 'failed' : 'completed'} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent Failed Audit Jobs</CardTitle>
          <CardDescription>Terminal failures recorded by workers.</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : !failedJobs || failedJobs.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">No failed audit jobs.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {failedJobs.items.map((job) => (
                <li key={job.id} className="py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground">
                      {job.website?.hostname ?? job.id}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Attempts: {job.attemptCount}/{job.maxAttempts}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-destructive">
                    {job.errorCode ? `[${job.errorCode}] ` : ''}
                    {job.errorMessage ?? 'Failure recorded without details.'}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
