import { PLAN_CONFIG } from '../../constants/plans';
import {
  AIRecommendation,
  AuditRun,
  PaymentTransaction,
  Subscription,
  User,
  Website,
} from '../../models';

export async function getAdminOverview() {
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [
    totalUsers,
    activeUsers,
    disabledUsers,
    newRegistrations7d,
    planDistribution,
    subStatusCounts,
    totalWebsites,
    activeWebsites,
    pausedWebsites,
    awaitingFirstAuditWebsites,
    avgScoreAgg,
    auditStatusCounts,
    avgDurationAgg,
    failedPayments,
    successfulPaymentsAgg,
    activePaidSubsAgg,
    aiStatusCounts,
    aiTokensAgg,
    recentAIErrors,
  ] = await Promise.all([
    User.countDocuments({}),
    User.countDocuments({ status: 'active' }),
    User.countDocuments({ status: 'disabled' }),
    User.countDocuments({ createdAt: { $gte: sevenDaysAgo } }),
    Subscription.aggregate<{ _id: string; count: number }>([
      { $group: { _id: '$plan', count: { $sum: 1 } } },
    ]),
    Subscription.aggregate<{ _id: string; count: number }>([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Website.countDocuments({ deletedAt: null }),
    Website.countDocuments({ deletedAt: null, status: 'active' }),
    Website.countDocuments({ deletedAt: null, status: 'paused' }),
    Website.countDocuments({ deletedAt: null, lastAuditAt: null }),
    Website.aggregate<{ avgScore: number }>([
      { $match: { deletedAt: null, latestOverallScore: { $ne: null } } },
      { $group: { _id: null, avgScore: { $avg: '$latestOverallScore' } } },
    ]),
    AuditRun.aggregate<{ _id: string; count: number }>([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    AuditRun.aggregate<{ avgDurationMs: number }>([
      { $match: { status: 'completed', durationMs: { $ne: null } } },
      { $group: { _id: null, avgDurationMs: { $avg: '$durationMs' } } },
    ]),
    PaymentTransaction.countDocuments({ status: 'failed' }),
    PaymentTransaction.aggregate<{ totalAmountMinor: number; count: number }>([
      { $match: { status: 'successful' } },
      {
        $group: {
          _id: null,
          totalAmountMinor: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
    ]),
    Subscription.aggregate<{ _id: 'pro' | 'business'; count: number }>([
      { $match: { plan: { $in: ['pro', 'business'] }, status: 'active' } },
      { $group: { _id: '$plan', count: { $sum: 1 } } },
    ]),
    AIRecommendation.aggregate<{ _id: string; count: number }>([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    AIRecommendation.aggregate<{
      totalTokens: number;
      inputTokens: number;
      outputTokens: number;
      totalRequests: number;
    }>([
      {
        $group: {
          _id: null,
          totalTokens: { $sum: { $ifNull: ['$usageMetadata.totalTokens', 0] } },
          inputTokens: { $sum: { $ifNull: ['$usageMetadata.inputTokens', 0] } },
          outputTokens: { $sum: { $ifNull: ['$usageMetadata.outputTokens', 0] } },
          totalRequests: { $sum: { $ifNull: ['$attemptCount', 0] } },
        },
      },
    ]),
    AIRecommendation.find({ status: 'failed' })
      .sort({ updatedAt: -1 })
      .limit(5)
      .select('provider model errorMessage updatedAt')
      .lean(),
  ]);

  const planMap = new Map(planDistribution.map((p) => [p._id, p.count]));
  const subStatusMap = new Map(subStatusCounts.map((s) => [s._id, s.count]));
  const auditMap = new Map(auditStatusCounts.map((a) => [a._id, a.count]));
  const aiMap = new Map(aiStatusCounts.map((a) => [a._id, a.count]));

  const completedAudits = auditMap.get('completed') ?? 0;
  const failedAudits = auditMap.get('failed') ?? 0;
  const finishedAudits = completedAudits + failedAudits;
  const auditSuccessRate =
    finishedAudits > 0
      ? Math.round((completedAudits / finishedAudits) * 1000) / 10
      : null;

  let estimatedTestMrrMinor = 0;
  let activePaidSubscriptions = 0;
  for (const row of activePaidSubsAgg) {
    activePaidSubscriptions += row.count;
    estimatedTestMrrMinor +=
      row.count * PLAN_CONFIG[row._id].demoMonthlyPriceMinor;
  }

  const aiUsage = aiTokensAgg[0] ?? {
    totalTokens: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalRequests: 0,
  };

  return {
    users: {
      total: totalUsers,
      active: activeUsers,
      disabled: disabledUsers,
      newRegistrations7d,
      byPlan: {
        free: planMap.get('free') ?? 0,
        pro: planMap.get('pro') ?? 0,
        business: planMap.get('business') ?? 0,
      },
    },
    websites: {
      total: totalWebsites,
      active: activeWebsites,
      paused: pausedWebsites,
      awaitingFirstAudit: awaitingFirstAuditWebsites,
      averageHealthScore:
        avgScoreAgg[0]?.avgScore !== undefined
          ? Math.round(avgScoreAgg[0].avgScore)
          : null,
    },
    audits: {
      total: Array.from(auditMap.values()).reduce((sum, v) => sum + v, 0),
      completed: completedAudits,
      queued: auditMap.get('queued') ?? 0,
      running: auditMap.get('running') ?? 0,
      failed: failedAudits,
      cancelled: auditMap.get('cancelled') ?? 0,
      successRate: auditSuccessRate,
      averageDurationMs:
        avgDurationAgg[0]?.avgDurationMs !== undefined
          ? Math.round(avgDurationAgg[0].avgDurationMs)
          : null,
    },
    billing: {
      isTestMode: true,
      currency: 'INR',
      activePaidSubscriptions,
      pendingSubscriptions: subStatusMap.get('pending') ?? 0,
      cancelledSubscriptions: subStatusMap.get('cancelled') ?? 0,
      failedPayments,
      successfulPaymentCount: successfulPaymentsAgg[0]?.count ?? 0,
      successfulPaymentAmountMinor:
        successfulPaymentsAgg[0]?.totalAmountMinor ?? 0,
      estimatedTestMrrMinor,
    },
    ai: {
      total: Array.from(aiMap.values()).reduce((sum, v) => sum + v, 0),
      completed: aiMap.get('completed') ?? 0,
      pending: (aiMap.get('pending') ?? 0) + (aiMap.get('processing') ?? 0),
      failed: aiMap.get('failed') ?? 0,
      skipped: aiMap.get('skipped') ?? 0,
      providerRequestCount: aiUsage.totalRequests,
      totalTokens: aiUsage.totalTokens,
      inputTokens: aiUsage.inputTokens,
      outputTokens: aiUsage.outputTokens,
      recentErrors: recentAIErrors.map((err) => ({
        provider: err.provider,
        model: err.model,
        message: err.errorMessage ?? 'AI generation failed',
        occurredAt: err.updatedAt,
      })),
    },
  };
}

function buildUtcDateLabels(days: number): string[] {
  const labels: string[] = [];
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(today.getTime() - i * 86_400_000);
    labels.push(d.toISOString().slice(0, 10));
  }
  return labels;
}

export async function getAdminAnalytics(days: number) {
  const startDate = new Date();
  startDate.setUTCHours(0, 0, 0, 0);
  startDate.setUTCDate(startDate.getUTCDate() - (days - 1));

  const labels = buildUtcDateLabels(days);

  const [
    registrationsAgg,
    auditsAgg,
    aiAgg,
    paymentsAgg,
    subscriptionDistribution,
    websiteStatusDistribution,
  ] = await Promise.all([
    User.aggregate<{ _id: string; count: number }>([
      { $match: { createdAt: { $gte: startDate } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } },
          count: { $sum: 1 },
        },
      },
    ]),
    AuditRun.aggregate<{
      _id: string;
      completed: number;
      failed: number;
      total: number;
    }>([
      { $match: { createdAt: { $gte: startDate } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          failed: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
          total: { $sum: 1 },
        },
      },
    ]),
    AIRecommendation.aggregate<{ _id: string; completed: number; failed: number }>([
      { $match: { createdAt: { $gte: startDate } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          failed: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
        },
      },
    ]),
    PaymentTransaction.aggregate<{
      _id: string;
      successfulMinor: number;
      failedCount: number;
    }>([
      { $match: { createdAt: { $gte: startDate } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } },
          successfulMinor: {
            $sum: { $cond: [{ $eq: ['$status', 'successful'] }, '$amount', 0] },
          },
          failedCount: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
        },
      },
    ]),
    Subscription.aggregate<{ _id: string; count: number }>([
      { $group: { _id: '$plan', count: { $sum: 1 } } },
    ]),
    Website.aggregate<{ _id: string; count: number }>([
      { $match: { deletedAt: null } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
  ]);

  const regMap = new Map(registrationsAgg.map((r) => [r._id, r.count]));
  const auditMap = new Map(auditsAgg.map((r) => [r._id, r]));
  const aiMap = new Map(aiAgg.map((r) => [r._id, r]));
  const payMap = new Map(paymentsAgg.map((r) => [r._id, r]));

  return {
    days,
    registrationsTrend: labels.map((date) => ({
      date,
      count: regMap.get(date) ?? 0,
    })),
    auditsTrend: labels.map((date) => ({
      date,
      completed: auditMap.get(date)?.completed ?? 0,
      failed: auditMap.get(date)?.failed ?? 0,
      total: auditMap.get(date)?.total ?? 0,
    })),
    aiTrend: labels.map((date) => ({
      date,
      completed: aiMap.get(date)?.completed ?? 0,
      failed: aiMap.get(date)?.failed ?? 0,
    })),
    paymentsTrend: labels.map((date) => ({
      date,
      successfulMinor: payMap.get(date)?.successfulMinor ?? 0,
      failedCount: payMap.get(date)?.failedCount ?? 0,
    })),
    subscriptionDistribution: subscriptionDistribution.map((item) => ({
      plan: item._id,
      count: item.count,
    })),
    websiteStatusDistribution: websiteStatusDistribution.map((item) => ({
      status: item._id,
      count: item.count,
    })),
  };
}
