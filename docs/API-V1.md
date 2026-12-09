# API v1 (integrações)

Rotas em `/api/v1` (`backend/src/routes/apiV1Routes.ts`), autenticadas por token no cabeçalho `Authorization: Bearer <token>`
(`middleware/isAuthApi.ts`). Os tokens são criados pelo administrador em **Configurações > API e webhooks** (`/configuracoes?secao=integracoes`; o endereço antigo `/integrations` leva para lá).

## Tokens

- Cada token tem **escopos** (o que pode fazer), **polos** (opcional: sem polo escolhido, lê todos) e **validade** (1 a 365 dias,
  90 se não escolher). Sem escopo o token não é criado.
- O token aparece **uma única vez**, na criação. O banco guarda só o **SHA-256** (`ApiTokens.tokenHash`) e os 9 primeiros caracteres
  (`tokenPrefix`) para reconhecer na tela. A coluna `token` fica vazia.
- Token vencido recebe `401 ERR_API_TOKEN_EXPIRED`. Sem o escopo da rota: `403 ERR_API_TOKEN_SCOPE`.
- O último uso (`lastUsedAt`) e o **uso por rota** (`ApiTokens.usage`: método e rota, quantas vezes e a última vez; nunca a consulta, o
  corpo, o IP ou dados de pessoas, `helpers/ApiUsage.ts`) são gravados no máximo uma vez por minuto por token. A tela API e webhooks
  mostra "Usado em: …"; o token de Configurações mostra o mesmo em Configurações → Integração.
- **Tokens antigos** (criados antes dos escopos): a migração `20270101000102-hash-api-tokens` troca o texto pelo hash e dá acesso
  total (`["*"]`, sem validade, sem limite de polo), marcados `legacy` ("antigo" na tela). Recomendação: trocar cada um por um token novo
  com só o que a integração usa e excluir o antigo.
- **Token único de Configurações** (`Settings.userApiToken`): continua aceito, com acesso total, enquanto a chave
  `api_legacy_token_enabled` estiver ligada (padrão: ligada, para não parar integração desconhecida). O administrador desliga em
  Configurações → Geral → Integração, que mostra o aviso e o último uso. Rotas: `GET/PUT /api-tokens/legacy` (só administrador).

## Escopos e rotas

| Rota | Escopo | Com polos no token |
|---|---|---|
| `GET /leads?etapa=&funil=&responsavel=&atualizadoDesde=&pagina=&limite=` | `leads:read` | só leads desses polos; traz `customFields` (pelo código) e `pipelineId`; o total vem no cabeçalho `X-Total-Count` |
| `PATCH /leads/:id` | `leads:write` | só lead desses polos (de outro polo: `404`, como se não existisse); `ownerId` só de quem está nesses polos |
| `POST /leads/:id/etapa` | `leads:write` | só lead desses polos |
| `POST /leads/lote` | `leads:write` | cada item segue a regra do `POST /leads` (resposta `202 {"aceito": true}` por item) |
| `GET /leads/:id/tarefas`, `POST /leads/:id/tarefas`, `POST /leads/:id/tarefas/:taskId/concluir` | `tasks:read` / `tasks:write` | só lead desses polos; a tarefa só para quem está nesses polos |
| `GET /leads/:id/notas`, `POST /leads/:id/notas` | `notes:read` / `notes:write` | só lead desses polos |
| `GET /eventos?desde_id=&desde=&limite=` | `events:read` | só mudanças de leads desses polos |
| `POST /leads` | `leads:write` | o lead nasce num dos polos do token (`poloId` no corpo; obrigatório se o token tem mais de um polo, `422 ERR_API_TOKEN_POLO_REQUIRED`; `poloId` fora dos polos `403`), já antes de qualquer aviso, webhook (`lead.created` traz `poloId`) ou fluxo; a cidade não muda esse polo; sem `ownerId`, o rodízio só usa consultores dos polos do token. `stageId` só de etapa aberta (`422 ERR_API_STAGE_NOT_ALLOWED`) e `ownerId` só de quem está nos polos do token (`422 ERR_API_OWNER_NOT_ALLOWED`). **A resposta é sempre `202 {"aceito": true}`**, seja pessoa nova, do próprio polo ou de outro polo (por telefone, e-mail ou CPF): o token não descobre quem existe. A pessoa de outro polo (ou sem polo) não é alterada, e a administração recebe o aviso "possível lead duplicado" |
| `GET /contacts` | `contacts:read` | só contatos que são lead desses polos |
| `POST /contacts` | `contacts:write` | cria contato novo; só altera contato que é lead dos polos do token (os outros não são alterados, e a administração é avisada); **a resposta é sempre `202 {"aceito": true}`** |
| `GET /tickets` | `tickets:read` | só conversas das filas desses polos; sem o texto das mensagens |
| `GET /connections` | `connections:read` | todas (sem dado pessoal) |
| `POST /messages/send` | `messages:send` | só para número de lead desses polos (`403 ERR_API_TOKEN_POLO`); a rota antiga `/api/messages/send` segue a mesma regra e ainda exige conexão de um desses polos (veja abaixo) |
| `GET /indicadores?de=&ate=&polo=` | `indicators:read` | só esses polos; `polo` fora deles: `403 ERR_API_TOKEN_POLO` |
| `GET /leituras?limite=` e `POST /leituras/:id` | `readings:work` | só leituras de leads desses polos (as sem polo ficam para tokens de todos os polos) |
| `POST /billets/collect/windows/:id/events` | `billets:collect` | **só** o agente de coleta dos boletos (ESP-024): o escopo sozinho e **um único polo**, o da janela; o acesso total (`*`) **não vale** aqui; só o campo `event`; nada é lido (veja `docs/BOLETOS.md`) |
| `POST /insights` | `insights:write` | grava para a gestão geral; **não é filtrada por polo** (veja "Recomendações do OpenBot") |
| `POST /mcp` (servidor MCP) | qualquer token válido conecta; cada ferramenta pede o escopo da rota equivalente | as mesmas regras de polo das rotas (veja "Servidor MCP") |

