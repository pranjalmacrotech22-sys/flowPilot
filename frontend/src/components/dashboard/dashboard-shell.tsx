'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ChevronDown,
  CreditCard,
  Globe,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { BrandMark } from '@/components/shared/brand-mark';
import { Button } from '@/components/ui/button';
import { getInitials } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';
import { fetchBillingUsage } from '@/services/dashboard.service';
import type { BillingUsage } from '@/types/dashboard';
import { PlanBadge, UsageProgress } from './dashboard-widgets';

interface NavItem {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
}

const WORKSPACE_NAV: NavItem[] = [
  { label: 'Overview', href: '/dashboard', icon: LayoutDashboard, exact: true },
  { label: 'Websites', href: '/dashboard/websites', icon: Globe },
  { label: 'Audit History', href: '/dashboard/audits', icon: History },
  { label: 'AI Recommendations', href: '/dashboard/recommendations', icon: Sparkles },
];

const ACCOUNT_NAV: NavItem[] = [
  { label: 'Subscription & Billing', href: '/dashboard/billing', icon: CreditCard },
  { label: 'Settings', href: '/dashboard/settings', icon: Settings },
];

const ADMIN_NAV: NavItem[] = [
  { label: 'Admin Panel', href: '/dashboard/admin', icon: ShieldCheck },
];

const SIDEBAR_STORAGE_KEY = 'flowpilot.sidebar.collapsed';

