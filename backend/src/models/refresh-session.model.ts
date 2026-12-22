import { Schema, model, type HydratedDocument, type Model, type Types } from 'mongoose';

export interface IRefreshSession {
  userId: Types.ObjectId;
  tokenHash: string;
  tokenFamilyId: string;
  expiresAt: Date;
  familyExpiresAt: Date;
  revokedAt: Date | null;
  replacedBySessionId: Types.ObjectId | null;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type RefreshSessionDocument = HydratedDocument<IRefreshSession>;

const refreshSessionSchema = new Schema<IRefreshSession>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    tokenHash: {
      type: String,
      required: true,
      select: false,
    },
    tokenFamilyId: {
      type: String,
      required: true,
      trim: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    familyExpiresAt: {
      type: Date,
      required: true,
      default: () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    replacedBySessionId: {
      type: Schema.Types.ObjectId,
      ref: 'RefreshSession',
      default: null,
    },
    userAgent: {
      type: String,
      trim: true,
      maxlength: 512,
      default: null,
    },
    ipAddress: {
      type: String,
      trim: true,
      maxlength: 64,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.tokenHash;
        return ret;
      },
    },
    toObject: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.tokenHash;
        return ret;
      },
    },
  },
);

// Exact refresh token hash lookup during rotation
refreshSessionSchema.index({ tokenHash: 1 }, { unique: true });
// Active sessions per user and logout-all-devices queries
refreshSessionSchema.index({ userId: 1, revokedAt: 1, expiresAt: 1 });
// Token reuse detection & revoking an entire token family
refreshSessionSchema.index({ tokenFamilyId: 1, revokedAt: 1 });
// Background cleanup TTL (app logic MUST still enforce expiresAt > now)
refreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RefreshSession: Model<IRefreshSession> = model<IRefreshSession>(
  'RefreshSession',
  refreshSessionSchema,
);
