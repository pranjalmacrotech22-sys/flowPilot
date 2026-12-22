'use client';

import { Button } from '@/components/ui/button';

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  return (
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center bg-slate-50 p-6 font-sans text-slate-900">
        <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-base font-semibold">Application error</h1>
          <p className="mt-2 text-sm text-slate-600">
            {error.message || 'A critical error occurred while rendering FlowPilot.'}
          </p>
          <Button onClick={reset} className="mt-4">
            Try again
          </Button>
        </div>
      </body>
    </html>
  );
}
