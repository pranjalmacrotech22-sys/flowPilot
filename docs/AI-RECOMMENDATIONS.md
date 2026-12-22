# FlowPilot AI-Powered Recommendations

This document describes the **Phase 9** AI recommendation system.

## Provider Abstraction

FlowPilot uses a provider-agnostic `AIProvider` interface with two implementations:
- **`GeminiAIProvider`** (`@google/genai`, default `gemini-2.5-flash`) — used when `AI_PROVIDER=gemini`.
- **`GroqAIProvider`** (OpenAI-compatible REST JSON mode, default `llama-3.3-70b-versatile`) — used when `AI_PROVIDER=groq`.

## Security & Prompt Injection Safeguards

- Sends **only** sanitized, compacted structured `AuditReport` JSON — **never** raw website HTML, cookies, passwords, tokens, or internal infrastructure details.
- Treats website titles, URLs, and evidence strictly as **untrusted data** in a dedicated user message separated from the versioned system prompt (`AI_PROMPT_VERSION = '1.0.0'`).
- Validates all model output strictly with Zod (`response-validator.service.ts`), deduplicates titles, enforces max array/string lengths, and strips any `relatedIssueCodes` not present in the actual audit report.

## Idempotency, Caching & Retries

- One `AIRecommendation` record per `auditReportId` (unique index).
- Deterministic SHA-256 `inputHash` prevents duplicate external provider calls for unchanged reports (`AI_CACHE_ENABLED=true`).
- Executed asynchronously via Agenda (`ai.generate_recommendations`) with separate `AI_WORKER_CONCURRENCY`, exponential backoff (`60s` → `120s`, cap `900s`), and Business plan priority.
- Audit completion **never** depends on AI generation succeeding.

## API Endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/audits/:id/ai` | Get AI status and validated recommendations |
| `POST` | `/api/v1/audits/:id/ai/generate` | Queue eligible AI generation (`202 Accepted`) |
| `GET` | `/api/v1/websites/:id/ai/latest` | Latest AI recommendation for a website |
| `GET` | `/api/v1/websites/:id/ai/history` | Paginated AI recommendation history |
