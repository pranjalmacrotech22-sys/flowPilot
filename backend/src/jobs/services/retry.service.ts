import { env } from '../../config/env';

/**
 * Exponential backoff with bounded jitter (0% to +20%) to prevent thundering
 * herd retries across workers. Persisted via `nextRetryAt` in MongoDB.
 */
export function calculateRetryDelayMs(
  attemptNumber: number,
  options?: {
    baseDelayMs?: number;
    maxDelayMs?: number;
    retryAfterMs?: number;
    jitterFraction?: number;
  },
): number {
  const baseDelayMs = options?.baseDelayMs ?? env.RETRY_BASE_DELAY_MS;
  const maxDelayMs = options?.maxDelayMs ?? env.RETRY_MAX_DELAY_MS;
  const expDelay = Math.min(
    maxDelayMs,
    baseDelayMs * Math.pow(2, Math.max(0, attemptNumber - 1)),
  );

  const boundedRetryAfter =
    typeof options?.retryAfterMs === 'number' && options.retryAfterMs > 0
      ? Math.min(maxDelayMs, options.retryAfterMs)
      : 0;

  const target = Math.max(expDelay, boundedRetryAfter);
  const jitter =
    options?.jitterFraction !== undefined
      ? Math.max(0, Math.min(0.2, options.jitterFraction))
      : Math.random() * 0.2;

  return Math.round(Math.min(maxDelayMs, target * (1 + jitter)));
}

export function shouldRetryAudit(
  retryable: boolean,
  attemptCount: number,
  maxAttempts: number,
): boolean {
  return retryable && attemptCount < maxAttempts;
}
