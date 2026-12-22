export interface AdminPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface AdminOverviewResponse {
  users: {
    total: number;
    active: number;
    disabled: number;
    newRegistrations7d: number;
    byPlan: { free: number; pro: number; business: number };
  };
  websites: {
    total: number;
    active: number;
    paused: number;
    awaitingFirstAudit: number;
    averageHealthScore: number | null;
  };
  audits: {
    total: number;
    completed: number;
    queued: number;
    running: number;
    failed: number;
    cancelled: number;
    successRate: number | null;
    averageDurationMs: number | null;
  };
  billing: {
    isTestMode: boolean;
    currency: string;
    activePaidSubscriptions: number;
    pendingSubscriptions: number;
    cancelledSubscriptions: number;
    failedPayments: number;
    successfulPaymentCount: number;
    successfulPaymentAmountMinor: number;
    estimatedTestMrrMinor: number;
  };
  ai: {
    total: number;
    completed: number;
    pending: number;
    failed: number;
    skipped: number;
    providerRequestCount: number;
    totalTokens: number;
    inputTokens: number;
    outputTokens: number;
    recentErrors: Array<{
      provider: string;
      model: string;
      message: string;
      occurredAt: string;
    }>;
  };
}

export interface AdminAnalyticsResponse {
  days: number;
  registrationsTrend: Array<{ date: string; count: number }>;
  auditsTrend: Array<{ date: string; completed: number; failed: number; total: number }>;
  aiTrend: Array<{ date: string; completed: number; failed: number }>;
  paymentsTrend: Array<{ date: string; successfulMinor: number; failedCount: number }>;
  subscriptionDistribution: Array<{ plan: string; count: number }>;
  websiteStatusDistribution: Array<{ status: string; count: number }>;
}