### Trabalho no CRM pela API (alterar, mover, tarefas, notas, lote e eventos)

Um lead de outro polo responde `404 ERR_LEAD_NOT_FOUND`, igual a um lead que não existe: o token não descobre quem existe fora dos seus polos.

- **`PATCH /leads/:id`**: altera `name`, `email`, `source`, `courseId`, `ownerId`, `city`, `state`, `utm*` e `customFields`
  (`{"codigo": valor}`, conferidos como na tela: opção fora da lista dá `400`). CPF e telefone não mudam pela API. Sem nenhum campo
  conhecido: `400 ERR_API_NOTHING_TO_CHANGE`. Responde `{"lead": {...}}` e manda o webhook `lead.updated` com `changed`.
- **`POST /leads/:id/etapa`**: `{"stageId": 12}` ou `{"chave": "proposal"}` (a chave da etapa dentro do funil do lead). Etapa de
  perda pede `lostReason` (`422 ERR_LOST_REASON_REQUIRED`). A API **nunca matricula** e não tira um aluno matriculado de "Matriculado", nem um lead que está numa etapa de ganho sem matrícula (ganho registrado pela gestão), nem para uma etapa aberta nem para uma etapa de perda
  (`422 ERR_API_STAGE_NOT_ALLOWED`; a perda zeraria a matrícula, fecharia as tarefas e cancelaria o bônus do afiliado): a matrícula é confirmada só no sistema. Campo obrigatório da etapa faltando:
  `422 ERR_LEAD_FIELD_REQUIRED` com a lista dos campos. Etapa que exige tarefa concluída: `422 ERR_STAGE_TASK_REQUIRED`; motivo de perda que pede
  justificativa sem `lostNote`: `422 ERR_LOST_NOTE_REQUIRED`.
- **Tarefas**: `POST /leads/:id/tarefas` com `title`, `dueAt` (ISO), `type` (ligar, whatsapp, email, visita, proposta, documentos,
  matricula, outro) e `userId` opcional (sem ele, o responsável do lead). `?abertas=1` lista só as abertas. Concluir:
  `POST /leads/:id/tarefas/:taskId/concluir`.
- **Notas**: `POST /leads/:id/notas` com `text` (até 2.000 caracteres). O `GET` e o webhook `note.created` trazem **só as notas comuns**:
  as escritas por uma pessoa na tela do lead e as gravadas pela API. As notas que o sistema escreve **nunca saem**: o resumo da conversa
  no repasse entre equipes, o resumo da IA (com nome e telefone), os protocolos da tutoria, a nota do agente de IA e as notas internas das
  conversas. Notas da tela anteriores a esta regra (sem a marca de autoria) também não saem.
