# LendLoop

**Borrow what you need. Lend what you don't.**

A neighborhood tool-lending board: neighbors list tools, request to borrow
them for a date range, and get automated notifications and overdue reminders.

Built with **Next.js (App Router) + TypeScript**, **Clerk** for auth,
**Convex** for data/backend logic, and **n8n** for automation.

## What it does

- **Public page** — LendLoop name + tagline, a read-only list of tools
  (name + category only, no owner details), and a Clerk
  "Sign in to lend or borrow" button.
- **Signed-in users** — list a tool (name, category, condition, short
  description); browse all tools filterable by category; request to borrow
  for a date range; approve/decline requests on their own tools; mark loans
  returned. Views: *All tools*, *My listings*, *My requests*,
  *Incoming requests*.
- **Roles** — `admin` can remove any listing, view all loans, and mark
  lenders as **Trusted Lender**. Regular users can only CRUD their own
  listings and act on their own requests. All of this is enforced inside
  Convex functions (`convex/lib/auth.ts`), not just hidden in the UI.
- **Automation (n8n)**
  1. *Request notifications* — Convex sends an HMAC-signed webhook to n8n on
     borrow-request create / approve / decline / return; n8n verifies the
     signature and notifies the relevant user (mock/logged by default).
  2. *Overdue reminders* — a daily n8n schedule fetches overdue loans from a
     signed Convex HTTP endpoint, reminds each borrower, and writes the
     reminder status back to Convex (idempotently).
  - Recent automation activity is shown on each loan in the dashboard.

## Architecture

```
Browser ── Next.js (App Router, TypeScript)
             │  Clerk session (JWT template "convex")
             ▼
           Convex ── queries/mutations (RBAC enforced here)
             │  signed webhook (HMAC-SHA256, retries, logged)
             ▼
           n8n ── verify signature → notify user (mock log)
             │
             ├─ daily schedule → signed GET /overdue-loans (Convex HTTP)
             └─ signed POST /reminder-status (idempotent write-back)
```

- `app/` — pages: `/` public, `/dashboard`, `/admin`, `/sign-in`, `/sign-up`.
- `components/` — providers, auth controls, public tool grid, dashboard, admin.
- `convex/` — `schema.ts`, `tools.ts`, `requests.ts`, `users.ts`,
  `automation.ts` (HMAC + webhook sender + reminder logic), `http.ts`
  (signed endpoints for n8n), `lib/auth.ts` (RBAC helpers).
- `n8n/` — exported workflow JSON (no secrets inside).
- `docker-compose.yml` — self-hosted n8n for local development.

If Clerk/Convex are not configured yet, the app runs in a clearly labeled
**demo mode** with seed data on the public page, so it can be screenshotted
before any accounts exist.

## Local setup

### 1. Install and run in demo mode (no accounts needed)

```bash
npm install
npm run dev
# open http://localhost:3000
```

### 2. Create a Clerk app

1. Sign up at <https://clerk.com> and create an application
   (email sign-in is enough).
2. Copy the **Publishable key** and **Secret key** from
   *Dashboard → API Keys* into `.env.local` (copy `.env.example` first):

   ```bash
   cp .env.example .env.local
   ```

3. In Clerk, go to *JWT Templates*, create one named **`convex`**
   (Clerk has a Convex preset), and note your **Issuer URL**
   (looks like `https://your-app.clerk.accounts.dev`).

### 3. Create a Convex project

```bash
npx convex dev
```

This logs you in, creates a deployment, writes `NEXT_PUBLIC_CONVEX_URL` to
`.env.local`, and regenerates `convex/_generated/` with typed references
(the committed stubs are only there so the repo typechecks beforehand).

Then, in the **Convex dashboard → Settings → Environment Variables**, set:

| Variable | Value |
| --- | --- |
| `CLERK_JWT_ISSUER_DOMAIN` | Your Clerk Issuer URL from step 2 |
| `ADMIN_EMAILS` | Your email (comma-separated) — makes you the first admin |
| `N8N_WEBHOOK_URL` | `http://localhost:5678/webhook/lendloop-events` (see note below) |
| `N8N_WEBHOOK_SECRET` | A long random string (same value n8n gets) |
| `AUTOMATION_SHARED_SECRET` | Another long random string |

> Note: Convex runs in the cloud, so it cannot reach `localhost:5678`.
> For local testing, expose n8n with a tunnel (e.g. `ngrok http 5678`)
> and use that public URL + `/webhook/lendloop-events` as
> `N8N_WEBHOOK_URL`. The daily-reminder direction (n8n → Convex) works
> without a tunnel because Convex HTTP endpoints are public:
> `https://<your-deployment>.convex.site`.

