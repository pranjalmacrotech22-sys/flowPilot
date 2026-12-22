import type { Request } from 'express';
import { env } from '../config/env';
import { ERROR_CODES, HTTP_STATUS } from '../constants/http';
import { enqueueAIRecommendationJob } from '../jobs/agenda.config';
import { AIRecommendation, AuditReport, Subscription, Website } from '../models';
import { generateRecommendationsForReport } from '../services/ai/ai.service';
import {
  canGenerateAIRecommendations,
  getJobPriority,
  resolveEffectivePlan,
} from '../services/plan-policy.service';
import { sendSuccess } from '../utils/api-response';
import { AppError } from '../utils/app-error';
import { asyncHandler } from '../utils/async-handler';

function requireUserId(req: Request): string {
  if (!req.user) throw AppError.unauthorized();
  return req.user.id;
}

export const getAuditAIController = asyncHandler(async (req, res) => {
  const userId = requireUserId(req);
  const auditRunId = String(req.params.id);

  const report = await AuditReport.findOne({ auditRunId, userId })
    .select('_id')
    .lean();
  if (!report) {
    throw AppError.notFound('Audit report not found');
  }

  const recommendation = await AIRecommendation.findOne({
    auditReportId: report._id,
    userId,
  }).lean();

  sendSuccess(res, HTTP_STATUS.OK, 'AI recommendation status retrieved', {
    recommendation: recommendation
      ? {
          id: recommendation._id.toString(),
          status: recommendation.status,
          provider: recommendation.provider,
          model: recommendation.model,
          promptVersion: recommendation.promptVersion,
          summary: recommendation.summary,
          quickWins: recommendation.quickWins ?? [],
          recommendations: recommendation.recommendations,
          attemptCount: recommendation.attemptCount,
          nextRetryAt: recommendation.nextRetryAt ?? null,
          durationMs: recommendation.durationMs ?? null,
          usageMetadata: recommendation.usageMetadata ?? null,
          errorCode: recommendation.errorCode ?? null,
          errorMessage: recommendation.errorMessage,
          generatedAt: recommendation.generatedAt,
        }
      : null,
  });
});

export const triggerAuditAIController = asyncHandler(async (req, res) => {
  const userId = requireUserId(req);
  const auditRunId = String(req.params.id);

  if (!env.AI_ENABLED) {
    throw new AppError(
      'AI recommendations are currently disabled.',
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      ERROR_CODES.AI_DISABLED,
    );
  }

  const [report, subscription] = await Promise.all([
    AuditReport.findOne({ auditRunId, userId }).lean(),
    Subscription.findOne({ userId }).lean(),
  ]);

  if (!report) {
    throw AppError.notFound('Completed audit report not found');
  }

  const effectivePlan = subscription
    ? resolveEffectivePlan(
        subscription.plan,
        subscription.status,
        subscription.currentPeriodEnd,
      )
    : 'free';

  if (!canGenerateAIRecommendations(effectivePlan)) {
    throw new AppError(
      'AI recommendations require a Pro or Business subscription.',
      HTTP_STATUS.FORBIDDEN,
      ERROR_CODES.AI_NOT_INCLUDED_IN_PLAN,
    );
  }

  const existing = await AIRecommendation.findOne({
    auditReportId: report._id,
    userId,
  }).lean();

  if (existing?.status === 'completed' || existing?.status === 'processing') {
    sendSuccess(res, HTTP_STATUS.OK, 'Existing AI analysis returned', {
      reused: true,
      status: existing.status,
      auditReportId: report._id.toString(),
    });
    return;
  }

  if (!env.ENABLE_BACKGROUND_JOBS || process.env.VERCEL === '1') {
    const aiResult = await generateRecommendationsForReport(report._id.toString());
    sendSuccess(res, HTTP_STATUS.OK, 'AI recommendation analysis completed.', {
      reused: aiResult.cached ?? false,
      status: aiResult.status,
      auditReportId: report._id.toString(),
    });
    return;
  }

  await enqueueAIRecommendationJob(report._id.toString(), getJobPriority(effectivePlan));

  sendSuccess(res, 202, 'AI recommendation analysis queued.', {
    reused: false,
    status: 'queued',
    auditReportId: report._id.toString(),
  });
});

export const getWebsiteLatestAIController = asyncHandler(async (req, res) => {
  const userId = requireUserId(req);
  const websiteId = String(req.params.id);

  const website = await Website.findOne({ _id: websiteId, userId, deletedAt: null })
    .select('_id')
    .lean();
  if (!website) {
    throw AppError.notFound('Website not found');
  }

  const latest = await AIRecommendation.findOne({ websiteId, userId })
    .sort({ generatedAt: -1, createdAt: -1 })
    .lean();

  sendSuccess(res, HTTP_STATUS.OK, 'Latest AI recommendations retrieved', {
    recommendation: latest
      ? {
          id: latest._id.toString(),
          status: latest.status,
          provider: latest.provider,
          model: latest.model,
          summary: latest.summary,
          quickWins: latest.quickWins ?? [],
          recommendations: latest.recommendations,
          generatedAt: latest.generatedAt,
          errorMessage: latest.errorMessage,
        }
      : null,
  });
});

export const getWebsiteAIHistoryController = asyncHandler(async (req, res) => {
  const userId = requireUserId(req);
  const websiteId = String(req.params.id);

  const items = await AIRecommendation.find({ websiteId, userId })
    .sort({ createdAt: -1 })
    .limit(20)
    .select('provider model status summary recommendations generatedAt errorMessage createdAt')
    .lean();

  sendSuccess(res, HTTP_STATUS.OK, 'AI recommendation history retrieved', {
    items: items.map((doc) => ({
      id: doc._id.toString(),
      provider: doc.provider,
      model: doc.model,
      status: doc.status,
      summary: doc.summary,
      recommendationCount: doc.recommendations.length,
      generatedAt: doc.generatedAt,
      errorMessage: doc.errorMessage,
      createdAt: doc.createdAt,
    })),
  });
});
