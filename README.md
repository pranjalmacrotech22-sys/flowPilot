# FlowPilot

FlowPilot is an AI-powered website auditing and monitoring SaaS platform built for the Edgelink Technology MERN Full Stack Developer Technical Assessment.

> **Current Status:** Phase 1 — Project Foundation and Architecture is complete. Authentication, billing, website crawling, Agenda job scheduling, AI recommendations, and the analytics dashboard are planned for subsequent phases.

## Technology Stack

### Frontend
- Next.js (App Router)
- TypeScript (strict mode)
- Tailwind CSS & Shadcn UI conventions
- Lucide React
- Recharts (installed for upcoming analytics phase)
- React Hook Form + Zod (installed for upcoming forms)
- Axios
- Sonner (toast notifications)

### Backend
- Node.js & Express.js
- TypeScript (strict mode)
- MongoDB Atlas & Mongoose
- Zod (environment & request validation)
- Helmet, CORS, and Express Rate Limit
- bcryptjs & jsonwebtoken (installed for Phase 2 authentication)

### Testing & CI
- Vitest & Supertest (backend integration tests)
- ESLint & strict TypeScript checks
- GitHub Actions CI workflow

## Project Structure

```text
FlowPilot/
├── frontend/          # Next.js App Router application (port 3000)
├── backend/           # Express REST API (port 5000)
├── .github/workflows/ # CI pipeline
├── DECISIONS.md       # Architectural & technology decisions
├── SECURITY.md        # Implemented and planned security controls
└── package.json       # Root workspace scripts
```

## Prerequisites

- Node.js `>= 20.0.0`
- npm `>= 10.0.0`
- MongoDB Atlas cluster URI (optional for Phase 1 health check, required for later phases)

## Local Setup

1. Install dependencies from the repository root:

```bash
npm install
```

2. Create local environment files from the templates:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```

3. Update `backend/.env` with your MongoDB Atlas URI when ready (never commit `.env` files).

## Development Commands

Run from the repository root:

| Command | Description |
| --- | --- |
| `npm run dev` | Start backend (`:5000`) and frontend (`:3000`) together |
| `npm run dev:backend` | Start only the Express API in watch mode |
| `npm run dev:frontend` | Start only the Next.js app |
| `npm run lint` | Run ESLint across backend and frontend |
| `npm run typecheck` | Run TypeScript checks across backend and frontend |
| `npm run test` | Run backend Vitest + Supertest suite |
| `npm run build` | Build backend and frontend for production |

## Verification Endpoint

- Backend health check: `GET http://localhost:5000/api/v1/health`
- Frontend welcome screen: `http://localhost:3000` (checks backend connectivity live)

> **macOS note:** macOS AirPlay Receiver uses port `5000` by default. If port `5000` is occupied, either disable AirPlay Receiver in System Settings or run the backend on another port (e.g. `PORT=5001`) with `NEXT_PUBLIC_API_BASE_URL=http://localhost:5001/api/v1` in `frontend/.env.local`.

## Database Architecture (Phase 2)

FlowPilot uses **10 Mongoose models** with strict TypeScript types, explicit indexes, and server-side plan policies. See [docs/DATABASE.md](docs/DATABASE.md) for field definitions, indexes, ER diagram, and lifecycle states.

- **Identity & Sessions:** `User`, `RefreshSession`, `PasswordResetToken`
- **Billing & Entitlements:** `Subscription`, `PaymentTransaction`, `WebhookEvent`
- **Monitoring & Audits:** `Website`, `AuditRun`, `AuditReport`, `AIRecommendation`

### Development Seed Script

The optional seed script creates one admin account plus Free, Pro, and Business demo accounts (with `provider: 'mock'` for seeded paid demo plans — no fake payments, audit reports, or AI recommendations).

1. Set `MONGODB_URI` and all `SEED_*_EMAIL` / `SEED_*_PASSWORD` variables in `backend/.env` (see `backend/.env.example`).
2. Run:

```bash
npm run seed
```

To seed a remote/deployed database, explicitly set `ALLOW_REMOTE_SEED=true`.

## Authentication (Phase 3)

Full authentication and RBAC are implemented under `/api/v1/auth` and `/api/v1/admin/verify`. See [docs/AUTHENTICATION.md](docs/AUTHENTICATION.md) for sequence diagrams, token rotation, reuse detection, and cross-tab sync details.

- **Pages:** `/login`, `/signup`, `/forgot-password`, `/reset-password`, and protected `/dashboard`.
- **Development email delivery:** Password reset links are printed in the backend terminal via `DevConsoleEmailProvider` (never logged in production or returned in API responses).
- **Required secrets:** Set `JWT_ACCESS_SECRET` (>= 32 chars) in `backend/.env` for persistent sessions across restarts.

### Authentication Endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/v1/auth/register` | Register account + Free subscription |
| `POST` | `/api/v1/auth/login` | Authenticate user |
| `POST` | `/api/v1/auth/refresh` | Rotate refresh token cookie |
| `POST` | `/api/v1/auth/logout` | Revoke current session family |
| `POST` | `/api/v1/auth/logout-all` | Revoke all active user sessions |
| `POST` | `/api/v1/auth/forgot-password` | Request reset link (enumeration-safe) |
| `POST` | `/api/v1/auth/reset-password` | Atomically consume token & reset password |
| `GET` | `/api/v1/auth/me` | Current user & subscription entitlements |
| `PATCH` | `/api/v1/auth/profile` | Update allowed profile fields (`name`) |
| `POST` | `/api/v1/auth/change-password` | Change password & revoke other sessions |
| `GET` | `/api/v1/admin/verify` | Minimal admin-only RBAC verification endpoint |

## Implementation Status

- [x] Phase 1: Project foundation, design system, health API, testing, CI, docs
- [x] Phase 2: Database models, indexes, plan policies, downgrade & quota services, seed script, replica-set DB tests
- [x] Phase 3: Authentication, refresh token rotation, reuse detection, RBAC, password reset, auth UI, protected dashboard
- [ ] Phase 4: Websites management, dashboard analytics, crawler, and audit pipeline
- [ ] Phase 5: Scheduled audits (Agenda) and AI recommendations (Gemini)
- [ ] Phase 6: Subscription billing (Razorpay Test Mode) and production hardening
