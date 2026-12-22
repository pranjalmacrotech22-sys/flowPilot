import { env } from '../../config/env';
import { ERROR_CODES, HTTP_STATUS } from '../../constants/http';
import type { AIProvider, AIProviderResponse } from '../../types/ai.types';
import { AppError } from '../../utils/app-error';

interface GroqChatCompletionResponse {
  choices?: Array<{ message?: { content?: string } }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

/**
 * Free-tier Groq AI provider (OpenAI-compatible chat completions with JSON mode).
 */
export class GroqAIProvider implements AIProvider {
  public readonly name = 'groq' as const;
  public readonly model: string;

  constructor(model: string = env.GROQ_MODEL) {
    this.model = model;
  }

  async generate(params: {
    systemPrompt: string;
    userPrompt: string;
    timeoutMs: number;
    maxOutputTokens: number;
  }): Promise<AIProviderResponse> {
    if (!env.GROQ_API_KEY) {
      throw new AppError(
        'GROQ_API_KEY is not configured on the server.',
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        ERROR_CODES.AI_CONFIGURATION_MISSING,
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), params.timeoutMs);

    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${env.GROQ_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.2,
          max_tokens: params.maxOutputTokens,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: params.systemPrompt },
            { role: 'user', content: params.userPrompt },
          ],
        }),
      });

      if (response.status === 429) {
        throw new AppError(
          'Groq rate limit reached. Will retry automatically.',
          HTTP_STATUS.TOO_MANY_REQUESTS,
          ERROR_CODES.AI_RATE_LIMITED,
        );
      }

      if (response.status === 401 || response.status === 403) {
        throw new AppError(
          'Groq authentication failed. Verify GROQ_API_KEY.',
          HTTP_STATUS.SERVICE_UNAVAILABLE,
          ERROR_CODES.AI_AUTHENTICATION_FAILED,
        );
      }

      if (!response.ok) {
        throw new AppError(
          `Groq returned HTTP ${response.status}.`,
          HTTP_STATUS.SERVICE_UNAVAILABLE,
          ERROR_CODES.AI_PROVIDER_UNAVAILABLE,
        );
      }

      const data = (await response.json()) as GroqChatCompletionResponse;
      const rawText = data.choices?.[0]?.message?.content ?? '';

      if (!rawText.trim()) {
        throw new AppError(
          'Groq returned an empty response.',
          HTTP_STATUS.SERVICE_UNAVAILABLE,
          ERROR_CODES.AI_INVALID_RESPONSE,
        );
      }

      return {
        rawText,
        provider: this.name,
        model: this.model,
        usageMetadata: data.usage
          ? {
              inputTokens: data.usage.prompt_tokens ?? null,
              outputTokens: data.usage.completion_tokens ?? null,
              totalTokens: data.usage.total_tokens ?? null,
            }
          : null,
      };
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error instanceof Error && error.name === 'AbortError') {
        throw new AppError(
          'AI request timed out.',
          HTTP_STATUS.SERVICE_UNAVAILABLE,
          ERROR_CODES.AI_REQUEST_TIMEOUT,
        );
      }
      throw new AppError(
        'AI provider temporarily unavailable.',
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        ERROR_CODES.AI_PROVIDER_UNAVAILABLE,
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
