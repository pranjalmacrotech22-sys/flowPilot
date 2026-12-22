'use client';

import { useEffect } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { ErrorState } from '@/components/shared/error-state';

interface ErrorBoundaryProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function ErrorBoundary({ error, reset }: ErrorBoundaryProps) {
  useEffect(() => {
    console.error('[ui] Route error boundary caught:', error);
  }, [error]);

  return (
    <AppShell>
      <ErrorState
        title="Unable to render this page"
        description={error.message || 'An unexpected client error occurred.'}
        onRetry={reset}
        retryLabel="Reload view"
      />
    </AppShell>
  );
}
