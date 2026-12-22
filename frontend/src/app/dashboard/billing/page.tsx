'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, CreditCard, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import {
  ModalDialog,
  PageHeader,
  Pagination,
  PlanBadge,
  UsageProgress,
} from '@/components/dashboard/dashboard-widgets';
import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { Spinner } from '@/components/shared/spinner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { formatDateTime, formatInterval, formatMinorCurrency } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';
import {
  cancelSubscriptionRequest,
  changePlanRequest,
  fetchBillingPlans,
  fetchBillingSubscription,
  fetchPayments,
  verifyCheckoutRequest,
  type BillingPlansResponse,
  type CheckoutSessionResponse,
} from '@/services/dashboard.service';
import type {
  BillingSubscriptionResponse,
  PaginationMeta,
  PlanCatalogItem,
} from '@/types/dashboard';

interface RazorpayCheckoutInstance {
  open: () => void;
  on: (event: string, handler: (resp: unknown) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayCheckoutInstance;
  }
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function BillingPage() {
  const { user, refreshSession } = useAuth();
  const [data, setData] = useState<BillingSubscriptionResponse | null>(null);
  const [plansMeta, setPlansMeta] = useState<BillingPlansResponse | null>(null);
  const [payments, setPayments] = useState<
    Array<{
      id: string;
      provider: string;
      providerPaymentId: string | null;
      amount: number;
      currency: string;
      status: string;
      failureReason: string | null;
      paidAt: string | null;
      createdAt: string;
    }>
  >([]);
  const [paymentPagination, setPaymentPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [paymentPage, setPaymentPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processingPlan, setProcessingPlan] = useState<string | null>(null);
  const [pendingMockCheckout, setPendingMockCheckout] =
    useState<CheckoutSessionResponse | null>(null);
  const [confirmDowngradePlan, setConfirmDowngradePlan] =
    useState<PlanCatalogItem | null>(null);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);

  const loadBilling = useCallback(async (page = paymentPage) => {
    setIsLoading(true);
    setError(null);
    try {
      const [subData, catalog, txData] = await Promise.all([
        fetchBillingSubscription(),
        fetchBillingPlans(),
        fetchPayments({ page, limit: 10 }),
      ]);
      setData(subData);
      setPlansMeta(catalog);
      setPayments(txData.items);
      setPaymentPagination(txData.pagination);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load billing details.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [paymentPage]);

  useEffect(() => {
    void loadBilling(paymentPage);
  }, [loadBilling, paymentPage]);

  const openRazorpayCheckout = async (checkout: CheckoutSessionResponse) => {
    if (checkout.providerMode === 'mock') {
      setPendingMockCheckout(checkout);
      return;
    }

    const loaded = await loadRazorpayScript();
    if (!loaded || !window.Razorpay || !checkout.keyId) {
      toast.error('Unable to load Razorpay Checkout. Check your network and server key.');
      return;
    }

    const rzp = new window.Razorpay({
      key: checkout.keyId,
      subscription_id: checkout.subscriptionId,
      name: 'FlowPilot',
      description: `${checkout.plan.toUpperCase()} Plan (Test Mode)`,
      prefill: {
        name: user?.name ?? '',
        email: user?.email ?? '',
      },
      theme: { color: '#4F46E5' },
      handler: async (response: {
        razorpay_payment_id: string;
        razorpay_subscription_id: string;
        razorpay_signature: string;
      }) => {
        try {
          await verifyCheckoutRequest({
            razorpayPaymentId: response.razorpay_payment_id,
            razorpaySubscriptionId: response.razorpay_subscription_id,
            razorpaySignature: response.razorpay_signature,
          });
          toast.success('Payment verified and subscription updated');
          await Promise.all([refreshSession(), loadBilling(1)]);
        } catch (err) {
          toast.error(
            err instanceof ApiClientError
              ? err.message
              : 'Payment verification failed. Please refresh to reconcile.',
          );
        }
      },
      modal: {
        ondismiss: () => {
          toast.message('Checkout dismissed. Your plan was not changed.');
        },
      },
    });

    rzp.on('payment.failed', () => {
      toast.error('Test payment failed. You can retry checkout anytime.');
    });

    rzp.open();
  };

  const handleSelectPlan = async (plan: PlanCatalogItem) => {
    if (!data) return;
    const current = data.subscription.effectivePlan;
    const rank = { free: 0, pro: 1, business: 2 };

    if (rank[plan.plan] < rank[current]) {
      setConfirmDowngradePlan(plan);
      return;
    }

    setProcessingPlan(plan.plan);
    try {
      const result = await changePlanRequest(plan.plan);
      if (result.action === 'checkout_required' && result.checkout) {
        await openRazorpayCheckout(result.checkout);
      } else {
        toast.success(`Switched to ${plan.displayName} plan`);
        await Promise.all([refreshSession(), loadBilling(1)]);
      }
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'Unable to start plan change.',
      );
    } finally {
      setProcessingPlan(null);
    }
  };

  const handleConfirmDowngrade = async () => {
    if (!confirmDowngradePlan) return;
    setProcessingPlan(confirmDowngradePlan.plan);
    try {
      await changePlanRequest(confirmDowngradePlan.plan);
      toast.success(`Downgraded to ${confirmDowngradePlan.displayName} plan`);
      setConfirmDowngradePlan(null);
      await Promise.all([refreshSession(), loadBilling(1)]);
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'Could not downgrade plan.',
      );
    } finally {
      setProcessingPlan(null);
    }
  };

  const handleCompleteMockPayment = async () => {
    if (!pendingMockCheckout?.mockCheckout) return;
    setProcessingPlan('mock-verify');
    try {
      await verifyCheckoutRequest({
        razorpayPaymentId: pendingMockCheckout.mockCheckout.paymentId,
        razorpaySubscriptionId: pendingMockCheckout.subscriptionId,
        razorpaySignature: pendingMockCheckout.mockCheckout.signature,
      });
      toast.success('Mock payment verified and subscription activated');
      setPendingMockCheckout(null);
      await Promise.all([refreshSession(), loadBilling(1)]);
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'Mock verification failed.',
      );
    } finally {
      setProcessingPlan(null);
    }
  };

