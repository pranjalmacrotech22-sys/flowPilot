import {
  JOB_PRIORITIES,
  type JobPriority,
  type SubscriptionPlan,
} from '../constants/domain';

export interface PlanLimits {
  readonly plan: SubscriptionPlan;
  readonly displayName: string;
  /** Maximum active websites allowed. `null` means unlimited. */
  readonly maxWebsites: number | null;
  /** Minimum allowed audit schedule interval in minutes. */
  readonly minAuditIntervalMinutes: number;
  /** Whether new AI recommendations can be generated on this plan. */
  readonly aiRecommendationsEnabled: boolean;
  /** Whether scheduled/manual audit runs receive priority queue placement. */
  readonly priorityQueue: boolean;
  /** Numeric priority assigned to AuditRun jobs. Higher executes first. */
  readonly jobPriority: JobPriority;
  /**
   * Optional configurable demo price in minor currency units (paise, INR).
   * Prices are NOT specified in the assessment PDF; set via env or adjust here
   * before enabling billing in a later phase.
   */
  readonly demoMonthlyPriceMinor: number;
  readonly currency: 'INR';
}

export const PLAN_CONFIG: Readonly<Record<SubscriptionPlan, PlanLimits>> = {
  free: {
    plan: 'free',
    displayName: 'Free',
    maxWebsites: 1,
    minAuditIntervalMinutes: 1440, // 24 hours
    aiRecommendationsEnabled: false,
    priorityQueue: false,
    jobPriority: JOB_PRIORITIES.STANDARD,
    demoMonthlyPriceMinor: 0,
    currency: 'INR',
  },
  pro: {
    plan: 'pro',
    displayName: 'Pro',
    maxWebsites: 10,
    minAuditIntervalMinutes: 60, // 1 hour
    aiRecommendationsEnabled: true,
    priorityQueue: false,
    jobPriority: JOB_PRIORITIES.STANDARD,
    demoMonthlyPriceMinor: 99900, // INR 999/month (configurable demo assumption)
    currency: 'INR',
  },
  business: {
    plan: 'business',
    displayName: 'Business',
    maxWebsites: null, // Unlimited
    minAuditIntervalMinutes: 15, // 15 minutes
    aiRecommendationsEnabled: true,
    priorityQueue: true,
    jobPriority: JOB_PRIORITIES.PRIORITY,
    demoMonthlyPriceMinor: 299900, // INR 2,999/month (configurable demo assumption)
    currency: 'INR',
  },
} as const;

export const DEFAULT_PLAN: SubscriptionPlan = 'free';
