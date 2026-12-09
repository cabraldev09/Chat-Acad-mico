# Analytics comercial: Estatísticas da gestão × Meu desempenho do consultor

Dois ambientes, **uma única fonte**. Quem calcula é `backend/src/services/AnalyticsServices/AnalyticsService.ts`.
As definições de cada indicador estão em `definitions.ts` e saem em `GET /analytics/definitions` (as telas mostram a definição no ícone ⓘ).

| Ambiente | Tela | API | Quem acessa |
|---|---|---|---|
| Estatísticas (gestão) | `/estatisticas` com as abas Visão geral, Mais relatórios, Consultores, Polos e metas e Treinamento (`?aba=`), mais Captação, Atendimento e Tutoria | `GET /analytics/team`, `/analytics/commercial`, `/analytics/process`, `/analytics/consultant/:id`, `/analytics/team/export.csv`, `GET/PUT /analytics/config`, `GET /dashboard` e `GET /stats/overview` (o período de atendimento) | administração (todos) e coordenação (consultores dos seus polos; sem polo vinculado, nenhum) |
| Meu desempenho (consultor) | `/meu-desempenho` | `GET /analytics/me`, `/analytics/me/overview` | cada consultor, **somente os próprios números** (a rota ignora `userId` em URL, query ou cabeçalho) |
| Metas dos polos | Visão geral, Polos e metas e Meu desempenho | `GET /dashboard/polos-progress` | todos os logados: só meta, feito e ritmo de cada polo, sem pessoas; marca os polos de quem vê |

**Visão geral (gestão)** é a tela principal, enxuta (`frontend/src/pages/Statistics/Overview.js`), de cima para baixo:
1. **Filtro:** Este mês, Mês passado ou 90 dias, e o polo (e a universidade, quando há mais de uma).
2. **Seis números**, cada um com a variação contra o período anterior de mesma duração (`GET /analytics/team?compare=1` traz
   `previous.totals` e `previous.polos`): Leads novos, Matrículas, Conversão (em pontos), Taxa paga, Mensalidade contratada (com o aviso
   "estimada" quando veio do curso) e 1ª resposta (cair é bom).
3. **Um gráfico:** matrículas (barras) e taxa paga (linha, em reais) por semana, começando na segunda.
4. **Consultores:** ranking com Matrículas, Conversão, Taxa paga, Mensalidade, 1ª resposta e Nota da IA (média das cinco notas da
   leitura das conversas, `GET /analytics/reading-coaching`). O clique abre o detalhe do consultor.
5. **Polos:** matrículas, taxa paga e conversão de cada polo; o clique filtra.

Tudo o que a visão geral mostrava antes (Resultado do período, Agora, Progresso dos polos, Atendimento e Comercial) está na aba
**Mais relatórios** (`?aba=mais`).

**Detalhe do consultor** (`components/analytics/ConsultantDetail.js`, de `GET /analytics/consultant/:id`, campo `detail`), em quatro blocos:
- **Resultado:** matrículas, taxa paga, mensalidade contratada e a meta, quando há.
- **Funil dele:** em cada etapa, leads que entraram (barra escura) ao lado da média por consultor da equipe (barra clara), quantos ele perdeu
  ali, a perda dele e a da equipe, e os motivos de perda do CRM (`Leads.lostReason`, pela etapa de onde o lead saiu para a perdida). A etapa
  onde ele mais perde (mais leads perdidos; empate, maior perda) fica em vermelho. Mesmas mudanças de etapa do Win-Loss
  (`AnalyticsServices/ConsultantFunnel.ts`). A equipe é quem a gestão vê; no Meu desempenho, todos os consultores (só a média sai).
- **Como trabalha:** 1ª resposta, resposta ao lead (mediana e no prazo), retorno ao lead (da leitura das conversas), propostas enviadas e
  abertas, processo seguido e as etapas que mais pula.
- **O que treinar:** os 3 pontos a melhorar mais frequentes com o "como fazer", onde perde (até 3 etapas com os motivos) e onde matricula,
  com o que fez nas conversas que viraram matrícula (enviou a proposta, a grade, fez o retorno). A etapa vem do CRM (a etapa de onde o lead
  saiu para perdido ou matriculado; senão, a atual), nunca da IA.

