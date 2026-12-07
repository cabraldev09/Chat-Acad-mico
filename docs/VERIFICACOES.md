# Verificações antes de publicar

Rode tudo isto antes de enviar ao GitHub e de atualizar a VPS. Qualquer falha impede a publicação.

| O que | Comando | Pasta |
|---|---|---|
| Tipos do backend | `npm run build` | `backend` |
| Testes de unidade (motor de análise, proposta, e-mails) | `npx vitest run` | `backend` |
| Testes de ponta a ponta (API inteira com WhatsApp/Telegram/Efí simulados) | `NODE_ENV=test CHROME_BIN="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" CHROME_ARGS="--no-sandbox --disable-setuid-sandbox" LOGIN_RATE_MAX=100 node scripts/channels-e2e.js` | `backend` |
| Responsabilidade pela conversa (visualizar não assume; enviar atribui de forma atômica; ninguém toma a conversa de outro; IA silenciada; concorrência e idempotência) | `NODE_ENV=test npm run test:assign` | `backend` |
| Fila comum + carteira (lead sem dono visível a todos os consultores, "Assumir" com um só vencedor, concorrência, avisos, desempenho) | `NODE_ENV=test npm run test:queue` | `backend` |
| Estatísticas e Centro de Gestão Comercial (mesmos números nas duas telas, permissões, tempo real) e o CRM por polo (coordenação e relacionamento só nos seus polos) | `NODE_ENV=test npm run test:analytics` | `backend` |
| Bloqueio de publicação (conferência dos testes e do rótulo `publicar`) | `node --test deploy/vps/check-ci.test.js deploy/vps/check-label.test.js` | raiz |
| Ambientes por cliente (ESP-017): scripts sem Docker | `node --test deploy/tenants/tenants.test.js` | raiz |
| Cópia dos arquivos para fora do servidor (ESP-019 C): anexos, sessões do QR, senha por cliente, restauração por hash | `node --test deploy/vps/copia-horaria.test.js` (precisa de `rclone` e `openssl`; destino numa pasta local) | raiz |
| Ambientes por cliente com Docker: imagem, operação, 2 clientes, isolamento, painel, atualização, backup e memória (nunca no servidor) | `sudo -E bash deploy/tenants/e2e.sh` | raiz |
| Cobrança da revenda (ESP-018): taxa da plataforma no split, a faturar, estornos, apuração, fatura do dono, atraso, com a Efí simulada | `NODE_ENV=test npm run test:billing` | `backend` |
| Troca da chave de proteção (`SEAL_KEY`) num Postgres de verdade: banco descartável, `--dry-run`, troca, segunda rodada, valor que não abre (rode depois de `npm run build`; apaga o próprio banco) | `PGUSER=postgres PGHOST=localhost node scripts/seal-rotation-e2e.js` | `backend` |
| Imagem pronta da VPS (baixar do GitHub com volta para o build local, com docker falso) | `bash -n deploy/vps/update.sh deploy/vps/pull-image.sh && bash deploy/vps/pull-image.test.sh` | raiz |
| Separação dos contêineres (APP_ROLE): lista de operações do provedor, reemissor de avisos de tela (rode depois do build) | `npm run test:separation` | `backend` |
| Separação com dois processos de verdade (`api` + `whatsapp`, mais um segundo `whatsapp` e um `all`) no mesmo banco, com o provedor de teste: envio, arquivo, QR Code, mensagem recebida, trava de líder, queda e volta, segredo errado (banco descartável, cerca de 2 minutos) | `PGUSER=postgres PGHOST=localhost NODE_ENV=test node scripts/separate-e2e.js` (depois de `npm run build`) | `backend` |
| Boletos dos alunos (ESP-021): área desligada, situação do SIAA, PDFs sintéticos (lidos, para conferir, bloqueados, recusados, .zip), PDF só com login e do polo, conferir à mão, opt-in dos alunos atuais pelo contrato de matrícula, aceite na ficha, lote e aprovação (só o aprovador, nunca quem enviou, aprovação que perde a validade quando o conteúdo muda), aviso sem nomes, modelos só do administrador (banco descartável e servidor de e-mail local) | `npm run test:billets` | `backend` |
| Janelas de coleta e alerta do 2º fator (ESP-024 PR 3b): o texto do aviso, só os aprovadores fictícios, 3 avisos por janela, adiada, expirada, 7h às 21h, token `billets:collect` preso ao polo, código recusado, `FRONTEND_URL` com o Host forjado, transporte simulado só para `@exemplo.test` | `npm run test:billets-alerts` | `backend` |
| Relação do SIAA pelo leitor da tela (ESP-021 2A/2B): as planilhas fictícias do QA lidas por `frontend/src/pages/Billets/siaaRelacao.js` e enviadas ao servidor; 8 polos com 3 marcados (só os 3 importam), polo sem código, polo de outro cliente, a mesma planilha duas vezes, outro semestre, já importada, nenhum CPF no servidor (precisa do frontend instalado) | `npm run test:billets-relation` | `backend` |
| Textos em português e códigos de erro traduzidos | `node scripts/i18n-check.js` | `backend` |
| Esquema do banco (depois de criar uma migração) | `node scripts/build-schema.js` | `backend` |
| Auditoria de rotas por perfil: falha quando aparece rota que altera dados só com login fora de `scripts/audit-routes-allow.json` (cada item com o motivo) ou quando um item da lista não existe mais | `node scripts/audit-routes.js` | `backend` |
| Migrações novas só acrescentam colunas e tabelas: falha com `removeColumn`, `dropTable`, `renameColumn` ou `changeColumn` no `up` sem o marcador `// migracao-destrutiva-aprovada` (`docs/BANCO-DE-DADOS.md`) | `node scripts/check-migrations.js` | `backend` |
| **Leitura tardia de evento (erro "reading 'value'")** | `node scripts/check-lazy-events.js` | `frontend` |
| Menu lateral sem ícone repetido | `node scripts/check-menu-icons.js` | `frontend` |
| Sem caixas do navegador (`confirm`, `alert`, `prompt`): use `components/ConfirmDialog` | `node scripts/check-native-dialogs.js` | `frontend` |
| Avisos (toasts) somem sozinhos: a barra que conta o tempo não pode ser escondida com `display: none` nem parada | `node scripts/check-toast-timer.js` | `frontend` |
| Nenhuma cor solta (`#hex`) NOVA fora do tema: cada arquivo de tela não pode ter mais `#hex` do que tinha no main (arquivo novo não pode ter nenhum); tirar cores sempre pode. Sem lista para manter | `node scripts/check-hex-colors.js [base]` (padrão `origin/main`; no CI, só em PR) | `frontend` |
| Build do frontend | `npx vite build` | `frontend` |
| Varredura de todas as rotas GET da API como administrador, consultor e tutor: falha em erro 500 ou rota da gestão aberta para quem não é da gestão | `API=http://localhost:8080 PGDATABASE=telas node scripts/route-sweep.js` (API em 8080) | `backend` |
| Jornada de um cliente novo pelas telas (ESP-015): banco vazio, administrador por convite, assistente nos 5 passos, convites (também pela tela Usuários: convidar pela coordenação, reenviar o pendente), escolha do histórico, Prontidão e nenhuma menção à operação atual, também com as Regras do MEC ligadas, e a tela de Conexões com a chave `ui_v2_conexoes` desligada e ligada (QR e chat do site); roda no CI como o job "jornada do cliente novo" (Chrome de verdade); sobe e derruba sozinho o banco, a API e as telas | `npm run build && node scripts/new-install-journey.js` (Postgres local; pacotes do `frontend` instalados) | `backend` |
| Varredura de todas as telas, 4 perfis + a Central do Afiliado pública (abas, QR Code e arte em Story e Feed), digitando nos formulários | `node scripts/smoke-pages.js portal admin coordenacao consultor tutor` (API em 8080 e `vite preview` em 3000) | `frontend` |

