'use client';

import { ShieldCheck } from 'lucide-react';
import { ProtectedRoute } from '@/components/auth/route-guard';
import { PageHeader } from '@/components/dashboard/dashboard-widgets';
import { EmptyState } from '@/components/shared/empty-state';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

function AdminContent() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin Panel"
        description="Administrative user management foundation. Restricted to authorized administrators."
      />

      <Card>
        <CardHeader>
          <CardTitle>User Management</CardTitle>
          <CardDescription>
            User search, account status toggles, and plan inspection will be connected to
            secure admin APIs in a later phase.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={ShieldCheck}
            title="Admin controls pending backend implementation"
            description="Role-based access control is active on both frontend and backend (/api/v1/admin/verify). Full user management actions will be enabled in a future phase without exposing fabricated records."
          />
        </CardContent>
      </Card>
    </div>
  );
}

export default function AdminPage() {
  return (
    <ProtectedRoute allowedRoles={['admin']}>
      <AdminContent />
    </ProtectedRoute>
  );
}
