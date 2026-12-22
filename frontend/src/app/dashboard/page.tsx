'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LogOut, Shield, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import { ProtectedRoute } from '@/components/auth/route-guard';
import { BrandMark } from '@/components/shared/brand-mark';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useAuth } from '@/providers/auth-provider';

function DashboardContent() {
  const { user, subscription, logout, logoutAll } = useAuth();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await logout();
      toast.success('Signed out');
      router.replace('/login');
    } finally {
      setSigningOut(false);
    }
  };

  const handleLogoutAll = async () => {
    setSigningOut(true);
    try {
      await logoutAll();
      toast.success('Signed out from all devices');
      router.replace('/login');
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-10 border-b border-border bg-card">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between px-4 sm:px-6">
          <BrandMark />
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleLogout()}
              disabled={signingOut}
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Log out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Account Dashboard
          </h1>
          <p className="text-sm text-muted-foreground">
            Authenticated session verified. Website management and audit analytics will be
            added in Phase 4.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <UserCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                Account Profile
              </CardTitle>
              <CardDescription>Live details from your MongoDB account record.</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="space-y-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted-foreground">Name</dt>
                  <dd className="font-medium text-foreground">{user?.name}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted-foreground">Email</dt>
                  <dd className="font-medium text-foreground">{user?.email}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted-foreground">Status</dt>
                  <dd>
                    <Badge variant={user?.status === 'active' ? 'success' : 'destructive'}>
                      {user?.status}
                    </Badge>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted-foreground">Role</dt>
                  <dd className="font-medium capitalize text-foreground">{user?.role}</dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Shield className="h-4 w-4 text-primary" aria-hidden="true" />
                Subscription Plan
              </CardTitle>
              <CardDescription>Server-enforced plan entitlements.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <dl className="space-y-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted-foreground">Current plan</dt>
                  <dd>
                    <Badge variant="default" className="capitalize">
                      {subscription?.effectivePlan ?? 'free'}
                    </Badge>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted-foreground">Subscription status</dt>
                  <dd className="font-medium capitalize text-foreground">
                    {subscription?.status ?? 'active'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted-foreground">Website limit</dt>
                  <dd className="font-medium text-foreground">
                    {subscription?.limits.maxWebsites === null
                      ? 'Unlimited'
                      : (subscription?.limits.maxWebsites ?? 1)}
                  </dd>
                </div>
              </dl>

              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => void handleLogoutAll()}
                disabled={signingOut}
              >
                Sign out from all devices
              </Button>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <ProtectedRoute>
      <DashboardContent />
    </ProtectedRoute>
  );
}
