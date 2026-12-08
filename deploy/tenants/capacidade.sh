#!/usr/bin/env bash
# How much of the server the operation and the clients use (ESP-017): memory and CPU of each container, the total, and an alert when the memory
# of the server passes ALERTA_PCT (80% by default). Runs by cron every 10 minutes (deploy/vps/update.sh keeps the line); exit 2 = alert.
# The alert goes to the log and, when HEALTHCHECK_URL_CAPACITY is set in deploy/vps/.env, to the monitor as a failure.
#   deploy/tenants/capacidade.sh [--json]
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib.sh"
set +e
ALERTA_PCT=${ALERTA_PCT:-80}
JSON=0; [ "${1:-}" = "--json" ] && JSON=1
PING=$(grep -E '^HEALTHCHECK_URL_CAPACITY=' "$CHAT_ROOT/deploy/vps/.env" 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"')
# the containers of the system: the operation (chat-academico-*), the clients (cliente-*) and the clients' database
STATS=$(docker stats --no-stream --format '{{.Name}}\t{{.MemUsage}}\t{{.CPUPerc}}' 2>/dev/null | grep -E '^(chat-academico-|cliente-|chat-clientes-db)')
to_mib() { # "512.3MiB" / "1.2GiB" / "800kB" -> MiB (integer)
  awk -v v="$1" 'BEGIN { n=v+0; u=v; sub(/^[0-9.]+/, "", u);
    if (u ~ /^GiB|^GB/) n*=1024; else if (u ~ /^KiB|^kB/) n/=1024; else if (u ~ /^B$/) n/=1048576;
    printf "%d", n }'
}
TOTAL_MIB=$(awk '/MemTotal/ {printf "%d", $2/1024}' "${MEMINFO_FILE:-/proc/meminfo}" 2>/dev/null)
[ -n "$TOTAL_MIB" ] || TOTAL_MIB=$(( $(sysctl -n hw.memsize 2>/dev/null || echo 0) / 1048576 ))
USED_PCT=$(server_mem_pct)
SUM=0; LINES=""
while IFS=$'\t' read -r name mem cpu; do
  [ -n "$name" ] || continue
  used=$(to_mib "${mem%% / *}"); SUM=$((SUM + used))
  LINES+="$name"$'\t'"$used"$'\t'"$cpu"$'\n'
done <<< "$STATS"
CLIENTS=$(all_tenants | wc -l | tr -d ' ')
# the clients with a database of their own outside the server (mover-para-supabase.sh) do not weigh on chat-clientes-db
OWN_DB=0; for s in $(all_tenants); do [ -n "$(tenant_db_url "$s")" ] && OWN_DB=$((OWN_DB + 1)); done
if [ "$JSON" = "1" ]; then
  printf '{"servidorMiB":%s,"usoServidorPct":%s,"sistemaMiB":%s,"clientes":%s,"clientesBancoProprio":%s,"conteineres":[' "${TOTAL_MIB:-0}" "$USED_PCT" "$SUM" "$CLIENTS" "$OWN_DB"
  printf '%s' "$LINES" | awk -F'\t' 'NF { printf "%s{\"nome\":\"%s\",\"memoriaMiB\":%s,\"cpu\":\"%s\"}", (n++ ? "," : ""), $1, $2, $3 }'
  echo ']}'
else
  printf '%s' "$LINES" | awk -F'\t' 'NF { printf "%-34s %6s MiB  CPU %s\n", $1, $2, $3 }'
  echo "Sistema (operação + $CLIENTS clientes + banco dos clientes): $SUM MiB · servidor: ${TOTAL_MIB:-?} MiB, ${USED_PCT}% em uso"
  echo "Bancos: $((CLIENTS - OWN_DB)) cliente(s) no banco do servidor, $OWN_DB com banco próprio (Supabase)"
fi
if [ "$USED_PCT" -ge "$ALERTA_PCT" ]; then
  log "ALERTA: a memória do servidor está em ${USED_PCT}% (limite ${ALERTA_PCT}%): não crie clientes novos e confira os números por QR Code" >&2
  [ -n "$PING" ] && curl -fsS -m 10 "$PING/fail" >/dev/null 2>&1
  exit 2
fi
[ -n "$PING" ] && curl -fsS -m 10 "$PING" >/dev/null 2>&1
exit 0
