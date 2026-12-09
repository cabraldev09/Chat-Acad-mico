# Rotas da API (916)

Públicas: 66 · logado (qualquer perfil): 408 · gestão: 276 · admin: 136 · internas (porta interna, só com o segredo): 8

## Quem vê quais leads no CRM (middleware/scope.ts)

| Perfil | Vê |
|---|---|
| admin | todos os leads, de todos os polos |
| coordenacao | só os leads dos polos em que está (Polos e equipes); sem polo, nenhum. Um lead ainda sem polo fica com a administração |
| consultor | só os leads em que é o responsável. Com a **fila comum** ligada (`crm_queue_mode`, desligada por padrão) também lê, como cartão sem CPF/documentos/anotações, os leads novos sem dono; para agir neles precisa **assumir** antes (`POST /leads/:id/claim`) |
| tutor, academico | os leads em que é o responsável e os alunos dados a ele (Ambientação e Alunos da tutoria: também os do seu polo ainda sem tutor) |
| relacionamento | só os matriculados dos polos em que está; sem polo, nenhum |

A mesma regra vale nas telas do CRM de leads: lista, quadro, busca, ficha do lead e o que pende dela (atividades, tarefas, propostas,
cobranças, documentos), contagens do Painel do CRM, novos para conferir, tarefas da equipe, Relatório do CRM (CSV), Matrículas
realizadas, comissões, Alunos da tutoria e Avisos da tutoria, Retenção e os avisos em tempo real de lead, risco e satisfação.
A coordenação continua com os poderes da gestão (`isAdminReq`): o que muda é o que ela vê. Ela só muda a equipe e os dados (cidades
atendidas, nome, exclusão, importação) dos polos em que está.

## Análises, alunos do portal e conexões por polo (helpers/PoloAccess.ts)

| Perfil | Análises curriculares e acadêmicas, alunos do portal | Conexões (WhatsApp, Telegram...) e QR Code |
|---|---|---|
| admin | todos | todas; vê o QR Code |
| coordenacao | as dos polos em que está e as que ela mesma fez; análise ou aluno sem polo é da administração. Sem polo, só o que ela fez | só as conexões cujo dono é pessoa dos seus polos (ou ela mesma); conexão sem dono (a da instituição) é da administração; **nunca recebe o QR Code** (só a administração e o dono do número) |
| tutor, consultor | sem mudança | sem mudança (os números compartilhados e o próprio) |

- A regra vale na lista, na ficha, no arquivo (download), no reenvio de proposta e convite, na edição, na exclusão e nos eventos em tempo real
  (`whatsapp`, `whatsappSession`, `safety`, `whatsappAlert`).
- A análise acadêmica segue o aluno do portal ou o lead (o polo vem deles); a curricular tem polo próprio. A coordenação só cria análise ou aluno nos seus polos
  e só cria ou repassa conexão para pessoas dos seus polos.
- Os "boletins" do pedido (`/commercial-grades`) são o catálogo de grades dos cursos: não têm pessoa nem polo e não entraram.
- Fora desta regra: afiliados (não têm polo) e a lista de usuários.
- Gestão da equipe e dos polos (`/team`, `/team/polos`, `/team/polos/:id`, `POST /team/:userId/transfer`; services/TeamServices/TeamOverview.ts):
  só a gestão. A coordenação vê as pessoas dos seus polos e as que ainda não têm polo, só os leads dos seus polos contam nos números e na
  transferência de carteira, e o detalhe de um polo de fora é recusado.

## Conversas, contatos, metas e painéis por polo (helpers/TicketPoloScope.ts)

| Perfil | Conversas e contatos |
|---|---|
| admin | todos |
| coordenacao | as conversas dadas a ela e as dos seus polos: fila de um dos seus polos ou contato que é lead de um deles. Conversa sem polo (fila sem polo e contato que não é lead dos seus polos) fica com a administração. Sem polo, nenhuma |
| relacionamento | as conversas dadas a ele e as dos alunos matriculados dos seus polos (a fila do Relacionamento não tem polo) |
| consultor, tutor, academico | sem mudança: as próprias e as que esperam nas suas filas |

