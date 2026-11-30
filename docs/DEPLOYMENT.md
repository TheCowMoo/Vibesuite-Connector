# Deployment Guide

> Complete first-deploy, SSL, update, and troubleshooting playbook for the Vibesuite Connector stack.
> For design decisions and the Redis key map see [`architecture.md`](architecture.md); for day-to-day
> operations see [`runbook.md`](runbook.md).

## TL;DR — push an update

```bash
git fetch origin && git reset --hard origin/main
docker compose up -d --build --force-recreate
docker compose restart nginx
curl -s https://connect.vibesuite.io/api/lists
```

> **Copy-paste rules:** paste **one command at a time** and press Enter. Do **not** include the
> `ubuntu@...$` prompt or any trailing `#` comment — pasting those produces
> `bash: syntax error near unexpected token 'newline'` or `...: No such file or directory`.

## Stack overview

| Service      | Image / build   | Role                                                             |
|--------------|-----------------|------------------------------------------------------------------|
| `redis`      | `redis:7-alpine`| state, BullMQ queue, encrypted credentials (persistent volume `redis-data`) |
| `app-api`    | `./app`         | Fastify API + control panel (exposes `3000` internally)          |
| `app-worker` | `./app`         | BullMQ sync worker + watch renewal + metrics (`9090` internally) |
| `nginx`      | `./nginx`       | TLS termination + reverse proxy (publishes `80` + `443`)         |

All services share one Compose network and address each other by **service name** (`redis`, `app-api`).
Only `nginx` publishes host ports.

---

## Prerequisites

- Linux VPS with Docker Engine + Compose v2.
- A domain with an `A` record → VPS IP. **Live domain: `connect.vibesuite.io`.**
- Ports `80` and `443` open (firewall / cloud security group).
- Google Cloud project with the **Calendar API enabled**; OAuth web-app client (redirect
  `https://connect.vibesuite.io/oauth/google/callback`) and/or a service account.
- GoHighLevel private-integration token (or Marketplace app).

---

## 1. First deploy

```bash
git clone <repo-url> && cd <repo>
cp .env.example .env
docker compose up -d --build
```

Edit `.env` before the build, at minimum:

- `OAUTH_BASE_URL=https://connect.vibesuite.io`
- `GOOGLE_WEBHOOK_URL=https://connect.vibesuite.io/webhooks/google/calendar`
- `CREDENTIALS_ENCRYPTION_KEY=<strong random key>`
- `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET` (or service-account vars)
- `GHL_OAUTH_*` (or `GHL_API_TOKEN` + `GHL_LOCATION_ID`)

Notes:

- `REDIS_URL` is pinned to `redis://redis:6379` in `docker-compose.yml` and **must stay that way**
  inside Compose — the `.env` `redis://127.0.0.1:6379` value is only for running outside Docker.
- Generate the encryption key with `openssl rand -hex 32`. It protects GHL/Google tokens **and AI
  provider API keys** at rest; rotating it invalidates all stored secrets.
- The **AI provider keys** (OpenAI / Claude / Gemini / DeepSeek / custom) are configured in the
  dashboard (**Settings → AI**), not in `.env`.

### GHL email verification (optional, paid)

Pre-send mailbox checks use HighLevel's `POST /email/verify` endpoint. They are **not** a bounce
metric for Google Calendar invitations.

1. Add the **`lc-email.readonly`** scope to the GHL Marketplace app (or the private integration
   token). Existing GHL OAuth connections must reconnect before the scope is available; a private
   token must be regenerated with the scope.
2. Use a GHL location on **LC Email or Mailgun**. The endpoint is unavailable for other providers.
3. GHL bills each check to the location/company wallet — approximately **$2.50 per 1,000 checks**.
   The app only displays an estimate; GHL is the source of truth for the charge.
4. Configure the run limits in `.env`:

   ```bash
   EMAIL_VERIFY_QUEUE_NAME=email-verify-queue
   EMAIL_VERIFY_CONCURRENCY=3
   EMAIL_VERIFY_CACHE_DAYS=30
   EMAIL_VERIFY_MAX_PER_RUN=10000
   EMAIL_VERIFY_COST_PER_1000=2.5
   ```

