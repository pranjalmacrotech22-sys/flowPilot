import type { IssueCategory, IssueSeverity } from './domain';

export const CRAWL_DEFAULTS = {
  MAX_TOTAL_PAGES: 6, // homepage + up to 5 internal pages
  MAX_INTERNAL_PAGES: 5,
  MAX_REDIRECTS: 5,
  REQUEST_TIMEOUT_MS: 10_000,
  MAX_HTML_BYTES: 2 * 1024 * 1024, // 2 MB
  MAX_ROBOTS_BYTES: 512 * 1024, // 512 KB
  MAX_SITEMAP_BYTES: 2 * 1024 * 1024, // 2 MB
  MAX_CONCURRENCY: 2,
  MAX_AUDIT_DURATION_MS: 90_000,
  MAX_DISCOVERED_LINKS: 100,
  USER_AGENT: 'FlowPilotBot/1.0 (Website Health Monitoring)',
  USER_AGENT_TOKEN: 'FlowPilotBot',
} as const;

export const SCORING_VERSION = '1.0.0';
export const REPORT_SCHEMA_VERSION = '1.0.0';

export const CATEGORY_WEIGHTS: Readonly<Record<IssueCategory, number>> = {
  seo: 0.35,
  performance: 0.25,
  accessibility: 0.2,
  technical: 0.2,
} as const;

export const SEO_HEURISTICS = {
  TITLE_MIN: 30,
  TITLE_MAX: 60,
  META_DESC_MIN: 70,
  META_DESC_MAX: 160,
  MIN_WORD_COUNT: 50,
} as const;

export const PERF_HEURISTICS = {
  FAST_MS: 500,
  ACCEPTABLE_MS: 1000,
  NEEDS_IMPROVEMENT_MS: 2500,
  LARGE_HTML_BYTES: 512 * 1024,
} as const;

export interface AuditRuleDefinition {
  code: string;
  category: IssueCategory;
  defaultSeverity: IssueSeverity;
  title: string;
  description: string;
  recommendedAction: string;
  weight: number;
}

