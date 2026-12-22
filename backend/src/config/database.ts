import mongoose from 'mongoose';
import { env } from './env';
import type { DatabaseConnectionState } from '../types/api';

const CONNECTION_STATE_MAP: Record<number, DatabaseConnectionState> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

export function getDatabaseStatus(): DatabaseConnectionState {
  return CONNECTION_STATE_MAP[mongoose.connection.readyState] ?? 'disconnected';
}

export function isDatabaseConfigured(): boolean {
  return Boolean(env.MONGODB_URI);
}

let connectionPromise: Promise<boolean> | null = null;

export async function connectDatabase(): Promise<boolean> {
  if (!env.MONGODB_URI) {
    console.warn(
      '[db] MONGODB_URI is not configured. Running API without an active MongoDB connection.',
    );
    return false;
  }

  if (mongoose.connection.readyState === 1) {
    return true;
  }

  if (connectionPromise) {
    return connectionPromise;
  }

  connectionPromise = (async () => {
    try {
      mongoose.set('strictQuery', true);
      await mongoose.connect(env.MONGODB_URI!, {
        serverSelectionTimeoutMS: 5000,
      });
      console.info('[db] Connected to MongoDB.');
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown connection error';
      console.error(`[db] MongoDB connection failed: ${message}`);
      throw error;
    } finally {
      connectionPromise = null;
    }
  })();

  return connectionPromise;
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState === 0) {
    return;
  }

  await mongoose.disconnect();
  console.info('[db] Disconnected from MongoDB.');
}
