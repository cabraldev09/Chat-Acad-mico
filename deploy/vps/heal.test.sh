#!/usr/bin/env bash
# Teste do vigia (heal.sh) com um docker e um df falsos: API sem saúde duas rodadas seguidas é reiniciada; disco cheio avisa o monitor.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/app/deploy/vps" "$T/bin" "$T/state"
cp "$HERE/heal.sh" "$T/app/deploy/vps/heal.sh"
echo "HEALTHCHECK_URL_HOST=http://monitor" > "$T/app/deploy/vps/.env"
cat > "$T/bin/docker" <<'D'
#!/usr/bin/env bash
if [ "$1" = inspect ]; then
  name="${@: -1}"
  if [ "$name" = chat-academico-api-1 ]; then cat "$FAKE_DIR/api-status"; else echo none; fi
  exit 0
fi
if [ "$1" = restart ]; then echo "${@: -1}" >> "$FAKE_DIR/restarts"; exit 0; fi
exit 0
D
cat > "$T/bin/df" <<'D'
#!/usr/bin/env bash
echo "Filesystem 1024-blocks Used Available Capacity Mounted"
echo "/dev/sda 100 $(cat "$FAKE_DIR/disk") 1 $(cat "$FAKE_DIR/disk")% /"
D
cat > "$T/bin/curl" <<'D'
#!/usr/bin/env bash
echo "${@: -1}" >> "$FAKE_DIR/pings"
D
chmod +x "$T/bin/"*
export PATH="$T/bin:$PATH" FAKE_DIR="$T" APP_DIR="$T/app" HEAL_STATE="$T/state" UPDATE_LOCK="$T/lock"
run() { bash "$T/app/deploy/vps/heal.sh" > /dev/null; }
fail() { echo "FALHOU: $1"; exit 1; }

echo healthy > "$T/api-status"; echo 40 > "$T/disk"
run
[ ! -f "$T/restarts" ] || fail "API saudável foi reiniciada"
[ "$(tail -1 "$T/pings")" = "http://monitor" ] || fail "rodada boa deveria mandar ping de sucesso"

echo unhealthy > "$T/api-status"
run
[ ! -f "$T/restarts" ] || fail "reiniciou na primeira rodada sem saúde"
run
[ "$(cat "$T/restarts")" = "chat-academico-api-1" ] || fail "não reiniciou depois de duas rodadas sem saúde"
[ "$(tail -1 "$T/pings")" = "http://monitor/fail" ] || fail "o reinício deveria avisar o monitor"

echo healthy > "$T/api-status"; rm -f "$T/restarts"
exec 9>"$T/lock"; flock -n 9
echo unhealthy > "$T/api-status"; run; run
[ ! -f "$T/restarts" ] || fail "reiniciou durante uma atualização"
flock -u 9

echo healthy > "$T/api-status"; echo 91 > "$T/disk"
run
[ "$(tail -1 "$T/pings")" = "http://monitor/fail" ] || fail "disco cheio deveria avisar o monitor"
echo "heal.sh: todos os casos passaram"
