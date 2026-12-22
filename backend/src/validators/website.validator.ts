import { z } from 'zod';

export const validateWebsiteSchema = z.object({
  body: z.object({
    url: z.string().trim().min(1, 'Website URL is required').max(2048),
  }),
});

export const createWebsiteSchema = z.object({
  body: z.object({
    name: z
      .string()
      .trim()
      .min(1, 'Website name is required')
      .max(120, 'Website name must not exceed 120 characters'),
    url: z.string().trim().min(1, 'Website URL is required').max(2048),
    scheduleIntervalMinutes: z.coerce.number().int().positive().optional(),
  }),
});

export const updateWebsiteSchema = z.object({
  params: z.object({
    id: z.string().trim().regex(/^[0-9a-fA-F]{24}$/, 'Invalid website ID'),
  }),
  body: z
    .object({
      name: z
        .string()
        .trim()
        .min(1, 'Website name is required')
        .max(120, 'Website name must not exceed 120 characters')
        .optional(),
      scheduleIntervalMinutes: z.coerce.number().int().positive().optional(),
    })
    .refine(
      (data) => data.name !== undefined || data.scheduleIntervalMinutes !== undefined,
      { message: 'At least one field (name or scheduleIntervalMinutes) is required' },
    ),
});
