import type { CookieOptions, Request, Response } from 'express';
import { env } from '../config/env';

export const REFRESH_COOKIE_NAME = 'fp_refresh_token';

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) {
    return {};
  }

  const cookies: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const separatorIndex = part.indexOf('=');
    if (separatorIndex === -1) {
      continue;
    }

    const key = part.slice(0, separatorIndex).trim();
    const rawValue = part.slice(separatorIndex + 1).trim();
    if (!key) {
      continue;
    }

    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }

  return cookies;
}

export function getRefreshTokenFromCookie(req: Request): string | undefined {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[REFRESH_COOKIE_NAME];
  return token && token.length > 0 ? token : undefined;
}

function buildBaseCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.isProduction || env.COOKIE_SAMESITE === 'none',
    sameSite: env.COOKIE_SAMESITE,
    path: '/api/v1/auth',
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  };
}

export function setRefreshTokenCookie(
  res: Response,
  rawToken: string,
  expiresAt: Date,
): void {
  res.cookie(REFRESH_COOKIE_NAME, rawToken, {
    ...buildBaseCookieOptions(),
    expires: expiresAt,
  });
}

export function clearRefreshTokenCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, buildBaseCookieOptions());
}
