import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import zlib from 'node:zlib';
import ipaddr from 'ipaddr.js';
import { ERROR_CODES, HTTP_STATUS } from '../constants/http';
import { AppError } from '../utils/app-error';
import { normalizeWebsiteUrl } from '../utils/url-normalizer';

export interface ResolvedAddress {
  address: string;
  family: 4 | 6;
}

export type DnsLookupFn = (hostname: string) => Promise<ResolvedAddress[]>;

export interface SecureRequestOptions {
  method?: 'HEAD' | 'GET';
  timeoutMs?: number;
  maxRedirects?: number;
  maxBytes?: number;
  userAgent?: string;
  dnsLookup?: DnsLookupFn;
}

export interface SecureHttpResponse {
  finalUrl: string;
  statusCode: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
  responseTimeMs: number;
  isHttps: boolean;
  redirectCount: number;
}

const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_REDIRECTS = 5;
const DEFAULT_MAX_BYTES = 256 * 1024; // 256 KB
const DEFAULT_USER_AGENT =
  'FlowPilotBot/1.0 (+https://flowpilot.app; website health monitor)';

const BLOCKED_HOSTNAME_SUFFIXES = ['.localhost', '.local', '.internal', '.localdomain'];
const BLOCKED_EXACT_HOSTNAMES = new Set([
  'localhost',
  'metadata.google.internal',
  'metadata',
]);

export function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (!lower) return true;
  if (BLOCKED_EXACT_HOSTNAMES.has(lower)) return true;
  return BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => lower.endsWith(suffix));
}

/**
 * Returns true ONLY if the IP string is a globally routable unicast public address.
 * Handles IPv4, IPv6, and IPv4-mapped IPv6 addresses (e.g. `::ffff:127.0.0.1`).
 */
export function isPublicIpAddress(rawAddress: string): boolean {
  const cleaned = rawAddress.replace(/^\[|\]$/g, '').split('%')[0] ?? '';
  if (!ipaddr.isValid(cleaned)) {
    return false;
  }

  let parsed = ipaddr.parse(cleaned);
  if (parsed.kind() === 'ipv6') {
    const ipv6 = parsed as ipaddr.IPv6;
    if (ipv6.isIPv4MappedAddress()) {
      parsed = ipv6.toIPv4Address();
    }
  }

  return parsed.range() === 'unicast';
}

export function assertPublicIpAddress(rawAddress: string): void {
  if (!isPublicIpAddress(rawAddress)) {
    throw new AppError(
      'Destination resolves to a non-public or restricted network address',
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.UNSAFE_DESTINATION,
    );
  }
}

export async function defaultDnsLookup(hostname: string): Promise<ResolvedAddress[]> {
  const records = await dns.promises.lookup(hostname, { all: true, verbatim: true });
  return records.map((record) => ({
    address: record.address,
    family: record.family === 6 ? 6 : 4,
  }));
}

async function resolveAndValidateHost(
  hostname: string,
  lookupFn: DnsLookupFn,
): Promise<ResolvedAddress> {
  if (isBlockedHostname(hostname)) {
    throw new AppError(
      'Destination hostname is not permitted',
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.UNSAFE_DESTINATION,
    );
  }

  // Literal IP addresses must be checked directly without DNS
  const stripped = hostname.replace(/^\[|\]$/g, '');
  if (ipaddr.isValid(stripped)) {
    assertPublicIpAddress(stripped);
    const parsed = ipaddr.parse(stripped);
    return {
      address: stripped,
      family: parsed.kind() === 'ipv6' ? 6 : 4,
    };
  }

  let addresses: ResolvedAddress[];
  try {
    addresses = await lookupFn(hostname);
  } catch {
    throw new AppError(
      'Could not resolve domain name. Please check that the domain exists.',
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.DNS_RESOLUTION_FAILED,
    );
  }

  if (addresses.length === 0) {
    throw new AppError(
      'No DNS records found for this domain.',
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.DNS_RESOLUTION_FAILED,
    );
  }

  // Every resolved DNS record must be public (blocks mixed public/private records)
  for (const record of addresses) {
    assertPublicIpAddress(record.address);
  }

  return addresses[0]!;
}

function mapNetworkError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }

  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  if (
    code === 'ERR_TLS_CERT_ALTNAME_INVALID' ||
    code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
    code === 'CERT_HAS_EXPIRED' ||
    code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
    code === 'SELF_SIGNED_CERT_IN_CHAIN'
  ) {
    return new AppError(
      'The website TLS/SSL certificate could not be verified.',
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.INVALID_TLS_CERTIFICATE,
    );
  }

  if (code === 'ETIMEDOUT' || code === 'ECONNABORTED') {
    return new AppError(
      'The website took too long to respond.',
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.WEBSITE_TIMEOUT,
    );
  }

  return new AppError(
    'Unable to connect to the website. Verify the URL is reachable publicly.',
    HTTP_STATUS.BAD_REQUEST,
    ERROR_CODES.WEBSITE_UNREACHABLE,
  );
}

