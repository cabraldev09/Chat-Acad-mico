#!/usr/bin/env bash
# Common part of the scripts of the environments of each client (ESP-017: one environment per client, on the same server).
# Each client has: its own PostgreSQL database (in the clients' database container, never the one of the current operation), its own
# secrets (.env with permission 600), its own API container (same image as the operation, its own /data volume, memory and CPU limits),
# its own subdomain in the Caddy of the operation and a line in the reseller panel. Nothing here touches the data of the current operation.
#
# Where things live (all overridable, so the tests run in a temporary folder):
#   CHAT_ROOT       the checkout of the system (default /opt/chat-academico)
#   TENANTS_ROOT    the clients (default /opt/chat-academico-clientes):
#                     config.env            BASE_DOMAIN, APP_URL_TEMPLATE, TENANT_MEM, TENANT_CPUS, TENANT_TLS (see config.env.example)
#                     .db.env               the password of the clients' database container (600)
#                     <slug>/.env           the client's secrets (600, read only by the container)
#                     <slug>/compose.env    what docker compose needs (no secret)
#                     <slug>/estado         ativo | suspenso
#                     caddy/<slug>.caddy    the subdomain (imported by the Caddyfile of the operation)
#                     <slug>/painel.json    root's copy of its panel line
#                     painel/clientes/<slug>.json   the line of the reseller panel (with the read-only metrics token; painel/ is the API's)
#                     .painel-root/         where root makes the files it hands to painel/ (700)
# Every command that changes something goes through `run`: with --dry-run it is only described (never with a secret in it).
set -euo pipefail
umask 077

CHAT_ROOT=${CHAT_ROOT:-/opt/chat-academico}
TENANTS_ROOT=${TENANTS_ROOT:-/opt/chat-academico-clientes}
TENANTS_DIR="$CHAT_ROOT/deploy/tenants"
DRY_RUN=${DRY_RUN:-0}
# the networks: Caddy reaches the clients' APIs through PROXY_NET; the clients' APIs reach their databases through DB_NET
PROXY_NET=chat-clientes-proxy
DB_NET=chat-clientes-db
DB_CONTAINER=chat-clientes-db
# the uid of the user "node" of the image: the panel files are read by the API of the operation, which runs as that user
NODE_UID=${NODE_UID:-1000}

# painel/ belongs to the API of the operation (uid 1000, exposed to the internet): whoever runs code there can put a link in place of any name in
# it. Root never writes, chowns or chmods a path inside it (Segurança S-R1/S-R2): it makes the file in a folder of its own ($PANEL_STAGE) and
# enters painel/ only by rename(2), from inside the real folder (cd -P and its physical path checked), so a link with the same name is replaced,
# never followed. The authoritative copy of each panel line stays in the client's folder (root's), never read back from painel/.
PANEL_STAGE="$TENANTS_ROOT/.painel-root"
if mv --version >/dev/null 2>&1; then MV_NOFOLLOW=-T; else MV_NOFOLLOW=-h; fi
# in_panel <clientes|pedidos> <command...>: runs the command inside the real painel/<sub>; refuses when that name is not the real folder
in_panel() {
  local sub=$1; shift
  local real; real="$(cd -P "$TENANTS_ROOT" 2>/dev/null && pwd)/painel/$sub"
  ( cd -P "$TENANTS_ROOT/painel/$sub" 2>/dev/null && [ "$(pwd -P)" = "$real" ] && "$@" )
}
panel_tmp() { mkdir -p "$PANEL_STAGE" && chmod 700 "$PANEL_STAGE" && mktemp "$PANEL_STAGE/XXXXXX"; }
# panel_put <file made by root in $PANEL_STAGE> <clientes|pedidos> <name>: hands it to the API (owner uid 1000, 600)
panel_put() {
  local src=$1 sub=$2 name=$3
  chown "$NODE_UID:$NODE_UID" "$src" 2>/dev/null || true
  chmod 600 "$src"
  in_panel "$sub" mv -f "$MV_NOFOLLOW" "$src" "./$name" && return 0
  rm -f "$src"; echo "AVISO: painel/$sub/$name não foi gravado (a pasta do painel foi trocada por um link?)" >&2; return 1
}
# the folders of the panel, made again where a link took their place (no chmod on painel/clientes and painel/pedidos: painel/ is 700, and a
# chmod by name would follow a link put there between the check and the call)
panel_dirs() {
  local root=$1 p
  for p in "$root/painel/clientes" "$root/painel/pedidos"; do if [ -L "$p" ]; then rm -f "$p"; fi; done
  mkdir -p "$root/painel/clientes" "$root/painel/pedidos"
}

