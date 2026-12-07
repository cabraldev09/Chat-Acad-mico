#!/usr/bin/env bash
# The buttons of the reseller panel (ESP-017): the API of the operation never runs Docker (it is exposed to the internet and has no access to the
# server); it writes a request in painel/pedidos/ and this script, run by the server's cron every minute, carries it out with the scripts of this
# folder and writes the result next to it (no secret in it). One request at a time; a request is read only once.
#   pedido: {"acao":"criar|suspender|reativar","cliente":"<slug>","email":"...","nome":"...","plano":"basico|completo","por":"<admin>"}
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
OPERATION_API=${OPERATION_API:-chat-academico-api-1}
# The invite of the first administrator of a NEW client (Segurança A-1). A request lives in a folder the API of the operation writes, so
# nothing of it is trusted here: only a client with the mark of root, only the ADMIN_EMAIL of that client, only a link to its own screens.
send_invite() {
  local slug=$1 dir email front link out
  dir="$TENANTS_ROOT/$slug"
  [[ "$slug" =~ ^[a-z][a-z0-9-]{2,29}$ ]] && [ -f "$dir/convite-pendente" ] || return 0
  email=$(grep -E '^ADMIN_EMAIL=' "$dir/.env" | head -1 | cut -d= -f2-)
  front=$(grep -E '^FRONTEND_URL=' "$dir/.env" | head -1 | cut -d= -f2-)
  front=${front%/}
  # one attempt only: the mark goes away now, whatever happens (a mark left behind would be a link waiting to be asked for)
  rm -f "$dir/convite-pendente"
  link=$(docker exec -u node "cliente-$slug-api" node scripts/admin-invite-link.js "$email" 2>/dev/null | grep -E '/redefinir-senha/[a-f0-9]{64}$' | tail -1)
  case "$link" in
    "$front"/redefinir-senha/*) ;;
    *) echo "Convite não enviado: gere o link no servidor (scripts/admin-invite-link.js)"; return 0 ;;
  esac
  if out=$(printf '%s\n%s\n%s\n%s\n' "$email" "$slug" "$link" "$front" | docker exec -i -u node "$OPERATION_API" node scripts/enviar-convite-cliente.js 2>/dev/null); then
    echo "$out" | tail -1
  else
    # the panel refuses a new "criar" for a client that exists: the way left is the link made on the server
    echo "Convite não enviado: confira o e-mail da operação e gere o link no servidor (scripts/admin-invite-link.js)"
  fi
}
names() { for n in *.json; do if [ -e "$n" ] || [ -L "$n" ]; then echo "$n"; fi; done; }
for name in $(in_panel pedidos names); do
  case "$name" in *[!A-Za-z0-9._-]*) continue ;; esac
  base=${name%.json}
  in_panel pedidos regular "$base.resultado" && continue
  f="$WORK/$name"
  in_panel pedidos mv -f "$MV_NOFOLLOW" "./$name" "$f" || continue
  if ! regular "$f"; then rm -f "$f"; log "pedido $name ignorado: não é um arquivo comum"; continue; fi
  acao=$(field "$f" acao); slug=$(field "$f" cliente); email=$(field "$f" email); nome=$(field "$f" nome); plano=$(field "$f" plano)
  # the request goes back at once: the panel lists it while it runs
  in_panel pedidos mv -f "$MV_NOFOLLOW" "$f" "./$name" || rm -f "$f"
  out=$(mktemp "$WORK/saida.XXXXXX")
  case "$acao" in
    criar) (cd / && bash "$HERE/novo-cliente.sh" "$slug" --email "$email" --nome "${nome:-Administrador}" --plano "${plano:-basico}") >"$out" 2>&1 ;;
    suspender) (cd / && bash "$HERE/suspender-cliente.sh" "$slug") >"$out" 2>&1 ;;
    reativar) (cd / && bash "$HERE/reativar-cliente.sh" "$slug") >"$out" 2>&1 ;;
    *) echo "ERRO: ação desconhecida" >"$out"; false ;;
  esac
  rc=$?
  # a new client has no e-mail yet: the invite of its administrator leaves by the e-mail of the operation. The link goes from one container
  # to the other by pipe, never to a file or a log
  invite=""
  if [ "$acao" = "criar" ] && [ $rc -eq 0 ]; then
    invite=$(send_invite "$slug" | tr -d '"\\' | cut -c1-200)
  fi
  # the result keeps the last lines only, without anything that looks like a secret
  msg=$(grep -viE 'password|secret|token|senha|key=' "$out" | tail -3 | tr '\n' ' ' | tr -d '"\\' | cut -c1-300)
  [ -n "$invite" ] && msg="$invite. $msg"
  res=$(panel_tmp) && printf '{"ok":%s,"terminadoEm":"%s","mensagem":"%s"}\n' "$([ $rc -eq 0 ] && echo true || echo false)" "$(date -u +%FT%TZ)" "$msg" > "$res" && panel_put "$res" pedidos "$base.resultado"
  rm -f "$out"
  log "pedido $name: $acao $slug -> $([ $rc -eq 0 ] && echo ok || echo erro)"
done
exit 0