O Meu desempenho mostra os blocos Resultado, Funil e O que treinar do próprio consultor (`GET /analytics/me/overview`, campo `detail`).

## Dinheiro: taxa paga e mensalidade contratada (`AnalyticsServices/Revenue.ts`)
- **Taxa paga** (`feePaid`): soma de `Payments` com `kind = 'matricula'`, `status = 'paid'` e `paidAt` dentro do período, pelo valor pago
  (`paidAmount`, senão `amount`: `CommissionRules.grossOf`), para o dono do lead (`Leads.ownerId`). Em aberto, cancelada, vencida ou paga
  fora do período não conta. Somada centavo por centavo.
- **Mensalidade contratada** (`monthlyContracted`): para cada matrícula do período (a mesma regra de Matrículas: `Leads.wonAt` no curso do
  lead, mais cada curso extra de `LeadEnrollments.enrolledAt`, sem contar duas vezes), a `firstMonthly` da última proposta aceita daquele
  curso, senão a última enviada (rascunho e recusada não contam). Sem proposta, a `monthlyFee` do curso, contada em `monthlyEstimated`.
- **Leads novos** (`newLeads`): leads da pessoa que chegaram no período (`helpers/LeadOrigin`), sem a carteira importada.
- Os três entram em `Metrics`, nos totais da equipe e de cada polo e na exportação; `series` ganha `feePaid` por dia.

**Treino semanal:** o aviso do consultor traz também "Estudar: <ponto a melhorar mais frequente>" e "Treinar na etapa: <etapa onde mais
perdeu>", com números do banco.

**Meu desempenho (consultor)**, de cima para baixo: resultados do período com a linha dia a dia e a comparação com o período
anterior; a meta em anel; o que foi feito hoje; o que fazer agora; os demais resultados; os leads no funil; as orientações.
As metas de todos os polos e de todos os consultores ficam em **Metas**, no menu lateral, aberto a toda a equipe (por polo e por
consultor; só a gestão edita, e "Matrículas realizadas" continua só da gestão). `GET /goals` é lido por qualquer perfil logado;
criar, alterar e excluir continuam com a gestão.

**Visual:** os painéis usam o kit de `frontend/src/components/peak` sobre um fundo cinza neutro (`#f0f2f5`, o fundo padrão do
sistema). No topo, até quatro `PeakChart` (o cartão escuro do Peak Chart, de Louis Studios, no 21st.dev). Abaixo, caixas brancas
lisas, com borda fina e sombra leve, sem fundo tingido nem faixa colorida: a cor aparece só onde diz algo (o número de um problema,
um ponto de estado, um gráfico) (`styles/peak.css`). As peças:
- `SectionTitle`: título de seção com barra azul-marinho;
- `GlowStat`: cartão de número com ícone em pastilha; `CountStat`: número grande que conta até o valor e abre a lista filtrada;
- `GlowFunnel`: o funil em blocos na ordem das etapas (número e parte do total); as etapas vazias viram uma linha só;
- `GlowRank`: ranking com posição em medalha, valor, participação e um traço curto (nunca uma barra de ponta a ponta);
- `Donut` (de `components/charts`) para proporções: origem dos leads e motivos de perda;
- `GlowRing` e os cartões de polo com anel para metas; `TodoList` para prioridades; `Badge` para estado em tabelas.
Os painéis antigos (`useKit().panel`, Atendimento, Polos e metas) usam a mesma caixa (`--card-bg`, `--card-line`, `--card-shadow`).

**Etapas puladas, com quem e quando:** em Estatísticas → Comercial, cada etapa pulada é um cartão com anel ("n de total de
conversas com processo"). O clique abre a lista de `GET /analytics/process/skipped?step=<chave>` (só gestão, só os consultores que
a pessoa pode ver): consultor, lead, a última atualização do processo daquela conversa e o botão que abre a conversa. A data é a
da última atualização do processo (`CopilotSnapshots.updatedAt`), não o instante exato em que a etapa foi pulada.

**Cartões de número:** `GlowStat` e `CountStat` usam o degradê do Market Card (Louis Studios, 21st.dev): azul claro à esquerda,
azul-marinho à direita, número branco. Um problema aparece no ícone (vermelho ou âmbar). Os painéis ficam brancos, com o título
numa faixa suave. Proporções usam `DonutChart` (rosca que se desenha e destaca a fatia apontada) e `RingStat` (anel com "n de total").

