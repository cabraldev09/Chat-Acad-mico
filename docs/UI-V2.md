# Telas novas (ESP-025): base visual e chave por tela

As telas remodeladas nascem **atrás de uma chave por empresa**, desligada por padrão. A tela de sempre continua no lugar e aparece idêntica com a
chave desligada. **Voltar atrás = desligar a chave** (sem publicar nada; vale depois de recarregar a tela e em até cerca de 1 minuto, veja "Quando a mudança chega"). Identidade visual própria (Catalina, Cerulean, Gorse); nada é copiado
de outro produto.

## Onde ligar: Configurações > Sistema > Telas novas
Só o **administrador do sistema** vê a página. Uma linha por chave que o servidor informa (`company.uiV2`; chave nova aparece sozinha), com o que a tela muda, o interruptor **"Para a equipe"** (pede confirmação ao ligar; usa o `PUT /settings/:chave`) e o botão **"Ver só para mim"** (pré-visualização neste navegador, na hora). A mudança para a equipe chega ao recarregar, em até 1 minuto; desligar volta a tela de sempre. A página não fica atrás de chave. Nomes e frases em `frontend/src/pages/SettingsHub/uiScreens.js`.

## As chaves
Escopo (decisão do dono, 06/12): ficam **intactos** o CRM (leads, funil, contatos), a proposta, a análise curricular e a análise acadêmica; o kanban do funil não entra. Entram o
menu, o atendimento (caixa), o painel, as conexões, as automações e as configurações. Cada tela ganha a sua chave **no PR dela**.

| Chave | Tela | PR |
|---|---|---|
| `ui_v2` | liga todas as telas novas de uma vez | 1 |
| `ui_v2_menu` | menu lateral agrupado e busca de tela | 2 |
| `ui_v2_boasvindas` | boas-vindas (primeiros passos) | T07 |
| `ui_v2_config` | Configurações: página inicial e moldura nova. **Ligada por padrão** desde a T06: sem linha gravada vale ligada; só `"false"` desliga | T06b, T06 |
| `ui_v2_boletos` | tela de Boletos limpa | T17 |
| `ui_v2_caixa` | caixa de atendimento em 3 colunas | 4 |
| `ui_v2_conexoes` | conexões: catálogo de canais, formulário curto, QR na mesma janela | T02 |
| `ui_v2_dashboard` | painel de atendimento e de atividades (`/painel`, T03) | T03 |
| `ui_v2_automacoes` | automações: lista por grupo, resultados por bloco, gatilhos, condições e ações novas | T05 |
| `ui_v2_agentes` | agentes de IA: duplicar e aviso ao ligar em todos os números. **Ligada por padrão**: sem linha gravada vale ligada; só `"false"` desliga. A seção Análises do editor aparece sempre | G1 a G3 |
| `ui_v2_revenda` | área própria do dono da revenda | T16 |
| `ui_v2_stats` | Estatísticas num lugar só (Visão geral, Comercial, Atendimento, Captação, Tutoria, Site), Painel do CRM e Meu desempenho com o mesmo esqueleto. **Ligada por padrão**: sem linha gravada vale ligada; só `"false"` desliga | T06 |

**Como funciona.** Cada chave é uma configuração da empresa com o valor `"true"` ou `"false"`. Sem linha gravada, está **desligada**,
menos `ui_v2_automacoes`, `ui_v2_agentes`, `ui_v2_config` e `ui_v2_stats`, que ficam **ligadas** sem linha e só desligam com `"false"` (`UI_FLAGS_ON_BY_DEFAULT` em `helpers/UiFlags.ts`
e `ON_BY_DEFAULT` em `useUiV2.js`).
- **Quem altera:** só o administrador do sistema (`PUT /settings/:chave`, tela de Configurações). Coordenação e consultor recebem 403; sem login, 401. Qualquer valor que não seja exatamente `"true"` ou `"false"` dá 400 (`ERR_INVALID_SETTING`) e não grava.
- **Quem lê:** todo mundo, sem login, em `GET /company/public`, que devolve só `uiV2: { all, menu, boasvindas, caixa, conexoes, automacoes, config, boletos, dashboard, agentes, revenda, stats }` em booleanos (nenhum outro dado de configuração).
  Essa resposta pode ficar até 1 minuto em cache e a empresa fica guardada no navegador: depois de ligar ou desligar, a mudança chega ao recarregar a página e em até cerca de 1 minuto.
- **No navegador:** `company.uiV2` e `useUiV2("caixa")` (`frontend/src/hooks/useUiV2.js`) devolvem `true` ou `false`. Sem o campo (servidor antigo ou erro de rede) tudo fica desligado, menos as automações.
- **Código:** `backend/src/helpers/UiFlags.ts` (as chaves, a validação e a leitura), `SettingController.ts` (só administrador) e `UpdateSettingService.ts` (valor).
- **Sem migração:** a primeira gravação cria a linha.

