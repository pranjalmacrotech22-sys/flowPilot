import robotsParser from 'robots-parser';
import { CRAWL_DEFAULTS } from '../../constants/audit-rules';
import type { RobotsAnalysisResult } from '../../types/audit.types';
import { performSecureHttpRequest, type DnsLookupFn } from '../secure-http-client.service';

export async function analyzeRobotsTxt(
  rootUrl: string,
  options?: { dnsLookup?: DnsLookupFn },
): Promise<RobotsAnalysisResult> {
  const origin = new URL(rootUrl).origin;
  const robotsTxtUrl = `${origin}/robots.txt`;

  try {
    const response = await performSecureHttpRequest(robotsTxtUrl, {
      method: 'GET',
      timeoutMs: CRAWL_DEFAULTS.REQUEST_TIMEOUT_MS,
      maxRedirects: CRAWL_DEFAULTS.MAX_REDIRECTS,
      maxBytes: CRAWL_DEFAULTS.MAX_ROBOTS_BYTES,
      userAgent: CRAWL_DEFAULTS.USER_AGENT,
      dnsLookup: options?.dnsLookup,
    });

    if (response.statusCode === 404 || response.statusCode === 410) {
      return {
        robotsTxtUrl,
        available: false,
        httpStatus: response.statusCode,
        crawlAllowedForRoot: true,
        sitemapUrls: [],
        crawlDelaySeconds: null,
        warnings: ['robots.txt not found (standard behavior allows crawling).'],
        isAllowed: () => true,
      };
    }

    if (response.statusCode >= 500 || response.statusCode === 429) {
      return {
        robotsTxtUrl,
        available: false,
        httpStatus: response.statusCode,
        crawlAllowedForRoot: false,
        sitemapUrls: [],
        crawlDelaySeconds: null,
        warnings: [`robots.txt returned HTTP ${response.statusCode}; crawling paused conservatively.`],
        isAllowed: () => false,
      };
    }

    if (response.statusCode < 200 || response.statusCode >= 300) {
      return {
        robotsTxtUrl,
        available: false,
        httpStatus: response.statusCode,
        crawlAllowedForRoot: true,
        sitemapUrls: [],
        crawlDelaySeconds: null,
        warnings: [`robots.txt returned HTTP ${response.statusCode}.`],
        isAllowed: () => true,
      };
    }

    const content = response.body.toString('utf8');
    const parser = robotsParser(robotsTxtUrl, content);
    const sitemaps = parser.getSitemaps().filter((s) => /^https?:\/\//i.test(s)).slice(0, 10);
    const crawlDelayRaw = parser.getCrawlDelay(CRAWL_DEFAULTS.USER_AGENT_TOKEN);
    const crawlDelaySeconds =
      typeof crawlDelayRaw === 'number' && Number.isFinite(crawlDelayRaw) && crawlDelayRaw >= 0
        ? Math.min(crawlDelayRaw, 10)
        : null;

    const isAllowed = (url: string) => {
      const result = parser.isAllowed(url, CRAWL_DEFAULTS.USER_AGENT_TOKEN);
      return result !== false;
    };

    return {
      robotsTxtUrl,
      available: true,
      httpStatus: response.statusCode,
      crawlAllowedForRoot: isAllowed(rootUrl),
      sitemapUrls: sitemaps,
      crawlDelaySeconds,
      warnings: [],
      isAllowed,
    };
  } catch {
    return {
      robotsTxtUrl,
      available: false,
      httpStatus: null,
      crawlAllowedForRoot: true,
      sitemapUrls: [],
      crawlDelaySeconds: null,
      warnings: ['Could not fetch robots.txt; proceeding with conservative crawl defaults.'],
      isAllowed: () => true,
    };
  }
}
