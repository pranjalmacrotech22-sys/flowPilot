import crypto from 'node:crypto';
import { PasswordResetToken, RefreshSession } from '../models';

export function generateOpaqueToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString('hex');
}

export function hashOpaqueToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

/**
 * Atomically consumes a single-use password reset token.
 * Enforces `usedAt === null` and `expiresAt > now` at the application level
 * rather than relying on MongoDB's background TTL monitor.
 */
export async function consumePasswordResetTokenAtomic(
  rawToken: string,
  now: Date = new Date(),
) {
  const tokenHash = hashOpaqueToken(rawToken);
  return PasswordResetToken.findOneAndUpdate(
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
    },
  );
}

/**
 * Finds a refresh session only if it is unrevoked and unexpired at `now`.
 * Does NOT rely on MongoDB TTL cleanup for security enforcement.
 */
export async function findActiveRefreshSession(
  rawToken: string,
  now: Date = new Date(),
) {
  const tokenHash = hashOpaqueToken(rawToken);
  return RefreshSession.findOne({
    tokenHash,
    revokedAt: null,
    expiresAt: { $gt: now },
  });
}