**Pré-visualização do dono:** só o perfil `admin`, só neste navegador, sem afetar a equipe. No console do navegador:
`localStorage.setItem("ui_v2_preview", "all")` (ou `"menu,boasvindas"`, ou `"off"`) e recarregue; para sair, `localStorage.removeItem("ui_v2_preview")`.
A pré-visualização é para o administrador: `"all"` liga tudo e `"off"` desliga tudo só para ele; uma lista **acrescenta** as telas citadas ao que a empresa já ligou. Os outros perfis a ignoram. O mais simples é usar a página "Telas novas".

**Voltar atrás = desligar a chave** (uma chamada `PUT /settings/ui_v2_caixa` com `"false"`, ou o `localStorage` acima para só o seu navegador).

**Quando a mudança chega.** Não é instantâneo para quem está com o sistema aberto: `GET /company/public` responde com `Cache-Control: public, max-age=60` e o navegador guarda a empresa no `localStorage` (para mostrar a marca na hora).
Por isso ligar ou desligar uma chave vale **depois de recarregar a tela e em até cerca de 1 minuto**. Na dúvida (sem o campo, erro de rede) a tela de sempre aparece.

## Menu lateral novo (T01, PR 2, chave `ui_v2_menu`)
O menu de sempre já tinha grupos; o novo arruma o que faltava (roteiro `Shared/analise/especificacoes/telas/T01-menu-e-navegacao.md`):
- **Busca rápida de tela:** botão no alto do menu e atalho Ctrl+K (Cmd+K no Mac). Digitar filtra (sem acento, por nome, grupo e palavras do item), setas escolhem, Enter abre, Esc fecha.
  Só acha o que o menu mostra para a pessoa; o 403 da rota continua valendo. Com o menu recolhido vira um botão de ícone; no celular o alvo tem 44 px.
- **Grupos:** Atendimento, CRM, Cursos e alunos, Tutoria, Automação e IA (agora com Agendamentos e Campanhas), **Análises** (Estatísticas, Meu desempenho ou Minha tutoria) e **Administração** (Configurações). Grupo sem item não aparece.
- **Nada muda:** os itens de cada perfil, os nomes, as rotas e os contadores são os de sempre. Quem decide é `frontend/src/layout/menuModel.js` (dados); `MenuV2.js` e `MenuSearch.js` só desenham.
  `src/__tests__/menu-v2.test.js` compara, para 7 perfis, os itens do menu novo com os do menu de sempre. Com a chave desligada, o menu é o de sempre.
- CRM, propostas e as análises curricular e acadêmica ficam intactos (só o item é o mesmo, no mesmo lugar).

## Menu lateral novo, segunda parte (T01, chave `ui_v2_menu`)
- **Painel contextual:** o segundo nível ao lado do menu, só para a gestão e só **dentro de um item**: em Automações (`/chatbot/:id`) lista os fluxos, por situação (Publicados e Rascunhos, com "Alterações não publicadas", sem os fluxos de agente); em Agentes de IA (`/ai-agents/:id/...`) lista os agentes (Ligados e Desligados). Busca, item aberto destacado, carregando (esqueleto), erro com tentar de novo e vazio. Recolhe e abre e **lembra a escolha por módulo e por pessoa** (no navegador). No celular vira uma tela cheia aberta pelo botão "Lista: ...", com Voltar.
  **Configurações não ganha painel:** a própria tela já tem a lista de grupos ao lado (um segundo caminho seria duplicar). Na lista de fluxos ou de agentes a própria página é a lista, então o painel também não aparece ali.
- **Dica de ajuda por tela:** uma linha no alto da tela (texto nosso, `frontend/src/layout/helpTips.js`), com "Não mostrar de novo". O que a pessoa dispensou fica nas preferências dela (`PUT /me/preferences`, `helpDismissed`: só chaves curtas, sem repetir, no máximo 40; o servidor descarta o resto) e vai com ela para outro aparelho. CRM, propostas e análises não têm dica (ficam como estão).
- **Botão Ajuda** no rodapé do menu: a dica da tela aberta (mesmo dispensada, com "Mostrar a dica desta tela de novo"), o contato do suporte da empresa (ou onde cadastrar) e a busca de telas.

