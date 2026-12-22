import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { ChevronLeft, ChevronRight, Lock, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { classifyHealthScore } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { SubscriptionPlan } from '@/types/auth';
import type {
  AuditRunStatus,
  IssueSeverity,
  PaginationMeta,
  RecommendationItem,
  WebsiteStatus,
} from '@/types/dashboard';

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
        {description ? (
          <p className="text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function MetricCard({
  label,
  value,
  helper,
  icon: Icon,
  isLoading,
}: {
  label: string;
  value: string | number;
  helper?: string;
  icon: LucideIcon;
  isLoading?: boolean;
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-muted-foreground">{label}</span>
          <span className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-background text-muted-foreground">
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        {isLoading ? (
          <Skeleton className="mt-3 h-8 w-24" />
        ) : (
          <p className="mt-3 text-3xl font-semibold tracking-tight text-foreground tabular-nums">
            {value}
          </p>
        )}
        {helper ? (
          <p className="mt-1 text-xs text-muted-foreground">{helper}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function ScoreRing({
  score,
  size = 112,
  label = 'Overall health',
}: {
  score: number | null;
  size?: number;
  label?: string;
}) {
  const strokeWidth = 8;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = score === null ? 0 : Math.max(0, Math.min(100, score));
  const dashOffset = circumference - (clamped / 100) * circumference;
  const meta = classifyHealthScore(score);

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        className="relative inline-flex items-center justify-center"
        style={{ width: size, height: size }}
        role="img"
        aria-label={
          score === null ? `${label}: no audit data yet` : `${label}: ${score} out of 100 (${meta.label})`
        }
      >
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#E2E8F0"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={meta.strokeHex}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
            className="transition-all duration-300"
          />
        </svg>
        <span className="absolute text-2xl font-semibold text-foreground tabular-nums">
          {score === null ? '—' : score}
        </span>
      </div>
      <div className="text-center">
        <p className={cn('text-xs font-medium', meta.colorClass)}>{meta.label}</p>
        <p className="text-[11px] text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

export function StatusBadge({
  status,
}: {
  status: AuditRunStatus | WebsiteStatus | IssueSeverity | string;
}) {
  const variantMap: Record<
    string,
    'success' | 'warning' | 'destructive' | 'default' | 'neutral'
  > = {
    active: 'success',
    completed: 'success',
    successful: 'success',
    running: 'default',
    processing: 'default',
    queued: 'warning',
    pending: 'warning',
    paused: 'warning',
    stale: 'warning',
    past_due: 'warning',
    failed: 'destructive',
    disabled: 'destructive',
    expired: 'destructive',
    cancelled: 'neutral',
    refunded: 'neutral',
    skipped: 'neutral',
    critical: 'destructive',
    high: 'destructive',
    medium: 'warning',
    low: 'default',
    info: 'neutral',
  };

  return (
    <Badge variant={variantMap[status] ?? 'neutral'} className="capitalize">
      {status.replace(/_/g, ' ')}
    </Badge>
  );
}

export function PlanBadge({ plan }: { plan: SubscriptionPlan }) {
  const variant = plan === 'business' ? 'default' : plan === 'pro' ? 'success' : 'neutral';
  return (
    <Badge variant={variant} className="capitalize">
      {plan}
    </Badge>
  );
}

export function UsageProgress({
  used,
  limit,
  label = 'Websites',
}: {
  used: number;
  limit: number | null;
  label?: string;
}) {
  const pct = limit === null ? 0 : Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
  const atLimit = limit !== null && used >= limit;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium text-foreground tabular-nums">
          {used} / {limit === null ? 'Unlimited' : limit}
        </span>
      </div>
      {limit !== null ? (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            className={cn(
              'h-full rounded-full transition-all',
              atLimit ? 'bg-warning' : 'bg-primary',
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search...',
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={cn('relative', className)}>
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-9 pl-9"
        aria-label={placeholder}
      />
    </div>
  );
}

export function Pagination({
  pagination,
  onPageChange,
}: {
  pagination: PaginationMeta;
  onPageChange: (page: number) => void;
}) {
  if (pagination.totalPages <= 1) return null;

  return (
    <div className="flex items-center justify-between border-t border-border pt-4 text-xs text-muted-foreground">
      <span>
        Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={pagination.page <= 1}
          onClick={() => onPageChange(pagination.page - 1)}
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={pagination.page >= pagination.totalPages}
          onClick={() => onPageChange(pagination.page + 1)}
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

export function UpgradePrompt({
  title,
  description,
  ctaLabel = 'View plans',
  href = '/dashboard/billing',
}: {
  title: string;
  description: string;
  ctaLabel?: string;
  href?: string;
}) {
  return (
    <Card className="border-primary/20 bg-primary/[0.02]">
      <CardContent className="flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-primary/20 bg-primary/10 text-primary">
            <Lock className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-foreground">{title}</h3>
            <p className="max-w-xl text-sm text-muted-foreground">{description}</p>
          </div>
        </div>
        <Link href={href} className={cn(buttonVariants({ size: 'sm' }), 'shrink-0')}>
          {ctaLabel}
        </Link>
      </CardContent>
    </Card>
  );
}

export function RecommendationCard({
  item,
  websiteName,
}: {
  item: RecommendationItem;
  websiteName?: string;
}) {
  return (
    <Card>
      <CardContent className="space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={
                item.priority === 'high'
                  ? 'destructive'
                  : item.priority === 'medium'
                    ? 'warning'
                    : 'neutral'
              }
              className="capitalize"
            >
              {item.priority} priority
            </Badge>
            <Badge variant="neutral" className="capitalize">
              {item.category}
            </Badge>
            <Badge variant="neutral" className="capitalize">
              {item.effort} effort
            </Badge>
          </div>
          {websiteName ? (
            <span className="text-xs text-muted-foreground">{websiteName}</span>
          ) : null}
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-foreground">{item.title}</h3>
          <p className="text-sm text-muted-foreground">{item.explanation}</p>
        </div>
        <div className="grid gap-3 rounded-md border border-border bg-background p-3.5 text-xs sm:grid-cols-2">
          <div>
            <p className="font-medium text-foreground">Suggested fix</p>
            <p className="mt-1 text-muted-foreground">{item.suggestedFix}</p>
          </div>
          <div>
            <p className="font-medium text-foreground">Expected benefit</p>
            <p className="mt-1 text-muted-foreground">{item.expectedBenefit}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function ModalDialog({
  open,
  title,
  description,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-dialog-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg border border-border bg-card p-6 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-1">
          <h2 id="modal-dialog-title" className="text-base font-semibold text-foreground">
            {title}
          </h2>
          {description ? (
            <p className="text-sm text-muted-foreground">{description}</p>
          ) : null}
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}
