'use client';

import { useCallback, useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { PageHeader, Pagination, StatusBadge } from '@/components/dashboard/dashboard-widgets';
import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { fetchAdminAudits } from '@/services/admin.service';
import type { AdminAuditsResponse } from '@/types/admin';

export default function AdminAuditsPage() {
  const [data, setData] = useState<AdminAuditsResponse | null>(null);
  const [status, setStatus] = useState('');
  const [retryPending, setRetryPending] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      setData(
        await fetchAdminAudits({
          page,
          limit: 20,
          status: status || undefined,
          retryPending: retryPending || undefined,
          search: search.trim() || undefined,
        }),
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load audits.');
    } finally {
      setIsLoading(false);
    }
  }, [page, status, retryPending, search]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Runs"
        description="Operational view of queued, running, completed, failed, and cancelled audit runs."
      />
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search website or user…"
          className="h-9 min-w-[220px] flex-1 rounded-md border border-input bg-card px-3 text-sm"
        />
        <select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-md border border-input bg-card px-3 text-sm"
        >
          <option value="">All statuses</option>
          <option value="queued">Queued</option>
          <option value="running">Running</option>
          <option value="completed">Completed</option>
          <option value="failed">Failed</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <label className="flex h-9 items-center gap-2 rounded-md border border-input bg-card px-3 text-sm">
          <input
            type="checkbox"
            checked={retryPending}
            onChange={(e) => {
              setRetryPending(e.target.checked);
              setPage(1);
            }}
          />
          Retry pending
        </label>
      </div>

      {error ? (
        <ErrorState description={error} onRetry={() => void load()} />
      ) : isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon={History}
          title="No audit runs found"
          description="No audits match the selected filters."
        />
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Website</th>
                  <th className="px-4 py-3 font-medium">Owner</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Attempts</th>
                  <th className="px-4 py-3 font-medium">Duration</th>
                  <th className="px-4 py-3 font-medium">Scheduled</th>
                  <th className="px-4 py-3 font-medium">Error</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.items.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{a.website?.name ?? 'Deleted'}</p>
                      <p className="text-xs text-muted-foreground">{a.website?.hostname ?? '—'}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {a.user?.email ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={a.status} />
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {a.attemptCount}/{a.maxAttempts}
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums">
                      {a.durationMs !== null ? `${a.durationMs}ms` : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {a.scheduledFor ? formatDateTime(a.scheduledFor) : '—'}
                    </td>
                    <td className="max-w-[200px] truncate px-4 py-3 text-xs text-destructive">
                      {a.errorMessage ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination pagination={data.pagination} onPageChange={setPage} />
        </div>
      )}
    </div>
  );
}