- A regra vale no backend em todas as portas:
  - lista, busca e contagens (`ListTicketsService`);
  - conversa, mensagens, alterar, excluir e marcar como lida (`assertTicketAccess`, `readAll`);
  - tempo real (`joinChatBox`, `ticket`, `appMessage`, `typing`, `aiHandoff`, `handoffAlert`);
  - contatos: lista, planilha, ficha, busca por número (`POST /contact`) e exclusão.
- **Conversa sem polo é da administração (triagem de entrada):** o primeiro contato no número compartilhado, antes de virar lead
  com polo, não aparece para nenhuma coordenação; a coordenação sem polo vinculado não vê nenhuma conversa nem contato. Antes de
  liberar a coordenação, confira os vínculos de polo (Polos e equipes).
- **Avisos com dados de pessoas** vão à administração e só à coordenação do polo envolvido (`managerIdsOfPolos`,
  `managerIdsOfUser`); lead ou análise sem polo, só à administração:
  - lead encaminhado pela IA, prazo escalado e treinamento sugerido (sino);
  - indicação de afiliado (e-mail com nome, telefone e curso; `ReferralNotice`);
  - ambientação atrasada (sino com o nome do aluno; `OnboardingSla`);
  - retorno da análise curricular sem resposta há dois dias úteis (e-mail e tempo real com os candidatos; `FollowUpAlert`).
- **Metas:** todos os logados leem as metas de todos os polos e consultores (`GET /goals`, `/goals/polos`,
  `/dashboard/polos-progress`; decisão do dono registrada em 2026-11-25). A coordenação muda só:
  - a linha dos seus polos (e não cria polo pela importação);
  - metas de equipe em que todas as pessoas estão nos seus polos.

  O ciclo inteiro (criar, datas, excluir, repetir, adiar, dias úteis) é da administração.
- **Painéis** (`/dashboard`, `/dashboard/management`, `/dashboard/manager`, `/dashboard/management/feedback`):
  - a coordenação vê os números dos seus polos;
  - em `/dashboard/manager`, as metas de todos os polos continuam visíveis;
  - estatísticas de consultores e "Equipe agora": coordenação sem polo não vê ninguém.

## Agendamentos, campanhas e listas de contatos por polo (helpers/ListScope.ts)

| Perfil | Vê e usa |
|---|---|
| admin | todos |
| coordenacao | os agendamentos que fez e os de contatos dos seus polos; as listas que criou ou cujas pessoas estão TODAS nos seus polos; as campanhas que criou ou feitas com essas listas. Pessoa que não é lead nem contato de nenhum polo (número colado) é da administração. Sem polo, só o que ela mesma criou |
| consultor, tutor | sem mudança (o consultor vê as listas e campanhas como antes; o tutor só o que criou) |

- A regra vale no SQL da lista e em abrir, editar, apagar, cancelar, exportar, iniciar, pausar, duplicar, testar, relatório e eventos em tempo real
  (`schedule`, `campaign`, `contactList`).
- A coordenação só coloca em lista (do CRM ou número colado) pessoas dos seus polos; o resto fica de fora (`outOfScope` na resposta).
- Ao iniciar uma campanha da coordenação, os destinatários são conferidos de novo contra os polos de quem a criou: quem entrou na lista depois e é de outro polo não recebe.
- Fora desta regra (continua como estava): afiliados e a lista de usuários.

Com agendamentos, campanhas e listas isolados, a trava "não crie usuários de coordenação nem de relacionamento para franquias diferentes" depende
só dos itens acima e das outras áreas da coordenação (análises, alunos do portal, boletins e conexões: ESP-011).

## Públicas (sem login)

