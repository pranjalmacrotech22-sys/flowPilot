'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { UserStatusDialog } from '@/components/admin/user-status-dialog';
import { PageHeader, StatusBadge } from '@/components/dashboard/dashboard-widgets';
import { ErrorState } from '@/components/shared/error-state';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import {
  fetchAdminUserDetail,
  updateAdminUserStatus,
} from '@/services/admin.service';
import type { AdminUserDetailResponse } from '@/types/admin';

export default function AdminUserDetailPage() {
  const params = useParams<{ id: string }>();
  const userId = params.id;
  const { user: currentAdmin } = useAuth();
  const [data, setData] = useState<AdminUserDetailResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetchAdminUserDetail(userId);
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load user details.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleConfirm = async (reason?: string) => {
    if (!data) return;
    const targetStatus = data.user.status === 'active' ? 'disabled' : 'active';
    setIsUpdating(true);
    try {
      await updateAdminUserStatus(data.user.id, { status: targetStatus, reason });
      toast.success(
        targetStatus === 'disabled' ? 'User account disabled.' : 'User account enabled.',
      );
      setDialogOpen(false);
      await load();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'Failed to update account status.',
      );
    } finally {
      setIsUpdating(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !data) {
    return <ErrorState description={error ?? 'User not found'} onRetry={() => void load()} />;
  }

  const isSelf = currentAdmin?.id === data.user.id;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/users"
          className="mb-3 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Users
        </Link>
        <PageHeader
          title={data.user.name}
          description={`${data.user.email} · Role: ${data.user.role}`}
          actions={
            <div className="flex items-center gap-2">
              <StatusBadge status={data.user.status} />
              <Button
                size="sm"
                variant={data.user.status === 'active' ? 'destructive' : 'default'}
                disabled={isSelf && data.user.status === 'active'}
                onClick={() => setDialogOpen(true)}
              >
                {data.user.status === 'active' ? 'Disable account' : 'Enable account'}
              </Button>
            </div>
          }
        />
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Effective Plan</CardDescription>
            <CardTitle className="text-xl capitalize">
              {data.subscription.effectivePlan}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Status: {data.subscription.status}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Websites</CardDescription>
            <CardTitle className="text-xl tabular-nums">{data.counts.totalWebsites}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {data.counts.activeWebsites} active
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Audits</CardDescription>
            <CardTitle className="text-xl tabular-nums">
              {data.counts.completedAudits}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {data.counts.failedAudits} failed · {data.counts.queuedAudits} queued
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>AI Generations</CardDescription>
            <CardTitle className="text-xl tabular-nums">{data.counts.aiGenerations}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Last login: {data.user.lastLoginAt ? formatDateTime(data.user.lastLoginAt) : 'Never'}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Monitored Websites</CardTitle>
            <CardDescription>Saved websites for this account.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.websites.length === 0 ? (
              <p className="text-sm text-muted-foreground">No websites added.</p>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {data.websites.map((w) => (
                  <li key={w.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{w.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{w.hostname}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs tabular-nums">
                        {w.latestOverallScore === null ? '—' : `${w.latestOverallScore}/100`}
                      </span>
                      <StatusBadge status={w.status} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Payments (Test Mode)</CardTitle>
            <CardDescription>Verified billing transactions for this user.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.payments.length === 0 ? (
              <p className="text-sm text-muted-foreground">No payment records.</p>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {data.payments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="font-medium text-foreground">
                        ₹{(p.amount / 100).toLocaleString('en-IN')} {p.currency}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {p.providerPaymentId ?? 'Pending reference'} · {formatDateTime(p.createdAt)}
                      </p>
                    </div>
                    <StatusBadge status={p.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Administrative Activity</CardTitle>
          <CardDescription>Audit log of actions targeting this account.</CardDescription>
        </CardHeader>
        <CardContent>
          {data.activity.length === 0 ? (
            <p className="text-sm text-muted-foreground">No administrative actions recorded.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {data.activity.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-medium text-foreground">{item.action}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.reason ?? 'No reason provided'} · By {item.actor?.email ?? 'CLI'}
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(item.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <UserStatusDialog
        open={dialogOpen}
        userName={data.user.name}
        userEmail={data.user.email}
        targetStatus={data.user.status === 'active' ? 'disabled' : 'active'}
        recurringBillingActive={data.subscription.recurringBillingActive}
        isSubmitting={isUpdating}
        onClose={() => setDialogOpen(false)}
        onConfirm={(reason) => void handleConfirm(reason)}
      />
    </div>
  );
}
