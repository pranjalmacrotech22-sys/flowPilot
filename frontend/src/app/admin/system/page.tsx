'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { PageHeader } from '@/components/dashboard/dashboard-widgets';
import { ErrorState } from '@/components/shared/error-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { fetchAdminSystemHealth } from '@/services/admin.service';
import type { AdminSystemHealthResponse, ComponentHealthStatus } from '@/types/admin';

function HealthBadge({ status }: { status: ComponentHealthStatus }) {
  const styles: Record<ComponentHealthStatus, string> = {
    operational: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    degraded: 'border-amber-200 bg-amber-50 text-amber-700',
    unavailable: 'border-red-200 bg-red-50 text-red-700',
    not_configured: 'border-slate-200 bg-slate-50 text-slate-600',
    unknown: 'border-slate-200 bg-slate-50 text-slate-600',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize',
        styles[status],
      )}
    >
      {status.replace('_', ' ')}
    </span>
  );
}

export default function AdminSystemHealthPage() {
  const [data, setData] = useState<AdminSystemHealthResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      setData(await fetchAdminSystemHealth());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to check system health.');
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
        title="System Health"
        description="Operational status derived from bounded local checks and persisted heartbeats."
        actions={
          <Button size="sm" variant="outline" onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Re-check
          </Button>
        }
      />

      {error ? <ErrorState description={error} onRetry={() => void load()} /> : null}

      {isLoading || !data ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>API Server</CardTitle>
                <CardDescription>Version {data.api.version} · {data.api.environment}</CardDescription>
              </div>
              <HealthBadge status={data.api.status} />
            </CardHeader>
            <CardContent className="space-y-1 text-sm text-muted-foreground">
              <p>Uptime: {data.api.uptimeSeconds}s</p>
              <p>Checked at: {formatDateTime(data.checkedAt)}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>MongoDB Atlas</CardTitle>
                <CardDescription>Bounded database ping</CardDescription>
              </div>
              <HealthBadge status={data.mongodb.status} />
            </CardHeader>
            <CardContent className="space-y-1 text-sm text-muted-foreground">
              <p>
                Ping latency:{' '}
                {data.mongodb.pingLatencyMs !== null ? `${data.mongodb.pingLatencyMs}ms` : '—'}
              </p>
              <p>Ready state: {data.mongodb.readyState}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Background Workers</CardTitle>
                <CardDescription>Role: {data.workers.processRole}</CardDescription>
              </div>
              <HealthBadge status={data.workers.status} />
            </CardHeader>
            <CardContent className="space-y-1 text-sm text-muted-foreground">
              <p>
                Active workers: {data.workers.activeWorkerCount} · Stale:{' '}
                {data.workers.staleWorkerCount}
              </p>
              <p>Queue backlog: {data.workers.queueBacklog}</p>
              <p>
                Last heartbeat:{' '}
                {data.workers.lastHeartbeatAt
                  ? formatDateTime(data.workers.lastHeartbeatAt)
                  : 'None recorded'}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Razorpay ({data.razorpay.mode})</CardTitle>
                <CardDescription>Provider: {data.razorpay.provider}</CardDescription>
              </div>
              <HealthBadge status={data.razorpay.status} />
            </CardHeader>
            <CardContent className="space-y-1 text-sm text-muted-foreground">
              <p>Configured: {data.razorpay.configured ? 'Yes' : 'No'}</p>
              <p>
                Last verified webhook:{' '}
                {data.razorpay.lastProcessedWebhookAt
                  ? formatDateTime(data.razorpay.lastProcessedWebhookAt)
                  : 'None yet'}
              </p>
              <p>Failures (24h): {data.razorpay.recentWebhookFailures24h}</p>
            </CardContent>
          </Card>

          <Card className="md:col-span-2">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>AI Provider ({data.ai.provider})</CardTitle>
                <CardDescription>Model: {data.ai.model}</CardDescription>
              </div>
              <HealthBadge status={data.ai.status} />
            </CardHeader>
            <CardContent className="space-y-1 text-sm text-muted-foreground">
              <p>
                Enabled: {data.ai.enabled ? 'Yes' : 'No'} · Configured:{' '}
                {data.ai.configured ? 'Yes' : 'No'}
              </p>
              <p>
                Last successful generation:{' '}
                {data.ai.lastSuccessfulGenerationAt
                  ? formatDateTime(data.ai.lastSuccessfulGenerationAt)
                  : 'None yet'}
              </p>
              <p>Failures (24h): {data.ai.recentFailures24h}</p>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
