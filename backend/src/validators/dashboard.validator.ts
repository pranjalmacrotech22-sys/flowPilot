import { z } from 'zod';
import {
  AI_RECOMMENDATION_CATEGORIES,
  AUDIT_RUN_STATUSES,
  PRIORITY_LEVELS,
  WEBSITE_STATUSES,
} from '../constants/domain';

const paginationQuery = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
};

const objectIdString = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier format');

export const healthTrendsQuerySchema = z.object({
  query: z.object({
    days: z.coerce.number().int().min(7).max(90).default(30),
  }),
});

export const recentAuditsQuerySchema = z.object({
  query: z.object({
    limit: z.coerce.number().int().min(1).max(25).default(6),
  }),
});

export const listWebsitesQuerySchema = z.object({
  query: z.object({
    ...paginationQuery,
    search: z.string().trim().max(120).optional(),
    status: z.enum(WEBSITE_STATUSES).optional(),
  }),
});

export const idParamSchema = z.object({
  params: z.object({
    id: objectIdString,
  }),
});

export const listAuditsQuerySchema = z.object({
  query: z.object({
    ...paginationQuery,
    websiteId: objectIdString.optional(),
    status: z.enum(AUDIT_RUN_STATUSES).optional(),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
  }),
});

export const listRecommendationsQuerySchema = z.object({
  query: z.object({
    ...paginationQuery,
    websiteId: objectIdString.optional(),
    category: z.enum(AI_RECOMMENDATION_CATEGORIES).optional(),
    priority: z.enum(PRIORITY_LEVELS).optional(),
  }),
});