5. Rebuild **both** `app-api` and `app-worker`; the worker runs the `email-verify-queue`.
6. Prove the setup with one address before a list-wide run:

   ```bash
   curl -s -X POST https://connect.vibesuite.io/api/connections/<connectionId>/email-verification/test \
     -H 'Content-Type: application/json' \
     -d '{"email":"you@example.com"}'
   ```

   A 403 means the scope is missing; a 400/404 means the location is not on LC Email/Mailgun; a 402
   means the wallet needs topping up. The same probe is available in the Google account menu as
   **Test email verification**.

Verification is warning-only: `undeliverable` and `do_not_send` are skipped, while catch-all, unknown
and unchecked addresses still send with a warning. The cache means re-running a list only pays for
new addresses.

### Copy Coach research (optional)

Copy Coach works with current-campaign evidence and a cached historical feature analysis without any
extra provider. Live web research is **off by default** and uses a search API only when the operator
ticks the box. The first adapter is Tavily.

```bash
COPY_PATTERNS_CACHE_MINUTES=60
COPY_RESEARCH_ENABLED=false
COPY_RESEARCH_PROVIDER=tavily
# COPY_RESEARCH_API_KEY=
COPY_RESEARCH_MAX_SOURCES=5
COPY_RESEARCH_CACHE_HOURS=168
```

- Set `COPY_RESEARCH_ENABLED=true` and `COPY_RESEARCH_API_KEY` to enable live research.
- The queries are generic topic/objective phrases. They do not include the campaign copy, list name,
  recipient data or account identity.
- Results are cached and cited; they are supplementary to the campaign's own evidence.
- No new worker is required; the API performs the search and caches the sources.
- Historical feature patterns are observational, not causal, and refresh from cached stats.

---

## 2. SSL / TLS

The `nginx` image bundles `certbot`. The live cert lives at
`./nginx/certs/live/connect.vibesuite.io/` (mounted to `/etc/letsencrypt` inside the container).

### Renew (already issued)

```bash
docker compose exec nginx certbot renew
docker compose restart nginx
```

### Issue for a new / first domain

The HTTPS server block references a cert that does not exist yet, so on a fresh box:

1. Update `server_name` and the `ssl_certificate*` paths in `nginx/conf.d/default.conf` to your domain.
2. Temporarily **comment out the entire `listen 443 ssl` server block** so nginx can start without the cert.
3. Start nginx and issue via webroot (the ACME challenge location is already routed to `/var/www/certbot`):

   ```bash
   docker compose up -d --build nginx
   docker compose exec nginx certbot certonly --webroot \
     -w /var/www/certbot -d connect.vibesuite.io \
     --email you@example.com --agree-tos --no-eff-email
   ```

4. Restore the HTTPS block and rebuild:

   ```bash
   docker compose up -d --build nginx
   ```

### Auto-renewal (optional)

```bash
(crontab -l 2>/dev/null; echo "0 3 * * * cd <repo> && docker compose exec -T nginx certbot renew -q && docker compose restart nginx") | crontab -
```

---

## 3. Verify

- `curl -s https://connect.vibesuite.io/healthz` → `{"status":"ok"}`
- `curl -s https://connect.vibesuite.io/readyz` → `{"status":"ready"}` (Redis ping)
- `curl -s https://connect.vibesuite.io/metrics` → ingestion metrics (Prometheus text)
- Open `https://connect.vibesuite.io/` → control panel (connections / lists / knowledge / settings)
- End-to-end: create a connection, connect Google, change an attendee RSVP → worker logs
  `dispatching RSVP change` and GHL receives the mapped update.

Worker metrics (`9090`) are **not published**; inspect from inside the network if needed
(`docker compose exec app-worker wget -qO- http://localhost:9090/metrics`).

### Confirm the new code is actually live

After any update, prove the new code made it onto the box:

```bash
ls app/src/api/routes/
curl -s https://connect.vibesuite.io/api/lists
```

`ls` should list `ai.ts  knowledge.ts  lists.ts`; `curl` should print `{"lists":[]}` (old code → `404`).

