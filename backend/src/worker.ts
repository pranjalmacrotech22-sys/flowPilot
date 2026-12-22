import { connectDatabase, disconnectDatabase } from './config/database';
import { startBackgroundJobs, stopBackgroundJobs } from './jobs/worker';

let isShuttingDown = false;

async function startWorkerProcess(): Promise<void> {
  await connectDatabase();
  const started = await startBackgroundJobs();
  if (!started) {
    console.warn('[worker] Worker did not start because jobs are disabled or DB is missing.');
  }
}

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.info(`[worker] Received ${signal}. Shutting down gracefully...`);

  try {
    await stopBackgroundJobs();
    await disconnectDatabase();
    process.exit(0);
  } catch (error) {
    console.error('[worker] Error during shutdown:', error);
    process.exit(1);
  }
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

void startWorkerProcess();
