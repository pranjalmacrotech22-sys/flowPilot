# FlowPilot Authentication Architecture

This document describes the authentication and authorization system implemented in **Phase 3**.

## Token & Cookie Strategy

| Token | Storage | Lifetime | Purpose |
| --- | --- | --- | --- |
| Access Token (JWT HS256) | Frontend JS memory only | `15m` | Bearer auth for API calls; includes `sub`, `sid`, `iat`, `exp`, `iss`, `aud` |
| Refresh Token (32-byte opaque) | `HttpOnly` cookie (`fp_refresh_token`, path `/api/v1/auth`) + SHA-256 hash in MongoDB | `7d` (max family `30d`) | Silent rotation & session restoration |
| Password Reset Token (32-byte opaque) | SHA-256 hash in MongoDB (`PasswordResetToken`) | `15m` | Single-use atomic password reset |

## Sequence Diagrams

### 1. Registration & Login

```mermaid
sequenceDiagram
    participant C as Client (Next.js)
    participant A as API (/api/v1/auth)
    participant DB as MongoDB

    C->>A: POST /register (name, email, password)
    A->>A: Validate (Zod), SHA-256 + bcrypt hash
    A->>DB: Transaction: User (role=user) + Free Subscription
    A->>DB: Create RefreshSession (SHA-256 hash, tokenFamilyId)
    A-->>C: 201 { user, subscription, accessToken } + Set-Cookie fp_refresh_token
    C->>C: Store accessToken in memory; redirect to /dashboard
```

### 2. Token Refresh Rotation & Reuse Detection

```mermaid
sequenceDiagram
    participant C as Client (Single-flight)
    participant A as API (/auth/refresh)
    participant DB as MongoDB

    C->>A: POST /refresh (Origin verified, HttpOnly cookie)
    A->>DB: Lookup RefreshSession by SHA-256(token)
    alt Already revoked (reuse detected!)
        A->>DB: Revoke entire tokenFamilyId
        A-->>C: 401 Reuse detected + Clear-Cookie
    else Active & unexpired (within familyExpiresAt)
        A->>DB: Atomically revoke old session
        A->>DB: Create new session in same family + link replacedBySessionId
        A-->>C: 200 { user, subscription, accessToken } + Set-Cookie rotated token
    end
```

### 3. Logout / Logout All

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant DB as MongoDB

    C->>A: POST /logout (or /logout-all)
    A->>DB: Revoke tokenFamilyId (or all user sessions)
    A-->>C: 200 + Clear-Cookie fp_refresh_token
    C->>C: Clear memory token + broadcast logout across tabs
```

### 4. Forgot & Reset Password

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant E as EmailProvider (Dev Console)
    participant DB as MongoDB

    C->>A: POST /forgot-password (email)
    A->>DB: Invalidate prior unused tokens, store SHA-256(newToken) (15m TTL)
    A->>E: sendPasswordResetEmail(resetUrl)
    A-->>C: 200 Generic success message (prevents enumeration)

    C->>A: POST /reset-password (token, newPassword)
    A->>DB: Transaction: Atomic consume + update passwordHash + revoke all sessions
    A-->>C: 200 Password reset (user signs in again)
```

## Cross-Tab Coordination

- Each tab holds its short-lived access token strictly in memory.
- Within a tab, `performSingleFlightRefresh()` shares one in-flight refresh promise so concurrent `401` responses never trigger duplicate token rotations.
- `BroadcastChannel('flowpilot-auth')` synchronizes `login` and `logout` events across tabs immediately.
