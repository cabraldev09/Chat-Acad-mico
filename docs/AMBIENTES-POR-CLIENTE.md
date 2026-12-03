# Ambientes por cliente (revenda) — ESP-017

Decisão do dono (02/12/2026): **um ambiente por cliente**, **na VPS atual por enquanto**. Cada cliente tem o mesmo sistema da operação, com
banco, arquivos, senhas e endereço próprios. Nada aqui é multiempresa: dois clientes nunca compartilham banco nem login.

## Como fica no servidor
| O quê | Operação atual | Cada cliente |
|---|---|---|
| Código e imagem | `/opt/chat-academico`, imagem `chat-academico-api:vps` | a mesma imagem |
| Banco | Supabase ou o `db` de `docker-compose.localdb.yml` | o seu banco `cli_<cliente>` no contêiner `chat-clientes-db` (só o usuário dele conecta) |
| Arquivos e sessões do WhatsApp | volume `chat-academico-data` | volume `cliente-<cliente>-data` |
| Segredos | `deploy/vps/.env` | `/opt/chat-academico-clientes/<cliente>/.env` (600, nunca impressos) |
| Endereço | `API_DOMAIN` | `<cliente>.<BASE_DOMAIN>` (DNS curinga), no mesmo Caddy |
| Limites | 8 GB | `TENANT_MEM` (padrão 1536m) e `TENANT_CPUS` (padrão 1) |

Redes: o Caddy e a API da operação entram na rede `chat-clientes-proxy` (criada pelo próprio compose da operação); as APIs dos clientes entram
nela e na `chat-clientes-db`. Um cliente **não** entra na rede da operação: não alcança a API interna nem o banco dela.

## Comandos (no servidor, como root)
Antes do primeiro cliente: copie `deploy/tenants/config.env.example` para `/opt/chat-academico-clientes/config.env` (sem segredos) e crie o DNS
curinga `*.BASE_DOMAIN` para o IP do servidor. **Esse arquivo é o interruptor da revenda:** sem ele, o `update.sh` só cria as pastas vazias que o
compose monta; não instala o cron dos clientes nem chama `atualizar-clientes.sh`. Publicar o sistema não liga nada como root; quem liga é o dono,
ao criar o `config.env`. Para desligar o cron depois, apague `/etc/cron.d/chat-academico-clientes` e o `config.env`.

| Comando | O que faz |
|---|---|
| `deploy/tenants/novo-cliente.sh <cliente> --email <admin> [--nome N] [--plano basico\|completo] [--qr N] [--dry-run]` | cria banco e usuário, segredos, contêiner com limites, roda as migrações, cria o administrador **por convite** (`ADMIN_INVITE`, ESP-015) e publica o subdomínio; rodar de novo só completa o que falta |
| `deploy/tenants/suspender-cliente.sh <cliente>` | o endereço responde "Ambiente suspenso" (503) e o contêiner para; **nada é apagado** |
| `deploy/tenants/reativar-cliente.sh <cliente>` | volta como estava |
| `deploy/tenants/backup-cliente.sh <cliente>\|--todos [--so-banco] [--testar]` | banco e arquivos do cliente em `/opt/backups/clientes/<cliente>`, criptografados com o `BACKUP_PASSPHRASE` da operação; `--testar` restaura num banco descartável |
| `deploy/tenants/atualizar-clientes.sh` | põe os clientes na imagem da operação, um por vez; um que falha volta ao que rodava e **para a rodada** (os seguintes continuam como estavam) |
| `deploy/tenants/capacidade.sh [--json]` | memória e CPU de cada contêiner; alerta acima de 80% da memória do servidor (`HEALTHCHECK_URL_CAPACITY`) |
| `deploy/tenants/processar-pedidos.sh` | executa os pedidos dos botões do painel (cron, a cada minuto) |

Excluir cliente **não** existe nestes scripts: apagar dados exige o dono.

O administrador do cliente nasce do `.env` (`ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_INVITE=true`, sem senha) e recebe o convite por e-mail; sem
e-mail configurado, o link sai só pelo comando `docker exec cliente-<cliente>-api node scripts/admin-invite-link.js <e-mail>` (nunca no log).
O script recusa criar cliente numa versão do sistema que ainda não tem o convite (a senha aleatória iria para o log).

## Atualização
`deploy/vps/update.sh` atualiza a operação como antes; **depois** que ela fica saudável, chama `atualizar-clientes.sh` com a mesma imagem
(com backup do banco de cada cliente antes, quando a versão traz migração). Uma falha num cliente não volta a operação nem derruba os outros.
Com o `config.env` criado, o `update.sh` também mantém o cron dos clientes (`/etc/cron.d/chat-academico-clientes`): backup do banco de hora em
hora, backup completo à noite, capacidade a cada 10 minutos e os pedidos do painel a cada minuto. Sem o `config.env`, nada disso é instalado.

### Se a migração de um cliente falhar
A volta automática troca só o **código** (a imagem anterior); o **banco** fica como a migração deixou. Uma migração que falhou no meio pode
deixar o banco num estado que a versão anterior não entende. Nesse caso, volte o banco ao backup feito logo antes (o `atualizar-clientes.sh`
faz um quando a versão traz migração). Procedimento manual, no servidor, como root (troque `escola-norte` pelo cliente):

