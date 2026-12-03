#!/usr/bin/env bash
# Tenta baixar do GitHub a imagem da API já montada para um commit (workflow "Montar a imagem da API") e a marca como chat-academico-api:vps.
#   pull-image.sh <commit completo>
# Sai com 0 só quando a imagem foi baixada E conferida (commit e arquitetura). Qualquer outra coisa sai com 1 e escreve UMA linha dizendo o motivo:
# quem chama (update.sh) então monta a imagem aqui no servidor, como sempre. Nunca derruba nada: só mexe na etiqueta chat-academico-api:vps no fim.
# Configuração (todas opcionais), no ambiente ou em deploy/vps/.imagem.env (chmod 600; NÃO é o .env da API, que entra no contêiner exposto à internet):
#   IMAGE_PULL=off     desliga: sempre monta no servidor
#   IMAGE_REPO=...     nome da imagem sem a etiqueta (padrão: ghcr.io/<dono>/<repositório>-api, tirado do remote origin)
#   GHCR_TOKEN=...     token de leitura (read:packages) só se o pacote for privado; entra por stdin no docker login, nunca na linha de comando
#   GHCR_USER=...      usuário do login (padrão: o dono do repositório)
#   PULL_TIMEOUT=300   segundos para baixar antes de desistir
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
SHA=${1:-}
say() { echo "$(date '+%F %T') imagem pronta: $*"; }
no() { say "não usada ($1); montando no servidor"; exit 1; }

printf '%s' "$SHA" | grep -Eq '^[0-9a-f]{40}$' || no "commit inválido"

CONF="$HERE/.imagem.env"
# lê só a chave pedida (nunca "source": o arquivo não executa nada); o ambiente tem prioridade
conf_of() { local v; v=$(printenv "$1" 2>/dev/null || true); if [ -z "$v" ] && [ -f "$CONF" ]; then v=$(grep -E "^$1=" "$CONF" | head -1 | cut -d= -f2- | tr -d '"\r' || true); fi; printf '%s' "$v"; }

[ "$(conf_of IMAGE_PULL)" != "off" ] || no "desligada por IMAGE_PULL=off"

REPO_IMG=$(conf_of IMAGE_REPO)
OWNER=""
if [ -z "$REPO_IMG" ]; then
  # origin pode trazer o token da execução (https://x-access-token:TOKEN@github.com/dono/repo.git): tira tudo antes do @ e usa só dono/repo
  SLUG=$(git -C "$HERE" remote get-url origin 2>/dev/null | sed -E 's#^(https?://)?([^@/]*@)?github\.com[:/]##; s#\.git$##') || SLUG=""
  printf '%s' "$SLUG" | grep -Eq '^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$' || no "não achei o dono/repositório no origin"
  OWNER=${SLUG%%/*}
  REPO_IMG="ghcr.io/$(printf '%s' "$SLUG" | tr 'A-Z' 'a-z')-api"
fi
REF="$REPO_IMG:$SHA"

TOKEN=$(conf_of GHCR_TOKEN)
LOGGED=0
if [ -n "$TOKEN" ]; then
  USER_=$(conf_of GHCR_USER); USER_=${USER_:-${OWNER:-x-access-token}}
  if printf '%s' "$TOKEN" | docker login ghcr.io -u "$USER_" --password-stdin >/dev/null 2>&1; then LOGGED=1; else say "login no GHCR falhou; tentando sem login"; fi
fi
TOKEN=""
logout() { if [ "$LOGGED" = "1" ]; then docker logout ghcr.io >/dev/null 2>&1 || true; fi; return 0; }

TMO=$(conf_of PULL_TIMEOUT); case "$TMO" in ''|*[!0-9]*) TMO=300;; esac
if ! timeout "$TMO" docker pull -q "$REF" >/dev/null 2>&1; then
  logout; no "não consegui baixar $REF: pacote privado sem token, sem rede, imagem ainda não montada, ou passou de ${TMO}s"
fi
logout

# conferência: precisa ser o commit pedido e a arquitetura deste servidor
INFO=$(docker image inspect -f '{{.Architecture}}|{{index .Config.Labels "org.opencontainers.image.revision"}}' "$REF" 2>/dev/null) || no "não consegui inspecionar a imagem baixada"
ARCH=${INFO%%|*}; REV=${INFO#*|}
case "$(uname -m)" in x86_64) WANT_ARCH=amd64;; aarch64|arm64) WANT_ARCH=arm64;; *) WANT_ARCH=$(uname -m);; esac
[ "$ARCH" = "$WANT_ARCH" ] || no "arquitetura da imagem ($ARCH) diferente da do servidor ($WANT_ARCH)"
[ "$REV" = "$SHA" ] || no "a imagem baixada não é do commit ${SHA:0:7}"

docker tag "$REF" chat-academico-api:vps || no "não consegui marcar a imagem"
say "usando a imagem baixada do GitHub (${SHA:0:7})"
exit 0