**Prioridades:** o bloco de insights (`components/Insights`) é uma lista de ações ordenada por urgência; cada linha tem o botão
"Resolver", que abre a tela certa. Não usa ícone de IA: são leituras dos dados, não texto gerado.

**Cabeçalho:** as abas das Estatísticas são uma barra arredondada com a aba atual em azul-marinho; título e período ficam na mesma
faixa. A faixa de tarefas e leads do topo (`TaskAlert`) não aparece nos painéis.

**Menu lateral:** recolhido, é um dock: os ícones crescem perto do ponteiro (só `transform`, sem mudar o tamanho de nada) e o nome
do item aparece ao lado. Só abre pelo botão. Antes ele abria sozinho ao passar o mouse, o que mudava a largura sob o ponteiro e fazia
a lista tremer e rolar. "Meu desempenho" aparece para o consultor e também para a gestão.

**Sem repetição:** um número aparece uma vez por tela. Na Visão geral, o bloco Atendimento embutido não repete atendimentos,
mensagens e matrículas do topo, e o Comercial não repete pessoas contatadas e matrículas.

"Equipe agora" (`/gestao-comercial`, hoje um redirecionamento) e a "Visão do gestor" de Atendimento saíram, porque repetiam esses
números. A aba Consultores junta os números comerciais com o tempo de resposta e onde cada conversa parou (clique em Conversas). A
aba Polos e metas traz as metas do semestre, os números de cada polo e os horários e metas diárias da equipe.

Os dois leem o mesmo pacote por pessoa (`bundlesFor`): mesmos filtros de período (`resolvePeriod`: hoje, 7 dias, mês, intervalo), mesmos critérios.

## O que conta (e o que nunca conta)
- **Conversas atendidas** (`attendances`): conversas (tickets) de clientes com ao menos uma mensagem humana no período. Cada conversa conta uma vez, quantas mensagens tiver. É o número principal da produção.
- **Pessoas contatadas** (`peopleContacted`): contatos diferentes que receberam mensagem humana no período. Quem tem duas conversas conta uma vez.
- **Mensagens enviadas** (no período de atendimento e na exportação dos consultores): envios humanos feitos pelo sistema (tabela `OutboundMessages`, `status=sent`, `sentAt`, `userId` = autor real). Idempotente por `clientKey`: repetir o envio não conta de novo. Nunca contam mensagens da IA, de robôs/campanhas, nem **abrir uma conversa**. Envio recusado (conversa de outro) não gera registro.
- **Matrículas**: `Leads.wonAt` no período, `ownerId` = consultor, mais os cursos extras em `LeadEnrollments.enrolledAt` (mesma regra das Metas).
- Limite conhecido: mensagens digitadas direto no celular e encaminhamentos/enquetes/cartões não passam pelo envio do sistema e não têm autoria registrada; não entram na contagem.

## Tempo real
Cada ação que altera números (envio concluído, atividade no lead, tarefa criada/concluída, proposta enviada, matrícula, atribuição de conversa) chama `touchAnalytics(userId)`, que emite o evento `analytics` (sem números). O servidor só entrega esse evento ao próprio consultor e a quem pode vê-lo; as telas então relêem pela API, que aplica as permissões.

## Configuração (administração)
`Setting analytics_config`: horário de trabalho por consultor e dia da semana, janela de inatividade, metas diárias de conversas (a principal, gera alerta abaixo da meta) e de mensagens (opcional). Vale para os dois ambientes.

## Teste de aceite
`npm run test:analytics` (`scripts/analytics-e2e.js`): mesma produção de João pelas duas portas em hoje/7 dias/mês/intervalo, João sem acesso aos números de Gabrielli e Laura, coordenação limitada ao polo, exportação, configuração e eventos em tempo real.
O mesmo script confere o CRM por polo: a coordenação do polo A não vê lead do polo B na lista, na busca, no quadro, no Painel do CRM
(`/crm/metrics`, também a aba Captação), nos novos para conferir, nas tarefas da equipe, no Relatório do CRM (CSV) nem em Matrículas
realizadas; o relacionamento vê só os matriculados dos seus polos; a coordenação sem polo não vê lead; a administração vê tudo
(regra completa em `docs/ROTAS.md`, "Quem vê quais leads no CRM").