## Boas-vindas (T07, chave `ui_v2_boasvindas`)
Roteiro: `Shared/analise/especificacoes/telas/T07-boas-vindas.md`. Com a chave desligada, `/comece-aqui` é a tela de sempre, idêntica.
- **Gestão (administração e coordenação):** título "Boas-vindas à <empresa>", progresso "N de 5" e cinco passos recolhíveis (empresa, polos, equipe, canal e agente de IA), na ordem. O primeiro que falta abre sozinho, com o botão que leva direto à tela da ação; os feitos aparecem riscados com a contagem. Os outros passos (cursos, propostas, funil, fluxo, lead, campanha, matrícula) ficam em "Depois", recolhidos. Quando os cinco estão feitos, "Tudo pronto" com o atalho para as conversas. O progresso se atualiza sozinho quando a pessoa volta de resolver um passo (foco da janela), sem recarregar. Os passos e a contagem vêm de `GET /system/getting-started` (só conta); o da empresa só a administração abre.
- **Os outros perfis:** um guia curto do próprio trabalho em `/boas-vindas` (sem chamar a rota dos passos de configuração), só com as telas que o menu mostra a eles (consultor, tutor e acadêmico, relacionamento). Com a chave ligada, o menu novo ganha o item "Comece aqui" para eles; com ela desligada, `/boas-vindas` volta ao início.
- **Ajuda:** o contato do suporte da empresa (Configurações, aba Empresa) e três dicas nossas; sem vídeos nem textos de terceiros.
- Carregando (esqueleto), erro (tentar de novo) e tudo feito tratados. Código: `frontend/src/pages/Welcome/` e `pages/GettingStarted/Entry.js`.

## Sino de avisos novo (T15, chave `ui_v2_menu`)
A lista do sino ganha duas abas (Todas e Não lidas, com a contagem; setas, Home e End trocam de aba), "Marcar todas como lidas" (desligado sem não lidos), esqueleto ao carregar, erro com tentar de novo e um texto para cada vazio (sem avisos; nenhum não lido, com "Ver todas"). Não lida é dita por texto e por ponto, nunca só pela cor. Os dados e as ações são os de sempre (`useNotices`); desligada a chave, a lista é a de sempre.
- **Limpar lidas:** tira do sino os avisos já lidos da pessoa (`PUT /notifications/clear`). Nada é apagado: o aviso ganha `clearedAt` e fica
  guardado como registro; os não lidos ficam. Lista e contagem ignoram os limpos.
- **Ajustes dos avisos** (botão de engrenagem no alto da lista): um interruptor por tipo de aviso que a pessoa já recebeu, com nome em
  português (`NOTICE_KINDS` em `backend/src/services/NotificationServices/Preferences.ts`). Desligado, o tipo some da lista e da contagem
  e não chega ao vivo ao sino, mas continua guardado. **Urgente aparece sempre.** Fica nas preferências da própria pessoa
  (`GET/PUT /notifications/preferences`, chave `noticesMuted` de `Users.preferences`). Carregando, vazio e erro tratados.
- As duas rotas só mexem nos dados de quem pede. Com a chave desligada, a lista de sempre não ganha os botões, mas os tipos silenciados
  continuam fora (o filtro é do servidor). Testes: `backend/tests/channels/notification-preferences.test.ts` e
  `frontend/src/__tests__/notice-clear-settings.test.js`.

## Conexões novas (T02, chave `ui_v2_conexoes`)
Roteiro: `Shared/analise/especificacoes/telas/T02-conexoes.md` (v3). Chave desligada = a tela de Conexões de sempre (com a correção de "Outros canais", que vale em qualquer caso).
- **Tela:** resumo de saúde (canais, conectados, com problema, conectando, com aviso de qualidade), lista com o **estado em texto** e o que fazer, botão **Conectar canal** (gestão). Carregando (esqueleto), vazio (texto e ação) e o cartão "Conectar meu WhatsApp" para quem não é da gestão.
- **Conectar canal:** um modal com **categorias à esquerda** e **provedores à direita**, com **busca**. Só entra o que o sistema tem: WhatsApp oficial (API da Meta), WhatsApp por QR Code, Instagram (login), Messenger, Telegram e chat do site. Escolher o provedor abre o **formulário curto** (só o que o canal exige; o resto em "Opções avançadas", recolhido); **Voltar** mantém o que foi digitado.
  - **Passos (clique contado):** WhatsApp por QR 3 cliques e 0 campos; Instagram 4 e sem sair da tela (janelinha que avisa a tela por mensagem e fecha sozinha); Telegram 4 e 1 campo (o nome vem do bot); chat do site 4 e 0 campos; WhatsApp oficial até 6 e 3 campos; Messenger até 5 e 2.
  - **QR na mesma janela** (renova sozinho, "Gerar outro", código do telefone); **código do chat do site** na janela final; **URL de callback e token de verificação** (gerado no navegador, 24 bytes aleatórios, guardado cifrado) para colar na Meta.
  - **"Verificar" na hora:** `POST /channels/verify` (só a gestão, 20 por minuto e 200 por dia por pessoa) confere o token no Telegram, na Meta (número do WhatsApp oficial) e no Messenger e diz em português o que está errado; ao tocar em Conectar sem ter verificado, a conferência roda antes e **um token inválido não salva**. Nada do token é guardado, devolvido ou escrito em log; só volta o nome do número, da página ou do bot.
