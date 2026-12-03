#!/usr/bin/env bash
# ESP-019 parte C: the files of /data out of the server between the nightly backups (backup.sh), so that losing the server costs at most an hour
# of attachments and no QR Code read again:
#   copia-horaria.sh             attachments (/data/public) of the operation and of each client, plus the sessions waiting; cron every hour
#   copia-horaria.sh --sessoes   only the sessions waiting: the API marks a number in /data/copias-sessao/<id> when its WhatsApp Web is ready
#                                (after a QR Code is read); cron every 5 minutes, no ping (the hourly run retries what is left and fails loudly)
#   copia-horaria.sh --testar [--ambiente operacao|<cliente>]   restores a sample (attachments and one session) into a temporary folder and
#                                compares the hashes; one environment a week, in turn (called by verify-backup.sh)
# OFF while HEALTHCHECK_URL_FILES is empty in deploy/vps/.env: the operation of today does not change. On, it needs BACKUP_RCLONE_REMOTE and
# BACKUP_PASSPHRASE (never a copy without encryption) and pings HEALTHCHECK_URL_FILES (start, success, "/fail").
# How: `rclone copy` (never sync: nothing is deleted at the destination) through an rclone "crypt" remote defined only in this process's
# environment (names and contents encrypted; the key goes by stdin to `rclone obscure`, never in an argument). Destination:
#   <BACKUP_RCLONE_REMOTE>/operacao/{anexos,sessoes}   with BACKUP_PASSPHRASE (names encrypted too: not even the number id shows)
#   <BACKUP_RCLONE_REMOTE>/clientes/<cliente>/{anexos,sessoes}   with the client's own key (<cliente>/backup.env, deploy/tenants/lib.sh)
# /data is written by the API (exposed to the internet): links are never followed (rclone skips them; a folder swapped for a link is refused).
set -uo pipefail
umask 077
CHAT_ROOT=${CHAT_ROOT:-/opt/chat-academico}
. "$CHAT_ROOT/deploy/tenants/lib.sh"
set +e
VPS_ENV="$CHAT_ROOT/deploy/vps/.env"
env_of() { grep -E "^$1=" "$VPS_ENV" 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"'; }

MODE=copiar; ONLY=""
while [ $# -gt 0 ]; do
  case "$1" in
    --sessoes) MODE=sessoes ;;
    --testar) MODE=testar ;;
    --ambiente) shift; ONLY=${1:-} ;;
    *) echo "uso: copia-horaria.sh [--sessoes | --testar [--ambiente operacao|<cliente>]]" >&2; exit 2 ;;
  esac
  shift
done

PING=$(env_of HEALTHCHECK_URL_FILES)
[ -n "$PING" ] || exit 0
REMOTE=$(env_of BACKUP_RCLONE_REMOTE); OPS_KEY=$(env_of BACKUP_PASSPHRASE); RECOVERY_PUB=$(env_of BACKUP_RECOVERY_PUBKEY)
ping_monitor() { [ "$MODE" = copiar ] && curl -fsS -m 10 --retry 2 "$PING$1" >/dev/null 2>&1; return 0; }
fail_now() { echo "$(date '+%F %T') ERRO: $*" >&2; ping_monitor "/fail"; exit 1; }
ping_monitor "/start"
[ -n "$REMOTE" ] || fail_now "HEALTHCHECK_URL_FILES ligado sem BACKUP_RCLONE_REMOTE: não há para onde copiar"
[ -n "$OPS_KEY" ] || fail_now "HEALTHCHECK_URL_FILES ligado sem BACKUP_PASSPHRASE: a cópia sairia sem criptografia"
command -v rclone >/dev/null 2>&1 || fail_now "o rclone não está instalado"

# one run at a time (the 5-minute one gives way to the hourly one)
LOCK=${COPIA_LOCK:-/opt/backups/.copia-horaria.lock}
mkdir -p "$(dirname "$LOCK")" 2>/dev/null
# (the braces keep "2>/dev/null" to this line: a bare "exec ... 2>/dev/null" would silence every error of the script from here on)
{ exec 8>"$LOCK"; } 2>/dev/null || fail_now "não foi possível abrir o bloqueio $LOCK"
if [ "$MODE" = sessoes ]; then flock -n 8 || exit 0; else flock -w 1200 8 || fail_now "outra cópia segurou o bloqueio por 20 minutos"; fi

