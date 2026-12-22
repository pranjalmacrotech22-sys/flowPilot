const DEFAULT_API_BASE_URL = 'http://localhost:5000/api/v1';

export const clientEnv = {
  apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || DEFAULT_API_BASE_URL,
  appName: process.env.NEXT_PUBLIC_APP_NAME?.trim() || 'FlowPilot',
} as const;