A planilha de Matrículas realizadas (gerada no navegador, `frontend/src/utils/enrollmentsCsv.js`) leva nome e RGM só para a
administração; os outros perfis recebem o identificador do lead (`#123`).

## Estatísticas do comercial (`GET /analytics/commercial`)
Serviço `AnalyticsServices/SalesInsights.ts`. A gestão vê os consultores que pode ver (`poloId` e `userId` filtram); qualquer outra pessoa vê só os próprios números, seja qual for a query.

| Bloco | De onde vem |
|---|---|
| Volume | conversas, pessoas contatadas e novos contatos (pessoa que nunca tinha recebido mensagem humana) |
| Onde para no funil | `LeadActivities type='stage'` (`meta.from`): tempo médio em cada coluna até sair dela; leads abertos parados há mais de 7 dias (`STALL_DAYS`) por coluna e por consultor |
| Objeções | a revisão diária da IA (`ConsultantReviews`), o que o agente de IA registrou (`LeadCommercials.slots.objectionType`) e os motivos de perda (`Leads.lostReason`) |
| Vendas | `Leads.wonAt` + `LeadEnrollments`, por consultor, por cidade (do polo; sem polo, a cidade do lead) e por curso, e os 5 maiores consultor × curso |
| Grades | grades enviadas (`grade_sent`), leads que passaram da etapa de grade sem grade enviada, análises curriculares por consultor |
| Áudio | áudios enviados e % das conversas da pessoa com áudio |
| Processo | progresso médio (`CopilotSnapshots`), etapas mais puladas (etapa obrigatória não feita com uma etapa posterior feita), matriculados sem proposta e sem grade, e o que faltava no momento da matrícula (`LeadActivities type='process_at_enroll'`, gravado por `EnrollLead` antes de a matrícula marcar ficha, taxa e comprovante como feitos) |

## Revisão diária pela IA e treinamento sugerido
- **Worker** `workers/ConsultantReview.ts`: uma vez por dia, depois de `consultant_review_hour` (19 h no fuso da empresa), lê as conversas com mensagem humana de consultor no dia (até `consultant_review_max_tickets`, 60). Desliga com `consultant_review_enabled = "false"`.
- **Precisa** de um agente ativo com provider `openai` e chave. Respeita os limites diários de gasto (`Budget`); o uso entra em Custos como "Resumos e leituras".
- **O que vai para a IA (pseudonimizado, não anonimizado):** só o texto das últimas 40 mensagens (um áudio vai como a transcrição dele, marcada com `[áudio]`; sem transcrição, só o marcador `[áudio sem transcrição]`), com CPF, RG, telefones, e-mails, CEP, números longos e os nomes do lead e do consultor trocados por marcadores (`scrub`). Nomes de terceiros (parentes, empregador), endereços e números falados por extenso não são trocados e podem passar, sobretudo nos áudios transcritos.
- **O que fica gravado** (`ConsultantReviews`): só códigos (objeção e se foi respondida, etapas difíceis, etapas puladas) e uma nota curta sem dados pessoais. A limpeza noturna apaga depois de 400 dias.
- **`GET /analytics/coaching`** (gestão): o que se repete por consultor. Regra fixa: no mínimo 5 conversas lidas, 3 ocorrências e 30% das conversas (objeção: metade sem resposta). Também lista os pontos fortes.
- **`POST /analytics/coaching/text`** (gestão): uma frase de treinamento por pessoa, escrita pela IA só a partir desses códigos (sem nomes), com cache de 24 h.
- **`POST /analytics/coaching/run`** (administrador): faz a leitura do dia na hora.
- **Aviso:** os últimos 14 dias entram em "Alertas e oportunidades" (`training_needed`) e no e-mail diário de pendências ("Treinamento sugerido").

## Estatísticas da tutoria (`GET /analytics/tutoria`)
A gestão vê todos os tutores e o painel por tutor (`tutorPanel`); o tutor e o acadêmico veem só os próprios alunos. Inclui: alunos sem mensagem do tutor há 7 dias, em risco (15 dias sem conversa, e com taxa em aberto), rematrículas, NPS no período e onde a ambientação para (primeira etapa do checklist não marcada).

