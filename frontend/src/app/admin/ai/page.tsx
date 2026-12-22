'use client';

import { useCallback, useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { MetricCard, PageHeader, Pagination, StatusBadge } from '@/components/dashboard/dashboard-widgets';
import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { fetchAdminAIGenerations, fetchAdminAISummary } from '@/services/admin.service';
import type { AdminAIGenerationsResponse, AdminAISummaryResponse } from '@/types/admin';

export default function AdminAIPage() {
  const [summary, setSummary] = useState<AdminAISummaryResponse | null>(null);
  const [generations, setGenerations] = useState<AdminAIGenerationsResponse | null>(null);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [s, g] = await Promise.all([
        fetchAdminAISummary(),
        fetchAdminAIGenerations({
          page,
          limit: 20,
          status: status || undefined,
        }),
      ]);
      setSummary(s);
      setGenerations(g);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load AI usage.');
    } finally {
      setIsLoading(false);
    }
  }, [page, status]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Usage"
        description="Provider configuration, recorded token usage, generation counts, and errors."
      />

      {error ? <ErrorState description={error} onRetry={() => void load()} /> : null}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Provider"
          value={summary ? summary.config.provider.toUpperCase() : '—'}
          helper={
            summary
              ? `${summary.config.model} · ${summary.config.configured ? 'Configured' : 'Missing key'}`
              : undefined
          }
          icon={Sparkles}
          isLoading={isLoading}
        />
        <MetricCard
          label="Completed"
          value={summary?.counts.completed ?? 0}
          helper={`Pending: ${(summary?.counts.pending ?? 0) + (summary?.counts.processing ?? 0)}`}
          icon={Sparkles}
          isLoading={isLoading}
        />
        <MetricCard
          label="Failed / Rate-Limited"
          value={summary?.counts.failed ?? 0}
          helper={`Rate-limit/quota: ${summary?.counts.rateLimitOrQuotaFailures ?? 0}`}
          icon={Sparkles}
          isLoading={isLoading}
        />
        <MetricCard
          label="Total Tokens"
          value={summary ? summary.usage.totalTokens.toLocaleString() : '0'}
          helper={`Attempts: ${summary?.counts.providerRequestAttempts ?? 0}`}
          icon={Sparkles}
          isLoading={isLoading}
        />
      </section>

      <div className="flex items-center gap-2">
        <select
          aria-label="Filter by generation status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-md border border-input bg-card px-3 text-sm"
        >
          <option value="">All statuses</option>
          <option value="completed">Completed</option>
          <option value="pending">Pending</option>
          <option value="processing">Processing</option>
          <option value="failed">Failed</option>
          <option value="skipped">Skipped</option>
        </select>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>AI Generation Records</CardTitle>
          <CardDescription>
            Last successful generation:{' '}
            {summary?.lastSuccessfulGenerationAt
              ? formatDateTime(summary.lastSuccessfulGenerationAt)
              : 'None yet'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : !generations || generations.items.length === 0 ? (
            <EmptyState
              icon={Sparkles}
              title="No AI generations recorded"
              description="Completed and failed AI recommendation jobs will appear here."
            />
          ) : (
            <div className="space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-4 font-medium">Website</th>
                      <th className="py-2 pr-4 font-medium">Model</th>
                      <th className="py-2 pr-4 font-medium">Status</th>
                      <th className="py-2 pr-4 font-medium">Attempts</th>
                      <th className="py-2 pr-4 font-medium">Tokens</th>
                      <th className="py-2 pr-4 font-medium">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {generations.items.map((g) => (
                      <tr key={g.id}>
                        <td className="py-2.5 pr-4">
                          <p className="font-medium text-foreground">
                            {g.website?.hostname ?? '—'}
                          </p>
                          <p className="text-xs text-muted-foreground">{g.user?.email ?? '—'}</p>
                        </td>
                        <td className="py-2.5 pr-4 text-xs font-mono">
                          {g.provider}/{g.model}
                        </td>
                        <td className="py-2.5 pr-4">
                          <StatusBadge status={g.status} />
                        </td>
                        <td className="py-2.5 pr-4 tabular-nums">{g.attemptCount}</td>
                        <td className="py-2.5 pr-4 tabular-nums">
                          {g.usageMetadata?.totalTokens?.toLocaleString() ?? '—'}
                        </td>
                        <td className="py-2.5 pr-4 text-xs text-muted-foreground">
                          {formatDateTime(g.generatedAt ?? g.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination pagination={generations.pagination} onPageChange={setPage} />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
