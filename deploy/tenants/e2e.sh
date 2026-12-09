#!/usr/bin/env bash
# ESP-017, ponta a ponta com Docker de verdade (CI, job "ambientes por cliente"; também roda numa máquina com Docker, nunca no servidor):
#   1. monta a imagem do sistema e sobe a "operação atual" (deploy/vps com o banco local e o Caddy, em operacao.localhost);
#   2. cria dois clientes com novo-cliente.sh (escola-a e escola-b, em *.clientes.localhost, certificado interno do Caddy);
#   3. confere que cada um tem o seu administrador e que ninguém enxerga os dados do outro nem da operação (lead, login, banco);
#   4. o painel do revendedor na operação lista os dois com saúde e números; um pedido de "suspender" é executado pelo servidor;
#   5. --dry-run não cria nada; atualização: a versão nova vai para os 3 ambientes, e uma imagem quebrada para no primeiro cliente e volta;
#   6. backup de um cliente com teste de restauração;
#   6b. move o banco de um cliente para um banco só dele fora do servidor (um PostgreSQL 17 faz o papel do Supabase) e volta ao ar;
#   7. mede a memória e a CPU de cada ambiente, sem e com um número por QR Code esperando a leitura (o Chromium aberto).
# Precisa de root (pastas do painel são do usuário "node" do contêiner) e das portas 80 e 443 livres.
set -Eeuo pipefail
REPO=$(cd "$(dirname "$0")/../.." && pwd)
WORK=${WORK:-$(mktemp -d /tmp/clientes-e2e.XXXX)}
export CHAT_ROOT="$REPO" TENANTS_ROOT="$WORK/clientes" BACKUP_ROOT="$WORK/backups"
OUT="$WORK/saida.log"; : > "$OUT"
PASS=0; FAIL=0
ok() { echo "  ✓ $*"; PASS=$((PASS + 1)); }
bad() { echo "  ✗ $*"; FAIL=$((FAIL + 1)); }
check() { local name=$1; shift; if "$@"; then ok "$name"; else bad "$name"; fi; }
step() { echo; echo "== $*"; }
# the scripts run with their output kept, to check that no secret is ever printed
sh_() { bash "$@" 2>&1 | tee -a "$OUT"; return "${PIPESTATUS[0]}"; }
curl_() { local host=$1; shift; curl -sk --max-time 20 --resolve "$host:443:127.0.0.1" "$@"; }
jsonf() { node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{const o=JSON.parse(d);const v=($1);process.stdout.write(v===undefined?'':String(v))}catch(e){}})"; }
login() { curl_ "$1" -X POST "https://$1/auth/login" -H 'Content-Type: application/json' -d "{\"email\":\"$2\",\"password\":\"$3\"}" | jsonf 'o.token'; }
OPS_PASS=$(openssl rand -hex 12); CLI_PASS=$(openssl rand -hex 12)

cleanup() {
  [ "${KEEP:-0}" = "1" ] && return
  for c in escola-a escola-b; do docker compose -p "cliente-$c" -f "$REPO/deploy/tenants/docker-compose.cliente.yml" --env-file "$TENANTS_ROOT/$c/compose.env" down -v >/dev/null 2>&1 || true; done
  docker compose -p chat-clientes-db -f "$REPO/deploy/tenants/docker-compose.db.yml" --env-file "$TENANTS_ROOT/.db.env" down -v >/dev/null 2>&1 || true
  (cd "$REPO/deploy/vps" && docker compose down -v >/dev/null 2>&1) || true
  docker rm -f supabase-falso >/dev/null 2>&1 || true
  docker network rm chat-clientes-db >/dev/null 2>&1 || true
  rm -f "$REPO/deploy/vps/.env"
}
trap cleanup EXIT
# a failure that stops the run shows what was running (the scripts never print secrets; the logs are filtered all the same)
diagnose() {
  echo "--- falhou na linha $1: contêineres e últimos logs ---"
  docker ps -a --format '{{.Names}}\t{{.Status}}\t{{.Image}}' || true
  for c in chat-clientes-db cliente-escola-a-api cliente-escola-b-api chat-academico-api-1 chat-academico-caddy-1; do
    docker inspect "$c" >/dev/null 2>&1 || continue
    echo "--- $c"; docker logs --tail 40 "$c" 2>&1 | grep -viE 'password|secret|token|senha' | cut -c1-300 || true
  done
}
trap 'diagnose $LINENO' ERR

