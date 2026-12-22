'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Search, Users } from 'lucide-react';
import { toast } from 'sonner';
import { UserStatusDialog } from '@/components/admin/user-status-dialog';
import {
  PageHeader,
  Pagination,
  StatusBadge,
} from '@/components/dashboard/dashboard-widgets';
import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import {
  fetchAdminUsers,
  updateAdminUserStatus,
} from '@/services/admin.service';
import type { AdminUserItem, AdminUsersResponse } from '@/types/admin';

export default function AdminUsersPage() {
  const { user: currentAdmin } = useAuth();
  const [data, setData] = useState<AdminUsersResponse | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [planFilter, setPlanFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedUser, setSelectedUser] = useState<AdminUserItem | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetchAdminUsers({
        page,
        limit: 20,
        search: search.trim() || undefined,
        status: statusFilter || undefined,
        plan: planFilter || undefined,
        role: roleFilter || undefined,
        sortBy,
        sortDir: 'desc',
      });
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load users.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [page, search, statusFilter, planFilter, roleFilter, sortBy]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleConfirmStatus = async (reason?: string) => {
    if (!selectedUser) return;
    const targetStatus = selectedUser.status === 'active' ? 'disabled' : 'active';
    setIsUpdating(true);
    try {
      const res = await updateAdminUserStatus(selectedUser.id, {
        status: targetStatus,
        reason,
      });
      toast.success(
        targetStatus === 'disabled'
          ? `Disabled account (${res.revokedSessions} session(s) revoked).`
          : 'Account enabled.',
      );
      setSelectedUser(null);
      await load();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to update user status.',
      );
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        description="Search accounts, inspect subscription usage, and suspend or restore access."
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search
            className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search name or email…"
            className="h-9 w-full rounded-md border border-input bg-card pl-9 pr-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-md border border-input bg-card px-3 text-sm"
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="disabled">Disabled</option>
        </select>

        <select
          aria-label="Filter by plan"
          value={planFilter}
          onChange={(e) => {
            setPlanFilter(e.target.value);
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
          aria-label="Filter by role"
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
          className="h-9 rounded-md border border-input bg-card px-3 text-sm"
        >
          <option value="">All roles</option>
          <option value="user">User</option>
          <option value="admin">Admin</option>
        </select>

        <select
          aria-label="Sort by"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="h-9 rounded-md border border-input bg-card px-3 text-sm"
        >
          <option value="createdAt">Newest first</option>
          <option value="lastLoginAt">Recent login</option>
          <option value="name">Name</option>
          <option value="email">Email</option>
        </select>
      </div>

      {error ? (
        <ErrorState description={error} onRetry={() => void load()} />
      ) : isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No matching users"
          description="Try adjusting your search or filter criteria."
        />
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">User</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  <th className="px-4 py-3 font-medium">Plan</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Websites</th>
                  <th className="px-4 py-3 font-medium">Registered</th>
                  <th className="px-4 py-3 font-medium">Last login</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.items.map((u) => {
                  const isSelf = currentAdmin?.id === u.id;
                  return (
                    <tr key={u.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <Link
                          href={`/admin/users/${u.id}`}
                          className="font-medium text-foreground hover:text-primary"
                        >
                          {u.name}
                        </Link>
                        <p className="text-xs text-muted-foreground">{u.email}</p>
                      </td>
                      <td className="px-4 py-3 capitalize">{u.role}</td>
                      <td className="px-4 py-3 capitalize">{u.effectivePlan}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={u.status} />
                      </td>
                      <td className="px-4 py-3 tabular-nums">{u.websiteCount}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {formatDateTime(u.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-2">
                          <Link
                            href={`/admin/users/${u.id}`}
                            className="inline-flex h-8 items-center rounded-md border border-border px-2.5 text-xs font-medium text-foreground hover:bg-muted"
                          >
                            View
                          </Link>
                          <Button
                            size="sm"
                            variant={u.status === 'active' ? 'outline' : 'default'}
                            disabled={isSelf && u.status === 'active'}
                            title={
                              isSelf && u.status === 'active'
                                ? 'Cannot disable your own admin account'
                                : undefined
                            }
                            onClick={() => setSelectedUser(u)}
                          >
                            {u.status === 'active' ? 'Disable' : 'Enable'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination pagination={data.pagination} onPageChange={setPage} />
        </div>
      )}

      <UserStatusDialog
        open={Boolean(selectedUser)}
        userName={selectedUser?.name ?? ''}
        userEmail={selectedUser?.email ?? ''}
        targetStatus={selectedUser?.status === 'active' ? 'disabled' : 'active'}
        isSubmitting={isUpdating}
        onClose={() => setSelectedUser(null)}
        onConfirm={(reason) => void handleConfirmStatus(reason)}
      />
    </div>
  );
}