- **Lote**: `POST /leads/lote` com `{"leads": [{"request_id": "a1", "name": "...", "phone": "..."}, ...]}`, até 100 por vez (no
  máximo 10 lotes por minuto). Cada item tem a sua resposta em `results`, na mesma ordem, com o seu `request_id`: `201` (criado),
  `200` com `"merged": true` (caiu num lead que já existia) ou o erro do item. Um item com erro não para os outros.
- **Eventos**: `GET /eventos` devolve as mudanças de etapa, de responsável e de campos (`kind`: `stage`, `owner`, `field`), com `from`,
  `to`, `at` e `by` (`pessoa`, `api` ou `sistema`), das mais antigas para as mais novas. Leia de onde parou com
  `?desde_id=` (o `next_desde_id` da resposta anterior); `more: true` quer dizer que há mais.
  - `from` e `to` dos **campos** (nome, e-mail, cidade, campos personalizados, curso, origem) só vêm para um token que também tem
    `leads:read`; sem ele, o evento diz só o campo e quando mudou. Etapa e responsável (ids) vêm sempre.
  - Depois de um apagamento a pedido do titular (LGPD), os valores pessoais antigos viram `"apagado"` no registro.
- **Números da consulta** (`limite`, `pagina`, `desde_id`): inteiros (`limite` e `pagina` a partir de 1). Outro valor responde
  `400 ERR_API_INVALID_NUMBER`; acima do máximo da rota vale o máximo.

### Webhooks: eventos novos e pausa automática

Eventos novos: `task.created`, `task.done`, `note.created` (além de `lead.merged` e `ticket.closed`).
- **`note.created` só chega a um webhook que marca esse evento**: "Todos os eventos" (`*`) não o inclui, porque leva texto livre.
- **Respostas do aluno nas 48 horas depois de um boleto** (a mesma janela que as tira da IA) **não saem** no `message.received`.

Um webhook que falha
**20 vezes seguidas** fica **pausado por 1 hora**: as entregas esperam (não se perdem e não gastam tentativas), a administração recebe
um aviso e ele volta sozinho. Uma entrega que dá certo zera a contagem. Em Integrações > Webhooks aparece "Pausado até HH:MM" com o
botão "Retomar agora".

### Rota antiga `POST /api/messages/send` (legado)

Continua existindo para as integrações antigas (corpo: `number`, `body`, `whatsappId` opcional, `medias` opcional), mas agora passa
pelo mesmo portão de `POST /api/v1/messages/send`, **antes** de salvar arquivo, criar contato ou abrir conversa:

- limite por token, o mesmo balde da v1 (120 por minuto; acima disso `429` com `Retry-After`);
- escopo `messages:send` (sem ele, `403 ERR_API_TOKEN_SCOPE` e nada é criado nem enviado);
- token com polos: o número precisa ser de um lead desses polos e a conexão (`whatsappId`, ou a padrão se omitido) precisa atender uma
  fila de um desses polos; senão `403 ERR_API_TOKEN_POLO` (conexão que não existe: `404 ERR_NO_WAPP_FOUND`).

Tokens de todos os polos e o token antigo de Configurações (acesso total) enviam como antes. A rota nova é a v1: prefira-a.

As respostas trazem só os campos que a integração usa: lead sem CPF, endereço, notas nem histórico; conversa sem texto.
Tokens de todos os polos (sem polo escolhido) continuam com as respostas de antes em `POST /leads` (`201/200` com `id`) e
`POST /contacts` (`201/200` com `id` e `created`), por compatibilidade com as integrações em uso.

### Recomendações do OpenBot para a gestão (`POST /insights`)

Escopo `insights:write` ("Gravar avisos e recomendações para a gestão"). O OpenBot grava avisos sobre a operação inteira (por exemplo,
"a origem X caiu 40% na semana"); **só a administração** os vê: um aviso no sino (marcado "OpenBot") e o bloco "Recomendações do
OpenBot" em Estatísticas → Agora, abaixo de "Alertas e oportunidades". Coordenação, consultor e tutor não recebem nem veem.
Token com polos escolhidos também grava; as recomendações **não** são filtradas por polo (são da gestão geral).

Corpo (exemplo fictício):

