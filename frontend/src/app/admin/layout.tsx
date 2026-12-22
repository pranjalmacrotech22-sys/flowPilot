import type { ReactNode } from 'react';
import { AdminShell } from '@/components/admin/admin-shell';
import { ProtectedRoute } from '@/components/auth/route-guard';

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoute allowedRoles={['admin']}>
      <AdminShell>{children}</AdminShell>
    </ProtectedRoute>
  );
}
