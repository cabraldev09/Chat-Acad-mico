# Ambientes por cliente (revenda) — ESP-017

Decisão do dono (02/12/2026): **um ambiente por cliente**, **na VPS atual por enquanto**. Cada cliente tem o mesmo sistema da operação, com
banco, arquivos, senhas e endereço próprios. Nada aqui é multiempresa: dois clientes nunca compartilham banco nem login.

## Como fica no servidor
| O quê | Operação atual | Cada cliente |
|---|---|---|
| Código e imagem | `/opt/chat-academico`, imagem `chat-academico-api:vps` | a mesma imagem |
| Banco | Supabase ou o `db` de `docker-compose.localdb.yml` | o seu banco `cli_<cliente>` no contêiner `chat-clientes-db` (só o usuário dele conecta), ou **um projeto do Supabase só dele** (veja "Banco próprio de cada cliente") |
| Arquivos e sessões do WhatsApp | volume `chat-academico-data` | volume `cliente-<cliente>-data` |
| Segredos | `deploy/vps/.env` | `/opt/chat-academico-clientes/<cliente>/.env` (600, nunca impressos) |
| Endereço | `API_DOMAIN` | `<cliente>.<BASE_DOMAIN>` (DNS curinga), no mesmo Caddy |
| Limites | 8 GB | `TENANT_MEM` (padrão 1536m) e `TENANT_CPUS` (padrão 1) |

Redes: o Caddy e a API da operação entram na rede `chat-clientes-proxy` (criada pelo próprio compose da operação); as APIs dos clientes entram
nela e na `chat-clientes-db`. Um cliente **não** entra na rede padrão da operação, então não alcança o banco dela. Mas, como a API da operação
também está em `chat-clientes-proxy`, um contêiner de cliente alcança `api:8080` e `api:8081` da operação por essa rede (`expose` não é
firewall). A 8081 exige `INTERNAL_API_SECRET`; o que sobra é alcance de rede (Segurança S-R4, ver "Limites conhecidos").

## Comandos (no servidor, como root)
Antes do primeiro cliente: copie `deploy/tenants/config.env.example` para `/opt/chat-academico-clientes/config.env` (o único segredo possível é `META_APP_SECRET`) e crie o DNS
curinga `*.BASE_DOMAIN` para o IP do servidor. **Esse arquivo é o interruptor da revenda:** sem ele, o `update.sh` só cria as pastas vazias que o
compose monta; não instala o cron dos clientes nem chama `atualizar-clientes.sh`. Publicar o sistema não liga nada como root; quem liga é o dono,
ao criar o `config.env`. Para desligar o cron depois, apague `/etc/cron.d/chat-academico-clientes` e o `config.env`.

| Comando | O que faz |
|---|---|
| `deploy/tenants/novo-cliente.sh <cliente> --email <admin> [--nome N] [--plano basico\|completo] [--qr N] [--dry-run]` | cria banco e usuário, segredos, contêiner com limites, roda as migrações, cria o administrador **por convite** (`ADMIN_INVITE`, ESP-015) e publica o subdomínio; rodar de novo só completa o que falta |
| `deploy/tenants/suspender-cliente.sh <cliente>` | o endereço responde "Ambiente suspenso" (503) e o contêiner para; **nada é apagado** |
| `deploy/tenants/reativar-cliente.sh <cliente>` | volta como estava |
| `deploy/tenants/backup-cliente.sh <cliente>\|--todos [--so-banco] [--testar]` | banco e arquivos do cliente em `/opt/backups/clientes/<cliente>`, sempre criptografados com a **senha própria do cliente** (`<cliente>/backup.env`, ESP-019 C3); com `BACKUP_RCLONE_REMOTE`, também em `clientes/<cliente>/backups` fora do servidor; `--testar` restaura num banco descartável |
| `deploy/tenants/atualizar-clientes.sh` | põe os clientes na imagem da operação, um por vez; um que falha volta ao que rodava e **para a rodada** (os seguintes continuam como estavam) |
| `echo "$URL" \| deploy/tenants/mover-para-supabase.sh <cliente> [--testar]` | muda o banco do cliente para um banco só dele fora do servidor (veja abaixo); a conexão vem pela entrada padrão |
| `echo '{"users":8}' \| deploy/tenants/trocar-plano.sh <cliente> <plano>` | outro plano (`PLANO`/`INSTALL_PLAN` e `PLAN_LIMITS` do `.env`, limites conferidos item por item) e reinício só desse cliente; se não subir, volta. É o que o botão "Trocar o plano" e "Aplicar aos clientes deste plano" do painel pedem |
| `deploy/tenants/capacidade.sh [--json]` | memória e CPU de cada contêiner; alerta acima de 80% da memória do servidor (`HEALTHCHECK_URL_CAPACITY`) |
| `deploy/tenants/processar-pedidos.sh` | executa os pedidos dos botões do painel (cron, a cada minuto) |

Excluir cliente **não** existe nestes scripts: apagar dados exige o dono.

