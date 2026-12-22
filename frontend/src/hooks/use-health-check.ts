'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ApiClientError } from '@/lib/api-client';
import { fetchHealthStatus } from '@/services/health.service';
import type { HealthStatusData } from '@/types/api';

export interface HealthCheckState {
  data: HealthStatusData | null;
  message: string | null;
  error: string | null;
  isLoading: boolean;
  lastCheckedAt: Date | null;
  refetch: (notify?: boolean) => Promise<void>;
}

export function useHealthCheck(): HealthCheckState {
  const [data, setData] = useState<HealthStatusData | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(null);

  const refetch = useCallback(async (notify = false) => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetchHealthStatus();
      setData(response.data);
      setMessage(response.message);
      setLastCheckedAt(new Date());

      if (notify) {
        toast.success('Backend health check succeeded');
      }
    } catch (err) {
      const errorMessage =
        err instanceof ApiClientError
          ? err.message
          : 'Unable to connect to the backend API.';
      setData(null);
      setMessage(null);
      setError(errorMessage);
      setLastCheckedAt(new Date());

      if (notify) {
        toast.error(errorMessage);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refetch(false);
  }, [refetch]);

  return {
    data,
    message,
    error,
    isLoading,
    lastCheckedAt,
    refetch,
  };
}
