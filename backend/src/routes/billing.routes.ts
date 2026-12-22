import express, { Router } from 'express';
import {
  cancelSubscriptionController,
  changePlanController,
  createCheckoutController,
  getBillingPlansController,
  getSubscriptionController,
  getUsageController,
  listPaymentsController,
  razorpayWebhookController,
  verifyCheckoutController,
} from '../controllers/billing.controller';
import { authenticate, requireActiveAccount } from '../middlewares/auth';
import { authRateLimiter } from '../middlewares/rate-limiter';
import { validateRequest } from '../middlewares/validate-request';
import {
  cancelSubscriptionSchema,
  changePlanSchema,
  checkoutSchema,
  listPaymentsQuerySchema,
  verifyCheckoutSchema,
} from '../validators/billing.validator';

export const razorpayWebhookRouter = Router();
razorpayWebhookRouter.post(
  '/webhooks/razorpay',
  express.raw({ type: 'application/json', limit: '512kb' }),
  razorpayWebhookController,
);

export const billingApiRouter = Router();
billingApiRouter.get('/plans', getBillingPlansController);
billingApiRouter.use(authenticate, requireActiveAccount);
billingApiRouter.get('/subscription', getSubscriptionController);
billingApiRouter.get('/usage', getUsageController);
billingApiRouter.get('/payments', validateRequest(listPaymentsQuerySchema), listPaymentsController);
billingApiRouter.post(
  '/checkout',
  authRateLimiter,
  validateRequest(checkoutSchema),
  createCheckoutController,
);
billingApiRouter.post(
  '/verify',
  authRateLimiter,
  validateRequest(verifyCheckoutSchema),
  verifyCheckoutController,
);
billingApiRouter.post(
  '/change-plan',
  authRateLimiter,
  validateRequest(changePlanSchema),
  changePlanController,
);
billingApiRouter.post(
  '/cancel',
  authRateLimiter,
  validateRequest(cancelSubscriptionSchema),
  cancelSubscriptionController,
);
