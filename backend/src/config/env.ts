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
  ENABLE_BACKGROUND_JOBS: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  JOB_PROCESS_ROLE: z.enum(['api', 'worker', 'combined']).default('combined'),
  JOB_POLL_INTERVAL_MS: z.coerce.number().int().min(1000).default(10_000),
  SCHEDULER_INTERVAL_SECONDS: z.coerce.number().int().min(15).default(60),
  AUDIT_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(2),
  AUDIT_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  AUDIT_JOB_LOCK_MS: z.coerce.number().int().min(30_000).default(180_000),
  AUDIT_LOCK_HEARTBEAT_MS: z.coerce.number().int().min(5_000).default(30_000),
  AUDIT_EXECUTION_TIMEOUT_MS: z.coerce.number().int().min(10_000).default(90_000),
  JOB_RECOVERY_INTERVAL_SECONDS: z.coerce.number().int().min(15).default(60),
  RETRY_BASE_DELAY_MS: z.coerce.number().int().min(1000).default(60_000),
  RETRY_MAX_DELAY_MS: z.coerce.number().int().min(5000).default(900_000),
  SCHEDULER_BATCH_SIZE: z.coerce.number().int().min(1).max(500).default(50),
  MAX_QUEUED_AUDITS_PER_WEBSITE: z.coerce.number().int().min(1).max(3).default(1),
  AI_PROVIDER: z.enum(['gemini', 'groq']).default('gemini'),
  AI_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  GEMINI_API_KEY: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
  GEMINI_MODEL: z.string().trim().min(1).default('gemini-2.5-flash'),
  GROQ_API_KEY: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
  GROQ_MODEL: z.string().trim().min(1).default('openai/gpt-oss-20b'),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(5000).default(45_000),
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(256).max(8192).default(4096),
  AI_MAX_INPUT_CHARS: z.coerce.number().int().min(2000).max(100_000).default(24_000),
  AI_MAX_RECOMMENDATIONS: z.coerce.number().int().min(1).max(20).default(12),
  AI_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(5).default(3),
  AI_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(5).default(1),
  AI_RETRY_BASE_DELAY_MS: z.coerce.number().int().min(1000).default(60_000),
  AI_RETRY_MAX_DELAY_MS: z.coerce.number().int().min(5000).default(900_000),
  AI_CACHE_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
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

if (parsedEnv.data.AUDIT_JOB_LOCK_MS <= parsedEnv.data.AUDIT_EXECUTION_TIMEOUT_MS) {
  throw new Error('AUDIT_JOB_LOCK_MS must exceed AUDIT_EXECUTION_TIMEOUT_MS.');
}

if (parsedEnv.data.AUDIT_LOCK_HEARTBEAT_MS >= parsedEnv.data.AUDIT_JOB_LOCK_MS / 2) {
  throw new Error(
    'AUDIT_LOCK_HEARTBEAT_MS must be less than half of AUDIT_JOB_LOCK_MS.',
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
