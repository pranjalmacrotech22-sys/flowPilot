import { z } from 'zod';
import {
  PAYMENT_TRANSACTION_STATUSES,
  SUBSCRIPTION_PLANS,
  SUBSCRIPTION_STATUSES,
  USER_ROLES,
  USER_STATUSES,
  WEBSITE_STATUSES,
  AUDIT_RUN_STATUSES,
  AI_RECOMMENDATION_STATUSES,
} from '../constants/domain';
import { ADMIN_ACTIONS } from '../models/admin-activity.model';
import { isValidObjectId } from '../utils/database';

const objectIdString = z.string().refine(isValidObjectId, {
  message: 'Invalid identifier format',
});

export const adminIdParamSchema = z.object({
  id: objectIdString,
});

export const adminPaginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const adminAnalyticsQuerySchema = z.object({
  days: z.coerce
    .number()
    .int()
    .refine((v) => v === 7 || v === 30 || v === 90, {
      message: 'days must be 7, 30, or 90',
    })
    .default(30),
});

export const adminUsersQuerySchema = adminPaginationSchema.extend({
  search: z.string().trim().max(100).optional(),
  status: z.enum(USER_STATUSES).optional(),
  role: z.enum(USER_ROLES).optional(),
  plan: z.enum(SUBSCRIPTION_PLANS).optional(),
  sortBy: z.enum(['createdAt', 'name', 'email', 'lastLoginAt']).default('createdAt'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});

export const updateAdminUserStatusSchema = z
  .object({
    status: z.enum(USER_STATUSES),
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .strict();

export const adminSubscriptionsQuerySchema = adminPaginationSchema.extend({
  plan: z.enum(SUBSCRIPTION_PLANS).optional(),
  status: z.enum(SUBSCRIPTION_STATUSES).optional(),
  search: z.string().trim().max(100).optional(),
});

export const adminPaymentsQuerySchema = adminPaginationSchema.extend({
  status: z.enum(PAYMENT_TRANSACTION_STATUSES).optional(),
  search: z.string().trim().max(100).optional(),
  days: z.coerce.number().int().min(1).max(365).optional(),
});

export const adminWebsitesQuerySchema = adminPaginationSchema.extend({
  status: z.enum(WEBSITE_STATUSES).optional(),
  plan: z.enum(SUBSCRIPTION_PLANS).optional(),
  filter: z.enum(['all', 'failed_latest', 'awaiting_first']).default('all'),
  search: z.string().trim().max(100).optional(),
});

export const adminAuditsQuerySchema = adminPaginationSchema.extend({
  status: z.enum(AUDIT_RUN_STATUSES).optional(),
  retryPending: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  search: z.string().trim().max(100).optional(),
});

export const adminAIGenerationsQuerySchema = adminPaginationSchema.extend({
  status: z.enum(AI_RECOMMENDATION_STATUSES).optional(),
  days: z.coerce.number().int().min(1).max(365).optional(),
});

export const adminActivityQuerySchema = adminPaginationSchema.extend({
  action: z.enum(ADMIN_ACTIONS).optional(),
  targetId: z.string().trim().max(120).optional(),
});

export const adminJobRecoverSchema = z
  .object({
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .strict();
