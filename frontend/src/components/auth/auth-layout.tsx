import Link from 'next/link';
import { Gauge, SearchCheck, Sparkles } from 'lucide-react';
import { BrandMark } from '@/components/shared/brand-mark';

interface AuthLayoutProps {
  title: string;
  description: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

const HIGHLIGHTS = [
  {
    icon: SearchCheck,
    title: 'SEO & Technical Checks',
    description: 'Crawl metadata, headings, robots.txt, sitemaps, and broken links.',
  },
  {
    icon: Gauge,
    title: 'Performance & Accessibility',
    description: 'Track response times, page weight, HTTPS posture, and alt text.',
  },
  {
    icon: Sparkles,
    title: 'AI Recommendations',
    description: 'Structured remediation guidance generated from saved audit reports.',
  },
] as const;

export function AuthLayout({ title, description, children, footer }: AuthLayoutProps) {
  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-2">
      <aside className="hidden flex-col justify-between border-r border-border bg-slate-50/80 p-10 lg:flex xl:p-14">
        <Link href="/" className="w-fit focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md">
          <BrandMark />
        </Link>

        <div className="my-auto max-w-md space-y-8 py-10">
          <div className="space-y-3">
            <h1 className="text-3xl font-semibold tracking-tight text-foreground">
              A healthier website starts here.
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Automate website audits across SEO, performance, accessibility, and
              technical health from one focused workspace.
            </p>
          </div>

          <div
            aria-hidden="true"
            className="rounded-lg border border-border bg-card p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-primary/80" />
                <span className="h-2 w-24 rounded bg-slate-200" />
              </div>
              <span className="h-5 w-14 rounded-full bg-primary/10" />
            </div>
            <div className="mt-4 grid grid-cols-3 gap-3">
              <div className="space-y-2 rounded-md border border-border bg-background p-3">
                <span className="block h-2 w-10 rounded bg-slate-200" />
                <span className="block h-5 w-12 rounded bg-slate-300/70" />
              </div>
              <div className="space-y-2 rounded-md border border-border bg-background p-3">
                <span className="block h-2 w-12 rounded bg-slate-200" />
                <span className="block h-5 w-10 rounded bg-slate-300/70" />
              </div>
              <div className="space-y-2 rounded-md border border-border bg-background p-3">
                <span className="block h-2 w-8 rounded bg-slate-200" />
                <span className="block h-5 w-14 rounded bg-slate-300/70" />
              </div>
            </div>
            <div className="mt-4 space-y-2">
              <div className="h-2 w-full rounded bg-slate-100" />
              <div className="h-2 w-5/6 rounded bg-slate-100" />
              <div className="h-2 w-2/3 rounded bg-slate-100" />
            </div>
          </div>

          <ul className="space-y-4">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.title} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-card text-primary">
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-medium text-foreground">{item.title}</p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {item.description}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <p className="text-xs text-muted-foreground">
          FlowPilot · Website Auditing &amp; Monitoring Platform
        </p>
      </aside>

      <main className="flex flex-col items-center justify-center px-4 py-10 sm:px-6 lg:px-12">
        <div className="w-full max-w-sm space-y-6">
          <div className="flex justify-center lg:hidden">
            <Link href="/" className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md">
              <BrandMark />
            </Link>
          </div>

          <div className="space-y-1.5 text-center lg:text-left">
            <h2 className="text-2xl font-semibold tracking-tight text-foreground">
              {title}
            </h2>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>

          <div className="rounded-lg border border-border bg-card p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            {children}
          </div>

          {footer ? (
            <div className="text-center text-sm text-muted-foreground">{footer}</div>
          ) : null}
        </div>
      </main>
    </div>
  );
}
