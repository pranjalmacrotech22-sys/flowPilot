import { Router } from 'express';
import { HTTP_STATUS } from '../constants/http';
import {
  getAdminAISummaryController,
  getAdminAnalyticsController,
  getAdminAuditDetailController,
  getAdminJobsSummaryController,
  getAdminOverviewController,
  getAdminSubscriptionDetailController,
  getAdminSystemHealthController,
  getAdminUserDetailController,
  getAdminWebsiteDetailController,
  listAdminAIGenerationsController,
  listAdminActivitiesController,
  listAdminAuditsController,
  listAdminFailedJobsController,
  listAdminPaymentsController,
  listAdminSubscriptionsController,
  listAdminUsersController,
  listAdminWebsitesController,
  updateAdminUserStatusController,
} from '../controllers/admin.controller';
import {
  authenticate,
  requireActiveAccount,
  requireRole,
} from '../middlewares/auth';
import { adminRateLimiter } from '../middlewares/rate-limiter';
import { sendSuccess } from '../utils/api-response';

export const adminRouter = Router();

// Every admin route requires rate limiting, valid session, active account, and fresh DB admin role
adminRouter.use(
  adminRateLimiter,
  authenticate,
  requireActiveAccount,
  requireRole('admin'),
);

adminRouter.get('/verify', (req, res) => {
  sendSuccess(res, HTTP_STATUS.OK, 'Admin access verified', {
    userId: req.user?.id,
    role: req.user?.role,
  });
});

// Dashboard & analytics
adminRouter.get('/overview', getAdminOverviewController);
adminRouter.get('/analytics', getAdminAnalyticsController);
adminRouter.get('/activity', listAdminActivitiesController);

// Users
adminRouter.get('/users', listAdminUsersController);
adminRouter.get('/users/:id', getAdminUserDetailController);
adminRouter.patch('/users/:id/status', updateAdminUserStatusController);

// Billing
adminRouter.get('/subscriptions', listAdminSubscriptionsController);
adminRouter.get('/subscriptions/:id', getAdminSubscriptionDetailController);
adminRouter.get('/payments', listAdminPaymentsController);

// Websites & audits
adminRouter.get('/websites', listAdminWebsitesController);
adminRouter.get('/websites/:id', getAdminWebsiteDetailController);
adminRouter.get('/audits', listAdminAuditsController);
adminRouter.get('/audits/:id', getAdminAuditDetailController);

// Background jobs
adminRouter.get('/jobs/summary', getAdminJobsSummaryController);
adminRouter.get('/jobs/failed', listAdminFailedJobsController);

// AI usage monitoring
adminRouter.get('/ai/summary', getAdminAISummaryController);
adminRouter.get('/ai/generations', listAdminAIGenerationsController);

// System health
adminRouter.get('/system/health', getAdminSystemHealthController);
