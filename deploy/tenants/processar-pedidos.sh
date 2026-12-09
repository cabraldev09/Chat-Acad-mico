#!/usr/bin/env bash
# The buttons of the reseller panel (ESP-017): the API of the operation never runs Docker (it is exposed to the internet and has no access to the
# server); it writes a request in painel/pedidos/ and this script, run by the server's cron every minute, carries it out with the scripts of this
# folder and writes the result next to it (no secret in it). One request at a time; a request is read only once.
#   pedido: {"acao":"criar|suspender|reativar|plano","cliente":"<slug>","email":"...","nome":"...","plano":"basico|completo|captacao|polo|rede|gestao","limites":{...},"por":"<admin>"}
# painel/pedidos/ is the API's (lib.sh, in_panel): this script, as root, reads a request only after moving it (rename) into a folder of its own,
# skips one that is a link, gives it back right after, and writes the result by rename from that folder (a link at its name is replaced).
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
. "$HERE/lib.sh"
set +e
Q="$TENANTS_ROOT/painel/pedidos"
[ -d "$Q" ] || exit 0
exec 8>"$TENANTS_ROOT/.pedidos.lock"; flock -n 8 || exit 0
mkdir -p "$PANEL_STAGE" && chmod 700 "$PANEL_STAGE" || exit 1
WORK=$(mktemp -d "$PANEL_STAGE/pedidos.XXXXXX") || exit 1
trap 'rm -rf "$WORK"' EXIT
field() { sed -nE "s/.*\"$2\":\"([^\"]*)\".*/\1/p" "$1" | head -1; }
regular() { [ -f "$1" ] && [ ! -L "$1" ]; }
names() { for n in *.json; do if [ -e "$n" ] || [ -L "$n" ]; then echo "$n"; fi; done; }
for name in $(in_panel pedidos names); do
  case "$name" in *[!A-Za-z0-9._-]*) continue ;; esac
  base=${name%.json}
  in_panel pedidos regular "$base.resultado" && continue
  f="$WORK/$name"
  in_panel pedidos mv -f "$MV_NOFOLLOW" "./$name" "$f" || continue
  if ! regular "$f"; then rm -f "$f"; log "pedido $name ignorado: não é um arquivo comum"; continue; fi
  acao=$(field "$f" acao); slug=$(field "$f" cliente); email=$(field "$f" email); nome=$(field "$f" nome); plano=$(field "$f" plano)
  # the limits of a change of plan: only a flat object (trocar-plano.sh checks every item)
  limites=$(sed -nE 's/.*"limites":(\{[^{}]*\}).*/\1/p' "$f" | head -1)
  # the request goes back at once: the panel lists it while it runs
  in_panel pedidos mv -f "$MV_NOFOLLOW" "$f" "./$name" || rm -f "$f"
  out=$(mktemp "$WORK/saida.XXXXXX")
  case "$acao" in
    criar) (cd / && bash "$HERE/novo-cliente.sh" "$slug" --email "$email" --nome "${nome:-Administrador}" --plano "${plano:-basico}") >"$out" 2>&1 ;;
    suspender) (cd / && bash "$HERE/suspender-cliente.sh" "$slug") >"$out" 2>&1 ;;
    reativar) (cd / && bash "$HERE/reativar-cliente.sh" "$slug") >"$out" 2>&1 ;;
    plano) (cd / && printf '%s\n' "$limites" | bash "$HERE/trocar-plano.sh" "$slug" "$plano") >"$out" 2>&1 ;;
    *) echo "ERRO: ação desconhecida" >"$out"; false ;;
  esac
  rc=$?
  # the result keeps the last lines only, without anything that looks like a secret
  msg=$(grep -viE 'password|secret|token|senha|key=' "$out" | tail -3 | tr '\n' ' ' | tr -d '"\\' | cut -c1-400)
  res=$(panel_tmp) && printf '{"ok":%s,"terminadoEm":"%s","mensagem":"%s"}\n' "$([ $rc -eq 0 ] && echo true || echo false)" "$(date -u +%FT%TZ)" "$msg" > "$res" && panel_put "$res" pedidos "$base.resultado"
  rm -f "$out"
  log "pedido $name: $acao $slug -> $([ $rc -eq 0 ] && echo ok || echo erro)"
done
exit 0
