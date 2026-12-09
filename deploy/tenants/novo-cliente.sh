#!/usr/bin/env bash
# Creates the environment of a new client (ESP-017), on the same server as the current operation, without touching it.
#   deploy/tenants/novo-cliente.sh <cliente> --email <admin> [--nome "Nome do admin"] [--plano basico|completo|captacao|polo|rede|gestao] [--qr N] [--dry-run] [--forcar] [--tipo ingressa_vendas] [--banco-url-stdin]
# Creates: its database and database user (in the clients' database container), its secrets (<cliente>/.env, 600, never printed), its API
# container (the same image as the operation, its own /data volume, memory and CPU limits), its subdomain <cliente>.<BASE_DOMAIN> in Caddy
# (reloaded without dropping the operation), runs the migrations, creates the first administrator by invitation (ADMIN_INVITE: the link goes by
# e-mail, never to the log) and registers the client in the reseller panel. Running it again on an existing client only completes what is missing.
# --dry-run: says everything it would do and changes nothing.
# --banco-url-stdin: the client's database is its own, outside the server (a Supabase project the owner created; see mover-para-supabase.sh):
# its connection comes by stdin, one line (never as an argument, never printed), must be empty, and goes to the client's .env; no database
# is made in the shared container. Only on creation (to move an existing client, mover-para-supabase.sh).
# A NEW client is refused while the server's memory is at ALERTA_PCT (80%) or more (the same measure as capacidade.sh); --forcar creates it anyway.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=lib.sh
. "$HERE/lib.sh"

SLUG=""; EMAIL=""; NAME="Administrador"; PLAN="basico"; QR=""; FORCE=0; URL_STDIN=0; KIND=""
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    --forcar) FORCE=1 ;;
    --tipo) KIND=${2:-}; shift ;;
    --banco-url-stdin) URL_STDIN=1 ;;
    --email) EMAIL=${2:-}; shift ;;
    --nome) NAME=${2:-}; shift ;;
    --plano) PLAN=${2:-}; shift ;;
    --qr) QR=${2:-}; shift ;;
    -*) die "opção desconhecida: $1" ;;
    *) [ -z "$SLUG" ] && SLUG=$1 || die "só um cliente por vez" ;;
  esac
  shift