- **Detalhe do canal:** estado, QR, URL e token da Meta, código do site, reiniciar, gerar novo QR, desconectar e excluir (os dois com confirmação), histórico do celular, saúde e moderação do Instagram e "Opções avançadas" (o formulário de sempre).
- **Permissões e polos:** as de sempre (a lista que o servidor entrega; coordenação só do polo; quem não é da gestão vê só o próprio número). O servidor confere tudo de novo.
- **WhatsApp oficial em um clique (Cadastro Incorporado da Meta):** com o app do Facebook e o **ID da configuração do Cadastro Incorporado** cadastrados (administrador, em "Configurar o login com o Facebook"), o formulário do WhatsApp oficial mostra **Nome da conexão**, **Código PIN (opcional, 6 números, mostrar/ocultar)** e o botão **Entrar com o Facebook**; o ID do número e o token ficam em "Opções avançadas". Sem a configuração, fica o formulário de sempre com o aviso do que falta. O mesmo vale para o formulário antigo. Fluxo, permissões e o que fazer na Meta: `docs/WHATSAPP-NUMEROS.md` ("WhatsApp oficial em um clique").
- **Fora desta versão:** o Messenger por login do Facebook na tela nova (segue na tela antiga). Provedor que o sistema não tem não aparece.
- **Paridade (07/12):** busca pelo nome na lista; no detalhe do canal oficial, número conectado, ID do número e ID da conta (só leitura); no cadastro por QR, as vagas livres (`WHATSAPP_MAX_QR`) antes de criar e, em "Opções avançadas", os intervalos fixos de envio (só leitura). Pausar um canal e link público do chat do site ainda não existem.
- Testes: `src/__tests__/connections-v2.test.js` (passos medidos, estados, permissões, sem segredo no console), `connections-wrapper.test.js`, `embedded-signup.test.js`, `backend/tests/channels/verify-credentials.test.ts`, `verify-limits.test.ts`, `whatsapp-embedded-signup.test.ts`.

## Caixa de atendimento: filtros (T04, C1, chave `ui_v2_caixa`)
Só a **lista**; a conversa aberta é a de sempre (decisão do dono). Roteiro: `Shared/analise/especificacoes/telas/T04-atendimento.md` e `PARIDADE_atendimento.md`.
Somados aos filtros que já existem (fila, atendente, conexão, etiqueta), o painel ganha:
- **Canal** (os que a empresa tem), **Janela de 24 h** (aberta ou fechada; só existe no WhatsApp oficial, Instagram e Messenger: a conversa de um número por QR Code não entra em nenhuma das duas), **Última mensagem** (hoje, 7 dias, 30 dias ou um período) e **Ordem** (mais recentes, mais antigas, esperando há mais tempo). Cada um aparece como etiqueta embaixo da busca e se remove; "Limpar" tira todos.
- **No servidor** (`backend/src/helpers/TicketListFilters.ts`): `GET /tickets` e `GET /tickets/counts` aceitam `channel`, `window24` (`open`/`closed`), `lastFrom`, `lastTo` (AAAA-MM-DD, no fuso da empresa) e `order` (`oldest`/`waiting`). Os filtros são condições **a mais** por cima do que a pessoa já vê: só estreitam a lista, nunca alcançam conversa de fora do escopo. Valor fora das listas é ignorado. A janela usa a mesma regra do envio (última mensagem da pessoa, no mesmo número, há menos de 24 h). As contagens das abas seguem os mesmos filtros.
- **Ao vivo:** com filtro ligado, uma mensagem nova não acrescenta sozinha uma conversa à lista (a tela não sabe se ela passa no filtro): atualiza as que já estão e pergunta de novo ao servidor, uma vez por rajada.
- Chave desligada: painel e pedidos iguais aos de sempre.
- **Atalhos e canais (C2):** "Com IA", "Com erro" (a última mensagem enviada falhou) e "Agendadas" (mensagem agendada ainda não enviada) filtram "Todas", com o número de cada um; a contagem por canal é um filtro de um toque. O servidor só calcula quando a caixa nova pede (`atalhos`), com o mesmo escopo de cada pessoa.