## Como subir a pilha local do zero (pré-requisitos)

O que cada verificação precisa antes de rodar. Sem segredos nem endereços reais: tudo é local e os dados dos testes são fictícios.
Conferido em um Mac com Node mais novo que o pedido e no CI (Node 22); o passo a passo **não foi validado em máquina limpa** (contêiner).

- **Node:** 22.14 ou mais novo, abaixo de 23 (`backend/package.json`: `"node": ">=22.14.0 <23"`). Com outra versão o `npm` só avisa, mas o
  CI usa a 22: prefira ela.
- **Instalação:** `npm ci --legacy-peer-deps` em `backend` e em `frontend`. Os testes do frontend (`vitest`, `jsdom`, `@testing-library/react`)
  o CI instala à parte, sem gravar no `package.json`: `npm install --no-save --legacy-peer-deps vitest@3.2.4 jsdom@26.1.0 @testing-library/react@12.1.5`.
- **`whatsapp-web.js` vem por `git+ssh`** (`ssh://git@github.com/...`). Sem chave SSH do GitHub a instalação falha. Sem criar chave, mande o git
  usar https só para esse endereço **e só naquele comando**, sem gravar nada na configuração do git:
  `GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=url.https://github.com/.insteadOf GIT_CONFIG_VALUE_0=ssh://git@github.com/ npm ci --legacy-peer-deps`.
  (`git config --local` não resolve: o `npm` baixa esse pacote num diretório temporário, fora do seu clone; evite `--global`, que muda o git de
  tudo na sua máquina.) Nunca coloque token no endereço nem em documento. Esse pacote baixa um Chromium no `postinstall`; se o download falhar,
  use `PUPPETEER_SKIP_DOWNLOAD=1` na instalação e aponte `CHROME_BIN` para um Chrome já instalado (o CI usa `CHROME_BIN=/usr/bin/google-chrome`).
