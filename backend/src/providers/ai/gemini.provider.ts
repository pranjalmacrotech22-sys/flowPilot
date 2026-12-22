import { GoogleGenAI } from '@google/genai';
import { env } from '../../config/env';
import { ERROR_CODES, HTTP_STATUS } from '../../constants/http';
import type { AIProvider, AIProviderResponse } from '../../types/ai.types';
import { AppError } from '../../utils/app-error';

export class GeminiAIProvider implements AIProvider {
  public readonly name = 'gemini' as const;
  public readonly model: string;

  constructor(model: string = env.GEMINI_MODEL) {
    this.model = model;
  }

  async generate(params: {
    systemPrompt: string;
    userPrompt: string;
    timeoutMs: number;
    maxOutputTokens: number;
  }): Promise<AIProviderResponse> {
    if (!env.GEMINI_API_KEY) {
      throw new AppError(
        'GEMINI_API_KEY is not configured on the server.',
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        ERROR_CODES.AI_CONFIGURATION_MISSING,
      );
    }

    const client = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });

    try {
      const response = await client.models.generateContent({
        model: this.model,
        contents: params.userPrompt,
        config: {
          systemInstruction: params.systemPrompt,
          responseMimeType: 'application/json',
          maxOutputTokens: params.maxOutputTokens,
          temperature: 0.2,
        },
      });

      const rawText = response.text ?? '';
      if (!rawText.trim()) {
        throw new AppError(
          'Gemini returned an empty response.',
          HTTP_STATUS.SERVICE_UNAVAILABLE,
          ERROR_CODES.AI_INVALID_RESPONSE,
        );
      }

      return {
        rawText,
        provider: this.name,
        model: this.model,
        usageMetadata: response.usageMetadata
          ? {
              inputTokens: response.usageMetadata.promptTokenCount ?? null,
              outputTokens: response.usageMetadata.candidatesTokenCount ?? null,
              totalTokens: response.usageMetadata.totalTokenCount ?? null,
            }
          : null,
      };
    } catch (error) {
      if (error instanceof AppError) throw error;
      const msg = error instanceof Error ? error.message.toLowerCase() : '';
      if (msg.includes('429') || msg.includes('quota') || msg.includes('resource_exhausted')) {
        throw new AppError(
          'AI provider rate limit reached. Will retry automatically.',
          HTTP_STATUS.TOO_MANY_REQUESTS,
          ERROR_CODES.AI_RATE_LIMITED,
        );
      }
      if (msg.includes('401') || msg.includes('api key') || msg.includes('permission')) {
        throw new AppError(
          'AI provider authentication failed.',
          HTTP_STATUS.SERVICE_UNAVAILABLE,
          ERROR_CODES.AI_AUTHENTICATION_FAILED,
        );
      }
      throw new AppError(
        'AI provider temporarily unavailable.',
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        ERROR_CODES.AI_PROVIDER_UNAVAILABLE,
      );
    }
  }
}
