'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, AlertCircle, Globe, Info } from 'lucide-react';
import {
  PageHeader,
  RecommendationCard,
  ScoreRing,
  StatusBadge,
} from '@/components/dashboard/dashboard-widgets';
import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { formatDateTime, formatDuration } from '@/lib/format';
import type { ApiSuccessResponse } from '@/types/api';
import type {
  AuditIssue,
  AuditRunStatus,
  IssueCategory,
  IssueSeverity,
  RecommendationItem,
} from '@/types/dashboard';

interface AuditDetailPayload {
  audit: {
    id: string;
    websiteId: string;
    websiteName: string;
    websiteHostname: string;
    trigger: string;
    status: AuditRunStatus;
    durationMs: number | null;
    errorCode: string | null;
    errorMessage: string | null;
    completedAt: string | null;
    createdAt: string;
  };
  report: {
    id: string;
    auditedUrl: string | null;
    schemaVersion: string;
    scoringVersion: string;
    overallScore: number;
    categoryScores: {
      seo: number;
      performance: number;
      accessibility: number;
      technicalHealth: number;
    };
    coverage: {
      pagesAttempted: number;
      pagesSucceeded: number;
      pagesFailed: number;
      rulesMeasured: number;
    } | null;
    summary: {
      totalPagesAudited: number;
      totalIssues: number;
      criticalIssues: number;
      highIssues: number;
      mediumIssues: number;
      lowIssues: number;
      infoIssues: number;
      robotsTxt: { present: boolean; statusCode: number | null; notes: string | null };
      sitemapXml: { present: boolean; statusCode: number | null; notes: string | null };
    };
    pages: Array<{
      url: string;
      httpStatusCode: number;
      isHttps: boolean;
      responseTimeMs: number;
      pageSizeBytes: number;
      title: string | null;
      metaDescription: string | null;
      headings: { h1Count: number };
      missingAltCount: number;
      structuredData: { hasJsonLd: boolean; schemaTypes: string[]; hasErrors: boolean };
    }>;
    issues: AuditIssue[];
    limitations: string[];
  } | null;
  recommendation: {
    id: string;
    status: string;
    summary: string | null;
    recommendations: RecommendationItem[];
  } | null;
}

