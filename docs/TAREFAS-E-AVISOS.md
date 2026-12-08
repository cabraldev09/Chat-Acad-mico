# Tarefas e avisos

## Tarefas (`LeadTasks`)
- **O que cada tarefa é** (`kind`): `manual`, `handoff` (lead encaminhado pela IA), `proposal`, `transcript` (pedir o histórico), `callback`,
  `billet` (enviar o boleto), `onboarding`, `onboarding_late`, `followup`, `nps`, `retention`, `referral`, `upsell`, `routine` (rotina diária, sem lead).
- **Anotação** (`note`, até 1000 caracteres): o que a pessoa não pode esquecer. Aparece no cartão do CRM (junto da próxima tarefa), na barra
  "Próxima tarefa" da conversa e na lista de tarefas. O consultor que não é dono do lead (cartão da fila comum) não recebe a tarefa nem a anotação.
- **Prioridade** (`priority`: `high`, `normal` ou `low`; outro valor é recusado com `ERR_TASK_PRIORITY`); a conversa da tarefa (`ticketId`); quem criou (`createdById`); por que fechou (`closedReason`).
- **Fecham sozinhas** (`services/CrmServices/TaskLifecycle.ts`):

| Quando | Fecha | Motivo |
|---|---|---|
| Alguém da equipe responde o lead | `handoff` | `replied` |
| Chega um PDF do lead ou uma análise curricular é criada para ele | `transcript` (e o lead sai de "Aguardando histórico" para "Análise curricular") | `transcript_received` |
| A taxa de matrícula é paga | `billet` | `paid` |
| A ambientação é concluída | `onboarding`, `onboarding_late` | `onboarding_done` |
| O lead vira matriculado | tudo da venda (ficam as da ambientação, indicação, nova venda, NPS e retenção) | `lead_won` |
| O lead é perdido | tudo | `lead_lost` |

- **Telas e permissões:**
  - Concluir diz o que quer (`PUT /leads/:id/tasks/:taskId/done` com `done: true|false`): um clique numa tarefa que o sistema acabou de fechar não a reabre.
  - Só a gestão passa uma tarefa para outra pessoa. A pessoa só mexe nas tarefas dela, nas que criou e nas sem responsável. Apagar fica no histórico do lead.
  - A tela (`/crm/tarefas`) tem as abas Atrasadas, Hoje (só o que ainda vence hoje, sem repetir as atrasadas), Próximos, Todas abertas e Concluídas, com os números de `GET /lead-tasks/counts`.
    As abertas vêm em grupos fixos (Atrasadas, Hoje, Próximos dias, Sem data, com a contagem); em cada grupo, prioridade alta, normal, baixa e depois a hora (o servidor ordena igual: `TaskRules.openTaskOrderSql`).
  - Cada linha tem a anotação, abrir a conversa, remarcar (1 hora, amanhã às 9h, escolher) e, para a gestão, passar para outra pessoa.
  - O filtro por tipo de tarefa e "Mostrar de todos" ficam no botão "Filtros".
  - **Rotina de hoje** no topo: as tarefas da rotina do dia da pessoa (`GET /lead-tasks?status=routine`), marcadas com `PUT /lead-tasks/:taskId/routine-done` (só a própria pessoa).
  - **Conversa:** `GET /tickets/:id/notes/context` devolve o lead e até 3 tarefas abertas dele que a pessoa pode mexer (só quando ela pode agir no lead). A barra "Próxima tarefa" mostra a primeira, com Concluir e Adiar (+1 dia).
  - **Confirmar a matrícula** (`automationKey = confirm-enroll-<lead>`, criada pela leitura das conversas quando a conversa indica matrícula):
    "Confirmar matrícula" abre a tela de matrícula com o RGM sugerido; "Não é matrícula" (`POST /leads/:id/not-enrollment`) devolve o lead
    ao funil, apaga a sugestão e fecha a tarefa. A leitura nunca matricula ninguém.
  - Quando uma tarefa muda de mãos (a varredura de 5 min ou a gestão), a nova pessoa recebe o aviso e o lembrete volta a valer para ela.

