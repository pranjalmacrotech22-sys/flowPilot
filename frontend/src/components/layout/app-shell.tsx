'use client';

import Link from 'next/link';
import { BrandMark } from '@/components/shared/brand-mark';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { APP_META } from '@/constants/app';
import { cn } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const { isAuthenticated, isLoading } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-10 border-b border-border bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md">
              <BrandMark />
            </Link>
            <Badge variant="default" className="hidden sm:inline-flex">
              Phase 3 · Auth
            </Badge>
          </div>

          <nav className="flex items-center gap-2" aria-label="Primary navigation">
            {!isLoading && isAuthenticated ? (
              <Link
                href="/dashboard"
                className={cn(buttonVariants({ size: 'sm' }))}
              >
                Dashboard
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}
                >
                  Sign in
                </Link>
                <Link
                  href="/signup"
                  className={cn(buttonVariants({ size: 'sm' }))}
                >
                  Get started
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-10 sm:px-6 sm:py-14">
        {children}
      </main>

      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-1 px-4 py-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>{APP_META.name} · Edgelink Technology Technical Assessment</span>
          <span>Authentication &amp; Authorization · Next.js &amp; Express API</span>
        </div>
      </footer>
    </div>
  );
}