```json
{ "kind": "indicador", "level": "warning", "title": "Origem Instagram caiu 40% na semana",
  "body": "Os contatos da origem Instagram caíram 40% em relação à semana anterior.",
  "link": "/estatisticas", "dedupeKey": "origem-instagram:2026-11-26", "expiresInDays": 7 }
```

- `kind`: `indicador`, `oportunidade`, `risco` ou `operacao`. `level`: `info` (padrão), `warning` ou `urgent`.
- `title` até 120 e `body` até 400 caracteres, **texto puro** (a tela não lê HTML nem Markdown). `link` opcional: só um caminho interno da
  lista (`/crm`, `/crm/painel`, `/crm/tarefas`, `/crm/matriculas`, `/crm/metas`, `/crm/metas-polos`, `/crm/retencao`, `/estatisticas`,
  `/estatisticas/captacao`, `/estatisticas/tutoria`, `/gestao-comercial`, `/connections`, `/reports`, `/integrations`); endereço externo,
  `javascript:` ou outro caminho: `400 ERR_INSIGHT_INVALID_LINK`.
- `dedupeKey` (obrigatório, até 160: letras, números, `:`, `.`, `_`, `-`; convenção `tema:AAAA-MM-DD`): o mesmo assunto em vigor vale uma
  vez só. Repetir a chave devolve `200 {"duplicado": true}` sem criar linha nem aviso (o conteúdo não muda). Um assunto novo usa chave nova.
  `expiresInDays` de 1 a **7** (padrão 7): uma recomendação é da semana; se ainda valer depois, o OpenBot envia de novo.
- **"Sem dados de pessoas" é regra de uso do OpenBot; a validação do servidor é só a rede de proteção.** Ela barra telefone, e-mail,
  CPF, RGM, endereço da internet e qualquer sequência de 8 dígitos ou mais, mas **não** reconhece nome de pessoa (aluno, consultor ou lead),
  códigos curtos (id de lead, protocolo), nem esconde dígitos escritos por extenso, de largura total ou separados um a um. Por isso o OpenBot
  deve enviar só totais, percentuais e tendências; quem lê (só a administração) deve tratar o texto como dado, nunca como instrução.
- **Sem dado pessoal, conferido no servidor:** título ou texto com telefone (8 dígitos seguidos ou escrito com separadores), e-mail ou
  qualquer `@`, CPF, RGM ou endereço da internet: `400 ERR_INSIGHT_PERSONAL_DATA` e nada é gravado. Totais, percentuais e números com
  separador de milhar passam ("1.250.000"). É a última defesa: envie só agregados.
- Resposta `201 {"aceito": true}` (sem id). Limites: os 120 por minuto de todo token, mais **30 gravações por hora por token** (`429
  ERR_TOO_MANY_REQUESTS`) no máximo **8 em vigor por token** (`429 ERR_INSIGHT_TOKEN_LIMIT`; os tokens antigos de acesso total contam como um só) e **20 em vigor** no painel (`429 ERR_INSIGHT_LIMIT`, com `Retry-After`): um token sozinho não toma o painel.
- O administrador pode **dispensar** cada uma (`PUT /openbot-insights/:id/resolve`) ou **todas de uma vez** (`PUT /openbot-insights/resolve-all`, botão "Dispensar todos" com confirmação), só administrador: some do painel e a linha
  fica. Dispensadas ou vencidas há mais de 30 dias são apagadas pela limpeza noturna.
- **O sino toca uma vez por ocorrência:** o aviso do sino usa a chave do assunto mais o id da linha. O mesmo assunto ainda em vigor
  (resposta `200 duplicado`) não toca de novo; o assunto que volta depois de dispensado ou vencido é uma ocorrência nova e toca de novo.
  Para um aviso novo antes disso, use uma `dedupeKey` diferente (por exemplo com a semana).
- **Quem é administrador:** a mesma definição em tudo (`roleOf` = perfil `admin` ou papel `admin`): recebe o aviso, vê o bloco e dispensa.
- Erros do corpo: `ERR_INSIGHT_INVALID_KIND`, `_LEVEL`, `_TITLE`, `_BODY`, `_DEDUPE`, `_LINK`, `_EXPIRY` (todos `400`).
- **Recomendação ao dono:** criar para o OpenBot um token novo só com `indicators:read` e `insights:write` (hoje o token "API Open Bot" tem
  acesso total, risco aceito em 25/11). A troca depende de decisão do dono; esta rota não a exige.

