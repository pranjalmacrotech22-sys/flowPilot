import {
  AUDIT_LIMITATIONS,
  CRAWL_DEFAULTS,
  REPORT_SCHEMA_VERSION,
  SCORING_VERSION,
} from '../../constants/audit-rules';
import { AuditReport, AuditRun, Website } from '../../models';
import type {
  AuditExecutionContext,
  AuditExecutionResult,
  FetchedPageData,
} from '../../types/audit.types';
import { isMongoDuplicateKeyError } from '../../utils/database';
import { AppError } from '../../utils/app-error';
import type { DnsLookupFn } from '../secure-http-client.service';
import { checkAuditExecutionEntitlement } from '../subscription-entitlement.service';
import { analyzeAccessibility } from './analyzers/accessibility.analyzer';
import { analyzePerformance } from './analyzers/performance.analyzer';
import { analyzeSeo } from './analyzers/seo.analyzer';
import { analyzeTechnicalHealth } from './analyzers/technical.analyzer';
import { fetchHtmlPage } from './crawler.service';
import { discoverInternalLinks } from './link-discovery.service';
import { buildAuditedPageSnapshot } from './page-analyzer.service';
import { analyzeRobotsTxt } from './robots.service';
import { calculateDeterministicScores } from './scoring.service';
import { analyzeSitemapXml } from './sitemap.service';

const RETRYABLE_ERROR_CODES = new Set([
  'WEBSITE_TIMEOUT',
  'WEBSITE_UNREACHABLE',
  'DNS_RESOLUTION_FAILED',
]);

async function fetchWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += limit) {
    const batch = items.slice(i, i + limit);
    const batchResults = await Promise.all(batch.map(worker));
    results.push(...batchResults);
  }
  return results;
}

