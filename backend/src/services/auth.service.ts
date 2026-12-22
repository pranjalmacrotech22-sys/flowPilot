import crypto from 'node:crypto';
import mongoose, { type Types } from 'mongoose';
import { env } from '../config/env';
import type { SubscriptionPlan, SubscriptionStatus, UserRole, UserStatus } from '../constants/domain';
import { ERROR_CODES, HTTP_STATUS } from '../constants/http';
import { PasswordResetToken, RefreshSession, Subscription, User } from '../models';
import { emailProvider } from '../providers/email.provider';
import { AppError } from '../utils/app-error';
import { hashPassword, signAccessToken, verifyPassword } from '../utils/auth-crypto';
import { isMongoDuplicateKeyError, normalizeEmail } from '../utils/database';
import { getPlanLimits, resolveEffectivePlan } from './plan-policy.service';
import { ensureDefaultSubscription } from './subscription-entitlement.service';
import { generateOpaqueToken, hashOpaqueToken } from './token-security.service';

export interface PublicUserDto {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  emailVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface PublicSubscriptionDto {
  plan: SubscriptionPlan;
  effectivePlan: SubscriptionPlan;
  status: SubscriptionStatus;
  provider: string;
  limits: {
    maxWebsites: number | null;
    minAuditIntervalMinutes: number;
    aiRecommendationsEnabled: boolean;
    priorityQueue: boolean;
  };
}

export interface AuthSessionResult {
  user: PublicUserDto;
  subscription: PublicSubscriptionDto;
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

export interface RequestMeta {
  userAgent?: string;
  ipAddress?: string;
}

function toPublicUser(user: {
  _id: Types.ObjectId;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  emailVerified: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
}): PublicUserDto {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    emailVerified: user.emailVerified,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
  };
}

function toPublicSubscription(subscription: {
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  provider: string;
}): PublicSubscriptionDto {
  const effectivePlan = resolveEffectivePlan(subscription.plan, subscription.status);
  const limits = getPlanLimits(effectivePlan);
  return {
    plan: subscription.plan,
    effectivePlan,
    status: subscription.status,
    provider: subscription.provider,
    limits: {
      maxWebsites: limits.maxWebsites,
      minAuditIntervalMinutes: limits.minAuditIntervalMinutes,
      aiRecommendationsEnabled: limits.aiRecommendationsEnabled,
      priorityQueue: limits.priorityQueue,
    },
  };
}

function computeRefreshExpiry(now: Date): Date {
  return new Date(now.getTime() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
}

function computeFamilyExpiry(now: Date): Date {
  return new Date(now.getTime() + env.REFRESH_FAMILY_MAX_DAYS * 24 * 60 * 60 * 1000);
}

async function createRefreshSession(
  userId: Types.ObjectId,
  meta: RequestMeta,
  options?: {
    tokenFamilyId?: string;
    familyExpiresAt?: Date;
    now?: Date;
  },
) {
  const now = options?.now ?? new Date();
  const rawRefreshToken = generateOpaqueToken(32);
  const tokenHash = hashOpaqueToken(rawRefreshToken);
  const expiresAt = computeRefreshExpiry(now);
  const familyExpiresAt = options?.familyExpiresAt ?? computeFamilyExpiry(now);
  const cappedExpiresAt =
    expiresAt.getTime() > familyExpiresAt.getTime() ? familyExpiresAt : expiresAt;
  const tokenFamilyId = options?.tokenFamilyId ?? crypto.randomUUID();

  const session = await RefreshSession.create({
    userId,
    tokenHash,
    tokenFamilyId,
    expiresAt: cappedExpiresAt,
    familyExpiresAt,
    revokedAt: null,
    replacedBySessionId: null,
    userAgent: meta.userAgent?.slice(0, 512) ?? null,
    ipAddress: meta.ipAddress?.slice(0, 64) ?? null,
  });

  return { session, rawRefreshToken, expiresAt: cappedExpiresAt };
}

export async function registerUser(
  input: { name: string; email: string; password: string },
  meta: RequestMeta,
): Promise<AuthSessionResult> {
  const email = normalizeEmail(input.email);
  const passwordHash = await hashPassword(input.password);
  const now = new Date();

  const dbSession = await mongoose.startSession();
  let createdUserId: Types.ObjectId | null = null;
  let publicUser: PublicUserDto | null = null;
  let publicSub: PublicSubscriptionDto | null = null;

  try {
    await dbSession.withTransaction(async () => {
      const [user] = await User.create(
        [
          {
            name: input.name.trim(),
            email,
            passwordHash,
            role: 'user',
            status: 'active',
            emailVerified: false,
            lastLoginAt: now,
          },
        ],
        { session: dbSession },
      );

      if (!user) {
        throw new AppError('Failed to create user account');
      }

      const subscription = await ensureDefaultSubscription(user._id, dbSession);
      createdUserId = user._id;
      publicUser = toPublicUser(user);
      publicSub = toPublicSubscription(subscription);
    });
  } catch (error) {
    if (isMongoDuplicateKeyError(error)) {
      throw new AppError(
        'An account with this email already exists',
        HTTP_STATUS.CONFLICT,
        ERROR_CODES.CONFLICT,
      );
    }
    throw error;
  } finally {
    await dbSession.endSession();
  }

  if (!createdUserId || !publicUser || !publicSub) {
    throw new AppError('Failed to complete user registration');
  }

  const { session, rawRefreshToken, expiresAt } = await createRefreshSession(
    createdUserId,
    meta,
    { now },
  );
  const accessToken = signAccessToken(
    (createdUserId as Types.ObjectId).toString(),
    session._id.toString(),
  );

  return {
    user: publicUser,
    subscription: publicSub,
    accessToken,
    refreshToken: rawRefreshToken,
    refreshExpiresAt: expiresAt,
  };
}

export async function loginUser(
  input: { email: string; password: string },
  meta: RequestMeta,
): Promise<AuthSessionResult> {
  const email = normalizeEmail(input.email);
  const user = await User.findOne({ email }).select('+passwordHash');

  if (!user) {
    throw AppError.unauthorized('Invalid email or password');
  }

  const passwordValid = await verifyPassword(input.password, user.passwordHash);
  if (!passwordValid) {
    throw AppError.unauthorized('Invalid email or password');
  }

  if (user.status !== 'active') {
    throw AppError.forbidden('Account is disabled');
  }

  const now = new Date();
  user.lastLoginAt = now;
  await user.save();

  const subscription = await ensureDefaultSubscription(user._id);
  const { session, rawRefreshToken, expiresAt } = await createRefreshSession(user._id, meta, {
    now,
  });
  const accessToken = signAccessToken(user._id.toString(), session._id.toString());

  return {
    user: toPublicUser(user),
    subscription: toPublicSubscription(subscription),
    accessToken,
    refreshToken: rawRefreshToken,
    refreshExpiresAt: expiresAt,
  };
}

export async function rotateRefreshSession(
  rawRefreshToken: string,
  meta: RequestMeta,
): Promise<AuthSessionResult> {
  const now = new Date();
  const tokenHash = hashOpaqueToken(rawRefreshToken);

  const existing = await RefreshSession.findOne({ tokenHash });
  if (!existing) {
    throw AppError.unauthorized('Invalid refresh session');
  }

  // Reuse detection: presenting an already-revoked refresh token revokes the entire family
  if (existing.revokedAt !== null) {
    await RefreshSession.updateMany(
      { tokenFamilyId: existing.tokenFamilyId, revokedAt: null },
      { $set: { revokedAt: now } },
    );
    throw AppError.unauthorized('Refresh token reuse detected. Please sign in again.');
  }

  if (
    existing.expiresAt.getTime() <= now.getTime() ||
    existing.familyExpiresAt.getTime() <= now.getTime()
  ) {
    await RefreshSession.updateMany(
      { tokenFamilyId: existing.tokenFamilyId, revokedAt: null },
      { $set: { revokedAt: now } },
    );
    throw AppError.unauthorized('Refresh session expired. Please sign in again.');
  }

  // Atomically claim and revoke the previous session before issuing the replacement
  const claimed = await RefreshSession.findOneAndUpdate(
    { _id: existing._id, revokedAt: null },
    { $set: { revokedAt: now } },
    { new: true },
  );

  if (!claimed) {
    await RefreshSession.updateMany(
      { tokenFamilyId: existing.tokenFamilyId, revokedAt: null },
      { $set: { revokedAt: now } },
    );
    throw AppError.unauthorized('Refresh session was already rotated. Please sign in again.');
  }

  const user = await User.findById(claimed.userId);
  if (!user || user.status !== 'active') {
    await RefreshSession.updateMany(
      { tokenFamilyId: claimed.tokenFamilyId, revokedAt: null },
      { $set: { revokedAt: now } },
    );
    throw user
      ? AppError.forbidden('Account is disabled')
      : AppError.unauthorized('Account not found');
  }

  const subscription = await ensureDefaultSubscription(user._id);
  const {
    session: newSession,
    rawRefreshToken: newRawToken,
    expiresAt,
  } = await createRefreshSession(user._id, meta, {
    tokenFamilyId: claimed.tokenFamilyId,
    familyExpiresAt: claimed.familyExpiresAt,
    now,
  });

  await RefreshSession.updateOne(
    { _id: claimed._id },
    { $set: { replacedBySessionId: newSession._id } },
  );

  const accessToken = signAccessToken(user._id.toString(), newSession._id.toString());

  return {
    user: toPublicUser(user),
    subscription: toPublicSubscription(subscription),
    accessToken,
    refreshToken: newRawToken,
    refreshExpiresAt: expiresAt,
  };
}

export async function logoutSession(rawRefreshToken: string | undefined): Promise<void> {
  if (!rawRefreshToken) {
    return;
  }

  const tokenHash = hashOpaqueToken(rawRefreshToken);
  const session = await RefreshSession.findOne({ tokenHash }).select('tokenFamilyId');
  if (!session) {
    return;
  }

  await RefreshSession.updateMany(
    { tokenFamilyId: session.tokenFamilyId, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );
}

export async function logoutAllSessions(userId: string): Promise<void> {
  await RefreshSession.updateMany(
    { userId, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );
}

export async function requestPasswordReset(emailInput: string): Promise<void> {
  const email = normalizeEmail(emailInput);
  const user = await User.findOne({ email }).select('name email status');

  // Always succeed silently to prevent account enumeration
  if (!user || user.status !== 'active') {
    return;
  }

  const now = new Date();
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashOpaqueToken(rawToken);
  const expiresAt = new Date(
    now.getTime() + env.PASSWORD_RESET_TTL_MINUTES * 60 * 1000,
  );

  // Invalidate prior unused reset tokens for this user
  await PasswordResetToken.updateMany(
    { userId: user._id, usedAt: null },
    { $set: { usedAt: now } },
  );

  await PasswordResetToken.create({
    userId: user._id,
    tokenHash,
    expiresAt,
    usedAt: null,
  });

  const resetUrl = `${env.FRONTEND_URL.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(rawToken)}`;
  await emailProvider.sendPasswordResetEmail({
    to: user.email,
    name: user.name,
    resetUrl,
    expiresInMinutes: env.PASSWORD_RESET_TTL_MINUTES,
  });
}

export async function resetPasswordWithToken(
  rawToken: string,
  newPassword: string,
): Promise<void> {
  const now = new Date();
  const tokenHash = hashOpaqueToken(rawToken);
  const newPasswordHash = await hashPassword(newPassword);

  const dbSession = await mongoose.startSession();
  try {
    await dbSession.withTransaction(async () => {
      const consumed = await PasswordResetToken.findOneAndUpdate(
        {
          tokenHash,
          usedAt: null,
          expiresAt: { $gt: now },
        },
        {
          $set: { usedAt: now },
        },
        {
          new: true,
          session: dbSession,
        },
      );

      if (!consumed) {
        throw AppError.badRequest('Password reset token is invalid or has expired');
      }

      await User.updateOne(
        { _id: consumed.userId },
        { $set: { passwordHash: newPasswordHash } },
        { session: dbSession },
      );

      await RefreshSession.updateMany(
        { userId: consumed.userId, revokedAt: null },
        { $set: { revokedAt: now } },
        { session: dbSession },
      );
    });
  } finally {
    await dbSession.endSession();
  }
}

export async function getAuthenticatedProfile(userId: string): Promise<{
  user: PublicUserDto;
  subscription: PublicSubscriptionDto;
}> {
  const [user, subscription] = await Promise.all([
    User.findById(userId),
    Subscription.findOne({ userId }),
  ]);

  if (!user) {
    throw AppError.notFound('User not found');
  }

  const effectiveSubscription = subscription ?? (await ensureDefaultSubscription(user._id));

  return {
    user: toPublicUser(user),
    subscription: toPublicSubscription(effectiveSubscription),
  };
}

export async function updateUserProfile(
  userId: string,
  input: { name: string },
): Promise<PublicUserDto> {
  const updated = await User.findByIdAndUpdate(
    userId,
    { $set: { name: input.name.trim() } },
    { new: true, runValidators: true },
  );

  if (!updated) {
    throw AppError.notFound('User not found');
  }

  return toPublicUser(updated);
}

export async function changeUserPassword(
  userId: string,
  currentSessionId: string,
  input: { currentPassword: string; newPassword: string },
): Promise<void> {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw AppError.notFound('User not found');
  }

  const passwordValid = await verifyPassword(input.currentPassword, user.passwordHash);
  if (!passwordValid) {
    throw AppError.badRequest('Current password is incorrect');
  }

  user.passwordHash = await hashPassword(input.newPassword);
  await user.save();

  // Revoke all other active sessions on password change
  await RefreshSession.updateMany(
    { userId: user._id, _id: { $ne: currentSessionId }, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );
}
