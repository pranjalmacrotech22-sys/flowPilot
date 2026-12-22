'use client';

import { useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

interface UserStatusDialogProps {
  open: boolean;
  userName: string;
  userEmail: string;
  targetStatus: 'active' | 'disabled';
  recurringBillingActive?: boolean;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirm: (reason?: string) => void;
}

export function UserStatusDialog({
  open,
  userName,
  userEmail,
  targetStatus,
  recurringBillingActive = false,
  isSubmitting,
  onClose,
  onConfirm,
}: UserStatusDialogProps) {
  const [reason, setReason] = useState('');
  if (!open) return null;

  const isDisabling = targetStatus === 'disabled';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-status-dialog-title"
    >
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader>
          <div className="flex items-center gap-2">
            {isDisabling ? (
              <AlertTriangle className="h-5 w-5 text-destructive" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-5 w-5 text-success" aria-hidden="true" />
            )}
            <CardTitle id="user-status-dialog-title">
              {isDisabling ? 'Disable user account?' : 'Enable user account?'}
            </CardTitle>
          </div>
          <CardDescription>
            {userName} ({userEmail})
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4 text-sm text-muted-foreground">
          {isDisabling ? (
            <>
              <p>
                Disabling this account will immediately revoke all active sessions, block
                future logins, cancel queued audits, and prevent workers from processing new
                audits or AI jobs for this user. Historical records will be preserved.
              </p>
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <strong>Billing note:</strong> Disabling an account does{' '}
                <strong>not</strong> automatically cancel any recurring Razorpay
                subscription.
                {recurringBillingActive
                  ? ' This user currently has an active recurring paid subscription.'
                  : ''}
              </div>
            </>
          ) : (
            <p>
              Re-enabling this account restores login access. Previously revoked sessions
              stay revoked. Existing manual and plan-limit website pauses are preserved, and
              current subscription entitlements apply immediately.
            </p>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="status-reason"
              className="block text-xs font-medium text-foreground"
            >
              Administrative reason (optional)
            </label>
            <textarea
              id="status-reason"
              rows={3}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                isDisabling
                  ? 'e.g. Policy violation or requested suspension'
                  : 'e.g. Issue resolved, restoring access'
              }
              className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        </CardContent>

        <CardFooter className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            variant={isDisabling ? 'destructive' : 'default'}
            size="sm"
            disabled={isSubmitting}
            onClick={() => onConfirm(reason.trim() || undefined)}
          >
            {isSubmitting
              ? 'Updating…'
              : isDisabling
                ? 'Disable account'
                : 'Enable account'}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
