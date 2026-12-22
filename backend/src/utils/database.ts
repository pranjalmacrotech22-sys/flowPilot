import mongoose from 'mongoose';
import { AppError } from './app-error';

export function isValidObjectId(value: unknown): value is string | mongoose.Types.ObjectId {
  if (value instanceof mongoose.Types.ObjectId) {
    return true;
  }
  return typeof value === 'string' && mongoose.Types.ObjectId.isValid(value);
}

export function assertObjectId(value: string, fieldName = 'id'): mongoose.Types.ObjectId {
  if (!mongoose.Types.ObjectId.isValid(value)) {
    throw AppError.badRequest(`Invalid ${fieldName}`);
  }
  return new mongoose.Types.ObjectId(value);
}

export function isMongoDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 11000
  );
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
