import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { CRAWL_DEFAULTS } from '../../constants/audit-rules';
import type { SitemapAnalysisResult } from '../../types/audit.types';
import { performSecureHttpRequest, type DnsLookupFn } from '../secure-http-client.service';

const xmlParser = new XMLParser({
  ignoreAttributes: true,
  processEntities: false, // Prevents XXE / entity expansion attacks
  parseTagValue: false,
});

export function parseSitemapXml(xmlContent: string): {
  type: 'urlset' | 'sitemapindex' | 'none';
  entryCount: number | null;
  warnings: string[];
} {
  const valid = XMLValidator.validate(xmlContent);
  if (valid !== true) {
    return {
      type: 'none',
      entryCount: null,
      warnings: ['Sitemap XML failed validation.'],
    };
  }

  try {
    const parsed = xmlParser.parse(xmlContent) as Record<string, unknown>;
    if (parsed.urlset && typeof parsed.urlset === 'object') {
      const urlNode = (parsed.urlset as Record<string, unknown>).url;
      const count = Array.isArray(urlNode) ? urlNode.length : urlNode ? 1 : 0;
      return { type: 'urlset', entryCount: count, warnings: [] };
    }
    if (parsed.sitemapindex && typeof parsed.sitemapindex === 'object') {
      const smNode = (parsed.sitemapindex as Record<string, unknown>).sitemap;
      const count = Array.isArray(smNode) ? smNode.length : smNode ? 1 : 0;
      return { type: 'sitemapindex', entryCount: count, warnings: [] };
    }
    return {
      type: 'none',
      entryCount: null,
      warnings: ['XML document is not a recognized sitemap urlset or sitemapindex.'],
    };
  } catch {
    return {
      type: 'none',
      entryCount: null,
      warnings: ['Failed to parse sitemap XML.'],
    };
  }
}

export async function analyzeSitemapXml(
  rootUrl: string,
  robotsSitemapUrls: string[],
  options?: { dnsLookup?: DnsLookupFn },
): Promise<SitemapAnalysisResult> {
  const origin = new URL(rootUrl).origin;
  const candidates = Array.from(
    new Set([
      ...robotsSitemapUrls.filter((u) => {
        try {
          return new URL(u).origin === origin;
        } catch {
          return false;
        }
      }),
      `${origin}/sitemap.xml`,
    ]),
  ).slice(0, 3);

  for (const candidateUrl of candidates) {
    try {
      const response = await performSecureHttpRequest(candidateUrl, {
        method: 'GET',
        timeoutMs: CRAWL_DEFAULTS.REQUEST_TIMEOUT_MS,
        maxRedirects: CRAWL_DEFAULTS.MAX_REDIRECTS,
        maxBytes: CRAWL_DEFAULTS.MAX_SITEMAP_BYTES,
        userAgent: CRAWL_DEFAULTS.USER_AGENT,
        dnsLookup: options?.dnsLookup,
      });

      if (response.statusCode >= 200 && response.statusCode < 300) {
        const xmlText = response.body.toString('utf8');
        const parsed = parseSitemapXml(xmlText);
        return {
          url: response.finalUrl,
          available: parsed.type !== 'none',
          httpStatus: response.statusCode,
          type: parsed.type,
          entryCount: parsed.entryCount,
          warnings: parsed.warnings,
        };
      }
    } catch {
      // Try next candidate
    }
  }

  return {
    url: `${origin}/sitemap.xml`,
    available: false,
    httpStatus: 404,
    type: 'none',
    entryCount: null,
    warnings: ['No accessible sitemap.xml found.'],
  };
}
