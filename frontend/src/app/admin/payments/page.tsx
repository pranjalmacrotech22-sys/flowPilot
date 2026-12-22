'use client';

import { useCallback, useEffect, useState } from 'react';
import { Receipt } from 'lucide-react';
import { PageHeader, Pagination, StatusBadge } from '@/components/dashboard/dashboard-widgets';
import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { fetchAdminPayments } from '@/services/admin.service';
import type { AdminPaymentsResponse } from '@/types/admin';

export default function AdminPaymentsPage() {
  const [data, setData] = useState<AdminPaymentsResponse | null>(null);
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
        await fetchAdminPayments({
          page,
          limit: 20,
          status: status || undefined,
          search: search.trim() || undefined,
        }),
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load payments.');
    } finally {
      setIsLoading(false);
    }
  }, [page, status, search]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments (Razorpay Test Mode)"
        description="Test-mode billing transactions. These are simulated assessment payments, not live revenue."
      />
      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search user or payment ID…"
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
          <option value="successful">Successful</option>
          <option value="pending">Pending</option>
          <option value="failed">Failed</option>
          <option value="refunded">Refunded</option>
        </select>
      </div>

      {error ? (
        <ErrorState description={error} onRetry={() => void load()} />
      ) : isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No payment transactions found"
          description="Verified Razorpay Test Mode transactions will appear here."
        />
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">User</th>
                  <th className="px-4 py-3 font-medium">Reference</th>
                  <th className="px-4 py-3 font-medium">Plan</th>
                  <th className="px-4 py-3 font-medium">Amount</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.items.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{p.user?.name ?? 'Unknown'}</p>
                      <p className="text-xs text-muted-foreground">{p.user?.email ?? '—'}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{p.providerPaymentId ?? '—'}</td>
                    <td className="px-4 py-3 capitalize">{p.subscriptionPlan ?? '—'}</td>
                    <td className="px-4 py-3 tabular-nums">
                      ₹{(p.amount / 100).toLocaleString('en-IN')} {p.currency}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {formatDateTime(p.paidAt ?? p.createdAt)}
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
