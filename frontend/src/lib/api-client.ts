import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { clientEnv } from './env';
import type { ApiErrorResponse, ApiSuccessResponse } from '@/types/api';
import type { AuthSessionPayload } from '@/types/auth';

export class ApiClientError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 0, code = 'NETWORK_ERROR') {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

interface RetriableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

// Access tokens live strictly in memory — never in localStorage or sessionStorage.
let inMemoryAccessToken: string | null = null;
let refreshPromise: Promise<AuthSessionPayload | null> | null = null;
let onSessionLostCallback: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setOnSessionLost(handler: (() => void) | null): void {
  onSessionLostCallback = handler;
}

export const apiClient = axios.create({
  baseURL: clientEnv.apiBaseUrl,
  timeout: 10_000,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
});

// Separate bare client used exclusively for refresh requests to avoid interceptor loops.
const refreshClient = axios.create({
  baseURL: clientEnv.apiBaseUrl,
  timeout: 10_000,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
});

const AUTH_NO_REFRESH_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
];

const IDEMPOTENT_METHODS = new Set(['get', 'head', 'options']);

export function performSingleFlightRefresh(): Promise<AuthSessionPayload | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = refreshClient
    .post<ApiSuccessResponse<AuthSessionPayload>>('/auth/refresh')
    .then((response) => {
      const payload = response.data.data;
      setAccessToken(payload.accessToken);
      return payload;
    })
    .catch(() => {
      setAccessToken(null);
      return null;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
}

apiClient.interceptors.request.use((config) => {
  if (inMemoryAccessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }
  return config;
});

function normalizeAxiosError(error: unknown): ApiClientError {
  if (axios.isAxiosError<ApiErrorResponse>(error)) {
    const statusCode = error.response?.status ?? 0;
    const apiError = error.response?.data?.error;

    if (apiError) {
      return new ApiClientError(apiError.message, statusCode, apiError.code);
    }

    if (error.code === AxiosError.ECONNABORTED) {
      return new ApiClientError(
        'Request timed out. Please check if the API is running.',
        0,
        'TIMEOUT',
      );
    }

    return new ApiClientError(
      error.message || 'Unable to reach the FlowPilot API server.',
      statusCode,
      'NETWORK_ERROR',
    );
  }

  const fallbackMessage =
    error instanceof Error ? error.message : 'An unexpected error occurred.';
  return new ApiClientError(fallbackMessage, 0, 'UNKNOWN_ERROR');
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (axios.isAxiosError<ApiErrorResponse>(error) && error.config) {
      const originalConfig = error.config as RetriableRequestConfig;
      const status = error.response?.status;
      const url = originalConfig.url ?? '';
      const method = (originalConfig.method ?? 'get').toLowerCase();

      const skipRefresh = AUTH_NO_REFRESH_PATHS.some((path) => url.startsWith(path));

      if (status === 401 && !originalConfig._retry && !skipRefresh) {
        originalConfig._retry = true;
        const refreshed = await performSingleFlightRefresh();

        if (!refreshed) {
          onSessionLostCallback?.();
          return Promise.reject(normalizeAxiosError(error));
        }

        // Only auto-retry safe idempotent requests after token refresh
        if (IDEMPOTENT_METHODS.has(method)) {
          originalConfig.headers.Authorization = `Bearer ${refreshed.accessToken}`;
          return apiClient(originalConfig);
        }
      }
    }

    return Promise.reject(normalizeAxiosError(error));
  },
);
