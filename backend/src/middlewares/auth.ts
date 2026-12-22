import type { RequestHandler } from 'express';
import { env } from '../config/env';
import type { UserRole } from '../constants/domain';
import { RefreshSession, User } from '../models';
import { AppError } from '../utils/app-error';
import { asyncHandler } from '../utils/async-handler';
import { verifyAccessToken } from '../utils/auth-crypto';
import { isValidObjectId } from '../utils/database';

function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader) {
    return null;
  }
  const [scheme, token] = authorizationHeader.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return null;
  }
  return token;
}

/**
 * Verifies the JWT access token, validates session revocation state, and loads
 * fresh user role/status from MongoDB so disabled accounts and revoked sessions
 * are blocked immediately.
 */
export const authenticate: RequestHandler = asyncHandler(async (req, _res, next) => {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    throw AppError.unauthorized('Authentication token is missing');
  }

  const payload = verifyAccessToken(token);
  if (!isValidObjectId(payload.sub) || !isValidObjectId(payload.sid)) {
    throw AppError.unauthorized('Invalid authentication token');
  }

  const now = new Date();
  const [user, session] = await Promise.all([
    User.findById(payload.sub).select('name email role status').lean(),
    RefreshSession.findOne({
      _id: payload.sid,
      userId: payload.sub,
      revokedAt: null,
      expiresAt: { $gt: now },
      familyExpiresAt: { $gt: now },
    })
      .select('_id')
      .lean(),
  ]);

  if (!user || !session) {
    throw AppError.unauthorized('Session is invalid or has been revoked');
  }

  req.user = {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    sessionId: session._id.toString(),
  };

  next();
});

export const requireActiveAccount: RequestHandler = (req, _res, next) => {
  if (!req.user) {
    next(AppError.unauthorized('Authentication required'));
    return;
  }

  if (req.user.status !== 'active') {
    next(AppError.forbidden('Account is disabled'));
    return;
  }

  next();
};

export function requireRole(...allowedRoles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) {
      next(AppError.unauthorized('Authentication required'));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(AppError.forbidden('Insufficient permissions'));
      return;
    }

    next();
  };
}

/**
 * Defense-in-depth CSRF guard for cookie-authenticated state-changing endpoints
 * (`/auth/refresh`, `/auth/logout`). Validates `Origin` (or `Referer` origin)
 * against the explicit CORS allowlist when present.
 */
export const verifyCsrfOrigin: RequestHandler = (req, _res, next) => {
  const originHeader = req.headers.origin;
  if (originHeader) {
    if (!env.allowedOrigins.includes(originHeader)) {
      next(AppError.forbidden('Cross-site request rejected'));
      return;
    }
    next();
    return;
  }

  const refererHeader = req.headers.referer;
  if (refererHeader) {
    try {
      const refererOrigin = new URL(refererHeader).origin;
      if (!env.allowedOrigins.includes(refererOrigin)) {
        next(AppError.forbidden('Cross-site request rejected'));
        return;
      }
    } catch {
      next(AppError.forbidden('Invalid request referer'));
      return;
    }
  }

  next();
};
