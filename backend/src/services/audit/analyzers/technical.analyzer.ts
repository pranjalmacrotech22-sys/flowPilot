import * as cheerio from 'cheerio';
import { AUDIT_RULES } from '../../../constants/audit-rules';
import type {
  AnalyzerResult,
  AuditFinding,
  FetchedPageData,
  RobotsAnalysisResult,
  RuleEvaluation,
  SitemapAnalysisResult,
  StructuredDataAnalysis,
} from '../../../types/audit.types';

const SECURITY_HEADERS = [
  'strict-transport-security',
  'content-security-policy',
  'x-content-type-options',
  'referrer-policy',
  'x-frame-options',
] as const;

function evalRule(code: string, outcome: RuleEvaluation['outcome']): RuleEvaluation {
  const rule = AUDIT_RULES[code]!;
  return {
    ruleCode: rule.code,
    category: rule.category,
    weight: rule.weight,
    outcome,
    earnedWeight:
      outcome === 'pass' ? rule.weight : outcome === 'partial' ? rule.weight * 0.5 : 0,
  };
}

export function extractStructuredData(html: string): StructuredDataAnalysis {
  const $ = cheerio.load(html);
  const schemaTypes = new Set<string>();
  let hasJsonLd = false;
  let hasErrors = false;
  let errorNotes: string | null = null;

  $('script[type="application/ld+json"]').each((_i, el) => {
    hasJsonLd = true;
    const raw = ($(el).html() ?? '').trim();
    if (!raw || raw.length > 100_000) return;
    try {
      const parsed = JSON.parse(raw) as unknown;
      collectSchemaTypes(parsed, schemaTypes);
    } catch {
      hasErrors = true;
      errorNotes = 'Malformed JSON-LD script block detected.';
    }
  });

  const hasMicrodata = $('[itemscope][itemtype]').length > 0;
  return {
    hasJsonLd,
    hasMicrodata,
    schemaTypes: Array.from(schemaTypes).slice(0, 15),
    hasErrors,
    errorNotes,
  };
}

function collectSchemaTypes(node: unknown, out: Set<string>): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) collectSchemaTypes(item, out);
    return;
  }
  const obj = node as Record<string, unknown>;
  if (typeof obj['@type'] === 'string') {
    out.add(obj['@type']);
  } else if (Array.isArray(obj['@type'])) {
    for (const t of obj['@type']) {
      if (typeof t === 'string') out.add(t);
    }
  }
  if (Array.isArray(obj['@graph'])) {
    collectSchemaTypes(obj['@graph'], out);
  }
}

function makeFinding(
  code: string,
  affectedPageUrl: string | null,
  evidence: string | null,
): AuditFinding {
  const rule = AUDIT_RULES[code]!;
  return {
    code: rule.code,
    category: rule.category,
    severity: rule.defaultSeverity,
    title: rule.title,
    description: rule.description,
    affectedPageUrl,
    evidence,
    recommendedAction: rule.recommendedAction,
  };
}

export function analyzeTechnicalHealth(
  pages: FetchedPageData[],
  robots: RobotsAnalysisResult,
  sitemap: SitemapAnalysisResult,
  brokenLinks: Array<{ url: string; statusCode: number | null }>,
): AnalyzerResult {
  const findings: AuditFinding[] = [];
  const evaluations: RuleEvaluation[] = [];

  if (pages.length === 0) {
    return { findings, evaluations };
  }

  const nonHttpsPages = pages.filter((p) => !p.isHttps);
  evaluations.push(evalRule('TECH_HTTPS_MISSING', nonHttpsPages.length === 0 ? 'pass' : 'fail'));
  if (nonHttpsPages.length > 0) {
    findings.push(
      makeFinding('TECH_HTTPS_MISSING', nonHttpsPages[0]!.finalUrl, `${nonHttpsPages.length} of ${pages.length} page(s) served over HTTP`),
    );
  }

  evaluations.push(evalRule('TECH_ROBOTS_UNAVAILABLE', robots.available ? 'pass' : 'partial'));
  if (!robots.available) {
    findings.push(
      makeFinding('TECH_ROBOTS_UNAVAILABLE', robots.robotsTxtUrl, robots.warnings[0] ?? 'robots.txt unavailable'),
    );
  }

  evaluations.push(evalRule('TECH_SITEMAP_MISSING', sitemap.available ? 'pass' : 'fail'));
  if (!sitemap.available) {
    findings.push(
      makeFinding('TECH_SITEMAP_MISSING', sitemap.url, sitemap.warnings[0] ?? 'sitemap.xml not found'),
    );
  }

  let missingViewport = 0;
  let invalidStructuredData = 0;
  for (const page of pages) {
    const $ = cheerio.load(page.html);
    if ($('meta[name="viewport"]').length === 0) {
      missingViewport += 1;
    }
    const sd = extractStructuredData(page.html);
    if (sd.hasErrors) {
      invalidStructuredData += 1;
    }
  }

  evaluations.push(evalRule('TECH_VIEWPORT_MISSING', missingViewport === 0 ? 'pass' : 'fail'));
  if (missingViewport > 0) {
    findings.push(
      makeFinding('TECH_VIEWPORT_MISSING', pages[0]!.finalUrl, `${missingViewport} page(s) missing meta viewport tag`),
    );
  }

  if (invalidStructuredData > 0) {
    evaluations.push(evalRule('TECH_STRUCTURED_DATA_INVALID', 'fail'));
    findings.push(
      makeFinding('TECH_STRUCTURED_DATA_INVALID', pages[0]!.finalUrl, `${invalidStructuredData} page(s) contain malformed JSON-LD`),
    );
  }

  if (brokenLinks.length > 0) {
    evaluations.push(evalRule('TECH_BROKEN_INTERNAL_LINK', 'fail'));
    findings.push(
      makeFinding('TECH_BROKEN_INTERNAL_LINK', brokenLinks[0]!.url, `${brokenLinks.length} sampled internal link(s) failed (e.g. HTTP ${brokenLinks[0]!.statusCode ?? 'error'})`),
    );
  } else {
    evaluations.push(evalRule('TECH_BROKEN_INTERNAL_LINK', 'pass'));
  }

  const rootHeaders = pages[0]!.headers;
  const missingHeaders = SECURITY_HEADERS.filter((name) => {
    const val = rootHeaders[name];
    return !val || (Array.isArray(val) && val.length === 0);
  });
  evaluations.push(
    evalRule(
      'TECH_SECURITY_HEADERS_MISSING',
      missingHeaders.length === 0 ? 'pass' : missingHeaders.length <= 2 ? 'partial' : 'fail',
    ),
  );
  if (missingHeaders.length > 0) {
    findings.push(
      makeFinding('TECH_SECURITY_HEADERS_MISSING', pages[0]!.finalUrl, `Not observed: ${missingHeaders.join(', ')}`),
    );
  }

  return { findings, evaluations };
}
