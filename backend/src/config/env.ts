import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  APP_VERSION: z.string().trim().min(1).default('0.1.0'),
  FRONTEND_URL: z.string().trim().url().default('http://localhost:3000'),
  MONGODB_URI: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
  CORS_ORIGINS: z.string().trim().default('http://localhost:3000'),
  BODY_SIZE_LIMIT: z.string().trim().default('1mb'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(100),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  AUTH_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(20),
  JWT_ACCESS_SECRET: z.string().min(32).optional(),
  JWT_REFRESH_SECRET: z.string().min(32).optional(),
  JWT_ISSUER: z.string().trim().min(1).default('flowpilot-api'),
  JWT_AUDIENCE: z.string().trim().min(1).default('flowpilot-web'),
  JWT_ACCESS_EXPIRES_IN: z.string().trim().min(1).default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  REFRESH_FAMILY_MAX_DAYS: z.coerce.number().int().positive().default(30),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().default(15),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  COOKIE_DOMAIN: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
  BILLING_PROVIDER: z.enum(['razorpay', 'mock']).default('razorpay'),
  BILLING_MODE: z.literal('test').default('test'),
  BILLING_CURRENCY: z.literal('INR').default('INR'),
  RAZORPAY_KEY_ID: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
  RAZORPAY_KEY_SECRET: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
  RAZORPAY_WEBHOOK_SECRET: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
  RAZORPAY_PRO_PLAN_ID: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
  RAZORPAY_BUSINESS_PLAN_ID: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  const formattedErrors = parsedEnv.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');

  throw new Error(`Invalid environment configuration:\n${formattedErrors}`);
}

const isProduction = parsedEnv.data.NODE_ENV === 'production';
const isDevelopment = parsedEnv.data.NODE_ENV === 'development';
const isTest = parsedEnv.data.NODE_ENV === 'test';

if (isProduction && !parsedEnv.data.JWT_ACCESS_SECRET) {
  throw new Error('JWT_ACCESS_SECRET (>= 32 chars) is required in production.');
}

if (
  parsedEnv.data.RAZORPAY_KEY_ID &&
  !parsedEnv.data.RAZORPAY_KEY_ID.startsWith('rzp_test_')
) {
  throw new Error(
    'Only Razorpay Test Mode keys (starting with rzp_test_) are allowed.',
  );
}

const jwtAccessSecret =
  parsedEnv.data.JWT_ACCESS_SECRET ??
  crypto.randomBytes(48).toString('hex');

if (!parsedEnv.data.JWT_ACCESS_SECRET && !isTest) {
  console.warn(
    '[env] JWT_ACCESS_SECRET not set; using an ephemeral secret for this process. Set it in backend/.env for persistent sessions across restarts.',
  );
}

export const env = {
  ...parsedEnv.data,
  JWT_ACCESS_SECRET: jwtAccessSecret,
  isProduction,
  isDevelopment,
  isTest,
  allowedOrigins: parsedEnv.data.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0),
} as const;

export type AppEnv = typeof env;
