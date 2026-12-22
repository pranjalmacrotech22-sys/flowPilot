import { describe, expect, it } from 'vitest';
import { analyzeAccessibility } from '../src/services/audit/analyzers/accessibility.analyzer';
import {
  analyzePerformance,
  classifyResponseTime,
} from '../src/services/audit/analyzers/performance.analyzer';
import { analyzeSeo } from '../src/services/audit/analyzers/seo.analyzer';
import {
  analyzeTechnicalHealth,
  extractStructuredData,
} from '../src/services/audit/analyzers/technical.analyzer';
import { discoverInternalLinks } from '../src/services/audit/link-discovery.service';
import { calculateDeterministicScores } from '../src/services/audit/scoring.service';
import { parseSitemapXml } from '../src/services/audit/sitemap.service';
import type { FetchedPageData, RobotsAnalysisResult } from '../src/types/audit.types';

function makePage(overrides: Partial<FetchedPageData> = {}): FetchedPageData {
  return {
    url: 'https://example.com',
    finalUrl: 'https://example.com',
    statusCode: 200,
    isHttps: true,
    responseTimeMs: 180,
    pageSizeBytes: 12_000,
    redirectCount: 0,
    headers: {
      'content-encoding': 'gzip',
      'cache-control': 'max-age=300',
      'strict-transport-security': 'max-age=31536000',
      'content-security-policy': "default-src 'self'",
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'x-frame-options': 'DENY',
    },
    html: `<!doctype html>
      <html lang="en">
        <head>
          <title>FlowPilot Example Website — Automated Health Audits</title>
          <meta name="description" content="This is a valid meta description with enough descriptive text to satisfy the standard 70 to 160 character heuristic range." />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <link rel="canonical" href="https://example.com" />
          <meta property="og:title" content="FlowPilot" />
          <meta property="og:description" content="Health monitoring" />
          <script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite","name":"Example"}</script>
        </head>
        <body>
          <h1>Main Heading</h1>
          <p>${'word '.repeat(60)}</p>
          <img src="/logo.png" alt="FlowPilot Logo" />
          <img src="/divider.png" alt="" />
          <label for="email">Email</label>
          <input id="email" type="email" />
          <button type="submit">Subscribe</button>
          <a href="/about">About us</a>
        </body>
      </html>`,
    ...overrides,
  };
}

