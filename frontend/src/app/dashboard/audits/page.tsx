'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { History } from 'lucide-react';
import {
  PageHeader,
  Pagination,
  StatusBadge,
} from '@/components/dashboard/dashboard-widgets';
import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { formatDateTime, formatDuration } from '@/lib/format';
import { fetchAudits } from '@/services/dashboard.service';
import type { AuditListItem, AuditRunStatus, PaginationMeta } from '@/types/dashboard';

export default function AuditsPage() {
  const [items, setItems] = useState<AuditListItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [status, setStatus] = useState<'' | AuditRunStatus>('');
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAudits = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await fetchAudits({
        page,
        limit: 10,
        status: status || undefined,
      });
      setItems(data.items);
      setPagination(data.pagination);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load audit history.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [page, status]);

  useEffect(() => {
    void loadAudits();
  }, [loadAudits]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit History"
        description="Inspect queued, running, completed, failed, and cancelled audit runs."
      />

      <Card>
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground tabular-nums">
              {pagination.total} recorded {pagination.total === 1 ? 'audit' : 'audits'}
            </p>
            <select
              aria-label="Filter audits by status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as '' | AuditRunStatus);
                setPage(1);
              }}
              className="h-9 rounded-md border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">All statuses</option>
              <option value="queued">Queued</option>
              <option value="running">Running</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>

          {error ? (
            <ErrorState description={error} onRetry={() => void loadAudits()} />
          ) : isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={History}
              title="No audits found"
              description={
                status
                  ? 'No audit runs match the selected status filter.'
                  : 'Your audit history will appear here once automated or manual audits execute.'
              }
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                      <th className="pb-3 pr-4">Website</th>
                      <th className="pb-3 pr-4">Status</th>
                      <th className="pb-3 pr-4">Trigger</th>
                      <th className="pb-3 pr-4">Duration</th>
                      <th className="pb-3 pr-4">Date</th>
                      <th className="pb-3 text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {items.map((audit) => (
                      <tr key={audit.id}>
                        <td className="py-3.5 pr-4">
                          <Link
                            href={`/dashboard/websites/${audit.websiteId}`}
                            className="font-medium text-foreground hover:text-primary"
                          >
                            {audit.websiteName}
                          </Link>
                          <p className="text-xs text-muted-foreground">
                            {audit.websiteHostname}
                          </p>
                        </td>
                        <td className="py-3.5 pr-4">
                          <StatusBadge status={audit.status} />
                        </td>
                        <td className="py-3.5 pr-4 capitalize text-muted-foreground">
                          {audit.trigger}
                        </td>
                        <td className="py-3.5 pr-4 text-muted-foreground">
                          {formatDuration(audit.durationMs)}
                        </td>
                        <td className="py-3.5 pr-4 text-muted-foreground">
                          {formatDateTime(audit.completedAt ?? audit.createdAt)}
                        </td>
                        <td className="py-3.5 text-right font-semibold tabular-nums">
                          <Link
                            href={`/dashboard/audits/${audit.id}`}
                            className="text-primary hover:underline"
                          >
                            {audit.overallScore === null ? 'View' : `${audit.overallScore}/100`}
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <Pagination pagination={pagination} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
