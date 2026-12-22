import { Router } from 'express';
import {
  billingSubscriptionController,
  billingUsageController,
  dashboardOverviewController,
  getAuditDetailController,
  getWebsiteDetailController,
  healthTrendsController,
  listAuditsController,
  listRecommendationsController,
  listWebsitesController,
  recentAuditsController,
} from '../controllers/dashboard.controller';
import {
  createWebsiteController,
  deleteWebsiteController,
  listWebsiteAuditsController,
  pauseWebsiteController,
  resumeWebsiteController,
  updateWebsiteController,
  validateWebsiteUrlController,
} from '../controllers/website.controller';
import { authenticate, requireActiveAccount } from '../middlewares/auth';
import { authRateLimiter } from '../middlewares/rate-limiter';
import { validateRequest } from '../middlewares/validate-request';
import {
  healthTrendsQuerySchema,
  idParamSchema,
  listAuditsQuerySchema,
  listRecommendationsQuerySchema,
  listWebsitesQuerySchema,
  recentAuditsQuerySchema,
} from '../validators/dashboard.validator';
import {
  createWebsiteSchema,
  updateWebsiteSchema,
  validateWebsiteSchema,
} from '../validators/website.validator';

export const dashboardRouter = Router();
dashboardRouter.use(authenticate, requireActiveAccount);
dashboardRouter.get('/overview', dashboardOverviewController);
dashboardRouter.get(
  '/health-trends',
  validateRequest(healthTrendsQuerySchema),
  healthTrendsController,
);
dashboardRouter.get(
  '/recent-audits',
  validateRequest(recentAuditsQuerySchema),
  recentAuditsController,
);

export const websitesRouter = Router();
websitesRouter.use(authenticate, requireActiveAccount);
websitesRouter.get('/', validateRequest(listWebsitesQuerySchema), listWebsitesController);
websitesRouter.post(
  '/validate',
  authRateLimiter,
  validateRequest(validateWebsiteSchema),
  validateWebsiteUrlController,
);
websitesRouter.post(
  '/',
  authRateLimiter,
  validateRequest(createWebsiteSchema),
  createWebsiteController,
);
websitesRouter.get('/:id', validateRequest(idParamSchema), getWebsiteDetailController);
websitesRouter.patch('/:id', validateRequest(updateWebsiteSchema), updateWebsiteController);
websitesRouter.delete('/:id', validateRequest(idParamSchema), deleteWebsiteController);
websitesRouter.post('/:id/pause', validateRequest(idParamSchema), pauseWebsiteController);
websitesRouter.post('/:id/resume', validateRequest(idParamSchema), resumeWebsiteController);
websitesRouter.get('/:id/audits', validateRequest(idParamSchema), listWebsiteAuditsController);

export const auditsRouter = Router();
auditsRouter.use(authenticate, requireActiveAccount);
auditsRouter.get('/', validateRequest(listAuditsQuerySchema), listAuditsController);
auditsRouter.get('/:id', validateRequest(idParamSchema), getAuditDetailController);

export const recommendationsRouter = Router();
recommendationsRouter.use(authenticate, requireActiveAccount);
recommendationsRouter.get(
  '/',
  validateRequest(listRecommendationsQuerySchema),
  listRecommendationsController,
);

export const billingRouter = Router();
billingRouter.use(authenticate, requireActiveAccount);
billingRouter.get('/subscription', billingSubscriptionController);
billingRouter.get('/usage', billingUsageController);
