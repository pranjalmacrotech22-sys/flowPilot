import type { Request } from 'express';
import { HTTP_STATUS } from '../constants/http';
import type {
  AIRecommendationCategory,
  AuditRunStatus,
  PriorityLevel,
  WebsiteStatus,
} from '../constants/domain';
import {
  getAuditDetail,
  getBillingSubscription,
  getBillingUsage,
  getDashboardOverview,
  getHealthTrends,
  getRecentAudits,
  getWebsiteDetail,
  listAudits,
  listRecommendations,
  listWebsites,
} from '../services/dashboard.service';
import { sendSuccess } from '../utils/api-response';
import { AppError } from '../utils/app-error';
import { asyncHandler } from '../utils/async-handler';

function requireUserId(req: Request): string {
  if (!req.user) {
    throw AppError.unauthorized();
  }
  return req.user.id;
}

export const dashboardOverviewController = asyncHandler(async (req, res) => {
  const data = await getDashboardOverview(requireUserId(req));
  sendSuccess(res, HTTP_STATUS.OK, 'Dashboard overview retrieved', data);
});

export const healthTrendsController = asyncHandler(async (req, res) => {
  const days = Number(req.query.days ?? 30);
  const data = await getHealthTrends(requireUserId(req), days);
  sendSuccess(res, HTTP_STATUS.OK, 'Health trends retrieved', data);
});

export const recentAuditsController = asyncHandler(async (req, res) => {
  const limit = Number(req.query.limit ?? 6);
  const items = await getRecentAudits(requireUserId(req), limit);
  sendSuccess(res, HTTP_STATUS.OK, 'Recent audits retrieved', { items });
});

export const listWebsitesController = asyncHandler(async (req, res) => {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 10);
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const status = typeof req.query.status === 'string' ? (req.query.status as WebsiteStatus) : undefined;

  const data = await listWebsites(requireUserId(req), { page, limit, search, status });
  sendSuccess(res, HTTP_STATUS.OK, 'Websites retrieved', data);
});

export const getWebsiteDetailController = asyncHandler(async (req, res) => {
  const data = await getWebsiteDetail(requireUserId(req), String(req.params.id));
  sendSuccess(res, HTTP_STATUS.OK, 'Website details retrieved', data);
});

export const listAuditsController = asyncHandler(async (req, res) => {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 10);
  const websiteId = typeof req.query.websiteId === 'string' ? req.query.websiteId : undefined;
  const status = typeof req.query.status === 'string' ? (req.query.status as AuditRunStatus) : undefined;
  const from = typeof req.query.from === 'string' ? req.query.from : undefined;
  const to = typeof req.query.to === 'string' ? req.query.to : undefined;

  const data = await listAudits(requireUserId(req), {
    page,
    limit,
    websiteId,
    status,
    from,
    to,
  });
  sendSuccess(res, HTTP_STATUS.OK, 'Audits retrieved', data);
});

export const getAuditDetailController = asyncHandler(async (req, res) => {
  const data = await getAuditDetail(requireUserId(req), String(req.params.id));
  sendSuccess(res, HTTP_STATUS.OK, 'Audit details retrieved', data);
});

export const getAuditReportController = asyncHandler(async (req, res) => {
  const data = await getAuditDetail(requireUserId(req), String(req.params.id));
  sendSuccess(res, HTTP_STATUS.OK, 'Audit report retrieved', {
    audit: data.audit,
    report: data.report,
  });
});

export const getWebsiteLatestReportController = asyncHandler(async (req, res) => {
  const data = await getWebsiteDetail(requireUserId(req), String(req.params.id));
  sendSuccess(res, HTTP_STATUS.OK, 'Latest website report retrieved', {
    website: data.website,
    report: data.latestReport,
  });
});

export const listRecommendationsController = asyncHandler(async (req, res) => {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 10);
  const websiteId = typeof req.query.websiteId === 'string' ? req.query.websiteId : undefined;
  const category =
    typeof req.query.category === 'string'
      ? (req.query.category as AIRecommendationCategory)
      : undefined;
  const priority =
    typeof req.query.priority === 'string'
      ? (req.query.priority as PriorityLevel)
      : undefined;

  const data = await listRecommendations(requireUserId(req), {
    page,
    limit,
    websiteId,
    category,
    priority,
  });
  sendSuccess(res, HTTP_STATUS.OK, 'Recommendations retrieved', data);
});

export const billingSubscriptionController = asyncHandler(async (req, res) => {
  const data = await getBillingSubscription(requireUserId(req));
  sendSuccess(res, HTTP_STATUS.OK, 'Subscription details retrieved', data);
});

export const billingUsageController = asyncHandler(async (req, res) => {
  const data = await getBillingUsage(requireUserId(req));
  sendSuccess(res, HTTP_STATUS.OK, 'Billing usage retrieved', data);
});
