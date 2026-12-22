import { z } from 'zod';
import {
  AI_RECOMMENDATION_CATEGORIES,
  EFFORT_LEVELS,
  PRIORITY_LEVELS,
} from '../../constants/domain';
import { env } from '../../config/env';
import { ERROR_CODES, HTTP_STATUS } from '../../constants/http';
import type { ValidatedAIOutput } from '../../types/ai.types';
import { AppError } from '../../utils/app-error';

const recommendationItemSchema = z.object({
  category: z.enum(AI_RECOMMENDATION_CATEGORIES),
  priority: z.enum(PRIORITY_LEVELS),
  title: z.string().trim().min(3).max(200),
  explanation: z.string().trim().min(5).max(1500),
  suggestedFix: z.string().trim().min(5).max(1500),
  expectedBenefit: z.string().trim().min(3).max(800),
  effort: z.enum(EFFORT_LEVELS),
  relatedIssueCodes: z.array(z.string().trim()).max(10).default([]),
});

const aiOutputSchema = z.object({
  summary: z.string().trim().min(5).max(2000),
  quickWins: z.array(z.string().trim().min(3).max(300)).max(6).default([]),
  recommendations: z.array(recommendationItemSchema).min(1).max(20),
});

function extractJsonObject(rawText: string): string {
  const trimmed = rawText.trim();
  if (trimmed.startsWith('{')) return trimmed;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export function validateAndFilterAIOutput(
  rawText: string,
  validIssueCodes: string[],
  maxRecommendations: number = env.AI_MAX_RECOMMENDATIONS,
): ValidatedAIOutput {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(extractJsonObject(rawText));
  } catch {
    throw new AppError(
      'AI provider returned malformed JSON.',
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      ERROR_CODES.AI_INVALID_RESPONSE,
    );
  }

  const result = aiOutputSchema.safeParse(parsedJson);
  if (!result.success) {
    throw new AppError(
      'AI provider response did not match the expected schema.',
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      ERROR_CODES.AI_INVALID_RESPONSE,
    );
  }

  const allowedCodes = new Set(validIssueCodes);
  const seenTitles = new Set<string>();
  const deduped: ValidatedAIOutput['recommendations'] = [];

  for (const item of result.data.recommendations) {
    const key = item.title.toLowerCase();
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);

    // Strip any hallucinated issue codes not present in the actual audit report
    const groundedCodes = item.relatedIssueCodes.filter((code) => allowedCodes.has(code));

    deduped.push({
      ...item,
      relatedIssueCodes: groundedCodes,
    });

    if (deduped.length >= maxRecommendations) break;
  }

  return {
    summary: result.data.summary,
    quickWins: result.data.quickWins,
    recommendations: deduped,
  };
}