log() { echo "$(date '+%F %T') $*"; }
die() { echo "ERRO: $*" >&2; exit 1; }

# run <description> <command...>: the description is what --dry-run shows (and the log); it never carries a secret
run() {
  local what=$1; shift
  if [ "$DRY_RUN" = "1" ]; then echo "[simulação] $what"; return 0; fi
  log "$what"
  "$@"
}

# a client name: lowercase letters, digits and hyphens, starting with a letter, 3 to 30 characters; some names belong to the system
valid_slug() {
  local s=$1
  [[ "$s" =~ ^[a-z][a-z0-9-]{2,29}$ ]] || return 1
  [[ "$s" != *- ]] || return 1
  case "$s" in api|www|app|admin|painel|revenda|mail|smtp|caddy|db|chat|operacao|status|static) return 1 ;; esac
  return 0
}
need_slug() {
  [ -n "${1:-}" ] || die "informe o nome do cliente (ex.: escola-norte)"
  valid_slug "$1" || die "nome de cliente inválido: use de 3 a 30 letras minúsculas, números e hífen, começando por letra (nomes reservados: api, www, app, admin, painel...)"
}
tenant_dir() { echo "$TENANTS_ROOT/$1"; }
tenant_exists() { [ -f "$(tenant_dir "$1")/.env" ]; }
tenant_state() { cat "$(tenant_dir "$1")/estado" 2>/dev/null || echo "inexistente"; }

# the settings of the clients' area (BASE_DOMAIN is required to create)
load_config() {
  local f="$TENANTS_ROOT/config.env"
  # shellcheck disable=SC1090
  [ -f "$f" ] && . "$f"
  BASE_DOMAIN=${BASE_DOMAIN:-}
  APP_URL_TEMPLATE=${APP_URL_TEMPLATE:-}
  TENANT_MEM=${TENANT_MEM:-1536m}
  TENANT_CPUS=${TENANT_CPUS:-1.0}
  TENANT_TLS=${TENANT_TLS:-}
  TENANT_TIMEZONE=${TENANT_TIMEZONE:-America/Sao_Paulo}
  TENANT_IMAGE=${TENANT_IMAGE:-chat-academico-api:vps}
  # ESP-018: the fee of the platform on every enrollment fee of the clients (only the reseller sets it) and the reseller's Efí Wallet ID
  PLATFORM_FEE_PCT=${PLATFORM_FEE_PCT:-7.82}
  PLATFORM_PAYEE_CODE=${PLATFORM_PAYEE_CODE:-}
  ALERTA_PCT=${ALERTA_PCT:-80}
  # the reseller's Meta app (WhatsApp oficial em um clique): one app (Tech Provider) for every client; empty = each client uses its own
  META_APP_ID=${META_APP_ID:-}
  META_APP_SECRET=${META_APP_SECRET:-}
  META_ES_CONFIG_ID=${META_ES_CONFIG_ID:-}
  [ -z "$META_APP_ID" ] || [[ "$META_APP_ID" =~ ^[0-9]{6,25}$ ]] || die "META_APP_ID inválido em config.env (só números: o ID do app da Meta)"
  [ -z "$META_ES_CONFIG_ID" ] || [[ "$META_ES_CONFIG_ID" =~ ^[0-9]{6,25}$ ]] || die "META_ES_CONFIG_ID inválido em config.env (só números: o ID da configuração do Cadastro Incorporado)"
  # never shown, not even when it is wrong
  [ -z "$META_APP_SECRET" ] || [[ "$META_APP_SECRET" =~ ^[A-Za-z0-9]{16,128}$ ]] || die "META_APP_SECRET inválida em config.env (a chave secreta do app da Meta: letras e números, sem espaços)"
  # the file now holds a secret: only root reads it
  if [ -n "$META_APP_SECRET" ] && [ "$DRY_RUN" != "1" ] && [ -f "$f" ]; then chmod 600 "$f"; fi
  return 0
}