- POST /portal/login (analysisRoutes.ts)
- GET /portal/token/:token (analysisRoutes.ts)
- POST /portal/activate (analysisRoutes.ts)
- POST /portal/forgot (analysisRoutes.ts)
- GET /portal/me (analysisRoutes.ts)
- GET /portal/versions/:id (analysisRoutes.ts)
- POST /portal/upload (analysisRoutes.ts)
- PUT /portal/password (analysisRoutes.ts)
- POST /mcp (apiV1Routes.ts)
- GET /mcp (apiV1Routes.ts)
- GET / (aproveitamentoRoutes.ts)
- POST /login (authRoutes.ts)
- POST /forgot (authRoutes.ts)
- GET /reset/:token (authRoutes.ts)
- POST /reset (authRoutes.ts)
- POST /refresh_token (authRoutes.ts)
- GET /company/public (companyRoutes.ts)
- GET /company/logo (companyRoutes.ts)
- GET /:slug (courseLandingRoutes.ts)
- POST /:slug/lead (courseLandingRoutes.ts)
- POST /efi/:secret/pix (efiWebhookRoutes.ts)
- POST /efi/:secret/billet (efiWebhookRoutes.ts)
- POST /efi/:secret (efiWebhookRoutes.ts)
- GET /:token (enrollmentFormPublicRoutes.ts)
- PUT /:token (enrollmentFormPublicRoutes.ts)
- POST /:token/files/:kind (enrollmentFormPublicRoutes.ts)
- DELETE /:token/files/:kind (enrollmentFormPublicRoutes.ts)
- POST /:token/submit (enrollmentFormPublicRoutes.ts)
- POST /:token (flowHookPublicRoutes.ts)
- GET /_aluna.webp (leadFormRoutes.ts)
- GET /:token (leadFormRoutes.ts)
- GET /:token/u/:slug (leadFormRoutes.ts)
- POST /:token/u/:slug/submit (leadFormRoutes.ts)
- POST /:token/submit (leadFormRoutes.ts)
- GET /meta (metaWebhookRoutes.ts)
- POST /meta (metaWebhookRoutes.ts)
- GET /meta/:whatsappId (metaWebhookRoutes.ts)
- POST /meta/:whatsappId (metaWebhookRoutes.ts)
- GET /.well-known/oauth-protected-resource (oauthRoutes.ts)
- GET /.well-known/oauth-protected-resource/api/v1/mcp (oauthRoutes.ts)
- GET /.well-known/oauth-authorization-server (oauthRoutes.ts)
- POST /oauth/register (oauthRoutes.ts)
- GET /oauth/authorize (oauthRoutes.ts)
- POST /oauth/token (oauthRoutes.ts)
- POST /oauth/revoke (oauthRoutes.ts)
- GET / (plansPublicRoutes.ts)
- GET /:slug/captura (poloPagePublicRoutes.ts)
- POST /:slug/captura (poloPagePublicRoutes.ts)
- GET /:slug/links (poloPagePublicRoutes.ts)
- POST /:slug/links/:linkId/clique (poloPagePublicRoutes.ts)
- POST /:slug/visita (poloPagePublicRoutes.ts)
- GET /:slug/capa (poloPagePublicRoutes.ts)
- GET /:token (proposalPublicRoutes.ts)
- GET /:token/pdf (proposalPublicRoutes.ts)
- GET /universidade/:id/logo (publicOgRoutes.ts)
- GET /:kind/:slug (publicOgRoutes.ts)
- GET /revenda/metricas (resellerRoutes.ts)
- GET /revenda/cobranca (resellerRoutes.ts)
- POST /site/demo (siteRoutes.ts)
- POST /site/hit (siteRoutes.ts)
- GET /widget.js (webchatRoutes.ts)
- GET /:token/config (webchatRoutes.ts)
- POST /:token/messages (webchatRoutes.ts)
- GET /:token/messages (webchatRoutes.ts)
- POST /:token/typing (webchatRoutes.ts)
- GET /:token/demo (webchatRoutes.ts)

## Internas (só com o segredo interno, em porta que não é publicada)

