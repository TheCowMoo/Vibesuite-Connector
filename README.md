# Vibesuite — Webinar, Calendar & Client Workspace Control Panel

Vibesuite is a multi-tenant operations panel for webinar and event teams. It connects Google
Calendar, GoHighLevel (GHL) and Zoom to run invitation campaigns, track RSVPs and attendance, manage
client workspaces, and generate AI-assisted copy and recommendations.

## What it does

- **Campaigns & invitations** — upload or segment contact lists, split sends across multiple Google
  accounts, schedule campaigns, and send calendar invitations with Zoom/webinar links.
- **RSVP sync** — Google push notifications are delta-fetched; accepted/tentative/declined changes
  update GHL appointments, tags, DND and workflow-specific webhooks.
- **Calls & attendance** — sync Zoom reports, segment attended/no-show/not-invited people, and run
  per-call automations.
- **Client workspaces** — every connection, list, campaign, call and document belongs to a workspace,
  with owner/admin/member/viewer roles enforced server-side.
- **AI Copy Coach & Advisor** — historical copy patterns, optional live research and a
  human-in-the-loop recommendation queue.
- **Access & team** — first-run owner setup, per-workspace invites, one-time password resets and
  webhook-issued one-time client signup links.
- **Operations** — encrypted credentials, request logging with token redaction, healthchecks,
  graceful shutdowns, edge rate limits and Redis backup/restore tooling.

## RSVP pipeline

Event-driven, multi-tenant middleware that bridges the "silent" gap in Google Calendar push
notifications: Google notifies us that *something* changed (with an empty body), we delta-fetch the
changed events, detect which attendee RSVP status actually changed, and dispatch the corresponding
action to GoHighLevel (GHL) — updating appointment status, contact tags, DND, and firing a workflow
webhook per branch (yes / maybe / no).

```
Google Calendar ──(X-Goog-* headers, empty body)──▶ Nginx (SSL) ──▶ app-api (Fastify)
                                                                      │ route by channel → connection
                                                                      ▼ enqueue
                                                              Redis + BullMQ
                                                                      │
                                                                      ▼
                                                     app-worker ──▶ Google Delta Fetch
                                                                      │ detect RSVP change
                                                                      ▼
                                                          GHL v2 (status/tags/dnd/webhook)
```

- **app-api**: validates Google's channel token, resolves `X-Goog-Channel-ID` to a **connection**,
  returns `200 OK` in <100ms, enqueues a per-connection job.
- **app-worker**: loads the connection, acquires a per-connection lock, performs incremental
  `events.list` via `syncToken` (full sync on first run / `410 Gone` recovery), diffs attendee
  `responseStatus`, and dispatches.
- **redis**: connections + encrypted credentials, queue, per-connection state, dedupe locks,
  event→appointment mapping.
- **scheduler** (inside worker): renews every connection's watch channel before 30-day expiry.
- **dashboard** (in app-api): list/create/delete connections and drive OAuth onboarding.

## Concepts: "connections" (tenants)

A **connection** binds one Google Calendar to one GHL location:

- **Google auth**: `oauth` (user authorizes `calendar.events`) or `service_account` (domain-wide
  delegation).
- **GHL auth**: `oauth` (Marketplace) or `api_token` (private integration).
- Optional per-connection `webhookUrls` (`yes`/`maybe`/`no`) for the RSVP automation branches.

All runtime state is namespaced by connection id in Redis (`conn:{id}:*`).

## Workspaces (client isolation)

A **workspace** is the top-level tenant and the thing you show a client. Every connection, contact
list, campaign, call, invitation, document, AI setting, Zoom host, webhook setting and Advisor
analysis belongs to exactly one workspace. Nothing is shared between workspaces except the global
user identity (name, email, password) and DNS reputation results.

- The topbar switcher lists only workspaces you are a member of. The active workspace is stored in
  an HttpOnly cookie and re-validated on every request; the browser never supplies a trusted
  workspace id.
- One login can hold a different role in each workspace: **owner**, **admin**, **member** or
  **viewer**. Viewer is read-only and is the intended client stakeholder role.