# sync_reseller_meta <slug>: the reseller's Meta app goes to the client's .env (600, read only by its container), or leaves it when the owner
# cleared it in config.env; the client's own settings in the system still win over these values. The secret is written by the shell itself
# (printf is a builtin: never in a process list) and never printed.
META_KEYS_RE='^(META_APP_ID|META_APP_SECRET|META_ES_CONFIG_ID)='
sync_reseller_meta() {
  local slug=$1 f tmp
  f="$(tenant_dir "$slug")/.env"
  [ -f "$f" ] || return 0
  if [ "$DRY_RUN" = "1" ]; then
    if [ -n "$META_APP_ID" ]; then echo "[simulação] $slug: app da Meta da revenda ($META_APP_ID) no .env"; else echo "[simulação] $slug: sem app da Meta da revenda"; fi
    return 0
  fi
  tmp=$(mktemp "$(tenant_dir "$slug")/.env.XXXXXX")
  grep -vE "$META_KEYS_RE" "$f" > "$tmp" || true
  [ -z "$META_APP_ID" ] || printf 'META_APP_ID=%s\n' "$META_APP_ID" >> "$tmp"
  [ -z "$META_APP_SECRET" ] || printf 'META_APP_SECRET=%s\n' "$META_APP_SECRET" >> "$tmp"
  [ -z "$META_ES_CONFIG_ID" ] || printf 'META_ES_CONFIG_ID=%s\n' "$META_ES_CONFIG_ID" >> "$tmp"
  chmod 600 "$tmp"
  if cmp -s "$tmp" "$f"; then rm -f "$tmp"; return 0; fi
  mv -f "$tmp" "$f"
  if [ -n "$META_APP_ID" ]; then log "$slug: app da Meta da revenda ($META_APP_ID) no .env"; else log "$slug: app da Meta da revenda retirado do .env"; fi
}

# how much of the server's memory is in use, in % (MemTotal - MemAvailable); 0 when it cannot tell (not Linux). MEMINFO_FILE: for the tests
server_mem_pct() {
  awk '/^MemTotal:/ {t=$2} /^MemAvailable:/ {a=$2; h=1} END { if (t > 0 && h) printf "%d\n", (t - a) * 100 / t; else print 0 }' "${MEMINFO_FILE:-/proc/meminfo}" 2>/dev/null || echo 0
}

secret() { openssl rand -hex "${1:-32}"; }

