'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  CheckCircle2,
  CreditCard,
  Globe,
  Sparkles,
  Users,
} from 'lucide-react';
import { MetricCard, PageHeader } from '@/components/dashboard/dashboard-widgets';
import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import {
  fetchAdminAnalytics,
  fetchAdminOverview,
} from '@/services/admin.service';
import type { AdminAnalyticsResponse, AdminOverviewResponse } from '@/types/admin';

function formatInr(minor: number): string {
  return `₹${(minor / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

export default function AdminDashboardPage() {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [analytics, setAnalytics] = useState<AdminAnalyticsResponse | null>(null);
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (selectedDays: 7 | 30 | 90) => {
    setIsLoading(true);
    setError(null);
    try {
      const [ov, an] = await Promise.all([
        fetchAdminOverview(),
        fetchAdminAnalytics(selectedDays),
      ]);
      setOverview(ov);
      setAnalytics(an);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load admin dashboard metrics.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(days);
  }, [days, load]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Overview"
        description="Live database metrics across users, websites, audits, test-mode billing, and AI usage."
        actions={
          <select
            aria-label="Analytics date range"
            value={days}
            onChange={(e) => setDays(Number(e.target.value) as 7 | 30 | 90)}
            className="h-9 rounded-md border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
        }
      />

      {error ? (
        <ErrorState
          title="Could not load admin metrics"
          description={error}
          onRetry={() => void load(days)}
        />
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Total Users"
          value={overview?.users.total ?? 0}
          helper={
            overview
              ? `${overview.users.active} active · ${overview.users.disabled} disabled · +${overview.users.newRegistrations7d} (7d)`
              : undefined
          }
          icon={Users}
          isLoading={isLoading}
        />
        <MetricCard
          label="Monitored Websites"
          value={overview?.websites.total ?? 0}
          helper={
            overview
              ? `${overview.websites.active} active · ${overview.websites.paused} paused · ${overview.websites.awaitingFirstAudit} awaiting audit`
              : undefined
          }
          icon={Globe}
          isLoading={isLoading}
        />
        <MetricCard
          label="Audit Success Rate"
          value={
            overview?.audits.successRate === null || overview?.audits.successRate === undefined
              ? '—'
              : `${overview.audits.successRate}%`
          }
          helper={
            overview
              ? `${overview.audits.completed} completed · ${overview.audits.failed} failed · ${overview.audits.queued} queued`
              : undefined
          }
          icon={CheckCircle2}
          isLoading={isLoading}
        />
        <MetricCard
          label="Test-Mode Est. MRR"
          value={overview ? formatInr(overview.billing.estimatedTestMrrMinor) : '₹0'}
          helper={
            overview
              ? `${overview.billing.activePaidSubscriptions} active paid · ${overview.billing.failedPayments} failed payments`
              : undefined
          }
          icon={CreditCard}
          isLoading={isLoading}
        />
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Avg Website Health"
          value={
            overview?.websites.averageHealthScore === null ||
            overview?.websites.averageHealthScore === undefined
              ? '—'
              : `${overview.websites.averageHealthScore}/100`
          }
          helper="Latest completed scores"
          icon={Activity}
          isLoading={isLoading}
        />
        <MetricCard
          label="Plan Breakdown"
          value={
            overview
              ? `${overview.users.byPlan.free} / ${overview.users.byPlan.pro} / ${overview.users.byPlan.business}`
              : '0 / 0 / 0'
          }
          helper="Free / Pro / Business users"
          icon={Users}
          isLoading={isLoading}
        />
        <MetricCard
          label="AI Generations"
          value={overview?.ai.completed ?? 0}
          helper={
            overview
              ? `${overview.ai.pending} pending · ${overview.ai.failed} failed · ${overview.ai.providerRequestCount} attempts`
              : undefined
          }
          icon={Sparkles}
          isLoading={isLoading}
        />
        <MetricCard
          label="AI Tokens Recorded"
          value={overview ? overview.ai.totalTokens.toLocaleString() : '0'}
          helper={
            overview
              ? `In: ${overview.ai.inputTokens.toLocaleString()} · Out: ${overview.ai.outputTokens.toLocaleString()}`
              : undefined
          }
          icon={Sparkles}
          isLoading={isLoading}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>User Registrations Trend</CardTitle>
            <CardDescription>Daily new accounts (UTC, last {days} days).</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : !analytics || analytics.registrationsTrend.every((d) => d.count === 0) ? (
              <EmptyState
                icon={Users}
                title="No registrations in range"
                description="New account sign-ups will appear here."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={analytics.registrationsTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="count"
                    name="Registrations"
                    stroke="#4F46E5"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Audit Execution Trend</CardTitle>
            <CardDescription>Completed vs failed audits (UTC, last {days} days).</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : !analytics || analytics.auditsTrend.every((d) => d.total === 0) ? (
              <EmptyState
                icon={Activity}
                title="No audit runs in range"
                description="Scheduled and manual audits will populate this chart."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.auditsTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="completed" name="Completed" fill="#16A34A" />
                  <Bar dataKey="failed" name="Failed" fill="#DC2626" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Subscription Distribution</CardTitle>
            <CardDescription>Current stored subscription plans.</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : !analytics || analytics.subscriptionDistribution.length === 0 ? (
              <EmptyState
                icon={CreditCard}
                title="No subscriptions found"
                description="Subscription plan distribution will appear here."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.subscriptionDistribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="plan" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Accounts" fill="#4F46E5" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>AI Generation Trend</CardTitle>
            <CardDescription>Completed vs failed AI analyses (last {days} days).</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : !analytics ||
              analytics.aiTrend.every((d) => d.completed === 0 && d.failed === 0) ? (
              <EmptyState
                icon={Sparkles}
                title="No AI generations in range"
                description="AI recommendation runs will appear here."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.aiTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="completed" name="Completed" fill="#4F46E5" />
                  <Bar dataKey="failed" name="Failed" fill="#DC2626" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
