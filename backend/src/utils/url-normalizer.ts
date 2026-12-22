import { AppError } from './app-error';

export interface NormalizedUrlResult {
  originalUrl: string;
  normalizedUrl: string;
  hostname: string;
}

/**
 * Normalizes a website URL for duplicate detection and consistent storage.
 *
 * IMPORTANT: Format normalization alone is NOT sufficient for safe crawling.
 * Phase 6 MUST enforce DNS resolution and SSRF blocking via
 * `services/url-safety.service.ts` before issuing outbound HTTP requests.
 */
export function normalizeWebsiteUrl(rawUrl: string): NormalizedUrlResult {
  const trimmed = rawUrl.trim();
  let parsed: URL;

  try {
    parsed = new URL(trimmed);
  } catch {
    throw AppError.badRequest('Invalid website URL format');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw AppError.badRequest('Website URL must use http or https protocol');
  }

  parsed.hostname = parsed.hostname.toLowerCase();
  parsed.hash = '';

  // Remove default ports so https://example.com:443 equals https://example.com
  if (
    (parsed.protocol === 'http:' && parsed.port === '80') ||
    (parsed.protocol === 'https:' && parsed.port === '443')
  ) {
    parsed.port = '';
  }

  // Strip trailing slash from root path for consistent deduplication
  let normalized = parsed.toString();
  if (parsed.pathname === '/' && !parsed.search && normalized.endsWith('/')) {
    normalized = normalized.slice(0, -1);
  } else if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, '');
    normalized = parsed.toString();
  }

  return {
    originalUrl: trimmed,
    normalizedUrl: normalized,
    hostname: parsed.hostname,
  };
}