# ESP-019 C3 (Segurança S-R6): the backups of each client are encrypted with a key of its own, in <cliente>/backup.env (600, root's). Not in the
# client's .env: its container never needs it, so a client whose API is broken into still cannot open its copies; and the key of the operation
# opens none of them. Never printed. Running again keeps the key (a new one would leave the old copies unreadable).
backup_key_file() { echo "$(tenant_dir "$1")/backup.env"; }
ensure_backup_key() {
  local f; f=$(backup_key_file "$1")
  if [ -s "$f" ] && grep -qE '^BACKUP_PASSPHRASE=.+' "$f"; then return 0; fi
  if [ "$DRY_RUN" = "1" ]; then echo "[simulação] senha de backup própria do cliente $1 em $f (600, não é mostrada)"; return 0; fi
  ( umask 077; printf 'BACKUP_PASSPHRASE=%s\n' "$(secret 32)" > "$f" ) && chmod 600 "$f"
}
backup_key_of() { grep -E '^BACKUP_PASSPHRASE=' "$(backup_key_file "$1")" 2>/dev/null | head -1 | cut -d= -f2-; }
# ESP-019 C5: a key that lives only on the server is lost with it, and with it every copy of the client. So it also goes out, to
# <remote>/clientes/<cliente>/chave-de-backup.rsa, encrypted with the owner's RECOVERY public key (BACKUP_RECOVERY_PUBKEY in deploy/vps/.env,
# a PEM file; the private half never comes to the server). Only that private key opens it: neither the server nor the key of the operation.
# Sent again only when the key or the public key change (<cliente>/backup.env.custodia keeps a hash of both).
escrow_backup_key() { # <cliente> <remote> <public key file>
  local slug=$1 remote=$2 pub=$3 mark h tmp rc
  if [ -z "$pub" ] || [ ! -s "$pub" ]; then
    echo "ERRO: $slug: falta a chave pública de recuperação (BACKUP_RECOVERY_PUBKEY no deploy/vps/.env): sem ela, perder o servidor perderia a senha dos backups do cliente (docs/RECUPERACAO.md)" >&2
    return 1
  fi
  mark="$(tenant_dir "$slug")/backup.env.custodia"
  h=$( { cat "$pub"; backup_key_of "$slug"; } | openssl dgst -sha256 | awk '{print $NF}')
  if [ -f "$mark" ] && [ "$(cat "$mark")" = "$h" ]; then return 0; fi
  tmp=$(mktemp)
  backup_key_of "$slug" | tr -d '\n' | openssl pkeyutl -encrypt -pubin -inkey "$pub" -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256 -out "$tmp" 2>/dev/null &&
    rclone copyto "$tmp" "$remote/clientes/$slug/chave-de-backup.rsa" --quiet
  rc=$?; rm -f "$tmp"
  if [ "$rc" = 0 ]; then echo "$h" > "$mark"; chmod 600 "$mark"; else echo "ERRO: $slug: a senha de backup não foi guardada fora do servidor" >&2; fi
  return $rc
}

# docker compose of one client (project cliente-<slug>). Its compose.env alone decides the values: compose prefers the shell's variables to
# the --env-file, so the ones that compose.env carries are removed from the shell (a GIT_SHA=v3 of an update that went back would win)
compose_tenant() {
  local slug=$1; shift
  env -u GIT_SHA -u TENANT_IMAGE -u TENANT_SLUG -u TENANT_ENV_FILE -u TENANT_MEM -u TENANT_CPUS docker compose -p "cliente-$slug" -f "$TENANTS_DIR/docker-compose.cliente.yml" --env-file "$(tenant_dir "$slug")/compose.env" "$@"
}
# docker compose of the clients' database container
compose_db() { docker compose -p chat-clientes-db -f "$TENANTS_DIR/docker-compose.db.yml" --env-file "$TENANTS_ROOT/.db.env" "$@"; }

# psql in the clients' database container as its administrator; the SQL goes by stdin (never in the arguments of a process)
db_psql() { docker exec -i "$DB_CONTAINER" psql -v ON_ERROR_STOP=1 -U postgres -d postgres -Atq; }

# waits for a container to be healthy (up to N seconds)
wait_healthy() {
  local name=$1 max=${2:-360} status
  for _ in $(seq 1 $((max / 2))); do
    status=$(docker inspect -f '{{.State.Health.Status}}' "$name" 2>/dev/null || echo starting)
    [ "$status" = "healthy" ] && return 0
    sleep 2
  done
  return 1
}

# the Caddy of the operation reloads its configuration without dropping a connection (CADDY_RELOAD overrides it in the tests)
caddy_reload() {
  if [ -n "${CADDY_RELOAD:-}" ]; then eval "$CADDY_RELOAD"; return; fi
  docker compose -f "$CHAT_ROOT/deploy/vps/docker-compose.yml" --env-file "$CHAT_ROOT/deploy/vps/.env" exec -T caddy caddy reload --config /etc/caddy/Caddyfile
}