## Automações (T05, chave `ui_v2_automacoes`)
Paridade A1 a A5. **Ligada por padrão**: só desliga com o valor `"false"`. Chave desligada: a lista de cartões, o quadro, os gatilhos e o inspetor de sempre (um fluxo que já usa uma ação ou condição nova continua mostrando-a).
- **Lista por grupo (A5, `pages/Chatbot/FlowsV2.js`):** os fluxos por grupo (painel ao lado no computador, seletor no celular), busca, ligar e desligar na própria linha (publicar e despublicar, com as regras de sempre), duplicar, mover de grupo, excluir, **exportar** e **importar**. O arquivo exportado não leva senha nem chave: o bloco de API sai com os cabeçalhos vazios, sem corpo e só com o servidor do endereço; as ferramentas de uma etapa de IA, idem. Ao importar, o número de origem só fica se existir aqui. "Novo fluxo" cria dentro do grupo aberto. No topo, os atalhos "Criar automação", "Começar de um modelo" e "Descrever e a IA cria" abrem a criação já na escolha certa, e "Automações das etapas do funil" leva a `/crm/automatizar`.
- **Resultados por bloco (A1, `FlowBuilder.js` e `nodes.js`):** cada bloco mostra acertos, avisos e erros, cada um com ícone e número (nunca só cor), e o último erro numa frase fixa do código (`GET /flows/:id/stats`, a cada 30 s com a aba visível). Mensagem, links e IA ganham a saída "se der erro".
- **Gatilhos novos (A2, `Triggers.js`):** "Conversa mudou de fila", "Tarefa concluída por uma pessoa" e "Conexão caiu" (este avisa no sino o dono da conexão, com fluxo opcional). Sem a chave, um gatilho já salvo com esses eventos continua editável.
- **Condições novas (A3, `Inspector.js`):** janela de 24 h (API oficial), se a conversa tem atendente, situação e fila da conversa e se o lead tem responsável, cada uma com as respostas fixas numa lista.
- **Ações novas (A4):** avisar a equipe, pausar e retomar as automações da conversa, finalizar o atendimento e tirar o responsável do lead. Nenhuma cria lead.
- **Editor:** o bloco de início diz quando a automação começa e guarda os gatilhos dela; ligar e desligar na barra de cima. Veja `docs/IA-E-CONVERSAS.md`.
- Testes: `frontend/src/__tests__/automacoes-lista.test.js`, `automacoes-gatilhos-acoes.test.js`, `automacoes-inicio.test.js`, `automacoes-editor.test.js` e `automacoes-blocos.test.js`.

## Configurações: moldura nova (T06b, chave `ui_v2_config`)
Roteiro: `Shared/analise/especificacoes/telas/T06b-configuracoes-layout.md`. Muda só a moldura: o conteúdo de cada página, os nomes, a ordem dos grupos, os endereços (`?secao=`) e quem vê o quê são os de sempre.
- Lista lateral fixa à esquerda, com o título, a busca (pelas palavras de cada página) e **Meu perfil** no topo; grupos que abrem e fecham, lembrados por pessoa (o grupo da página aberta não some); selo de pendências em Prontidão.
- À direita, a página com título e descrição; as listas que já eram páginas próprias (Usuários, Polos, Filas, Etiquetas, listas do CRM, API e webhooks) mantêm o próprio título e os próprios botões.
- **Meu perfil:** nome, e-mail, perfil de acesso, a janela de sempre para editar nome, telefone e senha, e o tema.
- **Revenda:** "Clientes da revenda" sai da lista e vira o atalho **Revenda**, só para o dono da revenda (o endereço continua o mesmo; a área própria é a T16).
- Celular: a página inicial (T06) é a primeira tela; a página abre inteira com Voltar.
- Ainda não: `/configuracoes` continua só da gestão (os demais perfis seguem editando o perfil pelo menu da conta) e não há foto de perfil.

