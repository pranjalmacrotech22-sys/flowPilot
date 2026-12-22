import { ERROR_CODES, HTTP_STATUS } from '../constants/http';
import { AppError } from '../utils/app-error';
import { normalizeWebsiteUrl } from '../utils/url-normalizer';
import {
  performSecureHttpRequest,
  type DnsLookupFn,
} from './secure-http-client.service';

export interface WebsiteValidationResult {
  originalUrl: string;
  normalizedUrl: string;
  finalUrl: string;
  hostname: string;
  httpStatusCode: number;
  isHttps: boolean;
  responseTimeMs: number;
  validatedAt: Date;
  reachable: true;
}

const HEAD_FALLBACK_STATUSES = new Set([403, 405, 501]);

export async function validatePublicWebsite(
  rawUrl: string,
  options?: { dnsLookup?: DnsLookupFn; timeoutMs?: number },
): Promise<WebsiteValidationResult> {
  const normalized = normalizeWebsiteUrl(rawUrl);

  let response = await performSecureHttpRequest(normalized.normalizedUrl, {
    method: 'HEAD',
    timeoutMs: options?.timeoutMs ?? 8_000,
    maxRedirects: 5,
    maxBytes: 64 * 1024,
    dnsLookup: options?.dnsLookup,
  });

  // Fall back to a bounded GET when HEAD is rejected or unsupported
  if (HEAD_FALLBACK_STATUSES.has(response.statusCode)) {
    response = await performSecureHttpRequest(normalized.normalizedUrl, {
      method: 'GET',
      timeoutMs: options?.timeoutMs ?? 8_000,
      maxRedirects: 5,
      maxBytes: 64 * 1024,
      dnsLookup: options?.dnsLookup,
    });
  }

  if (response.statusCode === 401 || response.statusCode === 403) {
    throw new AppError(
      'This website blocked automated access or requires authentication.',
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.WEBSITE_BLOCKED,
    );
  }

  if (response.statusCode === 429) {
    throw new AppError(
      'This website is currently rate limiting requests. Please try again later.',
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.WEBSITE_BLOCKED,
    );
  }

  if (response.statusCode < 200 || response.statusCode >= 400) {
    throw new AppError(
      `The website returned HTTP ${response.statusCode} and could not be verified.`,
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.WEBSITE_UNREACHABLE,
    );
  }

  return {
    originalUrl: normalized.originalUrl,
    normalizedUrl: normalized.normalizedUrl,
    finalUrl: response.finalUrl,
    hostname: normalized.hostname,
    httpStatusCode: response.statusCode,
    isHttps: response.isHttps,
    responseTimeMs: response.responseTimeMs,
    validatedAt: new Date(),
    reachable: true,
  };
}
