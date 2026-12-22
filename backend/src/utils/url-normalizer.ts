import { ERROR_CODES, HTTP_STATUS } from '../constants/http';
import { AppError } from './app-error';

export interface NormalizedUrlResult {
  originalUrl: string;
  normalizedUrl: string;
  hostname: string;
  protocol: 'http:' | 'https:';
  port: number;
}

const SCHEME_REGEX = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//;
const UNSUPPORTED_SCHEME_PREFIX_REGEX = /^(javascript|data|file|ftp|gopher|blob|mailto|tel|about):/i;
const ALLOWED_PORTS = new Set([80, 443]);

/**
 * Normalizes a website URL for duplicate detection and consistent storage.
 *
 * Monitoring scope: specific normalized starting URL (origin + meaningful path/query,
 * fragments removed). Two URLs differing only in casing, default port, trailing root
 * slash, or hash fragment resolve to the same normalizedUrl.
 *
 * IMPORTANT: Format normalization alone is NOT sufficient for safe crawling.
 * Use `secure-http-client.service.ts` and `website-validation.service.ts`
 * for DNS resolution, SSRF blocking, DNS pinning, and redirect validation.
 */
export function normalizeWebsiteUrl(rawUrl: string): NormalizedUrlResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new AppError(
      'Please enter a website URL',
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.INVALID_URL,
    );
  }

  if (UNSUPPORTED_SCHEME_PREFIX_REGEX.test(trimmed)) {
    throw new AppError(
      'Only HTTP and HTTPS website URLs are supported',
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.UNSUPPORTED_PROTOCOL,
    );
  }

  const candidate = SCHEME_REGEX.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new AppError(
      'Invalid website URL format',
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.INVALID_URL,
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError(
      'Only HTTP and HTTPS website URLs are supported',
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.UNSUPPORTED_PROTOCOL,
    );
  }

  if (parsed.username || parsed.password) {
    throw new AppError(
      'Embedded credentials in website URLs are not allowed',
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.INVALID_URL,
    );
  }

  parsed.hostname = parsed.hostname.toLowerCase();
  if (!parsed.hostname || parsed.hostname.length > 253) {
    throw new AppError(
      'Invalid website hostname',
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.INVALID_URL,
    );
  }

  const effectivePort = parsed.port
    ? Number(parsed.port)
    : parsed.protocol === 'https:'
      ? 443
      : 80;

  if (!Number.isInteger(effectivePort) || !ALLOWED_PORTS.has(effectivePort)) {
    throw new AppError(
      'Only standard HTTP (80) and HTTPS (443) ports are allowed',
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.UNSAFE_DESTINATION,
    );
  }

  // Strip default ports
  if (
    (parsed.protocol === 'http:' && parsed.port === '80') ||
    (parsed.protocol === 'https:' && parsed.port === '443')
  ) {
    parsed.port = '';
  }

  // Strip fragments
  parsed.hash = '';

  // Normalize trailing slash on root path (and trailing slashes on subpaths)
  if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, '');
  }

  let normalized = parsed.toString();
  if (parsed.pathname === '/' && !parsed.search && normalized.endsWith('/')) {
    normalized = normalized.slice(0, -1);
  }

  return {
    originalUrl: trimmed,
    normalizedUrl: normalized,
    hostname: parsed.hostname,
    protocol: parsed.protocol,
    port: effectivePort,
  };
}
