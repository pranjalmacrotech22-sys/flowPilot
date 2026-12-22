import type { FilterQuery, Types } from 'mongoose';
import { env } from '../../config/env';
import type { AIRecommendationStatus } from '../../constants/domain';
import { AIRecommendation, type IAIRecommendation } from '../../models';

export async function getAdminAISummary() {
  const activeModel = env.AI_PROVIDER === 'groq' ? env.GROQ_MODEL : env.GEMINI_MODEL;
  const isConfigured =
    env.AI_PROVIDER === 'groq'
      ? Boolean(env.GROQ_API_KEY)
      : Boolean(env.GEMINI_API_KEY);

  const [statusCounts, tokenAgg, rateLimitFailures, recentErrors, lastSuccess] =
    await Promise.all([
      AIRecommendation.aggregate<{ _id: string; count: number }>([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      AIRecommendation.aggregate<{
        totalTokens: number;
        inputTokens: number;
        outputTokens: number;
        totalAttempts: number;
        avgDurationMs: number | null;
      }>([
        {
          $group: {
            _id: null,
            totalTokens: { $sum: { $ifNull: ['$usageMetadata.totalTokens', 0] } },
            inputTokens: { $sum: { $ifNull: ['$usageMetadata.inputTokens', 0] } },
            outputTokens: { $sum: { $ifNull: ['$usageMetadata.outputTokens', 0] } },
            totalAttempts: { $sum: { $ifNull: ['$attemptCount', 0] } },
            avgDurationMs: { $avg: '$durationMs' },
          },
        },
      ]),
      AIRecommendation.countDocuments({
        status: 'failed',
        errorMessage: { $regex: 'rate|429|quota', $options: 'i' },
      }),
      AIRecommendation.find({ status: 'failed' })
        .sort({ updatedAt: -1 })
        .limit(10)
        .select('provider model errorMessage attemptCount updatedAt')
        .lean(),
      AIRecommendation.findOne({ status: 'completed' })
        .sort({ generatedAt: -1 })
        .select('generatedAt provider model')
        .lean(),
    ]);

  const statusMap = new Map(statusCounts.map((s) => [s._id, s.count]));
  const tokens = tokenAgg[0] ?? {
    totalTokens: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalAttempts: 0,
    avgDurationMs: null,
  };

  return {
    config: {
      enabled: env.AI_ENABLED,
      provider: env.AI_PROVIDER,
      model: activeModel,
      configured: isConfigured,
    },
    counts: {
      total: Array.from(statusMap.values()).reduce((sum, v) => sum + v, 0),
      completed: statusMap.get('completed') ?? 0,
      pending: statusMap.get('pending') ?? 0,
      processing: statusMap.get('processing') ?? 0,
      failed: statusMap.get('failed') ?? 0,
      skipped: statusMap.get('skipped') ?? 0,
      providerRequestAttempts: tokens.totalAttempts,
      rateLimitOrQuotaFailures: rateLimitFailures,
    },
    usage: {
      totalTokens: tokens.totalTokens,
      inputTokens: tokens.inputTokens,
      outputTokens: tokens.outputTokens,
      averageDurationMs:
        tokens.avgDurationMs !== null ? Math.round(tokens.avgDurationMs) : null,
    },
    lastSuccessfulGenerationAt: lastSuccess?.generatedAt ?? null,
    recentErrors: recentErrors.map((err) => ({
      id: err._id.toString(),
      provider: err.provider,
      model: err.model,
      message: err.errorMessage ?? 'AI generation failed',
      attemptCount: err.attemptCount,
      occurredAt: err.updatedAt,
    })),
  };
}

export interface ListAdminAIGenerationsParams {
  page: number;
  limit: number;
  status?: AIRecommendationStatus;
  days?: number;
}

export async function listAdminAIGenerations(params: ListAdminAIGenerationsParams) {
  const filter: FilterQuery<IAIRecommendation> = {};
  if (params.status) {
    filter.status = params.status;
  }
  if (params.days) {
    filter.createdAt = {
      $gte: new Date(Date.now() - params.days * 86_400_000),
    };
  }

  const skip = (params.page - 1) * params.limit;
  const [items, total] = await Promise.all([
    AIRecommendation.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(params.limit)
      .populate('websiteId', 'name hostname')
      .populate('userId', 'name email')
      .lean(),
    AIRecommendation.countDocuments(filter),
  ]);

  return {
    items: items.map((doc) => {
      const site = doc.websiteId as unknown as {
        _id: Types.ObjectId;
        name: string;
        hostname: string;
      } | null;
      const user = doc.userId as unknown as {
        _id: Types.ObjectId;
        name: string;
        email: string;
      } | null;
      return {
        id: doc._id.toString(),
        website: site
          ? { id: site._id.toString(), name: site.name, hostname: site.hostname }
          : null,
        user: user
          ? { id: user._id.toString(), name: user.name, email: user.email }
          : null,
        provider: doc.provider,
        model: doc.model,
        promptVersion: doc.promptVersion,
        status: doc.status,
        attemptCount: doc.attemptCount,
        recommendationCount: doc.recommendations?.length ?? 0,
        usageMetadata: doc.usageMetadata ?? null,
        errorMessage: doc.errorMessage,
        generatedAt: doc.generatedAt,
        createdAt: doc.createdAt,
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
