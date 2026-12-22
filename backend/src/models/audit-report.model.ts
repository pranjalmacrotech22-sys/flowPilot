import { Schema, model, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  AUDIT_LIMITS,
  ISSUE_CATEGORIES,
  ISSUE_SEVERITIES,
  type IssueCategory,
  type IssueSeverity,
} from '../constants/domain';

export interface ICategoryScores {
  seo: number;
  performance: number;
  accessibility: number;
  technicalHealth: number;
}

export interface IHeadingStructure {
  h1Count: number;
  h2Count: number;
  h3Count: number;
  h1Texts: string[];
  hasMultipleH1: boolean;
  skippedHeadingLevels: boolean;
}

export interface IInternalLinkSummary {
  totalInternalLinks: number;
  uniqueInternalLinks: number;
  brokenInternalLinks: number;
}

export interface IStructuredDataFindings {
  hasJsonLd: boolean;
  schemaTypes: string[];
  hasErrors: boolean;
}

export interface IAuditedPage {
  url: string;
  httpStatusCode: number;
  isHttps: boolean;
  responseTimeMs: number;
  pageSizeBytes: number;
  title: string | null;
  metaDescription: string | null;
  headings: IHeadingStructure;
  imageCount: number;
  missingAltCount: number;
  internalLinks: IInternalLinkSummary;
  structuredData: IStructuredDataFindings;
}

export interface IAuditIssue {
  code: string;
  category: IssueCategory;
  severity: IssueSeverity;
  title: string;
  description: string;
  affectedPageUrl: string | null;
  evidence: string | null;
  recommendedAction: string;
}

export interface ICrawlFileFinding {
  present: boolean;
  statusCode: number | null;
  url: string | null;
  notes: string | null;
}

export interface IAuditReportSummary {
  totalPagesAudited: number;
  totalIssues: number;
  criticalIssues: number;
  highIssues: number;
  mediumIssues: number;
  lowIssues: number;
  infoIssues: number;
  robotsTxt: ICrawlFileFinding;
  sitemapXml: ICrawlFileFinding;
}

export interface IAuditCoverage {
  pagesAttempted: number;
  pagesSucceeded: number;
  pagesFailed: number;
  rulesMeasured: number;
}

export interface IAuditReport {
  auditRunId: Types.ObjectId;
  websiteId: Types.ObjectId;
  userId: Types.ObjectId;
  auditedUrl?: string | null;
  schemaVersion: string;
  scoringVersion: string;
  overallScore: number;
  categoryScores: ICategoryScores;
  coverage?: IAuditCoverage;
  summary: IAuditReportSummary;
  pages: IAuditedPage[];
  issues: IAuditIssue[];
  limitations?: string[];
  createdAt: Date;
  updatedAt: Date;
}

export type AuditReportDocument = HydratedDocument<IAuditReport>;

const scoreField = {
  type: Number,
  required: true,
  min: AUDIT_LIMITS.MIN_SCORE,
  max: AUDIT_LIMITS.MAX_SCORE,
};

const categoryScoresSchema = new Schema<ICategoryScores>(
  {
    seo: scoreField,
    performance: scoreField,
    accessibility: scoreField,
    technicalHealth: scoreField,
  },
  { _id: false },
);

const headingStructureSchema = new Schema<IHeadingStructure>(
  {
    h1Count: { type: Number, required: true, min: 0, default: 0 },
    h2Count: { type: Number, required: true, min: 0, default: 0 },
    h3Count: { type: Number, required: true, min: 0, default: 0 },
    h1Texts: { type: [String], default: [] },
    hasMultipleH1: { type: Boolean, required: true, default: false },
    skippedHeadingLevels: { type: Boolean, required: true, default: false },
  },
  { _id: false },
);

const internalLinkSummarySchema = new Schema<IInternalLinkSummary>(
  {
    totalInternalLinks: { type: Number, required: true, min: 0, default: 0 },
    uniqueInternalLinks: { type: Number, required: true, min: 0, default: 0 },
    brokenInternalLinks: { type: Number, required: true, min: 0, default: 0 },
  },
  { _id: false },
);

const structuredDataFindingsSchema = new Schema<IStructuredDataFindings>(
  {
    hasJsonLd: { type: Boolean, required: true, default: false },
    schemaTypes: { type: [String], default: [] },
    hasErrors: { type: Boolean, required: true, default: false },
  },
  { _id: false },
);