- Guessing another workspace's connection/list/campaign/call id returns `404`, because every store
  filters by the server-resolved workspace before returning a record.
- Branding (name, logo URL, accent colour, invite from-name) is applied to the panel, invite pages
  and system email.
- Plans are assigned manually by the agency. Limits (connections, members, active campaigns,
  monthly invitations, AI, deliverability, custom branding) are enforced server-side.
- Owners can **archive**, **restore**, **export** (JSON, credentials and invite links removed) and,
  after archiving, **permanently delete** a workspace. Archived workspaces stay visible in
  **Settings → Data, audit & archived workspaces** and in the first-run workspace modal.

Existing single-workspace installations are migrated into a stable **Default workspace**:

```bash
cd app
npm run migrate:workspaces -- --dry-run   # report only
npm run migrate:workspaces                # idempotent; keeps old keys for rollback
```

## Repo layout

```
nginx/                 SSL termination + proxy
app/src/api/           ingestion endpoint + dashboard + connections/OAuth routes
app/src/oauth/         Google & GHL OAuth clients
app/src/queue/         BullMQ + Redis
app/src/workers/       sync pipeline + worker entrypoint
app/src/google/        per-connection auth, watch, delta sync
app/src/ghl/           per-connection GHL v2 client + handlers
app/src/domain/        connection store, state store, lock, transform, dedupe, bootstrap
app/src/scheduler/     per-connection watch renewal
app/src/scripts/       bootstrap-watch (<connectionId>), seed-connection (legacy env)
app/tests/             unit tests (routes, domain, auth, campaigns, signup, workspaces)
```

## Login, team, and password resets

Auth is off by default in development (`AUTH_ENABLED=false`). When enabled, the panel uses
Redis-backed sessions and four **per-workspace** roles:

- **owner** — workspace settings, branding, plan, people, archive/restore/export/delete, and all data;
- **admin** — integrations, accounts, campaigns, sends, settings and members (but not owner actions);
- **member** — day-to-day campaigns, lists, calls and invitations; no credentials or team/plan;
- **viewer** — read-only access, including client reporting; every write is rejected server-side.

A global user account can be a member of several workspaces with a different role in each. The
topbar switcher changes the active workspace; the server derives it from the workspace cookie and
verifies membership on every request.

**Production is fail-closed.** When `NODE_ENV=production`, the API and worker refuse to start unless
`AUTH_ENABLED=true`, `CREDENTIALS_ENCRYPTION_KEY` is set to at least 32 characters, and
`OAUTH_BASE_URL` uses `https://`. This prevents a forgotten env var from silently exposing the
Default workspace or storing credentials in plaintext. Development remains permissive.

There are no temporary passwords. Users reset through a one-time `/reset-password?token=…` link; owners
and admins can generate or email that link from **Team**, and can **Sign out everywhere**. Reset email
uses the Team → System email (GHL) path, never the invite webhook. New passwords must be at least 12
characters. See `docs/DEPLOYMENT.md` and `docs/USING.md` for the operational details.

External client signup can be triggered by `POST /webhooks/signup` with the shared
`SIGNUP_WEBHOOK_SECRET`. It returns a one-time `/signup?token=…` link (and can optionally email it
with `sendEmail: true`), locked to the payload email, that asks for name, password and confirmation
before creating a `viewer` or `member` in the named workspace. Only one link is active per email, and
the first successful submit consumes it. See `docs/DEPLOYMENT.md` for the payload, response and curl
example.

## Prerequisites

1. A public HTTPS domain pointing at the VPS (for Google push + OAuth redirects).
2. **Google**:
   - OAuth onboarding: a Google OAuth web-app client id/secret with redirect URI
     `https://your.domain/oauth/google/callback`.
   - Seed/service-account: a service account with the Calendar API enabled + calendar access.
3. **GoHighLevel**:
   - OAuth onboarding: a GHL Marketplace app client id/secret with redirect URI
     `https://your.domain/oauth/ghl/callback`.
   - API-token: a Private Integration token (+ location id).

## Setup

```bash
cp .env.example .env       # fill in real values
```