done
need_slug "$SLUG"
load_config
[ -n "$BASE_DOMAIN" ] || die "defina BASE_DOMAIN em $TENANTS_ROOT/config.env (veja deploy/tenants/config.env.example)"
[[ "$PLATFORM_FEE_PCT" =~ ^[0-9]{1,2}([.][0-9]{1,2})?$ ]] || die "PLATFORM_FEE_PCT inválida em config.env (ex.: 7.82)"
[ -z "$PLATFORM_PAYEE_CODE" ] || [[ "$PLATFORM_PAYEE_CODE" =~ ^[A-Za-z0-9]{6,64}$ ]] || die "PLATFORM_PAYEE_CODE inválido em config.env (o Wallet ID da Efí)"
case "$PLAN" in basico) QR=${QR:-2} ;; completo) QR=${QR:-5} ;; captacao|polo) QR=${QR:-1} ;; rede) QR=${QR:-2} ;; gestao) QR=${QR:-5} ;; *) die "plano inválido: use basico, completo, captacao, polo, rede ou gestao" ;; esac
[[ "$QR" =~ ^[0-9]{1,2}$ ]] || die "--qr precisa ser um número de 0 a 99"
# --tipo ingressa_vendas: the installation the Ingressa uses to sell the system to the keepers of polos (the area Prospecção, docs/INGRESSA-VENDAS.md)
case "$KIND" in ""|ingressa_vendas) ;; *) die "tipo inválido: use --tipo ingressa_vendas ou nada" ;; esac
DIR=$(tenant_dir "$SLUG")
EXISTS=0; tenant_exists "$SLUG" && EXISTS=1
if [ "$EXISTS" = "0" ]; then
  [[ "$EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || die "informe --email do administrador do cliente"
  [[ "$NAME" != *$'\n'* && ${#NAME} -le 80 ]] || die "nome do administrador inválido"
  MEM_PCT=$(server_mem_pct)
  if [ "$MEM_PCT" -ge "$ALERTA_PCT" ]; then
    [ "$FORCE" = "1" ] || die "a memória do servidor está em ${MEM_PCT}% (limite ${ALERTA_PCT}%): um cliente novo pode derrubar os outros. Veja capacidade.sh; para criar assim mesmo, use --forcar"
    log "AVISO: memória do servidor em ${MEM_PCT}% (limite ${ALERTA_PCT}%); criando por causa de --forcar"
  fi
fi
DB_URL=""
if [ "$URL_STDIN" = "1" ]; then
  [ "$EXISTS" = "0" ] || die "o cliente $SLUG já existe: para mudar o banco dele, use mover-para-supabase.sh"
  IFS= read -r DB_URL || true
  DB_URL=${DB_URL%$'\r'}
  [ -n "$DB_URL" ] || die "a conexão do banco do cliente vem pela entrada padrão (uma linha); nada foi recebido"
  log "conferindo o banco do cliente em $(url_host "$DB_URL")"
  DB_MAJOR=$(remote_db_check "$DB_URL")
  log "banco do cliente OK (PostgreSQL $DB_MAJOR, vazio)"
fi
[ "$(tenant_state "$SLUG")" = "suspenso" ] && die "o cliente $SLUG está suspenso: use reativar-cliente.sh"
# the first administrator comes by invitation (ESP-015): an image without that would print a random password in the log
if [ -z "${NOVO_CLIENTE_SENHA_TESTE:-}" ] && ! grep -q "ADMIN_INVITE" "$CHAT_ROOT/backend/scripts/bootstrap-production.js" 2>/dev/null; then
  die "esta versão do sistema ainda não cria o administrador por convite (ESP-015); atualize antes de criar clientes"
fi

HOST="$SLUG.$BASE_DOMAIN"
if [ -n "$APP_URL_TEMPLATE" ]; then APP_URL=$APP_URL_TEMPLATE; else APP_URL="https://$SLUG.$BASE_DOMAIN"; fi
APP_URL=${APP_URL//"{cliente}"/$SLUG}
DBN=$(db_name_of "$SLUG")
masked_email=$(printf '%s' "$EMAIL" | sed -E 's/^(.).*@/\1***@/')
[ "$DRY_RUN" = "1" ] && echo "Simulação da criação do cliente $SLUG ($HOST), plano $PLAN, até $QR números por QR Code. Nada será alterado."

ensure_base
# a client with its own database outside the server does not need the shared one; the ones that already use it keep it
if [ -z "$DB_URL" ] && [ -z "$(tenant_db_url "$SLUG")" ]; then ensure_db; fi

# 1) the secrets of the client (only once: running again keeps them)
if [ "$EXISTS" = "0" ]; then
  if [ "$DRY_RUN" = "1" ]; then
    echo "[simulação] pasta $DIR com .env (600): banco $DBN, segredos JWT, token de métricas e chave de pseudônimo gerados (não são mostrados)"
  else
    mkdir -p "$DIR"; chmod 700 "$DIR"
    {
      echo "NODE_ENV=production"
      echo "DB_DIALECT=postgres"
      if [ -n "$DB_URL" ]; then
        env_db_lines "$DB_URL"
      else
        echo "DATABASE_URL="
        echo "DB_HOST=$DB_CONTAINER"
        echo "DB_PORT=5432"
        echo "DB_NAME=$DBN"
        echo "DB_USER=$DBN"
        echo "DB_PASS=$(secret 24)"
        echo "DB_SSL=false"
      fi
      echo "JWT_SECRET=$(secret 32)"
      echo "JWT_REFRESH_SECRET=$(secret 32)"
      echo "API_PSEUDONYM_SECRET=$(secret 32)"
      echo "RESELLER_METRICS_TOKEN=$(secret 32)"
      echo "API_DOMAIN=$HOST"
      echo "BACKEND_URL=https://$HOST"
      echo "PUBLIC_URL=https://$HOST"
      echo "FRONTEND_URL=$APP_URL"
      echo "TRUST_PROXY=1"
      echo "APP_TIMEZONE=$TENANT_TIMEZONE"
      echo "ADMIN_EMAIL=$EMAIL"
      echo "ADMIN_NAME=$NAME"
      if [ -n "${NOVO_CLIENTE_SENHA_TESTE:-}" ]; then echo "ADMIN_PASSWORD=$NOVO_CLIENTE_SENHA_TESTE"; else echo "ADMIN_INVITE=true"; fi
      echo "UPLOAD_DIR=/data/public"
      echo "WWEBJS_AUTH_PATH=/data/wwebjs"
      echo "ZAPO_AUTH_PATH=/data/zapo/state.sqlite"
      echo "WHATSAPP_MAX_QR=$QR"
      [ -z "$KIND" ] || echo "INSTALL_KIND=$KIND"
      case "$PLAN" in
        captacao|polo|rede|gestao) echo "INSTALL_PLAN=$PLAN" ;; # os limites e módulos do plano (docs/PLANOS.md)
        *) echo "PLANO=$PLAN" ;;
      esac
      # ESP-018: the platform fee (the client sees it on each charge, but only the reseller changes it, here)
      echo "PLATFORM_FEE_PCT=$PLATFORM_FEE_PCT"
      echo "PLATFORM_PAYEE_CODE=$PLATFORM_PAYEE_CODE"
    } > "$DIR/.env"
    chmod 600 "$DIR/.env"
    date -u +%FT%TZ > "$DIR/criado"
  fi
fi
# the reseller's Meta app (WhatsApp oficial em um clique), on creation and on every run (the owner may have set it after)
sync_reseller_meta "$SLUG"
# the key of the client's own backups (ESP-019 C3): made once, kept outside the .env of its container, never shown
ensure_backup_key "$SLUG"
env_val() { grep -E "^$1=" "$DIR/.env" | head -1 | cut -d= -f2-; }

# 2) its database and user; the SQL goes by stdin (the password never appears in a process list or a log); nobody else may connect to it
if [ -n "$DB_URL" ] || [ -n "$(tenant_db_url "$SLUG")" ]; then
  [ "$DRY_RUN" = "1" ] && echo "[simulação] banco próprio do cliente fora do servidor ($(url_host "${DB_URL:-$(tenant_db_url "$SLUG")}"))" || log "banco do cliente fora do servidor: $(tenant_db_kind "$SLUG")"
elif [ "$DRY_RUN" = "1" ]; then
  echo "[simulação] banco $DBN e usuário $DBN no contêiner $DB_CONTAINER; só esse usuário conecta nele"
else
  PASS=$(env_val DB_PASS)
  [[ "$PASS" =~ ^[0-9a-f]+$ ]] || die "a senha do banco do cliente no .env está estranha; confira $DIR/.env"
  log "banco $DBN"
  db_psql <<SQL >/dev/null
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$DBN') THEN CREATE ROLE "$DBN" LOGIN PASSWORD '$PASS';
  ELSE ALTER ROLE "$DBN" LOGIN PASSWORD '$PASS'; END IF;
END \$\$;
SELECT 'CREATE DATABASE "$DBN" OWNER "$DBN"' WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = '$DBN')\gexec
REVOKE CONNECT ON DATABASE "$DBN" FROM PUBLIC;
GRANT CONNECT ON DATABASE "$DBN" TO "$DBN";
REVOKE CONNECT ON DATABASE postgres FROM PUBLIC;
SQL
  unset PASS
fi

# 3) its container: the same image as the operation, its own volume, limits (the migrations and the first administrator run when it starts)
SHA=$(git -C "$CHAT_ROOT" rev-parse --short HEAD 2>/dev/null || echo "")
if [ "$DRY_RUN" = "1" ]; then
  echo "[simulação] contêiner cliente-$SLUG-api (imagem $TENANT_IMAGE, memória $TENANT_MEM, CPU $TENANT_CPUS, volume cliente-$SLUG-data), migrações e administrador por convite para $masked_email"
else
  printf 'TENANT_SLUG=%s\nTENANT_ENV_FILE=%s\nTENANT_MEM=%s\nTENANT_CPUS=%s\nTENANT_IMAGE=%s\nGIT_SHA=%s\n' "$SLUG" "$DIR/.env" "$TENANT_MEM" "$TENANT_CPUS" "$TENANT_IMAGE" "$SHA" > "$DIR/compose.env"
  chmod 600 "$DIR/compose.env"
  run "contêiner cliente-$SLUG-api" compose_tenant "$SLUG" up -d --no-build
  log "aguardando a API do cliente ficar saudável (migrações na primeira vez: alguns minutos)"
  if ! wait_healthy "cliente-$SLUG-api" 600; then
    docker logs --tail 40 "cliente-$SLUG-api" 2>&1 | grep -viE "password|secret|token|senha" | sed 's/^/  | /' || true
    die "a API do cliente $SLUG não ficou saudável; nada foi publicado no Caddy (rode de novo depois de corrigir)"
  fi
  echo ativo > "$DIR/estado"
fi

# 4) its subdomain (only now: an address never points to an API that is not up)
write_caddy "$SLUG" ativo
run "Caddy recarregado com $HOST (sem derrubar a operação)" caddy_reload

# 5) the reseller panel
write_panel_entry "$SLUG" "$PLAN" ativo "$(cat "$DIR/criado" 2>/dev/null || date -u +%FT%TZ)" "$( [ "$DRY_RUN" = "1" ] || env_val RESELLER_METRICS_TOKEN)"

if [ "$DRY_RUN" = "1" ]; then
  echo "Fim da simulação: nada foi criado nem alterado."
else
  log "PRONTO: cliente $SLUG em https://$HOST (telas em $APP_URL). O convite do administrador foi para $masked_email; sem e-mail configurado, gere o link com:"
  log "  docker exec cliente-$SLUG-api node scripts/admin-invite-link.js <e-mail>"
fi
