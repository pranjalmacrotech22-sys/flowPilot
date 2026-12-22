export interface ApiMeta {
  timestamp: string;
  requestId?: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  message: string;
  data: T;
  meta: ApiMeta;
}

export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  };
  meta: ApiMeta;
}

export type DatabaseConnectionState =
  | 'connected'
  | 'connecting'
  | 'disconnecting'
  | 'disconnected';

export interface HealthStatusData {
  status: 'ok' | 'degraded';
  service: string;
  version: string;
  environment: string;
  uptimeSeconds: number;
  database: {
    status: DatabaseConnectionState;
    configured: boolean;
  };
  timestamp: string;
}
