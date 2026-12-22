'use client';

import { useCallback, useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import {
  PageHeader,
  Pagination,
  RecommendationCard,
  UpgradePrompt,
} from '@/components/dashboard/dashboard-widgets';
import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { fetchRecommendations } from '@/services/dashboard.service';
import type {
  PriorityLevel,
  RecommendationCategory,
  RecommendationsResponse,
} from '@/types/dashboard';

export default function RecommendationsPage() {
  const [data, setData] = useState<RecommendationsResponse | null>(null);
  const [category, setCategory] = useState<'' | RecommendationCategory>('');
  const [priority, setPriority] = useState<'' | PriorityLevel>('');
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetchRecommendations({
        page,
        limit: 10,
        category: category || undefined,
        priority: priority || undefined,
      });
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load AI recommendations.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [page, category, priority]);

  useEffect(() => {
    void load();
  }, [load]);

  const flattened =
    data?.items.flatMap((doc) =>
      doc.recommendations.map((item, idx) => ({
        key: `${doc.id}-${idx}`,
        websiteName: doc.websiteName,
        item,
      })),
    ) ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Recommendations"
        description="Structured, prioritized fixes generated from saved website audit reports."
      />

      {!isLoading && data && !data.aiEnabled ? (
        <UpgradePrompt
          title="AI recommendations require Pro or Business"
          description="Upgrade your subscription to unlock automated AI analysis of SEO, performance, accessibility, and technical issues."
          ctaLabel="Upgrade plan"
        />
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Filter by category"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value as '' | RecommendationCategory);
            setPage(1);
          }}
          className="h-9 rounded-md border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">All categories</option>
          <option value="seo">SEO</option>
          <option value="performance">Performance</option>
          <option value="accessibility">Accessibility</option>
          <option value="content">Content</option>
          <option value="technical">Technical</option>
        </select>

        <select
          aria-label="Filter by priority"
          value={priority}
          onChange={(e) => {
            setPriority(e.target.value as '' | PriorityLevel);
            setPage(1);
          }}
          className="h-9 rounded-md border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">All priorities</option>
          <option value="high">High priority</option>
          <option value="medium">Medium priority</option>
          <option value="low">Low priority</option>
        </select>
      </div>

      {error ? (
        <ErrorState description={error} onRetry={() => void load()} />
      ) : isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
        </div>
      ) : flattened.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="No AI recommendations available"
          description={
            data?.aiEnabled
              ? 'Recommendations will appear here after completed audit reports are analyzed.'
              : 'Historical recommendations from previous paid plans (if any) are shown here read-only.'
          }
        />
      ) : (
        <div className="space-y-4">
          {flattened.map(({ key, item, websiteName }) => (
            <RecommendationCard key={key} item={item} websiteName={websiteName} />
          ))}
          {data ? <Pagination pagination={data.pagination} onPageChange={setPage} /> : null}
        </div>
      )}
    </div>
  );
}
