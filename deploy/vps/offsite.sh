#!/usr/bin/env bash
# Encrypted off-server backup. Configure RESTIC_REPOSITORY, RESTIC_PASSWORD and provider credentials in .backup.env.
set -euo pipefail
umask 077
# (the folders can be pointed elsewhere only by the test, deploy/vps/backup-retention.test.sh)
DEPLOY_DIR=${DEPLOY_DIR:-/opt/chat-academico/deploy/vps}
BACKUP_DIR=${BACKUP_DIR:-/opt/backups}
cd "$DEPLOY_DIR"
RESTIC_IMAGE=restic/restic:0.19.1
# the snapshots outside are kept as long as the local copies (backup.sh, KEEP_DAYS, 14 by default; Segurança B-1, LGPD): what was erased on
# the server (a PDF of a slip on V + N, a conversation past its retention) leaves the copy outside too, at most KEEP_DAYS days later.
# "--keep-within" keeps every snapshot of the last KEEP_DAYS days (the hourly ones of the database too) and none older, like the local
# "find -mtime +KEEP_DAYS"; "--prune" frees the data that no snapshot uses any more (without it, "forget" erases only the list).
KEEP_DAYS=${KEEP_DAYS:-14}
case "$KEEP_DAYS" in ''|*[!0-9]*|0) echo "KEEP_DAYS inválido: $KEEP_DAYS" >&2; exit 2 ;; esac
case "${1:-backup}" in
  init) docker run --rm --env-file .backup.env "$RESTIC_IMAGE" init ;;
  backup)
    docker run --rm --env-file .backup.env -v "$BACKUP_DIR":/backups:ro -v "$DEPLOY_DIR"/.env:/configuration/app.env:ro "$RESTIC_IMAGE" backup /backups /configuration --exclude /backups/restored-offsite --tag chat-academico
    docker run --rm --env-file .backup.env "$RESTIC_IMAGE" forget --tag chat-academico --keep-within "${KEEP_DAYS}d" --prune
    docker run --rm --env-file .backup.env "$RESTIC_IMAGE" check
    ;;
  forget) docker run --rm --env-file .backup.env "$RESTIC_IMAGE" forget --tag chat-academico --keep-within "${KEEP_DAYS}d" --prune ;;
  check) docker run --rm --env-file .backup.env "$RESTIC_IMAGE" check --read-data ;;
  snapshots) docker run --rm --env-file .backup.env "$RESTIC_IMAGE" snapshots ;;
  restore)
    # A separate directory only: never restore over the running application.
    mkdir -p "$BACKUP_DIR"/restored-offsite
    docker run --rm --env-file .backup.env -v "$BACKUP_DIR"/restored-offsite:/restore "$RESTIC_IMAGE" restore "${2:-latest}" --tag chat-academico --target /restore
    ;;
  *) echo "Uso: offsite.sh init|backup|forget|check|snapshots|restore [snapshot]" >&2; exit 2 ;;
esac