# the networks and folders every client needs (idempotent)
ensure_base() {
  run "pastas dos clientes em $TENANTS_ROOT" mkdir -p "$TENANTS_ROOT/caddy" "$TENANTS_ROOT/painel"
  if [ "$DRY_RUN" != "1" ]; then
    panel_dirs "$TENANTS_ROOT"
    chmod 755 "$TENANTS_ROOT" "$TENANTS_ROOT/caddy"
    # the panel of the operation reads (and asks through) these folders; nobody else (chown -R does not follow links)
    chown -R "$NODE_UID:$NODE_UID" "$TENANTS_ROOT/painel" 2>/dev/null || true
    chmod 700 "$TENANTS_ROOT/painel"
    # Caddy imports every file of the folder; one with only a comment keeps the import valid with no client
    [ -f "$TENANTS_ROOT/caddy/_vazio.caddy" ] || echo "# clientes (deploy/tenants): um arquivo por cliente" > "$TENANTS_ROOT/caddy/_vazio.caddy"
    chmod 644 "$TENANTS_ROOT/caddy/_vazio.caddy"
  fi
  # the network shared with Caddy is created by the compose of the operation: without it the client would have no address
  docker network inspect "$PROXY_NET" >/dev/null 2>&1 || [ "$DRY_RUN" = "1" ] || die "a rede $PROXY_NET não existe: atualize a operação (deploy/vps/update.sh --force) antes de criar clientes"
  docker network inspect "$DB_NET" >/dev/null 2>&1 || run "rede $DB_NET (banco dos clientes)" docker network create "$DB_NET" >/dev/null
}

# the clients' database container (one PostgreSQL for every client; each client has its own database and user, and no other may connect to it)
ensure_db() {
  if [ ! -f "$TENANTS_ROOT/.db.env" ]; then
    if [ "$DRY_RUN" = "1" ]; then echo "[simulação] senha do banco dos clientes gerada em $TENANTS_ROOT/.db.env (600)"; else
      printf 'CLIENTES_DB_PASSWORD=%s\n' "$(secret 24)" > "$TENANTS_ROOT/.db.env"; chmod 600 "$TENANTS_ROOT/.db.env"
    fi
  fi
  if [ "$DRY_RUN" = "1" ]; then echo "[simulação] contêiner de banco dos clientes ($DB_CONTAINER) no ar"; return 0; fi
  if [ "$(docker inspect -f '{{.State.Running}}' "$DB_CONTAINER" 2>/dev/null)" != "true" ]; then
    run "contêiner de banco dos clientes ($DB_CONTAINER)" compose_db up -d
  fi
  wait_healthy "$DB_CONTAINER" 120 || die "o banco dos clientes não ficou pronto"
}

# one line of the panel (a JSON file per client: what the panel of the operation lists; the metrics token reads only counts)
write_panel_entry() {
  local slug=$1 plan=$2 state=$3 created=$4 token=$5
  local own="$TENANTS_ROOT/$slug/painel.json"
  [ "$DRY_RUN" = "1" ] && { echo "[simulação] cliente $slug registrado no painel do revendedor ($state)"; return 0; }
  printf '{"slug":"%s","dominio":"%s","plano":"%s","estado":"%s","criadoEm":"%s","url":"http://cliente-%s-api:8080","tokenMetricas":"%s","banco":"%s"}\n' \
    "$slug" "$slug.$BASE_DOMAIN" "$plan" "$state" "$created" "$slug" "$token" "$(tenant_db_kind "$slug")" > "$own"
  chmod 600 "$own"
  publish_panel_entry "$slug"
}
# the copy of root (in the client's folder) goes to painel/clientes/<slug>.json; a failure there never stops the action itself
publish_panel_entry() {
  local slug=$1 tmp
  tmp=$(panel_tmp) || return 0
  cat "$TENANTS_ROOT/$slug/painel.json" > "$tmp"
  panel_put "$tmp" clientes "$slug.json" || true
}
set_panel_state() {
  local slug=$1 state=$2 own="$TENANTS_ROOT/$1/painel.json"
  [ "$DRY_RUN" = "1" ] && { echo "[simulação] painel: $slug -> $state"; return 0; }
  [ -f "$own" ] || return 0
  sed -i.bak -E "s/\"estado\":\"[a-z]+\"/\"estado\":\"$state\"/" "$own" && rm -f "$own.bak"
  publish_panel_entry "$slug"
}

