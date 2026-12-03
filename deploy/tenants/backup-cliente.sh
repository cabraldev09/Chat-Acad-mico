#!/usr/bin/env bash
# Backup of the clients (ESP-017), the same rules as deploy/vps/backup.sh: the database (pg_dump of the client's own database) and the files of its
# volume, encrypted with the BACKUP_PASSPHRASE of the operation when there is one, kept KEEP_DAYS days in /opt/backups/clientes/<cliente>/.
#   deploy/tenants/backup-cliente.sh <cliente>|--todos [--so-banco] [--testar]
# --testar: restores the newest dump in a throwaway database (deploy/vps/restore-check.sh) and checks it has the tables and the administrator.
# A failure of one client does not stop the others; the exit code says whether any failed.
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib.sh"
set +e
TARGET=""; ONLY_DB=0; TEST=0
for a in "$@"; do case "$a" in --todos) TARGET=__all ;; --so-banco) ONLY_DB=1 ;; --testar) TEST=1 ;; -*) die "opção desconhecida: $a" ;; *) TARGET=$a ;; esac; done
[ -n "$TARGET" ] || die "informe o cliente ou --todos"
BACKUP_ROOT=${BACKUP_ROOT:-/opt/backups/clientes}
KEEP_DAYS=${KEEP_DAYS:-14}
PASSPHRASE=$(grep -E '^BACKUP_PASSPHRASE=' "$CHAT_ROOT/deploy/vps/.env" 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"')
export BACKUP_PASSPHRASE_ENV="$PASSPHRASE"
SUFFIX=""; [ -n "$PASSPHRASE" ] && SUFFIX=".enc"
encrypt() { if [ -n "$PASSPHRASE" ]; then openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:BACKUP_PASSPHRASE_ENV; else cat; fi; }

one() {
  local slug=$1 out stamp dbn failed=0
  out="$BACKUP_ROOT/$slug"; mkdir -p "$out"; chmod 700 "$out"
  stamp=$(date +%F-%H%M%S); dbn=$(db_name_of "$slug")
  # the dump is made inside the clients' database container (no password travels): only the client's own database, whole (it has only the
  # schema public; asking for it by name made the dump recreate it, and the restore stopped at "schema public already exists")
  if docker exec "$DB_CONTAINER" pg_dump -U postgres --format=custom --no-owner --no-acl "$dbn" | encrypt > "$out/banco-$stamp.dump.partial" && test -s "$out/banco-$stamp.dump.partial"; then
    mv "$out/banco-$stamp.dump.partial" "$out/banco-$stamp.dump$SUFFIX"
    docker exec "$DB_CONTAINER" sh -c 'echo ${PG_MAJOR}' > "$out/banco-$stamp.major" 2>/dev/null || true
    log "$slug: banco $(du -h "$out/banco-$stamp.dump$SUFFIX" | cut -f1)"
  else
    rm -f "$out/banco-$stamp.dump.partial"; log "ERRO: $slug: o backup do banco falhou" >&2; failed=1
  fi
  if [ "$ONLY_DB" = "0" ]; then
    if docker run --rm -v "cliente-$slug-data:/data:ro" alpine tar czf - -C /data --exclude='*/Cache' --exclude='*/Code Cache' --exclude='*/GPUCache' . | encrypt > "$out/dados-$stamp.tar.gz.partial" && test -s "$out/dados-$stamp.tar.gz.partial"; then
      mv "$out/dados-$stamp.tar.gz.partial" "$out/dados-$stamp.tar.gz$SUFFIX"
      log "$slug: arquivos $(du -h "$out/dados-$stamp.tar.gz$SUFFIX" | cut -f1)"
    else
      rm -f "$out/dados-$stamp.tar.gz.partial"; log "ERRO: $slug: o backup dos arquivos falhou" >&2; failed=1
    fi
  fi
  if [ "$failed" = "0" ]; then
    find "$out" -name 'banco-*' -mtime +"$KEEP_DAYS" -delete; find "$out" -name 'dados-*' -mtime +"$KEEP_DAYS" -delete
  fi
  if [ "$TEST" = "1" ] && [ "$failed" = "0" ]; then
    local newest; newest=$(ls -1t "$out"/banco-*.dump* 2>/dev/null | grep -v '\.major$' | head -1)
    if bash "$CHAT_ROOT/deploy/vps/restore-check.sh" "$newest"; then log "$slug: restauração testada"; else log "ERRO: $slug: a restauração falhou" >&2; failed=1; fi
  fi
  return $failed
}

FAILED=0
if [ "$TARGET" = "__all" ]; then
  for s in $(all_tenants); do one "$s" || FAILED=1; done
else
  need_slug "$TARGET"; tenant_exists "$TARGET" || die "o cliente $TARGET não existe"
  one "$TARGET" || FAILED=1
fi
exit $FAILED