Then hard-refresh the browser with **Ctrl+F5** — you should see **Lists** and **Knowledge** nav items
and a **Settings → AI provider** card.

---

## 4. Updating the stack

### Push from your workstation (PowerShell → SSH)

On your local machine:

```powershell
cd "c:\path\to\repo"
git push origin main
```

Over SSH on the VPS:

```bash
cd ~/Vibesuite-Connector
git fetch origin && git reset --hard origin/main
docker compose up -d --build --force-recreate
docker compose restart nginx
```

### VPS-local changes block `git pull`

If `git pull` prints:

```
error: Your local changes to the following files would be overwritten by merge:
        nginx/conf.d/default.conf
Please commit your changes or stash them before you merge.
Aborting
```

…it means a tracked file was edited **directly on the server** (most often `nginx/conf.d/default.conf`
during an SSL change). Make the server match the remote exactly:

```bash
git fetch origin && git reset --hard origin/main
```

This is safe: `nginx/certs/`, `nginx/www/`, and `.env` are **gitignored**, so your certificate,
certbot webroot, and secrets are untouched.

### Did the pull actually take?

Before building, confirm the new code is on disk:

```bash
git log --oneline -3
ls app/src/api/routes/
```

`git log` should show the new commit SHAs; `ls` should list `ai.ts  knowledge.ts  lists.ts`. Then build:

```bash
docker compose up -d --build --force-recreate
docker compose restart nginx
```

### Update quirks (learned on the VPS)

1. **nginx config changes require `--build`.** `nginx/Dockerfile` does
   `COPY conf.d/default.conf ...`, so editing the file is **not** picked up by `up -d` alone — the
   image must be rebuilt.
2. **`.env` changes require `--force-recreate`.** `env_file` is read at container create and Compose
   does not always detect the change. Use `docker compose up -d --force-recreate` after editing `.env`.
3. **After recreating `app-api`, restart `nginx`.** nginx resolves `app-api` through Docker DNS
   (`resolver 127.0.0.11`) and caches the container IP. A recreated `app-api` gets a new IP, so run
   `docker compose restart nginx` to clear the cached upstream.
4. **A ~1-second `Built` means nothing changed.** If the build finishes in ~1s and containers show
   `Running` (not `Recreated`), the source on disk was unchanged — usually because `git pull` aborted
   before the build. Re-check "Did the pull actually take?" above.

Rule of thumb:

- app / nginx code changed → `docker compose up -d --build --force-recreate` then `docker compose restart nginx`
- only `.env` changed → `docker compose up -d --force-recreate` then `docker compose restart nginx`
- after-call action changes → rebuild **both** `app-api` and `app-worker`; the action copy and simple
  result webhooks live on the session record as optional fields, so there is no Redis migration. Simple
  result webhooks do not require a GHL account.

---

## 5. Day-to-day operations

| Task                    | Command                                                             |
|-------------------------|---------------------------------------------------------------------|
| Tail API logs           | `docker compose logs -f app-api`                                    |
| Tail worker logs        | `docker compose logs -f app-worker --tail 100`                      |
| Restart worker          | `docker compose restart app-worker`                                 |
| Rebuild one service     | `docker compose up -d --build app-api`                              |
| Redis shell             | `docker compose exec redis redis-cli`                               |
| Status                  | `docker compose ps`                                                 |
| Rollback                | `git checkout <sha> && docker compose up -d --build --force-recreate` |

---

## 6. Troubleshooting