EXCLUDES=(--exclude '**/Cache/**' --exclude '**/Code Cache/**' --exclude '**/GPUCache/**' --exclude '**/Service Worker/CacheStorage/**' --exclude '**/Crashpad/**')
# rclone through an encrypted remote of this process only: crypt <destination> <key> <rclone args...> (the remote is called CIFRA:)
crypt() {
  local dest=$1 key=$2 ob; shift 2
  ob=$(printf '%s' "$key" | rclone obscure -) || return 1
  RCLONE_CONFIG_CIFRA_TYPE=crypt RCLONE_CONFIG_CIFRA_REMOTE="$dest" RCLONE_CONFIG_CIFRA_PASSWORD="$ob" rclone "$@"
}
# the physical path of <base>/<name>, only when it is a real folder there (not a link put in its place)
real_dir() {
  local base=$1 name=$2 rb
  rb=$(cd -P "$base" 2>/dev/null && pwd) || return 1
  ( cd -P "$base/$name" 2>/dev/null && [ "$(pwd -P)" = "$rb/$name" ] && pwd -P )
}
volume_dir() { docker volume inspect -f '{{.Mountpoint}}' "$1" 2>/dev/null; }

# the environments: "<name>|<volume>|<destination>" (the key is looked up by name, never listed)
environments() {
  echo "operacao|chat-academico-data|$REMOTE/operacao"
  if [ -f "$TENANTS_ROOT/config.env" ]; then
    for s in $(all_tenants); do echo "$s|cliente-$s-data|$REMOTE/clientes/$s"; done
  fi
}
key_of() {
  if [ "$1" = operacao ]; then printf '%s' "$OPS_KEY"; return; fi
  ensure_backup_key "$1" >/dev/null || return 1
  backup_key_of "$1"
}

copy_attachments() {
  local name=$1 data=$2 dest=$3 key=$4 src
  [ -e "$data/public" ] || return 0
  src=$(real_dir "$data" public) || { log "ERRO: $name: /data/public não é uma pasta (link?): recusado" >&2; return 1; }
  crypt "$dest/anexos" "$key" copy "$src" CIFRA: --skip-links --quiet || { log "ERRO: $name: a cópia dos anexos falhou" >&2; return 1; }
  log "$name: anexos copiados"
}

copy_sessions() {
  local name=$1 data=$2 dest=$3 key=$4 marks auth id sdir failed=0
  [ -e "$data/copias-sessao" ] || return 0
  marks=$(real_dir "$data" copias-sessao) || { log "ERRO: $name: /data/copias-sessao não é uma pasta (link?): recusado" >&2; return 1; }
  for id in $(cd "$marks" 2>/dev/null && ls -1 | grep -E '^[0-9]{1,9}$'); do
    auth=$(real_dir "$data" wwebjs) && sdir=$(real_dir "$auth" "session-bd_$id")
    if [ -z "${sdir:-}" ] || [ -z "${auth:-}" ]; then log "ERRO: $name: a sessão do número $id não é uma pasta (link?): recusada" >&2; failed=1; sdir=""; continue; fi
    if crypt "$dest/sessoes" "$key" copy "$sdir" "CIFRA:session-bd_$id" --skip-links --quiet "${EXCLUDES[@]}"; then
      ( cd "$marks" && rm -f "./$id" )
      log "$name: sessão do número $id copiada"
    else
      log "ERRO: $name: a cópia da sessão do número $id falhou (fica para a próxima rodada)" >&2; failed=1
    fi
    sdir=""
  done
  return $failed
}

