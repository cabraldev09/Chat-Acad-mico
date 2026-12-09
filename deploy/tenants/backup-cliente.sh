#!/usr/bin/env bash
# Backup of the clients (ESP-017), the same rules as deploy/vps/backup.sh: the database (pg_dump of the client's own database) and the files of its
# volume, kept KEEP_DAYS days in /opt/backups/clientes/<cliente>/. Always encrypted, with the client's OWN key (<cliente>/backup.env, made by
# novo-cliente.sh; ESP-019 C3, Segurança S-R6): the key of the operation opens none of them. With BACKUP_RCLONE_REMOTE (deploy/vps/.env) each
# backup also goes to <remote>/clientes/<cliente>/backups, outside the server (rclone copy: nothing is deleted there).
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
REMOTE=$(grep -E '^BACKUP_RCLONE_REMOTE=' "$CHAT_ROOT/deploy/vps/.env" 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"')
RECOVERY_PUB=$(grep -E '^BACKUP_RECOVERY_PUBKEY=' "$CHAT_ROOT/deploy/vps/.env" 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"')
SUFFIX=".enc"
encrypt() { openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:BACKUP_PASSPHRASE_ENV; }

one() {
  local slug=$1 out stamp dbn failed=0
  out="$BACKUP_ROOT/$slug"; mkdir -p "$out"; chmod 700 "$out"
  stamp=$(date +%F-%H%M%S); dbn=$(db_name_of "$slug")
  ensure_backup_key "$slug" >/dev/null
  BACKUP_PASSPHRASE_ENV=$(backup_key_of "$slug"); export BACKUP_PASSPHRASE_ENV
  [ -n "$BACKUP_PASSPHRASE_ENV" ] || { log "ERRO: $slug: sem senha de backup ($(backup_key_file "$slug"))" >&2; return 1; }
  # the dump is made inside the clients' database container (no password travels): only the client's own database, whole (it has only the
  # schema public; asking for it by name made the dump recreate it, and the restore stopped at "schema public already exists").
  # A client whose database is outside the server (DATABASE_URL, mover-para-supabase.sh): pg_dump of the image PG_CLIENT_IMAGE, the URL in
  # the env file of a throwaway container (pg_remote), never in an argument.
  local url; url=$(tenant_db_url "$slug")
  dump() {
    if [ -n "$url" ]; then pg_remote "$url" 'pg_dump --format=custom --no-owner --no-acl "$PGURL"' </dev/null
    else docker exec "$DB_CONTAINER" pg_dump -U postgres --format=custom --no-owner --no-acl "$dbn"; fi
  }
  major() {
    if [ -n "$url" ]; then echo "SHOW server_version_num" | pg_remote "$url" 'psql "$PGURL" -Atq -f -' | awk '{ printf "%d\n", $1 / 10000 }'
    else docker exec "$DB_CONTAINER" sh -c 'echo ${PG_MAJOR}'; fi
  }
  if dump | encrypt > "$out/banco-$stamp.dump.partial" && test -s "$out/banco-$stamp.dump.partial"; then
    mv "$out/banco-$stamp.dump.partial" "$out/banco-$stamp.dump$SUFFIX"
    major > "$out/banco-$stamp.major" 2>/dev/null || true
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
  # outside the server: only this run's files, already encrypted, to the client's own folder
  if [ "$failed" = "0" ] && [ -n "$REMOTE" ]; then
    if ! command -v rclone >/dev/null 2>&1; then log "ERRO: $slug: BACKUP_RCLONE_REMOTE definido, mas o rclone não está instalado" >&2; failed=1
    elif rclone copy "$out" "$REMOTE/clientes/$slug/backups" --include "*-$stamp.*" --quiet && escrow_backup_key "$slug" "$REMOTE" "$RECOVERY_PUB"; then log "$slug: cópia externa feita"
    else log "ERRO: $slug: a cópia externa falhou" >&2; failed=1; fi
  fi
  if [ "$failed" = "0" ]; then
    find "$out" -name 'banco-*' -mtime +"$KEEP_DAYS" -delete; find "$out" -name 'dados-*' -mtime +"$KEEP_DAYS" -delete
  fi
  if [ "$TEST" = "1" ] && [ "$failed" = "0" ]; then
    local newest; newest=$(ls -1t "$out"/banco-*.dump* 2>/dev/null | grep -v '\.major$' | head -1)
    if RESTORE_PASSPHRASE="$BACKUP_PASSPHRASE_ENV" bash "$CHAT_ROOT/deploy/vps/restore-check.sh" "$newest"; then log "$slug: restauração testada"; else log "ERRO: $slug: a restauração falhou" >&2; failed=1; fi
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
