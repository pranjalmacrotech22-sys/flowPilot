import { z } from 'zod';
import { SUBSCRIPTION_PLANS } from '../constants/domain';

export const checkoutSchema = z.object({
  body: z.object({
    plan: z.enum(['pro', 'business']),
  }),
});

export const verifyCheckoutSchema = z.object({
  body: z.object({
    razorpayPaymentId: z.string().trim().min(4).max(120),
    razorpaySubscriptionId: z.string().trim().min(4).max(120),
    razorpaySignature: z
      .string()
      .trim()
      .regex(/^[0-9a-fA-F]{64}$/, 'Invalid signature format'),
  }),
});

export const changePlanSchema = z.object({
  body: z.object({
    plan: z.enum(SUBSCRIPTION_PLANS),
  }),
});

export const cancelSubscriptionSchema = z.object({
  body: z
    .object({
      cancelAtCycleEnd: z.boolean().default(true),
    })
    .default({ cancelAtCycleEnd: true }),
});

export const listPaymentsQuerySchema = z.object({
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10),
  }),
});
