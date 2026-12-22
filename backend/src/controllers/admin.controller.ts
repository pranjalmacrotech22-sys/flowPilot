import { HTTP_STATUS } from '../constants/http';
import {
  listAdminActivities,
} from '../services/admin/admin-activity.service';
import {
  getAdminAISummary,
  listAdminAIGenerations,
} from '../services/admin/admin-ai.service';
import {
  getAdminSubscriptionDetail,
  listAdminPayments,
  listAdminSubscriptions,
} from '../services/admin/admin-billing.service';
import {
  getAdminAnalytics,
  getAdminOverview,
} from '../services/admin/admin-dashboard.service';
import { getAdminSystemHealth } from '../services/admin/admin-health.service';
import {
  getAdminAuditDetail,
  getAdminJobsSummary,
  getAdminWebsiteDetail,
  listAdminAudits,
  listAdminFailedJobs,
  listAdminWebsites,
} from '../services/admin/admin-jobs.service';
import {
  getAdminUserDetail,
  listAdminUsers,
  updateAdminUserStatus,
} from '../services/admin/admin-user.service';
import { AppError } from '../utils/app-error';
import { sendSuccess } from '../utils/api-response';
import { asyncHandler } from '../utils/async-handler';
import {
  adminAIGenerationsQuerySchema,
  adminActivityQuerySchema,
  adminAnalyticsQuerySchema,
  adminAuditsQuerySchema,
  adminIdParamSchema,
  adminPaginationSchema,
  adminPaymentsQuerySchema,
  adminSubscriptionsQuerySchema,
  adminUsersQuerySchema,
  adminWebsitesQuerySchema,
  updateAdminUserStatusSchema,
} from '../validators/admin.validator';

export const getAdminOverviewController = asyncHandler(async (_req, res) => {
  const data = await getAdminOverview();
  sendSuccess(res, HTTP_STATUS.OK, 'Admin overview fetched', data);
});

export const getAdminAnalyticsController = asyncHandler(async (req, res) => {
  const query = adminAnalyticsQuerySchema.parse(req.query);
  const data = await getAdminAnalytics(query.days);
  sendSuccess(res, HTTP_STATUS.OK, 'Admin analytics fetched', data);
});

export const listAdminActivitiesController = asyncHandler(async (req, res) => {
  const query = adminActivityQuerySchema.parse(req.query);
  const data = await listAdminActivities(query);
  sendSuccess(res, HTTP_STATUS.OK, 'Admin activity logs fetched', data);
});

export const listAdminUsersController = asyncHandler(async (req, res) => {
  const query = adminUsersQuerySchema.parse(req.query);
  const data = await listAdminUsers(query);
  sendSuccess(res, HTTP_STATUS.OK, 'Users fetched', data);
});

export const getAdminUserDetailController = asyncHandler(async (req, res) => {
  const { id } = adminIdParamSchema.parse(req.params);
  const data = await getAdminUserDetail(id);
  sendSuccess(res, HTTP_STATUS.OK, 'User details fetched', data);
});

export const updateAdminUserStatusController = asyncHandler(async (req, res) => {
  const actorUserId = req.user?.id;
  if (!actorUserId) {
    throw AppError.unauthorized('Authentication required');
  }

  const { id } = adminIdParamSchema.parse(req.params);
  const body = updateAdminUserStatusSchema.parse(req.body);
  const requestId =
    typeof req.headers['x-request-id'] === 'string'
      ? req.headers['x-request-id']
      : null;

  const data = await updateAdminUserStatus({
    actorUserId,
    targetUserId: id,
    status: body.status,
    reason: body.reason,
    requestId,
  });

  const message = data.changed
    ? body.status === 'disabled'
      ? 'User account disabled'
      : 'User account enabled'
    : 'User account already in requested status';

  sendSuccess(res, HTTP_STATUS.OK, message, data);
});

export const listAdminSubscriptionsController = asyncHandler(async (req, res) => {
  const query = adminSubscriptionsQuerySchema.parse(req.query);
  const data = await listAdminSubscriptions(query);
  sendSuccess(res, HTTP_STATUS.OK, 'Subscriptions fetched', data);
});

export const getAdminSubscriptionDetailController = asyncHandler(async (req, res) => {
  const { id } = adminIdParamSchema.parse(req.params);
  const data = await getAdminSubscriptionDetail(id);
  sendSuccess(res, HTTP_STATUS.OK, 'Subscription details fetched', data);
});

export const listAdminPaymentsController = asyncHandler(async (req, res) => {
  const query = adminPaymentsQuerySchema.parse(req.query);
  const data = await listAdminPayments(query);
  sendSuccess(res, HTTP_STATUS.OK, 'Payments fetched', data);
});

export const listAdminWebsitesController = asyncHandler(async (req, res) => {
  const query = adminWebsitesQuerySchema.parse(req.query);
  const data = await listAdminWebsites(query);
  sendSuccess(res, HTTP_STATUS.OK, 'Websites fetched', data);
});

export const getAdminWebsiteDetailController = asyncHandler(async (req, res) => {
  const { id } = adminIdParamSchema.parse(req.params);
  const data = await getAdminWebsiteDetail(id);
  sendSuccess(res, HTTP_STATUS.OK, 'Website details fetched', data);
});

export const listAdminAuditsController = asyncHandler(async (req, res) => {
  const query = adminAuditsQuerySchema.parse(req.query);
  const data = await listAdminAudits(query);
  sendSuccess(res, HTTP_STATUS.OK, 'Audits fetched', data);
});

export const getAdminAuditDetailController = asyncHandler(async (req, res) => {
  const { id } = adminIdParamSchema.parse(req.params);
  const data = await getAdminAuditDetail(id);
  sendSuccess(res, HTTP_STATUS.OK, 'Audit details fetched', data);
});

export const getAdminJobsSummaryController = asyncHandler(async (_req, res) => {
  const data = await getAdminJobsSummary();
  sendSuccess(res, HTTP_STATUS.OK, 'Job summary fetched', data);
});

export const listAdminFailedJobsController = asyncHandler(async (req, res) => {
  const query = adminPaginationSchema.parse(req.query);
  const data = await listAdminFailedJobs(query.page, query.limit);
  sendSuccess(res, HTTP_STATUS.OK, 'Failed jobs fetched', data);
});

export const getAdminAISummaryController = asyncHandler(async (_req, res) => {
  const data = await getAdminAISummary();
  sendSuccess(res, HTTP_STATUS.OK, 'AI summary fetched', data);
});

export const listAdminAIGenerationsController = asyncHandler(async (req, res) => {
  const query = adminAIGenerationsQuerySchema.parse(req.query);
  const data = await listAdminAIGenerations(query);
  sendSuccess(res, HTTP_STATUS.OK, 'AI generations fetched', data);
});

export const getAdminSystemHealthController = asyncHandler(async (_req, res) => {
  const data = await getAdminSystemHealth();
  sendSuccess(res, HTTP_STATUS.OK, 'System health fetched', data);
});
