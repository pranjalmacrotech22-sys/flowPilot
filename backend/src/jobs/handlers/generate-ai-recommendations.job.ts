import { env } from '../../config/env';
import { AIRecommendation } from '../../models';
import { generateRecommendationsForReport } from '../../services/ai/ai.service';
import { enqueueAIRecommendationJob } from '../agenda.config';
import { calculateRetryDelayMs, shouldRetryAudit } from '../services/retry.service';

export interface GenerateAIJobPayload {
  auditReportId: string;
  priority?: number;
}

export async function handleGenerateAIRecommendationsJob(
  payload: GenerateAIJobPayload,
): Promise<void> {
  const result = await generateRecommendationsForReport(payload.auditReportId);

  if (result.status === 'skipped') {
    return;
  }

  if (result.status === 'failed' && result.recommendationId) {
    const doc = await AIRecommendation.findById(result.recommendationId).select('attemptCount');
    const attempts = doc?.attemptCount ?? 1;

    if (shouldRetryAudit(result.retryable, attempts, env.AI_MAX_ATTEMPTS)) {
      const delayMs = calculateRetryDelayMs(attempts, {
        baseDelayMs: env.AI_RETRY_BASE_DELAY_MS,
        maxDelayMs: env.AI_RETRY_MAX_DELAY_MS,
      });
      const nextRetryAt = new Date(Date.now() + delayMs);
      await AIRecommendation.updateOne(
        { _id: result.recommendationId },
        { $set: { nextRetryAt } },
      );
      await enqueueAIRecommendationJob(
        payload.auditReportId,
        payload.priority ?? 0,
        nextRetryAt,
      );
    }
  }
}
