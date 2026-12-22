import mongoose from 'mongoose';
import { env } from '../../config/env';
import {
  AIRecommendation,
  AuditRun,
  WebhookEvent,
  WorkerHeartbeat,
} from '../../models';

export type ComponentHealthStatus =
  | 'operational'
  | 'degraded'
  | 'unavailable'
  | 'not_configured'
  | 'unknown';

export async function getAdminSystemHealth() {
  const checkedAt = new Date().toISOString();

  // MongoDB bounded ping
  let mongoStatus: ComponentHealthStatus = 'unavailable';
  let mongoLatencyMs: number | null = null;
  try {
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      const start = Date.now();
      await mongoose.connection.db.admin().ping();
      mongoLatencyMs = Date.now() - start;
      mongoStatus = mongoLatencyMs > 1500 ? 'degraded' : 'operational';
    }
  } catch {
    mongoStatus = 'unavailable';
  }

  // Workers, webhook, AI signals (only if DB is connected)
  let workerStatus: ComponentHealthStatus = 'unknown';
  let activeWorkerCount = 0;
  let staleWorkerCount = 0;
  let lastHeartbeatAt: Date | null = null;
  let lastSchedulerRunAt: Date | null = null;
  let queueBacklog = 0;

  let lastProcessedWebhookAt: Date | null = null;
  let recentWebhookFailures = 0;

  let lastAISuccessAt: Date | null = null;
  let recentAIFailures = 0;

  if (mongoStatus === 'operational' || mongoStatus === 'degraded') {
    const now = Date.now();
    const staleMs = 3 * 60 * 1000;
    const oneDayAgo = new Date(now - 86_400_000);

    const [
      workers,
      backlogCount,
      lastWebhook,
      webhookFailures,
      lastAI,
      aiFailures,
    ] = await Promise.all([
      WorkerHeartbeat.find({}).sort({ lastHeartbeatAt: -1 }).limit(20).lean(),
      AuditRun.countDocuments({ status: 'queued' }),
      WebhookEvent.findOne({ status: 'processed' })
        .sort({ processedAt: -1 })
        .select('processedAt')
        .lean(),
      WebhookEvent.countDocuments({
        status: 'failed',
        receivedAt: { $gte: oneDayAgo },
      }),
      AIRecommendation.findOne({ status: 'completed' })
        .sort({ generatedAt: -1 })
        .select('generatedAt')
        .lean(),
      AIRecommendation.countDocuments({
        status: 'failed',
        updatedAt: { $gte: oneDayAgo },
      }),
    ]);

    queueBacklog = backlogCount;
    for (const w of workers) {
      if (now - new Date(w.lastHeartbeatAt).getTime() > staleMs) {
        staleWorkerCount += 1;
      } else {
        activeWorkerCount += 1;
      }
    }
    lastHeartbeatAt = workers[0]?.lastHeartbeatAt ?? null;
    lastSchedulerRunAt =
      workers
        .map((w) => w.lastSchedulerRunAt)
        .filter((d): d is Date => d instanceof Date)
        .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;

    if (!env.ENABLE_BACKGROUND_JOBS) {
      workerStatus = 'not_configured';
    } else if (activeWorkerCount > 0) {
      workerStatus = queueBacklog > 50 ? 'degraded' : 'operational';
    } else if (staleWorkerCount > 0) {
      workerStatus = 'degraded';
    } else {
      workerStatus = 'unknown';
    }

    lastProcessedWebhookAt = lastWebhook?.processedAt ?? null;
    recentWebhookFailures = webhookFailures;

    lastAISuccessAt = lastAI?.generatedAt ?? null;
    recentAIFailures = aiFailures;
  }

  // Razorpay config status (no external call!)
  const razorpayConfigured =
    env.BILLING_PROVIDER === 'mock'
      ? true
      : Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
  let razorpayStatus: ComponentHealthStatus = 'not_configured';
  if (razorpayConfigured) {
    razorpayStatus = recentWebhookFailures > 0 ? 'degraded' : 'unknown';
    if (lastProcessedWebhookAt && recentWebhookFailures === 0) {
      razorpayStatus = 'operational';
    }
  }

  // AI provider config status (no external call!)
  const aiConfigured =
    env.AI_PROVIDER === 'groq'
      ? Boolean(env.GROQ_API_KEY)
      : Boolean(env.GEMINI_API_KEY);
  let aiStatus: ComponentHealthStatus = 'not_configured';
  if (env.AI_ENABLED && aiConfigured) {
    if (lastAISuccessAt && recentAIFailures === 0) {
      aiStatus = 'operational';
    } else if (recentAIFailures > 0) {
      aiStatus = 'degraded';
    } else {
      aiStatus = 'unknown';
    }
  }

  return {
    checkedAt,
    api: {
      status: 'operational' as ComponentHealthStatus,
      uptimeSeconds: Math.round(process.uptime()),
      version: env.APP_VERSION,
      environment: env.NODE_ENV,
    },
    mongodb: {
      status: mongoStatus,
      readyState: mongoose.connection.readyState,
      pingLatencyMs: mongoLatencyMs,
      lastCheckedAt: checkedAt,
    },
    workers: {
      status: workerStatus,
      enabled: env.ENABLE_BACKGROUND_JOBS,
      processRole: env.JOB_PROCESS_ROLE,
      activeWorkerCount,
      staleWorkerCount,
      lastHeartbeatAt,
      lastSchedulerRunAt,
      queueBacklog,
    },
    razorpay: {
      status: razorpayStatus,
      configured: razorpayConfigured,
      provider: env.BILLING_PROVIDER,
      mode: env.BILLING_MODE,
      lastProcessedWebhookAt,
      recentWebhookFailures24h: recentWebhookFailures,
    },
    ai: {
      status: aiStatus,
      enabled: env.AI_ENABLED,
      configured: aiConfigured,
      provider: env.AI_PROVIDER,
      model: env.AI_PROVIDER === 'groq' ? env.GROQ_MODEL : env.GEMINI_MODEL,
      lastSuccessfulGenerationAt: lastAISuccessAt,
      recentFailures24h: recentAIFailures,
    },
  };
}
