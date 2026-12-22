import type { NextFunction, Request, Response } from 'express';
import type { AnyZodObject } from 'zod';
import { ERROR_CODES, HTTP_STATUS } from '../constants/http';
import { sendError } from '../utils/api-response';

export function validateRequest(schema: AnyZodObject) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse({
      body: req.body,
      query: req.query,
      params: req.params,
    });

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.slice(1).join('.') || undefined,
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

    if (result.data.body !== undefined) {
      req.body = result.data.body;
    }
    if (result.data.query !== undefined) {
      req.query = result.data.query;
    }
    if (result.data.params !== undefined) {
      req.params = result.data.params;
    }

    next();
  };
}
