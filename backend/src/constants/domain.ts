export const USER_ROLES = ['user', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ['active', 'disabled'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const SUBSCRIPTION_PLANS = ['free', 'pro', 'business'] as const;
export type SubscriptionPlan = (typeof SUBSCRIPTION_PLANS)[number];

export const SUBSCRIPTION_STATUSES = [
  'active',
  'pending',
  'past_due',
  'cancelled',
  'expired',
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const PAYMENT_PROVIDERS = ['none', 'razorpay', 'mock'] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export const WEBSITE_STATUSES = ['active', 'paused'] as const;
export type WebsiteStatus = (typeof WEBSITE_STATUSES)[number];

export const WEBSITE_PAUSE_REASONS = ['manual', 'plan_limit', 'account_disabled'] as const;
export type WebsitePauseReason = (typeof WEBSITE_PAUSE_REASONS)[number];

export const AUDIT_TRIGGERS = ['scheduled', 'manual', 'retry'] as const;
export type AuditTrigger = (typeof AUDIT_TRIGGERS)[number];

export const AUDIT_RUN_STATUSES = [
  'queued',
  'running',
  'completed',
  'failed',
  'cancelled',
] as const;
export type AuditRunStatus = (typeof AUDIT_RUN_STATUSES)[number];

export const ISSUE_CATEGORIES = [
  'seo',
  'performance',
  'accessibility',
  'technical',
] as const;
export type IssueCategory = (typeof ISSUE_CATEGORIES)[number];

export const ISSUE_SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'] as const;
export type IssueSeverity = (typeof ISSUE_SEVERITIES)[number];

export const AI_RECOMMENDATION_STATUSES = [
  'pending',
  'processing',
  'completed',
  'failed',
  'skipped',
] as const;
export type AIRecommendationStatus = (typeof AI_RECOMMENDATION_STATUSES)[number];

export const AI_RECOMMENDATION_CATEGORIES = [
  'seo',
  'performance',
  'accessibility',
  'content',
  'technical',
] as const;
export type AIRecommendationCategory = (typeof AI_RECOMMENDATION_CATEGORIES)[number];

export const PRIORITY_LEVELS = ['high', 'medium', 'low'] as const;
export type PriorityLevel = (typeof PRIORITY_LEVELS)[number];

export const EFFORT_LEVELS = ['low', 'medium', 'high'] as const;
export type EffortLevel = (typeof EFFORT_LEVELS)[number];

export const PAYMENT_TRANSACTION_STATUSES = [
  'pending',
  'successful',
  'failed',
  'refunded',
] as const;
export type PaymentTransactionStatus = (typeof PAYMENT_TRANSACTION_STATUSES)[number];

export const WEBHOOK_EVENT_STATUSES = [
  'received',
  'processing',
  'processed',
  'failed',
] as const;
export type WebhookEventStatus = (typeof WEBHOOK_EVENT_STATUSES)[number];

export const JOB_PRIORITIES = {
  STANDARD: 0,
  PRIORITY: 10,
} as const;
export type JobPriority = (typeof JOB_PRIORITIES)[keyof typeof JOB_PRIORITIES];

export const AUDIT_LIMITS = {
  MAX_INTERNAL_PAGES: 5,
  MAX_TOTAL_PAGES: 6, // homepage + 5 internal pages
  MIN_SCORE: 0,
  MAX_SCORE: 100,
  DEFAULT_MAX_ATTEMPTS: 3,
} as const;
