'use client';

import { useCallback, useEffect, useState } from 'react';
import { Globe } from 'lucide-react';
import { PageHeader, Pagination, StatusBadge } from '@/components/dashboard/dashboard-widgets';
import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { fetchAdminWebsites } from '@/services/admin.service';
import type { AdminWebsitesResponse } from '@/types/admin';

export default function AdminWebsitesPage() {
  const [data, setData] = useState<AdminWebsitesResponse | null>(null);
  const [status, setStatus] = useState('');
  const [plan, setPlan] = useState('');
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      setData(
        await fetchAdminWebsites({
          page,
          limit: 20,
          status: status || undefined,
          plan: plan || undefined,
          filter,
          search: search.trim() || undefined,
        }),
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load websites.');
    } finally {
      setIsLoading(false);
    }
  }, [page, status, plan, filter, search]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Websites"
        description="Platform-wide monitored website metadata and scheduling overview."
      />
      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search website name or hostname…"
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
          <option value="active">Active</option>
          <option value="paused">Paused</option>
        </select>
        <select
          aria-label="Filter by audit state"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-md border border-input bg-card px-3 text-sm"
        >
          <option value="all">All websites</option>
          <option value="awaiting_first">Awaiting first audit</option>
          <option value="failed_latest">Failed latest audit</option>
        </select>
        <select
          aria-label="Filter by plan"
          value={plan}
          onChange={(e) => {
            setPlan(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-md border border-input bg-card px-3 text-sm"
        >
          <option value="">All plans</option>
          <option value="free">Free</option>
          <option value="pro">Pro</option>
          <option value="business">Business</option>
        </select>
      </div>

      {error ? (
        <ErrorState description={error} onRetry={() => void load()} />
      ) : isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon={Globe}
          title="No monitored websites found"
          description="Websites added by users will appear here."
        />
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Website</th>
                  <th className="px-4 py-3 font-medium">Owner</th>
                  <th className="px-4 py-3 font-medium">Plan</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Score</th>
                  <th className="px-4 py-3 font-medium">Interval</th>
                  <th className="px-4 py-3 font-medium">Last Audit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.items.map((w) => (
                  <tr key={w.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{w.name}</p>
                      <p className="text-xs text-muted-foreground">{w.hostname}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-foreground">{w.owner?.name ?? 'Unknown'}</p>
                      <p className="text-xs text-muted-foreground">{w.owner?.email ?? '—'}</p>
                    </td>
                    <td className="px-4 py-3 capitalize">{w.effectivePlan}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={w.status} />
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {w.latestOverallScore === null ? '—' : `${w.latestOverallScore}/100`}
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums">
                      {w.scheduleIntervalMinutes}m
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {w.lastAuditAt ? formatDateTime(w.lastAuditAt) : 'Awaiting'}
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
