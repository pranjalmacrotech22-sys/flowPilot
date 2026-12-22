import { env } from '../../config/env';
import type { AIProvider } from '../../types/ai.types';
import { GeminiAIProvider } from './gemini.provider';
import { GroqAIProvider } from './groq.provider';

let cachedAIProvider: AIProvider | null = null;

export function getAIProvider(): AIProvider {
  if (cachedAIProvider) {
    return cachedAIProvider;
  }

  cachedAIProvider =
    env.AI_PROVIDER === 'groq' ? new GroqAIProvider() : new GeminiAIProvider();

  return cachedAIProvider;
}

export function setAIProviderForTesting(provider: AIProvider | null): void {
  cachedAIProvider = provider;
}