### Mudança de contrato (tokens com polos)

**A partir desta versão, um token com polos escolhidos não recebe mais o id do que foi criado** em `POST /leads` e `POST /contacts`:

| Rota | Antes (token com polos) | Agora (token com polos) | Token de todos os polos, antigo ou de Configurações |
|---|---|---|---|
| `POST /leads` | `201` (novo) ou `200` (já existia) com `{ created, lead: { id, stageId, poloId } }` | sempre `202 {"aceito": true}`, sem id | sem mudança (`201/200` com o lead) |
| `POST /contacts` | `201/200` com `{ id, created }` | sempre `202 {"aceito": true}`, sem id | sem mudança (`201/200` com `id` e `created`) |

- **Por quê:** com o id (ou a diferença entre `201` e `200`) o token descobria se a pessoa já existia, inclusive em outro polo.
- **O que a integração precisa fazer:** tratar `202` como sucesso e não depender do id na resposta. Para achar o lead depois, use
  `GET /leads` (só os leads dos polos do token) com o telefone ou o e-mail enviados.
- **Quem avisar:** o responsável por cada integração que usa um token com polos e lê o id da resposta. Os tokens de todos os polos,
  os antigos e o de Configurações continuam com a resposta de antes (e, por isso, ainda permitem descobrir se a pessoa existe).

## Servidor MCP: operar pelo Claude (`POST /api/v1/mcp`)

Um servidor MCP (Model Context Protocol) sobre esta mesma API, para o Claude trabalhar no CRM a pedido de uma pessoa
(`controllers/ApiV1McpController.ts`, `services/McpServices/`). Usa **os mesmos tokens** (`Authorization: Bearer <token>`), os mesmos
escopos, os mesmos polos e o mesmo limite de 120 chamadas por minuto por token. Na tela: **Configurações > API e webhooks**, bloco
"Operar pelo Claude" (só administrador, como os tokens), com o endereço e a configuração para copiar; o servidor nunca mostra um token, a
pessoa cola o seu no lugar de `COLE_SEU_TOKEN_AQUI`.

- **Transporte:** HTTP "Streamable", sem sessão e sem fluxo de eventos: uma mensagem JSON-RPC 2.0 por `POST`, uma resposta JSON.
  Métodos: `initialize` (versões `2025-06-18`, `2025-03-26`, `2024-11-05`), `ping`, `tools/list` e `tools/call`. Uma notificação (sem
  `id`) recebe `202` sem corpo; lote (lista de mensagens) recebe `400`; `GET /mcp` recebe `405`; método desconhecido `-32601`; ferramenta
  desconhecida ou argumento fora do esquema `-32602`. Token ausente, errado ou vencido: `401`, como no resto da API.
- **`tools/list`** mostra só as ferramentas dos escopos do token. Chamar uma ferramenta sem o escopo devolve um resultado com `isError`
  e o texto "Este token não tem permissão…" (`ERR_API_TOKEN_SCOPE`), sem executar nada. Os erros do negócio (lead de outro polo, etapa
  não permitida, data inválida) voltam do mesmo jeito, em português e com o código.

| Ferramenta | Escopo | O que faz |
|---|---|---|
| `buscar_lead` | `leads:read` | Procura pelo pedaço do nome (3 letras ou mais) ou do telefone (4 dígitos ou mais), até 20, só nos polos do token. Devolve id, etapa, funil, polo, curso, id do responsável, se é matriculado, datas e o link `/crm?lead=<id>`. **Nunca** nome, telefone, e-mail, CPF, endereço, anotações ou campos personalizados (`leadSummary`, lista fechada). |
| `mover_etapa` | `leads:write` | O mesmo `POST /leads/:id/etapa` (`moveLeadStage`): por `etapaId` ou `chave`; perda pede `motivoPerda`. |
| `criar_tarefa` | `tasks:write` | O mesmo `POST /leads/:id/tarefas` (`createLeadTask`): `titulo`, `prazo` (ISO), `tipo`, `responsavelId` opcional (dos polos do token). |
| `ver_funil` | `leads:read` | Quantos leads há agora em cada etapa de um funil (o padrão, sem `funilId`), só dos polos do token. |
| `ver_metas` | `indicators:read` | A meta do semestre atual por polo (alvo, feito, falta, percentual e previsão), a mesma de Metas dos polos (`buildPoloBoard`), só os polos do token. |
| `ler_conversa` | `readings:work` | As últimas 40 mensagens da conversa mais recente do lead, **pseudonimizadas pelo mesmo código da fila de leituras** (`maskedConversation` em `ReadingServices/Queue.ts`): nomes do contato, do consultor e do lead viram `[NOME]`; CPF, telefone, e-mail e números de 6 dígitos ou mais viram marcadores. |

