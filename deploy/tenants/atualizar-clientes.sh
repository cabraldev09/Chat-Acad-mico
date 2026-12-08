#!/usr/bin/env bash
# Puts every active client on the image of the operation (ESP-017), ONE AT A TIME, after the operation itself was updated (deploy/vps/update.sh).
# For each client: a database backup first when the version brings a migration (MIGRACAO=1), then its container is recreated with the new image
# and must become healthy. If one does not, it goes back to what it was running and the round STOPS (the clients not reached yet keep
# running their containers as they were); exit 1. The clients already updated stay updated.
#   deploy/tenants/atualizar-clientes.sh [--dry-run]       (GIT_SHA: the version; NEW_IMAGE: the image, default chat-academico-api:vps)
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib.sh"
for a in "$@"; do case "$a" in --dry-run) DRY_RUN=1 ;; *) die "opção desconhecida: $a" ;; esac; done
load_config
NEW_IMAGE=${NEW_IMAGE:-chat-academico-api:vps}
SHA=${GIT_SHA:-$(git -C "$CHAT_ROOT" rev-parse --short HEAD 2>/dev/null || echo "")}
setv() { # setv <file> <key> <value>
  local f=$1 k=$2 v=$3
  if grep -qE "^$k=" "$f"; then sed -i.bak -E "s|^$k=.*|$k=$v|" "$f" && rm -f "$f.bak"; else echo "$k=$v" >> "$f"; fi
}
COUNT=0
for slug in $(all_tenants); do
  [ "$(tenant_state "$slug")" = "ativo" ] || { log "$slug: suspenso, fica como está"; continue; }
  dir=$(tenant_dir "$slug")
  if [ "${MIGRACAO:-0}" = "1" ]; then
    run "$slug: backup do banco antes da migração" bash "$HERE/backup-cliente.sh" "$slug" --so-banco || die "$slug: sem backup do banco; atualização dos clientes parada"
  fi
  # the reseller's Meta app (config.env) reaches the clients that existed before it was set; the recreated container reads it
  sync_reseller_meta "$slug"
  if [ "$DRY_RUN" = "1" ]; then echo "[simulação] $slug: contêiner recriado com $NEW_IMAGE (versão ${SHA:-?}) e conferido"; COUNT=$((COUNT + 1)); continue; fi
  cp "$dir/compose.env" "$dir/compose.env.anterior"
  setv "$dir/compose.env" TENANT_IMAGE "$NEW_IMAGE"; setv "$dir/compose.env" GIT_SHA "$SHA"
  # keeps what runs now, to go back to it if the new one does not come up
  docker tag "$(docker inspect -f '{{.Image}}' "cliente-$slug-api" 2>/dev/null)" "chat-academico-api:cliente-$slug-anterior" 2>/dev/null || true
  log "$slug: atualizando para ${SHA:-?}"
  compose_tenant "$slug" up -d --no-build --force-recreate || true
  if wait_healthy "cliente-$slug-api" "${UPDATE_WAIT:-600}"; then
    rm -f "$dir/compose.env.anterior"; COUNT=$((COUNT + 1)); log "$slug: pronto"; continue
  fi
  log "ERRO: $slug não ficou saudável com ${SHA:-a versão nova}; voltando ao que rodava e parando a atualização dos clientes"
  mv "$dir/compose.env.anterior" "$dir/compose.env"
  if docker image inspect "chat-academico-api:cliente-$slug-anterior" >/dev/null 2>&1; then setv "$dir/compose.env" TENANT_IMAGE "chat-academico-api:cliente-$slug-anterior"; fi
  compose_tenant "$slug" up -d --no-build --force-recreate || true
  wait_healthy "cliente-$slug-api" 300 && log "$slug: de volta à versão anterior" || log "ERRO: $slug também não voltou; confira: docker logs cliente-$slug-api"
  exit 1
done
log "clientes atualizados: $COUNT"
