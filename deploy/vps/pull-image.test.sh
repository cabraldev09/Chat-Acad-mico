#!/usr/bin/env bash
# Testa deploy/vps/pull-image.sh com um "docker" falso no PATH (nada real é tocado):
#   1. pull ok            -> usa a imagem (etiqueta chat-academico-api:vps) e sai 0
#   2. pull falha         -> sai 1 e NÃO mexe na etiqueta (cai no build local)
#   3. sem token          -> sem login; pull anônimo falha -> sai 1 (cai no build local)
#   4. com token          -> login só por stdin (o token nunca aparece nos argumentos) e logout depois
#   5. commit errado/arquitetura errada na imagem -> sai 1
#   6. IMAGE_PULL=off     -> nem tenta baixar
#   7. demora demais      -> desiste pelo limite (PULL_TIMEOUT)
# Uso: bash deploy/vps/pull-image.test.sh
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/bin" "$T/deploy/vps"
cp "$HERE/pull-image.sh" "$T/deploy/vps/pull-image.sh"
git -C "$T" init -q && git -C "$T" remote add origin "https://x-access-token:SEGREDO-DO-TESTE@github.com/Dono-Teste/Repo-Teste.git"
SHA=0123456789abcdef0123456789abcdef01234567
CALLS="$T/calls.log"

cat > "$T/bin/docker" <<'STUB'
#!/usr/bin/env bash
# docker falso: registra cada chamada (e o stdin do login) e se comporta conforme FAKE_*
echo "docker $*" >> "$CALLS"
case "$1" in
  login) cat > "$CALLS.stdin"; exit "${FAKE_LOGIN_RC:-0}";;
  logout) exit 0;;
  pull) [ -z "${FAKE_PULL_SLEEP:-}" ] || sleep "$FAKE_PULL_SLEEP"; exit "${FAKE_PULL_RC:-0}";;
  image) case "$(uname -m)" in x86_64) a=amd64;; aarch64|arm64) a=arm64;; *) a=$(uname -m);; esac
         echo "${FAKE_ARCH:-$a}|${FAKE_REV-$SHA}"; exit 0;;
  tag) exit 0;;
esac
exit 0
STUB
chmod +x "$T/bin/docker"

fails=0
ok() { echo "ok   - $1"; }
bad() { echo "FALHA - $1"; fails=$((fails+1)); }
run() { : > "$CALLS"; rm -f "$CALLS.stdin"; OUT=$(env -u GHCR_TOKEN -u IMAGE_PULL -u IMAGE_REPO -u PULL_TIMEOUT PATH="$T/bin:$PATH" CALLS="$CALLS" SHA="$SHA" "$@" bash "$T/deploy/vps/pull-image.sh" "${ARG:-$SHA}" 2>&1); RC=$?; }
tagged() { grep -q "^docker tag .* chat-academico-api:vps$" "$CALLS"; }

# 1
rm -f "$T/deploy/vps/.imagem.env"; run env
{ [ $RC -eq 0 ] && tagged && echo "$OUT" | grep -q "usando a imagem baixada"; } && ok "pull ok usa a imagem" || bad "pull ok usa a imagem (rc=$RC: $OUT)"
grep -q "pull -q ghcr.io/dono-teste/repo-teste-api:$SHA" "$CALLS" && ok "nome da imagem em minúsculas, a partir do origin" || bad "nome da imagem"
grep -q "SEGREDO-DO-TESTE" "$CALLS" "$CALLS.stdin" 2>/dev/null && bad "token do origin vazou" || ok "token do origin não aparece nas chamadas"
grep -q "^docker login" "$CALLS" && bad "login sem token" || ok "sem token: nenhum login"

# 2
run env FAKE_PULL_RC=1
{ [ $RC -eq 1 ] && ! tagged && echo "$OUT" | grep -q "montando no servidor"; } && ok "pull falha: cai no build local, sem mexer na etiqueta" || bad "pull falha (rc=$RC: $OUT)"

# 3 (sem token e pacote privado: o pull anônimo é recusado)
run env FAKE_PULL_RC=1
{ [ $RC -eq 1 ] && ! grep -q "^docker login" "$CALLS"; } && ok "sem token: sem login e cai no build local" || bad "sem token"

# 4
printf 'GHCR_TOKEN=tok-de-teste-123\nGHCR_USER=leitor\n' > "$T/deploy/vps/.imagem.env"
run env
{ [ $RC -eq 0 ] && grep -q "^docker login ghcr.io -u leitor --password-stdin$" "$CALLS" && [ "$(cat "$CALLS.stdin")" = "tok-de-teste-123" ] && grep -q "^docker logout ghcr.io" "$CALLS"; } && ok "token entra por stdin e há logout" || bad "login por stdin (rc=$RC: $OUT)"
grep -q "tok-de-teste-123" "$CALLS" && bad "token apareceu nos argumentos" || ok "token nunca nos argumentos"
echo "$OUT" | grep -q "tok-de-teste-123" && bad "token na saída" || ok "token nunca na saída"
run env FAKE_LOGIN_RC=1
{ [ $RC -eq 0 ] && echo "$OUT" | grep -q "login no GHCR falhou"; } && ok "login falho: ainda tenta o pull (pacote público)" || bad "login falho (rc=$RC: $OUT)"

# 5
rm -f "$T/deploy/vps/.imagem.env"
run env FAKE_REV=ffffffffffffffffffffffffffffffffffffffff
{ [ $RC -eq 1 ] && ! tagged && echo "$OUT" | grep -q "não é do commit"; } && ok "commit errado na imagem: não usa" || bad "commit errado (rc=$RC: $OUT)"
run env FAKE_REV=
{ [ $RC -eq 1 ] && ! tagged; } && ok "imagem sem rótulo de commit: não usa" || bad "sem rótulo (rc=$RC: $OUT)"
run env FAKE_ARCH=riscv64
{ [ $RC -eq 1 ] && ! tagged && echo "$OUT" | grep -q "arquitetura"; } && ok "arquitetura errada: não usa" || bad "arquitetura (rc=$RC: $OUT)"

# 6
run env IMAGE_PULL=off
{ [ $RC -eq 1 ] && ! grep -q "^docker pull" "$CALLS"; } && ok "IMAGE_PULL=off não tenta baixar" || bad "IMAGE_PULL=off (rc=$RC: $OUT)"
printf 'IMAGE_PULL=off\n' > "$T/deploy/vps/.imagem.env"
run env
{ [ $RC -eq 1 ] && ! grep -q "^docker pull" "$CALLS"; } && ok "IMAGE_PULL=off no arquivo também desliga" || bad "IMAGE_PULL=off no arquivo"
rm -f "$T/deploy/vps/.imagem.env"

# 7
run env FAKE_PULL_SLEEP=5 PULL_TIMEOUT=1
{ [ $RC -eq 1 ] && ! tagged; } && ok "pull lento: desiste pelo limite" || bad "limite de tempo (rc=$RC: $OUT)"

# 8
ARG=nao-e-sha run env
{ [ $RC -eq 1 ] && ! grep -q "^docker pull" "$CALLS"; } && ok "commit inválido: nem tenta" || bad "commit inválido"

echo
[ $fails -eq 0 ] && { echo "tudo certo"; exit 0; } || { echo "$fails falha(s)"; exit 1; }