- POST /internal/provider/:method (internalRoutes.ts): contêiner whatsapp: a API pede uma operação das sessões QR Code (enviar, estado, contatos...). Só nomes que o provedor real tem; só o contêiner líder responde
- POST /internal/hook/:name (internalRoutes.ts): contêiner whatsapp: a API avisa quem enviou uma mensagem e que um atendente assumiu a conversa (estado que fica na memória deste contêiner)
- POST /internal/channel/:action (internalRoutes.ts): contêiner whatsapp: iniciar ou parar o canal que funciona por consulta (Telegram), que só um processo pode consultar
- GET /internal/health (internalRoutes.ts): os dois contêineres (cada um no seu servidor interno): papel e saúde; no whatsapp também se é o líder das sessões e a memória, que a Prontidão da API mostra
- POST /internal/health (internalRoutes.ts): os dois contêineres: o mesmo que GET /health, para o cliente interno
- POST /internal/events (internalRoutes.ts): contêiner api: recebe um aviso de tela do contêiner whatsapp (QR Code novo, estado, mensagem, tique) e o entrega pelo socket.io com as mesmas regras de visão de hoje
- GET /internal/health (internalRoutes.ts): os dois contêineres (cada um no seu servidor interno): papel e saúde; no whatsapp também se é o líder das sessões e a memória, que a Prontidão da API mostra
- POST /internal/health (internalRoutes.ts): os dois contêineres: o mesmo que GET /health, para o cliente interno

## Alteram dados e só pedem login: conferidas uma a uma (scripts/audit-routes-allow.json)

