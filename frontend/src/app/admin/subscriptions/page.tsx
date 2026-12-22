'use client';

import { useCallback, useEffect, useState } from 'react';
import { CreditCard } from 'lucide-react';
import { PageHeader, Pagination, StatusBadge } from '@/components/dashboard/dashboard-widgets';
import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { fetchAdminSubscriptions } from '@/services/admin.service';
import type { AdminSubscriptionsResponse } from '@/types/admin';

export default function AdminSubscriptionsPage() {
  const [data, setData] = useState<AdminSubscriptionsResponse | null>(null);
  const [plan, setPlan] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      setData(
        await fetchAdminSubscriptions({
          page,
          limit: 20,
          plan: plan || undefined,
          status: status || undefined,
          search: search.trim() || undefined,
        }),
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load subscriptions.');
    } finally {
      setIsLoading(false);
    }
  }, [page, plan, status, search]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Subscriptions"
        description="Read-only view of verified subscription records synchronized via billing webhooks."
      />
      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search user name or email…"
          className="h-9 min-w-[220px] flex-1 rounded-md border border-input bg-card px-3 text-sm"
        />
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
          <option value="pending">Pending</option>
          <option value="past_due">Past due</option>
          <option value="cancelled">Cancelled</option>
          <option value="expired">Expired</option>
        </select>
      </div>

      {error ? (
        <ErrorState description={error} onRetry={() => void load()} />
      ) : isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon={CreditCard}
          title="No subscriptions found"
          description="No subscription records match the current filters."
        />
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">User</th>
                  <th className="px-4 py-3 font-medium">Plan</th>
                  <th className="px-4 py-3 font-medium">Effective</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Provider</th>
                  <th className="px-4 py-3 font-medium">Period End</th>
                  <th className="px-4 py-3 font-medium">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.items.map((sub) => (
                  <tr key={sub.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{sub.user?.name ?? 'Unknown'}</p>
                      <p className="text-xs text-muted-foreground">{sub.user?.email ?? '—'}</p>
                    </td>
                    <td className="px-4 py-3 capitalize">{sub.plan}</td>
                    <td className="px-4 py-3 capitalize">{sub.effectivePlan}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={sub.status} />
                    </td>
                    <td className="px-4 py-3 capitalize">{sub.provider}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {sub.currentPeriodEnd ? formatDateTime(sub.currentPeriodEnd) : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {formatDateTime(sub.createdAt)}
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
