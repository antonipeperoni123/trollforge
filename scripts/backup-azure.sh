#!/usr/bin/env bash
set -euo pipefail

# Automatyczny dzienny backup bazy SQLite TrollForge z rotacją 7 dni
# Użycie na serwerze Azure (crontab -e):
# 0 4 * * * /home/azureuser/trollforge/scripts/backup-azure.sh >> /home/azureuser/backups/backup.log 2>&1

APP_DIR="${APP_DIR:-$HOME/trollforge}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
KEEP_DAYS="${KEEP_DAYS:-7}"
STAMP="$(date +%F_%H-%M)"
DEST_FILE="${BACKUP_DIR}/trollbuilds-${STAMP}.db"

mkdir -p "${BACKUP_DIR}"
cd "${APP_DIR}"

# Bezpieczny online backup SQLite (działa poprawnie w trybie WAL bez zatrzymywania strony)
trap 'docker compose exec -T app rm -f /tmp/tf-backup.db >/dev/null 2>&1 || true' EXIT
docker compose exec -T app rm -f /tmp/tf-backup.db
docker compose exec -T app node -e "
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.env.DB_PATH || '/app/data/trollbuilds.db');
db.exec('PRAGMA busy_timeout = 5000');
db.exec(\"VACUUM INTO '/tmp/tf-backup.db'\");
db.close();
"

docker compose cp app:/tmp/tf-backup.db "${DEST_FILE}"
docker compose exec -T app rm -f /tmp/tf-backup.db

# Rotacja starych kopii (domyślnie starsze niż 7 dni)
find "${BACKUP_DIR}" -name "trollbuilds-*.db" -type f -mtime +"${KEEP_DAYS}" -delete

echo "[$(date -Is)] Backup OK: ${DEST_FILE}"
