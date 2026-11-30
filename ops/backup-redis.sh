#!/usr/bin/env bash
set -euo pipefail

# Nightly Redis snapshot. Run from cron on the Docker host:
#   0 3 * * * cd /opt/vibesuite && BACKUP_RCLONE_REMOTE=remote:vibesuite-redis \
#     bash ops/backup-redis.sh >> /var/log/vibesuite-backup.log 2>&1
#
# Optional off-server copy:
#   BACKUP_RCLONE_REMOTE=remote:bucket/path   (requires rclone configured)
#   BACKUP_SCP_TARGET=user@host:/backups/     (requires SSH key auth)
#
# A Redis backup without the matching CREDENTIALS_ENCRYPTION_KEY is useless for secrets: store the
# key separately in a password manager / secret store.

cd "$(dirname "$0")/.."

BACKUP_DIR=${BACKUP_DIR:-/var/backups/vibesuite}
RETENTION_DAYS=${BACKUP_RETENTION_DAYS:-14}
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
FILE="redis-$STAMP.rdb.gz"

mkdir -p "$BACKUP_DIR"

echo "[backup] requesting BGSAVE"
docker compose exec -T redis redis-cli BGSAVE >/dev/null

for _ in $(seq 1 60); do
  state=$(docker compose exec -T redis redis-cli INFO persistence \
    | tr -d '\r' \
    | awk -F: '/^rdb_bgsave_in_progress:/ {print $2}')
  if [ "$state" = "0" ]; then break; fi
  sleep 2
done

if [ "${state:-1}" != "0" ]; then
  echo "[backup] BGSAVE did not finish within two minutes" >&2
  exit 1
fi

echo "[backup] copying snapshot out of redis"
docker compose cp redis:/data/dump.rdb "$BACKUP_DIR/redis-$STAMP.rdb"
gzip -9 "$BACKUP_DIR/redis-$STAMP.rdb"

if [ -n "${BACKUP_RCLONE_REMOTE:-}" ]; then
  command -v rclone >/dev/null 2>&1 || {
    echo "[backup] rclone is required when BACKUP_RCLONE_REMOTE is set" >&2
    exit 1
  }
  rclone copy "$BACKUP_DIR/$FILE" "$BACKUP_RCLONE_REMOTE"
fi

if [ -n "${BACKUP_SCP_TARGET:-}" ]; then
  scp "$BACKUP_DIR/$FILE" "$BACKUP_SCP_TARGET"
fi

find "$BACKUP_DIR" -name 'redis-*.rdb.gz' -type f -mtime +"$RETENTION_DAYS" -delete
echo "[backup] wrote $BACKUP_DIR/$FILE"
