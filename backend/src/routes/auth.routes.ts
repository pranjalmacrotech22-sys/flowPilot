import { Router } from 'express';
import {
  changePasswordController,
  forgotPasswordController,
  loginController,
  logoutAllController,
  logoutController,
  meController,
  refreshController,
  registerController,
  resetPasswordController,
  updateProfileController,
} from '../controllers/auth.controller';
import {
  authenticate,
  requireActiveAccount,
  verifyCsrfOrigin,
} from '../middlewares/auth';
import { authRateLimiter } from '../middlewares/rate-limiter';
import { validateRequest } from '../middlewares/validate-request';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
} from '../validators/auth.validator';

export const authRouter = Router();

authRouter.post(
  '/register',
  authRateLimiter,
  validateRequest(registerSchema),
  registerController,
);
authRouter.post('/login', authRateLimiter, validateRequest(loginSchema), loginController);
authRouter.post('/refresh', verifyCsrfOrigin, refreshController);
authRouter.post('/logout', verifyCsrfOrigin, logoutController);
authRouter.post(
  '/logout-all',
  authenticate,
  requireActiveAccount,
  logoutAllController,
);
authRouter.post(
  '/forgot-password',
  authRateLimiter,
  validateRequest(forgotPasswordSchema),
  forgotPasswordController,
);
authRouter.post(
  '/reset-password',
  authRateLimiter,
  validateRequest(resetPasswordSchema),
  resetPasswordController,
);
authRouter.get('/me', authenticate, requireActiveAccount, meController);
authRouter.patch(
  '/profile',
  authenticate,
  requireActiveAccount,
  validateRequest(updateProfileSchema),
  updateProfileController,
);
authRouter.post(
  '/change-password',
  authenticate,
  requireActiveAccount,
  validateRequest(changePasswordSchema),
  changePasswordController,
);