| Symptom                                              | Likely cause / fix                                                                        |
|------------------------------------------------------|-------------------------------------------------------------------------------------------|
| `bash: syntax error near unexpected token 'newline'`  | Pasted the `ubuntu@...$` prompt or a `#` comment — paste only the command, one line at a time |
| `bash: ...: No such file or directory`                | Pasted shell prompt text as a command — copy only the command line                         |
| nginx `502 Bad Gateway`                               | `app-api` down/crashed, or cached upstream IP — `docker compose ps`, then `docker compose restart nginx` |
| `ECONNREFUSED redis:6379` in logs                     | `REDIS_URL` must be `redis://redis:6379` inside Compose (not `localhost`/`127.0.0.1`)     |
| TLS / cert errors                                     | Renew or re-issue via certbot (see SSL); confirm the `./nginx/certs` mount is intact      |
| `git pull` aborts ("would be overwritten by merge")   | Server has local edits — `git fetch origin && git reset --hard origin/main` (§4)          |
| New features missing after a deploy                   | Code never updated (fast build + `Running` containers) — re-check "Did the pull actually take?" (§4) |
| `403 invalid channel token`                           | Google watch channel created under a different token — re-run bootstrap for that connection |
| `unknown channel`                                     | Channel not persisted — re-run bootstrap for that connection                              |
| `410` in worker logs                                  | Expired `syncToken` — handled automatically (reset + full sync)                           |
| OAuth callback `invalid state`                        | State expired (>10 min) or mismatched — restart the OAuth flow                            |
| `413 Content Too Large` on a list upload              | A legacy single-request upload exceeded 25 MB. Use the file picker (it uploads in chunks); if an old client still posts one body, raise `client_max_body_size` and `MAX_REQUEST_BODY_BYTES` together and rebuild |
| Invitations fail with `invalid_grant`                 | Google refresh token expired or was revoked — reconnect the sending account; publish the OAuth consent screen to production; for a service account, check its key and domain-wide delegation |
| **"Awaiting Google" status stuck**                    | Bootstrap/watch failed after OAuth — see below                                            |

### "Awaiting Google" (OAuth completes but the connection never goes active)

```bash
docker compose logs app-api --tail 120 | grep -iE "bootstrap|google|oauth|error|watch"
```

Most likely causes, in order:

1. **Calendar API not enabled** on the Google Cloud project.
2. **`GOOGLE_WEBHOOK_URL` mismatch** — it must be exactly
   `https://connect.vibesuite.io/webhooks/google/calendar` (match the nginx SSL endpoint).
3. **Wrong calendar ID** — the connected account's calendar differs from `GOOGLE_CALENDAR_ID` /
   the id used at bootstrap.

---

## 7. Secrets & environment reference

- `CREDENTIALS_ENCRYPTION_KEY` — AES-256-GCM key for GHL/Google tokens **and AI API keys**
  (both stored encrypted in Redis). Keep it safe; rotating it invalidates all stored secrets.
- `OAUTH_BASE_URL` / `GOOGLE_WEBHOOK_URL` — public HTTPS origin + Google push endpoint.
- AI provider keys (OpenAI / Claude / Gemini / DeepSeek / custom) — configured in the dashboard
  (**Settings → AI**), stored encrypted in Redis (not in `.env`).
- List uploads — files are sent in chunks of `LIST_UPLOAD_CHUNK_MB` (default 4 MB), so the nginx
  `client_max_body_size 25m` does not cap the total list size. `LIST_MAX_UPLOAD_MB` (default 100) and
  `LIST_MAX_ROWS` (default 100,000) are validation/storage ceilings; the assembled list is one Redis
  string, so leave memory headroom in `app-api`. `LIST_UPLOAD_TTL_MINUTES` controls abandoned upload
  cleanup (default 60). Rebuild `app-api` after changing the route; no migration is needed.
- Large-list segmentation — lists above 2,000 rows are processed by the `list-segment` queue in
  `app-worker`. Rebuild/restart **both** `app-api` and `app-worker` after changing this code. Tune with
  `LIST_SEGMENT_BATCH_SIZE` (default 500), `LIST_SEGMENT_TAXONOMY_SAMPLE` (500), and
  `LIST_SEGMENT_AI_CONCURRENCY` (4). `LIST_SEGMENT_JOB_CONCURRENCY` defaults to 1 so concurrent 100k
  sorts do not exhaust the AI rate limit.
- Full variable list and defaults: [`.env.example`](../.env.example).

## 8. Auth & team (login system)

The dashboard ships with a login system that is **off by default in development** (`AUTH_ENABLED=false`)
so local work is convenient. **Production is fail-closed**: `NODE_ENV=production` refuses to start
unless auth is on, a strong encryption key is set, and the public URL is HTTPS.

### Production startup guard

Before the first production start, `.env` must contain:

```env
NODE_ENV=production
AUTH_ENABLED=true
OAUTH_BASE_URL=https://connect.vibesuite.io
CREDENTIALS_ENCRYPTION_KEY=<openssl rand -hex 32>
```

