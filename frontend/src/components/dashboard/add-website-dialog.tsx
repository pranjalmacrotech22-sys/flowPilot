'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Spinner } from '@/components/shared/spinner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiClientError } from '@/lib/api-client';
import { formatInterval } from '@/lib/format';
import {
  createWebsiteRequest,
  updateWebsiteRequest,
} from '@/services/dashboard.service';
import type { SubscriptionPlan } from '@/types/auth';
import type { WebsiteSummary } from '@/types/dashboard';
import { ModalDialog } from './dashboard-widgets';

const INTERVAL_OPTIONS: Array<{ value: number; minPlan: SubscriptionPlan }> = [
  { value: 1440, minPlan: 'free' },
  { value: 720, minPlan: 'pro' },
  { value: 360, minPlan: 'pro' },
  { value: 60, minPlan: 'pro' },
  { value: 30, minPlan: 'business' },
  { value: 15, minPlan: 'business' },
];

const PLAN_RANK: Record<SubscriptionPlan, number> = {
  free: 0,
  pro: 1,
  business: 2,
};

export function AddWebsiteDialog({
  open,
  onClose,
  plan,
  onSuccess,
  editingWebsite,
}: {
  open: boolean;
  onClose: () => void;
  plan: SubscriptionPlan;
  onSuccess?: () => void;
  editingWebsite?: WebsiteSummary | null;
}) {
  const isEditing = Boolean(editingWebsite);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [interval, setInterval] = useState(1440);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingWebsite) {
      setName(editingWebsite.name);
      setUrl(editingWebsite.url);
      setInterval(editingWebsite.scheduleIntervalMinutes);
    } else {
      setName('');
      setUrl('');
      setInterval(plan === 'business' ? 60 : 1440);
    }
  }, [open, editingWebsite, plan]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Please enter a display name for the website.');
      return;
    }

    if (!isEditing && !url.trim()) {
      setError('Please enter a public website URL (e.g. https://example.com).');
      return;
    }

    setIsSubmitting(true);
    try {
      if (isEditing && editingWebsite) {
        await updateWebsiteRequest(editingWebsite.id, {
          name: name.trim(),
          scheduleIntervalMinutes: interval,
        });
        toast.success('Website updated');
      } else {
        await createWebsiteRequest({
          name: name.trim(),
          url: url.trim(),
          scheduleIntervalMinutes: interval,
        });
        toast.success('Website verified and added. Awaiting its first audit.');
      }
      onSuccess?.();
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to save website. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={isSubmitting ? () => {} : onClose}
      title={isEditing ? 'Edit website' : 'Add website'}
      description={
        isEditing
          ? 'Update the display name or audit frequency. To monitor a different URL, add it as a new website.'
          : 'FlowPilot verifies DNS, TLS, and SSRF safety before saving your website.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? (
          <div
            role="alert"
            className="rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2.5 text-sm text-destructive"
          >
            {error}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="website-name">Website name</Label>
          <Input
            id="website-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="My Company Website"
            disabled={isSubmitting}
          />
        </div>

        {!isEditing ? (
          <div className="space-y-1.5">
            <Label htmlFor="website-url">Website URL</Label>
            <Input
              id="website-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              disabled={isSubmitting}
            />
            <p className="text-xs text-muted-foreground">
              Public HTTP/HTTPS URLs only. Private, local, and non-standard port targets are blocked.
            </p>
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="website-interval">Audit frequency</Label>
          <select
            id="website-interval"
            value={interval}
            onChange={(e) => setInterval(Number(e.target.value))}
            disabled={isSubmitting}
            className="flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {INTERVAL_OPTIONS.map((opt) => {
              const allowed = PLAN_RANK[plan] >= PLAN_RANK[opt.minPlan];
              return (
                <option key={opt.value} value={opt.value} disabled={!allowed}>
                  {formatInterval(opt.value)}
                  {!allowed ? ` (${opt.minPlan} plan required)` : ''}
                </option>
              );
            })}
          </select>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2">
          <Link
            href="/dashboard/billing"
            onClick={onClose}
            className="text-xs font-medium text-primary hover:underline"
          >
            Compare plans
          </Link>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Spinner
                    className="text-primary-foreground"
                    label={isEditing ? 'Saving' : 'Validating URL'}
                  />
                  {isEditing ? 'Saving...' : 'Validating...'}
                </>
              ) : isEditing ? (
                'Save changes'
              ) : (
                'Verify & add'
              )}
            </Button>
          </div>
        </div>
      </form>
    </ModalDialog>
  );
}
