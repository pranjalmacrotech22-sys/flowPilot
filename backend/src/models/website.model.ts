import { Schema, model, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  AUDIT_LIMITS,
  WEBSITE_PAUSE_REASONS,
  WEBSITE_STATUSES,
  type WebsitePauseReason,
  type WebsiteStatus,
} from '../constants/domain';
import { PLAN_CONFIG } from '../constants/plans';

export interface IWebsite {
  userId: Types.ObjectId;
  name: string;
  url: string;
  normalizedUrl: string;
  hostname: string;
  status: WebsiteStatus;
  pauseReason: WebsitePauseReason | null;
  scheduleIntervalMinutes: number;
  lastAuditAt: Date | null;
  nextAuditAt: Date | null;
  lastAuditRunId: Types.ObjectId | null;
  latestOverallScore: number | null;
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
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Prevent duplicate normalized URLs per user while allowing multiple users to monitor the same URL
websiteSchema.index({ userId: 1, normalizedUrl: 1 }, { unique: true });

// User website listings & deterministic oldest-first ordering for downgrade policy
websiteSchema.index({ userId: 1, status: 1, createdAt: 1 });

// Efficient scheduler scan for active websites due for auditing
websiteSchema.index({ status: 1, nextAuditAt: 1 });

export const Website: Model<IWebsite> = model<IWebsite>('Website', websiteSchema);
