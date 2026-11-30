#!/usr/bin/env bash
set -euo pipefail

# Replace the Redis volume with an RDB snapshot. This is destructive: data written after the
# snapshot is lost. Keep the matching CREDENTIALS_ENCRYPTION_KEY, or encrypted credentials cannot be
# read after the restore.
#
# usage: bash ops/restore-redis.sh /var/backups/vibesuite/redis-YYYYMMDDTHHMMSSZ.rdb.gz

cd "$(dirname "$0")/.."

if [ "$#" -ne 1 ]; then
  echo "usage: $0 /path/to/redis-YYYYMMDDTHHMMSSZ.rdb.gz" >&2
  exit 2
fi

BACKUP=$1
[ -f "$BACKUP" ] || { echo "backup not found: $BACKUP" >&2; exit 2; }
ABS_BACKUP=$(cd "$(dirname "$BACKUP")" && pwd)/$(basename "$BACKUP")

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
gunzip -c "$ABS_BACKUP" > "$WORK/dump.rdb"

echo "[restore] stopping app-worker and app-api"
docker compose stop app-worker app-api
echo "[restore] stopping redis"
docker compose stop redis

# With appendonly yes, Redis prefers the AOF over dump.rdb. Remove the AOF so the restored RDB is
# what Redis loads; it recreates the AOF on the next start.
echo "[restore] replacing the redis volume contents"
docker compose run --rm --no-deps --entrypoint sh \
  -v "$WORK":/restore:ro redis \
  -c 'rm -rf /data/appendonlydir /data/appendonly.aof /data/dump.rdb && cp /restore/dump.rdb /data/dump.rdb'

echo "[restore] starting redis"
docker compose start redis
for _ in $(seq 1 30); do
  if docker compose exec -T redis redis-cli ping 2>/dev/null | grep -q PONG; then break; fi
  sleep 2
done
docker compose exec -T redis redis-cli ping | grep -q PONG || {
  echo "[restore] redis did not become ready" >&2
  exit 1
}

echo "[restore] starting app-api and app-worker"
docker compose start app-api app-worker
echo "[restore] done — verify /readyz and a known workspace/campaign"
