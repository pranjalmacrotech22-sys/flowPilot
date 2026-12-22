'use client';

import { CheckCircle2, Database, RefreshCw, Server, TriangleAlert } from 'lucide-react';
import { ErrorState } from '@/components/shared/error-state';
import { Spinner } from '@/components/shared/spinner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useHealthCheck } from '@/hooks/use-health-check';
import { clientEnv } from '@/lib/env';

function formatUptime(seconds: number): string {
  if (seconds < 60) {
    return `${seconds}s`;
  }
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes}m ${seconds % 60}s`;
  }
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

export function SystemStatusCard() {
  const { data, error, isLoading, lastCheckedAt, refetch } = useHealthCheck();

  const dbStatus = data?.database.status ?? 'disconnected';
  const dbConfigured = data?.database.configured ?? false;

  const apiBadge = isLoading ? (
    <Badge variant="neutral">
      <Spinner className="h-3 w-3" label="Checking API" />
      Checking
    </Badge>
  ) : error ? (
    <Badge variant="destructive">Unreachable</Badge>
  ) : data?.status === 'ok' ? (
    <Badge variant="success">
      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
      Connected
    </Badge>
  ) : (
    <Badge variant="warning">
      <TriangleAlert className="h-3 w-3" aria-hidden="true" />
      Degraded
    </Badge>
  );

  const dbBadge =
    dbStatus === 'connected' ? (
      <Badge variant="success">Connected</Badge>
    ) : !dbConfigured ? (
      <Badge variant="warning">Not configured</Badge>
    ) : (
      <Badge variant="destructive">{dbStatus}</Badge>
    );

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2">
            System Connectivity
            {apiBadge}
          </CardTitle>
          <CardDescription>
            Live health check against{' '}
            <code className="rounded bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">
              {clientEnv.apiBaseUrl}/health
            </code>
          </CardDescription>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => void refetch(true)}
          disabled={isLoading}
        >
          <RefreshCw
            className={isLoading ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'}
            aria-hidden="true"
          />
          Re-check
        </Button>
      </CardHeader>

      <CardContent className="space-y-4">
        {isLoading && !data ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : error ? (
          <ErrorState
            title="API connection failed"
            description={error}
            onRetry={() => void refetch(true)}
            retryLabel="Retry check"
          />
        ) : data ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-md border border-border bg-background p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <Server className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  Backend API
                </span>
                <span className="font-mono text-xs text-muted-foreground">
                  v{data.version}
                </span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <dt className="text-muted-foreground">Environment</dt>
                  <dd className="mt-0.5 font-medium capitalize text-foreground">
                    {data.environment}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Uptime</dt>
                  <dd className="mt-0.5 font-medium text-foreground">
                    {formatUptime(data.uptimeSeconds)}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-md border border-border bg-background p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <Database className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  MongoDB
                </span>
                {dbBadge}
              </div>
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                {dbStatus === 'connected'
                  ? 'Mongoose connection is active and ready for data models.'
                  : !dbConfigured
                    ? 'MONGODB_URI is not set yet. Configure it in backend/.env to connect.'
                    : 'Unable to reach MongoDB. Verify your connection string and network access.'}
              </p>
            </div>
          </div>
        ) : null}

        {lastCheckedAt ? (
          <p className="text-xs text-muted-foreground">
            Last checked at {lastCheckedAt.toLocaleTimeString()}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
