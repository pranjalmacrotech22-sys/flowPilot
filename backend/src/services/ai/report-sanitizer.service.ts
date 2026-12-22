import crypto from 'node:crypto';
import { env } from '../../config/env';
import type { AuditReportDocument } from '../../models';
import type { SanitizedAuditInput } from '../../types/ai.types';

function truncate(value: string | null | undefined, max: number): string | null {
  if (!value) return null;
  const cleaned = value.replace(/[\r\n\t]+/g, ' ').trim();
  return cleaned.length > max ? `${cleaned.slice(0, max - 3)}...` : cleaned;
}

const SEVERITY_ORDER: Record<string, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

/**
 * Sanitizes and compacts a persisted AuditReport for AI analysis.
 * Never includes raw HTML, auth tokens, cookies, passwords, or private network details.
 */
export function sanitizeAuditReportForAI(report: AuditReportDocument): SanitizedAuditInput {
  const sortedIssues = [...report.issues].sort(
    (a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9),
  );

  const issues = sortedIssues.slice(0, 25).map((issue) => ({
    code: issue.code,
    category: issue.category,
    severity: issue.severity,
    title: truncate(issue.title, 160) ?? issue.code,
    evidence: truncate(issue.evidence, 240),
    affectedPageUrl: truncate(issue.affectedPageUrl, 240),
  }));

  const pageSummaries = report.pages.slice(0, 6).map((page) => ({
    url: truncate(page.url, 240) ?? page.url,
    statusCode: page.httpStatusCode,
    responseTimeMs: page.responseTimeMs,
    pageSizeKb: Math.round((page.pageSizeBytes / 1024) * 10) / 10,
    title: truncate(page.title, 120),
    metaDescriptionPresent: Boolean(page.metaDescription),
    h1Count: page.headings.h1Count,
    missingAltCount: page.missingAltCount,
    schemaTypes: page.structuredData.schemaTypes.slice(0, 5),
  }));

  const validIssueCodes = Array.from(new Set(report.issues.map((i) => i.code))).sort();
  const validPageUrls = Array.from(new Set(report.pages.map((p) => p.url))).sort();

  const corePayload = {
    auditedUrl: report.auditedUrl ?? validPageUrls[0] ?? 'unknown',
    overallScore: report.overallScore,
    categoryScores: report.categoryScores,
    pagesAudited: report.summary.totalPagesAudited,
    pageSummaries,
    robotsTxtPresent: report.summary.robotsTxt.present,
    sitemapXmlPresent: report.summary.sitemapXml.present,
    issues,
    limitations: (report.limitations ?? []).slice(0, 6),
    validIssueCodes,
    validPageUrls,
  };

  // Cap payload length if needed by trimming lower-priority issues
  while (
    JSON.stringify(corePayload).length > env.AI_MAX_INPUT_CHARS &&
    corePayload.issues.length > 5
  ) {
    corePayload.issues.pop();
  }

  const inputHash = crypto
    .createHash('sha256')
    .update(JSON.stringify(corePayload))
    .digest('hex');

  return {
    ...corePayload,
    inputHash,
  };
}