- **Nunca matricula ninguém.** Nenhuma ferramenta confirma matrícula: `mover_etapa` recusa a etapa de matrícula (ganho) e não devolve um
  aluno (ou lead em etapa de ganho) para uma etapa aberta ou de perda (`ERR_API_STAGE_NOT_ALLOWED`), como a rota da API.
- **Polos:** um lead de outro polo responde "Lead não encontrado nos polos deste token" (`ERR_LEAD_NOT_FOUND`), igual a um lead que não
  existe.
- **Dados pessoais:** a conversa sai só pseudonimizada, como em `GET /leituras` (decisão do dono, issue #201 e PR #205), e por isso pede o
  mesmo escopo `readings:work`. Qualquer campo novo numa ferramenta passa pela mesma regra e tem teste. O registro de erros grava só o
  nome da ferramenta e o código, nunca os argumentos.
- **Token recomendado:** um token só para o Claude, com os escopos das ferramentas que a pessoa vai usar, os polos dela e validade curta.
- **Como conectar (Claude Code):**

```bash
claude mcp add --transport http ingressa "$API/api/v1/mcp" --header "Authorization: Bearer COLE_SEU_TOKEN_AQUI"
```

- Testes: `tests/channels/mcp-server.test.ts` (envelope, 401, escopo e polo de cada ferramenta, pseudonimização do lead e da conversa,
  `mover_etapa` recusando a matrícula) e o caso MCP de `npm run test:security`.

## Migração dos tokens antigos (sem parar integração)

1. Em API e webhooks, veja os tokens marcados "antigo" e o "Usado em" de cada um; em Configurações → Integração, o do token de
   Configurações. Isso diz qual integração depende de qual token e de quais rotas.
2. Para cada integração, crie um token novo com só os escopos dessas rotas, os polos dela e validade (até 365 dias).
3. Troque o token na integração e confira, no dia seguinte, que o antigo parou de ser usado (o "Último uso" não muda mais).
4. Exclua o token antigo. Quando o token de Configurações não tiver uso recente, desligue-o.
5. Ninguém precisa ver o token antigo: ele existe só como hash.

**Backups com chaves antigas:** os dumps do banco feitos antes da migração `20270101000102` têm os tokens antigos e o token de
Configurações em texto. Eles ficam em `/opt/backups` (dono `root`, permissão 600), saem pela rotação de backups e podem existir na
cópia externa (`deploy/vps/offsite.sh`). A medida que resolve: depois da troca acima, excluir os tokens antigos e trocar o token de
Configurações. A partir daí os dumps antigos têm só chaves que não valem mais. Até lá, os backups devem ser tratados como segredo.

## Indicadores consolidados (`GET /indicadores`)

Para o OpenBot: **só totais e códigos**, sem nome, telefone, e-mail, CPF, RGM, nota ou texto de conversa
(`services/IndicatorServices/Indicators.ts`). Período `de`/`ate` (AAAA-MM-DD) de até **93 dias** (`400 ERR_API_PERIOD_TOO_LONG`);
`polo` opcional. Sem limite de polo no token, vem também o grupo `poloId: null` (leads ainda sem polo).

Datas inexistentes (por exemplo `2026-02-31`) recebem `400 ERR_INVALID_PERIOD`.

**Segredo dos códigos dos consultores:** o HMAC usa `API_PSEUDONYM_SECRET` (recomendado: um segredo próprio, longo e aleatório)
ou, na falta dele, o `JWT_SECRET`. **Sem nenhum dos dois, a rota falha fechada:** `503 ERR_API_PSEUDONYM_SECRET_MISSING`, antes de
ler qualquer número (com chave vazia, os códigos poderiam ser refeitos testando os ids). Trocar o segredo troca todos os códigos.

Por polo (`poloId`, `codigo`):

| Bloco | Regra (a mesma da tela) |
|---|---|
| `leads.porOrigem`, `leads.porEtapa` | Painel do CRM / Captação (`/crm/metrics`): leads criados no período, sem histórico |
| `primeiraResposta.medianaMinutos` | mediana, em horário comercial, de criação até o primeiro contato, dos mesmos leads |
| `followUps.vencidos`, `followUps.tarefasVencidas` | follow-up já passado (lead aberto) e tarefas abertas vencidas (agora, não do período) |
| `matriculasRealizadas` | `EnrollmentController.index` (Matrículas realizadas): total, dentro da meta, com print |
| `metas` | meta do **semestre atual** (`buildPoloBoard`), não do período pedido: `doCrm` e `ajustesManuais` (total, sem mês, por mês) separados, canceladas. **`metas.feito` = `doCrm` + `ajustesManuais.total`** (inclui o que foi digitado à mão nas Metas); para conversão use `matriculasRealizadas` ou `doCrm` |
| `revisaoConsultores` | `ConsultantReviews` do período, por **código opaco do consultor** (`c_` + 10 caracteres, HMAC com o segredo do servidor): o mesmo consultor tem o mesmo código no mesmo token e outro código em outro token; nunca o id nem o nome. Objeções levantadas/tratadas, etapas com dificuldade e puladas |

**`origem` e `etapa` são texto livre** (`Leads.source`, gravado também pela API e pela importação; o nome da etapa é digitado na
configuração do funil). A garantia de nenhum dado pessoal vale para os campos e para as pessoas da base, não para um texto que
alguém digite como origem ou etapa.

**Limites e cache:**
- Toda rota de `/api/v1` aceita até **120 chamadas por minuto por token** (`API_V1_RATE_MAX`). Os indicadores aceitam até
  **20 por minuto** (`API_V1_INDICATORS_RATE_MAX`). Acima disso: `429 ERR_TOO_MANY_REQUESTS` com `Retry-After`. O limite de um
  token não afeta outro.
- A mesma pergunta (token, período e polo) é respondida do cache por **60 s** (`API_INDICATORS_CACHE_MS`; `geradoEm` mostra quando
  foi calculada). A chave do cache leva o token, os escopos e os polos: um token nunca recebe a resposta calculada para outro.
- **Desempenho:** cada lista é agrupada por polo uma vez (não por polo × linhas). Com um polo pedido, Matrículas realizadas lê só esse
  polo. A revisão dos consultores lê só os leads dos polos pedidos.

`conexoes`: id, canal, função (`atendimento`, `tutoria`, `pessoal`…), conectado, estado, qualidade (verde/amarela/vermelha, lida do
aviso da conexão) e validade do token da Meta (data e dias). Nunca o nome da conexão nem o token. Com polos no token, só as conexões
que atendem filas desses polos.

## Fila de leituras (`GET /leituras`, `POST /leituras/:id`): o OpenBot faz o trabalho que gastaria tokens
Em Integrações, "Leituras das conversas", a administração escolhe quem lê as conversas: a IA do sistema (o modelo mais barato) ou o
OpenBot pela API. Com o OpenBot, a IA do sistema lê só o que ficar esperando mais do que as horas escolhidas (padrão 6).

As leituras são de três tipos:
- `importacao`: uma conversa copiada do celular de um consultor (WhatsApp por QR Code). Diz se é lead, se já se matriculou, se parou ou desistiu e por quê. Na mesma resposta, `avaliacao` traz como o consultor atendeu (notas de 0 a 10, grade, proposta, retorno, transferência e até 3 códigos do que melhorar), no formato que as `instrucoes` pedem; sem `avaliacao`, a leitura vale igual e só não conta como avaliada (veja `docs/WHATSAPP-NUMEROS.md`).
- `resultado`: a conversa de um lead que se matriculou ou se perdeu. Diz o motivo, as objeções, o que ajudou e o que faltou.
- `revisao`: a revisão diária da conversa de um consultor. Diz as objeções e as etapas com dificuldade ou puladas.

**Pegar:** `GET /api/v1/leituras?limite=10` (até 50) devolve `{"leituras": [{"id", "tipo", "instrucoes", "conversa", "reservadaAte"}]}`.
- Cada leitura fica reservada para o token por 30 minutos.
- `conversa` vem pseudonimizada: nomes viram `[NOME]`; CPF, telefone, e-mail e qualquer número longo viram marcadores.
- Com as leituras desligadas (Integrações), a lista vem vazia.
- O texto não é guardado no sistema.

**Responder:** `POST /api/v1/leituras/:id` com `{"resposta": {...}, "modelo": "nome do modelo"}`, onde a resposta é o JSON que `instrucoes` pede.
- A resposta passa pela mesma validação e faz o mesmo que a resposta da IA do sistema: lead no funil com o resumo, "Matrícula a confirmar" com o RGM sugerido (a leitura nunca matricula), etapa e motivo de perda.
- Respostas de erro:
  - `422 ERR_READING_BAD_ANSWER`: a resposta está fora do formato; a leitura volta para a fila e, depois de 3 tentativas, é descartada;
  - `409 ERR_READING_NOT_CLAIMED`: a reserva venceu ou é de outro token;
  - `409 ERR_READING_DONE`: a leitura já foi respondida.

```bash
curl -H "Authorization: Bearer $TOKEN" "$API/api/v1/leituras?limite=5"
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"resposta":{"e_lead":true,"situacao":"em_andamento","curso":"Pedagogia","etapa":"proposal","objecao":"nenhuma","motivo":"","resumo":"Quer Pedagogia e pediu a proposta.","proximo_passo":"Enviar a proposta"}}' \
  "$API/api/v1/leituras/123"
```

A tela de Integrações mostra quantas leituras cada um fez e quantos tokens o OpenBot economizou: a média de tokens das leituras da IA do
sistema vezes as leituras feitas pelo OpenBot. Mandar as conversas pseudonimizadas ao OpenBot é decisão do dono registrada pela coordenação em 26/11 (issue #201 e PR #205; ver `AGENTS.md`).

## Testes

- Unidade: `backend/tests/channels/api-tokens.test.ts` (hash, escopos, validação do token novo).
- Ponta a ponta (`channels-e2e.js`, "old route /api/messages/send…"): sem `messages:send` 403 sem criar nada; token do polo A envia ao lead do polo A pela conexão do polo A; lead de outro polo, conexão sem polo e conexão do outro polo: 403 sem criar contato; conexão inexistente 404; token de todos os polos envia; 429 acima do limite.
- Ponta a ponta (`channels-e2e.js`, "API tokens: scopes, polos, validity…"): token só de leitura recebe 403 em `/messages/send`;
  token do polo A não vê lead do polo B; a mesma resposta `202` para pessoa nova, do polo e de outro polo (telefone e CPF), com a de
  outro polo intacta e o aviso à administração; lead novo nasce no polo do token mesmo com cidade de outro polo; uso por rota
  gravado sem dados de pessoas; token vencido recebe 401; nenhum token em texto no banco; migração dos antigos; token de
  Configurações ligado e desligado, com as rotas usadas.
- Indicadores: `tests/channels/indicators-query.test.ts` (período, polo, código do consultor e a falha fechada sem segredo, na função e
  na rota) e o ponta a ponta "API indicators":
  consultor só como código; o mesmo código no mesmo token e outro em outro token; a segunda chamada igual vem do cache; a 21ª chamada
  no minuto recebe 429 e outro token não é afetado; nenhum campo pessoal
  nem nome, telefone, e-mail, CPF ou RGM de pessoa da base na resposta; escopo e polos; os números batem com Captação, Painel do CRM
  e Matrículas realizadas no mesmo período).

## Reverter

Voltar o código (git revert) **não** devolve os tokens em texto: depois de reverter, os tokens precisam ser criados de novo. O token de
Configurações não muda.

### Limites conhecidos (revisão de 04/12, a decidir)
- **`leads:write`** criava leads; desde a API de trabalho no CRM, também altera, move de etapa e faz lote, nos polos do token. Os tokens
  com esse escopo que já existiam ganharam esse poder. Revise os tokens em API e webhooks ou crie tokens novos com o que cada integração
  precisa (X-4).
- **`customFields`** sai no `GET /leads` e no `PATCH`. Um campo personalizado sensível (documento, saúde, renda) sai pela API sem marcação:
  confira os campos em CRM > Configurações > Campos e listas antes de dar `leads:read` a uma integração (X-5).
- **Entregas de webhook que falharam** (`failed`) não são apagadas pela limpeza, nem pelo apagamento do titular, e guardam o conteúdo
  que levavam (X-6).
