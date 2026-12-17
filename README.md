# LendLoop — Neighborhood Tool-Lending Board & Automated Workflows

Built with **Next.js App Router**, **TypeScript**, **Tailwind CSS v4**, **Clerk Authentication**, **Convex Backend + HTTP Actions**, and **n8n Workflow Automation**.

## Architecture

```mermaid
flowchart LR
  UI["Next.js App Router UI"] -->|Clerk JWT| CVX["Convex Backend (RBAC + DB)"]
  CVX -->|Signed Outbound POST + HMAC-SHA256| N8N1["n8n Workflow 01: Borrow Notification"]
  N8N1 -->|Idempotent Write-Back + X-Idempotency-Key| WH["/api/webhooks/n8n & Convex HTTP"]
  CRON["n8n Workflow 02: Daily 09:00 Schedule"] -->|Signed GET| OVERDUE["/api/n8n/overdue"]
  CRON -->|Batch + Retry + Idempotency Key| WH
```

## Core Security, RBAC & Data-Minimization Decisions

1. **Authentication & Strict RBAC (`convex/authHelpers.ts`):**
   - `users` stores `role: "admin" | "user"` bound to verified Clerk `identity.subject`.
   - `requireUser` rejects unauthenticated requests; `requireAdmin` gates listing moderation (`adminArchiveTool`) and automation audit views (`listAdminOverview`); `assertOwnerOrAdmin` enforces object-level authorization so only the tool owner or an admin can approve/decline/mark-returned borrow requests.
2. **Data Minimization:**
   - The schema (`convex/schema.ts`) stores **coarse neighborhood zones only** (e.g., `"Oakwood North · Zone A"`) rather than home street addresses, phone numbers, or coordinates.
   - Audit logs (`auditLogs`) record actor Clerk IDs and resource IDs without duplicating PII payloads.
3. **HMAC-SHA256 Webhook Signing + Replay Window (`src/lib/hmac.ts`, `convex/http.ts`, `src/app/api/webhooks/n8n/route.ts`):**
   - Every Next.js/Convex <-> n8n request carries `X-LendLoop-Timestamp` and `X-LendLoop-Signature: sha256=<hex>` signed over `${timestamp}.${rawBody}` using `LENDLOOP_WEBHOOK_SECRET`.
   - Constant-time comparison (`crypto.timingSafeEqual` / bitwise XOR loop) prevents timing leaks, and timestamps outside a **300-second (5-minute)** window are rejected with `401`.
4. **Idempotent Write-Backs & Retries:**
   - Both n8n workflows include `X-Idempotency-Key` (`01-borrow-notification:<requestId>` and `02-daily-overdue:<requestId>:<YYYY-MM-DD>`) plus exponential retries (`maxTries: 3`).
   - `recordIdempotentCallback` queries `webhookDeliveries.by_idempotency_key` before patching `borrowRequests` so network retries never send duplicate notifications or overwrite timestamps.

## Included Exported n8n Workflows

- `n8n/workflows/01-borrow-request-notification.json` — Webhook trigger → Code node HMAC-SHA256 + timestamp verification → 401 rejection branch on invalid signature → HTTP Request idempotent callback (`maxTries: 3`) + error fallback response.
- `n8n/workflows/02-daily-overdue-reminders.json` — Daily `09:00` Schedule Trigger → signed `GET /api/n8n/overdue` → filter unreminded loans → Split In Batches → signed idempotent `POST` marking `overdueReminderSentAt`.

## Local Setup

1. Copy environment template:
   ```bash
   cp .env.example .env.local
   ```
2. Install dependencies and start Next.js:
   ```bash
   npm install
   npm run dev
   ```
   *(Works immediately in Interactive Preview Mode without cloud keys; add Clerk + Convex env vars to connect live auth & database.)*
3. Start n8n locally via Docker Compose:
   ```bash
   docker compose up -d
   ```
   Import `n8n/workflows/01-borrow-request-notification.json` and `n8n/workflows/02-daily-overdue-reminders.json` inside n8n at `http://localhost:5678` (or sync `./n8n/workflows`).
4. Push Convex schema when connected to a Convex project:
   ```bash
   npx convex dev
   ```

## Environment Variables

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` / `CLERK_SECRET_KEY` | Clerk authentication & `clerkMiddleware` route protection |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex `auth.config.ts` JWT verification |
| `NEXT_PUBLIC_CONVEX_URL` | Convex real-time React client URL |
| `LENDLOOP_WEBHOOK_SECRET` | Shared HMAC-SHA256 key (`>=32` random chars) between app and n8n |
| `N8N_BORROW_WEBHOOK_URL` | Inbound n8n webhook URL for Workflow 01 |
| `N8N_ENCRYPTION_KEY` | Docker n8n credential encryption key |

## Production Readiness Checklist

- Move webhook idempotency completely to persistent Convex `webhookDeliveries` (enabled via `convex/http.ts` in live mode) instead of the local Next.js in-memory `Map` used during preview mode.
- Rotate `LENDLOOP_WEBHOOK_SECRET` and `N8N_ENCRYPTION_KEY` via secret manager (Vercel / AWS Secrets Manager) and terminate TLS in front of n8n (`https://`) rather than plain HTTP.
- Add Upstash Redis rate limiting on `/api/webhooks/n8n` and Clerk webhook user-provisioning sync (`/api/webhooks/clerk` via Svix signature verification).
- Enforce Convex cron backup + dead-letter alerting in n8n (Slack/PagerDuty error workflow) if notification delivery exhausts 3 retries.