  const handleCancelSubscription = async () => {
    setProcessingPlan('cancel');
    try {
      await cancelSubscriptionRequest(true);
      toast.success('Subscription scheduled to cancel at end of billing period');
      setConfirmCancelOpen(false);
      await Promise.all([refreshSession(), loadBilling(paymentPage)]);
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : 'Cancellation failed.',
      );
    } finally {
      setProcessingPlan(null);
    }
  };

  const isMock = plansMeta?.providerMode === 'mock';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Subscription & Billing"
        description="Manage your plan, website limits, and verified payment history."
        actions={
          <div className="flex items-center gap-2">
            <Badge variant="warning">
              {isMock ? 'Mock Billing Mode' : 'Razorpay Test Mode'}
            </Badge>
            <Button variant="outline" size="sm" onClick={() => void loadBilling(paymentPage)}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </Button>
          </div>
        }
      />

      {error ? (
        <ErrorState description={error} onRetry={() => void loadBilling(paymentPage)} />
      ) : isLoading || !data ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      ) : (
        <>
          <Card>
            <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-foreground">Current plan</span>
                  <PlanBadge plan={data.subscription.effectivePlan} />
                  <Badge variant="neutral" className="capitalize">
                    {data.subscription.status}
                  </Badge>
                  {data.subscription.cancelAtPeriodEnd ? (
                    <Badge variant="warning">Cancels at period end</Badge>
                  ) : null}
                </div>
                <p className="text-xs text-muted-foreground">
                  No real money is charged in {isMock ? 'Mock Billing Mode' : 'Razorpay Test Mode'}.
                  {data.subscription.currentPeriodEnd
                    ? ` Current period ends ${formatDateTime(data.subscription.currentPeriodEnd)}.`
                    : ' Demo prices shown are configurable project assumptions.'}
                </p>
              </div>
              <div className="flex flex-col items-end gap-2 sm:w-64">
                <UsageProgress
                  used={data.usage.activeWebsites}
                  limit={data.usage.websiteLimit}
                  label="Active websites"
                />
                {data.subscription.effectivePlan !== 'free' &&
                !data.subscription.cancelAtPeriodEnd ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmCancelOpen(true)}
                  >
                    Cancel subscription
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-3">
            {data.plans.map((plan) => {
              const isCurrent = data.subscription.effectivePlan === plan.plan;
              const isRecommended = plan.plan === 'pro';
              const isBusy = processingPlan === plan.plan;

              return (
                <Card
                  key={plan.plan}
                  className={cn(
                    'flex flex-col',
                    isCurrent ? 'border-primary ring-1 ring-primary/20' : '',
                  )}
                >
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle>{plan.displayName}</CardTitle>
                      <div className="flex items-center gap-1.5">
                        {isRecommended && !isCurrent ? (
                          <Badge variant="default">Recommended</Badge>
                        ) : null}
                        {isCurrent ? <Badge variant="success">Current</Badge> : null}
                      </div>
                    </div>
                    <CardDescription className="pt-2">
                      <span className="text-3xl font-semibold text-foreground tabular-nums">
                        {formatMinorCurrency(plan.demoMonthlyPriceMinor, plan.currency)}
                      </span>
                      {plan.demoMonthlyPriceMinor > 0 ? (
                        <span className="text-xs text-muted-foreground"> / month*</span>
                      ) : null}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex-1">
                    <ul className="space-y-2.5 text-sm text-muted-foreground">
                      <li className="flex items-center gap-2">
                        <Check className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                        <span>
                          {plan.maxWebsites === null
                            ? 'Unlimited websites'
                            : `Up to ${plan.maxWebsites} ${plan.maxWebsites === 1 ? 'website' : 'websites'}`}
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                        <span>Audits: {formatInterval(plan.minAuditIntervalMinutes)}</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check
                          className={cn(
                            'h-4 w-4 shrink-0',
                            plan.aiRecommendationsEnabled
                              ? 'text-success'
                              : 'text-slate-300',
                          )}
                          aria-hidden="true"
                        />
                        <span>
                          {plan.aiRecommendationsEnabled
                            ? 'AI recommendations enabled'
                            : 'No AI recommendations'}
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                        <span>
                          {plan.priorityQueue ? 'Priority job queue' : 'Standard job queue'}
                        </span>
                      </li>
                    </ul>
                  </CardContent>
                  <CardFooter>
                    <Button
                      className="w-full"
                      variant={isCurrent ? 'outline' : 'default'}
                      disabled={isCurrent || Boolean(processingPlan)}
                      onClick={() => void handleSelectPlan(plan)}
                    >
                      {isBusy ? (
                        <>
                          <Spinner className="text-primary-foreground" label="Processing" />
                          Processing...
                        </>
                      ) : isCurrent ? (
                        'Current plan'
                      ) : (
                        `Select ${plan.displayName}`
                      )}
                    </Button>
                  </CardFooter>
                </Card>
              );
            })}
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Usage Summary</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-md border border-border bg-background p-3.5">
                <p className="text-xs text-muted-foreground">Active / Saved websites</p>
                <p className="mt-1 font-semibold text-foreground tabular-nums">
                  {data.usage.activeWebsites} active · {data.usage.totalWebsites} total
                </p>
              </div>
              <div className="rounded-md border border-border bg-background p-3.5">
                <p className="text-xs text-muted-foreground">Minimum audit interval</p>
                <p className="mt-1 font-semibold text-foreground">
                  {formatInterval(data.usage.minAuditIntervalMinutes)}
                </p>
              </div>
              <div className="rounded-md border border-border bg-background p-3.5">
                <p className="text-xs text-muted-foreground">AI recommendations</p>
                <p className="mt-1 font-semibold text-foreground">
                  {data.usage.aiRecommendationsEnabled ? 'Enabled' : 'Disabled'}
                </p>
              </div>
              <div className="rounded-md border border-border bg-background p-3.5">
                <p className="text-xs text-muted-foreground">Queue priority</p>
                <p className="mt-1 font-semibold text-foreground">
                  {data.usage.priorityQueue ? 'Priority' : 'Standard'}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Payment History</CardTitle>
              <CardDescription>Verified transactions recorded for your account.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {payments.length === 0 ? (
                <EmptyState
                  icon={CreditCard}
                  title="No payments recorded"
                  description="Your verified test-mode transactions will appear here after completing checkout."
                />
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                          <th className="pb-3 pr-4">Date</th>
                          <th className="pb-3 pr-4">Reference</th>
                          <th className="pb-3 pr-4">Provider</th>
                          <th className="pb-3 pr-4">Status</th>
                          <th className="pb-3 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {payments.map((tx) => (
                          <tr key={tx.id}>
                            <td className="py-3 pr-4">
                              {formatDateTime(tx.paidAt ?? tx.createdAt)}
                            </td>
                            <td className="py-3 pr-4 font-mono text-xs text-muted-foreground">
                              {tx.providerPaymentId ?? '—'}
                            </td>
                            <td className="py-3 pr-4 capitalize text-muted-foreground">
                              {tx.provider}
                            </td>
                            <td className="py-3 pr-4">
                              <Badge
                                variant={
                                  tx.status === 'successful'
                                    ? 'success'
                                    : tx.status === 'failed'
                                      ? 'destructive'
                                      : 'neutral'
                                }
                                className="capitalize"
                              >
                                {tx.status}
                              </Badge>
                            </td>
                            <td className="py-3 text-right font-medium tabular-nums">
                              {formatMinorCurrency(tx.amount, tx.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    pagination={paymentPagination}
                    onPageChange={setPaymentPage}
                  />
                </>
              )}
            </CardContent>
          </Card>
        </>
      )}

      <ModalDialog
        open={Boolean(pendingMockCheckout)}
        onClose={() => setPendingMockCheckout(null)}
        title="Mock Billing Mode Checkout"
        description="Explicit mock mode is enabled on the server. Confirm below to complete the simulated signed verification."
      >
        <div className="space-y-4 text-sm text-muted-foreground">
          <p>
            Plan: <strong className="capitalize text-foreground">{pendingMockCheckout?.plan}</strong>
            {' · '}
            Amount:{' '}
            <strong className="text-foreground">
              {pendingMockCheckout
                ? formatMinorCurrency(pendingMockCheckout.amount, pendingMockCheckout.currency)
                : ''}
            </strong>
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPendingMockCheckout(null)}>
              Cancel
            </Button>
            <Button
              disabled={processingPlan === 'mock-verify'}
              onClick={() => void handleCompleteMockPayment()}
            >
              {processingPlan === 'mock-verify' ? 'Verifying...' : 'Confirm mock payment'}
            </Button>
          </div>
        </div>
      </ModalDialog>

      <ModalDialog
        open={Boolean(confirmDowngradePlan)}
        onClose={() => setConfirmDowngradePlan(null)}
        title={`Downgrade to ${confirmDowngradePlan?.displayName ?? ''}?`}
        description="Excess active websites will be paused deterministically (oldest kept active) while all history is preserved."
      >
        <div className="space-y-4 text-sm text-muted-foreground">
          <p>
            Your websites, audit reports, and historical AI recommendations will remain
            stored safely. Schedules below the new plan minimum will be adjusted upward.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirmDowngradePlan(null)}>
              Keep current plan
            </Button>
            <Button
              variant="destructive"
              disabled={Boolean(processingPlan)}
              onClick={() => void handleConfirmDowngrade()}
            >
              Confirm downgrade
            </Button>
          </div>
        </div>
      </ModalDialog>

      <ModalDialog
        open={confirmCancelOpen}
        onClose={() => setConfirmCancelOpen(false)}
        title="Cancel subscription?"
        description="Your subscription will remain active until the end of the current paid period, then revert to Free."
      >
        <div className="space-y-4 text-sm text-muted-foreground">
          <p>No further recurring charges will occur after cancellation is confirmed.</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirmCancelOpen(false)}>
              Keep subscription
            </Button>
            <Button
              variant="destructive"
              disabled={processingPlan === 'cancel'}
              onClick={() => void handleCancelSubscription()}
            >
              {processingPlan === 'cancel' ? 'Cancelling...' : 'Cancel at period end'}
            </Button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
