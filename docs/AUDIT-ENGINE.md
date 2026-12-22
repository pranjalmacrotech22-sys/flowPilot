# FlowPilot Website Audit Engine

This document describes the **Phase 7** deterministic website auditing engine built with `secure-http-client.service.ts`, `cheerio`, `robots-parser`, and `fast-xml-parser`.

## Execution Sequence

1. Load `AuditRun`, `Website`, and `User`; verify idempotency (skip if report already exists for `auditRunId`).
2. Recheck user status and subscription entitlements (`checkAuditExecutionEntitlement`).
3. Fetch & evaluate `/robots.txt` using `FlowPilotBot/1.0`. Abort cleanly with `ROBOTS_DISALLOWED` if root crawling is disallowed.
4. Fetch homepage via the SSRF-safe DNS-pinned HTTP client.
5. Discover & deterministically select up to **5** same-origin internal pages (max **6** total pages per audit).
6. Fetch internal pages with max concurrency `2`.
7. Check `sitemap.xml` (via `robots.txt` directive or `/sitemap.xml`) using safe XML parsing (`processEntities: false`).
8. Run modular analyzers: SEO, Performance, Accessibility, Technical Health.
9. Calculate deterministic weighted scores (`scoringVersion: 1.0.0`) and persist `AuditReport` idempotently.

## Category Weights

| Category | Weight | Notes |
| --- | --- | --- |
| SEO | `35%` | Title, meta description, H1, canonical, noindex, social meta, word count |
| Performance | `25%` | Network timing heuristics, HTML size, compression, Cache-Control |
| Accessibility | `20%` | Limited static HTML checks (`lang`, `alt`, labels, buttons, links, duplicate IDs) |
| Technical Health | `20%` | HTTPS, robots.txt, sitemap.xml, viewport, JSON-LD, broken sampled links, security headers |

```text
Category Score = round(100 * Earned Applicable Weight / Total Applicable Weight)
Overall Score  = round(SEO*0.35 + Perf*0.25 + A11y*0.20 + Tech*0.20)
```

## Development CLI Execution

Execute a real audit against any saved website ID without exposing an unauthenticated HTTP trigger:

```bash
npm run audit --workspace=backend -- <websiteObjectId>
```

## Known Limitations

- Analyzes server-delivered HTML only (no headless browser / JavaScript execution).
- Max 6 pages per audit (homepage + up to 5 internal pages).
- Core Web Vitals (LCP, INP, CLS, FCP, TBT) and Lighthouse scores are **not** measured or fabricated.
- Static HTML accessibility checks do not establish full WCAG compliance.
- Google PageSpeed Insights integration is intentionally omitted in favor of reliable direct HTTP & HTML measurements.
