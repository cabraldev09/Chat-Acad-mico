#!/usr/bin/env bash
# Backup: the database (pg_dump) and the files of the volume (WhatsApp sessions, uploads). Runs every night from cron; ANY failure is loud:
#   - exit code != 0 (cron mails/logs it) and, when HEALTHCHECK_URL is set in .env, a "/fail" ping to the monitor;
#   - the database dump never depends on the file archive (one failing does not stop the other).
# Optional in .env:
#   BACKUP_PASSPHRASE   encrypts both files (openssl aes-256, the file gets the ".enc" suffix)
#   BACKUP_RCLONE_REMOTE  e.g. "r2:meu-bucket/chat-academico": copies the files out of the server (rclone must be installed and configured)
#   HEALTHCHECK_URL     e.g. https://hc-ping.com/<uuid>: the nightly full backup, pinged at the start, on success and on failure
#   HEALTHCHECK_URL_DB  the same for the hourly copy of the database (BACKUP_ONLY=db). Its own monitor: before, the hourly copy pinged
#                       HEALTHCHECK_URL and a "/fail" of the night became "ok" seventeen minutes later
#   PG_DUMP_IMAGE       image with a pg_dump at least as new as the database server (default postgres:17-alpine)
set -uo pipefail
umask 077
# (the folders can be pointed elsewhere only by the test, deploy/vps/backup-retention.test.sh)
cd "${DEPLOY_DIR:-/opt/chat-academico/deploy/vps}"
BACKUP_DIR=${BACKUP_DIR:-/opt/backups}
mkdir -p "$BACKUP_DIR"

env_of() { grep -E "^$1=" .env 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"'; }
PASSPHRASE=$(env_of BACKUP_PASSPHRASE)
REMOTE=$(env_of BACKUP_RCLONE_REMOTE)
if [ "${BACKUP_ONLY:-}" = "db" ]; then PING=$(env_of HEALTHCHECK_URL_DB); else PING=$(env_of HEALTHCHECK_URL); fi
IMAGE=$(env_of PG_DUMP_IMAGE); IMAGE=${IMAGE:-postgres:17-alpine}
# how many days the old copies are kept, here and outside (offsite.sh). Never less than 7 (Segurança W-1, #339: 0 erased the copy that had just
# been sent): empty, not a number or less than 7 → nothing old is erased (local, rclone, restic) and the monitor is told it failed
KEEP_DAYS=${KEEP_DAYS-14}
KEEP_OK=1
case "$KEEP_DAYS" in ''|*[!0-9]*) KEEP_OK=0 ;; *) [ "${#KEEP_DAYS}" -le 4 ] && [ "$((10#$KEEP_DAYS))" -ge 7 ] || KEEP_OK=0 ;; esac
[ "$KEEP_OK" = "1" ] || echo "$(date '+%F %T') ERRO: KEEP_DAYS inválido (\"$KEEP_DAYS\"): precisa ser um número de dias, no mínimo 7. Nenhuma cópia antiga foi apagada (aqui nem fora)." >&2

ping_monitor() { [ -n "$PING" ] && curl -fsS -m 10 --retry 2 "$PING$1" >/dev/null 2>&1 || true; }
ping_monitor "/start"

STAMP=$(date +%F-%H%M%S)
ARCHIVE="$BACKUP_DIR/dados-$STAMP.tar.gz"
DUMP="$BACKUP_DIR/banco-$STAMP.dump"
FAILED=0
trap 'rm -f "$ARCHIVE.partial" "$DUMP.partial"' EXIT

# Match the server major, including Supabase projects upgraded independently of the API.
PG_MAJOR=$(docker compose run --rm --no-deps -T --entrypoint node api -e '
 const {Client}=require("pg");
 const raw=require("./dist/config/database"); const cfg={...raw,...raw.lock};
 const c=new Client({host:cfg.host,port:cfg.port||5432,user:cfg.username,password:cfg.password,database:cfg.database,ssl:cfg.dialectOptions?.ssl,connectionTimeoutMillis:10000});
 (async()=>{await c.connect();const r=await c.query("SHOW server_version_num");process.stdout.write(String(Math.floor(Number(r.rows[0].server_version_num)/10000)));await c.end()})().catch(()=>{console.error("Não foi possível identificar a versão do banco para o backup.");process.exit(1)});
')
case "$PG_MAJOR" in ''|*[!0-9]*) echo 'Versão PostgreSQL inválida.' >&2; exit 1 ;; esac

IMAGE="postgres:$PG_MAJOR-alpine"

encrypt() { # stdin -> stdout
  if [ -n "$PASSPHRASE" ]; then openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:BACKUP_PASSPHRASE_ENV; else cat; fi
}
export BACKUP_PASSPHRASE_ENV="$PASSPHRASE"
SUFFIX=""; [ -n "$PASSPHRASE" ] && SUFFIX=".enc"

# 1) database: the URL is read from the container environment and goes by a pipe (never in the arguments, the log or the environment of the dump image)
if docker compose run --rm --no-deps -T --entrypoint node api -e 'if(!process.env.DATABASE_URL){process.exit(1)};process.stdout.write(process.env.DATABASE_URL+"\n")' 2>/dev/null |
  docker run --rm -i --network chat-academico_default "$IMAGE" sh -c 'read -r u; pg_dump --dbname="$u" --format=custom --schema=public --no-owner --no-acl' | encrypt > "$DUMP.partial" && test -s "$DUMP.partial"; then
  mv "$DUMP.partial" "$DUMP$SUFFIX"
  printf '%s\n' "$PG_MAJOR" > "${DUMP%.dump}.major"
  echo "$(date '+%F %T') banco: $(du -h "$DUMP$SUFFIX" | cut -f1)"
