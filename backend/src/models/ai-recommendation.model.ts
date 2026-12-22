import { Schema, model, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  AI_RECOMMENDATION_CATEGORIES,
  AI_RECOMMENDATION_STATUSES,
  EFFORT_LEVELS,
  PRIORITY_LEVELS,
  type AIRecommendationCategory,
  type AIRecommendationStatus,
  type EffortLevel,
  type PriorityLevel,
} from '../constants/domain';

export interface IRecommendationItem {
  category: AIRecommendationCategory;
  priority: PriorityLevel;
  title: string;
  explanation: string;
  suggestedFix: string;
  expectedBenefit: string;
  effort: EffortLevel;
  relatedIssueCodes: string[];
}

export interface IAIUsageMetadata {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
}

export interface IAIRecommendation {
  auditReportId: Types.ObjectId;
  auditRunId: Types.ObjectId;
  websiteId: Types.ObjectId;
  userId: Types.ObjectId;
  provider: string;
  model: string;
  promptVersion: string;
  schemaVersion?: string;
  inputHash?: string | null;
  status: AIRecommendationStatus;
  summary: string | null;
  quickWins?: string[];
  recommendations: IRecommendationItem[];
  attemptCount: number;
  nextRetryAt?: Date | null;
  durationMs?: number | null;
  usageMetadata?: IAIUsageMetadata | null;
  errorCode?: string | null;
  errorMessage: string | null;
  generatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type AIRecommendationDocument = HydratedDocument<IAIRecommendation>;

const recommendationItemSchema = new Schema<IRecommendationItem>(
  {
    category: { type: String, enum: AI_RECOMMENDATION_CATEGORIES, required: true },
    priority: { type: String, enum: PRIORITY_LEVELS, required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    explanation: { type: String, required: true, trim: true, maxlength: 1500 },
    suggestedFix: { type: String, required: true, trim: true, maxlength: 1500 },
    expectedBenefit: { type: String, required: true, trim: true, maxlength: 800 },
    effort: { type: String, enum: EFFORT_LEVELS, required: true },
    relatedIssueCodes: { type: [String], default: [] },
  },
  { _id: false },
);

const aiRecommendationSchema = new Schema<IAIRecommendation>(
  {
    auditReportId: {
      type: Schema.Types.ObjectId,
      ref: 'AuditReport',
      required: true,
    },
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
    provider: {
      type: String,
      required: true,
      trim: true,
      default: 'gemini',
    },
    model: {
      type: String,
      required: true,
      trim: true,
      default: 'unconfigured',
    },
    promptVersion: {
      type: String,
      required: true,
      trim: true,
      default: '1.0.0',
    },
    schemaVersion: {
      type: String,
      trim: true,
      default: '1.0.0',
    },
    inputHash: {
      type: String,
      trim: true,
      default: null,
    },
    status: {
      type: String,
      enum: AI_RECOMMENDATION_STATUSES,
      default: 'pending',
      required: true,
    },
    summary: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: null,
    },
    quickWins: {
      type: [String],
      default: [],
    },
    recommendations: {
      type: [recommendationItemSchema],
      default: [],
    },
    attemptCount: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    nextRetryAt: {
      type: Date,
      default: null,
    },
    durationMs: {
      type: Number,
      min: 0,
      default: null,
    },
    usageMetadata: {
      type: new Schema<IAIUsageMetadata>(
        {
          inputTokens: { type: Number, default: null },
          outputTokens: { type: Number, default: null },
          totalTokens: { type: Number, default: null },
        },
        { _id: false },
      ),
      default: null,
    },
    errorCode: {
      type: String,
      trim: true,
      maxlength: 100,
      default: null,
    },
    errorMessage: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null,
    },
    generatedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// One AI recommendation document per audit report (prevents duplicates on retry)
aiRecommendationSchema.index({ auditReportId: 1 }, { unique: true });

// Fetch recommendation history per website (ownership-scoped)
aiRecommendationSchema.index({ userId: 1, websiteId: 1, createdAt: -1 });

// Retry failed/pending AI generation jobs
aiRecommendationSchema.index({ status: 1, updatedAt: 1 });

export const AIRecommendation: Model<IAIRecommendation> = model<IAIRecommendation>(
  'AIRecommendation',
  aiRecommendationSchema,
);