step "1. imagem e operação atual"
if [ "${SKIP_BUILD:-0}" != "1" ]; then docker build -q -t chat-academico-api:vps "$REPO" >/dev/null; fi
mkdir -p "$TENANTS_ROOT/caddy" "$TENANTS_ROOT/painel/clientes" "$TENANTS_ROOT/painel/pedidos"
echo "# clientes" > "$TENANTS_ROOT/caddy/_vazio.caddy"; chmod 755 "$TENANTS_ROOT" "$TENANTS_ROOT/caddy"; chmod 644 "$TENANTS_ROOT/caddy/_vazio.caddy"
chown -R 1000:1000 "$TENANTS_ROOT/painel"; chmod 700 "$TENANTS_ROOT/painel"
LOCAL_PASS=$(openssl rand -hex 16)
umask 077
cat > "$REPO/deploy/vps/.env" <<ENV
API_DOMAIN=operacao.localhost
BACKEND_URL=https://operacao.localhost
PUBLIC_URL=https://operacao.localhost
FRONTEND_URL=https://app.localhost
DB_DIALECT=postgres
DATABASE_URL=postgres://chat:$LOCAL_PASS@db:5432/chat
DB_SSL=false
COMPOSE_FILE=docker-compose.yml:docker-compose.localdb.yml
LOCAL_DB_PASSWORD=$LOCAL_PASS
JWT_SECRET=$(openssl rand -hex 32)
JWT_REFRESH_SECRET=$(openssl rand -hex 32)
TRUST_PROXY=1
NODE_ENV=production
ADMIN_EMAIL=dono@operacao.test
RESELLER_OWNER_EMAILS=dono@operacao.test
ADMIN_PASSWORD=$OPS_PASS
UPLOAD_DIR=/data/public
WWEBJS_AUTH_PATH=/data/wwebjs
TENANTS_ROOT=$TENANTS_ROOT
GIT_SHA=v1
ENV
umask 022
(cd "$REPO/deploy/vps" && GIT_SHA=v1 docker compose up -d --no-build >/dev/null 2>&1)
for i in $(seq 1 180); do [ "$(docker inspect -f '{{.State.Health.Status}}' chat-academico-api-1 2>/dev/null)" = healthy ] && break; sleep 2; done
check "a operação está no ar pelo Caddy (com o import dos clientes vazio)" bash -c "curl -sk --max-time 10 --resolve operacao.localhost:443:127.0.0.1 https://operacao.localhost/health | grep -q '\"ok\":true'"
OPS_TOKEN=$(login operacao.localhost dono@operacao.test "$OPS_PASS")
check "login na operação" test -n "$OPS_TOKEN"
curl_ operacao.localhost -X POST https://operacao.localhost/leads -H "Authorization: Bearer $OPS_TOKEN" -H 'Content-Type: application/json' -d '{"name":"Lead da Operacao","phone":"5569999990001","source":"Outro"}' >/dev/null

