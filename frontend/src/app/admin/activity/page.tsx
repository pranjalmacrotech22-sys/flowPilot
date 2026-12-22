'use client';

import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { PageHeader, Pagination, StatusBadge } from '@/components/dashboard/dashboard-widgets';
import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { fetchAdminActivities } from '@/services/admin.service';
import type { AdminActivityResponse } from '@/types/admin';

export default function AdminActivityPage() {
  const [data, setData] = useState<AdminActivityResponse | null>(null);
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      setData(
        await fetchAdminActivities({
          page,
          limit: 20,
          action: action || undefined,
        }),
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load activity logs.');
    } finally {
      setIsLoading(false);
    }
  }, [page, action]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Activity Logs"
        description="Immutable audit trail of administrative account and provisioning actions."
      />

      <div className="flex items-center gap-2">
        <select
          aria-label="Filter by action"
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-md border border-input bg-card px-3 text-sm"
        >
          <option value="">All actions</option>
          <option value="USER_DISABLED">User disabled</option>
          <option value="USER_ENABLED">User enabled</option>
          <option value="ADMIN_PROVISIONED">Admin provisioned</option>
          <option value="ADMIN_PROMOTED">Admin promoted</option>
          <option value="JOB_RECOVERY_REQUESTED">Job recovery requested</option>
        </select>
      </div>

      {error ? (
        <ErrorState description={error} onRetry={() => void load()} />
      ) : isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No administrative actions recorded"
          description="Account status changes and provisioning events will appear here."
        />
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Actor</th>
                  <th className="px-4 py-3 font-medium">Target</th>
                  <th className="px-4 py-3 font-medium">Reason</th>
                  <th className="px-4 py-3 font-medium">Outcome</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-4 py-3 font-mono text-xs font-medium">{item.action}</td>
                    <td className="px-4 py-3 text-xs">
                      {item.actor ? item.actor.email : 'CLI / System'}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                      {item.targetType}:{item.targetId}
                    </td>
                    <td className="max-w-[240px] truncate px-4 py-3 text-xs text-muted-foreground">
                      {item.reason ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={item.outcome === 'success' ? 'completed' : 'failed'} />
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {formatDateTime(item.createdAt)}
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