# where the database of the client lives, in its panel line ("banco": servidor | supabase:<host>); added to a line written before it existed
set_panel_db() {
  local slug=$1 own="$TENANTS_ROOT/$1/painel.json" kind
  kind=$(tenant_db_kind "$slug")
  [ "$DRY_RUN" = "1" ] && { echo "[simulação] painel: banco de $slug -> $kind"; return 0; }
  [ -f "$own" ] || return 0
  if grep -q '"banco":"' "$own"; then sed -i.bak -E "s/\"banco\":\"[^\"]*\"/\"banco\":\"$kind\"/" "$own"; else sed -i.bak -E "s/\}[[:space:]]*$/,\"banco\":\"$kind\"}/" "$own"; fi
  rm -f "$own.bak"
  publish_panel_entry "$slug"
}

# the plan of the client in its panel line
set_panel_plan() {
  local slug=$1 plan=$2 own="$TENANTS_ROOT/$1/painel.json"
  [ "$DRY_RUN" = "1" ] && { echo "[simulação] painel: plano de $slug -> $plan"; return 0; }
  [ -f "$own" ] || return 0
  sed -i.bak -E "s/\"plano\":\"[a-z]+\"/\"plano\":\"$plan\"/" "$own" && rm -f "$own.bak"
  publish_panel_entry "$slug"
}

