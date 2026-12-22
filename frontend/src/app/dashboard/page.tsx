'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Globe,
  History,
  Plus,
  Sparkles,
} from 'lucide-react';
import { AddWebsiteDialog } from '@/components/dashboard/add-website-dialog';
import {
  MetricCard,
  PageHeader,
  StatusBadge,
  UpgradePrompt,
} from '@/components/dashboard/dashboard-widgets';
import { EmptyState } from '@/components/shared/empty-state';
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
import { formatDateTime, formatRelativeDate, getGreeting } from '@/lib/format';
import { useAuth } from '@/providers/auth-provider';
import {
  fetchDashboardOverview,
  fetchHealthTrends,
} from '@/services/dashboard.service';
import type { DashboardOverviewResponse, HealthTrendPoint } from '@/types/dashboard';

const HealthTrendChart = dynamic(
  () =>
    import('@/components/dashboard/health-trend-chart').then(
      (mod) => mod.HealthTrendChart,
    ),
  {
    ssr: false,
    loading: () => <Skeleton className="h-64 w-full" />,
  },
);

export default function DashboardOverviewPage() {
  const { user, subscription } = useAuth();
  const [overview, setOverview] = useState<DashboardOverviewResponse | null>(null);
  const [trends, setTrends] = useState<HealthTrendPoint[]>([]);
  const [days, setDays] = useState(30);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const loadData = useCallback(async (selectedDays: number) => {
    setIsLoading(true);
    setError(null);
    try {
      const [overviewData, trendsData] = await Promise.all([
        fetchDashboardOverview(),
        fetchHealthTrends(selectedDays),
      ]);
      setOverview(overviewData);
      setTrends(trendsData.points);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load dashboard overview.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(days);
  }, [days, loadData]);

  const effectivePlan =
    overview?.usage.effectivePlan ?? subscription?.effectivePlan ?? 'free';
  const firstName = user?.name?.trim().split(/\s+/)[0] || 'there';

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${getGreeting()}, ${firstName}`}
        description="Here's how your monitored websites are performing."
        actions={
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add website
          </Button>
        }
      />

      {error ? (
        <ErrorState
          title="Could not load dashboard"
          description={error}
          onRetry={() => void loadData(days)}
        />
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Monitored Websites"
          value={overview?.metrics.monitoredWebsites ?? 0}
          helper={
            overview
              ? `${overview.metrics.activeWebsites} active · limit ${overview.usage.websiteLimit ?? 'Unlimited'}`
              : undefined
          }
          icon={Globe}
          isLoading={isLoading}
        />
        <MetricCard
          label="Average Website Health"
          value={
            overview?.metrics.averageHealthScore === null ||
            overview?.metrics.averageHealthScore === undefined
              ? '—'
              : `${overview.metrics.averageHealthScore}/100`
          }
          helper={
            overview?.metrics.averageHealthScore === null
              ? 'Available after first audit'
              : 'Across scored websites'
          }
          icon={Activity}
          isLoading={isLoading}
        />
        <MetricCard
          label="Completed Audits"
          value={overview?.metrics.completedAudits ?? 0}
          helper="All-time finished runs"
          icon={CheckCircle2}
          isLoading={isLoading}
        />
        <MetricCard
          label="Issues Detected"
          value={overview?.metrics.issuesDetected ?? 0}
          helper="From latest audit reports"
          icon={AlertTriangle}
          isLoading={isLoading}
        />
      </section>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Website Health Overview</CardTitle>
            <CardDescription>
              Historical average health scores across completed audits (0–100).
            </CardDescription>
          </div>
          {trends.length > 0 ? (
            <select
              aria-label="Select date range"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="h-8 rounded-md border border-input bg-card px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
          ) : null}
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <HealthTrendChart points={trends} />
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Recent Audit Activity</CardTitle>
              <CardDescription>Latest audit runs across your websites.</CardDescription>
            </div>
            <Link
              href="/dashboard/audits"
              className="text-xs font-medium text-primary hover:underline"
            >
              View all
            </Link>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : !overview || overview.recentAudits.length === 0 ? (
              <EmptyState
                icon={History}
                title="No audits recorded yet"
                description="Audit activity will appear here once website audits are scheduled or triggered."
              />
            ) : (
              <ul className="divide-y divide-border">
                {overview.recentAudits.map((audit) => (
                  <li
                    key={audit.id}
                    className="flex items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/dashboard/websites/${audit.websiteId}`}
                        className="truncate font-medium text-foreground hover:text-primary"
                      >
                        {audit.websiteName}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">
                        {audit.websiteHostname} · {audit.trigger} ·{' '}
                        {formatDateTime(audit.completedAt ?? audit.createdAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2.5">
                      {audit.overallScore !== null ? (
                        <span className="font-semibold text-foreground tabular-nums">
                          {audit.overallScore}
                        </span>
                      ) : null}
                      <StatusBadge status={audit.status} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Monitored Websites</CardTitle>
              <CardDescription>Quick view of your tracked domains.</CardDescription>
            </div>
            <Link
              href="/dashboard/websites"
              className="text-xs font-medium text-primary hover:underline"
            >
              Manage
            </Link>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : !overview || overview.websites.length === 0 ? (
              <EmptyState
                icon={Globe}
                title="No websites added yet"
                description="Add your first website to start monitoring its health."
                action={
                  <Button size="sm" variant="outline" onClick={() => setAddOpen(true)}>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add website
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y divide-border">
                {overview.websites.map((site) => (
                  <li
                    key={site.id}
                    className="flex items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/dashboard/websites/${site.id}`}
                        className="truncate font-medium text-foreground hover:text-primary"
                      >
                        {site.name}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">
                        {site.hostname} · Last: {formatRelativeDate(site.lastAuditAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2.5">
                      <span className="text-xs font-medium text-foreground tabular-nums">
                        {site.latestOverallScore === null
                          ? '—'
                          : `${site.latestOverallScore}/100`}
                      </span>
                      <StatusBadge status={site.status} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {overview && !overview.usage.aiRecommendationsEnabled ? (
        <UpgradePrompt
          title="Unlock AI recommendations"
          description="AI-generated SEO, performance, and accessibility fixes are available on eligible plans."
          ctaLabel="View billing plans"
        />
      ) : (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>AI Recommendations Preview</CardTitle>
              <CardDescription>Recent actionable insights from completed audits.</CardDescription>
            </div>
            <Link
              href="/dashboard/recommendations"
              className="text-xs font-medium text-primary hover:underline"
            >
              View all
            </Link>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-24 w-full" />
            ) : !overview || overview.aiRecommendationsPreview.length === 0 ? (
              <EmptyState
                icon={Sparkles}
                title="No AI recommendations yet"
                description="Actionable recommendations will appear here after your first completed audit report is analyzed."
              />
            ) : (
              <ul className="divide-y divide-border">
                {overview.aiRecommendationsPreview.map((item) => (
                  <li key={item.id} className="space-y-1 py-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-foreground">{item.websiteName}</span>
                      <span className="text-xs text-muted-foreground">
                        {item.recommendationCount} items
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {item.summary ?? 'Analysis completed.'}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      <AddWebsiteDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        plan={effectivePlan}
      />
    </div>
  );
}