function readBoundedStream(
  res: http.IncomingMessage,
  maxBytes: number,
  timeoutMs: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const encodingHeader = String(res.headers['content-encoding'] ?? '').toLowerCase();
    let stream: NodeJS.ReadableStream = res;

    if (encodingHeader.includes('gzip')) {
      stream = res.pipe(zlib.createGunzip());
    } else if (encodingHeader.includes('deflate')) {
      stream = res.pipe(zlib.createInflate());
    } else if (encodingHeader.includes('br')) {
      stream = res.pipe(zlib.createBrotliDecompress());
    }

    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        res.destroy();
        reject(
          new AppError(
            'The website response timed out.',
            HTTP_STATUS.BAD_REQUEST,
            ERROR_CODES.WEBSITE_TIMEOUT,
          ),
        );
      }
    }, timeoutMs);

    stream.on('data', (chunk: Buffer) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        // Keep up to maxBytes and stop draining rather than buffering huge pages
        const remaining = maxBytes - (totalBytes - chunk.length);
        if (remaining > 0) {
          chunks.push(chunk.subarray(0, remaining));
        }
        settled = true;
        clearTimeout(timer);
        res.destroy();
        resolve(Buffer.concat(chunks));
        return;
      }
      chunks.push(chunk);
    });

    stream.on('end', () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(Buffer.concat(chunks));
      }
    });

    stream.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });
  });
}

function sendSinglePinnedRequest(
  targetUrl: URL,
  pinnedAddress: ResolvedAddress,
  method: 'HEAD' | 'GET',
  timeoutMs: number,
  maxBytes: number,
  userAgent: string,
): Promise<{ statusCode: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const isHttps = targetUrl.protocol === 'https:';
    const transport = isHttps ? https : http;

    // Custom lookup pins socket connection to the already-validated IP (prevents DNS rebinding)
    const pinnedLookup: typeof dns.lookup = ((_host, options, callback) => {
      const cb = typeof options === 'function' ? options : callback;
      const wantsAll = typeof options === 'object' && options !== null && options.all;
      if (wantsAll) {
        (cb as (err: null, addrs: ResolvedAddress[]) => void)(null, [pinnedAddress]);
        return;
      }
      (cb as (err: null, address: string, family: number) => void)(
        null,
        pinnedAddress.address,
        pinnedAddress.family,
      );
    }) as typeof dns.lookup;

    const req = transport.request(
      targetUrl,
      {
        method,
        timeout: timeoutMs,
        lookup: pinnedLookup,
        rejectUnauthorized: true,
        servername: isHttps ? targetUrl.hostname : undefined,
        headers: {
          'User-Agent': userAgent,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Encoding': 'gzip, deflate, br',
          Connection: 'close',
        },
      },
      async (res) => {
        try {
          const statusCode = res.statusCode ?? 0;
          if (method === 'HEAD' || (statusCode >= 300 && statusCode < 400)) {
            res.resume();
            resolve({ statusCode, headers: res.headers, body: Buffer.alloc(0) });
            return;
          }

          const body = await readBoundedStream(res, maxBytes, timeoutMs);
          resolve({ statusCode, headers: res.headers, body });
        } catch (err) {
          reject(err);
        }
      },
    );

    req.on('timeout', () => {
      req.destroy(
        new AppError(
          'The website took too long to respond.',
          HTTP_STATUS.BAD_REQUEST,
          ERROR_CODES.WEBSITE_TIMEOUT,
        ),
      );
    });

    req.on('error', (err) => {
      reject(mapNetworkError(err));
    });

    req.end();
  });
}

/**
 * Shared SSRF-safe HTTP client used by Phase 6 website validation and Phase 7 crawling.
 * Bypasses environment proxies, pins validated public DNS results, verifies TLS,
 * validates every redirect hop, and enforces strict timeouts and byte caps.
 */
export async function performSecureHttpRequest(
  rawUrl: string,
  options: SecureRequestOptions = {},
): Promise<SecureHttpResponse> {
  const method = options.method ?? 'GET';
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
  const lookupFn = options.dnsLookup ?? defaultDnsLookup;

  const startedAt = Date.now();
  const visited = new Set<string>();
  let currentUrl = normalizeWebsiteUrl(rawUrl).normalizedUrl;
  let redirectCount = 0;

  while (true) {
    if (visited.has(currentUrl)) {
      throw new AppError(
        'Redirect loop detected while checking the website.',
        HTTP_STATUS.BAD_REQUEST,
        ERROR_CODES.REDIRECT_LIMIT_EXCEEDED,
      );
    }
    visited.add(currentUrl);

    const parsed = new URL(currentUrl);
    const pinnedAddress = await resolveAndValidateHost(parsed.hostname, lookupFn);
    const response = await sendSinglePinnedRequest(
      parsed,
      pinnedAddress,
      method,
      timeoutMs,
      maxBytes,
      userAgent,
    );

    const isRedirect =
      response.statusCode >= 300 &&
      response.statusCode < 400 &&
      typeof response.headers.location === 'string';

    if (!isRedirect) {
      return {
        finalUrl: currentUrl,
        statusCode: response.statusCode,
        headers: response.headers,
        body: response.body,
        responseTimeMs: Date.now() - startedAt,
        isHttps: parsed.protocol === 'https:',
        redirectCount,
      };
    }

    redirectCount += 1;
    if (redirectCount > maxRedirects) {
      throw new AppError(
        'The website redirected too many times.',
        HTTP_STATUS.BAD_REQUEST,
        ERROR_CODES.REDIRECT_LIMIT_EXCEEDED,
      );
    }

    const nextTarget = new URL(response.headers.location!, currentUrl).toString();
    currentUrl = normalizeWebsiteUrl(nextTarget).normalizedUrl;
  }
}
