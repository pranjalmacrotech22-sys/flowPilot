import type { Request } from 'express';
import { env } from '../config/env';
import { HTTP_STATUS } from '../constants/http';
import { listAudits } from '../services/dashboard.service';
import { enqueueAuditJob } from '../jobs/agenda.config';
import {
  claimAuditRunLock,
  generateWorkerId,
  releaseAuditRunLock,
} from '../jobs/services/job-lock.service';
import { queueManualAudit } from '../jobs/services/scheduler.service';
import { generateRecommendationsForReport } from '../services/ai/ai.service';
import { executeAudit } from '../services/audit/audit.service';
import { validatePublicWebsite } from '../services/website-validation.service';
import {
  createVerifiedWebsite,
  pauseWebsite,
  resumeWebsite,
  softDeleteWebsite,
  updateWebsite,
} from '../services/website-management.service';
import { sendSuccess } from '../utils/api-response';
import { AppError } from '../utils/app-error';
import { asyncHandler } from '../utils/async-handler';

function requireUserId(req: Request): string {
  if (!req.user) {
    throw AppError.unauthorized();
  }
  return req.user.id;
}

export const validateWebsiteUrlController = asyncHandler(async (req, res) => {
  const result = await validatePublicWebsite(req.body.url);
  sendSuccess(res, HTTP_STATUS.OK, 'Website URL verified', result);
});

export const createWebsiteController = asyncHandler(async (req, res) => {
  const website = await createVerifiedWebsite(requireUserId(req), req.body);
  sendSuccess(
    res,
    HTTP_STATUS.CREATED,
    'Website verified and added. Awaiting its first scheduled audit.',
    { website },
  );
});

export const updateWebsiteController = asyncHandler(async (req, res) => {
  const website = await updateWebsite(
    requireUserId(req),
    String(req.params.id),
    req.body,
  );
  sendSuccess(res, HTTP_STATUS.OK, 'Website updated', { website });
});

export const pauseWebsiteController = asyncHandler(async (req, res) => {
  const website = await pauseWebsite(requireUserId(req), String(req.params.id));
  sendSuccess(res, HTTP_STATUS.OK, 'Website monitoring paused', { website });
});

export const resumeWebsiteController = asyncHandler(async (req, res) => {
  const website = await resumeWebsite(requireUserId(req), String(req.params.id));
  sendSuccess(res, HTTP_STATUS.OK, 'Website monitoring resumed', { website });
});

export const deleteWebsiteController = asyncHandler(async (req, res) => {
  const result = await softDeleteWebsite(requireUserId(req), String(req.params.id));
  sendSuccess(res, HTTP_STATUS.OK, 'Website removed', result);
});

export const listWebsiteAuditsController = asyncHandler(async (req, res) => {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 10);
  const data = await listAudits(requireUserId(req), {
    page,
    limit,
    websiteId: String(req.params.id),
  });
  sendSuccess(res, HTTP_STATUS.OK, 'Website audit history retrieved', data);
});

export const triggerWebsiteAuditController = asyncHandler(async (req, res) => {
  const result = await queueManualAudit(requireUserId(req), String(req.params.id));

  // Serverless fallback (Vercel or when ENABLE_BACKGROUND_JOBS=false):
  // execute the audit & AI recommendation inline so evaluators see real results immediately.
  if (!env.ENABLE_BACKGROUND_JOBS || process.env.VERCEL === '1') {
    const inlineWorkerId = generateWorkerId();
    const claimed = await claimAuditRunLock(result.auditRun._id.toString(), inlineWorkerId);

    if (claimed) {
      try {
        const execResult = await executeAudit(claimed._id.toString(), {
          lockOwner: inlineWorkerId,
          lockVersion: claimed.lockVersion,
        });

        if (execResult.status === 'completed' && env.AI_ENABLED && execResult.reportId) {
          await generateRecommendationsForReport(execResult.reportId).catch((err) => {
            console.warn('[inline-ai] Failed to generate AI recommendations:', err);
          });
        }

        sendSuccess(
          res,
          execResult.status === 'completed' ? HTTP_STATUS.OK : 202,
          execResult.status === 'completed'
            ? 'Audit completed successfully.'
            : execResult.errorMessage ?? 'Audit finished with issues.',
          {
            reused: result.reused,
            auditRun: {
              id: claimed._id.toString(),
              websiteId: claimed.websiteId.toString(),
              status: execResult.status,
              overallScore: execResult.overallScore ?? null,
              priority: claimed.priority,
              scheduledFor: claimed.scheduledFor,
              attemptCount: claimed.attemptCount,
            },
          },
        );
        return;
      } finally {
        await releaseAuditRunLock(claimed._id, inlineWorkerId, claimed.lockVersion);
      }
    }
  }

  await enqueueAuditJob(result.auditRun._id.toString(), result.auditRun.priority);

  sendSuccess(
    res,
    202,
    result.reused
      ? 'An audit is already queued or running for this website.'
      : 'Audit queued for background execution.',
    {
      reused: result.reused,
      auditRun: {
        id: result.auditRun._id.toString(),
        websiteId: result.auditRun.websiteId.toString(),
        status: result.auditRun.status,
        priority: result.auditRun.priority,
        scheduledFor: result.auditRun.scheduledFor,
        attemptCount: result.auditRun.attemptCount,
      },
    },
  );
});