hash_of() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi; }
# restore test of one environment: up to 20 attachments and the files of one session, older than 2 hours (already copied), restored from the
# destination into a temporary folder and compared by hash. The encryption is authenticated: a damaged copy does not come back at all.
test_restore() {
  local name=$1 data=$2 dest=$3 key=$4 tmp n=0 bad=0 src auth sdir rel
  tmp=$(mktemp -d); trap 'rm -rf "$tmp"' RETURN
  check_part() { # <source folder> <remote folder> <path inside the encrypted remote> <list>
    local from=$1 root=$2 inner=$3 list=$4 sub="$2/$3"
    [ -s "$list" ] || return 0
    crypt "$dest/$root" "$key" copy "CIFRA:$inner" "$tmp/$sub" --files-from "$list" --quiet 2>>"$tmp/erros" || true
    while IFS= read -r rel; do
      n=$((n + 1))
      if [ ! -f "$tmp/$sub/$rel" ]; then echo "ERRO: $name: $sub/$rel não voltou do destino" >&2; bad=1
      elif [ "$(hash_of "$from/$rel")" != "$(hash_of "$tmp/$sub/$rel")" ]; then echo "ERRO: $name: $sub/$rel não confere (hash)" >&2; bad=1; fi
    done < "$list"
  }
  if src=$(real_dir "$data" public); then
    (cd "$src" && find . -type f -mmin +120 ! -type l | sed 's|^\./||' | sort | awk 'NR % 7 == 1 || NR <= 3' | head -20) > "$tmp/anexos.lista"
    check_part "$src" anexos "" "$tmp/anexos.lista"
  fi
  if auth=$(real_dir "$data" wwebjs); then
    for sdir in $(cd "$auth" && ls -1d session-bd_* 2>/dev/null | head -1); do
      sdir=$(real_dir "$auth" "$sdir") || continue
      (cd "$sdir" && find . -type f -mmin +120 ! -path '*/Cache/*' ! -path '*/Code Cache/*' ! -path '*/GPUCache/*' | sed 's|^\./||' | sort | head -20) > "$tmp/sessao.lista"
      check_part "$sdir" sessoes "$(basename "$sdir")" "$tmp/sessao.lista"
    done
  fi
  if [ "$bad" = 0 ]; then log "$name: restauração testada, $n arquivos conferidos"; return 0; fi
  return 1
}

FAILED=0
ENVS=$(environments)
if [ "$MODE" = testar ]; then
  # one environment a week, in turn (or the one asked)
  if [ -n "$ONLY" ]; then line=$(echo "$ENVS" | awk -F'|' -v o="$ONLY" '$1 == o' | head -1)
  else count=$(echo "$ENVS" | grep -c .); line=$(echo "$ENVS" | sed -n "$(( (10#$(date +%V) % count) + 1 ))p"); fi
  [ -n "$line" ] || { echo "ERRO: ambiente $ONLY não encontrado" >&2; exit 1; }
  IFS='|' read -r name vol dest <<< "$line"
  data=$(volume_dir "$vol") || { echo "ERRO: $name: volume $vol não encontrado" >&2; exit 1; }
  test_restore "$name" "$data" "$dest" "$(key_of "$name")"
  exit $?
fi

while IFS='|' read -r name vol dest; do
  [ -n "$name" ] || continue
  data=$(volume_dir "$vol") || { [ "$name" = operacao ] && { log "ERRO: volume $vol não encontrado" >&2; FAILED=1; }; continue; }
  key=$(key_of "$name"); [ -n "$key" ] || { log "ERRO: $name: sem senha de backup" >&2; FAILED=1; continue; }
  # a client's key goes out too (for the owner's recovery key only): without it, the copies below could not be opened after losing the server
  if [ "$name" != operacao ]; then escrow_backup_key "$name" "$REMOTE" "$RECOVERY_PUB" || FAILED=1; fi
  if [ "$MODE" = copiar ]; then copy_attachments "$name" "$data" "$dest" "$key" || FAILED=1; fi
  copy_sessions "$name" "$data" "$dest" "$key" || FAILED=1
done <<< "$ENVS"

if [ "$FAILED" = 0 ]; then ping_monitor ""; exit 0; fi
ping_monitor "/fail"
exit 1