## Configurações: página inicial e kit comum (T06, chave `ui_v2_config`, ligada por padrão)
- **Página inicial** (`/configuracoes` sem `?secao=`, `pages/SettingsHub/Home.js`): busca (pelo nome, pela descrição e pelas palavras de cada grupo, sem acento), um cartão por seção com ícone, uma frase, como ela está agora e a lista dos grupos que a pessoa pode abrir, e o bloco **Pendências** (o que a Prontidão diz que falta, obrigatório primeiro, com o botão que leva ao lugar de corrigir). O estado de cada cartão reaproveita o que as telas já pedem: `GET /system/readiness`, as conexões (WhatsApp) e, só para o administrador, `GET /company/plan` (usuários do plano). Carregando, erro com "Tentar de novo" e busca sem resultado tratados.
- **Quem vê:** os mesmos grupos de sempre (`groups.js`, `visibleGroups`). A coordenação nunca vê cartão, grupo ou botão de pendência que leve a uma página só do administrador.
- **Moldura:** a lista à esquerda começa por **Visão geral** (volta à página inicial); seções que abrem e fecham, com o título em letras normais; a página aberta fica marcada na cor da empresa. No celular, a página inicial é a lista e cada grupo abre inteiro com **Voltar**.
- **Arquivos:** `index.js` (estado e endereço), `groups.js` (grupos, seções, quem vê, busca e nomes antigos), `GroupPage.js` (o conteúdo de cada grupo), `sections.js` (as páginas pequenas), `Home.js` e `FrameV2.js`.
- **Grupos de um assunto só:** "Modelos" virou **Envio fora das 24 horas** (`envio`) e **Modelos da Meta** (`modelos`); "Captação" virou **Formulário de captação** (`formularios`), **Páginas dos polos** (`paginas`), **Página de aproveitamento** (`aproveitamento`) e **Anúncios da Meta** (`anuncios`, estes dois só do administrador). Os endereços antigos continuam: `?secao=captacao` vai para `?secao=formularios`; `meta`, `custos` e `operacao` para `limites`; um grupo que não existe ou que o perfil não abre cai na página inicial.
- **Cada seção** usa `PageHeader` e `SectionCard` (carregando, vazio e erro embutidos). Prontidão, Custos da Meta e Modelos da Meta ganharam carregando e erro; as tabelas de Retenção de dados, Custos da Meta, Revenda e Backup do catálogo viram cartões no celular (`pk-stack`, o mesmo que `ResponsiveTable` faz para as tabelas do Material UI).
- **Kit comum** (`frontend/src/components/ui`): `PageHeader` (título, uma linha, ações), `SectionCard` (cartão com borda fina e os três estados), `StatTile` (número grande em algarismos tabulares, variação contra o período anterior com tom de boa ou má notícia, linha opcional dos últimos dias), `SubNav` (abas de uma tela; no celular rola só a própria barra) e `FilterBar` (período e, com mais de um polo, o polo). `StatTile` e `FilterBar` são importados do próprio arquivo, para o gráfico não pesar no menu. `useChartTheme` (`components/charts`) lê as cores dos tokens.
- **Cores:** as paletas dos gráficos (`COLORS`, `ACCENT`, `SHARE_PALETTE`, `BRAND`, `KPI_COLOR`) agora são tokens de `styles/ui.css` (`--brand`, `--brand-soft`, `--share-1` a `--share-7`, `--viz-*`, `--chart-cursor`), com valores próprios no tema escuro; o destaque vem da cor da empresa (`--company-brand`).
- Testes: `frontend/src/__tests__/settings-home.test.js`, `ui-kit.test.js`, `settings-v2.test.js`, `settings-submenu.test.js` (moldura de sempre, com a chave desligada) e `tables-mobile.test.js`.

## Estatísticas num lugar só (T06, chave `ui_v2_stats`, ligada por padrão)
- **Um lugar:** `/estatisticas` com uma barra de até 6 itens no alto (`SubNav`, `StatsNav` em `components/StatsHub`): **Visão geral**, **Comercial**,
  **Atendimento** (`/reports`), **Captação** (`/estatisticas/captacao`), **Tutoria** e **Site**. Cada item aparece só para quem já o via: a gestão
  (administração e coordenação) vê os cinco primeiros; **Site**, só a administração; tutor e acadêmico só têm a Tutoria (um item: a barra some);
  o consultor vai para **Meu desempenho**. As 7 abas internas e as 11 entradas da barra antiga cabem nesses itens.
- **Endereços antigos:** `?aba=geral` e `?aba=mais` abrem a Visão geral (`mais` abre a primeira seção de "Mais relatórios");
  `?aba=consultores|funil|polos|treinamento|disparos` abrem o Comercial com aquela seção aberta; `/reports`, `/estatisticas/captacao`,
  `/estatisticas/tutoria` e `/estatisticas/site` continuam e marcam o item certo.
- **Esqueleto comum** (`components/analytics/StatsPage.js`): `StatsPage` (barra, `PageHeader`, `FilterBar`, os `StatTile` com variação, um gráfico
  principal e depois os `SectionCard`), `FoldCard` (seção que abre e fecha; fechada, não pede nada ao servidor) e `StatTable` (tabela que vira
  cartão no celular, `pk-stack`).
- **Visão geral:** filtro de período, polo e universidade; 6 números com variação (conversão em pontos percentuais; 1ª resposta, menor é melhor);
  matrículas e taxa paga por semana; ranking de consultores (a linha abre o consultor) e de polos (a linha filtra o polo); "Mais relatórios" em
  seções que abrem e fecham.
