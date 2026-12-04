#!/usr/bin/env bash
# Vigia do servidor. Roda a cada 5 minutos pelo cron (update.sh instala a linha).
#   1. API travada: o Docker NÃO reinicia um contêiner "unhealthy" sozinho (o restart só vale quando o processo morre). Duas rodadas
#      seguidas sem saúde (10 minutos) e fora de uma atualização: reinicia o contêiner e avisa no log e no monitor.
#   2. Disco: acima de DISK_ALERT_PCT (padrão 85%) avisa o monitor como falha; o disco cheio corrompe as sessões do WhatsApp e para os backups.
# Opcional no .env: HEALTHCHECK_URL_HOST (um check do healthchecks.io ou outro monitor de "ping", a cada 5 minutos).
set -uo pipefail
cd "${APP_DIR:-/opt/chat-academico}/deploy/vps"

env_of() { grep -E "^$1=" .env 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"'; }
PING=$(env_of HEALTHCHECK_URL_HOST)
LIMIT=$(env_of DISK_ALERT_PCT); LIMIT=${LIMIT:-85}
STATE=${HEAL_STATE:-/var/lib/chat-academico-heal}
mkdir -p "$STATE"
log() { echo "$(date '+%F %T') $*"; }
ping_monitor() { [ -n "$PING" ] && curl -fsS -m 10 --retry 2 "$PING$1" >/dev/null 2>&1 || true; }

PROBLEM=""

# 1) disk (the volume of Docker and the backups live on /)
USED=$(df -P "${DISK_PATH:-/}" | awk 'NR==2 {gsub("%", "", $5); print $5}')
if [ -n "$USED" ] && [ "$USED" -ge "$LIMIT" ]; then
  log "AVISO: disco em ${USED}% (limite ${LIMIT}%). Confira /opt/backups e as imagens antigas (docker system df)."
  PROBLEM="disco ${USED}%"
fi

# 2) API container: only outside an update (update.sh holds this lock while it swaps versions)
exec 9>"${UPDATE_LOCK:-/var/lock/chat-academico-update.lock}"
if flock -n 9; then
  for name in chat-academico-api-1 chat-academico-whatsapp-1; do
    STATUS=$(docker inspect -f '{{.State.Health.Status}}' "$name" 2>/dev/null || echo "none")
    COUNT_FILE="$STATE/$name.unhealthy"
    if [ "$STATUS" = "unhealthy" ]; then
      COUNT=$(( $(cat "$COUNT_FILE" 2>/dev/null || echo 0) + 1 ))
      echo "$COUNT" > "$COUNT_FILE"
      if [ "$COUNT" -ge 2 ]; then
        log "ERRO: $name sem saúde há $COUNT rodadas: reiniciando"
        # stop with the grace time (the WhatsApp browsers close first), then start again
        docker restart -t 60 "$name" >/dev/null 2>&1 || log "ERRO: não foi possível reiniciar $name"
        echo 0 > "$COUNT_FILE"
        PROBLEM="${PROBLEM:+$PROBLEM; }$name reiniciado"
      fi
    else
      rm -f "$COUNT_FILE"
    fi
  done
  flock -u 9
fi

if [ -n "$PROBLEM" ]; then ping_monitor "/fail"; else ping_monitor ""; fi
exit 0
