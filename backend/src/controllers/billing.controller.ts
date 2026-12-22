import type { Request } from 'express';
import { HTTP_STATUS } from '../constants/http';
import {
  cancelCurrentSubscription,
  changePlan,
  createCheckoutSession,
  getBillingPlans,
  listPayments,
  processRazorpayWebhook,
  verifyCheckoutPayment,
} from '../services/billing.service';
import { getBillingSubscription, getBillingUsage } from '../services/dashboard.service';
import { sendSuccess } from '../utils/api-response';
import { AppError } from '../utils/app-error';
import { asyncHandler } from '../utils/async-handler';

function requireUserId(req: Request): string {
  if (!req.user) {
    throw AppError.unauthorized();
  }
  return req.user.id;
}

export const getBillingPlansController = asyncHandler(async (_req, res) => {
  sendSuccess(res, HTTP_STATUS.OK, 'Billing plans retrieved', getBillingPlans());
});

export const getSubscriptionController = asyncHandler(async (req, res) => {
  const data = await getBillingSubscription(requireUserId(req));
  sendSuccess(res, HTTP_STATUS.OK, 'Subscription retrieved', data);
});

export const getUsageController = asyncHandler(async (req, res) => {
  const data = await getBillingUsage(requireUserId(req));
  sendSuccess(res, HTTP_STATUS.OK, 'Usage retrieved', data);
});

export const createCheckoutController = asyncHandler(async (req, res) => {
  const data = await createCheckoutSession(requireUserId(req), req.body.plan);
  sendSuccess(res, HTTP_STATUS.CREATED, 'Checkout session ready', data);
});

export const verifyCheckoutController = asyncHandler(async (req, res) => {
  const data = await verifyCheckoutPayment(requireUserId(req), req.body);
  sendSuccess(res, HTTP_STATUS.OK, 'Payment verified and subscription reconciled', data);
});

export const changePlanController = asyncHandler(async (req, res) => {
  const data = await changePlan(requireUserId(req), req.body.plan);
  sendSuccess(res, HTTP_STATUS.OK, 'Plan change processed', data);
});

export const cancelSubscriptionController = asyncHandler(async (req, res) => {
  const data = await cancelCurrentSubscription(
    requireUserId(req),
    Boolean(req.body?.cancelAtCycleEnd ?? true),
  );
  sendSuccess(res, HTTP_STATUS.OK, 'Subscription cancellation updated', data);
});

export const listPaymentsController = asyncHandler(async (req, res) => {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 10);
  const data = await listPayments(requireUserId(req), { page, limit });
  sendSuccess(res, HTTP_STATUS.OK, 'Payment history retrieved', data);
});

export const razorpayWebhookController = asyncHandler(async (req, res) => {
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  const signature = req.get('x-razorpay-signature');
  const eventIdHeader = req.get('x-razorpay-event-id');

  const result = await processRazorpayWebhook({
    rawBody,
    signature,
    eventIdHeader,
  });

  sendSuccess(res, HTTP_STATUS.OK, 'Webhook processed', result);
});
