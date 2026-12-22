import type { IssueCategory, IssueSeverity } from '../constants/domain';

export type RuleOutcome = 'pass' | 'partial' | 'fail' | 'not_applicable' | 'not_measured';

export interface RuleEvaluation {
  ruleCode: string;
  category: IssueCategory;
  weight: number;
  outcome: RuleOutcome;
  earnedWeight: number;
}

export interface AuditFinding {
  code: string;
  category: IssueCategory;
  severity: IssueSeverity;
  title: string;
  description: string;
  affectedPageUrl: string | null;
  evidence: string | null;
  recommendedAction: string;
}

export interface FetchedPageData {
  url: string;
  finalUrl: string;
  statusCode: number;
  isHttps: boolean;
  responseTimeMs: number;
  pageSizeBytes: number;
  redirectCount: number;
  headers: Record<string, string | string[] | undefined>;
  html: string;
}

export interface RobotsAnalysisResult {
  robotsTxtUrl: string;
  available: boolean;
  httpStatus: number | null;
  crawlAllowedForRoot: boolean;
  sitemapUrls: string[];
  crawlDelaySeconds: number | null;
  warnings: string[];
  isAllowed: (url: string) => boolean;
}

export interface SitemapAnalysisResult {
  url: string | null;
  available: boolean;
  httpStatus: number | null;
  type: 'urlset' | 'sitemapindex' | 'none';
  entryCount: number | null;
  warnings: string[];
}

export interface StructuredDataAnalysis {
  hasJsonLd: boolean;
  hasMicrodata: boolean;
  schemaTypes: string[];
  hasErrors: boolean;
  errorNotes: string | null;
}

export interface AnalyzerResult {
  findings: AuditFinding[];
  evaluations: RuleEvaluation[];
}

export interface AuditCoverage {
  pagesAttempted: number;
  pagesSucceeded: number;
  pagesFailed: number;
  rulesMeasured: number;
}

export interface AuditExecutionContext {
  signal?: AbortSignal;
  deadlineMs?: number;
  lockOwner?: string;
  lockVersion?: number;
  onProgress?: (stage: string) => void;
}

export interface AuditExecutionResult {
  auditRunId: string;
  status: 'completed' | 'failed';
  retryable: boolean;
  reportId?: string;
  overallScore?: number | null;
  errorCode?: string;
  errorMessage?: string;
  durationMs: number;
}