The app checks all three at startup and prints every missing requirement before exiting non-zero.
`GOOGLE_WEBHOOK_URL` must also be HTTPS for calendar push; an HTTP value logs a warning rather than
blocking a dashboard-only deployment.

### Safe rollout

```bash
# 1) set the production values above, then deploy
git fetch origin && git reset --hard origin/main
docker compose up -d --build --force-recreate
docker compose restart nginx

# 2) create the owner — either path
#    a) open the panel and complete "Create your owner account"
#       (the first-run form only appears while zero users exist; set
#        AUTH_ALLOW_FIRST_RUN_SETUP=false after creating it)
#    b) CLI, using the same production env already present in the container:
docker compose exec app-api npm run create-owner:prod -- --email you@example.com --password "a-strong-password"

# 3) move existing data into the Default workspace (idempotent; keeps old keys for rollback)
docker compose exec app-api npm run migrate:workspaces:prod -- --dry-run
docker compose exec app-api npm run migrate:workspaces:prod
```

**Upgrading an existing auth-off deployment:** this is intentionally a breaking change. Add
`AUTH_ENABLED=true`, the 32+ character key and the HTTPS URL before recreating the containers, or the
API and worker will refuse to start. If the deployment previously had no encryption key, existing
stored credentials are plaintext and continue to work (the app reads plaintext unchanged), but they
stay plaintext until re-saved. Reconnect/re-save the affected Google, GHL, Zoom and AI settings after
enabling the key. Do not rotate an existing key casually: rotating it makes all stored ciphertext
unreadable.

Development remains permissive: `NODE_ENV=development` can run with auth off and no key.

### Graceful shutdown and healthchecks

`app-api` and `app-worker` handle `SIGTERM`/`SIGINT`:

- schedulers stop first and their in-flight tick is awaited;
- BullMQ workers stop fetching and finish active jobs;
- the API closes the HTTP server and queue connections;
- Redis is released only after everything else has closed.

`SHUTDOWN_TIMEOUT_MS` (default 150000 / 2.5 minutes) is the hard ceiling. `docker-compose.yml` gives
`app-worker` a 180-second `stop_grace_period` so Docker does not SIGKILL before that ceiling, and
`app-api` 45 seconds. If campaign batches regularly exceed the window, raise both values together.
The worker metrics server exposes `/healthz` and `/readyz` (Redis ping); compose healthchecks use
`/healthz`. Setting `METRICS_PORT=0` disables the worker health endpoint, so remove the worker
healthcheck if you disable it.

### Edge rate limits

Nginx applies a per-IP budget of 30 requests/second with a 120-request burst to the general site,
and 2 requests/second with a 5-request burst to `/api/ai/*`, `/api/advisor/*`,
`/api/campaigns/:id/test-copy` and `/api/campaigns/:id/copy-suggestions`. The Google push endpoint
and health probes are deliberately outside the general limit. A burst over the limit receives `429`.
Tune the `limit_req_zone` values in `nginx/conf.d/default.conf` for your traffic; the app's own
login/reset/signup limits remain in place.

### Request logging

The API logs one structured line per request through the shared pino logger. A caller-supplied
`x-request-id` is reused when it is 200 characters or shorter; otherwise a UUID is generated. The
request serializer redacts `authorization`/`cookie` headers and `token`, `key` and `secret` query
values, and the logger redacts password/API-key/secret fields. Health and metrics probes are logged
at `warn` so container healthchecks do not flood the log. Set `LOG_LEVEL=debug` temporarily when
diagnosing a client issue.

### Roles (per workspace)

| Role | Can do |
|---|---|
| `owner` | Workspace settings, branding, plan, people, archive/restore/export/delete, and all data |
| `admin` | Integrations, accounts, campaigns, sends, settings, and managing members/viewers |
| `member` | Day-to-day campaigns, lists, calls and invitations; no credentials, team or plan controls |
| `viewer` | Read-only across the workspace, including client reporting; every write is rejected |