O administrador do cliente nasce do `.env` (`ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_INVITE=true`, sem senha) e recebe o convite por e-mail; sem
e-mail configurado, o link sai só pelo comando `docker exec cliente-<cliente>-api node scripts/admin-invite-link.js <e-mail>` (nunca no log).
O script recusa criar cliente numa versão do sistema que ainda não tem o convite (a senha aleatória iria para o log).

### App da Meta da revenda (WhatsApp oficial em um clique)
`META_APP_ID`, `META_APP_SECRET` e `META_ES_CONFIG_ID` no `config.env` (só no servidor; com a chave, o arquivo fica 600). `novo-cliente.sh`,
`atualizar-clientes.sh` e `reativar-cliente.sh` levam os três ao `.env` de cada cliente (função `sync_reseller_meta` de `lib.sh`), conferem o
formato antes de mexer em qualquer cliente e nunca mostram a chave. O app próprio que o administrador de um cliente cadastrar vence. Passos na
Meta (domínio base, Provedor de Tecnologia, webhook por conta): `docs/WHATSAPP-NUMEROS.md`, "Revenda: um app da Meta para todos os clientes".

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
# o arquivo é aberto com a senha própria do cliente (backup.env dele; ESP-019 C3)
BACKUP_PASSPHRASE_ENV=$(grep -E '^BACKUP_PASSPHRASE=' /opt/chat-academico-clientes/$C/backup.env | cut -d= -f2-) \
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
- Backups dos clientes (ESP-019 C3, fecha a S-R6): cada cliente tem a senha própria, e os backups, anexos e sessões dele também saem do
  servidor, para a pasta dele. A senha de cada cliente sai cifrada com a chave de recuperação do dono (`docs/RECUPERACAO.md`).
- Também por `chat-clientes-proxy`, um cliente alcança a API da operação (8080 e 8081). Correção pendente (S-R4): tirar a API da operação
  dessa rede e buscar as métricas pelo endereço público de cada cliente, ou uma rede por cliente só com o Caddy.

### A pasta do painel é da API (Segurança S-R1/S-R2)
`painel/` pertence ao usuário da API da operação (uid 1000), que fica exposta à internet: quem rodar código ali pode trocar qualquer nome da
pasta por um link simbólico. Por isso o root (o `update.sh`, os scripts desta pasta e o cron dos pedidos) **nunca** escreve, muda dono ou
permissão de um caminho dentro de `painel/`:
- monta o arquivo em `/opt/chat-academico-clientes/.painel-root/` (só do root) e o coloca no painel só por renomeação, de dentro da pasta
  real (`cd -P` com o caminho físico conferido): um link com o mesmo nome é substituído, nunca seguido;
- a cópia que vale da linha do painel fica em `<cliente>/painel.json` (do root); o painel recebe uma cópia e nada é lido de volta dele;
- o cron dos pedidos lê cada pedido só depois de movê-lo para a pasta do root, ignora o que for link e devolve o pedido ao painel em seguida;
- o `update.sh` e o `novo-cliente.sh` refazem `painel/clientes` e `painel/pedidos` quando viram link e só aplicam `chmod` em `painel/`, que
  só o root cria.

### Fica para depois (análise da Segurança de 03/12, `Shared/seguranca/revenda_303_305.md`)
| Achado | O que falta | Quando |
|---|---|---|
| S-R4 | tirar a API da operação da rede `chat-clientes-proxy` | decisão do dono; antes de clientes que não sejam de confiança |
| S-R5 | backup do banco de cada cliente **sempre** antes de atualizá-lo (hoje só quando a operação tem migração) | antes do 1º cliente pagante |
| S-R6 | feito na ESP-019 C (`docs/RECUPERACAO.md`); falta o dono criar a chave de recuperação e ligar `HEALTHCHECK_URL_FILES` | antes do 1º cliente pagante |
| S-R7 | procedimento para trocar o token de métricas de um cliente | junto com a S-R5 |
| `template1` | `REVOKE CONNECT ON DATABASE template1 FROM PUBLIC` (hoje um cliente lista os nomes dos outros bancos) | junto com a S-R5 |
| `config.env` | é lido pelo bash como código: precisa ser do root, permissão 600 | documentado aqui; conferir na instalação |
| Dono | verificação em duas etapas na conta do dono da revenda | outra frente |

