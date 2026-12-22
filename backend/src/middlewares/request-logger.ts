import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const requestId = crypto.randomUUID();
  const startedAt = process.hrtime.bigint();

  res.locals.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  res.on('finish', () => {
    if (env.isTest) {
      return;
    }

    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    const safePath = req.originalUrl.split('?')[0] ?? req.path;

    console.info(
      `[http] ${req.method} ${safePath} ${res.statusCode} ${durationMs.toFixed(1)}ms id=${requestId}`,
    );
  });

  next();
}