describe('Phase 7 Audit Engine Analyzers & Scoring', () => {
  it('scores a clean healthy page deterministically at 100/100', () => {
    const page = makePage();
    const robots: RobotsAnalysisResult = {
      robotsTxtUrl: 'https://example.com/robots.txt',
      available: true,
      httpStatus: 200,
      crawlAllowedForRoot: true,
      sitemapUrls: ['https://example.com/sitemap.xml'],
      crawlDelaySeconds: null,
      warnings: [],
      isAllowed: () => true,
    };
    const sitemap = {
      url: 'https://example.com/sitemap.xml',
      available: true,
      httpStatus: 200,
      type: 'urlset' as const,
      entryCount: 5,
      warnings: [],
    };

    const seo = analyzeSeo([page]);
    const perf = analyzePerformance([page]);
    const a11y = analyzeAccessibility([page]);
    const tech = analyzeTechnicalHealth([page], robots, sitemap, []);

    const scores = calculateDeterministicScores([
      ...seo.evaluations,
      ...perf.evaluations,
      ...a11y.evaluations,
      ...tech.evaluations,
    ]);

    expect(scores.overallScore).toBe(100);
    expect(scores.categoryScores).toEqual({
      seo: 100,
      performance: 100,
      accessibility: 100,
      technicalHealth: 100,
    });
    expect(scores.rulesMeasured).toBeGreaterThan(15);
  });

  it('detects SEO, accessibility, performance, and technical issues accurately', () => {
    const badPage = makePage({
      isHttps: false,
      responseTimeMs: 3100,
      pageSizeBytes: 700 * 1024,
      headers: {},
      html: `<html>
        <head>
          <link rel="canonical" href="not-a-valid-url::" />
          <link rel="canonical" href="https://other.example.com" />
          <meta name="robots" content="noindex" />
          <script type="application/ld+json">{bad json</script>
        </head>
        <body>
          <img src="/a.png" />
          <input id="dup" type="text" />
          <input id="dup" type="text" />
          <button></button>
        </body>
      </html>`,
    });

    const robots: RobotsAnalysisResult = {
      robotsTxtUrl: 'https://example.com/robots.txt',
      available: false,
      httpStatus: 404,
      crawlAllowedForRoot: true,
      sitemapUrls: [],
      crawlDelaySeconds: null,
      warnings: [],
      isAllowed: () => true,
    };
    const sitemap = {
      url: 'https://example.com/sitemap.xml',
      available: false,
      httpStatus: 404,
      type: 'none' as const,
      entryCount: null,
      warnings: [],
    };

    const seoCodes = analyzeSeo([badPage]).findings.map((f) => f.code);
    expect(seoCodes).toContain('SEO_TITLE_MISSING');
    expect(seoCodes).toContain('SEO_META_DESCRIPTION_MISSING');
    expect(seoCodes).toContain('SEO_H1_MISSING');
    expect(seoCodes).toContain('SEO_CANONICAL_INVALID');
    expect(seoCodes).toContain('SEO_NOINDEX_DETECTED');

    const perfCodes = analyzePerformance([badPage]).findings.map((f) => f.code);
    expect(perfCodes).toContain('PERF_SLOW_RESPONSE');
    expect(perfCodes).toContain('PERF_LARGE_HTML');
    expect(perfCodes).toContain('PERF_COMPRESSION_MISSING');
    expect(classifyResponseTime(3100)).toBe('Slow');

    const a11yCodes = analyzeAccessibility([badPage]).findings.map((f) => f.code);
    expect(a11yCodes).toContain('A11Y_DOCUMENT_LANGUAGE_MISSING');
    expect(a11yCodes).toContain('A11Y_IMAGE_ALT_MISSING');
    expect(a11yCodes).toContain('A11Y_FORM_LABEL_MISSING');
    expect(a11yCodes).toContain('A11Y_BUTTON_NAME_MISSING');
    expect(a11yCodes).toContain('A11Y_DUPLICATE_ID');

    const techCodes = analyzeTechnicalHealth([badPage], robots, sitemap, [
      { url: 'https://example.com/missing', statusCode: 404 },
    ]).findings.map((f) => f.code);
    expect(techCodes).toContain('TECH_HTTPS_MISSING');
    expect(techCodes).toContain('TECH_SITEMAP_MISSING');
    expect(techCodes).toContain('TECH_VIEWPORT_MISSING');
    expect(techCodes).toContain('TECH_STRUCTURED_DATA_INVALID');
    expect(techCodes).toContain('TECH_BROKEN_INTERNAL_LINK');
  });

  it('discovers at most 5 same-origin internal links, deduplicates, and honors exclusions', () => {
    const html = `
      <a href="/about">About</a>
      <a href="/about/">About Dup</a>
      <a href="/contact#form">Contact</a>
      <a href="/pricing">Pricing</a>
      <a href="/services">Services</a>
      <a href="/blog">Blog</a>
      <a href="/extra-page">Extra</a>
      <a href="/login">Login</a>
      <a href="/logout">Logout</a>
      <a href="/report.pdf">PDF</a>
      <a href="https://external.example.org/page">External</a>
      <a href="mailto:test@example.com">Mail</a>
    `;

    const result = discoverInternalLinks(html, 'https://example.com', {
      maxAdditionalPages: 5,
    });
    expect(result.selectedUrls).toHaveLength(5);
    expect(result.selectedUrls).not.toContain('https://external.example.org/page');
    expect(result.selectedUrls).not.toContain('https://example.com/login');
    expect(result.selectedUrls).not.toContain('https://example.com/report.pdf');
    expect(new Set(result.selectedUrls).size).toBe(5);
  });

  it('parses valid sitemaps, rejects invalid XML, and extracts JSON-LD @graph types', () => {
    const valid = parseSitemapXml(
      '<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://example.com/</loc></url></urlset>',
    );
    expect(valid.type).toBe('urlset');
    expect(valid.entryCount).toBe(1);

    const invalid = parseSitemapXml('<urlset><unclosed>');
    expect(invalid.type).toBe('none');
    expect(invalid.warnings.length).toBeGreaterThan(0);

    const sd = extractStructuredData(
      '<script type="application/ld+json">{"@graph":[{"@type":"Organization"},{"@type":"WebSite"}]}</script>',
    );
    expect(sd.hasJsonLd).toBe(true);
    expect(sd.hasErrors).toBe(false);
    expect(sd.schemaTypes).toEqual(expect.arrayContaining(['Organization', 'WebSite']));
  });
});
