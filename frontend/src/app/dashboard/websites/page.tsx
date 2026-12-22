'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ExternalLink,
  Globe,
  Pause,
  Pencil,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { AddWebsiteDialog } from '@/components/dashboard/add-website-dialog';
import {
  ModalDialog,
  PageHeader,
  Pagination,
  SearchInput,
  StatusBadge,
  UsageProgress,
} from '@/components/dashboard/dashboard-widgets';
import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { formatInterval, formatRelativeDate } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import {
  deleteWebsiteRequest,
  fetchWebsites,
  pauseWebsiteRequest,
  resumeWebsiteRequest,
} from '@/services/dashboard.service';
import type {
  BillingUsage,
  PaginationMeta,
  WebsiteStatus,
  WebsiteSummary,
} from '@/types/dashboard';

export default function WebsitesPage() {
  const { subscription } = useAuth();
  const [items, setItems] = useState<WebsiteSummary[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [usage, setUsage] = useState<BillingUsage | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'' | WebsiteStatus>('');
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [editingWebsite, setEditingWebsite] = useState<WebsiteSummary | null>(null);
  const [deletingWebsite, setDeletingWebsite] = useState<WebsiteSummary | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadWebsites = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await fetchWebsites({
        page,
        limit: 10,
        search: search.trim() || undefined,
        status: status || undefined,
      });
      setItems(data.items);
      setPagination(data.pagination);
      setUsage(data.usage);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load websites.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [page, search, status]);

  useEffect(() => {
    void loadWebsites();
  }, [loadWebsites]);

  const handleTogglePause = async (site: WebsiteSummary) => {
    const previous = items;
    const nextStatus: WebsiteStatus = site.status === 'active' ? 'paused' : 'active';
    setBusyId(site.id);
    // Optimistic update with rollback on failure
    setItems((curr) =>
      curr.map((item) =>
        item.id === site.id ? { ...item, status: nextStatus } : item,
      ),
    );
    try {
      if (site.status === 'active') {
        await pauseWebsiteRequest(site.id);
        toast.success(`Paused monitoring for ${site.name}`);
      } else {
        await resumeWebsiteRequest(site.id);
        toast.success(`Resumed monitoring for ${site.name}`);
      }
      await loadWebsites();
    } catch (err) {
      setItems(previous);
      toast.error(
        err instanceof ApiClientError
          ? err.message
          : 'Could not update monitoring status.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingWebsite) return;
    setBusyId(deletingWebsite.id);
    try {
      await deleteWebsiteRequest(deletingWebsite.id);
      toast.success(`Removed ${deletingWebsite.name}`);
      setDeletingWebsite(null);
      await loadWebsites();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'Could not remove website.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const effectivePlan = usage?.effectivePlan ?? subscription?.effectivePlan ?? 'free';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Websites"
        description="Add verified public websites, adjust schedules, and manage monitoring."
        actions={
          <Button
            size="sm"
            onClick={() => {
              setEditingWebsite(null);
              setAddOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add website
          </Button>
        }
      />

      <Card>
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
              <SearchInput
                value={search}
                onChange={(val) => {
                  setSearch(val);
                  setPage(1);
                }}
                placeholder="Search by name or domain..."
                className="flex-1 sm:max-w-xs"
              />
              <select
                aria-label="Filter by status"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value as '' | WebsiteStatus);
                  setPage(1);
                }}
                className="h-9 rounded-md border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">All statuses</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
              </select>
            </div>
            {usage ? (
              <div className="w-full sm:w-52">
                <UsageProgress
                  used={usage.activeWebsites}
                  limit={usage.websiteLimit}
                  label="Active usage"
                />
              </div>
            ) : null}
          </div>

          {error ? (
            <ErrorState description={error} onRetry={() => void loadWebsites()} />
          ) : isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={Globe}
              title="No websites found"
              description={
                search || status
                  ? 'No websites match your current filters.'
                  : 'No websites added yet. Add your first website to start monitoring its health.'
              }
              action={
                !search && !status ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingWebsite(null);
                      setAddOpen(true);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add website
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                      <th className="pb-3 pr-4">Website</th>
                      <th className="pb-3 pr-4">Health</th>
                      <th className="pb-3 pr-4">Status</th>
                      <th className="pb-3 pr-4">Frequency</th>
                      <th className="pb-3 pr-4">Last audit</th>
                      <th className="pb-3 pr-4">Next audit</th>
                      <th className="pb-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {items.map((site) => (
                      <tr key={site.id}>
                        <td className="py-3.5 pr-4">
                          <Link
                            href={`/dashboard/websites/${site.id}`}
                            className="font-medium text-foreground hover:text-primary"
                          >
                            {site.name}
                          </Link>
                          <p className="text-xs text-muted-foreground">{site.hostname}</p>
                        </td>
                        <td className="py-3.5 pr-4 font-semibold text-foreground tabular-nums">
                          {site.latestOverallScore === null
                            ? '—'
                            : `${site.latestOverallScore}/100`}
                        </td>
                        <td className="py-3.5 pr-4">
                          <StatusBadge status={site.status} />
                        </td>
                        <td className="py-3.5 pr-4 text-muted-foreground">
                          {formatInterval(site.scheduleIntervalMinutes)}
                        </td>
                        <td className="py-3.5 pr-4 text-muted-foreground">
                          {formatRelativeDate(site.lastAuditAt)}
                        </td>
                        <td className="py-3.5 pr-4 text-muted-foreground">
                          {site.status === 'paused' ? '—' : formatRelativeDate(site.nextAuditAt)}
                        </td>
                        <td className="py-3.5">
                          <div className="flex items-center justify-end gap-1">
                            <a
                              href={site.finalUrl ?? site.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Open ${site.name} in new tab`}
                              className={buttonVariants({ variant: 'ghost', size: 'icon' })}
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Edit ${site.name}`}
                              onClick={() => {
                                setEditingWebsite(site);
                                setAddOpen(true);
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={busyId === site.id}
                              aria-label={
                                site.status === 'active'
                                  ? `Pause ${site.name}`
                                  : `Resume ${site.name}`
                              }
                              onClick={() => void handleTogglePause(site)}
                            >
                              {site.status === 'active' ? (
                                <Pause className="h-3.5 w-3.5" />
                              ) : (
                                <Play className="h-3.5 w-3.5" />
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Remove ${site.name}`}
                              onClick={() => setDeletingWebsite(site)}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-destructive" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3 md:hidden">
                {items.map((site) => (
                  <div
                    key={site.id}
                    className="space-y-3 rounded-md border border-border bg-background p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Link
                          href={`/dashboard/websites/${site.id}`}
                          className="font-medium text-foreground hover:text-primary"
                        >
                          {site.name}
                        </Link>
                        <p className="text-xs text-muted-foreground">{site.hostname}</p>
                      </div>
                      <StatusBadge status={site.status} />
                    </div>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        Score:{' '}
                        <strong className="text-foreground tabular-nums">
                          {site.latestOverallScore === null
                            ? '—'
                            : `${site.latestOverallScore}/100`}
                        </strong>
                      </span>
                      <span>{formatInterval(site.scheduleIntervalMinutes)}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setEditingWebsite(site);
                          setAddOpen(true);
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busyId === site.id}
                        onClick={() => void handleTogglePause(site)}
                      >
                        {site.status === 'active' ? 'Pause' : 'Resume'}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setDeletingWebsite(site)}
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              <Pagination pagination={pagination} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>

      <AddWebsiteDialog
        open={addOpen}
        onClose={() => {
          setAddOpen(false);
          setEditingWebsite(null);
        }}
        plan={effectivePlan}
        editingWebsite={editingWebsite}
        onSuccess={() => void loadWebsites()}
      />

      <ModalDialog
        open={Boolean(deletingWebsite)}
        onClose={() => setDeletingWebsite(null)}
        title={`Remove ${deletingWebsite?.name ?? 'website'}?`}
        description="This stops future scheduled audits and releases your active website slot immediately."
      >
        <div className="space-y-4 text-sm text-muted-foreground">
          <p>
            Historical audit reports and past AI recommendations are preserved in the
            database using soft deletion, while any queued audits are cancelled.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeletingWebsite(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={Boolean(busyId)}
              onClick={() => void handleConfirmDelete()}
            >
              Remove website
            </Button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