export async function executeAudit(
  auditRunId: string,
  context: AuditExecutionContext = {},
  options?: { dnsLookup?: DnsLookupFn },
): Promise<AuditExecutionResult> {
  const startedAt = Date.now();
  const auditRun = await AuditRun.findById(auditRunId);

  if (!auditRun) {
    return {
      auditRunId,
      status: 'failed',
      retryable: false,
      errorCode: 'AUDIT_RUN_NOT_FOUND',
      errorMessage: 'Audit run record not found',
      durationMs: Date.now() - startedAt,
    };
  }

  // Idempotency: if a report already exists for this logical run, return completed
  const existingReport = await AuditReport.findOne({ auditRunId: auditRun._id }).lean();
  if (existingReport) {
    return {
      auditRunId,
      status: 'completed',
      retryable: false,
      reportId: existingReport._id.toString(),
      overallScore: existingReport.overallScore,
      durationMs: Date.now() - startedAt,
    };
  }

  const website = await Website.findOne({
    _id: auditRun.websiteId,
    userId: auditRun.userId,
    deletedAt: null,
  });

  if (!website) {
    await AuditRun.updateOne(
      { _id: auditRun._id },
      {
        $set: {
          status: 'cancelled',
          errorCode: 'WEBSITE_NOT_FOUND',
          errorMessage: 'Website was removed or is unavailable.',
          completedAt: new Date(),
        },
      },
    );
    return {
      auditRunId,
      status: 'failed',
      retryable: false,
      errorCode: 'WEBSITE_NOT_FOUND',
      errorMessage: 'Website was removed or is unavailable.',
      durationMs: Date.now() - startedAt,
    };
  }

  // Recheck user & subscription entitlements before executing
  const entitlement = await checkAuditExecutionEntitlement(auditRun.userId, website._id);
  if (!entitlement.allowed) {
    await AuditRun.updateOne(
      { _id: auditRun._id },
      {
        $set: {
          status: 'cancelled',
          errorCode: entitlement.reason?.toUpperCase() ?? 'NOT_ENTITLED',
          errorMessage: `Audit cancelled: ${entitlement.reason ?? 'not entitled'}`,
          completedAt: new Date(),
        },
      },
    );
    return {
      auditRunId,
      status: 'failed',
      retryable: false,
      errorCode: entitlement.reason?.toUpperCase() ?? 'NOT_ENTITLED',
      errorMessage: `Audit cancelled: ${entitlement.reason ?? 'not entitled'}`,
      durationMs: Date.now() - startedAt,
    };
  }

  // Mark running (respect lockVersion if caller owns a worker lock)
  const runFilter: Record<string, unknown> = { _id: auditRun._id };
  if (context.lockVersion !== undefined) {
    runFilter.lockVersion = context.lockVersion;
  }
  await AuditRun.updateOne(runFilter, {
    $set: {
      status: 'running',
      startedAt: new Date(),
      errorCode: null,
      errorMessage: null,
    },
  });

  try {
    context.onProgress?.('checking_robots');
    const targetUrl = website.finalUrl ?? website.normalizedUrl;
    const robots = await analyzeRobotsTxt(targetUrl, { dnsLookup: options?.dnsLookup });

    if (!robots.crawlAllowedForRoot) {
      throw new AppError(
        'Crawling disallowed by the website robots.txt directives.',
        400,
        'ROBOTS_DISALLOWED',
      );
    }

    context.onProgress?.('fetching_homepage');
    const homepage = await fetchHtmlPage(targetUrl, { dnsLookup: options?.dnsLookup });
    if (homepage.statusCode < 200 || homepage.statusCode >= 400) {
      throw new AppError(
        `Homepage returned HTTP ${homepage.statusCode}`,
        400,
        homepage.statusCode === 403 || homepage.statusCode === 429
          ? 'WEBSITE_BLOCKED'
          : 'WEBSITE_UNREACHABLE',
      );
    }

    const discovered = discoverInternalLinks(homepage.html, homepage.finalUrl, {
      maxAdditionalPages: CRAWL_DEFAULTS.MAX_INTERNAL_PAGES,
      isAllowed: robots.isAllowed,
    });

    context.onProgress?.('crawling_internal_pages');
    const fetchedPages: FetchedPageData[] = [homepage];
    const brokenLinks: Array<{ url: string; statusCode: number | null }> = [];
    let pagesFailed = 0;

    const internalResults = await fetchWithConcurrency(
      discovered.selectedUrls,
      CRAWL_DEFAULTS.MAX_CONCURRENCY,
      async (linkUrl) => {
        try {
          const page = await fetchHtmlPage(linkUrl, { dnsLookup: options?.dnsLookup });
          return { ok: true as const, page };
        } catch {
          return { ok: false as const, url: linkUrl };
        }
      },
    );

    for (const res of internalResults) {
      if (res.ok) {
        if (res.page.statusCode >= 400) {
          pagesFailed += 1;
          brokenLinks.push({ url: res.page.finalUrl, statusCode: res.page.statusCode });
        } else {
          fetchedPages.push(res.page);
        }
      } else {
        pagesFailed += 1;
        brokenLinks.push({ url: res.url, statusCode: null });
      }
    }

    context.onProgress?.('checking_sitemap');
    const sitemap = await analyzeSitemapXml(homepage.finalUrl, robots.sitemapUrls, {
      dnsLookup: options?.dnsLookup,
    });

    context.onProgress?.('analyzing');
    const seoResult = analyzeSeo(fetchedPages);
    const perfResult = analyzePerformance(fetchedPages);
    const a11yResult = analyzeAccessibility(fetchedPages);
    const techResult = analyzeTechnicalHealth(fetchedPages, robots, sitemap, brokenLinks);

    const allEvaluations = [
      ...seoResult.evaluations,
      ...perfResult.evaluations,
      ...a11yResult.evaluations,
      ...techResult.evaluations,
    ];
    const allFindings = [
      ...seoResult.findings,
      ...perfResult.findings,
      ...a11yResult.findings,
      ...techResult.findings,
    ];

    // Ensure unique issue codes as required by AuditReport schema
    const uniqueIssuesMap = new Map<string, (typeof allFindings)[number]>();
    for (const finding of allFindings) {
      if (!uniqueIssuesMap.has(finding.code)) {
        uniqueIssuesMap.set(finding.code, finding);
      }
    }
    const issues = Array.from(uniqueIssuesMap.values());

    const scores = calculateDeterministicScores(allEvaluations);
    const pageSnapshots = fetchedPages.map((page, index) =>
      buildAuditedPageSnapshot(page, {
        totalInternalLinks: index === 0 ? discovered.totalInternalLinks : 0,
        uniqueInternalLinks: index === 0 ? discovered.uniqueInternalLinks : 0,
        brokenInternalLinks: index === 0 ? brokenLinks.length : 0,
      }),
    );

    const severityCounts = {
      criticalIssues: issues.filter((i) => i.severity === 'critical').length,
      highIssues: issues.filter((i) => i.severity === 'high').length,
      mediumIssues: issues.filter((i) => i.severity === 'medium').length,
      lowIssues: issues.filter((i) => i.severity === 'low').length,
      infoIssues: issues.filter((i) => i.severity === 'info').length,
    };

    context.onProgress?.('saving_report');
    let reportDoc;
    try {
      reportDoc = await AuditReport.create({
        auditRunId: auditRun._id,
        websiteId: website._id,
        userId: auditRun.userId,
        auditedUrl: homepage.finalUrl,
        schemaVersion: REPORT_SCHEMA_VERSION,
        scoringVersion: SCORING_VERSION,
        overallScore: scores.overallScore,
        categoryScores: scores.categoryScores,
        coverage: {
          pagesAttempted: 1 + discovered.selectedUrls.length,
          pagesSucceeded: fetchedPages.length,
          pagesFailed,
          rulesMeasured: scores.rulesMeasured,
        },
        summary: {
          totalPagesAudited: pageSnapshots.length,
          totalIssues: issues.length,
          ...severityCounts,
          robotsTxt: {
            present: robots.available,
            statusCode: robots.httpStatus,
            url: robots.robotsTxtUrl,
            notes: robots.warnings[0] ?? null,
          },
          sitemapXml: {
            present: sitemap.available,
            statusCode: sitemap.httpStatus,
            url: sitemap.url,
            notes: sitemap.warnings[0] ?? null,
          },
        },
        pages: pageSnapshots,
        issues,
        limitations: [...AUDIT_LIMITATIONS],
      });
    } catch (error) {
      if (isMongoDuplicateKeyError(error)) {
        const dup = await AuditReport.findOne({ auditRunId: auditRun._id }).lean();
        if (dup) {
          return {
            auditRunId,
            status: 'completed',
            retryable: false,
            reportId: dup._id.toString(),
            overallScore: dup.overallScore,
            durationMs: Date.now() - startedAt,
          };
        }
      }
      throw error;
    }

    const completedAt = new Date();
    const durationMs = Date.now() - startedAt;

    await AuditRun.updateOne(runFilter, {
      $set: {
        status: 'completed',
        completedAt,
        durationMs,
        errorCode: null,
        errorMessage: null,
      },
    });

    // Update website summary only if this run is not stale compared to lastAuditAt
    await Website.updateOne(
      {
        _id: website._id,
        $or: [{ lastAuditAt: null }, { lastAuditAt: { $lte: completedAt } }],
      },
      {
        $set: {
          lastAuditAt: completedAt,
          lastAuditRunId: auditRun._id,
          latestOverallScore: scores.overallScore,
        },
      },
    );

    return {
      auditRunId,
      status: 'completed',
      retryable: false,
      reportId: reportDoc._id.toString(),
      overallScore: scores.overallScore,
      durationMs,
    };
  } catch (error) {
    const durationMs = Date.now() - startedAt;
    const errorCode =
      error instanceof AppError ? error.code : 'AUDIT_EXECUTION_ERROR';
    const errorMessage =
      error instanceof Error ? error.message.slice(0, 500) : 'Audit failed unexpectedly';
    const retryable = RETRYABLE_ERROR_CODES.has(errorCode);

    await AuditRun.updateOne(runFilter, {
      $set: {
        status: 'failed',
        errorCode,
        errorMessage,
        completedAt: new Date(),
        durationMs,
      },
    });

    return {
      auditRunId,
      status: 'failed',
      retryable,
      errorCode,
      errorMessage,
      durationMs,
    };
  }
}
