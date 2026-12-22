# FlowPilot Website Management & SSRF Protection

This document describes the **Phase 6** website management system, live URL validation pipeline, and shared SSRF-safe HTTP client.

## Endpoints (`/api/v1/websites`)

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/` | Paginated list of non-deleted monitored websites |
| `POST` | `/validate` | Validate a public website URL (rate-limited) |
| `POST` | `/` | Validate, enforce quota atomically, and save website |
| `GET` | `/:id` | Website details, latest report, history, issues, recommendations |
| `PATCH` | `/:id` | Update display name and/or audit interval |
| `DELETE` | `/:id` | Soft-delete website, cancel queued audits, release quota |
| `POST` | `/:id/pause` | Pause monitoring (`pauseReason: 'manual'`) |
| `POST` | `/:id/resume` | Atomically re-check quota & resume monitoring |
| `GET` | `/:id/audits` | Paginated audit history for a specific website |

## URL Normalization Policy

- Trims whitespace and prepends `https://` when protocol is omitted.
- Allows **only** `http:` and `https:` on standard ports (`80` / `443`).
- Rejects embedded credentials (`user:pass@host`) and unsafe schemes (`file:`, `ftp:`, `data:`, `javascript:`, `gopher:`).
- Lowercases hostname, strips fragments (`#...`), strips default ports, and normalizes trailing root/path slashes while preserving meaningful paths and query strings.
- Monitoring is scoped to the normalized starting URL; duplicate detection uses a partial unique index `{ userId, normalizedUrl }` filtered by `{ deletedAt: null }` so soft-deleted sites can be re-added cleanly.

## Editing & Deletion Policy

- **Editing:** Users can edit `name` and `scheduleIntervalMinutes`. URL editing is intentionally restricted — to monitor a different URL, add a new website so historical audit reports never appear attached to the wrong destination.
- **Deletion:** Soft deletion sets `deletedAt`, marks the website `paused`, cancels queued `AuditRun` jobs, releases the active quota immediately, and preserves historical reports/recommendations.

## SSRF-Safe HTTP Client (`secure-http-client.service.ts`)

1. Validates hostname blocklist (`localhost`, `*.localhost`, `*.local`, `*.internal`, `metadata.google.internal`).
2. Resolves **all** DNS records (`dns.promises.lookup(..., { all: true, verbatim: true })`) and validates every record with `ipaddr.js` (`range() === 'unicast'`, converting IPv4-mapped IPv6 addresses to IPv4 first).
3. Pins the validated IP into Node's `http`/`https` `lookup` callback to prevent **DNS rebinding** while keeping TLS certificate verification and SNI intact.
4. Disables automatic redirects and manually validates every redirect hop (max `5`, loop detection).
5. Ignores environment proxy settings, enforces an `8s` timeout, caps decompressed body size, uses `FlowPilotBot/1.0`, and never forwards cookies or auth headers.