- **Comercial:** 6 números de `/analytics/team` com `compare=1`, matrículas e conversas por dia, e as seções Onde os leads param, Consultores,
  Funil, Polos e metas, Treinamento e Disparos. **Atendimento:** período, 4 números, atendimentos por dia, leads e fila, mensagens por hora, Equipe e
  Canais. **Tutoria** e **Site:** o mesmo esqueleto. **Captação** e **Painel do CRM:** cabeçalho, filtros e (na Captação) números, gráfico e funil
  com o kit; o painel continua escondendo blocos (Blocos). **Meu desempenho:** sem a barra da gestão; meta do mês no alto, o funil dele, dia a dia,
  "O que treinar", o que fazer agora; carregando e erro tratados.
- **Os números não mudam:** as mesmas rotas e serviços (`/analytics/team`, `/analytics/me/overview`, `/stats/overview`, `/dashboard/management`,
  `/onboarding/stats`, `/site/stats`...). Os blocos que uma tela pegava da outra foram para `components/analytics` (`commercial.js`, `process.js`,
  `Management.js`, `attendanceShared.js`, `tutoring.js`).
- **Desligada** (`ui_v2_stats` = `"false"`): as telas de sempre, sem mudança.
- Testes: `frontend/src/__tests__/stats-v2.test.js` (itens por perfil, endereços antigos, estados, tabelas, sem cor solta, chave desligada).

## Boletos limpos (T17, chave `ui_v2_boletos`, PRs 1 a 4)
Roteiro: `Shared/analise/especificacoes/telas/T17-boletos-clean.md`. Só tela; o servidor continua decidindo o que cada pessoa vê.
- **Uma linha no alto:** mês, polo (com "Todos"), busca por nome ou RGM, filtros de situação com contagem (Pago, A vencer, Vencido, Fora do envio; "Pago (informado)" e "Em análise" aparecem quando há) e "?".
- **Resumo curto** no lugar dos cartões; em "Todos", uma tabela por polo (nome inteiro, pagos, motivo de estar fora) e o aviso quando algum polo ainda não tem dado de pagamento. Com mais de um polo a tela abre em "Todos". O motivo (sem código SIAA, fora do envio) aparece na tela do polo.
- **Lista:** uma linha por aluno com nome, RGM, curso, vencimento, valor, envio, canal, a situação em texto e **uma** ação (Dar baixa, Conferir PDF, Ver pendência ou Abrir PDF); "Mais opções" traz o resto. Ordena por nome, situação, vencimento ou valor. O CSV leva exatamente as linhas da tela, na mesma ordem.
- **Painel do aluno (PR 2):** clicar no nome ou em "Mais opções" abre um painel à direita (no celular, tela cheia) com o boleto, a baixa, o PDF, os ajustes, o opt-in, o envio e, só para o administrador, o histórico das mudanças do boleto. Fecha com Esc.
- **Sem abas (PR 3):** "Preparar envio" ("Envio do mês" para quem não é administrador) abre os passos Importar, Conferir PDFs e Lotes, cada um com o que falta; "Pendências" é um aviso no alto que filtra a lista, mostra o motivo por aluno e os RGMs sem PDF; o menu "Ajustes" leva a Polos e números (administrador) e Janelas do SIAA, também a partir de "Todos". Cada perfil alcança o mesmo que alcançava nas abas.
- **Estados vazios e "?" (PR 4):** o motivo de o polo estar fora aparece mesmo sem nada importado, com "Preencher o código" (administrador do sistema) ou "Polos e números" (administrador); "Nada importado" tem "Importar" para o administrador e "peça à administração" para os demais. Os parágrafos de Importar, Polos e números e Janelas ficam no "?" de cada área; na tela, só a linha que evita erro.
- Perfis como antes: tutor vê só a tela dele (sem situação, valor ou vencimento), consultor não vê boletos, secretaria só a situação (sem valor nem vencimento em "Todos", na lista, na ordenação, no CSV e na aba Lotes, que para ela também não mostra a amostra da mensagem; sem valores na faixa e nos cartões da tela de sempre), coordenação só os polos dela.

## Painel (T03, chave `ui_v2_dashboard`)
Roteiro `Shared/analise/especificacoes/telas/T03-dashboard.md`. Rota nova `/painel` e item **Painel** no alto de Análises (nos dois menus), só com a chave
ligada; desligada, a rota manda para a tela de sempre e nada muda (`/estatisticas`, `/meu-desempenho` e o Painel do CRM ficam como estão).
- **Abas:** Atendimento (iniciados, finalizados, em atendimento, aguardando; tempos de resposta, para iniciar e duração; por dia; mapa de calor
  hora x dia da semana com o pico escrito; por fila, atendente, conexão e canal; tabelas por fila e atendente; conversas em andamento agora) e
  Atividades (tarefas do CRM com data no período: total, em aberto, finalizadas, atrasadas, tempo para concluir; por dia, responsável e tipo).
