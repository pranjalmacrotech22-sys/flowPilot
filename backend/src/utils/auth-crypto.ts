import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt, { type JwtPayload, type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import { ERROR_CODES, HTTP_STATUS } from '../constants/http';
import { AppError } from './app-error';

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  iat?: number;
  exp?: number;
  iss?: string;
  aud?: string;
}

const JWT_ALGORITHM = 'HS256';

/**
 * Pre-hashes passwords with SHA-256 before passing to bcrypt so passwords
 * longer than bcrypt's 72-byte limit are never silently truncated.
 */
function prehashPassword(password: string): string {
  return crypto.createHash('sha256').update(password, 'utf8').digest('base64');
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(prehashPassword(password), env.BCRYPT_SALT_ROUNDS);
}

export async function verifyPassword(
  password: string,
  storedHash: string,
): Promise<boolean> {
  return bcrypt.compare(prehashPassword(password), storedHash);
}

export function signAccessToken(userId: string, sessionId: string): string {
  const options: SignOptions = {
    algorithm: JWT_ALGORITHM,
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'],
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    subject: userId,
  };

  return jwt.sign({ sid: sessionId }, env.JWT_ACCESS_SECRET, options);
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: [JWT_ALGORITHM],
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    }) as JwtPayload;

    if (typeof decoded.sub !== 'string' || typeof decoded.sid !== 'string') {
      throw new AppError(
        'Invalid access token payload',
        HTTP_STATUS.UNAUTHORIZED,
        ERROR_CODES.UNAUTHORIZED,
      );
    }

    return {
      sub: decoded.sub,
      sid: decoded.sid,
      iat: decoded.iat,
      exp: decoded.exp,
      iss: decoded.iss,
      aud: typeof decoded.aud === 'string' ? decoded.aud : undefined,
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    if (error instanceof jwt.TokenExpiredError) {
      throw new AppError(
        'Access token expired',
        HTTP_STATUS.UNAUTHORIZED,
        'TOKEN_EXPIRED',
      );
    }

    throw new AppError(
      'Invalid access token',
      HTTP_STATUS.UNAUTHORIZED,
      ERROR_CODES.UNAUTHORIZED,
    );
  }
}
