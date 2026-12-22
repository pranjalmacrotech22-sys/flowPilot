import * as cheerio from 'cheerio';
import { AUDIT_RULES } from '../../../constants/audit-rules';
import type {
  AnalyzerResult,
  AuditFinding,
  FetchedPageData,
  RuleEvaluation,
} from '../../../types/audit.types';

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

export function analyzeAccessibility(pages: FetchedPageData[]): AnalyzerResult {
  const findings: AuditFinding[] = [];
  const evaluations: RuleEvaluation[] = [];

  if (pages.length === 0) {
    return { findings, evaluations };
  }

  let totalImages = 0;
  let missingAltImages = 0;
  let missingLangPages = 0;
  let unlabeledInputs = 0;
  let unnamedButtons = 0;
  let unnamedLinks = 0;
  let duplicateIdCount = 0;

  let firstAltUrl: string | null = null;
  let firstLangUrl: string | null = null;
  let firstFormUrl: string | null = null;
  let firstButtonUrl: string | null = null;
  let firstLinkUrl: string | null = null;
  let firstDupIdUrl: string | null = null;

  for (const page of pages) {
    const $ = cheerio.load(page.html);

    const lang = ($('html').attr('lang') ?? '').trim();
    if (!lang) {
      missingLangPages += 1;
      firstLangUrl ??= page.finalUrl;
    }

    $('img').each((_i, el) => {
      totalImages += 1;
      // Only missing alt attribute is flagged; alt="" is valid for decorative images
      if ($(el).attr('alt') === undefined) {
        missingAltImages += 1;
        firstAltUrl ??= page.finalUrl;
      }
    });

    $('input, select, textarea').each((_i, el) => {
      const type = ($(el).attr('type') ?? '').toLowerCase();
      if (type === 'hidden' || type === 'submit' || type === 'button' || type === 'reset') {
        return;
      }
      const id = $(el).attr('id');
      const hasForLabel = id ? $(`label[for="${id}"]`).length > 0 : false;
      const wrappedInLabel = $(el).closest('label').length > 0;
      const hasAria =
        Boolean($(el).attr('aria-label')) || Boolean($(el).attr('aria-labelledby'));
      if (!hasForLabel && !wrappedInLabel && !hasAria) {
        unlabeledInputs += 1;
        firstFormUrl ??= page.finalUrl;
      }
    });

    $('button').each((_i, el) => {
      const text = $(el).text().trim();
      const hasAria =
        Boolean($(el).attr('aria-label')) || Boolean($(el).attr('aria-labelledby'));
      if (!text && !hasAria) {
        unnamedButtons += 1;
        firstButtonUrl ??= page.finalUrl;
      }
    });

    $('a[href]').each((_i, el) => {
      const text = $(el).text().trim();
      const hasAria =
        Boolean($(el).attr('aria-label')) || Boolean($(el).attr('aria-labelledby'));
      const imgAlt = ($(el).find('img').attr('alt') ?? '').trim();
      if (!text && !hasAria && !imgAlt) {
        unnamedLinks += 1;
        firstLinkUrl ??= page.finalUrl;
      }
    });

    const idCounts = new Map<string, number>();
    $('[id]').each((_i, el) => {
      const id = ($(el).attr('id') ?? '').trim();
      if (!id) return;
      idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
    });
    const dups = Array.from(idCounts.values()).filter((c) => c > 1).length;
    if (dups > 0) {
      duplicateIdCount += dups;
      firstDupIdUrl ??= page.finalUrl;
    }
  }

  evaluations.push(
    evalRule('A11Y_DOCUMENT_LANGUAGE_MISSING', missingLangPages === 0 ? 'pass' : 'fail'),
  );
  if (missingLangPages > 0) {
    findings.push(
      makeFinding('A11Y_DOCUMENT_LANGUAGE_MISSING', firstLangUrl, `${missingLangPages} of ${pages.length} page(s) missing <html lang>`),
    );
  }

  if (totalImages > 0) {
    evaluations.push(
      evalRule('A11Y_IMAGE_ALT_MISSING', missingAltImages === 0 ? 'pass' : 'fail'),
    );
    if (missingAltImages > 0) {
      findings.push(
        makeFinding('A11Y_IMAGE_ALT_MISSING', firstAltUrl, `${missingAltImages} of ${totalImages} <img> element(s) missing alt attribute`),
      );
    }
  }

  evaluations.push(
    evalRule('A11Y_FORM_LABEL_MISSING', unlabeledInputs === 0 ? 'pass' : 'fail'),
  );
  if (unlabeledInputs > 0) {
    findings.push(
      makeFinding('A11Y_FORM_LABEL_MISSING', firstFormUrl, `${unlabeledInputs} form control(s) without associated label or aria-label`),
    );
  }

  evaluations.push(
    evalRule('A11Y_BUTTON_NAME_MISSING', unnamedButtons === 0 ? 'pass' : 'fail'),
  );
  if (unnamedButtons > 0) {
    findings.push(
      makeFinding('A11Y_BUTTON_NAME_MISSING', firstButtonUrl, `${unnamedButtons} button(s) without accessible text or aria-label`),
    );
  }

  evaluations.push(
    evalRule('A11Y_LINK_TEXT_MISSING', unnamedLinks === 0 ? 'pass' : 'partial'),
  );
  if (unnamedLinks > 0) {
    findings.push(
      makeFinding('A11Y_LINK_TEXT_MISSING', firstLinkUrl, `${unnamedLinks} link(s) without descriptive text or aria-label`),
    );
  }

  evaluations.push(evalRule('A11Y_DUPLICATE_ID', duplicateIdCount === 0 ? 'pass' : 'fail'));
  if (duplicateIdCount > 0) {
    findings.push(
      makeFinding('A11Y_DUPLICATE_ID', firstDupIdUrl, `${duplicateIdCount} duplicate HTML id value(s) detected`),
    );
  }

  return { findings, evaluations };
}