export const AUDIT_RULES: Readonly<Record<string, AuditRuleDefinition>> = {
  SEO_TITLE_MISSING: {
    code: 'SEO_TITLE_MISSING',
    category: 'seo',
    defaultSeverity: 'high',
    title: 'Missing or empty page title',
    description: 'One or more audited pages do not have a non-empty <title> element.',
    recommendedAction: 'Add a unique, descriptive <title> element (roughly 30–60 characters).',
    weight: 15,
  },
  SEO_TITLE_LENGTH: {
    code: 'SEO_TITLE_LENGTH',
    category: 'seo',
    defaultSeverity: 'low',
    title: 'Page title length outside heuristic range',
    description: 'Page title is shorter than 30 characters or longer than 60 characters.',
    recommendedAction: 'Consider tuning title length to roughly 30–60 characters for clarity in search results.',
    weight: 5,
  },
  SEO_DUPLICATE_TITLE: {
    code: 'SEO_DUPLICATE_TITLE',
    category: 'seo',
    defaultSeverity: 'medium',
    title: 'Duplicate page titles detected',
    description: 'Multiple audited pages share the exact same <title> value.',
    recommendedAction: 'Give each distinct page a unique title reflecting its topic.',
    weight: 8,
  },
  SEO_META_DESCRIPTION_MISSING: {
    code: 'SEO_META_DESCRIPTION_MISSING',
    category: 'seo',
    defaultSeverity: 'medium',
    title: 'Missing or empty meta description',
    description: 'Page lacks a meta description tag to summarize content for search snippets.',
    recommendedAction: 'Add a concise meta description (roughly 70–160 characters).',
    weight: 12,
  },
  SEO_META_DESCRIPTION_LENGTH: {
    code: 'SEO_META_DESCRIPTION_LENGTH',
    category: 'seo',
    defaultSeverity: 'low',
    title: 'Meta description length outside heuristic range',
    description: 'Meta description is shorter than 70 or longer than 160 characters.',
    recommendedAction: 'Adjust meta description length to roughly 70–160 characters.',
    weight: 4,
  },
  SEO_DUPLICATE_META_DESCRIPTION: {
    code: 'SEO_DUPLICATE_META_DESCRIPTION',
    category: 'seo',
    defaultSeverity: 'low',
    title: 'Duplicate meta descriptions detected',
    description: 'Multiple audited pages share the same meta description.',
    recommendedAction: 'Write unique meta descriptions summarizing each page.',
    weight: 5,
  },
  SEO_H1_MISSING: {
    code: 'SEO_H1_MISSING',
    category: 'seo',
    defaultSeverity: 'medium',
    title: 'Missing primary H1 heading',
    description: 'Page does not contain a non-empty <h1> heading.',
    recommendedAction: 'Add one clear <h1> heading describing the main content of the page.',
    weight: 10,
  },
  SEO_H1_MULTIPLE: {
    code: 'SEO_H1_MULTIPLE',
    category: 'seo',
    defaultSeverity: 'info',
    title: 'Multiple H1 headings found',
    description: 'Page contains more than one <h1> heading.',
    recommendedAction: 'Review heading hierarchy to confirm multiple <h1> tags are intentional.',
    weight: 3,
  },
  SEO_CANONICAL_MISSING: {
    code: 'SEO_CANONICAL_MISSING',
    category: 'seo',
    defaultSeverity: 'low',
    title: 'Missing canonical link tag',
    description: 'No <link rel="canonical"> tag was found in the HTML head.',
    recommendedAction: 'Add a self-referencing canonical URL to reduce duplicate indexing risk.',
    weight: 6,
  },
  SEO_CANONICAL_INVALID: {
    code: 'SEO_CANONICAL_INVALID',
    category: 'seo',
    defaultSeverity: 'medium',
    title: 'Invalid or conflicting canonical tag',
    description: 'Canonical URL is malformed or multiple canonical tags are declared.',
    recommendedAction: 'Provide a single absolute HTTP(S) canonical link per page.',
    weight: 8,
  },
  SEO_NOINDEX_DETECTED: {
    code: 'SEO_NOINDEX_DETECTED',
    category: 'seo',
    defaultSeverity: 'info',
    title: 'Page declares noindex directive',
    description: 'Meta robots or X-Robots-Tag instructs search engines not to index this page.',
    recommendedAction: 'Confirm this noindex directive is intentional for this public page.',
    weight: 4,
  },
  SEO_SOCIAL_META_MISSING: {
    code: 'SEO_SOCIAL_META_MISSING',
    category: 'seo',
    defaultSeverity: 'info',
    title: 'Incomplete Open Graph or Twitter card metadata',
    description: 'One or more optional social sharing meta tags (og:title, og:description, og:image) are missing.',
    recommendedAction: 'Add Open Graph tags for richer link previews when shared.',
    weight: 3,
  },
  SEO_THIN_CONTENT: {
    code: 'SEO_THIN_CONTENT',
    category: 'seo',
    defaultSeverity: 'low',
    title: 'Limited server-delivered text content',
    description: 'Extracted HTML body contains fewer than 50 words (may be JS-rendered).',
    recommendedAction: 'Ensure key content is available in server-delivered HTML where practical.',
    weight: 4,
  },
  PERF_SLOW_RESPONSE: {
    code: 'PERF_SLOW_RESPONSE',
    category: 'performance',
    defaultSeverity: 'medium',
    title: 'Slow HTTP response time',
    description: 'Measured server response exceeded FlowPilot network timing heuristics (1000ms).',
    recommendedAction: 'Review server latency, caching, and CDN configuration.',
    weight: 20,
  },
  PERF_LARGE_HTML: {
    code: 'PERF_LARGE_HTML',
    category: 'performance',
    defaultSeverity: 'medium',
    title: 'Large HTML document size',
    description: 'HTML document exceeded 512 KB before loading external assets.',
    recommendedAction: 'Trim inline scripts/styles or paginate oversized markup.',
    weight: 10,
  },
  PERF_COMPRESSION_MISSING: {
    code: 'PERF_COMPRESSION_MISSING',
    category: 'performance',
    defaultSeverity: 'low',
    title: 'HTTP compression header not observed',
    description: 'Response did not advertise gzip, deflate, or Brotli content-encoding.',
    recommendedAction: 'Enable Brotli or gzip compression at the server or CDN layer.',
    weight: 8,
  },
  PERF_CACHE_HEADER_MISSING: {
    code: 'PERF_CACHE_HEADER_MISSING',
    category: 'performance',
    defaultSeverity: 'info',
    title: 'Cache-Control header not present',
    description: 'No Cache-Control header was returned for this HTML document.',
    recommendedAction: 'Consider appropriate caching headers for cacheable public pages.',
    weight: 4,
  },
  A11Y_IMAGE_ALT_MISSING: {
    code: 'A11Y_IMAGE_ALT_MISSING',
    category: 'accessibility',
    defaultSeverity: 'medium',
    title: 'Images missing alt attribute',
    description: 'One or more <img> elements omit the alt attribute entirely.',
    recommendedAction: 'Add descriptive alt text for meaningful images or alt="" for decorative images.',
    weight: 15,
  },
  A11Y_DOCUMENT_LANGUAGE_MISSING: {
    code: 'A11Y_DOCUMENT_LANGUAGE_MISSING',
    category: 'accessibility',
    defaultSeverity: 'medium',
    title: 'Missing document language attribute',
    description: 'The <html> element does not declare a valid lang attribute.',
    recommendedAction: 'Add lang="en" (or the appropriate BCP 47 language tag) to <html>.',
    weight: 12,
  },
  A11Y_FORM_LABEL_MISSING: {
    code: 'A11Y_FORM_LABEL_MISSING',
    category: 'accessibility',
    defaultSeverity: 'medium',
    title: 'Form controls without associated labels',
    description: 'Input, select, or textarea controls lack a matching label or aria-label.',
    recommendedAction: 'Associate every interactive form control with a <label for> or aria-label.',
    weight: 10,
  },
  A11Y_BUTTON_NAME_MISSING: {
    code: 'A11Y_BUTTON_NAME_MISSING',
    category: 'accessibility',
    defaultSeverity: 'medium',
    title: 'Buttons without accessible names',
    description: 'One or more <button> elements contain no text, aria-label, or aria-labelledby.',
    recommendedAction: 'Provide visible button text or an explicit aria-label.',
    weight: 10,
  },
  A11Y_LINK_TEXT_MISSING: {
    code: 'A11Y_LINK_TEXT_MISSING',
    category: 'accessibility',
    defaultSeverity: 'low',
    title: 'Links without accessible text',
    description: 'One or more <a> elements have no text or aria-label.',
    recommendedAction: 'Add descriptive link text or an aria-label for icon-only links.',
    weight: 6,
  },
  A11Y_DUPLICATE_ID: {
    code: 'A11Y_DUPLICATE_ID',
    category: 'accessibility',
    defaultSeverity: 'low',
    title: 'Duplicate HTML id attributes detected',
    description: 'Multiple elements on the page share the same id attribute.',
    recommendedAction: 'Ensure all id attributes on a page are unique.',
    weight: 5,
  },
  TECH_HTTPS_MISSING: {
    code: 'TECH_HTTPS_MISSING',
    category: 'technical',
    defaultSeverity: 'high',
    title: 'Website not served over HTTPS',
    description: 'One or more audited pages were served over unencrypted HTTP.',
    recommendedAction: 'Enable TLS/HTTPS and redirect HTTP traffic to HTTPS.',
    weight: 18,
  },
  TECH_ROBOTS_UNAVAILABLE: {
    code: 'TECH_ROBOTS_UNAVAILABLE',
    category: 'technical',
    defaultSeverity: 'info',
    title: 'robots.txt not available',
    description: 'No accessible robots.txt file was found at the website origin.',
    recommendedAction: 'Publish a /robots.txt file to guide crawlers and reference your sitemap.',
    weight: 4,
  },
  TECH_SITEMAP_MISSING: {
    code: 'TECH_SITEMAP_MISSING',
    category: 'technical',
    defaultSeverity: 'low',
    title: 'sitemap.xml not found or unreachable',
    description: 'No valid XML sitemap was discovered via robots.txt or /sitemap.xml.',
    recommendedAction: 'Generate and publish an XML sitemap and reference it in robots.txt.',
    weight: 8,
  },
  TECH_VIEWPORT_MISSING: {
    code: 'TECH_VIEWPORT_MISSING',
    category: 'technical',
    defaultSeverity: 'medium',
    title: 'Missing mobile viewport meta tag',
    description: 'No <meta name="viewport"> element was found.',
    recommendedAction: 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.',
    weight: 10,
  },
  TECH_STRUCTURED_DATA_INVALID: {
    code: 'TECH_STRUCTURED_DATA_INVALID',
    category: 'technical',
    defaultSeverity: 'low',
    title: 'Malformed JSON-LD structured data',
    description: 'One or more <script type="application/ld+json"> blocks failed JSON parsing.',
    recommendedAction: 'Fix syntax errors inside JSON-LD structured data blocks.',
    weight: 6,
  },
  TECH_BROKEN_INTERNAL_LINK: {
    code: 'TECH_BROKEN_INTERNAL_LINK',
    category: 'technical',
    defaultSeverity: 'high',
    title: 'Broken sampled internal link',
    description: 'A sampled internal page returned an HTTP 4xx or 5xx error.',
    recommendedAction: 'Repair or remove broken internal links.',
    weight: 14,
  },
  TECH_SECURITY_HEADERS_MISSING: {
    code: 'TECH_SECURITY_HEADERS_MISSING',
    category: 'technical',
    defaultSeverity: 'info',
    title: 'Optional HTTP security headers absent',
    description: 'One or more common security headers (HSTS, CSP, X-Content-Type-Options, Referrer-Policy, X-Frame-Options) were not observed.',
    recommendedAction: 'Review whether adding applicable security headers fits your deployment.',
    weight: 4,
  },
} as const;

export const AUDIT_LIMITATIONS: readonly string[] = [
  'Maximum of 6 pages audited per run (homepage plus up to 5 sampled internal pages).',
  'Crawler analyzes server-delivered HTML only and does not execute client-side JavaScript.',
  'Static HTML accessibility checks do not replace keyboard, screen-reader, or full WCAG audits.',
  'Response timings reflect server-side HTTP measurements from the audit host, not browser rendering.',
  'Core Web Vitals (LCP, INP, CLS, FCP, TBT) and Lighthouse scores are not measured and are marked unavailable.',
] as const;
