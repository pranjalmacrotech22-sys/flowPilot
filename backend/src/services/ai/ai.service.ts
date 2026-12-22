import { env } from '../../config/env';
import { ERROR_CODES, HTTP_STATUS } from '../../constants/http';
import { AIRecommendation, AuditReport, Subscription } from '../../models';
import { getAIProvider } from '../../providers/ai/ai-provider.factory';
import {
  AI_PROMPT_VERSION,
  AI_SCHEMA_VERSION,
  WEBSITE_ANALYSIS_SYSTEM_PROMPT,
  buildWebsiteAnalysisUserPrompt,
} from '../../prompts/website-analysis.prompt';
import { AppError } from '../../utils/app-error';
import { isMongoDuplicateKeyError } from '../../utils/database';
import {
  canGenerateAIRecommendations,
  resolveEffectivePlan,
} from '../plan-policy.service';
import { sanitizeAuditReportForAI } from './report-sanitizer.service';
import { validateAndFilterAIOutput } from './response-validator.service';

const RETRYABLE_AI_CODES = new Set<string>([
  ERROR_CODES.AI_RATE_LIMITED,
  ERROR_CODES.AI_PROVIDER_UNAVAILABLE,
  ERROR_CODES.AI_REQUEST_TIMEOUT,
  ERROR_CODES.AI_INVALID_RESPONSE,
]);

export interface GenerateAIResult {
  status: 'completed' | 'skipped' | 'failed';
  retryable: boolean;
  cached?: boolean;
  recommendationId?: string;
  errorCode?: string;
  errorMessage?: string;
}

export async function generateRecommendationsForReport(
  auditReportId: string,
): Promise<GenerateAIResult> {
  if (!env.AI_ENABLED) {
    return {
      status: 'skipped',
      retryable: false,
      errorCode: ERROR_CODES.AI_DISABLED,
      errorMessage: 'AI recommendations are disabled on this server.',
    };
  }

  const report = await AuditReport.findById(auditReportId);
  if (!report) {
    return {
      status: 'failed',
      retryable: false,
      errorCode: ERROR_CODES.NOT_FOUND,
      errorMessage: 'Audit report not found.',
    };
  }

  const subscription = await Subscription.findOne({ userId: report.userId }).lean();
  const effectivePlan = subscription
    ? resolveEffectivePlan(
        subscription.plan,
        subscription.status,
        subscription.currentPeriodEnd,
      )
    : 'free';

  if (!canGenerateAIRecommendations(effectivePlan)) {
    return {
      status: 'skipped',
      retryable: false,
      errorCode: ERROR_CODES.AI_NOT_INCLUDED_IN_PLAN,
      errorMessage: 'AI recommendations require Pro or Business plan.',
    };
  }

  const provider = getAIProvider();
  const sanitized = sanitizeAuditReportForAI(report);

  // Cache / idempotency check
  const existing = await AIRecommendation.findOne({ auditReportId: report._id });
  if (
    env.AI_CACHE_ENABLED &&
    existing &&
    existing.status === 'completed' &&
    existing.inputHash === sanitized.inputHash &&
    existing.promptVersion === AI_PROMPT_VERSION
  ) {
    return {
      status: 'completed',
      retryable: false,
      cached: true,
      recommendationId: existing._id.toString(),
    };
  }

  let doc = existing;
  if (!doc) {
    try {
      doc = await AIRecommendation.create({
        auditReportId: report._id,
        auditRunId: report.auditRunId,
        websiteId: report.websiteId,
        userId: report.userId,
        provider: provider.name,
        model: provider.model,
        promptVersion: AI_PROMPT_VERSION,
        schemaVersion: AI_SCHEMA_VERSION,
        inputHash: sanitized.inputHash,
        status: 'processing',
        attemptCount: 1,
      });
    } catch (err) {
      if (isMongoDuplicateKeyError(err)) {
        doc = await AIRecommendation.findOne({ auditReportId: report._id });
      } else {
        throw err;
      }
    }
  } else {
    doc.status = 'processing';
    doc.provider = provider.name;
    doc.set('model', provider.model);
    doc.promptVersion = AI_PROMPT_VERSION;
    doc.schemaVersion = AI_SCHEMA_VERSION;
    doc.inputHash = sanitized.inputHash;
    doc.attemptCount += 1;
    doc.errorCode = null;
    doc.errorMessage = null;
    await doc.save();
  }

  if (!doc) {
    throw new AppError(
      'Unable to initialize AI recommendation record.',
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      ERROR_CODES.AI_GENERATION_FAILED,
    );
  }

  const startedAt = Date.now();
  try {
    const userPrompt = buildWebsiteAnalysisUserPrompt(sanitized);
    const providerRes = await provider.generate({
      systemPrompt: WEBSITE_ANALYSIS_SYSTEM_PROMPT,
      userPrompt,
      timeoutMs: env.AI_REQUEST_TIMEOUT_MS,
      maxOutputTokens: env.AI_MAX_OUTPUT_TOKENS,
    });

    const validated = validateAndFilterAIOutput(
      providerRes.rawText,
      sanitized.validIssueCodes,
      env.AI_MAX_RECOMMENDATIONS,
    );

    const completedAt = new Date();
    doc.status = 'completed';
    doc.summary = validated.summary;
    doc.quickWins = validated.quickWins;
    doc.recommendations = validated.recommendations;
    doc.usageMetadata = providerRes.usageMetadata;
    doc.durationMs = Date.now() - startedAt;
    doc.generatedAt = completedAt;
    doc.nextRetryAt = null;
    doc.errorCode = null;
    doc.errorMessage = null;
    await doc.save();

    return {
      status: 'completed',
      retryable: false,
      cached: false,
      recommendationId: doc._id.toString(),
    };
  } catch (error) {
    const errorCode =
      error instanceof AppError ? error.code : ERROR_CODES.AI_GENERATION_FAILED;
    const errorMessage =
      error instanceof Error ? error.message.slice(0, 500) : 'AI generation failed.';
    const retryable = RETRYABLE_AI_CODES.has(errorCode);

    doc.status = 'failed';
    doc.durationMs = Date.now() - startedAt;
    doc.errorCode = errorCode;
    doc.errorMessage = errorMessage;
    await doc.save();

    return {
      status: 'failed',
      retryable,
      recommendationId: doc._id.toString(),
      errorCode,
      errorMessage,
    };
  }
}