### Regras de etapa e de perda no CRM (`CrmServices/StageRules.ts`)
- **Etapa que exige tarefa** (`LeadStages.requiredTaskTypes`, CRM → Configurações → Etapas, coluna "Exige tarefa"): o lead só entra
  na etapa se tiver uma tarefa concluída de um dos tipos escolhidos ("qualquer tarefa" aceita todas). Tarefa cancelada não conta.
  Falta: `400 ERR_STAGE_TASK_REQUIRED` (na API v1, `422`), e a tela diz quais tarefas faltam.
- **Motivo de perda com justificativa** (`CrmListItems.requireNote`, Campos e listas → Motivos de perda → "Pede justificativa"):
  ao perder com esse motivo, a nota é obrigatória (`ERR_LOST_NOTE_REQUIRED`).
- As duas regras valem só para quem move na mão (tela e API v1). Fluxos, gatilhos e o agente de IA não são barrados.
- **Campo personalizado "Moeda (R$)"** (`currency`): guarda número com 2 casas, nunca negativo.

## Rotina diária e tarefas padrão (`TaskTemplates`)
- Configurações > Rotina e tarefas padrão (só a gestão; rotas `/task-templates`). Cada tarefa da rotina tem título, anotação, tipo, prioridade, horário e quem recebe:
  os perfis escolhidos (só nos polos marcados, se houver), todos dos polos marcados quando não há perfil, e as pessoas escolhidas. A coordenação só usa os seus polos e
  as pessoas deles, e um perfil sempre junto com polos.
- `workers/DailyRoutine.ts`: a partir das 6h (fuso da empresa), uma vez por dia, cria a tarefa (sem lead, `kind = routine`) para cada pessoa que entrou no sistema nos
  últimos 30 dias, com a chave `routine:<modelo>:<dia>:<pessoa>` (nunca repete). Dia sem expediente (com o horário da empresa ligado) não tem rotina.
- As tarefas por etapa do funil são as automações do funil (`/crm/automatizar`, ação "Criar tarefa", agora com anotação e prioridade).

## Retenção: alunos em risco (previsão de evasão)

Na tela **Retenção** (`/crm/retencao`), aba "Risco de evasão", a lista **Alunos em risco** dá a cada aluno matriculado uma nota de 0 a 100
(`backend/src/services/RetentionServices/Risk.ts`). A nota é feita por regras, sem IA. Os pesos ficam todos na constante `RISK_RULES`:

| Sinal | De onde vem | Conta quando | Pontos |
|---|---|---|---|
| Portal do aluno | `Students.lastLoginAt` (a ativação conta como a primeira entrada) | 15 dias ou mais sem entrar | 20 |
| Mensagem sem resposta | `Messages` das conversas do contato | o aluno escreveu por último e ninguém respondeu em 24 h | 25 |
| Cobrança vencida | `Payments` pendente ou expirada, vencida e sem pagamento depois | 1 dia ou mais de atraso | 25 |
| Satisfação | `NpsSurveys` respondida nos últimos 120 dias | nota 6 ou menos | 20 |
| Ambientação parada | `Leads.onboardingStatus` pendente ou iniciada | 14 dias ou mais depois da matrícula | 15 |
| Sem contato do tutor | mensagem do tutor ao aluno ou contato registrado em Retenção | 30 dias ou mais (sem contato: desde a matrícula) | 15 |

- A soma para em 100. Nota 70 ou mais é **alta**, 40 a 69 é **atenção**. A lista vem da nota mais alta para a mais baixa, com cada
  motivo em uma frase curta, e só mostra quem tem algum sinal.
- **Mensagem pronta:** um texto fixo para cada motivo principal, com o primeiro nome, uma pergunta só, sem emoji e sem prometer valor,
  prazo ou desconto. Dá para copiar ou enviar pelo WhatsApp (com confirmação; usa o mesmo envio da mensagem de retenção).
