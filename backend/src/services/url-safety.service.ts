import { normalizeWebsiteUrl, type NormalizedUrlResult } from '../utils/url-normalizer';

export interface UrlSafetyCheckResult extends NormalizedUrlResult {
  ssrfCheckImplemented: boolean;
}

/**
 * Dedicated boundary for website URL validation and SSRF protection.
 *
 * Phase 2 performs URL syntax and scheme normalization only.
 * Phase 6 (Website Crawler) MUST extend this service to:
 * - Resolve DNS prior to connecting
 * - Block loopback, RFC 1918 private ranges, and link-local metadata IPs
 * - Re-validate every HTTP redirect target
 * - Enforce timeouts and response byte limits
 */
export function validateWebsiteUrlBoundary(rawUrl: string): UrlSafetyCheckResult {
  const normalized = normalizeWebsiteUrl(rawUrl);
  return {
    ...normalized,
    ssrfCheckImplemented: false,
  };
}
