'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import { ArrowLeft, AlertCircle, History, Play, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import {
  PageHeader,
  RecommendationCard,
  ScoreRing,
  StatusBadge,
} from '@/components/dashboard/dashboard-widgets';
import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { Spinner } from '@/components/shared/spinner';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { formatDateTime, formatDuration, formatInterval, formatRelativeDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  fetchWebsiteDetail,
  triggerWebsiteAuditRequest,
} from '@/services/dashboard.service';
import type { WebsiteDetailResponse } from '@/types/dashboard';

const HealthTrendChart = dynamic(
  () =>
    import('@/components/dashboard/health-trend-chart').then(
      (mod) => mod.HealthTrendChart,
    ),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" /> },
);

type TabKey = 'overview' | 'history' | 'issues' | 'recommendations';

export default function WebsiteDetailPage() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<WebsiteDetailResponse | null>(null);
  const [tab, setTab] = useState<TabKey>('overview');
  const [isLoading, setIsLoading] = useState(true);
  const [isTriggering, setIsTriggering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    setError(null);
    try {
      const res = await fetchWebsiteDetail(params.id);
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load website details.',
      );
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    if (params.id) {
      void load();
    }
  }, [params.id, load]);

  const activeRun = data?.auditHistory.find(
    (run) => run.status === 'queued' || run.status === 'running',
  );

  // Controlled polling while an audit is queued or running (pauses when tab hidden)
  useEffect(() => {
    if (!activeRun) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void load(true);
      }
    }, 6000);
    return () => clearInterval(timer);
  }, [activeRun, load]);

  const handleRunAudit = async () => {
    if (!data) return;
    setIsTriggering(true);
    try {
      const result = await triggerWebsiteAuditRequest(data.website.id);
      if (result.auditRun.status === 'completed') {
        toast.success('Audit completed with scores and AI recommendations.');
      } else if (result.auditRun.status === 'failed') {
        toast.error('Audit finished with issues. Check Audit History for details.');
      } else {
        toast.success(
          result.reused
            ? 'An audit is already queued or in progress.'
            : 'Audit queued for background execution.',
        );
      }
      await load(true);
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'Could not run audit.',
      );
    } finally {
      setIsTriggering(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <Link
          href="/dashboard/websites"
          className={buttonVariants({ variant: 'ghost', size: 'sm' })}
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to websites
        </Link>
        <ErrorState
          title="Website unavailable"
          description={error ?? 'Website could not be found.'}
          onRetry={() => void load()}
        />
      </div>
    );
  }

  const { website, latestReport, trendPoints, auditHistory, recommendations } = data;
  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: 'overview', label: 'Overview' },
    { key: 'history', label: `Audit History (${auditHistory.length})` },
    { key: 'issues', label: `Issues (${latestReport?.issues.length ?? 0})` },
    { key: 'recommendations', label: 'AI Recommendations' },
  ];

  return (
    <div className="space-y-6">
      <Link
        href="/dashboard/websites"
        className={buttonVariants({ variant: 'ghost', size: 'sm' })}
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to websites
      </Link>

      <PageHeader
        title={website.name}
        description={`${website.url} · ${formatInterval(website.scheduleIntervalMinutes)} · Last audit: ${formatRelativeDate(website.lastAuditAt)}`}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge status={website.status} />
            <Button
              size="sm"
              variant="outline"
              disabled={
                isTriggering ||
                website.status !== 'active' ||
                activeRun?.status === 'running'
              }
              onClick={() => void handleRunAudit()}
            >
              {isTriggering ? (
                <Spinner label="Running audit" />
              ) : (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {isTriggering
                ? 'Running audit...'
                : activeRun?.status === 'running'
                  ? 'Audit running...'
                  : activeRun?.status === 'queued'
                    ? 'Run now'
                    : 'Run audit'}
            </Button>
          </div>
        }
      />

      {activeRun ? (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-md border border-primary/20 bg-primary/5 px-4 py-3 text-sm text-foreground"
        >
          <Spinner className="text-primary" label="Background audit active" />
          <span>
            {activeRun.status === 'running'
              ? 'Audit in progress. Results will appear automatically when completed.'
              : 'Audit queued. Waiting for an available background worker.'}
          </span>
        </div>
      ) : null}

      <div className="flex gap-1 overflow-x-auto border-b border-border" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              'whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors',
              tab === t.key
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Score Breakdown</CardTitle>
              <CardDescription>
                Latest audit scores across SEO, performance, accessibility, and technical health.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-6 sm:grid-cols-5">
              <ScoreRing score={latestReport?.overallScore ?? null} label="Overall" />
              <ScoreRing score={latestReport?.categoryScores.seo ?? null} label="SEO" size={96} />
              <ScoreRing
                score={latestReport?.categoryScores.performance ?? null}
                label="Performance"
                size={96}
              />
              <ScoreRing
                score={latestReport?.categoryScores.accessibility ?? null}
                label="Accessibility"
                size={96}
              />
              <ScoreRing
                score={latestReport?.categoryScores.technicalHealth ?? null}
                label="Technical"
                size={96}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Score History</CardTitle>
            </CardHeader>
            <CardContent>
              <HealthTrendChart points={trendPoints} />
            </CardContent>
          </Card>
        </div>
      ) : null}

      {tab === 'history' ? (
        <Card>
          <CardContent className="p-5">
            {auditHistory.length === 0 ? (
              <EmptyState
                icon={History}
                title="No audits yet"
                description="Historical runs for this website will appear here once audits execute."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                      <th className="pb-3 pr-4">Date</th>
                      <th className="pb-3 pr-4">Status</th>
                      <th className="pb-3 pr-4">Trigger</th>
                      <th className="pb-3 pr-4">Duration</th>
                      <th className="pb-3 text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {auditHistory.map((run) => (
                      <tr key={run.id}>
                        <td className="py-3 pr-4">{formatDateTime(run.completedAt ?? run.createdAt)}</td>
                        <td className="py-3 pr-4">
                          <StatusBadge status={run.status} />
                        </td>
                        <td className="py-3 pr-4 capitalize text-muted-foreground">{run.trigger}</td>
                        <td className="py-3 pr-4 text-muted-foreground">{formatDuration(run.durationMs)}</td>
                        <td className="py-3 text-right font-semibold tabular-nums">
                          {run.overallScore === null ? '—' : run.overallScore}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {tab === 'issues' ? (
        <div className="space-y-3">
          {!latestReport || latestReport.issues.length === 0 ? (
            <EmptyState
              icon={AlertCircle}
              title="No issues recorded"
              description="Detected issues from the latest completed audit report will appear here."
            />
          ) : (
            latestReport.issues.map((issue) => (
              <Card key={issue.code}>
                <CardContent className="space-y-2 p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={issue.severity} />
                    <span className="text-xs font-medium uppercase text-muted-foreground">
                      {issue.category}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-foreground">{issue.title}</h3>
                  <p className="text-sm text-muted-foreground">{issue.description}</p>
                  <p className="text-xs text-foreground">
                    <strong>Recommended action:</strong> {issue.recommendedAction}
                  </p>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      ) : null}

      {tab === 'recommendations' ? (
        <div className="space-y-4">
          {recommendations.length === 0 ||
          recommendations.every((doc) => doc.recommendations.length === 0) ? (
            <EmptyState
              icon={Sparkles}
              title="No AI recommendations yet"
              description="AI-generated fixes for this website will appear after a completed report is analyzed."
            />
          ) : (
            recommendations.flatMap((doc) =>
              doc.recommendations.map((item, idx) => (
                <RecommendationCard key={`${doc.id}-${idx}`} item={item} />
              )),
            )
          )}
        </div>
      ) : null}
    </div>
  );
}
