import { apiClient, performSingleFlightRefresh, setAccessToken } from '@/lib/api-client';
import type { ApiSuccessResponse } from '@/types/api';
import type {
  AuthSessionPayload,
  AuthSubscription,
  AuthUser,
  LoginPayload,
  RegisterPayload,
  ResetPasswordPayload,
} from '@/types/auth';

export async function registerRequest(payload: RegisterPayload): Promise<AuthSessionPayload> {
  const response = await apiClient.post<ApiSuccessResponse<AuthSessionPayload>>(
    '/auth/register',
    payload,
  );
  setAccessToken(response.data.data.accessToken);
  return response.data.data;
}

export async function loginRequest(payload: LoginPayload): Promise<AuthSessionPayload> {
  const response = await apiClient.post<ApiSuccessResponse<AuthSessionPayload>>(
    '/auth/login',
    payload,
  );
  setAccessToken(response.data.data.accessToken);
  return response.data.data;
}

export async function refreshSessionRequest(): Promise<AuthSessionPayload | null> {
  return performSingleFlightRefresh();
}

export async function logoutRequest(): Promise<void> {
  try {
    await apiClient.post<ApiSuccessResponse<null>>('/auth/logout');
  } finally {
    setAccessToken(null);
  }
}

export async function logoutAllRequest(): Promise<void> {
  try {
    await apiClient.post<ApiSuccessResponse<null>>('/auth/logout-all');
  } finally {
    setAccessToken(null);
  }
}

export async function forgotPasswordRequest(email: string): Promise<string> {
  const response = await apiClient.post<ApiSuccessResponse<null>>(
    '/auth/forgot-password',
    { email },
  );
  return response.data.message;
}

export async function resetPasswordRequest(payload: ResetPasswordPayload): Promise<string> {
  const response = await apiClient.post<ApiSuccessResponse<null>>(
    '/auth/reset-password',
    payload,
  );
  return response.data.message;
}

export async function getMeRequest(): Promise<{
  user: AuthUser;
  subscription: AuthSubscription;
}> {
  const response = await apiClient.get<
    ApiSuccessResponse<{ user: AuthUser; subscription: AuthSubscription }>
  >('/auth/me');
  return response.data.data;
}

export async function updateProfileRequest(name: string): Promise<AuthUser> {
  const response = await apiClient.patch<ApiSuccessResponse<{ user: AuthUser }>>(
    '/auth/profile',
    { name },
  );
  return response.data.data.user;
}

export async function changePasswordRequest(payload: {
  currentPassword: string;
  newPassword: string;
}): Promise<string> {
  const response = await apiClient.post<ApiSuccessResponse<null>>(
    '/auth/change-password',
    payload,
  );
  return response.data.message;
}