- **PostgreSQL:** um servidor 16 rodando e um usuário que crie bancos (`PGUSER`, `PGHOST`; o CI usa `postgres` sem senha). Os testes de ponta a
  ponta (`channels-e2e.js`, `assign-e2e.js`, `analytics-e2e.js`) **criam e apagam o próprio banco**, migram e semeiam sozinhos (`E2E_KEEP_DB=1`
  guarda o banco para diagnóstico). `psql` precisa estar no `PATH` (ou `PG_BIN`). Não use o banco de trabalho.
- **Só para teste, nunca em servidor de verdade:** `LOGIN_RATE_MAX=100` (afrouxa o limite de tentativas de login), `ALLOW_SWEEP=1` (deixa a
  varredura de telas criar dados e marca o `/health` como "varrível") e `SKIP_WHATSAPP_SESSIONS=1` (não abre sessões de WhatsApp). Nenhuma delas
  concede acesso, mas todas existem só para os testes e não devem ir para o `.env` de um servidor.
- **Ponta a ponta:** `npm run build` e então `NODE_ENV=test LOGIN_RATE_MAX=100 CHROME_BIN=... CHROME_ARGS="--no-sandbox --disable-setuid-sandbox" node scripts/channels-e2e.js`
  (cerca de 15 minutos). `LOGIN_RATE_MAX=100` evita o limite de tentativas de login do próprio teste. Portas livres são escolhidas sozinhas.
- **Varredura de rotas e de telas:** crie e migre um banco de teste (`npx sequelize db:migrate` e `db:seed:all` com `NODE_ENV=test` e `DB_*`
  apontando para ele), suba a API em 8080 com `ALLOW_SWEEP=1` (deixa a varredura criar dados; um servidor real nunca diz isso) e
  `SKIP_WHATSAPP_SESSIONS=1`; a varredura de telas (`smoke-pages.js`) também lê `SKIP_WHATSAPP_SESSIONS=1` **no ambiente do próprio script**
  (para preparar uma conversa de teste sem abrir sessão de WhatsApp) e precisa do `vite preview` em 3000 (`npx vite build` antes).
- **Testes que falham de vez em quando:** quando um trabalho de ponta a ponta falha no GitHub, o log da API de teste fica no
  arquivo `log-api-<script>` (guardado por 3 dias; como o repositório é público, antes de guardar são removidos `Authorization`, `Bearer`,
  cookies, `jrt=` e tokens: `backend/scripts/e2e-logs.js`, com teste). Uma chamada GET/HEAD que levou `ECONNRESET` é repetida uma vez e aparece no relatório
  ("ECONNRESET repetidos"); POST/PUT/DELETE nunca são repetidos. Nenhum teste é pulado nem tem tentativa automática do trabalho inteiro.

