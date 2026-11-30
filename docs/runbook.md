# Runbook

> Full deploy / SSL / update / troubleshooting: see [DEPLOYMENT.md](DEPLOYMENT.md).

## First deploy

1. `cp .env.example .env` and populate the production values: `NODE_ENV=production`,
   `AUTH_ENABLED=true`, an `OAUTH_BASE_URL` that uses https, a 32+ character
   `CREDENTIALS_ENCRYPTION_KEY` (`openssl rand -hex 32`), and an https `GOOGLE_WEBHOOK_URL`.
   The API and worker refuse to start in production without the first three.
2. `docker compose up -d --build`. The API is held until its healthcheck passes; nginx starts after it.
   The worker healthcheck uses the metrics server's `/healthz` (`METRICS_PORT`, default 9090).
3. Onboard connections either:
   - **Dashboard/OAuth**: open the dashboard (`https://your.domain/`), create a connection, then
     "Connect Google" (and "Connect GHL" if not using an API token).
   - **Seed**: with service-account + GHL API token values in `.env`, run
     `docker compose exec app-worker node dist/scripts/seed-connection.js`.
   - **Manual**: `docker compose exec app-worker node dist/scripts/bootstrap-watch.js <connectionId>`.

## Verify it works

- `curl -s https://connect.vibesuite.io/healthz` → `{"status":"ok"}`.
- `curl -s https://connect.vibesuite.io/readyz` → `{"status":"ready"}`.
- `curl -s https://connect.vibesuite.io/metrics` → ingestion metrics (Prometheus text).
- `docker compose exec app-worker wget -qO- http://localhost:9090/metrics` → worker metrics
  (sync/dispatch/error counters).
- Change an attendee RSVP in a connected Google Calendar; within seconds the worker logs
  `dispatching RSVP change` and GHL receives the mapped update.

## Operations

- **Deploys / shutdown**: `docker compose up -d --build --force-recreate` sends `SIGTERM`. The API
  closes HTTP and queues; the worker stops schedulers, waits for active BullMQ jobs, then closes
  Redis. `app-api` has a 45s grace period and `app-worker` 180s; the app's own ceiling is
  `SHUTDOWN_TIMEOUT_MS` (default 150s). If you see `shutdown timed out`, raise both the env value
  and `stop_grace_period` together.
- **Health**: API `/healthz` (liveness) and `/readyz` (Redis); worker metrics server `/healthz` and
  `/readyz` on `METRICS_PORT`. `METRICS_PORT=0` disables the worker endpoints.
- **Backups**: Redis holds users, workspaces, encrypted credentials and campaign history. Run a
  nightly snapshot from the host:
  ```bash
  0 3 * * * cd /opt/vibesuite && BACKUP_RCLONE_REMOTE=remote:vibesuite-redis \
    bash ops/backup-redis.sh >> /var/log/vibesuite-backup.log 2>&1
  ```
  `ops/backup-redis.sh` runs `BGSAVE`, copies `dump.rdb` out of the container, gzips it, optionally
  uploads through `rclone` or `scp`, and retains `BACKUP_RETENTION_DAYS` (default 14). Keep the
  matching `CREDENTIALS_ENCRYPTION_KEY` separately; without it the restored encrypted credentials
  cannot be read.
- **Restore**: stop traffic first, then replace the volume:
  ```bash
  bash ops/restore-redis.sh /var/backups/vibesuite/redis-YYYYMMDDTHHMMSSZ.rdb.gz
  ```
  The script stops the API/worker and Redis, removes the AOF (Redis prefers it over `dump.rdb` when
  `appendonly yes`), restores the RDB and restarts the services. Everything written after the
  snapshot is lost. Verify `/readyz`, the workspace switcher, and a recent campaign afterwards.
- **Connections**: list/create/delete via the dashboard or `/api/connections`.
- **Watch renewal**: automatic (worker checks daily, renews when within
  `WATCH_RENEWAL_THRESHOLD_DAYS` of expiry). Logs `watch channel renewed`.
- **Manual re-sync**: `redis-cli DEL "conn:<id>:sync:token"` then POST a synthetic notification,
  or re-run bootstrap.
- **Lost notification**: incremental sync is the source of truth; a dropped push is self-healed on
  the next notification or renewal check.

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| `Refusing to start: unsafe production configuration` | Set `AUTH_ENABLED=true`, a 32+ character `CREDENTIALS_ENCRYPTION_KEY`, and an https `OAUTH_BASE_URL` before recreating the containers. |
| `shutdown timed out` on deploy | An active job/tick exceeded `SHUTDOWN_TIMEOUT_MS`; raise it and the compose `stop_grace_period` together. |
| `403 invalid channel token` | Channel created under a different token — re-run bootstrap for that connection. |
| `unknown channel` | Channel not persisted — re-run bootstrap for that connection. |
| `410` in logs | Expired `syncToken` — handled automatically (reset + full sync). |
| `429` from GHL | Rate limit — worker retries with exponential backoff (honors `Retry-After`). |
| `401` from GHL (oauth) | Access token expired — client refreshes automatically. |
| No GHL appointment updated | `conn:{id}:map:event:{eventId}` missing — populate mapping at booking time. |
| OAuth callback `invalid state` | State expired (>10 min) or mismatched — restart the OAuth flow. |

