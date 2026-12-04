#!/usr/bin/env bash
# Encrypted off-server backup. Configure RESTIC_REPOSITORY, RESTIC_PASSWORD and provider credentials in .backup.env.
set -euo pipefail
umask 077
cd /opt/chat-academico/deploy/vps
RESTIC_IMAGE=restic/restic:0.19.1
case "${1:-backup}" in
  init) docker run --rm --env-file .backup.env "$RESTIC_IMAGE" init ;;
  backup)
    docker run --rm --env-file .backup.env -v /opt/backups:/backups:ro -v /opt/chat-academico/deploy/vps/.env:/configuration/app.env:ro "$RESTIC_IMAGE" backup /backups /configuration --exclude /backups/restored-offsite --tag chat-academico
    # the copies outside the server do not grow forever (each night is a full encrypted copy): 48 hourly, 14 daily, 8 weekly, 6 monthly.
    # Only in the night run (the cleaning reads the whole repository; the hourly copy stays quick)
    [ "${BACKUP_ONLY:-}" = "db" ] || docker run --rm --env-file .backup.env "$RESTIC_IMAGE" forget --tag chat-academico --keep-hourly 48 --keep-daily 14 --keep-weekly 8 --keep-monthly 6 --prune
    docker run --rm --env-file .backup.env "$RESTIC_IMAGE" check
    ;;
  check) docker run --rm --env-file .backup.env "$RESTIC_IMAGE" check --read-data ;;
  snapshots) docker run --rm --env-file .backup.env "$RESTIC_IMAGE" snapshots ;;
  restore)
    # A separate directory only: never restore over the running application.
    mkdir -p /opt/backups/restored-offsite
    docker run --rm --env-file .backup.env -v /opt/backups/restored-offsite:/restore "$RESTIC_IMAGE" restore "${2:-latest}" --tag chat-academico --target /restore
    ;;
  *) echo "Uso: offsite.sh init|backup|check|snapshots|restore [snapshot]" >&2; exit 2 ;;
esac