step "2. dois clientes"
printf 'BASE_DOMAIN=clientes.localhost\nAPP_URL_TEMPLATE=https://{cliente}.app.localhost\nTENANT_TLS=internal\nTENANT_MEM=1536m\nTENANT_CPUS=1.0\n' > "$TENANTS_ROOT/config.env"
# (this branch may not have the first administrator by invitation of ESP-015 yet: the test password stands in for it, never printed)
DRY=$(NOVO_CLIENTE_SENHA_TESTE=$CLI_PASS sh_ "$REPO/deploy/tenants/novo-cliente.sh" escola-c --email c@escola-c.test --dry-run)
echo "$DRY"
check "--dry-run descreve e não cria nada" bash -c "echo \"\$0\" | grep -q 'Fim da simulação' && [ ! -d '$TENANTS_ROOT/escola-c' ] && ! docker ps -a --format '{{.Names}}' | grep -q cliente-escola-c" "$DRY"
T0=$(date +%s)
for c in escola-a escola-b; do
  NOVO_CLIENTE_SENHA_TESTE=$CLI_PASS sh_ "$REPO/deploy/tenants/novo-cliente.sh" "$c" --email "admin@$c.test" --nome "Admin $c" --plano basico
  check "cliente $c criado e no ar pelo seu subdomínio" bash -c "curl -sk --max-time 10 --resolve $c.clientes.localhost:443:127.0.0.1 https://$c.clientes.localhost/health | grep -q '\"ok\":true'"
done
echo "  (dois clientes criados em $(( $(date +%s) - T0 )) s, com as migrações)"
check "os segredos dos clientes têm permissão 600" bash -c "[ \"\$(stat -c %a '$TENANTS_ROOT/escola-a/.env')\" = 600 ] && [ \"\$(stat -c %a '$TENANTS_ROOT/.db.env')\" = 600 ]"
check "rodar de novo não troca nada (idempotente)" bash -c "h=\$(sha256sum '$TENANTS_ROOT/escola-a/.env'); NOVO_CLIENTE_SENHA_TESTE=x bash '$REPO/deploy/tenants/novo-cliente.sh' escola-a >/dev/null 2>&1 && [ \"\$h\" = \"\$(sha256sum '$TENANTS_ROOT/escola-a/.env')\" ]"

step "3. cada um com o seu administrador, sem enxergar o outro nem a operação"
A_TOKEN=$(login escola-a.clientes.localhost admin@escola-a.test "$CLI_PASS")
B_TOKEN=$(login escola-b.clientes.localhost admin@escola-b.test "$CLI_PASS")
check "o administrador de cada cliente entra" bash -c "[ -n '$A_TOKEN' ] && [ -n '$B_TOKEN' ]"
check "o administrador da operação não existe nos clientes" bash -c "[ -z \"\$(curl -sk --resolve escola-a.clientes.localhost:443:127.0.0.1 -X POST https://escola-a.clientes.localhost/auth/login -H 'Content-Type: application/json' -d '{\"email\":\"dono@operacao.test\",\"password\":\"$OPS_PASS\"}' | grep -o token)\" ]"
curl_ escola-a.clientes.localhost -X POST https://escola-a.clientes.localhost/leads -H "Authorization: Bearer $A_TOKEN" -H 'Content-Type: application/json' -d '{"name":"Lead da Escola A","phone":"5569999990002","source":"Outro"}' >/dev/null
leads() { curl_ "$1" "https://$1/leads?search=Lead&limit=50" -H "Authorization: Bearer $2" | jsonf 'o.leads.map(l=>l.name).sort().join(",")'; }
check "A vê só o seu lead" test "$(leads escola-a.clientes.localhost "$A_TOKEN")" = "Lead da Escola A"
check "B não vê o lead de A nem o da operação" test -z "$(leads escola-b.clientes.localhost "$B_TOKEN")"
check "a operação não vê o lead de A" test "$(leads operacao.localhost "$OPS_TOKEN")" = "Lead da Operacao"
check "o login de A não vale em B nem na operação (segredos próprios)" bash -c "[ \"\$(curl -sk -o /dev/null -w '%{http_code}' --resolve escola-b.clientes.localhost:443:127.0.0.1 https://escola-b.clientes.localhost/leads -H 'Authorization: Bearer $A_TOKEN')\" = 401 ] && [ \"\$(curl -sk -o /dev/null -w '%{http_code}' --resolve operacao.localhost:443:127.0.0.1 https://operacao.localhost/leads -H 'Authorization: Bearer $A_TOKEN')\" = 401 ]"
PG_TRY='const {Client}=require("pg");const c=new Client({host:process.env.DB_HOST,user:process.env.DB_USER,password:process.env.DB_PASS,database:process.argv[1]});c.connect().then(()=>{console.log("ENTROU");process.exit(0)}).catch(()=>{console.log("RECUSADO");process.exit(0)})'
check "o banco de B recusa a conexão de A" test "$(docker exec cliente-escola-a-api node -e "$PG_TRY" cli_escola_b)" = "RECUSADO"
check "o banco de A aceita A" test "$(docker exec cliente-escola-a-api node -e "$PG_TRY" cli_escola_a)" = "ENTROU"
check "o cliente não alcança o banco da operação (rede própria)" bash -c "! docker exec cliente-escola-a-api node -e 'require(\"dns\").lookup(\"chat-academico-db-1\",e=>process.exit(e?1:0))'"
check "a API do cliente não está na rede da operação" bash -c "! docker inspect -f '{{json .NetworkSettings.Networks}}' cliente-escola-a-api | grep -q chat-academico_default"