### 4. Run n8n and import the workflows

```bash
# Put the same secrets in a local .env for docker compose:
#   LENDLOOP_WEBHOOK_SECRET=...        (same as N8N_WEBHOOK_SECRET above)
#   LENDLOOP_AUTOMATION_SECRET=...     (same as AUTOMATION_SHARED_SECRET)
#   CONVEX_HTTP_URL=https://<your-deployment>.convex.site
docker compose up -d
# open http://localhost:5678 and create the owner account
```

In n8n: *Workflows → Import from File* and import all three files from
`n8n/`:

1. `lendloop-request-notifications.json` — activate it; its webhook path is
   `lendloop-events`.
2. `lendloop-overdue-reminders.json` — activate it (runs daily 09:00 UTC).
3. `lendloop-error-handler.json` — then open the other two workflows'
   *Settings* and set **Error Workflow** to this one, so failures are
   visible instead of silent.

### 5. Run the app for real

```bash
npm run dev        # Next.js on http://localhost:3000
npx convex dev     # keep running in a second terminal
```

Sign in, list a tool, and (with a second account) request it. Approve the
request, set the end date in the past via a short loan, and run the
overdue workflow manually in n8n to see the reminder + write-back.

## Environment variables

Next.js (`.env.local`): `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`,
`CLERK_SECRET_KEY`, `NEXT_PUBLIC_CLERK_SIGN_IN_URL`,
`NEXT_PUBLIC_CLERK_SIGN_UP_URL`, `NEXT_PUBLIC_CONVEX_URL`,
`CONVEX_DEPLOYMENT`. See `.env.example`.

Convex (dashboard): `CLERK_JWT_ISSUER_DOMAIN`, `ADMIN_EMAILS`,
`N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET`, `AUTOMATION_SHARED_SECRET`.

n8n (docker compose env): `LENDLOOP_WEBHOOK_SECRET`,
`LENDLOOP_AUTOMATION_SECRET`, `CONVEX_HTTP_URL`.

Secrets never live in workflow JSON or in the repo — only in env vars /
n8n credentials.

## Security & data-minimization decisions

- **Public data is minimal.** The signed-out query returns only tool name,
  category, and availability — no owner name, email, or description.
- **RBAC is server-side.** Every Convex mutation checks ownership/role
  (`convex/lib/auth.ts`); e.g. only the lender can approve a request, only
  owners/admins can remove a listing. The UI hiding buttons is just UX.
- **We store very little personal data:** Clerk user id, optional display
  name/email (needed for notifications), role, trusted flag. No addresses,
  phone numbers, or payment details.
- **Webhooks are HMAC-signed both ways** (SHA-256, constant-time compare).
  The overdue-loans GET also includes a timestamp with a 5-minute replay
  window. Unsigned/badly signed requests get `401`.
- **Idempotent write-backs.** Each reminder carries a stable `externalId`
  (`reminder-<requestId>-<date>`); Convex ignores duplicates, so n8n
  retries/re-runs cannot double-count.
- **Failures are visible.** The Convex→n8n sender retries 3× with backoff
  and logs success/failure as an automation event on the loan; n8n HTTP
  nodes retry, and an error workflow logs anything that still fails.
- **Minimal webhook payloads.** n8n receives ids, event type, tool name,
  dates, and the recipient's name/email — nothing else.
- **Double-booking guard.** A borrow request overlapping an approved loan
  for the same tool is rejected in the mutation.

## What I would change for production

- Replace mock/logged notifications with real email (e.g. Resend) or
  Telegram, with per-user notification preferences and opt-out.
- Host n8n (or use n8n Cloud) behind HTTPS with its own auth, and rotate
  the shared secrets; add IP allow-listing where possible.
- Add rate limiting and abuse controls (max listings/requests per user,
  report/block flow), plus image uploads for tools with moderation.
- Add a proper availability calendar (multiple future bookings per tool)
  instead of the single `available/on_loan` status.
- Add tests: Convex function tests for RBAC/overlap rules and an
  end-to-end happy path; add CI running `npm run typecheck` + build.
- Add deposits/insurance handling and a dispute flow before real strangers
  lend valuable tools; add audit logging for admin actions.
- Localize dates/timezones per user instead of UTC dates.

## Verification

```bash
npm run typecheck
npm run build
```