```bash
C=escola-norte; DB=cli_${C//-/_}                     # o banco do cliente: cli_ + nome com _ no lugar de -
deploy/tenants/suspender-cliente.sh "$C"              # o endereço mostra "Ambiente suspenso" e a API do cliente para
F=$(ls -t /opt/backups/clientes/$C/banco-*.dump* | head -1); echo "$F"   # confira a data: o de antes da atualização
# com BACKUP_PASSPHRASE na operação o arquivo termina em .enc e precisa ser aberto; sem ele, use: cp "$F" /tmp/cliente.dump
BACKUP_PASSPHRASE_ENV=$(grep -E '^BACKUP_PASSPHRASE=' /opt/chat-academico/deploy/vps/.env | cut -d= -f2- | tr -d '"') \
  openssl enc -d -aes-256-cbc -pbkdf2 -pass env:BACKUP_PASSPHRASE_ENV -in "$F" -out /tmp/cliente.dump
docker exec -i chat-clientes-db pg_restore -U postgres --role="$DB" --clean --if-exists --no-owner --no-acl --single-transaction -d "$DB" < /tmp/cliente.dump
rm -f /tmp/cliente.dump
deploy/tenants/reativar-cliente.sh "$C"               # volta com a imagem que está no compose.env dele (a anterior, depois da volta)
```

`--role` faz as tabelas voltarem com o próprio usuário do cliente como dono; `--single-transaction` não deixa o banco pela metade se a
restauração falhar. Este procedimento não roda no CI (o CI testa a restauração num banco descartável, `backup-cliente.sh --testar`).

### Limites conhecidos
- As redes dos clientes são compartilhadas: em `chat-clientes-proxy` o Caddy e a API da operação falam com todos os clientes, e um contêiner
  de cliente alcança a API dos outros por ali; em `chat-clientes-db` todos alcançam o banco dos clientes. O que separa é a credencial: cada
  API só aceita os próprios logins, e cada usuário de banco só conecta no próprio banco (`REVOKE CONNECT ... FROM PUBLIC`, também no banco
  `postgres`). Nenhum cliente entra na rede da operação.
- Os backups dos clientes usam a mesma `BACKUP_PASSPHRASE` da operação: quem tem a senha abre os backups de todos.

## Painel do revendedor
Configurações → **Clientes da revenda** (só o **dono da revenda**: um administrador da operação cujo e-mail está em `RESELLER_OWNER_EMAILS`,
no `.env` do servidor, e-mails separados por vírgula; vazio, ninguém entra. Outro administrador recebe 403 na lista e nos botões, porque cada
botão vira um pedido que o servidor executa como root):
- lista os clientes, o plano, a situação (no ar, fora do ar, suspenso), polos, usuários, conexões, mensagens e tokens de IA do mês e a versão;
- os números vêm de cada ambiente por `GET /revenda/metricas`, com um token só de leitura de cada cliente (só contagens, nenhum dado de pessoa);
- **Criar**, **Suspender** e **Reativar** viram pedidos (`painel/pedidos`) que o servidor executa em até um minuto: a API da operação nunca
  mexe no Docker do servidor.

## Telas: uma build para todos
`VITE_TENANT_HOST_SUFFIX=.app.exemplo.com.br` e `VITE_BACKEND_URL_TEMPLATE=https://{cliente}.clientes.exemplo.com.br/`: as telas abertas em
`escola.app.exemplo.com.br` falam com a API do cliente `escola`; qualquer outro endereço usa `VITE_BACKEND_URL` (a operação). O `FRONTEND_URL`
de cada cliente vem de `APP_URL_TEMPLATE` (o mesmo padrão), para o CORS e os links dos e-mails.

## Capacidade
Medida no CI (job "ambientes por cliente", `deploy/tenants/e2e.sh`, 03/12/2026; máquina de 4 CPUs e 16 GB), depois das migrações, ociosa:

| Ambiente | Memória | CPU |
|---|---|---|
| API de um cliente, sem número por QR | ~142 MiB | ~0,2% |
| API de um cliente **com 1 número por QR esperando a leitura** (Chromium aberto) | ~518 MiB | ~26% no primeiro minuto |
| Banco dos clientes (um para todos) | ~100 MiB | — |
| API da operação (vazia, para comparar) | ~149 MiB | — |

Regra de bolso: cada cliente gasta ~150 MiB + ~370 MiB por número por QR conectado (mais o que as conversas ocupam com o uso; o limite de
cada contêiner é `TENANT_MEM`, 1,5 GB por padrão, que cabe 2 a 3 números). Some isso à operação atual e deixe 20% do servidor livre:
`capacidade.sh` mede de verdade e avisa acima de 80%; com a mesma medida, `novo-cliente.sh` **recusa criar** um cliente novo nessa faixa
(`--forcar` cria assim mesmo; completar um cliente que já existe nunca é recusado). Antes de vender, meça a VPS com `capacidade.sh` (o uso real da operação manda).

## Testes
- `node --test deploy/tenants/tenants.test.js`: os scripts com um `docker` falso (nomes, permissões, segredos nunca impressos, `--dry-run`
  sem efeito, idempotência, suspender sem apagar, atualização que para no primeiro que falha e volta).
- `deploy/tenants/e2e.sh` (CI, Docker de verdade): operação + 2 clientes; isolamento de dados, login e banco; painel; pedido de suspensão;
  atualização nos 3 ambientes e com imagem quebrada; backup com restauração; memória com e sem QR; nenhum segredo nas saídas.
