#!/usr/bin/env bash
# Atualiza o sistema quando há commit novo no GitHub. Roda a cada 5 minutos pelo cron (ou à mão).
#   ./update.sh            só na janela tranquila (22h às 6h em Porto Velho)
#   ./update.sh --force    agora, mesmo sem commit novo
# O que protege a atualização:
#   1. se o commit novo traz migração de banco, tira um backup do banco antes (BACKUP_ONLY=db);
#   2. a imagem anterior fica guardada (chat-academico-api:prev);
#      a imagem do commit é baixada do GitHub quando existe (pull-image.sh); se não, é montada aqui como sempre;
#   3. depois de subir, espera a API ficar saudável; se não ficar, VOLTA sozinho para a versão anterior e avisa (exit 1).
set -euo pipefail
cd /opt/chat-academico
exec 9>/var/lock/chat-academico-update.lock
# the automatic run (cron) just leaves when another update is running; a forced one (deploy by GitHub) WAITS its turn and never reports "ok" without having updated
if [ "${1:-}" = "--force" ]; then
  flock -w 900 9 || { echo "ERRO: outra atualização segurou o bloqueio por mais de 15 minutos"; exit 1; }
else
  flock -n 9 || exit 0
fi

# the database copy of EVERY hour (the messages of the system live there): a night copy alone can lose a whole day. The cron line is kept by this script, so the
# servers already installed get it on the next update too.
HOURLY=/etc/cron.d/chat-academico-backup-hora
HOURLY_LINE='17 * * * * root BACKUP_ONLY=db /opt/chat-academico/deploy/vps/backup.sh >> /var/log/chat-academico-backup.log 2>&1'
if [ ! -f "$HOURLY" ] || [ "$(cat "$HOURLY")" != "$HOURLY_LINE" ]; then echo "$HOURLY_LINE" > "$HOURLY"; chmod 644 "$HOURLY"; fi
# the watcher of the server every 5 minutes (deploy/vps/heal.sh): restarts a stuck API and warns about a full disk
HEAL=/etc/cron.d/chat-academico-vigia
HEAL_LINE='*/5 * * * * root /opt/chat-academico/deploy/vps/heal.sh >> /var/log/chat-academico-heal.log 2>&1'
if [ ! -f "$HEAL" ] || [ "$(cat "$HEAL")" != "$HEAL_LINE" ]; then echo "$HEAL_LINE" > "$HEAL"; chmod 644 "$HEAL"; fi

# Updating restarts the API for about a minute, so the automatic update waits for the quiet hours (22h to 6h in
# Porto Velho). "update.sh --force" updates right away.
if [ "${1:-}" != "--force" ]; then
  HOUR=$(TZ=America/Porto_Velho date +%H)
  if [ "$HOUR" -ge 6 ] && [ "$HOUR" -lt 22 ]; then exit 0; fi
fi

git fetch -q origin main
LOCAL=$(git rev-parse HEAD)
REMOTE=$(git rev-parse origin/main)
if [ "$LOCAL" = "$REMOTE" ] && [ "${1:-}" != "--force" ]; then exit 0; fi
# a commit that failed once is not tried again by itself every 5 minutes (a new commit, or --force, tries again)
if [ "${1:-}" != "--force" ] && [ -f .failed-commit ] && [ "$(cat .failed-commit)" = "$REMOTE" ]; then exit 0; fi

log() { echo "$(date '+%F %T') $*"; }
# GitHub's deploy asks for "this commit": when the version in the air already is it (the cron got there first), nothing is restarted
if [ "${WANT_SHA:-}" != "" ] && [ "$(docker exec chat-academico-api-1 printenv GIT_SHA 2>/dev/null | cut -c1-7)" = "${WANT_SHA:0:7}" ] && [ "$(docker inspect -f '{{.State.Health.Status}}' chat-academico-api-1 2>/dev/null)" = "healthy" ]; then
  log "a versão ${WANT_SHA:0:7} já está no ar e saudável: nada a fazer"
  exit 0
fi
# Run the target revision's check gate in the existing Node container.
# A sick API container (no free processes: "pthread_create", "Cannot fork") used to abort or hang here while holding the lock, so every
# later update gave up after 15 minutes. Now the check has a time limit, and when the container cannot run it, a throwaway container of
# the same image runs it instead (a refusal of the check itself, exit 1, still stops the update). The new container has no GIT_SHA of the API: the
# version in production is the checkout (LOCAL), which goes back to it whenever an update fails, so it is passed as PUBLISHED_SHA (publication lock).
CHECK=$(git show "$REMOTE:deploy/vps/check-ci.js")
set +e
# The GitHub token never enters the API container (the one exposed to the internet): the check runs in a throwaway container of the same image,
# and the token goes by name (-e GH_TOKEN, taken from this environment), never written on a command line. Only when that container cannot
# run (no image yet) the API container is used, as before.
export GH_TOKEN="${GH_TOKEN:-}"
printf '%s\n' "$CHECK" | timeout 120 docker run --rm -i -e GH_TOKEN -e PUBLISHED_SHA="${LOCAL:0:7}" --entrypoint node chat-academico-api:vps - "$REMOTE"
rc=$?
if [ "$rc" -ne 0 ] && [ "$rc" -ne 1 ]; then
  log "a conferência não rodou num contêiner novo (código $rc): rodando dentro da API"
  printf '%s\n' "$CHECK" | timeout 120 docker compose -f deploy/vps/docker-compose.yml --env-file deploy/vps/.env exec -T -e GH_TOKEN api node - "$REMOTE"
  rc=$?
