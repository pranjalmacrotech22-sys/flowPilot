import type { Request, Response } from 'express';
import { HTTP_STATUS } from '../constants/http';
import { getHealthStatus } from '../services/health.service';
import { sendSuccess } from '../utils/api-response';
import { asyncHandler } from '../utils/async-handler';

export const getHealthController = asyncHandler(async (_req: Request, res: Response) => {
  const health = getHealthStatus();
  const message =
    health.status === 'ok'
      ? 'FlowPilot API is running'
      : 'FlowPilot API is running with degraded dependencies';

  sendSuccess(res, HTTP_STATUS.OK, message, health);
});