Key `.env` values: `OAUTH_BASE_URL`, `GOOGLE_WEBHOOK_URL`, optional OAuth app credentials, and
(strongly recommended) `CREDENTIALS_ENCRYPTION_KEY` to encrypt stored tokens at rest.

## Onboarding connections

**Option A — dashboard + OAuth (SaaS flow)**

1. Start the API: `cd app && npm run dev:api`, open `http://localhost:3000`.
2. "Create connection" (name, calendar id, location id, optional GHL API token + webhook URLs).
3. "Connect Google" (OAuth) — completes and auto-bootstraps (full sync + watch channel).
4. "Connect GHL" (OAuth) if you did not paste an API token.

**Option B — seed script (service account + GHL API token)**

```bash
cd app
npm run seed       # creates + bootstraps a connection from legacy .env values
```

**Manual bootstrap of an existing connection:**

```bash
npm run bootstrap -- <connectionId>
# or, after build: npm run bootstrap:prod <connectionId>
```

## Local development

```bash
cd app
npm install
npm run dev:api      # terminal 1 — API + dashboard (http://localhost:3000)
npm run dev:worker   # terminal 2 — worker + renewal scheduler + metrics
```

Run unit tests:

```bash
cd app
npm test
```

## Dashboard

`app/public` ships a single-page operator console served at `/`: Google account health, contact
lists, one-off invitations, campaigns, and who attended each call. **Campaign CRM** joins the RSVP,
sending account, Zoom attendance, RSVP history and a campaign-scoped note on one row, with filters and
CSV export; it is available per campaign under **Details → People** and as a full view under *Insights*.
The **Statistics** tab rolls every campaign and session into one view — invitations per day, reply mix,
per-mailbox results and top campaigns — and shows clearly-labelled sample data on a brand-new account
instead of a wall of zeros (nothing is stored). Its owner/admin **Suggested actions** card reuses the
Assistant’s stored analysis for the selected period, with read-only verification, attendance and copy
insights plus server-generated links; period changes do not spend an AI request.

Use the topbar **workspace switcher** to move between client workspaces. Settings shows the active
workspace's plan/usage, branding, accounts, people, a workspace audit trail, and archived-workspace
restore/export/delete controls. A new workspace starts with a setup checklist on the Campaigns view.

For a task-by-task walkthrough — what a campaign is for, how to start one, what the statuses mean, and
how to read the numbers — see [`docs/USING.md`](docs/USING.md).

## Docker (VPS deployment)

```bash
docker compose up -d --build
```

- `redis` (persistent volume), `app-api`, `app-worker`, and `nginx` (SSL).
- Replace the placeholder cert paths in `nginx/conf.d/default.conf` and run certbot to obtain
  certificates, or mount existing ones.
- See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the full first-deploy, SSL, update, and
  troubleshooting playbook.

## RSVP → GHL mapping

| Google `responseStatus` | GHL status | Tags added | Trigger |
|---|---|---|---|
| `accepted`  | `confirmed` | `rsvp-yes` | confirmed webhook |
| `tentative` | `tentative`* | `rsvp-maybe` | tentative webhook |
| `declined`  | `cancelled` | `rsvp-no`, `communication-stopped` + DND | declined webhook |
| `needsAction` | `pending`* | `rsvp-pending` | none |

\* GHL native appointment statuses are typically `new/confirmed/cancelled/showed/noshow/invalid`;
`tentative`/`pending` are expressed via tags + custom field + webhook branch. Verify the exact
status field/enum against the GHL v2 reference before production use.

## Observability & metrics

- `app-api` exposes Prometheus-style metrics at `/metrics` (ingestion: received/rejected/enqueued).
- `app-worker` serves `/metrics` on `METRICS_PORT` (default `9090`): sync runs, RSVP dispatches by
  status, duplicates skipped, GHL errors, watch renewals.
- `/healthz` (liveness) and `/readyz` (Redis ping) on both.
- `SIGTERM`/`SIGINT` stop schedulers, drain active BullMQ jobs, then close queues and Redis.
  `SHUTDOWN_TIMEOUT_MS` is the hard ceiling; compose supplies matching `stop_grace_period` values
  and healthchecks for both services.