export interface AdminUserItem {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  status: 'active' | 'disabled';
  emailVerified: boolean;
  subscriptionPlan: string;
  subscriptionStatus: string;
  effectivePlan: string;
  websiteCount: number;
  activeWebsiteCount: number;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AdminUsersResponse {
  items: AdminUserItem[];
  pagination: AdminPagination;
}

export interface AdminUserDetailResponse {
  user: {
    id: string;
    name: string;
    email: string;
    role: 'user' | 'admin';
    status: 'active' | 'disabled';
    emailVerified: boolean;
    lastLoginAt: string | null;
    createdAt: string;
    updatedAt: string;
  };
  subscription: {
    id: string | null;
    plan: string;
    effectivePlan: string;
    status: string;
    provider: string;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    cancelledAt: string | null;
    recurringBillingActive: boolean;
  };
  counts: {
    totalWebsites: number;
    activeWebsites: number;
    completedAudits: number;
    failedAudits: number;
    queuedAudits: number;
    aiGenerations: number;
  };
  websites: Array<{
    id: string;
    name: string;
    hostname: string;
    status: string;
    pauseReason: string | null;
    scheduleIntervalMinutes: number;
    latestOverallScore: number | null;
    lastAuditAt: string | null;
    nextAuditAt: string | null;
  }>;
  payments: Array<{
    id: string;
    provider: string;
    providerPaymentId: string | null;
    amount: number;
    currency: string;
    status: string;
    failureReason: string | null;
    paidAt: string | null;
    createdAt: string;
  }>;
  recentAudits: Array<{
    id: string;
    websiteId: string;
    status: string;
    trigger: string;
    scheduledFor: string | null;
    startedAt: string | null;
    completedAt: string | null;
    durationMs: number | null;
    attemptCount: number;
    errorCode: string | null;
    errorMessage: string | null;
  }>;
  activity: Array<{
    id: string;
    action: string;
    reason: string | null;
    outcome: string;
    actor: { name: string; email: string } | null;
    createdAt: string;
  }>;
}

export interface AdminSubscriptionsResponse {
  items: Array<{
    id: string;
    user: { id: string; name: string; email: string; status: string } | null;
    plan: string;
    effectivePlan: string;
    status: string;
    provider: string;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    cancelledAt: string | null;
    createdAt: string;
  }>;
  pagination: AdminPagination;
}

export interface AdminPaymentsResponse {
  isTestMode: boolean;
  items: Array<{
    id: string;
    user: { id: string; name: string; email: string } | null;
    subscriptionPlan: string | null;
    provider: string;
    providerPaymentId: string | null;
    amount: number;
    currency: string;
    status: string;
    failureReason: string | null;
    paidAt: string | null;
    createdAt: string;
  }>;
  pagination: AdminPagination;
}

export interface AdminWebsitesResponse {
  items: Array<{
    id: string;
    name: string;
    hostname: string;
    owner: { id: string; name: string; email: string; status: string } | null;
    status: string;
    pauseReason: string | null;
    effectivePlan: string;
    scheduleIntervalMinutes: number;
    latestOverallScore: number | null;
    lastAuditAt: string | null;
    nextAuditAt: string | null;
  }>;
  pagination: AdminPagination;
}

export interface AdminAuditsResponse {
  items: Array<{
    id: string;
    website: { id: string; name: string; hostname: string } | null;
    user: { id: string; name: string; email: string } | null;
    status: string;
    trigger: string;
    priority: number;
    scheduledFor: string | null;
    startedAt: string | null;
    completedAt: string | null;
    durationMs: number | null;
    attemptCount: number;
    maxAttempts: number;
    nextRetryAt: string | null;
    errorCode: string | null;
    errorMessage: string | null;
  }>;
  pagination: AdminPagination;
}

export interface AdminJobsSummaryResponse {
  queues: {
    pendingAuditJobs: number;
    runningAuditJobs: number;
    retryPendingAuditJobs: number;
    failedAuditJobs: number;
    pendingAIJobs: number;
    runningAIJobs: number;
    failedAIJobs: number;
    oldestQueuedAgeSeconds: number | null;
  };
  workerConfig: {
    backgroundJobsEnabled: boolean;
    processRole: string;
    auditWorkerConcurrency: number;
    aiWorkerConcurrency: number;
  };
  scheduler: {
    lastRunAt: string | null;
    lastJobCompletedAt: string | null;
  };
  workers: Array<{
    workerId: string;
    processRole: string;
    concurrency: number;
    lastHeartbeatAt: string;
    lastSchedulerRunAt: string | null;
    lastJobCompletedAt: string | null;
    isStale: boolean;
  }>;
}

export interface AdminAISummaryResponse {
  config: {
    enabled: boolean;
    provider: string;
    model: string;
    configured: boolean;
  };
  counts: {
    total: number;
    completed: number;
    pending: number;
    processing: number;
    failed: number;
    skipped: number;
    providerRequestAttempts: number;
    rateLimitOrQuotaFailures: number;
  };
  usage: {
    totalTokens: number;
    inputTokens: number;
    outputTokens: number;
    averageDurationMs: number | null;
  };
  lastSuccessfulGenerationAt: string | null;
  recentErrors: Array<{
    id: string;
    provider: string;
    model: string;
    message: string;
    attemptCount: number;
    occurredAt: string;
  }>;
}

export interface AdminAIGenerationsResponse {
  items: Array<{
    id: string;
    website: { id: string; name: string; hostname: string } | null;
    user: { id: string; name: string; email: string } | null;
    provider: string;
    model: string;
    promptVersion: string;
    status: string;
    attemptCount: number;
    recommendationCount: number;
    usageMetadata: {
      inputTokens?: number;
      outputTokens?: number;
      totalTokens?: number;
    } | null;
    errorMessage: string | null;
    generatedAt: string | null;
    createdAt: string;
  }>;
  pagination: AdminPagination;
}

export type ComponentHealthStatus =
  | 'operational'
  | 'degraded'
  | 'unavailable'
  | 'not_configured'
  | 'unknown';

export interface AdminSystemHealthResponse {
  checkedAt: string;
  api: {
    status: ComponentHealthStatus;
    uptimeSeconds: number;
    version: string;
    environment: string;
  };
  mongodb: {
    status: ComponentHealthStatus;
    readyState: number;
    pingLatencyMs: number | null;
    lastCheckedAt: string;
  };
  workers: {
    status: ComponentHealthStatus;
    enabled: boolean;
    processRole: string;
    activeWorkerCount: number;
    staleWorkerCount: number;
    lastHeartbeatAt: string | null;
    lastSchedulerRunAt: string | null;
    queueBacklog: number;
  };
  razorpay: {
    status: ComponentHealthStatus;
    configured: boolean;
    provider: string;
    mode: string;
    lastProcessedWebhookAt: string | null;
    recentWebhookFailures24h: number;
  };
  ai: {
    status: ComponentHealthStatus;
    enabled: boolean;
    configured: boolean;
    provider: string;
    model: string;
    lastSuccessfulGenerationAt: string | null;
    recentFailures24h: number;
  };
}

export interface AdminActivityResponse {
  items: Array<{
    id: string;
    actor: { id: string; name: string; email: string; role: string } | null;
    action: string;
    targetType: string;
    targetId: string;
    safeMetadata: Record<string, string | number | boolean | null>;
    reason: string | null;
    requestId: string | null;
    outcome: string;
    createdAt: string;
  }>;
  pagination: AdminPagination;
}