- **Criar tarefa para o tutor:** cria uma tarefa `retention` para o tutor do aluno (`onboardingTutorId`) com `ensureTask` e a chave
  `risk-score:<lead>:<dia>`. Se já houver uma aberta, nada é criado (`POST /retention/risk-score/:leadId/task` responde `created: false`).
  Aluno sem tutor: `ERR_RISK_NO_TUTOR`.
- **Rodada diária** (`workers/RiskTasks.ts`): uma vez por dia, a partir das 7 h no fuso da empresa, cria a tarefa para cada aluno com
  nota igual ou acima de `risk_auto_task_threshold` (padrão 70; 0 desliga), nunca repetindo uma aberta. A nota é ajustada em Retenção →
  "Ajustar" da aba de risco. O dia rodado fica em `risk_auto_task_last_run`.
- **Quem vê:** o mesmo da Retenção: a administração (todos os polos) e a coordenação acadêmica (só os seus polos), com filtros por polo e
  por tutor (`GET /retention/risk-score?poloId=&tutorId=`). O tutor não abre a tela de Retenção; ele recebe as tarefas.
- A lista antiga "Alunos sem notícias" (dias sem escrever, etiqueta "Risco de evasão") continua na mesma aba, abaixo.
- Testes: `backend/tests/channels/retention-risk.test.ts` (a nota e os textos) e o cenário "alunos em risco" em
  `backend/scripts/analytics-e2e.js` (permissões, escopo por polo, tarefa sem repetir e a rodada diária).

## Central de avisos (`Notifications`)
- **Onde aparece:** cada aviso fica para a pessoa até ser lido (o sino, aba "Avisos") e também chega na hora (`notification`, só para a própria pessoa).
- **Sem repetição:** a `dedupeKey` impede o mesmo aviso duas vezes. A limpeza noturna apaga os lidos depois de 30 dias e qualquer um depois de 90.
- **Rotas** (cada pessoa só vê e marca os seus): `GET /notifications`, `GET /notifications/count`, `PUT /notifications/:id/read`, `PUT /notifications/read-all`.
- **Serviço:** `services/NotificationServices/Notify.ts` (`notify`, `notifyManagers`).

| Aviso | Para quem |
|---|---|
| Tarefa nova ou passada para a pessoa (`task_assigned`) | quem recebe |
| Tarefa em 15 minutos (`task_soon`) | quem tem a tarefa |
| Lead encaminhado pela IA (`ai_handoff`) | quem atende (ou a gestão, quando ninguém pôde) |
| Prazo de resposta a 70% (`sla_soon`), excedido (`sla_breached`), escalado (`sla_escalated`) | quem atende; o escalado também para a gestão |
| Lead novo na fila comum (`queue_lead`, só com a fila ligada) | todos os consultores, uma vez cada; é marcado como lido quando alguém assume |
| Proposta aberta pelo lead (`proposal_viewed`) | o dono do lead e quem fez a proposta |
| Taxa paga (`payment_paid`) | o dono do lead e quem recebe a comissão |
| Ambientação atrasada (`onboarding_late`) | a gestão (e uma tarefa sem responsável, não uma por gestor) |
| Envios pausados pela proteção (`safety_paused`) | a gestão |
| Recomendação do OpenBot (`openbot`), gravada pela API (`POST /api/v1/insights`, sem dados de pessoas; título começa com "OpenBot:") | **só a administração** (não a coordenação): é da operação inteira, e a equipe não tem polo |
| Número fora do ar ou com o token vencendo (`connection_*`) | a gestão (o e-mail tem um controle de 6 h por motivo) |
| Orçamento a 80% e 100% (`budget`) | a gestão (o do mês não repete todo dia) |
| Trabalho sem responsável há 30 min (`unassigned`) | a gestão, no máximo uma vez por hora |
| Treinamento sugerido (`training`) | a gestão, uma vez por semana por consultor |
| Leitura das conversas terminou, ou falta a chave de IA (`reading`) | o dono do número e a gestão. **Desligado por padrão** (`readings_notices`, decisão do dono em 01/12) |
