#!/usr/bin/env bash
# Moves the database of ONE client from the shared container (chat-clientes-db) to a database of its own outside the server (a Supabase project
# per client), so the clients stop sharing the server's PostgreSQL. The owner creates the project and gives its connection; nothing here creates
# accounts. The connection (with its password) comes by STDIN, one line: never as an argument, never printed, never in a log.
#   echo "$URL" | deploy/tenants/mover-para-supabase.sh <cliente> [--testar] [--dry-run]
# The URL is the "Session pooler" of the project (host *.pooler.supabase.com, port 5432): the server has no IPv6, so the direct connection
# (db.<ref>.supabase.co) is refused, and the transaction pooler (6543) cannot run the migrations (they need a session).
# --testar: only checks the URL (connects, version, empty database) and says what it would do; changes nothing.
# Steps: checks the URL; backup of the client's database; suspends the client (its address answers "suspenso", its API stops: nothing is
# written in the middle); dumps its database; restores it in the new one in ONE transaction (a failure leaves nothing there); compares the
# rows of the main tables; writes DATABASE_URL (and DATABASE_URL_POOL, port 6543) and DB_SSL in its .env, without the DB_* of the old one;
# brings it back and waits for "healthy". A failure at any step puts the .env back, empties the new database (it was empty at the start) and
# brings the client back as it was. The old database stays in chat-clientes-db, untouched (and so do the backups), until the owner removes it.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=lib.sh
. "$HERE/lib.sh"

SLUG=""; TEST=0
for a in "$@"; do case "$a" in --testar) TEST=1 ;; --dry-run) DRY_RUN=1; TEST=1 ;; -*) die "opção desconhecida: $a" ;; *) [ -z "$SLUG" ] && SLUG=$a || die "só um cliente por vez" ;; esac; done
need_slug "$SLUG"; load_config
tenant_exists "$SLUG" || die "o cliente $SLUG não existe"
DIR=$(tenant_dir "$SLUG")
[ -z "$(tenant_db_url "$SLUG")" ] || die "o cliente $SLUG já usa um banco fora do servidor ($(tenant_db_kind "$SLUG"))"

URL=""
IFS= read -r URL || true
URL=${URL%$'\r'}
[ -n "$URL" ] || die "a conexão do banco novo vem pela entrada padrão (uma linha); nada foi recebido"
DBN=$(db_name_of "$SLUG")
STATE=$(tenant_state "$SLUG")

# rpsql <sql>: one query in the new database (the URL in the env file of a throwaway container; see pg_remote)
rpsql() { printf '%s\n' "$1" | pg_remote "$URL" 'psql "$PGURL" -v ON_ERROR_STOP=1 -Atq -f -'; }
# lpsql <sql>: one query in the client's database in the shared container
lpsql() { printf '%s\n' "$1" | docker exec -i "$DB_CONTAINER" psql -v ON_ERROR_STOP=1 -U postgres -d "$DBN" -Atq; }
TABLES='"Contacts" "Tickets" "Messages" "Leads" "Users"'
counts() { # counts <rpsql|lpsql>: "Contacts=1 Tickets=2 ..." (only the number of rows, no data)
  local fn=$1 t out=""
  for t in $TABLES; do out+="${t//\"/}=$($fn "SELECT count(*) FROM $t")"$'\n'; done
  printf '%s' "$out" | tr '\n' ' ' | sed 's/ $//'
}

HOST=$(url_host "$URL")
log "$SLUG: conferindo o banco novo em $HOST"
SRC_MAJOR=$(docker exec "$DB_CONTAINER" sh -c 'echo ${PG_MAJOR}' 2>/dev/null || echo 16)
[[ "$SRC_MAJOR" =~ ^[0-9]+$ ]] || SRC_MAJOR=16
MAJOR=$(remote_db_check "$URL" "$SRC_MAJOR")
SRC=$(counts lpsql) || die "não foi possível ler o banco atual do cliente ($DBN)"
log "$SLUG: banco novo OK (PostgreSQL $MAJOR, vazio); banco atual: $SRC"
if [ "$TEST" = "1" ]; then
  echo "Teste: a conexão funciona e o banco novo está vazio. Ao executar: backup, cliente suspenso por alguns minutos, cópia do banco, conferência das contagens, .env com o banco novo e o cliente de volta. Nada foi alterado."
  exit 0
fi

