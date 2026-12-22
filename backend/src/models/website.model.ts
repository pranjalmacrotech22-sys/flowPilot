import { Schema, model, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  AUDIT_LIMITS,
  WEBSITE_PAUSE_REASONS,
  WEBSITE_STATUSES,
  type WebsitePauseReason,
  type WebsiteStatus,
} from '../constants/domain';
import { PLAN_CONFIG } from '../constants/plans';

export const WEBSITE_VALIDATION_STATUSES = ['verified', 'pending', 'failed'] as const;
export type WebsiteValidationStatus = (typeof WEBSITE_VALIDATION_STATUSES)[number];

export interface IWebsite {
  userId: Types.ObjectId;
  name: string;
  url: string;
  normalizedUrl: string;
  finalUrl: string | null;
  hostname: string;
  status: WebsiteStatus;
  pauseReason: WebsitePauseReason | null;
  scheduleIntervalMinutes: number;
  validationStatus: WebsiteValidationStatus;
  lastValidatedAt: Date | null;
  lastValidationStatusCode: number | null;
  lastAuditAt: Date | null;
  nextAuditAt: Date | null;
  lastAuditRunId: Types.ObjectId | null;
  latestOverallScore: number | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type WebsiteDocument = HydratedDocument<IWebsite>;

const websiteSchema = new Schema<IWebsite>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 120,
    },
    url: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2048,
    },
    normalizedUrl: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2048,
    },
    finalUrl: {
      type: String,
      trim: true,
      maxlength: 2048,
      default: null,
    },
    hostname: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 253,
    },
    status: {
      type: String,
      enum: WEBSITE_STATUSES,
      default: 'active',
      required: true,
    },
    pauseReason: {
      type: String,
      enum: [...WEBSITE_PAUSE_REASONS, null],
      default: null,
    },
    scheduleIntervalMinutes: {
      type: Number,
      required: true,
      default: PLAN_CONFIG.free.minAuditIntervalMinutes,
      min: PLAN_CONFIG.business.minAuditIntervalMinutes,
      validate: {
        validator: Number.isInteger,
        message: 'scheduleIntervalMinutes must be an integer',
      },
    },
    validationStatus: {
      type: String,
      enum: WEBSITE_VALIDATION_STATUSES,
      default: 'pending',
      required: true,
    },
    lastValidatedAt: {
      type: Date,
      default: null,
    },
    lastValidationStatusCode: {
      type: Number,
      min: 100,
      max: 599,
      default: null,
    },
    lastAuditAt: {
      type: Date,
      default: null,
    },
    nextAuditAt: {
      type: Date,
      default: null,
    },
    lastAuditRunId: {
      type: Schema.Types.ObjectId,
      ref: 'AuditRun',
      default: null,
    },
    latestOverallScore: {
      type: Number,
      default: null,
      min: AUDIT_LIMITS.MIN_SCORE,
      max: AUDIT_LIMITS.MAX_SCORE,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Prevent duplicate non-deleted normalized URLs per user; soft-deleted records allow re-creation
websiteSchema.index(
  { userId: 1, normalizedUrl: 1 },
  {
    unique: true,
    partialFilterExpression: { deletedAt: null },
  },
);

// User website listings & deterministic oldest-first ordering for downgrade policy
websiteSchema.index({ userId: 1, deletedAt: 1, status: 1, createdAt: 1 });

// Efficient scheduler scan for active non-deleted websites due for auditing
websiteSchema.index({ status: 1, deletedAt: 1, nextAuditAt: 1 });

export const Website: Model<IWebsite> = model<IWebsite>('Website', websiteSchema);