## Painel do revendedor
Configurações → **Clientes da revenda** (só o **dono da revenda**: um administrador da operação cujo e-mail está em `RESELLER_OWNER_EMAILS`,
no `.env` do servidor, e-mails separados por vírgula (para gravar ou trocar sem abrir o terminal: workflow "Configurar o Chat no servidor", marque `aplicar_dono_revenda`, que lê o secret `RESELLER_OWNER_EMAILS` do repositório; veja `docs/VPS-HOSTINGER.md`); vazio, ninguém entra. Outro administrador recebe 403 na lista e nos botões, porque cada
botão vira um pedido que o servidor executa como root). A conta do dono **só é alterada por ele** (ou por outro e-mail da lista): outro
administrador recebe 403 ao trocar a senha, o e-mail ou o papel dela, ou ao apagá-la, e nenhuma conta recebe um e-mail da lista se quem
salva não for o dono (`ERR_RESELLER_OWNER_ACCOUNT`, Segurança S-R3). Ponha na lista o e-mail de uma conta que já existe. O painel:
- lista os clientes, o plano, a situação (no ar, fora do ar, suspenso), polos, usuários, conexões, mensagens e tokens de IA do mês e a versão;
- os números vêm de cada ambiente por `GET /revenda/metricas`, com um token só de leitura de cada cliente (só contagens, nenhum dado de pessoa);
- **Criar**, **Suspender** e **Reativar** viram pedidos (`painel/pedidos`) que o servidor executa em até um minuto: a API da operação nunca
  mexe no Docker do servidor.

## Banco próprio de cada cliente (Supabase)
Decisão do dono (08/12/2026): cada conta com o seu Supabase, para não pesar o banco do servidor. O dono cria o projeto e informa a conexão;
os clientes que já existem mudam um por um, por um botão (o workflow).

**A conexão nunca passa pelo chat, pela tela, pela API nem pelos campos do workflow.** O caminho é sempre este:
1. **Projeto.** No Supabase, um projeto só para o cliente (região São Paulo; PostgreSQL 16 ou mais novo).
2. **Secret.** Em Connect, a conexão do **Session pooler** (host `...pooler.supabase.com`, porta **5432**), já com a senha. No GitHub do
   sistema, em Settings > Secrets and variables > Actions, um secret com o nome `CLIENTE_DB_<CLIENTE>` (maiúsculas e `_` no lugar do `-`:
   `escola-norte` usa `CLIENTE_DB_ESCOLA_NORTE`). O painel da revenda mostra o nome certo, com botão de copiar (aba Banco do cliente).
3. **Workflow** "Banco próprio do cliente (Supabase)" (`.github/workflows/cliente-supabase.yml`), com o nome do cliente:
   - `testar`: conecta, confere a versão e que o banco está vazio. Não muda nada.
   - `mover`: um cliente que já existe. Faz o backup, deixa o cliente "suspenso" por alguns minutos (ninguém escreve durante a cópia),
     copia o banco (`pg_dump` no contêiner compartilhado, `pg_restore` no banco novo **numa transação só**), confere as linhas de
     `Contacts`, `Tickets`, `Messages`, `Leads` e `Users`, troca o `.env` (`DATABASE_URL`, `DATABASE_URL_POOL` na porta 6543 e `DB_SSL=true`,
     sem os `DB_*`) e volta. **Se algo falha**, o `.env` volta, o banco novo é esvaziado (ele estava vazio no começo) e o cliente volta ao
     banco do servidor como estava. O banco antigo (`cli_<cliente>`) fica no servidor, sem uso, até o dono apagar.
   - `criar`: um cliente novo já com o banco no Supabase (`novo-cliente.sh --banco-url-stdin`): nenhum banco no contêiner compartilhado.

O workflow lê o secret, mascara e entrega ao servidor pela entrada padrão do script (nunca num argumento). No servidor, a conexão fica só no
`.env` do cliente (600); o `pg_dump`/`psql` de fora do servidor rodam num contêiner descartável com a conexão num arquivo de ambiente
(`pg_remote` em `lib.sh`), nunca na lista de processos. O painel só recebe "servidor" ou "supabase:<host>".

Recusas, antes de mexer no cliente: a conexão direta `db.<ref>.supabase.co` (só IPv6; o servidor não tem IPv6), a porta 6543 (o Transaction
pooler não roda as migrações), PostgreSQL mais antigo que o do servidor e um banco com tabelas (um projeto por cliente).

Depois da mudança: o backup de toda noite (`backup-cliente.sh`) lê o banco novo (com o mesmo teste de restauração), a atualização roda as
migrações nele ao subir o contêiner, e `capacidade.sh` diz quantos clientes ainda usam o banco do servidor.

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
  sem efeito, idempotência, suspender sem apagar, atualização que para no primeiro que falha e volta; links plantados em `painel/` não são
  seguidos pelo `update.sh`, pela linha do painel nem pelo cron dos pedidos).
- `deploy/tenants/e2e.sh` (CI, Docker de verdade): operação + 2 clientes; isolamento de dados, login e banco; painel; pedido de suspensão;
  atualização nos 3 ambientes e com imagem quebrada; backup com restauração; memória com e sem QR; nenhum segredo nas saídas; outro
  administrador não usa o painel nem troca a senha ou o e-mail do dono; um cliente muda para um banco só dele (um PostgreSQL 17 no lugar do
  Supabase), volta ao ar com os dados, faz backup pelo banco novo, e um banco que já tem dados é recusado; a senha não aparece nas saídas.
- `tenants.test.js` também cobre a mudança de banco: conexão errada, direta, na 6543, de versão antiga ou com tabelas é recusada antes de
  mexer no cliente; uma cópia que falha ou com contagens diferentes volta tudo; um cliente novo pode nascer no Supabase.
