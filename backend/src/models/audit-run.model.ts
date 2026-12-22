import { Schema, model, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  AUDIT_LIMITS,
  AUDIT_RUN_STATUSES,
  AUDIT_TRIGGERS,
  JOB_PRIORITIES,
  type AuditRunStatus,
  type AuditTrigger,
} from '../constants/domain';

export interface IAuditRun {
  websiteId: Types.ObjectId;
  userId: Types.ObjectId;
  idempotencyKey: string;
  trigger: AuditTrigger;
  status: AuditRunStatus;
  priority: number;
  scheduledFor: Date;
  startedAt: Date | null;
  completedAt: Date | null;
  attemptCount: number;
  maxAttempts: number;
  nextRetryAt: Date | null;
  lockOwner: string | null;
  lockedUntil: Date | null;
  lockVersion: number;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export type AuditRunDocument = HydratedDocument<IAuditRun>;

const auditRunSchema = new Schema<IAuditRun>(
  {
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
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    trigger: {
      type: String,
      enum: AUDIT_TRIGGERS,
      required: true,
    },
    status: {
      type: String,
      enum: AUDIT_RUN_STATUSES,
      default: 'queued',
      required: true,
    },
    priority: {
      type: Number,
      default: JOB_PRIORITIES.STANDARD,
      required: true,
    },
    scheduledFor: {
      type: Date,
      required: true,
      default: Date.now,
    },
    startedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    attemptCount: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    maxAttempts: {
      type: Number,
      default: AUDIT_LIMITS.DEFAULT_MAX_ATTEMPTS,
      min: 1,
      required: true,
    },
    nextRetryAt: {
      type: Date,
      default: null,
    },
    lockOwner: {
      type: String,
      trim: true,
      default: null,
    },
    lockedUntil: {
      type: Date,
      default: null,
    },
    lockVersion: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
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
      maxlength: 2000,
      default: null,
    },
    durationMs: {
      type: Number,
      min: 0,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Prevent duplicate logical audit runs
auditRunSchema.index({ idempotencyKey: 1 }, { unique: true });

// Claim queued jobs ordered by Business priority first, then earliest scheduledFor
auditRunSchema.index({ status: 1, priority: -1, scheduledFor: 1 });

// Find queued/failed jobs due for retry
auditRunSchema.index({ status: 1, nextRetryAt: 1 });

// Recover expired worker locks for running jobs
auditRunSchema.index({ status: 1, lockedUntil: 1 });

// Website audit run history ordered newest first (ownership-scoped)
auditRunSchema.index({ userId: 1, websiteId: 1, createdAt: -1 });

export const AuditRun: Model<IAuditRun> = model<IAuditRun>('AuditRun', auditRunSchema);
