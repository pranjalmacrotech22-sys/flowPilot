import { Router } from 'express';
import { adminRouter } from './admin.routes';
import { authRouter } from './auth.routes';
import { billingApiRouter } from './billing.routes';
import {
  auditsRouter,
  dashboardRouter,
  recommendationsRouter,
  websitesRouter,
} from './dashboard.routes';
import { healthRouter } from './health.routes';

export const apiRouter = Router();

apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/admin', adminRouter);
apiRouter.use('/dashboard', dashboardRouter);
apiRouter.use('/websites', websitesRouter);
apiRouter.use('/audits', auditsRouter);
apiRouter.use('/recommendations', recommendationsRouter);
apiRouter.use('/billing', billingApiRouter);
