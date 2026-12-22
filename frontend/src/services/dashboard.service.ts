import { apiClient } from '@/lib/api-client';
import type { ApiSuccessResponse } from '@/types/api';
import type {
  AuditListItem,
  AuditRunStatus,
  BillingSubscriptionResponse,
  BillingUsage,
  DashboardOverviewResponse,
  HealthTrendPoint,
  PaginationMeta,
  PriorityLevel,
  RecommendationCategory,
  RecommendationsResponse,
  WebsiteDetailResponse,
  WebsiteStatus,
  WebsiteSummary,
} from '@/types/dashboard';

export async function fetchDashboardOverview(): Promise<DashboardOverviewResponse> {
  const res = await apiClient.get<ApiSuccessResponse<DashboardOverviewResponse>>(
    '/dashboard/overview',
  );
  return res.data.data;
}

export async function fetchHealthTrends(
  days = 30,
): Promise<{ days: number; points: HealthTrendPoint[] }> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ days: number; points: HealthTrendPoint[] }>
  >('/dashboard/health-trends', { params: { days } });
  return res.data.data;
}

export async function fetchWebsites(params: {
  page?: number;
  limit?: number;
  search?: string;
  status?: WebsiteStatus;
}): Promise<{
  items: WebsiteSummary[];
  pagination: PaginationMeta;
  usage: BillingUsage;
}> {
  const res = await apiClient.get<
    ApiSuccessResponse<{
      items: WebsiteSummary[];
      pagination: PaginationMeta;
      usage: BillingUsage;
    }>
  >('/websites', { params });
  return res.data.data;
}

export async function fetchWebsiteDetail(id: string): Promise<WebsiteDetailResponse> {
  const res = await apiClient.get<ApiSuccessResponse<WebsiteDetailResponse>>(
    `/websites/${id}`,
  );
  return res.data.data;
}

export async function createWebsiteRequest(payload: {
  name: string;
  url: string;
  scheduleIntervalMinutes: number;
}): Promise<WebsiteSummary> {
  const res = await apiClient.post<ApiSuccessResponse<{ website: WebsiteSummary }>>(
    '/websites',
    payload,
  );
  return res.data.data.website;
}

export async function updateWebsiteRequest(
  id: string,
  payload: { name?: string; scheduleIntervalMinutes?: number },
): Promise<WebsiteSummary> {
  const res = await apiClient.patch<ApiSuccessResponse<{ website: WebsiteSummary }>>(
    `/websites/${id}`,
    payload,
  );
  return res.data.data.website;
}

export async function pauseWebsiteRequest(id: string): Promise<WebsiteSummary> {
  const res = await apiClient.post<ApiSuccessResponse<{ website: WebsiteSummary }>>(
    `/websites/${id}/pause`,
  );
  return res.data.data.website;
}

export async function resumeWebsiteRequest(id: string): Promise<WebsiteSummary> {
  const res = await apiClient.post<ApiSuccessResponse<{ website: WebsiteSummary }>>(
    `/websites/${id}/resume`,
  );
  return res.data.data.website;
}

export async function deleteWebsiteRequest(id: string): Promise<void> {
  await apiClient.delete(`/websites/${id}`);
}

export async function triggerWebsiteAuditRequest(id: string): Promise<{
  reused: boolean;
  auditRun: { id: string; status: AuditRunStatus; scheduledFor: string };
}> {
  const res = await apiClient.post<
    ApiSuccessResponse<{
      reused: boolean;
      auditRun: { id: string; status: AuditRunStatus; scheduledFor: string };
    }>
  >(`/websites/${id}/audits`);
  return res.data.data;
}

export async function fetchAudits(params: {
  page?: number;
  limit?: number;
  websiteId?: string;
  status?: AuditRunStatus;
}): Promise<{ items: AuditListItem[]; pagination: PaginationMeta }> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ items: AuditListItem[]; pagination: PaginationMeta }>
  >('/audits', { params });
  return res.data.data;
}

export async function fetchRecommendations(params: {
  page?: number;
  limit?: number;
  websiteId?: string;
  category?: RecommendationCategory;
  priority?: PriorityLevel;
}): Promise<RecommendationsResponse> {
  const res = await apiClient.get<ApiSuccessResponse<RecommendationsResponse>>(
    '/recommendations',
    { params },
  );
  return res.data.data;
}