const auditedPageSchema = new Schema<IAuditedPage>(
  {
    url: { type: String, required: true, trim: true, maxlength: 2048 },
    httpStatusCode: { type: Number, required: true, min: 100, max: 599 },
    isHttps: { type: Boolean, required: true },
    responseTimeMs: { type: Number, required: true, min: 0 },
    pageSizeBytes: { type: Number, required: true, min: 0 },
    title: { type: String, trim: true, maxlength: 300, default: null },
    metaDescription: { type: String, trim: true, maxlength: 500, default: null },
    headings: { type: headingStructureSchema, required: true },
    imageCount: { type: Number, required: true, min: 0, default: 0 },
    missingAltCount: { type: Number, required: true, min: 0, default: 0 },
    internalLinks: { type: internalLinkSummarySchema, required: true },
    structuredData: { type: structuredDataFindingsSchema, required: true },
  },
  { _id: false },
);

const auditIssueSchema = new Schema<IAuditIssue>(
  {
    code: { type: String, required: true, trim: true, maxlength: 100 },
    category: { type: String, enum: ISSUE_CATEGORIES, required: true },
    severity: { type: String, enum: ISSUE_SEVERITIES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, required: true, trim: true, maxlength: 1000 },
    affectedPageUrl: { type: String, trim: true, maxlength: 2048, default: null },
    evidence: { type: String, trim: true, maxlength: 500, default: null },
    recommendedAction: { type: String, required: true, trim: true, maxlength: 1000 },
  },
  { _id: false },
);

const crawlFileFindingSchema = new Schema<ICrawlFileFinding>(
  {
    present: { type: Boolean, required: true, default: false },
    statusCode: { type: Number, min: 100, max: 599, default: null },
    url: { type: String, trim: true, maxlength: 2048, default: null },
    notes: { type: String, trim: true, maxlength: 500, default: null },
  },
  { _id: false },
);

const auditReportSummarySchema = new Schema<IAuditReportSummary>(
  {
    totalPagesAudited: {
      type: Number,
      required: true,
      min: 0,
      max: AUDIT_LIMITS.MAX_TOTAL_PAGES,
    },
    totalIssues: { type: Number, required: true, min: 0, default: 0 },
    criticalIssues: { type: Number, required: true, min: 0, default: 0 },
    highIssues: { type: Number, required: true, min: 0, default: 0 },
    mediumIssues: { type: Number, required: true, min: 0, default: 0 },
    lowIssues: { type: Number, required: true, min: 0, default: 0 },
    infoIssues: { type: Number, required: true, min: 0, default: 0 },
    robotsTxt: { type: crawlFileFindingSchema, required: true },
    sitemapXml: { type: crawlFileFindingSchema, required: true },
  },
  { _id: false },
);

const auditReportSchema = new Schema<IAuditReport>(
  {
    auditRunId: {
      type: Schema.Types.ObjectId,
      ref: 'AuditRun',
      required: true,
    },
    websiteId: {
      type: Schema.Types.ObjectId,
      ref: 'Website',
      required: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    auditedUrl: {
      type: String,
      trim: true,
      maxlength: 2048,
      default: null,
    },
    schemaVersion: {
      type: String,
      required: true,
      default: '1.0.0',
      trim: true,
    },
    scoringVersion: {
      type: String,
      required: true,
      default: '1.0.0',
      trim: true,
    },
    overallScore: scoreField,
    categoryScores: {
      type: categoryScoresSchema,
      required: true,
    },
    coverage: {
      type: new Schema<IAuditCoverage>(
        {
          pagesAttempted: { type: Number, min: 0, default: 0 },
          pagesSucceeded: { type: Number, min: 0, default: 0 },
          pagesFailed: { type: Number, min: 0, default: 0 },
          rulesMeasured: { type: Number, min: 0, default: 0 },
        },
        { _id: false },
      ),
      default: undefined,
    },
    summary: {
      type: auditReportSummarySchema,
      required: true,
    },
    limitations: {
      type: [String],
      default: undefined,
    },
    pages: {
      type: [auditedPageSchema],
      default: [],
      validate: {
        validator: (pages: IAuditedPage[]) =>
          pages.length <= AUDIT_LIMITS.MAX_TOTAL_PAGES,
        message: `Audit report supports homepage plus at most ${AUDIT_LIMITS.MAX_INTERNAL_PAGES} internal pages`,
      },
    },
    issues: {
      type: [auditIssueSchema],
      default: [],
      validate: {
        validator: (issues: IAuditIssue[]) => {
          const codes = issues.map((issue) => issue.code);
          return new Set(codes).size === codes.length;
        },
        message: 'Issue codes within an audit report must be unique',
      },
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Exactly one report per logical AuditRun
auditReportSchema.index({ auditRunId: 1 }, { unique: true });

// Historical audit report trends per website (ownership-scoped)
auditReportSchema.index({ userId: 1, websiteId: 1, createdAt: -1 });

export const AuditReport: Model<IAuditReport> = model<IAuditReport>(
  'AuditReport',
  auditReportSchema,
);
