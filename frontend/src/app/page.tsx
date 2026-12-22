import { Gauge, ShieldCheck, Sparkles, Workflow } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { SystemStatusCard } from '@/components/shared/system-status-card';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { APP_META } from '@/constants/app';

const PLANNED_MODULES = [
  {
    icon: ShieldCheck,
    title: 'Authentication & Accounts',
    description: 'JWT auth, bcrypt password hashing, protected routes, and user roles.',
  },
  {
    icon: Gauge,
    title: 'Website Audits & Crawling',
    description: 'Automated checks for SEO, performance, accessibility, and health signals.',
  },
  {
    icon: Workflow,
    title: 'Scheduled Jobs & Billing',
    description: 'Persistent Agenda audit schedules with Free, Pro, and Business plans.',
  },
  {
    icon: Sparkles,
    title: 'AI Recommendations',
    description: 'Actionable remediation guidance powered by the Gemini API free tier.',
  },
] as const;

export default function HomePage() {
  return (
    <AppShell>
      <div className="space-y-8">
        <section className="max-w-2xl space-y-3">
          <p className="text-xs font-medium uppercase tracking-wider text-primary">
            {APP_META.name}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            Website auditing and monitoring, built on a clean foundation.
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            {APP_META.description} This workspace contains the Phase 1 foundation:
            strict TypeScript apps, centralized API error handling, security middleware,
            UI primitives, and live backend health verification.
          </p>
        </section>

        <SystemStatusCard />

        <section className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-foreground">
              Planned Assessment Modules
            </h2>
            <p className="text-sm text-muted-foreground">
              Scheduled for subsequent phases after foundation approval.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {PLANNED_MODULES.map((module) => {
              const Icon = module.icon;
              return (
                <Card key={module.title}>
                  <CardHeader className="pb-3">
                    <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-md border border-border bg-secondary text-primary">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <CardTitle className="text-sm">{module.title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <CardDescription className="text-xs leading-relaxed">
                      {module.description}
                    </CardDescription>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