export async function fetchBillingSubscription(): Promise<BillingSubscriptionResponse> {
  const res = await apiClient.get<ApiSuccessResponse<BillingSubscriptionResponse>>(
    '/billing/subscription',
  );
  return res.data.data;
}

export async function fetchBillingUsage(): Promise<BillingUsage> {
  const res = await apiClient.get<ApiSuccessResponse<BillingUsage>>('/billing/usage');
  return res.data.data;
}

export interface BillingPlansResponse {
  providerMode: 'test' | 'mock';
  provider: 'razorpay' | 'mock';
  currency: string;
  razorpayKeyId: string | null;
  plans: Array<{
    plan: 'free' | 'pro' | 'business';
    displayName: string;
    maxWebsites: number | null;
    minAuditIntervalMinutes: number;
    aiRecommendationsEnabled: boolean;
    priorityQueue: boolean;
    demoMonthlyPriceMinor: number;
    currency: 'INR';
  }>;
}

export interface CheckoutSessionResponse {
  reused: boolean;
  providerMode: 'test' | 'mock';
  provider: 'razorpay' | 'mock';
  keyId: string | null;
  subscriptionId: string;
  plan: 'pro' | 'business';
  amount: number;
  currency: string;
  shortUrl?: string | null;
  mockCheckout?: {
    paymentId: string;
    signature: string;
  };
}

export async function fetchBillingPlans(): Promise<BillingPlansResponse> {
  const res = await apiClient.get<ApiSuccessResponse<BillingPlansResponse>>(
    '/billing/plans',
  );
  return res.data.data;
}

export async function createCheckoutRequest(
  plan: 'pro' | 'business',
): Promise<CheckoutSessionResponse> {
  const res = await apiClient.post<ApiSuccessResponse<CheckoutSessionResponse>>(
    '/billing/checkout',
    { plan },
  );
  return res.data.data;
}

export async function verifyCheckoutRequest(payload: {
  razorpayPaymentId: string;
  razorpaySubscriptionId: string;
  razorpaySignature: string;
}): Promise<BillingSubscriptionResponse> {
  const res = await apiClient.post<ApiSuccessResponse<BillingSubscriptionResponse>>(
    '/billing/verify',
    payload,
  );
  return res.data.data;
}

export async function changePlanRequest(plan: 'free' | 'pro' | 'business'): Promise<{
  action: 'checkout_required' | 'downgraded';
  checkout?: CheckoutSessionResponse;
  billing?: BillingSubscriptionResponse;
}> {
  const res = await apiClient.post<
    ApiSuccessResponse<{
      action: 'checkout_required' | 'downgraded';
      checkout?: CheckoutSessionResponse;
      billing?: BillingSubscriptionResponse;
    }>
  >('/billing/change-plan', { plan });
  return res.data.data;
}

export async function cancelSubscriptionRequest(
  cancelAtCycleEnd = true,
): Promise<BillingSubscriptionResponse> {
  const res = await apiClient.post<ApiSuccessResponse<BillingSubscriptionResponse>>(
    '/billing/cancel',
    { cancelAtCycleEnd },
  );
  return res.data.data;
}

export async function fetchPayments(params: { page?: number; limit?: number }): Promise<{
  items: Array<{
    id: string;
    provider: string;
    providerPaymentId: string | null;
    amount: number;
    currency: string;
    status: 'pending' | 'successful' | 'failed' | 'refunded';
    failureReason: string | null;
    paidAt: string | null;
    createdAt: string;
  }>;
  pagination: PaginationMeta;
}> {
  const res = await apiClient.get<
    ApiSuccessResponse<{
      items: Array<{
        id: string;
        provider: string;
        providerPaymentId: string | null;
        amount: number;
        currency: string;
        status: 'pending' | 'successful' | 'failed' | 'refunded';
        failureReason: string | null;
        paidAt: string | null;
        createdAt: string;
      }>;
      pagination: PaginationMeta;
    }>
  >('/billing/payments', { params });
  return res.data.data;
}
