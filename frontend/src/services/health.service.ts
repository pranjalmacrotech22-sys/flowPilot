import { API_ENDPOINTS } from '@/constants/app';
import { apiClient } from '@/lib/api-client';
import type { ApiSuccessResponse, HealthStatusData } from '@/types/api';

export async function fetchHealthStatus(): Promise<ApiSuccessResponse<HealthStatusData>> {
  const response = await apiClient.get<ApiSuccessResponse<HealthStatusData>>(
    API_ENDPOINTS.health,
  );
  return response.data;
}