export default function AuditReportPage() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<AuditDetailPayload | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'' | IssueCategory>('');
  const [severityFilter, setSeverityFilter] = useState<'' | IssueSeverity>('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<ApiSuccessResponse<AuditDetailPayload>>(
        `/audits/${params.id}`,
      );
      setData(res.data.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load audit report.');
    } finally {
      setIsLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    if (params.id) void load();
  }, [params.id, load]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <Link href="/dashboard/audits" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to audits
        </Link>
        <ErrorState description={error ?? 'Audit not found.'} onRetry={() => void load()} />
      </div>
    );
  }

  const { audit, report, recommendation } = data;
  const filteredIssues = (report?.issues ?? []).filter((issue) => {
    if (categoryFilter && issue.category !== categoryFilter) return false;
    if (severityFilter && issue.severity !== severityFilter) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <Link href="/dashboard/audits" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to audits
      </Link>

      <PageHeader
        title={`${audit.websiteName} Audit Report`}
        description={`${report?.auditedUrl ?? audit.websiteHostname} · ${formatDateTime(audit.completedAt ?? audit.createdAt)} · Duration ${formatDuration(audit.durationMs)}`}
        actions={<StatusBadge status={audit.status} />}
      />

      {!report ? (
        <ErrorState
          title={audit.status === 'failed' ? 'Audit failed' : 'Report not ready'}
          description={
            audit.errorMessage ??
            'No completed report is available for this audit run yet.'
          }
        />
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Health Score Breakdown</CardTitle>
              <CardDescription>
                Scoring v{report.scoringVersion} · {report.summary.totalPagesAudited}{' '}
                page(s) audited
                {report.coverage
                  ? ` (${report.coverage.pagesSucceeded}/${report.coverage.pagesAttempted} succeeded, ${report.coverage.rulesMeasured} rules measured)`
                  : ''}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-6 sm:grid-cols-5">
              <ScoreRing score={report.overallScore} label="Overall" />
              <ScoreRing score={report.categoryScores.seo} label="SEO (35%)" size={96} />
              <ScoreRing score={report.categoryScores.performance} label="Perf (25%)" size={96} />
              <ScoreRing score={report.categoryScores.accessibility} label="A11y (20%)" size={96} />
              <ScoreRing score={report.categoryScores.technicalHealth} label="Tech (20%)" size={96} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Issues ({report.summary.totalIssues})</CardTitle>
                <CardDescription>
                  {report.summary.criticalIssues} critical · {report.summary.highIssues} high ·{' '}
                  {report.summary.mediumIssues} medium · {report.summary.lowIssues} low ·{' '}
                  {report.summary.infoIssues} info
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Filter issues by category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as '' | IssueCategory)}
                  className="h-8 rounded-md border border-input bg-card px-2.5 text-xs"
                >
                  <option value="">All categories</option>
                  <option value="seo">SEO</option>
                  <option value="performance">Performance</option>
                  <option value="accessibility">Accessibility</option>
                  <option value="technical">Technical</option>
                </select>
                <select
                  aria-label="Filter issues by severity"
                  value={severityFilter}
                  onChange={(e) => setSeverityFilter(e.target.value as '' | IssueSeverity)}
                  className="h-8 rounded-md border border-input bg-card px-2.5 text-xs"
                >
                  <option value="">All severities</option>
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                  <option value="info">Info</option>
                </select>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {filteredIssues.length === 0 ? (
                <EmptyState
                  icon={AlertCircle}
                  title="No matching issues"
                  description="No findings match the selected filters."
                />
              ) : (
                filteredIssues.map((issue) => (
                  <div
                    key={issue.code}
                    className="space-y-1.5 rounded-md border border-border bg-background p-4"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={issue.severity} />
                      <Badge variant="neutral" className="capitalize">
                        {issue.category}
                      </Badge>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {issue.code}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-foreground">{issue.title}</h3>
                    {issue.evidence ? (
                      <p className="text-xs text-muted-foreground">
                        <strong>Evidence:</strong> {issue.evidence}
                      </p>
                    ) : null}
                    <p className="text-xs text-foreground">
                      <strong>Action:</strong> {issue.recommendedAction}
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Audited Pages ({report.pages.length})</CardTitle>
            </CardHeader>
            <CardContent>
              {report.pages.length === 0 ? (
                <EmptyState icon={Globe} title="No pages recorded" description="" />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-border text-muted-foreground">
                        <th className="pb-2.5 pr-4">URL</th>
                        <th className="pb-2.5 pr-4">Status</th>
                        <th className="pb-2.5 pr-4">Time</th>
                        <th className="pb-2.5 pr-4">HTML Size</th>
                        <th className="pb-2.5 pr-4">H1</th>
                        <th className="pb-2.5">Missing Alt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {report.pages.map((page) => (
                        <tr key={page.url}>
                          <td className="py-2.5 pr-4 font-medium text-foreground">
                            {page.url}
                            <div className="text-[11px] text-muted-foreground">
                              {page.title ?? 'Missing title'}
                            </div>
                          </td>
                          <td className="py-2.5 pr-4 tabular-nums">{page.httpStatusCode}</td>
                          <td className="py-2.5 pr-4 tabular-nums">{page.responseTimeMs}ms</td>
                          <td className="py-2.5 pr-4 tabular-nums">
                            {(page.pageSizeBytes / 1024).toFixed(1)} KB
                          </td>
                          <td className="py-2.5 pr-4 tabular-nums">{page.headings.h1Count}</td>
                          <td className="py-2.5 tabular-nums">{page.missingAltCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Technical Findings</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 text-sm sm:grid-cols-2">
              <div className="rounded-md border border-border bg-background p-4">
                <p className="font-medium text-foreground">robots.txt</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {report.summary.robotsTxt.present ? 'Present' : 'Not available'}
                  {report.summary.robotsTxt.statusCode
                    ? ` (HTTP ${report.summary.robotsTxt.statusCode})`
                    : ''}
                </p>
              </div>
              <div className="rounded-md border border-border bg-background p-4">
                <p className="font-medium text-foreground">sitemap.xml</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {report.summary.sitemapXml.present ? 'Present' : 'Not available'}
                  {report.summary.sitemapXml.statusCode
                    ? ` (HTTP ${report.summary.sitemapXml.statusCode})`
                    : ''}
                </p>
              </div>
            </CardContent>
          </Card>

          {recommendation && recommendation.recommendations.length > 0 ? (
            <div className="space-y-3">
              <h2 className="text-base font-semibold text-foreground">AI Recommendations</h2>
              {recommendation.recommendations.map((item, idx) => (
                <RecommendationCard key={`${recommendation.id}-${idx}`} item={item} />
              ))}
            </div>
          ) : null}

          {report.limitations.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Info className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  Measurement Limitations
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                  {report.limitations.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}