## Por que existe a verificação de leitura tardia de evento

O React 16 reaproveita o objeto de evento depois que o tratador termina. Ler `e.target.value` dentro de uma função
que roda depois (um `setX(x => ...)`, um `setTimeout`, um `.then`, ou depois de um `await`) dá
`Cannot read properties of null (reading 'value')` e derruba a tela. Foi a causa da queda de Afiliados.

Correção: ler o valor antes (`const v = e.target.value; setF(x => ({ ...x, [k]: v }))`) ou chamar `e.persist()` no
começo do tratador. Uma linha que está correta de propósito pode levar o comentário `// lazy-event-ok`.

## Quedas que ficam registradas

Toda tela que cai, parte de tela (aba, grupo de configurações, bloco) que cai e erro que escapa do React
(promessa sem tratamento, erro de script) é gravado em Configurações → Erros de tela, com o mesmo código curto que a
pessoa vê na tela.

## Regras de interface que já quebraram

- Diálogos novos entram pelo componente `Portal` de `pages/Analysis/orig.js` (desenham direto no `body`). Dentro de uma
  página animada, `position: fixed` é medido a partir da página, e o diálogo sai do lugar.
- Os ícones vêm do `lucide-react` 0.292: `HelpCircle` (não `CircleHelp`), `User` (não `UserRound`).
- Resposta de API que não é o formato esperado (um `200` com HTML durante um deploy) não pode derrubar a tela:
  normalize ao receber (`Array.isArray(x) ? x : []`).

## O que o GitHub roda sozinho (`.github/workflows/checks.yml`)

A cada envio para `main` e a cada pull request:

| Trabalho | O que faz |
|---|---|
| `verificar` | `tsc`, textos em português, auditoria de rotas, testes de unidade, build do frontend, verificador de leitura tardia de evento e variáveis inexistentes (ESLint `no-undef`) |
| `api-ponta-a-ponta` | `channels-e2e.js`: a API inteira contra WhatsApp/Telegram/Efí simulados, num banco descartável (Postgres 16) |
| `api-ponta-a-ponta` (2º passo) | `assign-e2e.js`: atribuição, envio humano, concorrência, outbox e tempo real da responsabilidade pela conversa |
| `telas` | sobe a API e o build de produção do frontend e roda `smoke-pages.js` como administrador, coordenação, consultor e tutor, digitando nos formulários; falha se alguma tela cair, der erro de script ou 5xx |

Quando um trabalho falha, o relatório da varredura e o fim do registro da API aparecem no final do trabalho `telas`.

## Regras que já evitaram queda de tela

- **Uma conexão em tempo real por conjunto de salas.** `openSocket(chave)` (`services/socket-io.js`) devolve uma
  alça sobre uma conexão compartilhada. Quem entra nas mesmas salas usa a mesma chave: `"notification"`,
  `` `tickets:${status}` ``, `` `chat:${ticketId}` ``; quem não entra em sala usa a conexão `"global"` (sem argumento).
  Não junte chaves diferentes: o servidor entrega eventos por sala e as listas de conversas dependem disso. No console,
  `window.__socketStats()` mostra as conexões abertas e quantos componentes usam cada uma.
- **Listas de usuários inteiras:** `/users` responde 20 por vez; use `fetchAllUsers()` (`utils/fetchAllUsers.js`) em
  qualquer seletor.
- **Coordenação = administração** nas guardas do servidor: use `isManagerRole(...)`, não `profile === "admin"`. Só
  administradores são protegidos da coordenação (criar, promover, editar e excluir).
- **Status ou formato que a tela não conhece não derruba a tela:** use `statusMap[x] || padrão`, `data.contact || {}`,
  `Array.isArray(x) ? x : []`.
- **Sondagens** (`setInterval`) só rodam com a aba visível.

## Erros de tela por versão

Configurações → Erros de tela (só o administrador) → Resumo agrupa a mesma falha (tela + mensagem), mostra quantas vezes, quantas pessoas e
em quais versões do código. "Esconder o que só aconteceu em versões antigas" separa defeito vivo de aba que ficou aberta
antes da atualização. "Marcar como corrigido" guarda a decisão da equipe.
