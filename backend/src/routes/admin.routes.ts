import { Router } from 'express';
import { HTTP_STATUS } from '../constants/http';
import {
  authenticate,
  requireActiveAccount,
  requireRole,
} from '../middlewares/auth';
import { sendSuccess } from '../utils/api-response';

export const adminRouter = Router();

/**
 * Minimal admin-only endpoint verifying RBAC enforcement.
 * Full admin management panel is scheduled for a later phase.
 */
adminRouter.get(
  '/verify',
  authenticate,
  requireActiveAccount,
  requireRole('admin'),
  (req, res) => {
    sendSuccess(res, HTTP_STATUS.OK, 'Admin access verified', {
      userId: req.user?.id,
      role: req.user?.role,
    });
  },
);
