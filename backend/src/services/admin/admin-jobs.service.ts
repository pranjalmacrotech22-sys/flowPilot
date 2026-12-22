import type { FilterQuery, Types } from 'mongoose';
import { env } from '../../config/env';
import type { AuditRunStatus, SubscriptionPlan, WebsiteStatus } from '../../constants/domain';
import {
  AIRecommendation,
  AuditReport,
  AuditRun,
  Subscription,
  User,
  Website,
  WorkerHeartbeat,
  type IAuditRun,
  type IWebsite,
} from '../../models';
import { AppError } from '../../utils/app-error';
import { resolveEffectivePlan } from '../plan-policy.service';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface ListAdminWebsitesParams {
  page: number;
  limit: number;
  status?: WebsiteStatus;
  plan?: SubscriptionPlan;
  filter: 'all' | 'failed_latest' | 'awaiting_first';
  search?: string;
}

export async function listAdminWebsites(params: ListAdminWebsitesParams) {
  const filter: FilterQuery<IWebsite> = { deletedAt: null };
  if (params.status) {
    filter.status = params.status;
  }
  if (params.filter === 'awaiting_first') {
    filter.lastAuditAt = null;
  }
  if (params.search) {
    const safePattern = new RegExp(escapeRegex(params.search), 'i');
    filter.$or = [{ name: safePattern }, { hostname: safePattern }];
  }
  if (params.plan) {
    const matchingSubs = await Subscription.find({ plan: params.plan })
      .select('userId')
      .limit(1000)
      .lean();
    filter.userId = { $in: matchingSubs.map((s) => s.userId) };
  }
  if (params.filter === 'failed_latest') {
    const failedRuns = await AuditRun.find({ status: 'failed' })
      .sort({ createdAt: -1 })
      .limit(500)
      .select('websiteId')
      .lean();
    const failedIds = Array.from(new Set(failedRuns.map((r) => r.websiteId.toString())));
    filter._id = { $in: failedIds };
  }

  const skip = (params.page - 1) * params.limit;
  const [websites, total] = await Promise.all([
    Website.find(filter)
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(params.limit)
      .populate('userId', 'name email status')
      .lean(),
    Website.countDocuments(filter),
  ]);

  const ownerIds = websites.map((w) => (w.userId as unknown as { _id: Types.ObjectId })?._id).filter(Boolean);
  const subs = await Subscription.find({ userId: { $in: ownerIds } })
    .select('userId plan status')
    .lean();
  const subMap = new Map(subs.map((s) => [s.userId.toString(), s]));

  return {
    items: websites.map((w) => {
      const owner = w.userId as unknown as {
        _id: Types.ObjectId;
        name: string;
        email: string;
        status: string;
      } | null;
      const sub = owner ? subMap.get(owner._id.toString()) : undefined;
      return {
        id: w._id.toString(),
        name: w.name,
        hostname: w.hostname,
        owner: owner
          ? {
              id: owner._id.toString(),
              name: owner.name,
              email: owner.email,
              status: owner.status,
            }
          : null,
        status: w.status,
        pauseReason: w.pauseReason,
        effectivePlan: sub ? resolveEffectivePlan(sub.plan, sub.status) : 'free',
        scheduleIntervalMinutes: w.scheduleIntervalMinutes,
        latestOverallScore: w.latestOverallScore,
        lastAuditAt: w.lastAuditAt,
        nextAuditAt: w.nextAuditAt,
      };
    }),
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
}

export async function getAdminWebsiteDetail(websiteId: string) {
  const website = await Website.findOne({ _id: websiteId, deletedAt: null })
    .populate('userId', 'name email status')
    .lean();
  if (!website) {
    throw AppError.notFound('Website not found');
  }

  const recentAudits = await AuditRun.find({ websiteId: website._id })
    .sort({ createdAt: -1 })
    .limit(15)
    .select('status trigger scheduledFor startedAt completedAt durationMs attemptCount nextRetryAt errorCode errorMessage')
    .lean();

  const owner = website.userId as unknown as {
    _id: Types.ObjectId;
    name: string;
    email: string;
    status: string;
  } | null;

  return {
    website: {
      id: website._id.toString(),
      name: website.name,
      hostname: website.hostname,
      url: website.url,
      normalizedUrl: website.normalizedUrl,
      status: website.status,
      pauseReason: website.pauseReason,
      scheduleIntervalMinutes: website.scheduleIntervalMinutes,
      latestOverallScore: website.latestOverallScore,
      lastAuditAt: website.lastAuditAt,
      nextAuditAt: website.nextAuditAt,
      createdAt: website.createdAt,
      owner: owner
        ? { id: owner._id.toString(), name: owner.name, email: owner.email, status: owner.status }
        : null,
    },
    recentAudits: recentAudits.map((a) => ({
      id: a._id.toString(),
      status: a.status,
      trigger: a.trigger,
      scheduledFor: a.scheduledFor,
      startedAt: a.startedAt,
      completedAt: a.completedAt,
      durationMs: a.durationMs,
      attemptCount: a.attemptCount,
      nextRetryAt: a.nextRetryAt,
      errorCode: a.errorCode,
      errorMessage: a.errorMessage,
    })),
  };
}

export interface ListAdminAuditsParams {
  page: number;
  limit: number;
  status?: AuditRunStatus;
  retryPending?: boolean;
  search?: string;
}

export async function listAdminAudits(params: ListAdminAuditsParams) {
  const filter: FilterQuery<IAuditRun> = {};
  if (params.status) {
    filter.status = params.status;
  }
  if (params.retryPending) {
    filter.status = 'queued';
    filter.nextRetryAt = { $ne: null };
  }
  if (params.search) {
    const safePattern = new RegExp(escapeRegex(params.search), 'i');
    const [matchedSites, matchedUsers] = await Promise.all([
      Website.find({ $or: [{ name: safePattern }, { hostname: safePattern }] })
        .select('_id')
        .limit(200)
        .lean(),
      User.find({ $or: [{ name: safePattern }, { email: safePattern }] })
        .select('_id')
        .limit(200)
        .lean(),
    ]);
    filter.$or = [
      { websiteId: { $in: matchedSites.map((s) => s._id) } },
      { userId: { $in: matchedUsers.map((u) => u._id) } },
    ];
  }

  const skip = (params.page - 1) * params.limit;
  const [runs, total] = await Promise.all([
    AuditRun.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(params.limit)
      .populate('websiteId', 'name hostname')
      .populate('userId', 'name email')
      .lean(),
    AuditRun.countDocuments(filter),
  ]);

  return {
    items: runs.map((a) => {
      const site = a.websiteId as unknown as {
        _id: Types.ObjectId;
        name: string;
        hostname: string;
      } | null;
      const user = a.userId as unknown as {
        _id: Types.ObjectId;
        name: string;
        email: string;
      } | null;
      return {
        id: a._id.toString(),
        website: site ? { id: site._id.toString(), name: site.name, hostname: site.hostname } : null,
        user: user ? { id: user._id.toString(), name: user.name, email: user.email } : null,
        status: a.status,
        trigger: a.trigger,
        priority: a.priority,
        scheduledFor: a.scheduledFor,
        startedAt: a.startedAt,
        completedAt: a.completedAt,
        durationMs: a.durationMs,
        attemptCount: a.attemptCount,
        maxAttempts: a.maxAttempts,
        nextRetryAt: a.nextRetryAt,
        errorCode: a.errorCode,
        errorMessage: a.errorMessage,
      };
    }),
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
}

export async function getAdminAuditDetail(auditRunId: string) {
  const run = await AuditRun.findById(auditRunId)
    .populate('websiteId', 'name hostname status')
    .populate('userId', 'name email status')
    .lean();
  if (!run) {
    throw AppError.notFound('Audit run not found');
  }

  const report = await AuditReport.findOne({ auditRunId: run._id })
    .select('overallScore categoryScores summary.totalIssues summary.totalPagesAudited createdAt')
    .lean();

  const site = run.websiteId as unknown as {
    _id: Types.ObjectId;
    name: string;
    hostname: string;
    status: string;
  } | null;
  const user = run.userId as unknown as {
    _id: Types.ObjectId;
    name: string;
    email: string;
    status: string;
  } | null;

  return {
    audit: {
      id: run._id.toString(),
      website: site
        ? { id: site._id.toString(), name: site.name, hostname: site.hostname, status: site.status }
        : null,
      user: user
        ? { id: user._id.toString(), name: user.name, email: user.email, status: user.status }
        : null,
      status: run.status,
      trigger: run.trigger,
      priority: run.priority,
      scheduledFor: run.scheduledFor,
      startedAt: run.startedAt,
      completedAt: run.completedAt,
      durationMs: run.durationMs,
      attemptCount: run.attemptCount,
      maxAttempts: run.maxAttempts,
      nextRetryAt: run.nextRetryAt,
      errorCode: run.errorCode,
      errorMessage: run.errorMessage,
      createdAt: run.createdAt,
    },
    report: report
      ? {
          overallScore: report.overallScore,
          categoryScores: report.categoryScores,
          totalIssues: report.summary.totalIssues,
          totalPagesAudited: report.summary.totalPagesAudited,
          createdAt: report.createdAt,
        }
      : null,
  };
}

export async function getAdminJobsSummary() {
  const [
    pendingAuditJobs,
    runningAuditJobs,
    retryPendingAuditJobs,
    failedAuditJobs,
    oldestQueuedAudit,
    pendingAIJobs,
    runningAIJobs,
    failedAIJobs,
    workers,
  ] = await Promise.all([
    AuditRun.countDocuments({ status: 'queued', nextRetryAt: null }),
    AuditRun.countDocuments({ status: 'running' }),
    AuditRun.countDocuments({ status: 'queued', nextRetryAt: { $ne: null } }),
    AuditRun.countDocuments({ status: 'failed' }),
    AuditRun.findOne({ status: 'queued' })
      .sort({ scheduledFor: 1 })
      .select('scheduledFor createdAt')
      .lean(),
    AIRecommendation.countDocuments({ status: 'pending' }),
    AIRecommendation.countDocuments({ status: 'processing' }),
    AIRecommendation.countDocuments({ status: 'failed' }),
    WorkerHeartbeat.find({})
      .sort({ lastHeartbeatAt: -1 })
      .limit(20)
      .lean(),
  ]);

  const now = Date.now();
  const staleThresholdMs = 3 * 60 * 1000;
  const oldestQueuedAgeSeconds = oldestQueuedAudit
    ? Math.max(
        0,
        Math.round(
          (now - new Date(oldestQueuedAudit.scheduledFor ?? oldestQueuedAudit.createdAt).getTime()) /
            1000,
        ),
      )
    : null;

  const latestSchedulerRun =
    workers
      .map((w) => w.lastSchedulerRunAt)
      .filter((d): d is Date => d instanceof Date)
      .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;

  const latestJobCompleted =
    workers
      .map((w) => w.lastJobCompletedAt)
      .filter((d): d is Date => d instanceof Date)
      .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;

  return {
    queues: {
      pendingAuditJobs,
      runningAuditJobs,
      retryPendingAuditJobs,
      failedAuditJobs,
      pendingAIJobs,
      runningAIJobs,
      failedAIJobs,
      oldestQueuedAgeSeconds,
    },
    workerConfig: {
      backgroundJobsEnabled: env.ENABLE_BACKGROUND_JOBS,
      processRole: env.JOB_PROCESS_ROLE,
      auditWorkerConcurrency: env.AUDIT_WORKER_CONCURRENCY,
      aiWorkerConcurrency: env.AI_WORKER_CONCURRENCY,
    },
    scheduler: {
      lastRunAt: latestSchedulerRun,
      lastJobCompletedAt: latestJobCompleted,
    },
    workers: workers.map((w) => ({
      workerId: w.workerId,
      processRole: w.processRole,
      concurrency: w.concurrency,
      lastHeartbeatAt: w.lastHeartbeatAt,
      lastSchedulerRunAt: w.lastSchedulerRunAt,
      lastJobCompletedAt: w.lastJobCompletedAt,
      isStale: now - new Date(w.lastHeartbeatAt).getTime() > staleThresholdMs,
    })),
  };
}

export async function listAdminFailedJobs(page: number, limit: number) {
  return listAdminAudits({
    page,
    limit,
    status: 'failed',
  });
}