## Esperando resposta (Conversas pendentes): regra desde 26/11/2026
Até 26/11/2026, "Conversas pendentes" contava toda conversa aberta em que o cliente escreveu por último. Desde essa data o número cai,
porque conta só o que precisa de resposta (`AWAITING_REPLY` em `services/AnalyticsServices/AnalyticsService.ts`):
- o cliente escreveu por último nos últimos 7 dias. O que passou disso é **esquecida** (`forgottenReply`, até 60 dias), num aviso separado;
- o contato tem lead em negociação, ou não tem lead;
  - lead ganho, matriculado ou perdido só tira a conversa quando não há outro lead em negociação;
  - o lead perdido que escreveu depois da perda (voltou, escreveu de novo) continua contando;
- não é conversa de aluno (`segment` onboarding);
- a última mensagem não encerra o assunto (`helpers/ClosingMessage.ts`): ok, obrigada, valeu, emoji, figurinha e reação;
  - com "?" é pergunta e conta ("Ok?", "Tá bom?").

O alerta mostra há quanto tempo o mais antigo espera e fica alto a partir de 1 hora ou de 5 conversas.

## Quem escreveu e quando o lead chegou (desde 29/11/2026)

### Autor de cada mensagem (`Messages.authorUserId`)
Cada mensagem enviada guarda quem a escreveu:
- pela tela, quem enviou;
- no celular de um WhatsApp por QR Code, o dono do número;
- 0 quando foi o sistema (IA, campanha ou mensagem com a marca de robô).

Conversas atendidas, mensagens, pessoas contatadas, leads trabalhados, retomadas e primeiro contato leem essa fonte. O que o consultor faz pelo celular conta para ele.

### Chegada do lead
- **`Leads.firstMessageAt`:** a primeira mensagem que a pessoa nos enviou, em qualquer conversa dela que não seja grupo.
- **`Leads.origin`:**
  - `novo`, quando a pessoa escreve agora;
  - `importado`, quando o lead veio da leitura de um WhatsApp conectado, ou quando a pessoa já tinha escrito mais de um dia antes de o lead existir.

**"Leads novos"** de um período contam `COALESCE(firstMessageAt, createdAt)` dentro dele, sem a carteira importada. A mesma regra vale no Painel do CRM, em Estatísticas, no Meu desempenho, nos relatórios e nos indicadores dos polos (`helpers/LeadOrigin.ts`).

A carteira importada também fica fora de "Sem primeiro contato" e de "Esfriando". O Painel do CRM mostra quantos leads ela tem, à parte.

### Regras que acompanham
- **Primeiro contato:** a primeira mensagem escrita por uma pessoa da equipe, inclusive pelo celular, na hora em que ela foi escrita. A IA e as mensagens automáticas não contam.
- **Dono do lead:** o lead que chega por um WhatsApp por QR Code com dono é desse dono. Não vale para um número de atendimento com "IA atende primeiro".
- **Nome:** o lead que ainda é só o número ganha o nome que a agenda do celular tem para o contato.

**O passado:** a migração preenche só as duas colunas novas. Nenhuma data que o lead já tem é reescrita. Reorganizar a carteira atual é outro passo, que primeiro mostra a prévia e só aplica com o ok do dono.

## Site: visitas, cliques e pedidos de demonstração (Estatísticas → Site)

A página pública de vendas (`/site`) conta três números por dia e por origem (`utm_source` do link; sem origem, "direto"):
visitas (uma por aba, `sessionStorage`), cliques em "Solicitar demonstração" e pedidos enviados pelo formulário. Não guarda IP,
cookie nem nada que identifique quem visitou (`SiteStats`: dia, evento, origem, total). O pedido só é contado quando é salvo, nunca
pela página.

O formulário de demonstração (`POST /site/demo`, público, até 5 por endereço a cada 15 minutos, campo escondido contra robôs, aceite
da Política de Privacidade obrigatório) grava em `DemoRequests`. **Não vira lead:** fica fora do CRM de matrículas, onde cadências,
alertas de prazo, listas de trabalho, campanhas e o rodízio de consultores pegam qualquer lead, de qualquer funil.

