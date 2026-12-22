import { apiClient } from '@/lib/api-client';
import type { ApiSuccessResponse } from '@/types/api';
import type {
  AdminAIGenerationsResponse,
  AdminAISummaryResponse,
  AdminActivityResponse,
  AdminAnalyticsResponse,
  AdminAuditsResponse,
  AdminJobsSummaryResponse,
  AdminOverviewResponse,
  AdminPaymentsResponse,
  AdminSubscriptionsResponse,
  AdminSystemHealthResponse,
  AdminUserDetailResponse,
  AdminUsersResponse,
  AdminWebsitesResponse,
} from '@/types/admin';

export async function fetchAdminOverview(): Promise<AdminOverviewResponse> {
  const { data } = await apiClient.get<ApiSuccessResponse<AdminOverviewResponse>>(
    '/admin/overview',
  );
  return data.data;
}

export async function fetchAdminAnalytics(days: 7 | 30 | 90): Promise<AdminAnalyticsResponse> {
  const { data } = await apiClient.get<ApiSuccessResponse<AdminAnalyticsResponse>>(
    '/admin/analytics',
    { params: { days } },
  );
  return data.data;
}

export async function fetchAdminUsers(params: {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  role?: string;
  plan?: string;
  sortBy?: string;
  sortDir?: string;
}): Promise<AdminUsersResponse> {
  const { data } = await apiClient.get<ApiSuccessResponse<AdminUsersResponse>>(
    '/admin/users',
    { params },
  );
  return data.data;
}

export async function fetchAdminUserDetail(id: string): Promise<AdminUserDetailResponse> {
  const { data } = await apiClient.get<ApiSuccessResponse<AdminUserDetailResponse>>(
    `/admin/users/${id}`,
  );
  return data.data;
}

export async function updateAdminUserStatus(
  id: string,
  payload: { status: 'active' | 'disabled'; reason?: string },
): Promise<{
  user: { id: string; status: 'active' | 'disabled' };
  changed: boolean;
  revokedSessions: number;
  cancelledQueuedAudits: number;
  recurringBillingActive?: boolean;
}> {
  const { data } = await apiClient.patch<
    ApiSuccessResponse<{
      user: { id: string; status: 'active' | 'disabled' };
      changed: boolean;
      revokedSessions: number;
      cancelledQueuedAudits: number;
      recurringBillingActive?: boolean;
    }>
  >(`/admin/users/${id}/status`, payload);
  return data.data;
}

export async function fetchAdminSubscriptions(params: {
  page?: number;
  limit?: number;
  plan?: string;
  status?: string;
  search?: string;
}): Promise<AdminSubscriptionsResponse> {
  const { data } = await apiClient.get<ApiSuccessResponse<AdminSubscriptionsResponse>>(
    '/admin/subscriptions',
    { params },
  );
  return data.data;
}

export async function fetchAdminPayments(params: {
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
  days?: number;
}): Promise<AdminPaymentsResponse> {
  const { data } = await apiClient.get<ApiSuccessResponse<AdminPaymentsResponse>>(
    '/admin/payments',
    { params },
  );
  return data.data;
}

export async function fetchAdminWebsites(params: {
  page?: number;
  limit?: number;
  status?: string;
  plan?: string;
  filter?: string;
  search?: string;
}): Promise<AdminWebsitesResponse> {
  const { data } = await apiClient.get<ApiSuccessResponse<AdminWebsitesResponse>>(
    '/admin/websites',
    { params },
  );
  return data.data;
}

export async function fetchAdminAudits(params: {
  page?: number;
  limit?: number;
  status?: string;
  retryPending?: boolean;
  search?: string;
}): Promise<AdminAuditsResponse> {
  const { data } = await apiClient.get<ApiSuccessResponse<AdminAuditsResponse>>(
    '/admin/audits',
    { params },
  );
  return data.data;
}

export async function fetchAdminJobsSummary(): Promise<AdminJobsSummaryResponse> {
  const { data } = await apiClient.get<ApiSuccessResponse<AdminJobsSummaryResponse>>(
    '/admin/jobs/summary',
  );
  return data.data;
}

export async function fetchAdminFailedJobs(page = 1, limit = 15): Promise<AdminAuditsResponse> {
  const { data } = await apiClient.get<ApiSuccessResponse<AdminAuditsResponse>>(
    '/admin/jobs/failed',
    { params: { page, limit } },
  );
  return data.data;
}

export async function fetchAdminAISummary(): Promise<AdminAISummaryResponse> {
  const { data } = await apiClient.get<ApiSuccessResponse<AdminAISummaryResponse>>(
    '/admin/ai/summary',
  );
  return data.data;
}

export async function fetchAdminAIGenerations(params: {
  page?: number;
  limit?: number;
  status?: string;
  days?: number;
}): Promise<AdminAIGenerationsResponse> {
  const { data } = await apiClient.get<ApiSuccessResponse<AdminAIGenerationsResponse>>(
    '/admin/ai/generations',
    { params },
  );
  return data.data;
}

export async function fetchAdminSystemHealth(): Promise<AdminSystemHealthResponse> {
  const { data } = await apiClient.get<ApiSuccessResponse<AdminSystemHealthResponse>>(
    '/admin/system/health',
  );
  return data.data;
}

export async function fetchAdminActivities(params: {
  page?: number;
  limit?: number;
  action?: string;
  targetId?: string;
}): Promise<AdminActivityResponse> {
  const { data } = await apiClient.get<ApiSuccessResponse<AdminActivityResponse>>(
    '/admin/activity',
    { params },
  );
  return data.data;
}