else
  echo "$(date '+%F %T') ERRO: o backup do banco falhou (confira a versão do pg_dump: imagem $IMAGE)" >&2
  FAILED=1
fi

# 2) files of the volume (skipped when only the database is wanted, e.g. before a migration)
if [ "${BACKUP_ONLY:-}" != "db" ]; then
if docker run --rm -v chat-academico-data:/data:ro alpine tar czf - -C /data --exclude='*/Cache' --exclude='*/Code Cache' --exclude='*/GPUCache' --exclude='*/Service Worker/CacheStorage' . | encrypt > "$ARCHIVE.partial" && test -s "$ARCHIVE.partial"; then
  mv "$ARCHIVE.partial" "$ARCHIVE$SUFFIX"
  echo "$(date '+%F %T') arquivos: $(du -h "$ARCHIVE$SUFFIX" | cut -f1)"
else
  echo "$(date '+%F %T') ERRO: o backup dos arquivos falhou" >&2
  FAILED=1
fi
fi

# 3) a copy outside this server (a disk that dies takes the local copy with it). Never unencrypted: rclone needs BACKUP_PASSPHRASE
OFFSITE_OK=0
if [ -n "$REMOTE" ] && [ -z "$PASSPHRASE" ]; then
  echo "$(date '+%F %T') ERRO: BACKUP_RCLONE_REMOTE sem BACKUP_PASSPHRASE: a cópia externa não foi feita (ela sairia sem criptografia)" >&2
  REMOTE=""
fi
if [ -n "$REMOTE" ] && [ "$FAILED" = "0" ]; then
  if command -v rclone >/dev/null 2>&1; then
    rclone copy "$DUMP$SUFFIX" "$REMOTE" --quiet && { [ "${BACKUP_ONLY:-}" = "db" ] || rclone copy "$ARCHIVE$SUFFIX" "$REMOTE" --quiet; } && OFFSITE_OK=1 || { echo "$(date '+%F %T') ERRO: a cópia para $REMOTE falhou" >&2; FAILED=1; }
    # the copy outside keeps what the local one keeps (KEEP_DAYS, Segurança B-1, LGPD): "rclone copy" never erases, so without this a PDF
    # of a slip erased on the server, the conversations and the sessions stayed there for ever. Only after today's copy worked, only at
    # the top of the destination (--max-depth 1, the rules anchored with "/") and only the names of this backup, dados-AAAA-... and
    # banco-AAAA-... (a destination shared with other files keeps them, W-2); the files of today never, whatever their age says (W-1).
    # If the cleaning fails, the monitor is told (as a backup without its copy outside).
    DAY_OF_STAMP=${STAMP:0:10}; DAY_NOW=$(date +%F)
    if [ "$OFFSITE_OK" = "1" ] && [ "$KEEP_OK" = "1" ] && ! rclone delete "$REMOTE" --max-depth 1 --min-age "${KEEP_DAYS}d" \
        --filter "- /dados-$DAY_OF_STAMP-*" --filter "- /banco-$DAY_OF_STAMP-*" --filter "- /dados-$DAY_NOW-*" --filter "- /banco-$DAY_NOW-*" \
        --filter "+ /dados-[0-9][0-9][0-9][0-9]-*" --filter "+ /banco-[0-9][0-9][0-9][0-9]-*" --filter "- **" --quiet; then
      echo "$(date '+%F %T') ERRO: a limpeza das cópias antigas em $REMOTE falhou (elas ficam além de $KEEP_DAYS dias)" >&2
      OFFSITE_OK=0
    fi
  else
    echo "$(date '+%F %T') AVISO: BACKUP_RCLONE_REMOTE definido, mas o rclone não está instalado" >&2
    FAILED=1
  fi
fi

# S3-compatible encrypted offsite backup (credentials stay on the server).
if [ "$FAILED" = "0" ]; then
  if [ -f .backup.env ] && grep -Eq '^RESTIC_REPOSITORY=.+$' .backup.env; then
    BACKUP_DIR="$BACKUP_DIR" KEEP_DAYS="$KEEP_DAYS" bash ./offsite.sh backup && OFFSITE_OK=1 || FAILED=1
  elif [ "$OFFSITE_OK" = "0" ]; then
    echo 'AVISO: cópia somente local; configure .backup.env para o backup externo criptografado.' >&2
  fi
fi

# 4) old copies (kept KEEP_DAYS days; never removes the most recent ones when the backup failed today, nor anything with a bad KEEP_DAYS)
if [ "$FAILED" = "0" ] && [ "$KEEP_OK" = "1" ]; then
  find "$BACKUP_DIR" -name 'dados-*' -mtime +"$KEEP_DAYS" -delete
  find "$BACKUP_DIR" -name 'banco-*' -mtime +"$KEEP_DAYS" -delete
fi

# a bad KEEP_DAYS: the copies were made, nothing old was erased, and the monitor is told it failed
[ "$KEEP_OK" = "1" ] || FAILED=1

if [ "$FAILED" = "0" ]; then
  # the local copy worked (the update of the server may go on), but without a copy outside the server the monitor is told it failed:
  # a lost disk would take every backup with it
  if [ "$OFFSITE_OK" = "0" ]; then
    echo "$(date '+%F %T') backup local concluído, SEM cópia externa: o monitor foi avisado como falha."
    ping_monitor "/fail"
    exit 0
  fi
  echo "$(date '+%F %T') backup concluído: arquivos e PostgreSQL, com cópia externa."
  ping_monitor ""
  exit 0
fi
ping_monitor "/fail"
exit 1

