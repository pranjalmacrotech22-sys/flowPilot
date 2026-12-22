import http from 'node:http';
import { app } from './app';
import { connectDatabase, disconnectDatabase } from './config/database';
import { env } from './config/env';
import { startBackgroundJobs, stopBackgroundJobs } from './jobs/worker';

let server: http.Server | undefined;
let isShuttingDown = false;

async function startServer(): Promise<void> {
  let dbConnected = false;
  try {
    dbConnected = await connectDatabase();
  } catch {
    console.warn(
      '[server] Starting HTTP server without MongoDB connection. Check MONGODB_URI and network access.',
    );
  }

  server = app.listen(env.PORT, () => {
    console.info(
      `[server] FlowPilot API listening on http://localhost:${env.PORT} (${env.NODE_ENV}, role=${env.JOB_PROCESS_ROLE})`,
    );
  });

  if (dbConnected && env.ENABLE_BACKGROUND_JOBS && env.JOB_PROCESS_ROLE !== 'api') {
    try {
      await startBackgroundJobs();
    } catch (error) {
      console.error('[server] Failed to start background jobs:', error);
    }
  }
}

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;
  console.info(`[server] Received ${signal}. Starting graceful shutdown...`);

  const forceExitTimer = setTimeout(() => {
    console.error('[server] Forced shutdown after timeout.');
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  try {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server?.close((err) => {
          if (err) {
            reject(err);
            return;
          }
          resolve();
        });
      });
    }

    await stopBackgroundJobs();
    await disconnectDatabase();
    clearTimeout(forceExitTimer);
    console.info('[server] Graceful shutdown complete.');
    process.exit(0);
  } catch (error) {
    clearTimeout(forceExitTimer);
    console.error('[server] Error during graceful shutdown:', error);
    process.exit(1);
  }
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

process.on('unhandledRejection', (reason) => {
  console.error('[server] Unhandled promise rejection:', reason);
});

void startServer();
