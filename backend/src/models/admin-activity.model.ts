import { Schema, model, type HydratedDocument, type Model, type Types } from 'mongoose';

export const ADMIN_ACTIONS = [
  'USER_DISABLED',
  'USER_ENABLED',
  'ADMIN_PROVISIONED',
  'ADMIN_PROMOTED',
  'JOB_RECOVERY_REQUESTED',
] as const;

export type AdminAction = (typeof ADMIN_ACTIONS)[number];

export const ADMIN_TARGET_TYPES = ['user', 'audit_run', 'system'] as const;
export type AdminTargetType = (typeof ADMIN_TARGET_TYPES)[number];

export const ADMIN_ACTION_OUTCOMES = ['success', 'failed'] as const;
export type AdminActionOutcome = (typeof ADMIN_ACTION_OUTCOMES)[number];

export interface IAdminActivity {
  actorUserId: Types.ObjectId | null;
  action: AdminAction;
  targetType: AdminTargetType;
  targetId: string;
  safeMetadata: Record<string, string | number | boolean | null>;
  reason: string | null;
  requestId: string | null;
  outcome: AdminActionOutcome;
  createdAt: Date;
}

export type AdminActivityDocument = HydratedDocument<IAdminActivity>;

const adminActivitySchema = new Schema<IAdminActivity>(
  {
    actorUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    action: {
      type: String,
      enum: ADMIN_ACTIONS,
      required: true,
    },
    targetType: {
      type: String,
      enum: ADMIN_TARGET_TYPES,
      required: true,
    },
    targetId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    safeMetadata: {
      type: Schema.Types.Mixed,
      default: () => ({}),
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
    requestId: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },
    outcome: {
      type: String,
      enum: ADMIN_ACTION_OUTCOMES,
      required: true,
      default: 'success',
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  },
);

adminActivitySchema.index({ createdAt: -1 });
adminActivitySchema.index({ action: 1, createdAt: -1 });
adminActivitySchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
adminActivitySchema.index({ actorUserId: 1, createdAt: -1 });

export const AdminActivity: Model<IAdminActivity> = model<IAdminActivity>(
  'AdminActivity',
  adminActivitySchema,
);
