#!/usr/bin/env bash
# Suspends a client (ESP-017): its address answers "Ambiente suspenso" and its API container stops. NOTHING is deleted: the database, the files,
# the WhatsApp sessions and the secrets stay; reativar-cliente.sh brings it back as it was. (Deleting a client is not done by these scripts.)
#   deploy/tenants/suspender-cliente.sh <cliente> [--dry-run]
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib.sh"
SLUG=""
for a in "$@"; do case "$a" in --dry-run) DRY_RUN=1 ;; -*) die "opção desconhecida: $a" ;; *) SLUG=$a ;; esac; done
need_slug "$SLUG"; load_config
tenant_exists "$SLUG" || die "o cliente $SLUG não existe"
[ "$(tenant_state "$SLUG")" = "suspenso" ] && { log "o cliente $SLUG já está suspenso"; exit 0; }
write_caddy "$SLUG" suspenso
run "Caddy: $SLUG.$BASE_DOMAIN responde 'suspenso'" caddy_reload
run "contêiner cliente-$SLUG-api parado (dados mantidos)" compose_tenant "$SLUG" stop
[ "$DRY_RUN" = "1" ] || echo suspenso > "$(tenant_dir "$SLUG")/estado"
set_panel_state "$SLUG" suspenso
[ "$DRY_RUN" = "1" ] && echo "Fim da simulação: nada foi alterado." || log "cliente $SLUG suspenso"
