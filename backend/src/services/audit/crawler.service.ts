import { CRAWL_DEFAULTS } from '../../constants/audit-rules';
import type { FetchedPageData } from '../../types/audit.types';
import {
  performSecureHttpRequest,
  type DnsLookupFn,
} from '../secure-http-client.service';

export async function fetchHtmlPage(
  url: string,
  options?: {
    dnsLookup?: DnsLookupFn;
    timeoutMs?: number;
    maxBytes?: number;
  },
): Promise<FetchedPageData> {
  const response = await performSecureHttpRequest(url, {
    method: 'GET',
    timeoutMs: options?.timeoutMs ?? CRAWL_DEFAULTS.REQUEST_TIMEOUT_MS,
    maxRedirects: CRAWL_DEFAULTS.MAX_REDIRECTS,
    maxBytes: options?.maxBytes ?? CRAWL_DEFAULTS.MAX_HTML_BYTES,
    userAgent: CRAWL_DEFAULTS.USER_AGENT,
    dnsLookup: options?.dnsLookup,
  });

  const contentType = String(response.headers['content-type'] ?? '').toLowerCase();
  const isHtml =
    contentType.includes('text/html') ||
    contentType.includes('application/xhtml+xml') ||
    contentType === '';

  const html = isHtml ? response.body.toString('utf8') : '';

  return {
    url,
    finalUrl: response.finalUrl,
    statusCode: response.statusCode,
    isHttps: response.isHttps,
    responseTimeMs: response.responseTimeMs,
    pageSizeBytes: response.body.length,
    redirectCount: response.redirectCount,
    headers: response.headers as Record<string, string | string[] | undefined>,
    html,
  };
}
