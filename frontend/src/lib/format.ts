export function formatInterval(minutes: number): string {
  if (minutes >= 1440) {
    const days = Math.round(minutes / 1440);
    return days === 1 ? 'Daily' : `Every ${days} days`;
  }
  if (minutes >= 60) {
    const hours = Math.round(minutes / 60);
    return hours === 1 ? 'Hourly' : `Every ${hours} hrs`;
  }
  return `Every ${minutes} min`;
}

export function formatRelativeDate(dateStr: string | null | undefined): string {
  if (!dateStr) return 'Never';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function formatMinorCurrency(amountMinor: number, currency = 'INR'): string {
  if (amountMinor === 0) return 'Free';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amountMinor / 100);
}

/**
 * Presentation-only score classification bands (documented in DECISIONS.md):
 * 90-100: Excellent | 70-89: Good | 50-69: Needs improvement | <50: Poor
 */
export function classifyHealthScore(score: number | null): {
  label: string;
  colorClass: string;
  strokeHex: string;
} {
  if (score === null) {
    return { label: 'No data', colorClass: 'text-muted-foreground', strokeHex: '#CBD5E1' };
  }
  if (score >= 90) {
    return { label: 'Excellent', colorClass: 'text-success', strokeHex: '#16A34A' };
  }
  if (score >= 70) {
    return { label: 'Good', colorClass: 'text-primary', strokeHex: '#4F46E5' };
  }
  if (score >= 50) {
    return { label: 'Needs improvement', colorClass: 'text-warning', strokeHex: '#D97706' };
  }
  return { label: 'Poor', colorClass: 'text-destructive', strokeHex: '#DC2626' };
}

export function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function getInitials(name: string | undefined): string {
  if (!name) return 'FP';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toUpperCase();
  }
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}