Só o administrador vê a aba "Site" em Estatísticas (`/estatisticas/site`): os totais do período (7, 30 ou 90 dias), a tabela por
origem e a lista de pedidos, com a situação (novo, em contato, concluído) e o botão para abrir a conversa no WhatsApp. Rotas:
`GET /site/stats`, `GET /site/demo-requests` e `PUT /site/demo-requests/:id` (todas `isSystemAdmin`). Código:
`helpers/SiteForm.ts`, `controllers/SiteController.ts`, `frontend/src/pages/Site/track.js` e `sections/Demo.js`. Testes:
`tests/channels/site-demo.test.ts`, `site-landing.test.js` e o caso "the sales page" do `channels-e2e.js`.

## Métricas de valor (CRM-E, 07/12/2026)

### Tempo e taxa de resposta (`replyMinutes`, `answeredRate`)
Contam cada vez que o cliente escreveu no período, e não só a primeira mensagem do lead. Cada "vez" é o começo de uma fala do cliente: uma mensagem dele sem outra mensagem dele desde a última da equipe.

As contas são feitas nas conversas da pessoa (`t.userId`):
- **Tempo de resposta:** a média, em horário comercial, até a primeira mensagem escrita por uma pessoa da equipe. Vale a mensagem pelo sistema ou pelo celular do número QR. A IA, o robô e as automáticas (autor 0) não contam.
- **Taxa de resposta:** a parte das vezes respondidas em até 24 horas.