- **Quem vê o quê** (decide o servidor, `services/PainelServices/Painel.ts`): administrador tudo e filtra por polo; coordenação os seus polos e o
  que é seu (outro polo = 403); consultor, tutor, acadêmico e relacionamento só o que é seu. Só conversas de clientes (sem grupo, histórico,
  equipe ou contato pessoal). Os tempos são em segundos, em tempo corrido; o tempo de resposta é somado no banco sobre todas as mensagens do período (sem corte).
- **API:** `GET /painel/atendimento` e `GET /painel/atividades` (`range`, `from`, `to`, `poloId`); `GET /painel/exportar.csv` (`aba`) só do
  administrador, com números agregados (sem nome de contato) e registro no log.
- **Testes:** `frontend/src/__tests__/painel.test.js`, `backend/tests/channels/painel-scope.test.ts` e o caso "painel (T03)" de `analytics-e2e.js`
  (números contra o banco, mapa de calor, polo, perfis e planilha).

## Planos e uso (T12, chave `ui_v2_config`)
Com a chave, a página **Plano e uso** das Configurações mostra uma barra para usuários, polos, números por QR Code, números oficiais e respostas de IA no mês, com o aviso de perto do limite (80%) e limite atingido, o gasto de IA em dólar e as áreas do plano. **Só o administrador**, como a página de sempre: os números são da instalação inteira e a coordenação é de um polo (`GET /company/plan-usage` responde 403 aos demais). A instalação sem `PLANO` nem limites (a do dono) aparece como **Rede, sem limite**. Os limites e como trocá-los: `docs/PLANOS.md`.

## Área da revenda (T16, chave `ui_v2_revenda`)
Roteiro: `Shared/analise/especificacoes/telas/T16-revenda.md`. Desligada: o grupo "Clientes da revenda" de Configurações, igual a hoje.
- **Quem vê:** só o dono da revenda (`RESELLER_OWNER_EMAILS`). `GET /revenda/acesso` responde `{ dono }` só sobre quem pergunta; o item "Revenda" entra no menu com a chave ligada **e** `dono: true`, e o grupo sai de Configurações. As rotas `/revenda/*` conferem tudo de novo.
- **PR 1:** área `/revenda` com navegação própria; **Clientes** (busca, filtros de situação e plano, mensalidade, fatura do último mês, pedido em andamento, suspender e reativar com confirmação) e o **detalhe** (Resumo, Cobrança, Ações). Novo cliente, Cobrança e Avisos ainda usam os blocos de hoje (redesenho nos PRs 2 e 3; visão geral no 4).

## Tokens (`frontend/src/styles/ui.css`, bloco "base visual v2")
- Tipografia: 5 tamanhos (`--fs-xs` 12, `--fs-sm` 14, `--fs-md` 16, `--fs-lg` 20, `--fs-xl` 28) e 2 pesos (400 e 600).
- Espaço em grade de 8 px (`--sp-1` 4, `--sp-2` 8, `--sp-3` 16, `--sp-4` 24, `--sp-5` 32); alvo de toque `--touch-min` 44 px; altura de campo e botão `--ctl-h` 40 px.
- Tons de estado com **tinta própria** (`--ink-won`, `--ink-warn`, `--ink-lost`, `--ink-info`, `--ink-muted`), com contraste AA (4,5:1) sobre a superfície e sobre o fundo suave do tom, nos dois temas.
  `src/__tests__/ui-tokens.test.js` confere isso. Estado nunca só pela cor: o chip `.v2-chip[data-tone]` leva texto ou ícone.
- Foco visível (`--focus-ring`) nas telas com a classe `v2-screen`.

## Regras para uma tela nova
Sem emojis; ícones só do `phosphor-shim.js` e sem repetir os do menu; carregando (esqueleto), vazio (texto e ação) e erro (tentar de novo); nada passa de 390 px; campo e botão lado a lado com a mesma altura;
perfis explícitos (403 no que não é permitido); textos em português.

## Cores soltas
`node scripts/check-hex-colors.js` (no CI, só em PR) compara com o main: um arquivo falha quando tem **mais** `#hex` do que tinha na base, ou quando é um arquivo novo com `#hex`. Tirar cores sempre pode.
As cores moram em `src/theme/palette.js` e `src/styles/ui.css`. Não há lista para manter, então o main pode andar e os PRs em curso não quebram por causa de cores que já estavam lá.
