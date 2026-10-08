#!/bin/sh
# PointagePro - Backup PostgreSQL automatique (pg_dump)
# Rotation : conserve les $BACKUP_KEEP derniers fichiers.

set -e

BACKUP_DIR=/backups
mkdir -p "$BACKUP_DIR"

echo "[backup] demarrage - intervalle ${BACKUP_INTERVAL} min, retention ${BACKUP_KEEP} fichiers"

while true; do
  TIMESTAMP=$(date +%Y%m%d_%H%M%S)
  OUTFILE="$BACKUP_DIR/pointagepro_${TIMESTAMP}.sql.gz"

  echo "[backup] $(date) -> dump $OUTFILE"
  PGPASSWORD="$PGPASSWORD" pg_dump \
    -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDATABASE" \
    --no-owner --clean --if-exists \
    | gzip > "$OUTFILE" \
    && echo "[backup] OK ($(du -h "$OUTFILE" | cut -f1))" \
    || echo "[backup] ECHEC dump"

  # Rotation : on garde les N plus recents
  ls -1t "$BACKUP_DIR"/*.sql.gz 2>/dev/null | tail -n +$((BACKUP_KEEP + 1)) | xargs -r rm -f

  echo "[backup] attente ${BACKUP_INTERVAL} min..."
  sleep "$((BACKUP_INTERVAL * 60))"
done