Na equipe, o tempo é a média ponderada pelas respostas de cada um, e a taxa é calculada sobre todas as vezes. As duas métricas aparecem no detalhe do consultor e no Meu desempenho. A Visão geral de Estatísticas continua com os seis números (#385).

### Saúde da carteira
Os leads abertos da pessoa (`Performance.portfolioHealth`), fora a carteira importada, divididos pelos dias desde o último contato:
- **em dia:** até 3 dias;
- **esfriando:** de 3 a 14 dias;
- **parados:** mais de 14 dias.

As conversas esquecidas (`forgottenReply`) aparecem junto. Tudo isso fica em "Meus leads agora", no Meu desempenho.

### Relatório semanal para a gestão (`workers/WeeklyReport.ts`)
Toda segunda, a partir das 9h no fuso da empresa, cada pessoa da gestão recebe um relatório no sino e por e-mail. Ele cobre os últimos 7 dias dos consultores que ela pode ver, ao lado da semana anterior:
- leads novos;
- matrículas;
- conversão;
- tempo de resposta;
- taxa de resposta;
- taxa de matrícula paga;
- saúde da carteira.

O relatório traz só os números da equipe, sem dado de lead. Um reinício do servidor não manda o relatório duas vezes (`weekly_report_last`, `dedupeKey`, `idempotencyKey`). Para desligar, use `weekly_report_enabled = "false"`.

## Chance de matrícula, previsão com os leads abertos e lead quente (onda 4)

- **Chance de matrícula** (`CrmServices/WinModel.ts`, worker `workers/WinModel.ts`, uma vez por dia a partir das 5h no fuso da empresa):
  - regressão logística simples, sem IA, treinada nos leads da própria instalação encerrados no último ano (matriculado = 1, perdido = 0);
  - usa só o que se sabia antes da decisão: tempo até o primeiro contato, curso, prazo de decisão, grade, proposta enviada e vista (e quantas vezes), mensagens do lead e do consultor, dias sem resposta, temperatura e origem;
  - a etapa fica de fora, para não entregar a resposta;
  - só vale com 200 leads encerrados ou mais (com 20 matrículas e 20 perdas, no mínimo); antes disso, nenhum número aparece;
  - grava `Leads.winChance` (0 a 100) e `Leads.winReasons` (as frases que mais pesaram, a favor e contra) nos leads abertos com contato nos últimos 180 dias;
  - aparece no cartão do funil (campo "Chance de matrícula"), na ficha do lead, na fila pronta "Chance alta" (`chance=alta`, 60% ou mais) e na previsão das metas;
  - chave `crm_win_model_enabled` (ligada); `GET|PUT /crm/win-model` (gestão), `POST /crm/win-model/run` (administração).
- **Previsão com os leads abertos:** `GoalController.buildPoloBoard` soma, por polo, o que já foi feito com a chance dos leads abertos (`forecastWeighted`) e conta os de chance alta (`focus`); mostrada em `components/analytics/PoloProgress.js`, com o link para a fila "Chance alta". Sem modelo, fica só a previsão em linha reta de antes.
- **Lead quente** (chave `crm_hot_alerts`, ligada; aviso do tipo `lead_hot`, que cada pessoa pode silenciar):
  - a página pública da proposta conta as aberturas (`Proposals.viewCount`, `lastViewedAt`); a prévia de link dos aplicativos (WhatsApp, Telegram...) não conta e a recarga no mesmo minuto também não;
  - a segunda abertura em até 1 hora avisa o dono do lead e quem fez a proposta, uma vez por dia;
  - a ficha de matrícula começada e parada há 30 minutos (sem envio, até 24 horas) avisa o dono uma vez (`EnrollmentForms.stalledNoticeAt`, `tickStalledForms` em `workers/CommercialFollowUp.ts`).

## Melhor horário e retorno automático (onda 4)

### Melhor horário (`AnalyticsServices/ReplyHours.ts`)
- Uma grade dia da semana × hora (fuso da empresa) das mensagens que os leads escreveram nos últimos 90 dias. Só entram pessoas
  do CRM; grupo, equipe e contato pessoal ficam de fora.
- Para um lead, vale a grade dele quando ele escreveu 5 vezes ou mais. Senão vale a do curso (30 mensagens ou mais), e senão a de
  todos os leads. Sem dados, não aparece nada.
- A janela são as duas horas seguidas com mais respostas. Os dias são os que têm pelo menos 60% do dia mais movimentado (até três);
  cinco dias ou mais assim viram "qualquer dia".
- Onde aparece:
  - **ficha do lead:** "Costuma responder: terça e quinta, das 19h às 21h" (`GET /leads/:id/best-time`, quem pode ler o lead);
  - **nova tarefa:** o atalho "No melhor horário" preenche a próxima vez que a janela começa;
  - **Painel › Atendimento:** o mapa "Quando os leads respondem" (`replyHeat` em `GET /painel/atendimento`, com o mesmo escopo e
    o mesmo período dos outros blocos).

### Retorno automático (`CrmServices/Pilot.ts`, configuração `crm_pilot`)
- **Desligado por padrão.** Ele manda mensagens a leads de verdade, por isso só a administração liga e desliga. A gestão escreve
  os passos (`GET`/`PUT /crm/pilot`).
- **Quem entra:** lead de uma das etapas abertas escolhidas (vazio = todas), com consultor responsável, que não é aluno. A última
  mensagem da conversa precisa ser da equipe, há pelo menos os dias úteis do primeiro passo. O lead também não pode ter um retorno
  em andamento nem ter tido um desde a última vez que escreveu.
- **Passos:** até 5. Cada um sai depois de N dias úteis, no horário em que o lead costuma responder dentro do horário comercial (o
  da empresa; sem ele, a semana padrão). Um passo que esperou um dia inteiro por esse horário sai no próximo horário comercial.
- **Envio:** sempre pelo número da conversa, pelas mesmas travas das outras mensagens automáticas (`assertCanSend`: descadastro,
  modo seguro e teto diário do QR Code, 24 horas do número oficial). Fora das 24 horas do número oficial só sai o modelo aprovado
  do passo.
- **Para sozinho quando:**
  - o lead responde;
  - uma pessoa escreve na conversa;
  - o lead é ganho, perdido ou matriculado;
  - o lead pede para não receber.
  Desligar para todos os retornos em andamento.
- **Fim:** quando os passos acabam (ou um passo não pode sair, como fora das 24 horas sem modelo), o consultor recebe a tarefa
  "Retorno automático terminou: retomar o contato", com o motivo e o resumo da conversa. Cada passo e cada parada ficam no
  histórico do lead.
- **Onde fica:** tabela `LeadPilots` (um retorno ativo por lead, garantido por índice). Roda a cada 10 minutos junto das
  cadências (`workers/Cadences.ts`), no máximo 30 mensagens por rodada.
