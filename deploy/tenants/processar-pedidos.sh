#!/usr/bin/env bash
# The buttons of the reseller panel (ESP-017): the API of the operation never runs Docker (it is exposed to the internet and has no access to the
# server); it writes a request in painel/pedidos/ and this script, run by the server's cron every minute, carries it out with the scripts of this
# folder and writes the result next to it (no secret in it). One request at a time; a request is read only once.
#   pedido: {"acao":"criar|suspender|reativar","cliente":"<slug>","email":"...","nome":"...","plano":"basico|completo","por":"<admin>"}
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib.sh"
set +e
Q="$TENANTS_ROOT/painel/pedidos"
[ -d "$Q" ] || exit 0
exec 8>"$TENANTS_ROOT/.pedidos.lock"; flock -n 8 || exit 0
field() { sed -nE "s/.*\"$2\":\"([^\"]*)\".*/\1/p" "$1" | head -1; }
for f in "$Q"/*.json; do
  [ -f "$f" ] || continue
  base=${f%.json}; [ -f "$base.resultado" ] && continue
  acao=$(field "$f" acao); slug=$(field "$f" cliente); email=$(field "$f" email); nome=$(field "$f" nome); plano=$(field "$f" plano)
  out=$(mktemp)
  case "$acao" in
    criar) bash "$HERE/novo-cliente.sh" "$slug" --email "$email" --nome "${nome:-Administrador}" --plano "${plano:-basico}" >"$out" 2>&1 ;;
    suspender) bash "$HERE/suspender-cliente.sh" "$slug" >"$out" 2>&1 ;;
    reativar) bash "$HERE/reativar-cliente.sh" "$slug" >"$out" 2>&1 ;;
    *) echo "ERRO: ação desconhecida" >"$out"; false ;;
  esac
  rc=$?
  # the result keeps the last lines only, without anything that looks like a secret
  msg=$(grep -viE 'password|secret|token|senha|key=' "$out" | tail -3 | tr '\n' ' ' | tr -d '"\\' | cut -c1-400)
  printf '{"ok":%s,"terminadoEm":"%s","mensagem":"%s"}\n' "$([ $rc -eq 0 ] && echo true || echo false)" "$(date -u +%FT%TZ)" "$msg" > "$base.resultado"
  chown "$NODE_UID:$NODE_UID" "$base.resultado" 2>/dev/null; chmod 600 "$base.resultado"
  rm -f "$out"
  log "pedido $(basename "$f"): $acao $slug -> $([ $rc -eq 0 ] && echo ok || echo erro)"
done
exit 0