# every client, in name order (only the folders with a .env)
all_tenants() {
  [ -d "$TENANTS_ROOT" ] || return 0
  for d in "$TENANTS_ROOT"/*/; do
    local s; s=$(basename "$d")
    valid_slug "$s" && [ -f "$d/.env" ] && echo "$s"
  done
  return 0
}

# the subdomain of a client in the Caddy of the operation: "ativo" goes to its API; "suspenso" answers 503 (the data stay; nothing reaches the API)
write_caddy() {
  local slug=$1 mode=$2 f="$TENANTS_ROOT/caddy/$1.caddy" tls=""
  [ "$TENANT_TLS" = "internal" ] && tls=$'\ttls internal\n'
  if [ "$DRY_RUN" = "1" ]; then echo "[simulação] Caddy: $slug.$BASE_DOMAIN -> $mode"; return 0; fi
  if [ "$mode" = "suspenso" ]; then
    printf '%s.%s {\n%s\trespond "Ambiente suspenso. Fale com o suporte." 503\n}\n' "$slug" "$BASE_DOMAIN" "$tls" > "$f.tmp"
  else
    printf '%s.%s {\n%s\tencode gzip\n\trequest_body {\n\t\tmax_size 100MB\n\t}\n\theader {\n\t\tStrict-Transport-Security "max-age=31536000; includeSubDomains"\n\t\tX-Content-Type-Options "nosniff"\n\t\t-Server\n\t}\n\treverse_proxy cliente-%s-api:8080\n}\n' \
      "$slug" "$BASE_DOMAIN" "$tls" "$slug" > "$f.tmp"
  fi
  mv "$f.tmp" "$f"
  chmod 644 "$f"
}

# the name of the database (and of its user) of a client: a hyphen is not a plain identifier in PostgreSQL
db_name_of() { echo "cli_${1//-/_}"; }

# ---------------------------------------------------------------- a client's database outside the server (Supabase, one project per client)
# The connection is DATABASE_URL of the client's .env (the session pooler, port 5432); empty = the shared container chat-clientes-db.
tenant_db_url() { grep -E '^DATABASE_URL=' "$(tenant_dir "$1")/.env" 2>/dev/null | head -1 | cut -d= -f2-; }
# where the database of a client lives, for the panel: "servidor" or "supabase:<host>" (never the user nor the password)
tenant_db_kind() {
  local url; url=$(tenant_db_url "$1")
  if [ -z "$url" ]; then echo servidor; return; fi
  local host=${url#*@}; host=${host%%[:/?]*}
  echo "supabase:$host"
}
PG_CLIENT_IMAGE=${PG_CLIENT_IMAGE:-postgres:17-alpine}
# a PostgreSQL client for a database outside the server: the URL goes in an env file (600) of a throwaway container, never in the
# arguments of a process (a process list or a log would show it). The command refers to it as "$PGURL". PG_CLIENT_NET: a docker network
# (the tests' stand-in for Supabase); the default network reaches the internet.
pg_remote() {
  local url=$1; shift
  local f rc
  f=$(mktemp); chmod 600 "$f"
  printf 'PGURL=%s\n' "$url" > "$f"
  # shellcheck disable=SC2086
  docker run --rm -i --env-file "$f" ${PG_CLIENT_NET:+--network "$PG_CLIENT_NET"} "$PG_CLIENT_IMAGE" sh -c "$*"
  rc=$?
  rm -f "$f"
  return $rc
}
# a URL of PostgreSQL we accept: postgres(ql)://user:password@host:port/database[?options], nothing else (no spaces, no quotes)
valid_db_url() { [[ "$1" =~ ^postgres(ql)?://[^[:space:]\'\"@/]+:[^[:space:]\'\"@]+@[A-Za-z0-9.-]+(:[0-9]{2,5})?/[A-Za-z0-9_-]+(\?[A-Za-z0-9=\&_.-]*)?$ ]]; }
# the transaction pooler of Supabase (port 6543) from the session one (5432): what the API uses for its many short queries
pool_url_of() { local u=$1; case "$u" in *pooler.supabase.com:5432/*) echo "${u/pooler.supabase.com:5432\//pooler.supabase.com:6543/}" ;; *) echo "" ;; esac; }
# url_host <url> / url_port <url>: the host and the port of a connection (5432 when it has none)
url_host() { local h=${1#*@}; echo "${h%%[:/?]*}"; }
url_port() { local h; h=$(url_host "$1"); local p=${1#*@"$h"}; p=${p#:}; p=${p%%[/?]*}; echo "${p:-5432}"; }
# remote_db_check <url> [lowest major]: dies with what to fix unless the connection has the right format, is Supabase's session pooler (the
# direct connection is IPv6 only and the server has no IPv6; the transaction pooler cannot run the migrations), connects, runs PostgreSQL of
# that major or newer (16 by default: the shared container's) and has nothing in its schema public (a project of this client only).
remote_db_check() {
  local url=$1 min=${2:-16} host port ver used
  valid_db_url "$url" || die "a conexão não tem o formato postgresql://usuario:senha@host:porta/banco (copie a do Supabase em Connect > Session pooler)"
  host=$(url_host "$url"); port=$(url_port "$url")
  case "$host" in
    db.*.supabase.co) die "use a conexão do Session pooler (host ...pooler.supabase.com, porta 5432): a conexão direta do Supabase é só IPv6 e o servidor não tem IPv6" ;;
    *.pooler.supabase.com) [ "$port" = "5432" ] || die "use a porta 5432 (Session pooler): a 6543 (Transaction pooler) não roda as migrações" ;;
  esac
  ver=$(echo "SHOW server_version_num" | pg_remote "$url" 'psql "$PGURL" -v ON_ERROR_STOP=1 -Atq -f -' 2>/dev/null) || die "não foi possível conectar no banco $host (confira a conexão, a senha e se o projeto está ativo)"
  [[ "$ver" =~ ^[0-9]+$ ]] || die "resposta estranha do banco $host"
  [ "$((ver / 10000))" -ge "$min" ] || die "o banco $host é PostgreSQL $((ver / 10000)); precisa ser $min ou mais novo"
  used=$(echo "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r','p','v','m','S')" | pg_remote "$url" 'psql "$PGURL" -v ON_ERROR_STOP=1 -Atq -f -')
  [ "$used" = "0" ] || die "o banco $host não está vazio ($used tabelas ou sequências): use um projeto novo, só para este cliente"
  echo "$((ver / 10000))"
}
# env_db_lines <url>: the lines of the .env of a client whose database is outside the server
env_db_lines() {
  local url=$1 pool ssl=true
  case "$url" in *sslmode=disable*) ssl=false ;; esac
  pool=$(pool_url_of "$url")
  printf 'DATABASE_URL=%s\n' "$url"
  [ -z "$pool" ] || printf 'DATABASE_URL_POOL=%s\n' "$pool"
  printf 'DB_SSL=%s\n' "$ssl"
}