WORK=$(mktemp -d "$DIR/.mover.XXXXXX"); chmod 700 "$WORK"
ENV_SAVED=0; RESTORED=0; DONE=0
rollback() {
  [ "$DONE" = "1" ] && { rm -rf "$WORK"; return; }
  set +e
  log "ERRO: $SLUG: a mudança não terminou; voltando ao banco do servidor"
  if [ "$ENV_SAVED" = "1" ] && [ -f "$DIR/.env.antes-supabase" ]; then mv -f "$DIR/.env.antes-supabase" "$DIR/.env"; chmod 600 "$DIR/.env"; fi
  if [ "$RESTORED" = "1" ]; then
    # the new database was empty at the start: everything in public is what this run put there
    rpsql "DO \$\$ DECLARE r record; BEGIN
      FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r','p') LOOP EXECUTE format('DROP TABLE IF EXISTS public.%I CASCADE', r.relname); END LOOP;
      FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'S' LOOP EXECUTE format('DROP SEQUENCE IF EXISTS public.%I CASCADE', r.relname); END LOOP;
      FOR r IN SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public' AND t.typtype = 'e' LOOP EXECUTE format('DROP TYPE IF EXISTS public.%I CASCADE', r.typname); END LOOP;
    END \$\$;" >/dev/null && log "$SLUG: o banco novo foi esvaziado" || log "AVISO: $SLUG: não foi possível esvaziar o banco novo; apague as tabelas dele antes de tentar de novo"
  fi
  compose_tenant "$SLUG" up -d --no-build --force-recreate >/dev/null 2>&1
  if [ "$STATE" = "ativo" ]; then
    if wait_healthy "cliente-$SLUG-api" 600; then write_caddy "$SLUG" ativo; caddy_reload; echo ativo > "$DIR/estado"; log "$SLUG: de volta, no banco do servidor"
    else log "ERRO: $SLUG não voltou; o endereço continua 'suspenso'. Confira: docker logs cliente-$SLUG-api"; fi
  else
    compose_tenant "$SLUG" stop >/dev/null 2>&1; log "$SLUG: continua suspenso, no banco do servidor"
  fi
  set_panel_db "$SLUG" >/dev/null 2>&1
  rm -rf "$WORK"
}
trap rollback EXIT

# 1) a backup first (the same encrypted backup of every night)
bash "$HERE/backup-cliente.sh" "$SLUG" --so-banco || die "o backup do banco falhou; nada foi mudado"

# 2) nobody writes while it is copied
write_caddy "$SLUG" suspenso; caddy_reload
compose_tenant "$SLUG" stop
log "$SLUG: suspenso para a cópia"

# 3) the copy: dumped in the shared container (no password travels), restored in the new database in one transaction
docker exec "$DB_CONTAINER" pg_dump -U postgres --format=custom --no-owner --no-acl "$DBN" > "$WORK/banco.dump"
[ -s "$WORK/banco.dump" ] || die "a cópia do banco atual veio vazia"
log "$SLUG: cópia do banco atual: $(du -h "$WORK/banco.dump" | cut -f1)"
RESTORED=1
pg_remote "$URL" 'pg_restore --no-owner --no-acl --single-transaction --exit-on-error -d "$PGURL"' < "$WORK/banco.dump" 2> "$WORK/restore.err" || {
  grep -viE 'password|senha|postgres(ql)?://' "$WORK/restore.err" | head -5 >&2
  die "a restauração no banco novo falhou"
}
DST=$(counts rpsql)
log "$SLUG: banco novo: $DST"
[ "$DST" = "$SRC" ] || die "as contagens não batem (atual: $SRC; novo: $DST)"

# 4) the client's .env: the new database; the old one's DB_* leave (the copy stays in .env.antes-supabase until the client is up)
cp -p "$DIR/.env" "$DIR/.env.antes-supabase"; chmod 600 "$DIR/.env.antes-supabase"; ENV_SAVED=1
tmp=$(mktemp "$DIR/.env.XXXXXX")
grep -vE '^(DATABASE_URL|DATABASE_URL_POOL|DB_HOST|DB_PORT|DB_NAME|DB_USER|DB_PASS|DB_SSL)=' "$DIR/.env" > "$tmp" || true
env_db_lines "$URL" >> "$tmp"
chmod 600 "$tmp"; mv -f "$tmp" "$DIR/.env"

# 5) back, on the new database
compose_tenant "$SLUG" up -d --no-build --force-recreate
wait_healthy "cliente-$SLUG-api" 600 || die "a API do cliente não ficou saudável no banco novo"
if [ "$STATE" = "ativo" ]; then write_caddy "$SLUG" ativo; caddy_reload; else compose_tenant "$SLUG" stop; fi
printf '%s %s %s\n' "$(date -u +%FT%TZ)" "$(tenant_db_kind "$SLUG")" "$DBN" > "$DIR/banco-movido"
rm -f "$DIR/.env.antes-supabase"
set_panel_db "$SLUG"
DONE=1
log "PRONTO: $SLUG usa o banco $(tenant_db_kind "$SLUG") ($DST). O banco antigo ($DBN) continua no servidor, sem uso: apague só depois de conferir o cliente."