- API requests are logged through pino with `x-request-id` (or a generated UUID). Authorization,
  cookie, token/query secrets, passwords and API keys are redacted; health/metrics probes log at
  `warn`.

Key counters: `webhook_received_total`, `webhook_rejected_total`, `jobs_enqueued_total`,
`sync_processed_total{type}`, `rsvp_dispatched_total{status}`, `rsvp_duplicates_skipped_total`,
`ghl_errors_total{status}`, `watch_renewals_total`.

## API surface

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/workspaces` | workspaces you belong to (pass `?includeArchived=1` for archived ones) |
| POST | `/api/workspaces` | create a client workspace (owner/admin of the current workspace) |
| POST | `/api/workspaces/:id/switch` | set the active workspace after membership validation |
| PATCH | `/api/workspaces/:id` | update workspace name/branding |
| PATCH | `/api/workspaces/:id/plan` | manual plan tier/limits (billing owner only) |
| GET | `/api/workspaces/:id/usage` | plan limits plus current account/member/campaign usage |
| GET | `/api/workspaces/:id/audit` | recent workspace audit entries (owner/admin) |
| GET | `/api/workspaces/:id/export` | JSON export without credentials or invite links |
| POST | `/api/workspaces/:id/archive` | archive a workspace (owner) |
| POST | `/api/workspaces/:id/restore` | restore an archived workspace (owner) |
| DELETE | `/api/workspaces/:id` | permanently purge an archived workspace (owner, name confirmation) |
| GET | `/api/connections` | list connections (secrets stripped) |
| POST | `/api/connections` | create connection (`pending_google`) |
| GET | `/api/connections/:id` | get one connection |
| POST | `/api/connections/:id/bootstrap` | full sync + create watch channel |
| PATCH | `/api/connections/:id` | update delivery, attendance, workflow and roster **templates** |
| DELETE | `/api/connections/:id` | delete connection |
| GET | `/oauth/google/start?connectionId=` | redirect to Google OAuth |
| GET | `/oauth/google/callback` | complete Google OAuth |
| GET | `/oauth/ghl/start?connectionId=` | redirect to GHL OAuth |
| GET | `/oauth/ghl/callback` | complete GHL OAuth |
| POST | `/api/connections/:id/email-verification/test` | one-address GHL verification readiness probe |
| POST | `/api/list-uploads` | start a chunked/resumable list upload |
| PUT | `/api/list-uploads/:id/chunks/:index` | store one text chunk (small request) |
| POST | `/api/list-uploads/:id/complete` | assemble, validate and create the list |
| DELETE | `/api/list-uploads/:id` | discard an in-flight upload |
| POST | `/api/lists/:id/verify` | queue a list-wide GHL email-verification run |
| GET | `/api/lists/:id/verify` | verification status and counts |
| POST | `/api/lists/:id/verify/cancel` | cancel a running verification |
| GET | `/api/campaigns/:id/verification` | verification summary for a campaign audience |
| POST | `/api/campaigns/:id/copy-suggestions` | AI copy suggestions from saved copy, stats and historical patterns (read-only) |
| GET | `/api/stats/overview?days=30` | cross-campaign statistics (1–365 days) |
| POST | `/api/advisor/analyze` | run the built-in + optional AI check for `{days}` (owner/admin; 1–365, default 30) |
| GET | `/api/advisor` | stored Assistant analysis, apply log and privacy appendix (owner/admin) |
| GET | `/api/stats/export?scope=campaigns&period=all` | download one statistics table as CSV or JSON |
| GET | `/api/campaigns/:id/crm` | per-person campaign CRM (filters + pagination) |
| GET | `/api/campaigns/:id/crm/export` | all filtered campaign people as CSV |
| PATCH | `/api/campaigns/:id/crm/notes` | save a campaign-scoped note/follow-up |
| PUT | `/api/sessions/:id/result-webhooks` | save per-result post-call webhooks (no GHL account needed) |
| PUT | `/api/sessions/:id/attendance-actions` | save this call's own after-call action copy |
| POST | `/api/sessions/:id/attendance-actions/from-account` | reset the call copy to its action account template |
| POST | `/api/sessions/:id/workflows/preview` | workflow matches from the call copy (no GHL writes) |
| POST | `/api/sessions/:id/workflows/apply` | add selected matches to workflows |
| POST | `/api/sessions/:id/workflows/assign` | manually add one contact to a workflow |

## Notes & caveats

- **Large lists upload in chunks.** The browser splits a file into small requests and the API
  reassembles it before creating the normal list record. Defaults are 100 MB / 100,000 rows and a
  4 MB chunk, configurable with `LIST_MAX_UPLOAD_MB`, `LIST_MAX_ROWS`, and `LIST_UPLOAD_CHUNK_MB`.
  Abandoned uploads expire with `LIST_UPLOAD_TTL_MINUTES`.
- **Simple post-call webhooks need no GHL account.** `PUT /api/sessions/:id/result-webhooks` maps
  Attended / Brief visit / No-show / Walk-in to optional URLs. Every matching person gets the normal
  per-person attendance payload; the dispatch is independent of GHL tags, workflows and action accounts.
- **After-call actions are per call.** Creating a call copies its selected action account's template;
  editing the call changes only that call. Every attendee is evaluated against the call copy, regardless
  of which Google account invited them, and all GHL contact/workflow actions run in the action account's
  location. Account settings are templates for new calls; existing calls keep their copies. Calls created
  before this feature use the account settings until their actions are saved once.
- **Copy Coach is human-in-the-loop.** AI suggestions are previews only; the operator must edit and press
  **Save copy**. It sends the current campaign copy, aggregate variant stats, list criteria and retrieved
  knowledge notes to the configured AI provider — never recipient emails, names or individual replies.
  Historical feature patterns are observational; optional web research is off unless the operator ticks
  it and a provider key is configured. It is available only before sending starts, and it never picks a
  winner automatically.
- **Email verification is pre-send, not bounce data.** `POST /email/verify` asks GHL whether a mailbox
  looks deliverable, catch-all, unknown or do-not-send. It requires `lc-email.readonly` and a location
  on LC Email/Mailgun, is billed to the GHL wallet (about $2.50 per 1,000 checks) and is cached for
  30 days. Results are warning-only: `undeliverable` and `do_not_send` are skipped; catch-all, unknown
  and unchecked addresses still go out with a warning. Google Calendar invitations still do not expose
  delivery or bounce status.
- Google push notifications are **not 100% reliable**, and the webhook answers Google `200` before it
  enqueues the job — so a dropped notification or a failed enqueue has no retry path. The
  **reconciliation sweep** (`scheduler/reconcile.ts`) closes that gap: it calls `processSync()` for
  every active connection every `SYNC_RECONCILE_INTERVAL_MS` (default 15 min, `0` disables), plus
  once at worker startup, so a restart is also a recovery point. Because `processSync()` is
  idempotent it is a cheap no-op when nothing changed. Note it **bounds** the delay rather than
  eliminating it — worst case is one interval. `scheduler/renewal.ts` only renews the watch channel
  itself; it does not reconcile. You can always force a re-sync manually via a synthetic
  notification or by clearing the stored token.
- Event ↔ GHL appointment linkage uses the per-connection Redis mapping table
  (`conn:{id}:map:event:{eventId}`). Populate it at booking time; if absent, the worker still
  applies contact tags, DND, and the webhook (appointment status update is best-effort).
- **Idempotency**: each dispatch is fingerprinted (connection + event + attendee + status + Google
  `updated` timestamp). A Redis `SET NX` guard (5-min TTL) plus GHL `Idempotency-Key` headers
  prevent duplicate side effects from BullMQ retries or burst notifications.
- **Security**: store a strong `CREDENTIALS_ENCRYPTION_KEY` so OAuth/API tokens are AES-256-GCM
  encrypted at rest in Redis. Without it, tokens are stored in plaintext (dev fallback).
- GHL OAuth Marketplace endpoints/scope names and the appointment-status field name should be
  verified against the current GHL docs before going live.
#   V i b e s u i t e - C o n n e c t o r  
 