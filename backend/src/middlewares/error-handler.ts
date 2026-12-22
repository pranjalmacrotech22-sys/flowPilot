import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env';
import { ERROR_CODES, HTTP_STATUS } from '../constants/http';
import { AppError } from '../utils/app-error';
import { sendError } from '../utils/api-response';

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(AppError.notFound(`Route not found: ${req.method} ${req.path}`));
};

function isJsonSyntaxError(error: unknown): error is SyntaxError & { status?: number } {
  return error instanceof SyntaxError && 'body' in error;
}

export const globalErrorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (res.headersSent) {
    return;
  }

  if (err instanceof AppError) {
    sendError(res, err.statusCode, err.code, err.message, err.details);
    return;
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.join('.') || undefined,
      message: issue.message,
    }));

    sendError(
      res,
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.VALIDATION_ERROR,
      'Request validation failed',
      details,
    );
    return;
  }

  if (isJsonSyntaxError(err)) {
    sendError(
      res,
      HTTP_STATUS.BAD_REQUEST,
      ERROR_CODES.INVALID_JSON,
      'Malformed JSON request body',
    );
    return;
  }

  const message =
    err instanceof Error ? err.message : 'An unexpected internal error occurred';

  if (!env.isTest) {
    console.error('[error]', err instanceof Error ? err.stack ?? err.message : err);
  }

  sendError(
    res,
    HTTP_STATUS.INTERNAL_SERVER_ERROR,
    ERROR_CODES.INTERNAL_ERROR,
    env.isProduction ? 'Internal server error' : message,
  );
};