- POST /analysis/curricular (analysisRoutes.ts): a coordenação só cria nos seus polos e o lead ou contato ligado passa por assertLead e pelo acesso ao contato (AnalysisController.curricularStore, assertLinks)
- PUT /analysis/curricular/:id/enrollment (analysisRoutes.ts): só quem fez, a gestão ou a coordenação do polo (AnalysisController.loadCurricular)
- POST /analysis/curricular/:id/send-proposal (analysisRoutes.ts): loadCurricular e assertTicketAccess de envio na conversa de destino (AnalysisController.curricularSendProposal)
- PUT /analysis/curricular/:id (analysisRoutes.ts): loadCurricular; polo novo só entre os da coordenação; lead ou contato novo passa por assertLinks (AnalysisController.curricularUpdate)
- PUT /analysis/curricular/:id/subject/:subjectId (analysisRoutes.ts): só quem fez, a gestão ou a coordenação do polo (AnalysisController.loadCurricular)
- POST /analysis/curricular/:id/subject (analysisRoutes.ts): só quem fez, a gestão ou a coordenação do polo (AnalysisController.loadCurricular)
- DELETE /analysis/curricular/:id/subject/:subjectId (analysisRoutes.ts): só quem fez, a gestão ou a coordenação do polo (AnalysisController.loadCurricular)
- DELETE /analysis/curricular/:id (analysisRoutes.ts): só quem fez, a gestão ou a coordenação do polo (AnalysisController.loadCurricular)
- POST /analysis/academic (analysisRoutes.ts): só gestão, tutor e acadêmico (mustAcademic); aluno do portal conferido e lead ou contato ligado passa por assertLinks (AnalysisController.academicStore)
- PUT /analysis/academic/:id (analysisRoutes.ts): mustAcademic e dono, tutor do aluno ou polo da coordenação (AnalysisController.loadAcademic); lead ou contato novo passa por assertLinks
- DELETE /analysis/academic/:id (analysisRoutes.ts): mustAcademic e dono, tutor do aluno ou polo da coordenação (AnalysisController.loadAcademic)
- POST /students (analysisRoutes.ts): só gestão, tutor e acadêmico (mustAcademic); a coordenação só nos seus polos e o lead ligado passa por assertLead (AnalysisController.studentStore)
- PUT /students/:id (analysisRoutes.ts): mustAcademic, responsável pelo aluno ou gestão e polos da coordenação (AnalysisController.loadStudent)
- POST /students/:id/invite (analysisRoutes.ts): mustAcademic, responsável pelo aluno ou gestão e polos da coordenação (AnalysisController.loadStudent)
- POST /students/:id/upload (analysisRoutes.ts): mustAcademic, responsável pelo aluno ou gestão e polos da coordenação (AnalysisController.loadStudent)
- POST /grades/import-defaults (analysisRoutes.ts): só a gestão (GradeController.mustManage)
- POST /grades/refresh (analysisRoutes.ts): só a gestão (GradeController.mustManage)
- POST /grades/:id/send (analysisRoutes.ts): a grade é catálogo sem dado pessoal; o envio confere a conversa com assertTicketAccess (GradeController.send)
- DELETE /grades/:id (analysisRoutes.ts): só a gestão (GradeController.mustManage)
- DELETE /logout (authRoutes.ts): ação da própria pessoa: encerra as sessões dela (SessionController.remove)
- POST /contacts/import (contactRoutes.ts): só um número conectado da própria pessoa; outro número só para a gestão (ImportContactsService.pickConnection)
- POST /contacts (contactRoutes.ts): cria um contato novo; número repetido é recusado e não entrega dados de outro contato (CreateContactService)
- POST /contact (contactRoutes.ts): busca por número: só devolve contato livre ou que a pessoa já alcança (ContactController.getContact, hasContactAccessOrFree)
- POST /uploads (extraRoutes.ts): envio de arquivo para anexar em campanha ou agendamento, com limite por pessoa e de tamanho; não altera dados de ninguém
- PUT /me/phone (extraRoutes.ts): ação da própria pessoa: o telefone do próprio usuário (AffiliateController.saveMyPhone)
- POST /analytics/insights/dismiss (extraRoutes.ts): ação da própria pessoa: grava nas preferências do próprio usuário (AnalyticsController.dismissInsight)
- POST /schedules (extraRoutes.ts): o destino passa por assertOutboundTarget e o agendamento fica no nome de quem cria (ScheduleController, beforeSave)
- PUT /schedules/:id (extraRoutes.ts): só quem criou, a gestão ou a coordenação do contato, e o destino passa por assertOutboundTarget (ScheduleController.authorize)
- POST /schedules/:id/cancel (extraRoutes.ts): só quem criou, a gestão ou a coordenação do contato (ScheduleController.authorize)
- DELETE /schedules/:id (extraRoutes.ts): só quem criou, a gestão ou a coordenação do contato (ScheduleController.authorize)
- POST /crm/diagnostico/lote (extraRoutes.ts): cada leitura passa pelo mesmo escopo do GET (administração tudo, coordenação os seus polos, os demais só as próprias conversas e números); um id fora do escopo dá 403 e nada muda (DiagnosisController.batch, scopeOf)
- PUT /me/preferences (extraRoutes.ts): ação da própria pessoa: preferências e disponibilidade do próprio usuário (PreferencesController.update)
- POST /course-materials/:id/send (extraRoutes.ts): material do curso sem dado pessoal; o envio confere a conversa com assertTicketAccess (CourseMaterialController.send)
- POST /leads (extraRoutes.ts): quem não é gestão só cria no próprio nome e o lead repetido de outra carteira é recusado (LeadController.store, twinOutOfScope)
- POST /leads/import (extraRoutes.ts): quem não é gestão só importa no próprio nome, sem marcar base legal, e cada linha de outra carteira é recusada (LeadImport.assertImportAllowed, LeadController.twinOutOfScope)
- POST /leads/from-contact/:contactId (extraRoutes.ts): contato livre ou que a pessoa já alcança e lead de outra carteira recusado (LeadController.fromContact)
- PUT /notifications/read-all (extraRoutes.ts): ação da própria pessoa: só os avisos do próprio usuário (NotificationController.readAll)
- PUT /notifications/clear (extraRoutes.ts): ação da própria pessoa: esconde só os avisos já lidos do próprio usuário, sem apagar (NotificationController.clear)
- PUT /notifications/preferences (extraRoutes.ts): ação da própria pessoa: os tipos de aviso que o próprio usuário silenciou (NotificationController.setPreferences)
- PUT /notifications/:id/read (extraRoutes.ts): ação da própria pessoa: só um aviso do próprio usuário (NotificationController.read)
- POST /lead-tasks/bulk (extraRoutes.ts): cada tarefa passa pelo escopo de leitura do lead (withLeadReadScope) e por canTouchTask, e só a gestão passa tarefas para outra pessoa (LeadController.tasksBulk)
- PUT /lead-tasks/:taskId/routine-done (extraRoutes.ts): só tarefas da rotina (sem lead) e só a própria pessoa a quem a tarefa foi dada (LeadController.setRoutineDone)
- POST /tutoria/students/import (extraRoutes.ts): só gestão e tutoria; o tutor importa para si e não toma aluno de outro tutor (TutoriaController.importStudents, ImportStudents)
- POST /tutoria/students/:leadId/conversation (extraRoutes.ts): só gestão e tutoria; o tutor só abre a conversa dos seus alunos e a coordenação só dos seus polos (TutoriaController.openConversation)
- POST /proposals/preview (extraRoutes.ts): não grava; o lead passa por assertLead (ProposalController.targetOf)
- POST /proposals (extraRoutes.ts): o lead passa por assertLead; sem lead é uma proposta avulsa de quem a cria (ProposalController.targetOf)
- PUT /me/efi (extraRoutes.ts): ação da própria pessoa: a conta de recebimento do próprio usuário (PaymentController.saveMyEfi)
- DELETE /me/efi (extraRoutes.ts): ação da própria pessoa: a conta de recebimento do próprio usuário (PaymentController.clearMyEfi)
- PUT /commissions/:id/settle (extraRoutes.ts): só quem vê todas as comissões (gestão) e o lead passa por assertLead (CommissionController.settle)
- POST /messages/forward-batch (messageRoutes.ts): lê a origem e envia ao destino com assertTicketAccess; contatos novos só dentro do escopo da pessoa (MessageActions.forwardBatch)
- POST /messages/:messageId/retry (messageRoutes.ts): só quem pode enviar na conversa (assertTicketAccess "send"), só mensagem da equipe que falhou, dentro das 24 h nos canais oficiais (RetryMessage.retryFailedMessage)
- POST /oauth/authorize/approve (oauthRoutes.ts): a pessoa autoriza o assistente a agir COMO ELA (o perfil e os polos dela, lidos a cada chamada do MCP); o pedido é validado por checkAuthorize (cliente registrado, endereço exato, PKCE) e o login vai no cabeçalho, não em cookie (McpOAuthController.approve)
- POST /oauth/authorize/deny (oauthRoutes.ts): só devolve access_denied ao endereço registrado do assistente; não grava nada (McpOAuthController.deny)
- POST /oauth/connections/:id/revoke (oauthRoutes.ts): cada pessoa desconecta só as próprias conexões; só o administrador desconecta as de outros (OAuth.revokeConnection, 404 fora disso)
- POST /quickAnswers (quickAnswerRoutes.ts): ação da própria pessoa: a resposta rápida fica no nome de quem cria (QuickAnswerController.store)
- PUT /quickAnswers/:quickAnswerId (quickAnswerRoutes.ts): só quem criou ou a gestão (QuickAnswerController.mayChange)
- DELETE /quickAnswers/:quickAnswerId (quickAnswerRoutes.ts): só quem criou ou a gestão (QuickAnswerController.mayChange)
- PUT /settings/:settingKey (settingRoutes.ts): só a gestão; a coordenação só as chaves da lista permitida e segredos nunca por aqui (SettingController.update)
- PUT /tickets/read-all (ticketRoutes.ts): marca como lidas só as conversas da própria pessoa; a coordenação só as dos seus polos (TicketController.readAll)
- POST /tickets (ticketRoutes.ts): abre a conversa no nome de quem pede, só em contato livre ou que a pessoa já alcança (TicketController.store)

