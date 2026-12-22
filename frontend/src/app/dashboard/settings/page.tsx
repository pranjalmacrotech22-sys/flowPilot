'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { PasswordInput } from '@/components/auth/password-input';
import { PageHeader } from '@/components/dashboard/dashboard-widgets';
import { Spinner } from '@/components/shared/spinner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/providers/auth-provider';
import {
  changePasswordRequest,
  updateProfileRequest,
} from '@/services/auth.service';

const profileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(120, 'Name must not exceed 120 characters'),
});

const passwordChangeSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z
      .string()
      .min(8, 'New password must be at least 8 characters')
      .max(256, 'Password must not exceed 256 characters'),
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type ProfileFormValues = z.infer<typeof profileSchema>;
type PasswordFormValues = z.infer<typeof passwordChangeSchema>;

export default function SettingsPage() {
  const { user, refreshSession, logoutAll } = useAuth();
  const router = useRouter();
  const [signingOutAll, setSigningOutAll] = useState(false);

  const profileForm = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: user?.name ?? '' },
  });

  const passwordForm = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordChangeSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  const onSaveProfile = async (values: ProfileFormValues) => {
    try {
      await updateProfileRequest(values.name);
      await refreshSession();
      toast.success('Profile updated');
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'Could not update profile.',
      );
    }
  };

  const onChangePassword = async (values: PasswordFormValues) => {
    try {
      const message = await changePasswordRequest({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      passwordForm.reset();
      toast.success(message);
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'Could not change password.',
      );
    }
  };

  const onLogoutAll = async () => {
    setSigningOutAll(true);
    try {
      await logoutAll();
      toast.success('Signed out from all devices');
      router.replace('/login');
    } finally {
      setSigningOutAll(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Settings"
        description="Manage your account profile, password, and active sessions."
      />

      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>
            Only fields supported by the account API can be modified.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={profileForm.handleSubmit(onSaveProfile)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="settings-name">Full name</Label>
              <Input
                id="settings-name"
                aria-invalid={Boolean(profileForm.formState.errors.name)}
                {...profileForm.register('name')}
              />
              {profileForm.formState.errors.name ? (
                <p className="text-xs text-destructive">
                  {profileForm.formState.errors.name.message}
                </p>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="settings-email">Email address</Label>
                <Input id="settings-email" value={user?.email ?? ''} disabled readOnly />
              </div>
              <div className="flex items-end gap-3 pb-2">
                <div>
                  <p className="text-xs text-muted-foreground">Role</p>
                  <Badge variant="neutral" className="mt-1 capitalize">
                    {user?.role}
                  </Badge>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Status</p>
                  <Badge
                    variant={user?.status === 'active' ? 'success' : 'destructive'}
                    className="mt-1 capitalize"
                  >
                    {user?.status}
                  </Badge>
                </div>
              </div>
            </div>

            <Button type="submit" disabled={profileForm.formState.isSubmitting}>
              {profileForm.formState.isSubmitting ? (
                <>
                  <Spinner className="text-primary-foreground" label="Saving profile" />
                  Saving...
                </>
              ) : (
                'Save changes'
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Change Password</CardTitle>
          <CardDescription>
            Updating your password automatically revokes all other active sessions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={passwordForm.handleSubmit(onChangePassword)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="current-password">Current password</Label>
              <PasswordInput
                id="current-password"
                autoComplete="current-password"
                {...passwordForm.register('currentPassword')}
              />
              {passwordForm.formState.errors.currentPassword ? (
                <p className="text-xs text-destructive">
                  {passwordForm.formState.errors.currentPassword.message}
                </p>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="new-password">New password</Label>
                <PasswordInput
                  id="new-password"
                  autoComplete="new-password"
                  {...passwordForm.register('newPassword')}
                />
                {passwordForm.formState.errors.newPassword ? (
                  <p className="text-xs text-destructive">
                    {passwordForm.formState.errors.newPassword.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="confirm-new-password">Confirm new password</Label>
                <PasswordInput
                  id="confirm-new-password"
                  autoComplete="new-password"
                  {...passwordForm.register('confirmPassword')}
                />
                {passwordForm.formState.errors.confirmPassword ? (
                  <p className="text-xs text-destructive">
                    {passwordForm.formState.errors.confirmPassword.message}
                  </p>
                ) : null}
              </div>
            </div>

            <Button type="submit" disabled={passwordForm.formState.isSubmitting}>
              {passwordForm.formState.isSubmitting ? (
                <>
                  <Spinner className="text-primary-foreground" label="Updating password" />
                  Updating...
                </>
              ) : (
                'Update password'
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card className="border-destructive/20">
        <CardHeader>
          <CardTitle>Active Sessions</CardTitle>
          <CardDescription>
            Sign out of FlowPilot across every browser and device immediately.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            variant="destructive"
            disabled={signingOutAll}
            onClick={() => void onLogoutAll()}
          >
            {signingOutAll ? 'Signing out...' : 'Log out from all devices'}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