Roles are assigned **per workspace**. One login can be an owner in an agency workspace and a viewer
in a client workspace. Admins cannot promote anyone to admin/owner, and cannot reset, disable, remove
or sign out an owner or another admin. They also do not see pending owner/admin invitations, so they
cannot resend, revoke or copy those links. Those actions return an error from the API, not just a
hidden button.

### Invites

- **Team → Invite member** always produces a **copyable link** (`/invite?token=…`), single-use and expiring after `INVITE_TTL_DAYS` (default 7).
- Optionally set a **GHL inbound webhook URL** in **Team → Invite delivery** (or `TEAM_INVITE_WEBHOOK_URL`); every invite is also POSTed there so GHL sends the email. Use **Send test** first.
- The webhook payload includes `email`, `name`, `role`, `inviteUrl`, `invitedBy`, `expiresAt`, `subject`.

### Webhook-issued signup links

External systems can ask the app to create a **one-time signup link** and return it:

```bash
curl -X POST https://connect.vibesuite.io/webhooks/signup \
  -H "Content-Type: application/json" \
  -H "X-Vibesuite-Secret: $SIGNUP_WEBHOOK_SECRET" \
  -d '{
    "email": "jane@example.com",
    "name": "Jane Doe",
    "workspaceId": "…",
    "role": "viewer",
    "eventId": "ghl-contact-123-updated"
  }'
```

```json
{
  "ok": true,
  "signup": {
    "id": "…",
    "email": "jane@example.com",
    "workspaceId": "…",
    "role": "viewer",
    "status": "pending",
    "expiresAt": "2026-12-03T14:30:00.000Z"
  },
  "signupUrl": "https://connect.vibesuite.io/signup?token=…"
}
```

The caller sends that link through its own workflow. **No email is sent by default.**

- `SIGNUP_WEBHOOK_SECRET` must be set in `.env`; leaving it blank keeps the endpoint closed (`503`).
  The secret can also be sent as `Authorization: Bearer <secret>`. For a workflow tool that cannot
  set headers, append `?key=<secret>` to the URL — but prefer the header, because query strings are
  more likely to be captured in access logs.
- `workspaceId` is preferred. `workspaceSlug` is accepted as an alternative.
- `role` is limited to `viewer` (default) or `member`. A webhook can never create an owner/admin.
- The link is a 32-byte bearer token. Its SHA-256 is stored for lookup, and the token itself is sealed
  with `CREDENTIALS_ENCRYPTION_KEY` so a repeated event can return the same link. Set the key in
  production; without it the token is stored as-is. It expires after `SIGNUP_TTL_HOURS` (default 72),
  is tied to the payload email, and is consumed by the **first successful submit**. Opening or
  refreshing the form does not consume it, and a repeat visit reports that the link was already used
  (or has expired) rather than silently creating another account.
- Only one pending link exists per email. Issuing a new one revokes the previous link immediately.
- Existing accounts, active workspace members and a full workspace plan are rejected with `409`/`403`.
  The signup webhook only creates **new** accounts; add an existing user to another workspace through
  **Team → Invite member**, which links the existing login instead of creating a second account.
- **Link-return is the default.** Pass `"sendEmail": true` to also send the link through the target
  workspace's **System email**; the response still includes `signupUrl`. When `sendEmail` is true the
  response also includes `delivery` so the caller can see whether the extra email succeeded.
- `eventId` (or an `Idempotency-Key` header) makes retries safe: a repeated event returns the same live
  `signupUrl` while the link is still pending. Once it is accepted, revoked or expired, the duplicate
  response has no URL and `"retryable": true`; reissue with a **new** eventId if another link is needed.
- Rate limits: 3 links per email per 15 minutes and 500 per workspace per hour.
- Treat `signupUrl` as a credential. It is returned only to the secret-authenticated webhook caller,
  sealed at rest in Redis, and never written to audit logs or exposed by public endpoints.

The signup page is `/signup?token=…`. It asks for name, the fixed email, password and confirmation;
the server re-checks the 12-character policy and the confirmation match. On success the user is signed
in to the target workspace.

### Password resets

- **Forgot password?** is available on the sign-in screen at `/forgot-password`. The response is always
  generic, so it cannot be used to test whether an address exists.
