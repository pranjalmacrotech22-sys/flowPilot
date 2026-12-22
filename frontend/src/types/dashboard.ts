import type { SubscriptionPlan, SubscriptionStatus } from './auth';

export type WebsiteStatus = 'active' | 'paused';
export type WebsitePauseReason = 'manual' | 'plan_limit' | 'account_disabled' | null;
export type AuditTrigger = 'scheduled' | 'manual' | 'retry';
export type AuditRunStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
export type IssueSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';
export type IssueCategory = 'seo' | 'performance' | 'accessibility' | 'technical';
export type RecommendationCategory =
  | 'seo'
  | 'performance'
  | 'accessibility'
  | 'content'
  | 'technical';
export type PriorityLevel = 'high' | 'medium' | 'low';
export type EffortLevel = 'low' | 'medium' | 'high';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface BillingUsage {
  plan: SubscriptionPlan;
  effectivePlan: SubscriptionPlan;
  status: SubscriptionStatus;
  activeWebsites: number;
  pausedWebsites: number;
  totalWebsites: number;
  websiteLimit: number | null;
  minAuditIntervalMinutes: number;
  aiRecommendationsEnabled: boolean;
  priorityQueue: boolean;
}

export interface PlanCatalogItem {
  plan: SubscriptionPlan;
  displayName: string;
  maxWebsites: number | null;
  minAuditIntervalMinutes: number;
  aiRecommendationsEnabled: boolean;
  priorityQueue: boolean;
  demoMonthlyPriceMinor: number;
  currency: 'INR';
}

export interface PaymentTransactionSummary {
  id: string;
  provider: string;
  amount: number;
  currency: string;
  status: 'pending' | 'successful' | 'failed' | 'refunded';
  failureReason: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface BillingSubscriptionResponse {
  subscription: {
    plan: SubscriptionPlan;
    effectivePlan: SubscriptionPlan;
    status: SubscriptionStatus;
    provider: string;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    cancelledAt: string | null;
  };
  usage: BillingUsage;
  plans: PlanCatalogItem[];
  transactions: PaymentTransactionSummary[];
}

export interface WebsiteSummary {
  id: string;
  name: string;
  url: string;
  normalizedUrl?: string;
  finalUrl?: string | null;
  hostname: string;
  status: WebsiteStatus;
  pauseReason: WebsitePauseReason;
  scheduleIntervalMinutes: number;
  validationStatus?: 'verified' | 'pending' | 'failed';
  lastValidatedAt?: string | null;
  lastValidationStatusCode?: number | null;
  lastAuditAt: string | null;
  nextAuditAt: string | null;
  latestOverallScore: number | null;
  createdAt?: string;
}

export interface AuditListItem {
  id: string;
  websiteId: string;
  websiteName: string;
  websiteHostname: string;
  trigger: AuditTrigger;
  status: AuditRunStatus;
  overallScore: number | null;
  durationMs: number | null;
  completedAt: string | null;
  createdAt: string;
}

export interface HealthTrendPoint {
  date: string;
  averageScore: number;
  auditCount: number;
}

export interface AIRecommendationPreview {
  id: string;
  websiteName: string;
  websiteHostname: string;
  summary: string | null;
  recommendationCount: number;
  generatedAt: string;
}

export interface DashboardOverviewResponse {
  metrics: {
    monitoredWebsites: number;
    activeWebsites: number;
    averageHealthScore: number | null;
    completedAudits: number;
    issuesDetected: number;
  };
  usage: BillingUsage;
  recentAudits: AuditListItem[];
  websites: WebsiteSummary[];
  aiRecommendationsPreview: AIRecommendationPreview[];
}

export interface RecommendationItem {
  category: RecommendationCategory;
  priority: PriorityLevel;
  title: string;
  explanation: string;
  suggestedFix: string;
  expectedBenefit: string;
  effort: EffortLevel;
  relatedIssueCodes: string[];
}

export interface RecommendationDoc {
  id: string;
  websiteId: string;
  websiteName: string;
  websiteHostname: string;
  summary: string | null;
  recommendations: RecommendationItem[];
  generatedAt: string;
}

export interface RecommendationsResponse {
  effectivePlan: SubscriptionPlan;
  aiEnabled: boolean;
  items: RecommendationDoc[];
  pagination: PaginationMeta;
}

export interface AuditIssue {
  code: string;
  category: IssueCategory;
  severity: IssueSeverity;
  title: string;
  description: string;
  affectedPageUrl: string | null;
  evidence: string | null;
  recommendedAction: string;
}

export interface WebsiteDetailResponse {
  website: WebsiteSummary;
  latestReport: {
    id: string;
    auditRunId: string;
    overallScore: number;
    categoryScores: {
      seo: number;
      performance: number;
      accessibility: number;
      technicalHealth: number;
    };
    summary: {
      totalPagesAudited: number;
      totalIssues: number;
      criticalIssues: number;
      highIssues: number;
      mediumIssues: number;
      lowIssues: number;
      infoIssues: number;
    };
    issues: AuditIssue[];
    createdAt: string;
  } | null;
  trendPoints: Array<{ date: string; score: number }>;
  auditHistory: Array<{
    id: string;
    trigger: AuditTrigger;
    status: AuditRunStatus;
    durationMs: number | null;
    overallScore: number | null;
    completedAt: string | null;
    createdAt: string;
  }>;
  recommendations: Array<{
    id: string;
    status: string;
    summary: string | null;
    recommendations: RecommendationItem[];
    generatedAt: string;
  }>;
}