fi
set -e
[ "$rc" -eq 0 ] || exit "$rc"
log "atualizando ${LOCAL:0:7} -> ${REMOTE:0:7}"

# 1) a migration in the new commit: a fresh dump of the database first (a failure is logged, and the update goes on only when a recent dump exists)
if git diff --name-only "$LOCAL" "$REMOTE" | grep -q 'backend/src/database/migrations/'; then
  log "o commit novo traz migração: backup do banco antes"
  if ! BACKUP_ONLY=db ./deploy/vps/backup.sh; then
    if ! find /opt/backups -name 'banco-*' -mmin -1500 | grep -q .; then
      log "ERRO: sem backup recente do banco; atualização cancelada (rode ./deploy/vps/backup.sh e corrija o erro)"
      exit 1
    fi
    log "AVISO: o backup de agora falhou, mas há um das últimas 24 horas; seguindo"
  fi
fi

# 2) keep what runs now, to go back to it
docker tag chat-academico-api:vps chat-academico-api:prev 2>/dev/null || true

git reset -q --hard origin/main
export GIT_SHA=$(git rev-parse --short HEAD)
# 2b) the image of this commit is built by GitHub ("Montar a imagem da API"): try to download it (deploy/vps/pull-image.sh). ANY failure (no image yet,
# private package without token, no network, timeout, wrong commit or architecture) only logs one line and the image is built here, exactly as before.
USED=build
if [ "${IMAGE_PULL:-}" != "off" ] && ./deploy/vps/pull-image.sh "$REMOTE"; then USED=image; fi
cd deploy/vps
# give up on this commit and keep the version in the air (it was never stopped)
abandon() {
  log "$1"
  echo "$REMOTE" > /opt/chat-academico/.failed-commit
  docker tag chat-academico-api:prev chat-academico-api:vps 2>/dev/null || true
  cd /opt/chat-academico && git reset -q --hard "$LOCAL"
  exit 1
}
if [ "$USED" = build ] && ! docker compose build api; then
  abandon "ERRO: o build do commit ${REMOTE:0:7} falhou; a versão que estava no ar continua"
fi
# 2c) the migrations of the new version run BEFORE the swap, in a container of their own, while the version in the air keeps answering. Before, they
# ran when the new container started, after the old one was already stopped, and the return after 6 minutes could cut one in half.
# A failure here leaves the version in the air untouched.
if [ "${MIGRATE_BEFORE_SWAP:-on}" != "off" ]; then
  log "migrações do banco antes da troca"
  if ! timeout 1800 docker compose run --rm --no-deps -T api sh -c 'node scripts/db-preflight.js && node_modules/.bin/sequelize db:migrate'; then
    abandon "ERRO: as migrações do commit ${REMOTE:0:7} falharam ou passaram de 30 minutos; a versão que estava no ar continua (veja o log acima)"
  fi
fi
if [ "$USED" = image ]; then
  if docker compose up -d --no-build; then
    log "no ar com a imagem baixada do GitHub (${GIT_SHA})"
  else
    log "AVISO: a imagem baixada não subiu; montando no servidor"
    USED=build
  fi
fi
if [ "$USED" = build ] && ! docker compose up -d --build; then
  abandon "ERRO: o commit ${REMOTE:0:7} não subiu; a versão que estava no ar continua"
fi

# 3) healthy, or back to the previous version
for i in $(seq 1 180); do
  STATUS=$(docker inspect -f '{{.State.Health.Status}}' chat-academico-api-1 2>/dev/null || echo "starting")
  if [ "$STATUS" = "healthy" ]; then
    docker image prune -f >/dev/null
    # the cache of the builds made here also fills the disk: what is older than a week goes
    docker builder prune -f --filter until=168h >/dev/null 2>&1 || true
    rm -f /opt/chat-academico/.failed-commit
    log "pronto (${GIT_SHA})"
    exit 0
  fi
  sleep 2
done

log "ERRO: a API não ficou saudável em 6 minutos; voltando para ${LOCAL:0:7}"
echo "$REMOTE" > /opt/chat-academico/.failed-commit
docker logs --tail 30 chat-academico-api-1 2>&1 | sed 's/^/  | /' || true
if docker image inspect chat-academico-api:prev >/dev/null 2>&1; then
  docker tag chat-academico-api:prev chat-academico-api:vps
  cd /opt/chat-academico && git reset -q --hard "$LOCAL"
  export GIT_SHA=$(git rev-parse --short HEAD)
  cd deploy/vps && docker compose up -d --no-build
  log "versão anterior (${GIT_SHA}) no ar; o commit ${REMOTE:0:7} precisa de correção"
else
  log "não há imagem anterior guardada: confira os logs da API"
fi
exit 1