- A reset link is a 32-byte token; only its SHA-256 is stored. It is single-use, expires after
  `PASSWORD_RESET_TTL_MINUTES` (default 30), and a newer request replaces the previous link.
- Resetting a password revokes every session and does **not** sign the user in.
- Reset email goes through **System email** only. There is deliberately no invite-webhook fallback, so a
  reset link is never handed to a workflow that was built for invites. If system email is not configured,
  an owner/admin can use **Team → Reset password → Generate link** and send it privately.
- New passwords must be at least 12 characters. Existing users are not forced to change until they next
  set a password.
- Owner/admin **Sign out everywhere** revokes all sessions without changing the password.

```bash
# Example: shorter-lived links (5–1440 minutes; default 30)
PASSWORD_RESET_TTL_MINUTES=30
```

### Notes

- Sessions live in Redis (`auth:session:*`) and are issued as an httpOnly `SameSite=Lax` cookie; only the token's SHA-256 is stored.
- Every response carries `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, a strict
  `Content-Security-Policy` (self-only scripts, no framing) and `Permissions-Policy`. Nginx adds
  HSTS and hides the server version.
- Cookie-authenticated `POST`/`PUT`/`PATCH`/`DELETE` requests must carry a same-origin `Origin`
  (or `Referer`); the CSRF guard rejects mismatches with `403`. Public webhook/token requests do not
  carry a session cookie and are skipped.
- `/webhooks/google/calendar`, `/webhooks/signup`, `/signup`, `/api/auth/signup-info`, `/api/auth/accept-signup` and `/oauth/**` **must remain public** — they are allowlisted in `app/src/lib/authPaths.ts`. If RSVP sync or webhook-issued signups break right after enabling auth, check that first.
- Login attempts are rate-limited (10 per 15 min per email+IP); forgot-password requests are limited to
  5 per 15 min per email+IP, and reset attempts to 10 per 15 min per token.
- With `AUTH_ENABLED=false` every route behaves exactly as before.

## 9. Zoom authorisation (optional)

Two modes, chosen in **Settings → Video conferencing**:

- **Zoom hosts shared across campaigns** (default) — a **user-managed General App**. Each Zoom account
  is authorised once into a shared pool, then every campaign picks the host whose webinar it is
  inviting people to. One host can serve any number of campaigns. Nothing works in this mode until the
  app credentials below are set and at least one host is connected.
- **Server-to-server** — paste the Account ID, Client ID and Client secret from a Server-to-Server OAuth
  app. No redirect URL, no consent screen, hourly token. Still selectable, and used automatically for
  any campaign with no Zoom host chosen.

### Creating the user-managed app

1. Zoom App Marketplace → **Developer → Build an app → General app**.
2. Management type: **user-managed** (each host authorises their own Zoom user).
3. **OAuth redirect URL** *and* **OAuth allow list** must both contain
   `https://connect.vibesuite.io/oauth/zoom/callback` — it must match `OAUTH_BASE_URL` +
   `ZOOM_OAUTH_REDIRECT_PATH` exactly. For local development also add
   `http://localhost:3000/oauth/zoom/callback` to the allow list and run the app with
   `OAUTH_BASE_URL=http://localhost:3000`; the value is built as `OAUTH_BASE_URL` +
   `ZOOM_OAUTH_REDIRECT_PATH`, so the two must match character for character (no trailing slash).
4. Scopes: pick the equivalents of **user read**, **meeting read** and **webinar read** in the app's
   scope picker. Zoom now presents granular names (for example `user:read:user`,
   `meeting:read:meeting`, `webinar:read:webinar`) alongside the classic ones (`user:read`,
   `meeting:read`, `webinar:read`) — use whichever the picker offers. Add the report scope
   (`report:read:admin`) only if an account admin will authorise the app; that is what unlocks polls,
   Q&A and the absentee list.
5. Copy the **production** client id/secret (development credentials are separate) into `.env`:

```bash
ZOOM_OAUTH_CLIENT_ID=your_client_id
ZOOM_OAUTH_CLIENT_SECRET=your_client_secret
```

Then apply it — an env change only, no rebuild required:

```bash
docker compose up -d --force-recreate
docker compose restart nginx
```

Until those two values exist, the settings card shows *"Zoom sign-in is not set up yet"* instead of a
**Connect Zoom** button, and `/oauth/zoom/start` answers with the same instruction rather than failing
inside the URL builder.

### What to expect

- Connect a host once in **Settings → Video conferencing**, then choose it per campaign — in the
  campaign wizard's **Zoom host** field, or later with **Add / Change Zoom host** on the campaign card.
  The card shows which host the campaign is using.
- A **user-managed** app cannot hold the admin-only report scope, so after a sync or **Check access** the
  host reports which endpoints were refused and names the scope each one wants. Attendance still syncs
  from the past-meeting participant list; polls, Q&A and absentees need the admin-managed upgrade below.
- **Check access** replays the newest finished Zoom call against every report endpoint and lists the
  result under the host — participants / absentees / polls / Q&A, each **available**, **nothing on that
  call**, **no such report for that call**, or **refused** with a copyable scope. That is what separates a
  missing scope from a missing plan feature from a meeting that simply ran no polls.
- **Check access** re-probes a host after the app's scopes change — no reconnect needed for a granted
  scope, but see the upgrade note about existing authorisations.
- **Disconnect** removes the host from the pool; campaigns that were using it report "needs
  reconnecting" until another host is chosen.
- Tokens are stored encrypted in Redis (`zoom:account:{userId}:tokens`). Switching the mode back to
  server-to-server restores the previous behaviour; nothing is migrated or deleted.

### Admin-managed upgrade (polls, Q&A, absentees)

The report scope (`report:read:admin`, or the granular `report:read:list_past_participants:admin` and
its siblings) is only offered to **admin-managed** apps — a user-managed app will not show it at all.

1. Zoom Marketplace → your app → **Basic Information** → change the app to **Admin-managed**, save.
   Zoom asks you to reconfirm features and scopes afterwards; the redirect URL and allow list are
   unchanged.
2. **Scopes** → add the meeting and webinar report scopes (search “report”, including the
   past-participant, absentee, poll and Q&A ones), keeping the user/meeting/webinar read scopes. The
   panel names the exact scope Zoom asks for once a sync or **Check access** has run — those two test
   the participant call attendance uses, so no scope is ever guessed at.
3. **Local Test → Add App Now**, authorised by a Zoom account admin. Admin-managed apps are installed
   at account level, so one admin covers everyone on that account.
4. In this panel: **Disconnect** the host, then **Connect Zoom** again. A refresh token never gains
   new scopes, so the old authorisation keeps reporting a refusal until it is replaced.
5. **Check access** → the matrix under the host should show participants, absentees, polls and Q&A as
   **available** (or *nothing on that call* when that particular meeting ran none). It replays the newest
   finished Zoom call, so there must be at least one past session.

Customers on other Zoom accounts will each need their own account admin to install the app, and the
app must pass Zoom's review before it can be installed outside your account.

### If the panel says "Invalid access token"

That is a **401 from Zoom**, not a scope problem: the token belongs to an earlier version of the app
(recreated app, rotated secret, changed management type or scopes) or the server clock is skewed.

1. `docker compose exec app-api printenv ZOOM_OAUTH_CLIENT_ID` — must match the app you are looking at,
   and be the same credential set (development vs production) that issued the token.
2. `date -u` — should be within a minute of real time.
3. Panel → **Disconnect**, then **Connect Zoom** as the account admin.

The app now drops a token Zoom rejects and tells you to reconnect, instead of echoing Zoom's terse
message. The host stays listed so campaigns keep pointing at it.

### If the panel still says `report:read:user:admin`

That string came from a probe removed in `d799716`. Seeing it means the server is running an **old
build**:

```bash
git log --oneline -1                                   # expect aaf57a4 or later
grep -c probeZoomCapabilities app/src/video/zoom.ts    # must not be 0
```

## Related docs

- [`architecture.md`](architecture.md) — design decisions, data flow, Redis key map.
- [`runbook.md`](runbook.md) — first-deploy checklist and operations/troubleshooting tables.
- [`USING.md`](USING.md) — operator guide: setup, one-off invitations, campaigns, and reading the numbers.