## Alteram dados com checagem de escopo

- POST /grades → gradeBatchLimit
- POST /billets/items/:id/claim → billetsArea, billetReader
- POST /billets/items/:id/refresh-request → billetsArea, billetReader
- POST /billets/batches/:id/decision → billetsArea, billetApprover
- POST /billets/desk/tickets/:ticketId/ask-tutor → billetsArea, billetDesk, canReadTicket
- PUT /contacts/:contactId → canAccessContact
- PUT /contacts/:contactId/no-reply → canAccessContact
- PUT /contacts/:contactId/staff → canAccessContact
- PUT /contacts/:contactId/relation → canAccessContact
- PUT /contacts/:contactId/community → canAccessContact
- PUT /contacts/:contactId/block → canAccessContact
- PUT /contacts/:contactId/unblock → canAccessContact
- POST /affiliates → affiliateStaff
- PUT /affiliates/:id → affiliateStaff, canAccessAffiliate
- POST /affiliates/:id/rotate-token → affiliateStaff, canAccessAffiliate
- POST /affiliates/:id/referrals → affiliateStaff, canAccessAffiliate
- POST /affiliates/:id/attach-lead → affiliateStaff, canAccessAffiliate
- POST /affiliates/:id/send-portal → affiliateStaff, canAccessAffiliate
- POST /affiliates/:id/send-access-email → affiliateStaff, canAccessAffiliate
- POST /affiliates/:id/send-proposal → affiliateStaff, canAccessAffiliate
- POST /affiliate-materials → affiliateStaff
- PUT /affiliate-materials/:id → affiliateStaff
- DELETE /affiliate-materials/:id → affiliateStaff
- POST /affiliate-materials/:id/release → affiliateStaff
- POST /affiliate-campaigns → affiliateStaff
- PUT /affiliate-campaigns/:id → affiliateStaff
- DELETE /affiliate-campaigns/:id → affiliateStaff
- POST /affiliate-campaigns/:id/release → affiliateStaff
- PUT /tickets/:ticketId/tags → canWriteTicket
- PUT /contacts/:contactId/tags → canAccessContact
- POST /flows/:id/run → canRunFlow
- POST /campaigns → salesStaff
- POST /campaigns/preflight → salesStaff
- PUT /campaigns/:id → salesStaff, ownCampaign, campaignVisible
- DELETE /campaigns/:id → salesStaff, ownCampaign, campaignVisible
- POST /campaigns/:id/start → salesStaff, ownCampaign, campaignVisible
- POST /campaigns/:id/pause → salesStaff, ownCampaign, campaignVisible
- POST /campaigns/:id/cancel → salesStaff, ownCampaign, campaignVisible
- POST /campaigns/:id/retry-failed → salesStaff, ownCampaign, campaignVisible
- POST /campaigns/:id/duplicate → salesStaff, ownCampaign, campaignVisible
- POST /campaigns/:id/test → salesStaff, ownCampaign, campaignVisible
- POST /campaigns/:id/remove-no-consent → salesStaff, ownCampaign, campaignVisible
- POST /contact-lists → salesStaff
- POST /contact-lists/from-leads → salesStaff
- PUT /contact-lists/:id → salesStaff, ownList, listVisible
- DELETE /contact-lists/:id → salesStaff, ownList, listVisible
- POST /contact-lists/:id/import → salesStaff, notTutor, listVisible
- DELETE /contact-lists/:id/items/:itemId → salesStaff, ownList, listVisible
- POST /channels/:whatsappId/instagram/comments/:commentId/reply → canUseInstagramConnection
- POST /leads/:id/merge-request → canAccessLead
- POST /leads/:id/not-enrollment → canAccessLead
- POST /leads/:id/stage-suggestion/dismiss → canAccessLead
- POST /leads/:id/stage-suggestion/not-lead → canAccessLead
- PUT /retention/config → loadCrmPolos, isRetentionOperator
- POST /retention/run → loadCrmPolos, isRetentionOperator
- POST /retention/contact/:leadId → loadCrmPolos
- POST /retention/preview → loadCrmPolos
- POST /retention/send → loadCrmPolos
- POST /retention/nps/send/:leadId → loadCrmPolos
- POST /retention/risk/:leadId/message → loadCrmPolos
- POST /retention/risk-score/:leadId/task → loadCrmPolos, isRetentionOperator
- POST /retention/rematricula/:leadId → loadCrmPolos
- PUT /leads/:id/documents/:docId → canAccessLead
- POST /leads/:id/documents/remind → canAccessLead
- POST /leads/:id/enrollment-form → canAccessLead
- POST /leads/:id/enrollment-form/send → canAccessLead
- POST /tickets/:ticketId/enrollment-form → canWriteTicket
- POST /leads/:id/claim → canClaimLead
- PUT /leads/:id → canAccessLead
- PUT /leads/:id/stage → canAccessLead
- POST /leads/:id/relation → canAccessLead
- POST /leads/:id/activities → canAccessLead
- POST /leads/:id/tasks → canAccessLead
- POST /leads/:id/open-ticket → canAccessLead
- POST /tutoria/issues → TutoringIssue.academicManagement
- PUT /tutoria/issues/:id → TutoringIssue.academicManagement
- PUT /tutoria/audit/settings → TutoringIssue.academicManagement
- POST /tutoria/audit/run → TutoringIssue.academicManagement
- POST /tutoria/protocols → TutoringIssue.tutorSide
- POST /tutoria/protocols/:id/resolve → TutoringIssue.tutorSide
- POST /tutoria/notices/preview → tutoriaStaff
- POST /tutoria/notices → tutoriaStaff
- POST /send-releases → campaignStaff
- PUT /leads/:id/onboarding/access → canAccessOnboarding
- POST /leads/:id/onboarding/access/send → canAccessOnboarding
- PUT /leads/:id/onboarding/checklist → canAccessOnboarding
- POST /leads/:id/enrollment-proof → canAccessLead
- POST /leads/:id/enroll → canEnrollLead
- POST /leads/:id/onboarding → canAccessOnboarding
- PUT /leads/:id/onboarding → canAccessOnboarding
- PUT /leads/:id/tasks/:taskId → canAccessLead
- POST /leads/:id/tasks/:taskId/toggle → canAccessLead
- PUT /leads/:id/tasks/:taskId/done → canAccessLead
- DELETE /leads/:id/tasks/:taskId → canAccessLead
- PUT /proposals/:id → canAccessProposal
- DELETE /proposals/:id → canAccessProposal
- POST /proposals/:id/duplicate → canAccessProposal
- POST /proposals/:id/send → canAccessProposal
- POST /proposals/:id/enrollment-charge → canAccessProposal
- POST /leads/:id/payments → canAccessLead
- POST /payments/:id/refresh → canAccessPayment
- POST /payments/:id/cancel → canAccessPayment
- POST /payments/:id/send → canAccessPayment
- POST /messages/:ticketId/contact → canSendTicket
- POST /messages/:ticketId/poll → canSendTicket
- POST /messages/:ticketId/links → canSendTicket
- POST /messages/:ticketId/sticker → canSendTicket
- POST /messages/:ticketId → canSendTicket
- DELETE /messages/:messageId → canWriteMessage
- PUT /messages/:messageId → canWriteMessage
- PUT /messages/:messageId/star → canWriteMessage
- POST /messages/:messageId/media → canWriteMessage
- POST /messages/:messageId/react → canWriteMessage
- POST /messages/:messageId/forward → canWriteMessage
- POST /tickets/:ticketId/phone → canSendTicket, phoneLimiter
- POST /tickets/:ticketId/notes → canReadTicket
- PUT /tickets/:ticketId/notes/:noteId → canReadTicket
- DELETE /tickets/:ticketId/notes/:noteId → canReadTicket
- PUT /tickets/:ticketId/copilot/progress → canWriteTicket
- POST /tickets/:ticketId/suggest-reply → canSendTicket
- POST /tickets/:ticketId/handoff-team → canSendTicket
- POST /tickets/:ticketId/copilot/brief → canReadTicket
- PUT /tickets/:ticketId/copilot/requests/:requestId/feedback → canReadTicket
- PUT /tickets/:ticketId/copilot/requests/:requestId/take → canSendTicket
- PUT /tickets/:ticketId/pin → canReadTicket
- POST /tickets/:ticketId/claim → canClaimTicket
- POST /tickets/:ticketId/take → canReadTicket
- POST /tickets/:ticketId/ai → canWriteTicket
- POST /tickets/:ticketId/reply-dismiss → canWriteTicket
- PUT /tickets/:ticketId/archive → canWriteTicket
- PUT /tickets/:ticketId/unread → canWriteTicket
- POST /tickets/:ticketId/typing → canWriteTicket
- PUT /tickets/:ticketId → canWriteTicket
- PUT /users/:userId → canEditUser
- POST /whatsapp/mine → canConnectOwnQr
- PUT /whatsapp/:whatsappId → canManageWhatsapp
- POST /whatsapp/:whatsappId/import-history → canManageWhatsapp
- PUT /whatsapp/:whatsappId/history-choice → canManageWhatsapp
- POST /whatsappsession/:whatsappId → canManageWhatsapp
- PUT /whatsappsession/:whatsappId → canManageWhatsapp
- DELETE /whatsappsession/:whatsappId → canManageWhatsapp

## Painel da gestão (admin e coordenação)

- GET /dashboard/management (extraRoutes.ts)
- POST /dashboard/management/feedback (extraRoutes.ts)
