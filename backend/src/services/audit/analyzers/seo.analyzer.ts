import * as cheerio from 'cheerio';
import { AUDIT_RULES, SEO_HEURISTICS } from '../../../constants/audit-rules';
import type {
  AnalyzerResult,
  AuditFinding,
  FetchedPageData,
  RuleEvaluation,
} from '../../../types/audit.types';

function headerValue(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string {
  const raw = headers[name.toLowerCase()];
  if (Array.isArray(raw)) return raw.join(', ');
  return typeof raw === 'string' ? raw : '';
}

function evalRule(code: string, outcome: RuleEvaluation['outcome']): RuleEvaluation {
  const rule = AUDIT_RULES[code]!;
  const earnedWeight =
    outcome === 'pass'
      ? rule.weight
      : outcome === 'partial'
        ? rule.weight * 0.5
        : 0;
  return {
    ruleCode: rule.code,
    category: rule.category,
    weight: rule.weight,
    outcome,
    earnedWeight,
  };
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

export function analyzeSeo(pages: FetchedPageData[]): AnalyzerResult {
  const findings: AuditFinding[] = [];
  const evaluations: RuleEvaluation[] = [];

  if (pages.length === 0) {
    return { findings, evaluations };
  }

  const titleCounts = new Map<string, number>();
  const descCounts = new Map<string, number>();

  let missingTitles = 0;
  let lengthTitles = 0;
  let missingDescs = 0;
  let lengthDescs = 0;
  let missingH1 = 0;
  let multipleH1 = 0;
  let missingCanonical = 0;
  let invalidCanonical = 0;
  let noindexCount = 0;
  let missingSocial = 0;
  let thinContent = 0;

  let firstTitleUrl: string | null = null;
  let firstDescUrl: string | null = null;
  let firstH1Url: string | null = null;
  let firstCanonicalUrl: string | null = null;
  let firstNoindexUrl: string | null = null;
  let firstThinUrl: string | null = null;

  for (const page of pages) {
    const $ = cheerio.load(page.html);
    const title = $('title').first().text().trim();

    if (!title) {
      missingTitles += 1;
      firstTitleUrl ??= page.finalUrl;
    } else {
      titleCounts.set(title, (titleCounts.get(title) ?? 0) + 1);
      if (title.length < SEO_HEURISTICS.TITLE_MIN || title.length > SEO_HEURISTICS.TITLE_MAX) {
        lengthTitles += 1;
      }
    }

    const metaDesc = ($('meta[name="description"]').first().attr('content') ?? '').trim();
    if (!metaDesc) {
      missingDescs += 1;
      firstDescUrl ??= page.finalUrl;
    } else {
      descCounts.set(metaDesc, (descCounts.get(metaDesc) ?? 0) + 1);
      if (
        metaDesc.length < SEO_HEURISTICS.META_DESC_MIN ||
        metaDesc.length > SEO_HEURISTICS.META_DESC_MAX
      ) {
        lengthDescs += 1;
      }
    }

    const h1Count = $('h1').filter((_i, el) => $(el).text().trim().length > 0).length;
    if (h1Count === 0) {
      missingH1 += 1;
      firstH1Url ??= page.finalUrl;
    } else if (h1Count > 1) {
      multipleH1 += 1;
    }

    const canonicalEls = $('link[rel="canonical"]');
    if (canonicalEls.length === 0) {
      missingCanonical += 1;
    } else if (canonicalEls.length > 1) {
      invalidCanonical += 1;
      firstCanonicalUrl ??= page.finalUrl;
    } else {
      const href = (canonicalEls.first().attr('href') ?? '').trim();
      try {
        const parsed = new URL(href, page.finalUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          invalidCanonical += 1;
          firstCanonicalUrl ??= page.finalUrl;
        }
      } catch {
        invalidCanonical += 1;
        firstCanonicalUrl ??= page.finalUrl;
      }
    }

    const robotsMeta = ($('meta[name="robots"]').first().attr('content') ?? '').toLowerCase();
    const xRobots = headerValue(page.headers, 'x-robots-tag').toLowerCase();
    if (robotsMeta.includes('noindex') || xRobots.includes('noindex')) {
      noindexCount += 1;
      firstNoindexUrl ??= page.finalUrl;
    }

    const hasOg =
      Boolean($('meta[property="og:title"]').attr('content')) &&
      Boolean($('meta[property="og:description"]').attr('content'));
    if (!hasOg) {
      missingSocial += 1;
    }

    $('script, style, noscript').remove();
    const words = $('body').text().trim().split(/\s+/).filter(Boolean);
    if (words.length < SEO_HEURISTICS.MIN_WORD_COUNT) {
      thinContent += 1;
      firstThinUrl ??= page.finalUrl;
    }
  }

  const dupTitles = Array.from(titleCounts.values()).filter((c) => c > 1).length;
  const dupDescs = Array.from(descCounts.values()).filter((c) => c > 1).length;

  evaluations.push(evalRule('SEO_TITLE_MISSING', missingTitles === 0 ? 'pass' : 'fail'));
  if (missingTitles > 0) {
    findings.push(
      makeFinding('SEO_TITLE_MISSING', firstTitleUrl, `${missingTitles} of ${pages.length} page(s) missing <title>`),
    );
  }

  evaluations.push(evalRule('SEO_TITLE_LENGTH', lengthTitles === 0 ? 'pass' : 'partial'));
  if (lengthTitles > 0) {
    findings.push(
      makeFinding('SEO_TITLE_LENGTH', pages[0]!.finalUrl, `${lengthTitles} page(s) outside 30–60 char heuristic`),
    );
  }

  if (pages.length > 1) {
    evaluations.push(evalRule('SEO_DUPLICATE_TITLE', dupTitles === 0 ? 'pass' : 'fail'));
    if (dupTitles > 0) {
      findings.push(
        makeFinding('SEO_DUPLICATE_TITLE', null, `${dupTitles} duplicated title value(s) across sampled pages`),
      );
    }

    evaluations.push(
      evalRule('SEO_DUPLICATE_META_DESCRIPTION', dupDescs === 0 ? 'pass' : 'fail'),
    );
    if (dupDescs > 0) {
      findings.push(
        makeFinding('SEO_DUPLICATE_META_DESCRIPTION', null, `${dupDescs} duplicated meta description(s)`),
      );
    }
  }

  evaluations.push(
    evalRule('SEO_META_DESCRIPTION_MISSING', missingDescs === 0 ? 'pass' : 'fail'),
  );
  if (missingDescs > 0) {
    findings.push(
      makeFinding('SEO_META_DESCRIPTION_MISSING', firstDescUrl, `${missingDescs} of ${pages.length} page(s) missing meta description`),
    );
  }

  evaluations.push(
    evalRule('SEO_META_DESCRIPTION_LENGTH', lengthDescs === 0 ? 'pass' : 'partial'),
  );
  if (lengthDescs > 0) {
    findings.push(
      makeFinding('SEO_META_DESCRIPTION_LENGTH', pages[0]!.finalUrl, `${lengthDescs} page(s) outside 70–160 char heuristic`),
    );
  }

  evaluations.push(evalRule('SEO_H1_MISSING', missingH1 === 0 ? 'pass' : 'fail'));
  if (missingH1 > 0) {
    findings.push(
      makeFinding('SEO_H1_MISSING', firstH1Url, `${missingH1} of ${pages.length} page(s) missing <h1>`),
    );
  }

  evaluations.push(evalRule('SEO_H1_MULTIPLE', multipleH1 === 0 ? 'pass' : 'partial'));
  if (multipleH1 > 0) {
    findings.push(
      makeFinding('SEO_H1_MULTIPLE', pages[0]!.finalUrl, `${multipleH1} page(s) have multiple <h1> tags`),
    );
  }

  evaluations.push(evalRule('SEO_CANONICAL_MISSING', missingCanonical === 0 ? 'pass' : 'partial'));
  if (missingCanonical > 0) {
    findings.push(
      makeFinding('SEO_CANONICAL_MISSING', pages[0]!.finalUrl, `${missingCanonical} page(s) lack canonical link`),
    );
  }

  if (invalidCanonical > 0) {
    evaluations.push(evalRule('SEO_CANONICAL_INVALID', 'fail'));
    findings.push(
      makeFinding('SEO_CANONICAL_INVALID', firstCanonicalUrl, `${invalidCanonical} page(s) have invalid/multiple canonical links`),
    );
  }

  if (noindexCount > 0) {
    evaluations.push(evalRule('SEO_NOINDEX_DETECTED', 'partial'));
    findings.push(
      makeFinding('SEO_NOINDEX_DETECTED', firstNoindexUrl, `${noindexCount} page(s) declare noindex`),
    );
  }

  evaluations.push(evalRule('SEO_SOCIAL_META_MISSING', missingSocial === 0 ? 'pass' : 'partial'));
  if (missingSocial > 0) {
    findings.push(
      makeFinding('SEO_SOCIAL_META_MISSING', pages[0]!.finalUrl, `${missingSocial} page(s) missing Open Graph tags`),
    );
  }

  evaluations.push(evalRule('SEO_THIN_CONTENT', thinContent === 0 ? 'pass' : 'partial'));
  if (thinContent > 0) {
    findings.push(
      makeFinding('SEO_THIN_CONTENT', firstThinUrl, `${thinContent} page(s) under ${SEO_HEURISTICS.MIN_WORD_COUNT} words in HTML`),
    );
  }

  return { findings, evaluations };
}
