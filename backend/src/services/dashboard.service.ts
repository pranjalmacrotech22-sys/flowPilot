import mongoose from 'mongoose';
import {
  type AIRecommendationCategory,
  type AuditRunStatus,
  type PriorityLevel,
  type WebsiteStatus,
} from '../constants/domain';
import { PLAN_CONFIG, SUBSCRIPTION_PLANS_ORDER } from '../constants/plan-catalog';
import {
  AIRecommendation,
  AuditReport,
  AuditRun,
  PaymentTransaction,
  Subscription,
  Website,
} from '../models';
import { AppError } from '../utils/app-error';
import {
  canGenerateAIRecommendations,
  getPlanLimits,
  resolveEffectivePlan,
} from './plan-policy.service';
import { ensureDefaultSubscription } from './subscription-entitlement.service';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

function toObjectId(id: string): mongoose.Types.ObjectId {
  return new mongoose.Types.ObjectId(id);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildPagination(page: number, limit: number, total: number): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getBillingUsage(userId: string) {
  const uid = toObjectId(userId);
  const [subscription, totalWebsites, activeWebsites, pausedWebsites] = await Promise.all([
    Subscription.findOne({ userId: uid }).lean(),
    Website.countDocuments({ userId: uid, deletedAt: null }),
    Website.countDocuments({ userId: uid, deletedAt: null, status: 'active' }),
    Website.countDocuments({ userId: uid, deletedAt: null, status: 'paused' }),
  ]);

  const effectiveSubscription =
    subscription ?? (await ensureDefaultSubscription(uid)).toObject();
  const effectivePlan = resolveEffectivePlan(
    effectiveSubscription.plan,
    effectiveSubscription.status,
    effectiveSubscription.currentPeriodEnd,
  );
  const limits = getPlanLimits(effectivePlan);

  return {
    plan: effectiveSubscription.plan,
    effectivePlan,
    status: effectiveSubscription.status,
    activeWebsites,
    pausedWebsites,
    totalWebsites,
    websiteLimit: limits.maxWebsites,
    minAuditIntervalMinutes: limits.minAuditIntervalMinutes,
    aiRecommendationsEnabled: limits.aiRecommendationsEnabled,
    priorityQueue: limits.priorityQueue,
  };
}

export async function getBillingSubscription(userId: string) {
  const uid = toObjectId(userId);
  const [subscription, usage, transactions] = await Promise.all([
    Subscription.findOne({ userId: uid }).lean(),
    getBillingUsage(userId),
    PaymentTransaction.find({ userId: uid })
      .sort({ createdAt: -1 })
      .limit(20)
      .select('provider amount currency status failureReason paidAt createdAt')
      .lean(),
  ]);

  const current = subscription ?? (await ensureDefaultSubscription(uid)).toObject();

  return {
    subscription: {
      plan: current.plan,
      effectivePlan: resolveEffectivePlan(
        current.plan,
        current.status,
        current.currentPeriodEnd,
      ),
      status: current.status,
      provider: current.provider,
      currentPeriodStart: current.currentPeriodStart,
      currentPeriodEnd: current.currentPeriodEnd,
      cancelAtPeriodEnd: current.cancelAtPeriodEnd,
      cancelledAt: current.cancelledAt,
    },
    usage,
    plans: SUBSCRIPTION_PLANS_ORDER.map((key) => PLAN_CONFIG[key]),
    transactions: transactions.map((tx) => ({
      id: tx._id.toString(),
      provider: tx.provider,
      amount: tx.amount,
      currency: tx.currency,
      status: tx.status,
      failureReason: tx.failureReason,
      paidAt: tx.paidAt,
      createdAt: tx.createdAt,
    })),
  };
}

export async function getDashboardOverview(userId: string) {
  const uid = toObjectId(userId);

  const [usage, completedAudits, scoreAgg, issuesAgg, recentAudits, websites, recommendations] =
    await Promise.all([
      getBillingUsage(userId),
      AuditRun.countDocuments({ userId: uid, status: 'completed' }),
      Website.aggregate<{ avgScore: number | null }>([
        { $match: { userId: uid, deletedAt: null, latestOverallScore: { $ne: null } } },
        { $group: { _id: null, avgScore: { $avg: '$latestOverallScore' } } },
      ]),
      AuditReport.aggregate<{ totalIssues: number }>([
        { $match: { userId: uid } },
        { $sort: { createdAt: -1 } },
        {
          $group: {
            _id: '$websiteId',
            latestIssues: { $first: '$summary.totalIssues' },
          },
        },
        { $group: { _id: null, totalIssues: { $sum: '$latestIssues' } } },
      ]),
      AuditRun.find({ userId: uid })
        .sort({ createdAt: -1 })
        .limit(5)
        .populate('websiteId', 'name hostname url')
        .lean(),
      Website.find({ userId: uid, deletedAt: null })
        .sort({ updatedAt: -1 })
        .limit(5)
        .select('name hostname url status pauseReason latestOverallScore lastAuditAt nextAuditAt scheduleIntervalMinutes')
        .lean(),
      AIRecommendation.find({ userId: uid, status: 'completed' })
        .sort({ generatedAt: -1, createdAt: -1 })
        .limit(3)
        .populate('websiteId', 'name hostname')
        .lean(),
    ]);

  const rawAvg = scoreAgg[0]?.avgScore ?? null;
  const averageHealthScore = rawAvg === null ? null : Math.round(rawAvg);
  const issuesDetected = issuesAgg[0]?.totalIssues ?? 0;

  // Map completed AuditRun IDs to their report scores
  const runIds = recentAudits.map((run) => run._id);
  const reports =
    runIds.length > 0
      ? await AuditReport.find({ userId: uid, auditRunId: { $in: runIds } })
          .select('auditRunId overallScore')
          .lean()
      : [];
  const scoreByRunId = new Map<string, number>();
  for (const report of reports) {
    scoreByRunId.set(report.auditRunId.toString(), report.overallScore);
  }

  return {
    metrics: {
      monitoredWebsites: usage.totalWebsites,
      activeWebsites: usage.activeWebsites,
      averageHealthScore,
      completedAudits,
      issuesDetected,
    },
    usage,
    recentAudits: recentAudits.map((run) => {
      const site = run.websiteId as unknown as {
        _id?: mongoose.Types.ObjectId;
        name?: string;
        hostname?: string;
        url?: string;
      } | null;
      return {
        id: run._id.toString(),
        websiteId: site?._id?.toString() ?? String(run.websiteId),
        websiteName: site?.name ?? 'Unknown website',
        websiteHostname: site?.hostname ?? '',
        trigger: run.trigger,
        status: run.status,
        overallScore: scoreByRunId.get(run._id.toString()) ?? null,
        durationMs: run.durationMs,
        completedAt: run.completedAt,
        createdAt: run.createdAt,
      };
    }),
    websites: websites.map((site) => ({
      id: site._id.toString(),
      name: site.name,
      hostname: site.hostname,
      url: site.url,
      status: site.status,
      pauseReason: site.pauseReason,
      latestOverallScore: site.latestOverallScore,
      scheduleIntervalMinutes: site.scheduleIntervalMinutes,
      lastAuditAt: site.lastAuditAt,
      nextAuditAt: site.nextAuditAt,
    })),
    aiRecommendationsPreview: recommendations.map((doc) => {
      const site = doc.websiteId as unknown as { name?: string; hostname?: string } | null;
      return {
        id: doc._id.toString(),
        websiteName: site?.name ?? 'Unknown website',
        websiteHostname: site?.hostname ?? '',
        summary: doc.summary,
        recommendationCount: doc.recommendations.length,
        generatedAt: doc.generatedAt ?? doc.createdAt,
      };
    }),
  };
}

export async function getHealthTrends(userId: string, days: number) {
  const uid = toObjectId(userId);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const points = await AuditReport.aggregate<{
    date: string;
    averageScore: number;
    auditCount: number;
  }>([
    {
      $match: {
        userId: uid,
        createdAt: { $gte: since },
      },
    },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
        averageScore: { $avg: '$overallScore' },
        auditCount: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
    {
      $project: {
        _id: 0,
        date: '$_id',
        averageScore: { $round: ['$averageScore', 0] },
        auditCount: 1,
      },
    },
  ]);

  return { days, points };
}

export async function getRecentAudits(userId: string, limit: number) {
  const result = await listAudits(userId, { page: 1, limit });
  return result.items;
}

export async function listWebsites(
  userId: string,
  params: { page: number; limit: number; search?: string; status?: WebsiteStatus },
) {
  const uid = toObjectId(userId);
  const filter: mongoose.FilterQuery<typeof Website> = { userId: uid, deletedAt: null };

  if (params.status) {
    filter.status = params.status;
  }

  if (params.search && params.search.trim().length > 0) {
    const safePattern = new RegExp(escapeRegex(params.search.trim()), 'i');
    filter.$or = [{ name: safePattern }, { hostname: safePattern }];
  }

  const skip = (params.page - 1) * params.limit;
  const [items, total, usage] = await Promise.all([
    Website.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(params.limit)
      .select('name url hostname status pauseReason scheduleIntervalMinutes lastAuditAt nextAuditAt latestOverallScore createdAt')
      .lean(),
    Website.countDocuments(filter),
    getBillingUsage(userId),
  ]);

  return {
    items: items.map((site) => ({
      id: site._id.toString(),
      name: site.name,
      url: site.url,
      hostname: site.hostname,
      status: site.status,
      pauseReason: site.pauseReason,
      scheduleIntervalMinutes: site.scheduleIntervalMinutes,
      lastAuditAt: site.lastAuditAt,
      nextAuditAt: site.nextAuditAt,
      latestOverallScore: site.latestOverallScore,
      createdAt: site.createdAt,
    })),
    pagination: buildPagination(params.page, params.limit, total),
    usage,
  };
}

export async function getWebsiteDetail(userId: string, websiteId: string) {
  const uid = toObjectId(userId);
  const wid = toObjectId(websiteId);

  const website = await Website.findOne({ _id: wid, userId: uid, deletedAt: null }).lean();
  if (!website) {
    throw AppError.notFound('Website not found');
  }

  const [latestReport, recentRuns, trendPoints, recommendations] = await Promise.all([
    AuditReport.findOne({ websiteId: wid, userId: uid })
      .sort({ createdAt: -1 })
      .lean(),
    AuditRun.find({ websiteId: wid, userId: uid })
      .sort({ createdAt: -1 })
      .limit(15)
      .lean(),
    AuditReport.aggregate<{ date: string; score: number }>([
      { $match: { websiteId: wid, userId: uid } },
      { $sort: { createdAt: 1 } },
      { $limit: 30 },
      {
        $project: {
          _id: 0,
          date: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          score: '$overallScore',
        },
      },
    ]),
    AIRecommendation.find({ websiteId: wid, userId: uid })
      .sort({ generatedAt: -1, createdAt: -1 })
      .limit(10)
      .lean(),
  ]);

  const runIds = recentRuns.map((run) => run._id);
  const runReports =
    runIds.length > 0
      ? await AuditReport.find({ userId: uid, auditRunId: { $in: runIds } })
          .select('auditRunId overallScore')
          .lean()
      : [];
  const scoreMap = new Map<string, number>();
  for (const r of runReports) {
    scoreMap.set(r.auditRunId.toString(), r.overallScore);
  }

  return {
    website: {
      id: website._id.toString(),
      name: website.name,
      url: website.url,
      hostname: website.hostname,
      status: website.status,
      pauseReason: website.pauseReason,
      scheduleIntervalMinutes: website.scheduleIntervalMinutes,
      lastAuditAt: website.lastAuditAt,
      nextAuditAt: website.nextAuditAt,
      latestOverallScore: website.latestOverallScore,
      createdAt: website.createdAt,
    },
    latestReport: latestReport
      ? {
          id: latestReport._id.toString(),
          auditRunId: latestReport.auditRunId.toString(),
          overallScore: latestReport.overallScore,
          categoryScores: latestReport.categoryScores,
          summary: latestReport.summary,
          pages: latestReport.pages,
          issues: latestReport.issues,
          createdAt: latestReport.createdAt,
        }
      : null,
    trendPoints,
    auditHistory: recentRuns.map((run) => ({
      id: run._id.toString(),
      trigger: run.trigger,
      status: run.status,
      durationMs: run.durationMs,
      overallScore: scoreMap.get(run._id.toString()) ?? null,
      completedAt: run.completedAt,
      createdAt: run.createdAt,
    })),
    recommendations: recommendations.map((doc) => ({
      id: doc._id.toString(),
      status: doc.status,
      summary: doc.summary,
      recommendations: doc.recommendations,
      generatedAt: doc.generatedAt ?? doc.createdAt,
    })),
  };
}

export async function listAudits(
  userId: string,
  params: {
    page: number;
    limit: number;
    websiteId?: string;
    status?: AuditRunStatus;
    from?: string;
    to?: string;
  },
) {
  const uid = toObjectId(userId);
  const filter: mongoose.FilterQuery<typeof AuditRun> = { userId: uid };

  if (params.websiteId) {
    filter.websiteId = toObjectId(params.websiteId);
  }
  if (params.status) {
    filter.status = params.status;
  }
  if (params.from || params.to) {
    const createdAt: Record<string, Date> = {};
    if (params.from) createdAt.$gte = new Date(params.from);
    if (params.to) createdAt.$lte = new Date(params.to);
    filter.createdAt = createdAt;
  }

  const skip = (params.page - 1) * params.limit;
  const [runs, total] = await Promise.all([
    AuditRun.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(params.limit)
      .populate('websiteId', 'name hostname url')
      .lean(),
    AuditRun.countDocuments(filter),
  ]);

  const runIds = runs.map((run) => run._id);
  const reports =
    runIds.length > 0
      ? await AuditReport.find({ userId: uid, auditRunId: { $in: runIds } })
          .select('auditRunId overallScore')
          .lean()
      : [];
  const scoreMap = new Map<string, number>();
  for (const r of reports) {
    scoreMap.set(r.auditRunId.toString(), r.overallScore);
  }

  return {
    items: runs.map((run) => {
      const site = run.websiteId as unknown as {
        _id?: mongoose.Types.ObjectId;
        name?: string;
        hostname?: string;
      } | null;
      return {
        id: run._id.toString(),
        websiteId: site?._id?.toString() ?? String(run.websiteId),
        websiteName: site?.name ?? 'Unknown website',
        websiteHostname: site?.hostname ?? '',
        trigger: run.trigger,
        status: run.status,
        overallScore: scoreMap.get(run._id.toString()) ?? null,
        durationMs: run.durationMs,
        completedAt: run.completedAt,
        createdAt: run.createdAt,
      };
    }),
    pagination: buildPagination(params.page, params.limit, total),
  };
}

export async function getAuditDetail(userId: string, auditId: string) {
  const uid = toObjectId(userId);
  const aid = toObjectId(auditId);

  const run = await AuditRun.findOne({ _id: aid, userId: uid })
    .populate('websiteId', 'name hostname url')
    .lean();

  if (!run) {
    throw AppError.notFound('Audit run not found');
  }

  const [report, recommendation] = await Promise.all([
    AuditReport.findOne({ auditRunId: aid, userId: uid }).lean(),
    AIRecommendation.findOne({ auditRunId: aid, userId: uid }).lean(),
  ]);

  const site = run.websiteId as unknown as {
    _id?: mongoose.Types.ObjectId;
    name?: string;
    hostname?: string;
    url?: string;
  } | null;

  return {
    audit: {
      id: run._id.toString(),
      websiteId: site?._id?.toString() ?? String(run.websiteId),
      websiteName: site?.name ?? 'Unknown website',
      websiteHostname: site?.hostname ?? '',
      trigger: run.trigger,
      status: run.status,
      durationMs: run.durationMs,
      errorCode: run.errorCode,
      errorMessage: run.errorMessage,
      startedAt: run.startedAt,
      completedAt: run.completedAt,
      createdAt: run.createdAt,
    },
    report: report
      ? {
          id: report._id.toString(),
          auditedUrl: report.auditedUrl ?? null,
          schemaVersion: report.schemaVersion,
          scoringVersion: report.scoringVersion,
          overallScore: report.overallScore,
          categoryScores: report.categoryScores,
          coverage: report.coverage ?? null,
          summary: report.summary,
          pages: report.pages,
          issues: report.issues,
          limitations: report.limitations ?? [],
          createdAt: report.createdAt,
        }
      : null,
    recommendation: recommendation
      ? {
          id: recommendation._id.toString(),
          status: recommendation.status,
          summary: recommendation.summary,
          recommendations: recommendation.recommendations,
          generatedAt: recommendation.generatedAt ?? recommendation.createdAt,
        }
      : null,
  };
}

export async function listRecommendations(
  userId: string,
  params: {
    page: number;
    limit: number;
    websiteId?: string;
    category?: AIRecommendationCategory;
    priority?: PriorityLevel;
  },
) {
  const uid = toObjectId(userId);
  const subscription = await Subscription.findOne({ userId: uid }).lean();
  const effectivePlan = subscription
    ? resolveEffectivePlan(subscription.plan, subscription.status)
    : 'free';
  const aiEnabled = canGenerateAIRecommendations(effectivePlan);

  const filter: mongoose.FilterQuery<typeof AIRecommendation> = {
    userId: uid,
    status: 'completed',
  };
  if (params.websiteId) {
    filter.websiteId = toObjectId(params.websiteId);
  }
  if (params.category) {
    filter['recommendations.category'] = params.category;
  }
  if (params.priority) {
    filter['recommendations.priority'] = params.priority;
  }

  const skip = (params.page - 1) * params.limit;
  const [docs, total] = await Promise.all([
    AIRecommendation.find(filter)
      .sort({ generatedAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(params.limit)
      .populate('websiteId', 'name hostname')
      .lean(),
    AIRecommendation.countDocuments(filter),
  ]);

  return {
    effectivePlan,
    aiEnabled,
    items: docs.map((doc) => {
      const site = doc.websiteId as unknown as {
        _id?: mongoose.Types.ObjectId;
        name?: string;
        hostname?: string;
      } | null;

      const filteredItems = doc.recommendations.filter((item) => {
        if (params.category && item.category !== params.category) return false;
        if (params.priority && item.priority !== params.priority) return false;
        return true;
      });

      return {
        id: doc._id.toString(),
        websiteId: site?._id?.toString() ?? String(doc.websiteId),
        websiteName: site?.name ?? 'Unknown website',
        websiteHostname: site?.hostname ?? '',
        summary: doc.summary,
        recommendations: filteredItems,
        generatedAt: doc.generatedAt ?? doc.createdAt,
      };
    }),
    pagination: buildPagination(params.page, params.limit, total),
  };
}