step "4. painel do revendedor"
# only the owner of the resale (RESELLER_OWNER_EMAILS) uses the panel: another administrator of the operation gets 403 on the list and the buttons
OTHER_PASS="Aa1-$(openssl rand -hex 12)"
OTHER_ID=$(curl_ operacao.localhost -X POST https://operacao.localhost/users -H "Authorization: Bearer $OPS_TOKEN" -H 'Content-Type: application/json' -d "{\"name\":\"Outro Admin\",\"email\":\"outro-admin@operacao.test\",\"password\":\"$OTHER_PASS\",\"role\":\"admin\"}" | jsonf 'o.id')
OTHER_TOKEN=$(login operacao.localhost outro-admin@operacao.test "$OTHER_PASS")
check "outro administrador da operação entra no sistema" test -n "$OTHER_TOKEN"
# Segurança S-R3: nor does that administrator take the owner's account (password or e-mail) or put the owner's e-mail on their own
OWNER_ID=$(curl_ operacao.localhost https://operacao.localhost/users -H "Authorization: Bearer $OPS_TOKEN" | jsonf 'o.users.find(u=>u.email==="dono@operacao.test").id')
put_user() { curl -sk -o /dev/null -w '%{http_code}' --resolve operacao.localhost:443:127.0.0.1 -X PUT "https://operacao.localhost/users/$1" -H "Authorization: Bearer $OTHER_TOKEN" -H 'Content-Type: application/json' -d "$2"; }
check "outro administrador não troca a senha do dono (403)" test "$(put_user "$OWNER_ID" "{\"password\":\"Bb2-$(openssl rand -hex 12)\"}")" = 403
check "outro administrador não troca o e-mail do dono (403)" test "$(put_user "$OWNER_ID" '{"email":"tomado@operacao.test"}')" = 403
check "outro administrador não põe o e-mail do dono na própria conta (403)" test "$(put_user "$OTHER_ID" '{"email":"dono@operacao.test"}')" = 403
check "a senha do dono continua a mesma" test -n "$(login operacao.localhost dono@operacao.test "$OPS_PASS")"
check "outro administrador não usa o painel nem os botões (403)" bash -c "[ \"\$(curl -sk -o /dev/null -w '%{http_code}' --resolve operacao.localhost:443:127.0.0.1 https://operacao.localhost/revenda/clientes -H 'Authorization: Bearer $OTHER_TOKEN')\" = 403 ] && [ \"\$(curl -sk -o /dev/null -w '%{http_code}' --resolve operacao.localhost:443:127.0.0.1 -X POST https://operacao.localhost/revenda/clientes/escola-b/suspender -H 'Authorization: Bearer $OTHER_TOKEN')\" = 403 ]"
PANEL=$(curl_ operacao.localhost https://operacao.localhost/revenda/clientes -H "Authorization: Bearer $OPS_TOKEN")
check "o painel lista os dois clientes, no ar, com os números" bash -c "echo '$PANEL' | node -e \"let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const o=JSON.parse(d);const c=o.clientes;process.exit(c.length===2&&c.every(x=>x.saude==='ok'&&x.metricas&&x.metricas.usuarios>=1&&x.metricas.versao)?0:1)})\""
check "as métricas não saem sem o token do cliente" test "$(curl_ escola-a.clientes.localhost -o /dev/null -w '%{http_code}' https://escola-a.clientes.localhost/revenda/metricas)" = "401"
check "a operação (sem token próprio) nem tem a rota de métricas" test "$(curl_ operacao.localhost -o /dev/null -w '%{http_code}' https://operacao.localhost/revenda/metricas)" = "404"
curl_ operacao.localhost -X POST https://operacao.localhost/revenda/clientes/escola-b/suspender -H "Authorization: Bearer $OPS_TOKEN" >/dev/null
sh_ "$REPO/deploy/tenants/processar-pedidos.sh"
check "o pedido 'suspender' do painel foi executado: B mostra 'suspenso'" bash -c "[ \"\$(curl -sk -o /dev/null -w '%{http_code}' --resolve escola-b.clientes.localhost:443:127.0.0.1 https://escola-b.clientes.localhost/health)\" = 503 ]"
check "A continua no ar durante a suspensão de B" bash -c "curl -sk --resolve escola-a.clientes.localhost:443:127.0.0.1 https://escola-a.clientes.localhost/health | grep -q '\"ok\":true'"
sh_ "$REPO/deploy/tenants/reativar-cliente.sh" escola-b
check "B reativado com os mesmos dados (o admin entra de novo)" test -n "$(login escola-b.clientes.localhost admin@escola-b.test "$CLI_PASS")"

step "5. atualização"
version() { curl_ "$1" "https://$1/health" | jsonf 'o.version'; }
(cd "$REPO/deploy/vps" && GIT_SHA=v2 docker compose up -d --no-build >/dev/null 2>&1)
for i in $(seq 1 180); do [ "$(docker inspect -f '{{.State.Health.Status}}' chat-academico-api-1 2>/dev/null)" = healthy ] && break; sleep 2; done
GIT_SHA=v2 sh_ "$REPO/deploy/tenants/atualizar-clientes.sh"
check "a operação na v2" test "$(version operacao.localhost)" = "v2"
check "os dois clientes na v2 (a versão nova nos 3 ambientes)" bash -c "for c in escola-a escola-b; do curl -sk --resolve \$c.clientes.localhost:443:127.0.0.1 https://\$c.clientes.localhost/health | grep -q '\"version\":\"v2\"' || exit 1; done"
printf 'FROM chat-academico-api:vps\nCMD ["sh","-c","exit 1"]\n' | docker build -q -t chat-academico-api:quebrada - >/dev/null
set +e; GIT_SHA=v3 NEW_IMAGE=chat-academico-api:quebrada UPDATE_WAIT=60 bash "$REPO/deploy/tenants/atualizar-clientes.sh" >> "$OUT" 2>&1; RC=$?; set -e
check "uma imagem quebrada para a atualização no primeiro cliente (saída 1)" test "$RC" = 1
# (the container was recreated: Caddy reaches it again within seconds)
check "o cliente que falhou voltou para a v2 e está no ar" bash -c "for i in \$(seq 1 30); do curl -sk --resolve escola-a.clientes.localhost:443:127.0.0.1 https://escola-a.clientes.localhost/health | grep -q '\"version\":\"v2\"' && exit 0; sleep 2; done; exit 1"
check "o cliente seguinte não foi tocado" bash -c "curl -sk --resolve escola-b.clientes.localhost:443:127.0.0.1 https://escola-b.clientes.localhost/health | grep -q '\"version\":\"v2\"'"
check "a operação não foi tocada" test "$(version operacao.localhost)" = "v2"

step "6. backup do cliente com teste de restauração"
check "backup de A com restauração testada" sh_ "$REPO/deploy/tenants/backup-cliente.sh" escola-a --testar
# ESP-019 C3: the backup of A is encrypted with A's own key (escola-a/backup.env); B's key and the operation's do not open it
A_DUMP=$(ls -1t "$BACKUP_ROOT/escola-a"/banco-*.dump.enc | head -1)
dec() { K=$(sed -n 's/^BACKUP_PASSPHRASE=//p' "$1") openssl enc -d -aes-256-cbc -pbkdf2 -pass env:K -in "$A_DUMP" -out "$2" 2>/dev/null; }
check "o backup de A abre só com a senha de A (a de B não abre)" bash -c "$(declare -f dec); A_DUMP='$A_DUMP'; dec '$TENANTS_ROOT/escola-a/backup.env' '$WORK/a.dump' && ! dec '$TENANTS_ROOT/escola-b/backup.env' '$WORK/b-tentou.dump'"
check "as senhas de backup de A e de B são diferentes e ficam fora do .env do contêiner" bash -c "! cmp -s '$TENANTS_ROOT/escola-a/backup.env' '$TENANTS_ROOT/escola-b/backup.env' && ! grep -q BACKUP_PASSPHRASE '$TENANTS_ROOT/escola-a/.env'"
docker run --rm -v "$WORK:/w:ro" postgres:17-alpine pg_restore -f - /w/a.dump > "$WORK/backup-a.sql" 2>/dev/null || true
check "o backup de A tem o lead de A e não o da operação" bash -c "grep -q 'Lead da Escola A' '$WORK/backup-a.sql' && ! grep -q 'Lead da Operacao' '$WORK/backup-a.sql'"

step "6b. banco próprio do cliente (um PostgreSQL 17 no lugar do Supabase)"
SUPA_PASS=$(openssl rand -hex 16)
docker run -d --name supabase-falso --network chat-clientes-db -e POSTGRES_PASSWORD="$SUPA_PASS" postgres:17-alpine >/dev/null
for i in $(seq 1 60); do docker exec supabase-falso pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1 && break; sleep 1; done; sleep 2
SUPA_URL="postgresql://postgres:$SUPA_PASS@supabase-falso:5432/postgres?sslmode=disable"
curl_ escola-b.clientes.localhost -X POST https://escola-b.clientes.localhost/leads -H "Authorization: Bearer $B_TOKEN" -H 'Content-Type: application/json' -d '{"name":"Lead da Escola B","phone":"5569999990003","source":"Outro"}' >/dev/null
check "testar a conexão não muda nada" bash -c "echo '$SUPA_URL' | PG_CLIENT_NET=chat-clientes-db bash '$REPO/deploy/tenants/mover-para-supabase.sh' escola-b --testar 2>&1 | tee -a '$OUT' | grep -q 'Nada foi alterado' && grep -q '^DB_PASS=' '$TENANTS_ROOT/escola-b/.env'"
check "B mudou para o banco próprio" bash -c "echo '$SUPA_URL' | PG_CLIENT_NET=chat-clientes-db bash '$REPO/deploy/tenants/mover-para-supabase.sh' escola-b >> '$OUT' 2>&1"
check "B no ar no banco novo: o admin entra e vê o seu lead" bash -c "for i in \$(seq 1 30); do t=\$(curl -sk --resolve escola-b.clientes.localhost:443:127.0.0.1 -X POST https://escola-b.clientes.localhost/auth/login -H 'Content-Type: application/json' -d '{\"email\":\"admin@escola-b.test\",\"password\":\"$CLI_PASS\"}' | grep -o '\"token\":\"[^\"]*' | cut -d'\"' -f4); [ -n \"\$t\" ] && curl -sk --resolve escola-b.clientes.localhost:443:127.0.0.1 'https://escola-b.clientes.localhost/leads?search=Lead&limit=50' -H \"Authorization: Bearer \$t\" | grep -q 'Lead da Escola B' && exit 0; sleep 2; done; exit 1"
check "os dados de B estão no banco novo e o banco antigo ficou no servidor" bash -c "[ \"\$(docker exec supabase-falso psql -U postgres -Atc 'select count(*) from \"Leads\"')\" -ge 1 ] && [ \"\$(docker exec chat-clientes-db psql -U postgres -d cli_escola_b -Atc 'select count(*) from \"Leads\"')\" -ge 1 ]"
check "o .env de B tem só o banco novo e o painel diz onde está" bash -c "grep -q '^DATABASE_URL=postgresql://' '$TENANTS_ROOT/escola-b/.env' && ! grep -q '^DB_PASS=' '$TENANTS_ROOT/escola-b/.env' && grep -q '\"banco\":\"supabase:supabase-falso\"' '$TENANTS_ROOT/escola-b/painel.json'"
check "A não foi tocado" bash -c "curl -sk --resolve escola-a.clientes.localhost:443:127.0.0.1 https://escola-a.clientes.localhost/health | grep -q '\"ok\":true'"
check "backup de B pelo banco novo, com restauração testada" bash -c "PG_CLIENT_NET=chat-clientes-db bash '$REPO/deploy/tenants/backup-cliente.sh' escola-b --so-banco --testar >> '$OUT' 2>&1"
check "mover A para o mesmo banco (que já tem B) é recusado e A continua no ar" bash -c "! (echo '$SUPA_URL' | PG_CLIENT_NET=chat-clientes-db bash '$REPO/deploy/tenants/mover-para-supabase.sh' escola-a >> '$OUT' 2>&1) && curl -sk --resolve escola-a.clientes.localhost:443:127.0.0.1 https://escola-a.clientes.localhost/health | grep -q '\"ok\":true'"
check "a senha do banco novo não aparece nas saídas" bash -c "! grep -q '$SUPA_PASS' '$OUT'"

step "7. memória e CPU por ambiente"
sleep 20
STATS0=$(docker stats --no-stream --format '{{.Name}}|{{.MemUsage}}|{{.CPUPerc}}' | grep -E '^(chat-academico-|cliente-|chat-clientes-db)')
# a number by QR Code waiting to be read: its Chromium is open (the real cost of a connected number is about this, plus the conversations)
curl_ escola-a.clientes.localhost -X POST https://escola-a.clientes.localhost/whatsapp -H "Authorization: Bearer $A_TOKEN" -H 'Content-Type: application/json' -d '{"name":"QR de teste","channel":"whatsapp"}' >/dev/null
sleep 60
STATS1=$(docker stats --no-stream --format '{{.Name}}|{{.MemUsage}}|{{.CPUPerc}}' | grep -E '^cliente-escola-a-api')
{
  echo "### Memória por ambiente (ESP-017)"
  echo; echo "| Contêiner | Memória (uso / limite) | CPU |"; echo "|---|---|---|"
  echo "$STATS0" | awk -F'|' '{printf "| %s | %s | %s |\n", $1, $2, $3}'
  echo "$STATS1" | awk -F'|' '{printf "| %s **com 1 número QR (Chromium aberto)** | %s | %s |\n", $1, $2, $3}'
} | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
bash "$REPO/deploy/tenants/capacidade.sh" --json | tee -a "$OUT" >/dev/null || true

step "segredos"
LEAK=0
for f in "$TENANTS_ROOT"/*/.env "$TENANTS_ROOT"/*/backup.env; do
  for s in $(grep -E '^(DB_PASS|JWT_SECRET|JWT_REFRESH_SECRET|API_PSEUDONYM_SECRET|RESELLER_METRICS_TOKEN|BACKUP_PASSPHRASE)=' "$f" | cut -d= -f2); do
    grep -q "$s" "$OUT" && LEAK=1
    docker logs cliente-escola-a-api 2>&1 | grep -q "$s" && LEAK=1
  done
done
check "nenhum segredo dos clientes nas saídas dos scripts nem no log do contêiner" test "$LEAK" = 0

echo; echo "$PASS/$((PASS + FAIL)) verificações passaram"
[ "$FAIL" = 0 ]
