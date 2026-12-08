#!/usr/bin/env bash
# Brings a suspended client back (ESP-017): its API starts again (same database, files and WhatsApp sessions) and, once healthy, its address works again.
#   deploy/tenants/reativar-cliente.sh <cliente> [--dry-run]
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib.sh"
SLUG=""
for a in "$@"; do case "$a" in --dry-run) DRY_RUN=1 ;; -*) die "opção desconhecida: $a" ;; *) SLUG=$a ;; esac; done
need_slug "$SLUG"; load_config
tenant_exists "$SLUG" || die "o cliente $SLUG não existe"
sync_reseller_meta "$SLUG"
run "contêiner cliente-$SLUG-api no ar" compose_tenant "$SLUG" up -d --no-build
if [ "$DRY_RUN" != "1" ]; then
  wait_healthy "cliente-$SLUG-api" 600 || die "a API do cliente $SLUG não ficou saudável; o endereço continua 'suspenso'"
  echo ativo > "$(tenant_dir "$SLUG")/estado"
fi
write_caddy "$SLUG" ativo
run "Caddy: $SLUG.$BASE_DOMAIN de volta" caddy_reload
set_panel_state "$SLUG" ativo
[ "$DRY_RUN" = "1" ] && echo "Fim da simulação: nada foi alterado." || log "cliente $SLUG reativado"
