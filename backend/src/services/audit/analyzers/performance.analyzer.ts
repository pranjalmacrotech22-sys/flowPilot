import { AUDIT_RULES, PERF_HEURISTICS } from '../../../constants/audit-rules';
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
  severity?: AuditFinding['severity'],
): AuditFinding {
  const rule = AUDIT_RULES[code]!;
  return {
    code: rule.code,
    category: rule.category,
    severity: severity ?? rule.defaultSeverity,
    title: rule.title,
    description: rule.description,
    affectedPageUrl,
    evidence,
    recommendedAction: rule.recommendedAction,
  };
}

export function classifyResponseTime(ms: number): string {
  if (ms < PERF_HEURISTICS.FAST_MS) return 'Fast';
  if (ms <= PERF_HEURISTICS.ACCEPTABLE_MS) return 'Acceptable';
  if (ms <= PERF_HEURISTICS.NEEDS_IMPROVEMENT_MS) return 'Needs improvement';
  return 'Slow';
}

export function analyzePerformance(pages: FetchedPageData[]): AnalyzerResult {
  const findings: AuditFinding[] = [];
  const evaluations: RuleEvaluation[] = [];

  if (pages.length === 0) {
    return { findings, evaluations };
  }

  const avgMs = Math.round(
    pages.reduce((sum, page) => sum + page.responseTimeMs, 0) / pages.length,
  );
  const slowest = pages.reduce((max, page) =>
    page.responseTimeMs > max.responseTimeMs ? page : max,
  );

  if (avgMs <= PERF_HEURISTICS.ACCEPTABLE_MS) {
    evaluations.push(evalRule('PERF_SLOW_RESPONSE', 'pass'));
  } else if (avgMs <= PERF_HEURISTICS.NEEDS_IMPROVEMENT_MS) {
    evaluations.push(evalRule('PERF_SLOW_RESPONSE', 'partial'));
    findings.push(
      makeFinding(
        'PERF_SLOW_RESPONSE',
        slowest.finalUrl,
        `Average response ${avgMs}ms (${classifyResponseTime(avgMs)}); slowest ${slowest.responseTimeMs}ms`,
      ),
    );
  } else {
    evaluations.push(evalRule('PERF_SLOW_RESPONSE', 'fail'));
    findings.push(
      makeFinding(
        'PERF_SLOW_RESPONSE',
        slowest.finalUrl,
        `Average response ${avgMs}ms (${classifyResponseTime(avgMs)}); slowest ${slowest.responseTimeMs}ms`,
        'high',
      ),
    );
  }

  const largePages = pages.filter((p) => p.pageSizeBytes > PERF_HEURISTICS.LARGE_HTML_BYTES);
  evaluations.push(evalRule('PERF_LARGE_HTML', largePages.length === 0 ? 'pass' : 'fail'));
  if (largePages.length > 0) {
    const largest = largePages[0]!;
    findings.push(
      makeFinding(
        'PERF_LARGE_HTML',
        largest.finalUrl,
        `${largePages.length} page(s) exceeded 512 KB HTML (largest: ${Math.round(largePages[0]!.pageSizeBytes / 1024)} KB)`,
      ),
    );
  }

  const compressedCount = pages.filter((p) => {
    const enc = headerValue(p.headers, 'content-encoding').toLowerCase();
    return enc.includes('gzip') || enc.includes('br') || enc.includes('deflate');
  }).length;
  evaluations.push(
    evalRule('PERF_COMPRESSION_MISSING', compressedCount > 0 ? 'pass' : 'partial'),
  );
  if (compressedCount === 0) {
    findings.push(
      makeFinding(
        'PERF_COMPRESSION_MISSING',
        pages[0]!.finalUrl,
        'No gzip, deflate, or br content-encoding header observed.',
      ),
    );
  }

  const cachedCount = pages.filter(
    (p) => headerValue(p.headers, 'cache-control').trim().length > 0,
  ).length;
  evaluations.push(
    evalRule('PERF_CACHE_HEADER_MISSING', cachedCount > 0 ? 'pass' : 'partial'),
  );
  if (cachedCount === 0) {
    findings.push(
      makeFinding(
        'PERF_CACHE_HEADER_MISSING',
        pages[0]!.finalUrl,
        'No Cache-Control header observed on sampled HTML responses.',
      ),
    );
  }

  return { findings, evaluations };
}
