import { Schema, model, type HydratedDocument, type Model, type Types } from 'mongoose';

export interface IPasswordResetToken {
  userId: Types.ObjectId;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export type PasswordResetTokenDocument = HydratedDocument<IPasswordResetToken>;

const passwordResetTokenSchema = new Schema<IPasswordResetToken>(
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
    expiresAt: {
      type: Date,
      required: true,
    },
    usedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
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

// Atomic lookup by hashed token
passwordResetTokenSchema.index({ tokenHash: 1 }, { unique: true });
// Invalidate outstanding reset tokens for a user
passwordResetTokenSchema.index({ userId: 1, usedAt: 1, expiresAt: 1 });
// Background cleanup TTL (app logic MUST still enforce expiresAt > now)
passwordResetTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const PasswordResetToken: Model<IPasswordResetToken> = model<IPasswordResetToken>(
  'PasswordResetToken',
  passwordResetTokenSchema,
);
