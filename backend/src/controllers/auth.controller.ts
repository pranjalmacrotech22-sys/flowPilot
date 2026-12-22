import type { Request, Response } from 'express';
import { HTTP_STATUS } from '../constants/http';
import {
  changeUserPassword,
  getAuthenticatedProfile,
  loginUser,
  logoutAllSessions,
  logoutSession,
  registerUser,
  requestPasswordReset,
  resetPasswordWithToken,
  rotateRefreshSession,
  updateUserProfile,
} from '../services/auth.service';
import { sendSuccess } from '../utils/api-response';
import { AppError } from '../utils/app-error';
import { asyncHandler } from '../utils/async-handler';
import {
  clearRefreshTokenCookie,
  getRefreshTokenFromCookie,
  setRefreshTokenCookie,
} from '../utils/cookies';

function extractRequestMeta(req: Request) {
  return {
    userAgent: req.get('user-agent') ?? undefined,
    ipAddress: req.ip ?? req.socket.remoteAddress ?? undefined,
  };
}

export const registerController = asyncHandler(async (req: Request, res: Response) => {
  const result = await registerUser(req.body, extractRequestMeta(req));
  setRefreshTokenCookie(res, result.refreshToken, result.refreshExpiresAt);

  sendSuccess(res, HTTP_STATUS.CREATED, 'Account created successfully', {
    user: result.user,
    subscription: result.subscription,
    accessToken: result.accessToken,
  });
});

export const loginController = asyncHandler(async (req: Request, res: Response) => {
  const result = await loginUser(req.body, extractRequestMeta(req));
  setRefreshTokenCookie(res, result.refreshToken, result.refreshExpiresAt);

  sendSuccess(res, HTTP_STATUS.OK, 'Signed in successfully', {
    user: result.user,
    subscription: result.subscription,
    accessToken: result.accessToken,
  });
});

export const refreshController = asyncHandler(async (req: Request, res: Response) => {
  const rawRefreshToken = getRefreshTokenFromCookie(req);
  if (!rawRefreshToken) {
    throw AppError.unauthorized('Refresh session cookie is missing');
  }

  try {
    const result = await rotateRefreshSession(rawRefreshToken, extractRequestMeta(req));
    setRefreshTokenCookie(res, result.refreshToken, result.refreshExpiresAt);

    sendSuccess(res, HTTP_STATUS.OK, 'Session refreshed', {
      user: result.user,
      subscription: result.subscription,
      accessToken: result.accessToken,
    });
  } catch (error) {
    clearRefreshTokenCookie(res);
    throw error;
  }
});

export const logoutController = asyncHandler(async (req: Request, res: Response) => {
  const rawRefreshToken = getRefreshTokenFromCookie(req);
  await logoutSession(rawRefreshToken);
  clearRefreshTokenCookie(res);

  sendSuccess(res, HTTP_STATUS.OK, 'Signed out successfully', null);
});

export const logoutAllController = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) {
    throw AppError.unauthorized();
  }

  await logoutAllSessions(req.user.id);
  clearRefreshTokenCookie(res);

  sendSuccess(res, HTTP_STATUS.OK, 'Signed out from all devices', null);
});

export const forgotPasswordController = asyncHandler(async (req: Request, res: Response) => {
  await requestPasswordReset(req.body.email);

  sendSuccess(
    res,
    HTTP_STATUS.OK,
    'If an account exists for that email, a password reset link has been sent.',
    null,
  );
});

export const resetPasswordController = asyncHandler(async (req: Request, res: Response) => {
  await resetPasswordWithToken(req.body.token, req.body.password);
  clearRefreshTokenCookie(res);

  sendSuccess(
    res,
    HTTP_STATUS.OK,
    'Password has been reset. Please sign in with your new password.',
    null,
  );
});

export const meController = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) {
    throw AppError.unauthorized();
  }

  const profile = await getAuthenticatedProfile(req.user.id);
  sendSuccess(res, HTTP_STATUS.OK, 'Authenticated user retrieved', profile);
});

export const updateProfileController = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) {
    throw AppError.unauthorized();
  }

  const user = await updateUserProfile(req.user.id, req.body);
  sendSuccess(res, HTTP_STATUS.OK, 'Profile updated successfully', { user });
});

export const changePasswordController = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) {
    throw AppError.unauthorized();
  }

  await changeUserPassword(req.user.id, req.user.sessionId, req.body);
  sendSuccess(res, HTTP_STATUS.OK, 'Password updated successfully', null);
});
