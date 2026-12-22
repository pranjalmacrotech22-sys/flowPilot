import { getDatabaseStatus, isDatabaseConfigured } from '../config/database';
import { env } from '../config/env';
import type { HealthStatusData } from '../types/api';

export function getHealthStatus(): HealthStatusData {
  const databaseStatus = getDatabaseStatus();
  const configured = isDatabaseConfigured();
  const isHealthy = databaseStatus === 'connected' || !configured;

  return {
    status: isHealthy ? 'ok' : 'degraded',
    service: 'flowpilot-api',
    version: env.APP_VERSION,
    environment: env.NODE_ENV,
    uptimeSeconds: Math.floor(process.uptime()),
    database: {
      status: databaseStatus,
      configured,
    },
    timestamp: new Date().toISOString(),
  };
}