function buildBreadcrumbs(pathname: string): Array<{ label: string; href: string }> {
  const segments = pathname.split('/').filter(Boolean);
  const labels: Record<string, string> = {
    dashboard: 'Dashboard',
    websites: 'Websites',
    audits: 'Audit History',
    recommendations: 'AI Recommendations',
    billing: 'Subscription & Billing',
    settings: 'Settings',
    admin: 'Admin Panel',
  };

  return segments.map((seg, idx) => ({
    label: labels[seg] ?? 'Details',
    href: '/' + segments.slice(0, idx + 1).join('/'),
  }));
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const { user, subscription, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [usage, setUsage] = useState<BillingUsage | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === 'true') setCollapsed(true);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  useEffect(() => {
    let active = true;
    void fetchBillingUsage()
      .then((data) => {
        if (active) setUsage(data);
      })
      .catch(() => {
        // Non-fatal in shell chrome
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage access errors
      }
      return next;
    });
  };

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    toast.success('Signed out');
    router.replace('/login');
  };

  const isActive = (item: NavItem) =>
    item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);

  const breadcrumbs = buildBreadcrumbs(pathname);
  const effectivePlan = usage?.effectivePlan ?? subscription?.effectivePlan ?? 'free';
  const websiteLimit =
    usage?.websiteLimit ?? subscription?.limits.maxWebsites ?? 1;
  const activeWebsites = usage?.activeWebsites ?? 0;

  const renderNavSection = (title: string, items: NavItem[], isMobile = false) => (
    <div className="space-y-1">
      {(!collapsed || isMobile) ? (
        <p className="px-3 pb-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          {title}
        </p>
      ) : null}
      {items.map((item) => {
        const Icon = item.icon;
        const active = isActive(item);
        return (
          <Link
            key={item.href}
            href={item.href}
            title={collapsed && !isMobile ? item.label : undefined}
            onClick={() => setMobileOpen(false)}
            className={cn(
              'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              active
                ? 'bg-primary/10 text-primary'
                : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
              collapsed && !isMobile ? 'justify-center px-2' : '',
            )}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!collapsed || isMobile ? <span className="truncate">{item.label}</span> : null}
          </Link>
        );
      })}
    </div>
  );

  const sidebarFooter = (isMobile = false) => (
    <div className="space-y-3 border-t border-border p-3">
      {!collapsed || isMobile ? (
        <div className="rounded-md border border-border bg-background p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-foreground">Plan</span>
            <PlanBadge plan={effectivePlan} />
          </div>
          <UsageProgress used={activeWebsites} limit={websiteLimit} />
          {effectivePlan === 'free' ? (
            <Link
              href="/dashboard/billing"
              onClick={() => setMobileOpen(false)}
              className="block text-xs font-medium text-primary hover:underline"
            >
              Upgrade plan
            </Link>
          ) : null}
        </div>
      ) : null}

      <div
        className={cn(
          'flex items-center gap-2.5 px-1',
          collapsed && !isMobile ? 'justify-center' : '',
        )}
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
          {getInitials(user?.name)}
        </span>
        {!collapsed || isMobile ? (
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-foreground">{user?.name}</p>
            <p className="truncate text-[11px] text-muted-foreground">{user?.email}</p>
          </div>
        ) : null}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          'sticky top-0 hidden h-screen shrink-0 flex-col border-r border-border bg-card transition-[width] duration-200 lg:flex',
          collapsed ? 'w-16' : 'w-60',
        )}
      >
        <div className="flex h-14 items-center border-b border-border px-4">
          <Link
            href="/dashboard"
            className="flex items-center overflow-hidden rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {collapsed ? (
              <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
                FP
              </span>
            ) : (
              <BrandMark />
            )}
          </Link>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-2 py-4" aria-label="Sidebar">
          {renderNavSection('Workspace', WORKSPACE_NAV)}
          {renderNavSection('Account', ACCOUNT_NAV)}
          {user?.role === 'admin' ? renderNavSection('Administration', ADMIN_NAV) : null}
        </nav>

        {sidebarFooter(false)}
      </aside>

      {/* Mobile navigation drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative flex h-full w-64 flex-col border-r border-border bg-card shadow-xl">
            <div className="flex h-14 items-center justify-between border-b border-border px-4">
              <BrandMark />
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close navigation menu"
                onClick={() => setMobileOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <nav className="flex-1 space-y-6 overflow-y-auto px-2 py-4" aria-label="Mobile navigation">
              {renderNavSection('Workspace', WORKSPACE_NAV, true)}
              {renderNavSection('Account', ACCOUNT_NAV, true)}
              {user?.role === 'admin'
                ? renderNavSection('Administration', ADMIN_NAV, true)
                : null}
            </nav>
            {sidebarFooter(true)}
          </aside>
        </div>
      ) : null}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-border bg-card px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="hidden lg:inline-flex"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={toggleCollapsed}
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </Button>

            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <span key={crumb.href} className="flex min-w-0 items-center gap-1.5">
                    {idx > 0 ? <span className="text-muted-foreground">/</span> : null}
                    {isLast ? (
                      <span className="truncate font-medium text-foreground">
                        {crumb.label}
                      </span>
                    ) : (
                      <Link
                        href={crumb.href}
                        className="truncate text-muted-foreground hover:text-foreground"
                      >
                        {crumb.label}
                      </Link>
                    )}
                  </span>
                );
              })}
            </nav>
          </div>

          {/* Account dropdown */}
          <div className="relative">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className="gap-2"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-[10px] font-semibold text-primary">
                {getInitials(user?.name)}
              </span>
              <span className="hidden max-w-[120px] truncate sm:inline">{user?.name}</span>
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
            </Button>

            {menuOpen ? (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                <div
                  role="menu"
                  className="absolute right-0 z-20 mt-2 w-52 rounded-md border border-border bg-card p-1 shadow-md"
                >
                  <div className="border-b border-border px-2.5 py-2">
                    <p className="truncate text-xs font-semibold text-foreground">{user?.name}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{user?.email}</p>
                  </div>
                  <Link
                    role="menuitem"
                    href="/dashboard/settings"
                    onClick={() => setMenuOpen(false)}
                    className="mt-1 flex items-center gap-2 rounded-sm px-2.5 py-1.5 text-sm text-foreground hover:bg-secondary"
                  >
                    <User className="h-3.5 w-3.5 text-muted-foreground" />
                    Profile &amp; Settings
                  </Link>
                  <Link
                    role="menuitem"
                    href="/dashboard/billing"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2 rounded-sm px-2.5 py-1.5 text-sm text-foreground hover:bg-secondary"
                  >
                    <CreditCard className="h-3.5 w-3.5 text-muted-foreground" />
                    Billing
                  </Link>
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => void handleLogout()}
                    className="mt-1 flex w-full items-center gap-2 rounded-sm border-t border-border px-2.5 py-1.5 pt-2 text-left text-sm text-destructive hover:bg-destructive/5"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Log out
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
