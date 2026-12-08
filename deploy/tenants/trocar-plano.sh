#!/usr/bin/env bash
# Puts a client on another plan (or the same plan with new limits): PLANO / INSTALL_PLAN and PLAN_LIMITS of its .env, its panel line, and a
# quick restart of its API only (about a minute). The limits (the ones the owner saved in "Planos e preços") come by stdin, one line of JSON:
#   echo '{"users":8,"qr":2}' | deploy/tenants/trocar-plano.sh <cliente> <plano> [--dry-run]
#   deploy/tenants/trocar-plano.sh <cliente> <plano> < /dev/null        (no limits: the numbers of the plan itself)
# Only the known numbers are accepted (users, polos, qr, official, aiCredits: whole numbers or null). If the API does not come back healthy,
# the .env goes back and it restarts as it was. A suspended client only has its .env changed (it starts with the new plan when reactivated).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=lib.sh
. "$HERE/lib.sh"

SLUG=""; PLAN=""
for a in "$@"; do case "$a" in --dry-run) DRY_RUN=1 ;; -*) die "opção desconhecida: $a" ;; *) if [ -z "$SLUG" ]; then SLUG=$a; elif [ -z "$PLAN" ]; then PLAN=$a; else die "argumentos demais"; fi ;; esac; done
need_slug "$SLUG"; load_config
tenant_exists "$SLUG" || die "o cliente $SLUG não existe"
case "$PLAN" in basico|completo|captacao|polo|rede|gestao) ;; *) die "plano inválido: use basico, completo, captacao, polo, rede ou gestao" ;; esac

LIMITS=""
if [ ! -t 0 ]; then IFS= read -r LIMITS || true; fi
LIMITS=$(printf '%s' "$LIMITS" | tr -d ' \r\t')
if [ -n "$LIMITS" ] && [ "$LIMITS" != "{}" ]; then
  [[ "$LIMITS" =~ ^\{.*\}$ ]] || die "limites inválidos (JSON com users, polos, qr, official, aiCredits)"
  inner=${LIMITS#\{}; inner=${inner%\}}
  IFS=, read -r -a items <<< "$inner"
  for it in "${items[@]}"; do
    [[ "$it" =~ ^\"(users|polos|qr|official|aiCredits)\":(null|[0-9]{1,8})$ ]] || die "limite inválido: só users, polos, qr, official e aiCredits, com números inteiros ou null"
  done
else
  LIMITS=""
fi
case "$PLAN" in basico|completo) [ -z "$LIMITS" ] || die "os planos básico e completo não têm limites salvos" ;; esac

DIR=$(tenant_dir "$SLUG")
STATE=$(tenant_state "$SLUG")
if [ "$DRY_RUN" = "1" ]; then
  echo "[simulação] $SLUG: plano $PLAN${LIMITS:+ com os limites $LIMITS}; contêiner reiniciado ($STATE)"
  set_panel_plan "$SLUG" "$PLAN"
  echo "Fim da simulação: nada foi alterado."
  exit 0
fi

cp -p "$DIR/.env" "$DIR/.env.antes-plano"
tmp=$(mktemp "$DIR/.env.XXXXXX")
grep -vE '^(PLANO|INSTALL_PLAN|PLAN_LIMITS)=' "$DIR/.env" > "$tmp" || true
case "$PLAN" in
  basico|completo) printf 'PLANO=%s\n' "$PLAN" >> "$tmp" ;;
  *) printf 'INSTALL_PLAN=%s\n' "$PLAN" >> "$tmp"; [ -z "$LIMITS" ] || printf 'PLAN_LIMITS={"%s":%s}\n' "$PLAN" "$LIMITS" >> "$tmp" ;;
esac
chmod 600 "$tmp"; mv -f "$tmp" "$DIR/.env"

if [ "$STATE" = "ativo" ]; then
  log "$SLUG: reiniciando com o plano $PLAN"
  compose_tenant "$SLUG" up -d --no-build --force-recreate
  if ! wait_healthy "cliente-$SLUG-api" "${UPDATE_WAIT:-600}"; then
    log "ERRO: $SLUG não ficou saudável com o plano novo; voltando ao que estava"
    mv -f "$DIR/.env.antes-plano" "$DIR/.env"
    compose_tenant "$SLUG" up -d --no-build --force-recreate || true
    wait_healthy "cliente-$SLUG-api" "${UPDATE_WAIT:-300}" || log "ERRO: $SLUG também não voltou; confira: docker logs cliente-$SLUG-api"
    exit 1
  fi
fi
rm -f "$DIR/.env.antes-plano"
set_panel_plan "$SLUG" "$PLAN"
log "PRONTO: $SLUG no plano $PLAN${LIMITS:+ (limites $LIMITS)}$([ "$STATE" = "ativo" ] || echo "; vale quando for reativado")"
