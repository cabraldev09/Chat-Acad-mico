# Captação: avisar a Meta das matrículas, a página de aproveitamento e as páginas dos polos

As duas primeiras ferramentas ficam **desligadas** até o dono ligar em **Configurações > Captação** (só o perfil `admin` vê e muda).
As páginas dos polos (seção 3) são criadas pela administração ou pela coordenação do polo.

## 1. Avisar a Meta das matrículas (API de Conversões)

**Para que serve:** quando uma pessoa que chegou por um anúncio de clique para o WhatsApp se matricula, a Meta recebe o evento
`Purchase` com o valor da taxa de matrícula. Quando essa pessoa vira lead, a Meta recebe o evento `Lead`. Com isso os anúncios
aprendem a buscar quem matricula, e não só quem manda mensagem.

**Como funciona** (`backend/src/services/MarketingServices/MetaConversions.ts`):

- **Quando:**
  - `Purchase`: na confirmação da matrícula (`EnrollLead`, junto do `lead.enrolled`);
  - `Lead`: quando o anúncio é gravado no lead (`AdReferral.recordAdReferral`).
- **Só para leads de anúncio:** o evento vai só para leads com o código do clique (`ctwaClid`). Sem ele a Meta não liga o evento a
  um anúncio, então nada é enviado.
- **Para onde:** `POST {GRAPH}/{código do conjunto de dados}/events`, com `action_source: "business_messaging"`,
  `messaging_channel: "whatsapp"`, `user_data.ctwa_clid` e a conta do WhatsApp Business do número oficial, quando houver.
  O endereço base é o mesmo do resto da integração com a Meta (`GRAPH_API_URL`, que o teste ponta a ponta simula).
- **Lead dos formulários do site** (`queueWebsiteLead`): a página de captura do polo (`/p/<endereço>`), a página do curso
  (`/curso/<curso>`), o `/leadform` e o link de indicação (`/r/<código>`) também mandam o `Lead`, com `action_source: "website"`:
  - `event_source_url`: o endereço público da página (`FRONTEND_URL` para `/p` e `/curso`; o endereço da API para `/leadform`,
    sem o token do formulário);
  - `user_data.fbc`: `fb.1.<milissegundos>.<fbclid>`, quando a visita veio de um anúncio do Facebook/Instagram (`Leads.fbclid`);
  - `user_data.client_user_agent`: o navegador da pessoa. O IP nunca vai e nunca é guardado;
  - telefone e e-mail só em hash, e só com o aceite do formulário (`Lead.consentAt`). Sem aceite, nada entra na fila.
  - O `event_id` é o mesmo `lead-<lead>`: um lead que já teve o `Lead` (do anúncio ou de outro formulário) não ganha outro.
  - O caminho do anúncio de clique para o WhatsApp não mudou.
- **Valor:** a taxa paga (`Payments` do lead, tipo `matricula`); sem pagamento, a última proposta; em reais (`BRL`).
- **Nunca duas vezes:** cada evento tem um `event_id` fixo (`enroll-<lead>`, `lead-<lead>`), único na fila. A Meta também
  descarta repetidos pelo mesmo código.
- **Fila com novas tentativas:** tabela `MetaConversionEvents` (situação, tentativas, último erro).
  - O worker `workers/MetaConversions.ts` tenta de novo com espera crescente: 1 min, 4 min, 16 min, cerca de 1 h, cerca de 4 h.
  - Desiste depois de 6 tentativas.
  - Evento parado há mais de 7 dias expira, porque a Meta não aceita mais.
  - A tela mostra os últimos 20 eventos, com a situação e o motivo da falha.

**O que o dono configura:**

1. No Gerenciador de Eventos da Meta, o **código do conjunto de dados** (só números) e um **token de acesso** da API de Conversões.
2. Cole os dois em Configurações > Captação e salve. O token fica guardado protegido (`SEALED_SETTINGS`, como as chaves de IA) e
   nunca volta para a tela.
3. Use **Enviar evento de teste** com o código da aba "Testar eventos" para conferir. O teste não precisa do envio ligado.
4. Ligue **Enviar as matrículas para a Meta**.

Com o envio desligado, ou sem o código ou o token, nada entra na fila e nada é enviado. Os ajustes `meta_capi_*` só mudam pela
própria tela: a lista geral de configurações recusa.

**Privacidade:**

- Vai para a Meta o código do clique do anúncio.
- O telefone e o e-mail só vão quando a pessoa deu consentimento (`Lead.consentAt`), e mesmo assim só como SHA-256 do valor
  normalizado: telefone só com dígitos e o 55; e-mail sem espaços e em minúsculas.
- Nunca vão o nome, o CPF ou o número aberto.
- A fila guarda o evento já com o hash, sem o número aberto.

## 2. Página "Descubra quantas matérias você aproveita" (`/aproveitamento`)

**Para que serve:** atrair quem já tem uma graduação ou quer transferir. A pessoa envia o histórico em PDF e recebe a análise do
aproveitamento de disciplinas.

**Como funciona** (`backend/src/routes/aproveitamentoRoutes.ts` e `services/MarketingServices/LeadMagnet.ts`):

- **Formulário:** nome, WhatsApp, curso desejado (os cursos ativos do catálogo), faculdade atual (opcional), o PDF do histórico
  e o aceite LGPD (obrigatório, com o texto na tela). Há um campo escondido contra robôs.
- **Ao enviar:**
  - **Lead:** criado ou encontrado (`upsertLead`), com a origem **Análise de aproveitamento**, a forma de ingresso
    "Aproveitamento de estudos", o consentimento registrado e a origem da visita (`utm_*` do endereço).
  - **Análise:** a análise curricular é criada pelo mesmo código da equipe (`analysis/Store.createCurricular`). O PDF fica guardado
    como nas outras análises, servido só para a equipe. Isso fecha a tarefa "pedir histórico" e move o lead de "Aguardando
    histórico", como acontece com o PDF que chega na conversa.
  - **Tarefa:** o consultor do lead recebe "Conferir e enviar o resultado da análise de aproveitamento". Lead sem consultor:
    a tarefa vai para a coordenação; sem coordenação, para a administração.
  - **PDF que não é histórico** (sem a tabela de disciplinas): o lead fica, o arquivo não é guardado e o consultor recebe
    "Pedir o histórico de novo".
- **Confirmação por WhatsApp:**
  - só pelo número oficial (API da Meta) conectado da instituição;
  - só com um modelo aprovado escolhido na tela, que pode ter no máximo `{{1}}`, o primeiro nome;
  - sem modelo, ninguém recebe mensagem automática, como nos outros formulários públicos;
  - nunca por número de QR Code e nunca mensagem fria;
  - cada envio de modelo é cobrado pela Meta.

**Limites contra abuso:**

- o `publicLimiter` de todas as rotas públicas;
- 5 envios por endereço de internet por hora (`APROVEITAMENTO_IP_MAX` muda o número);
- 2 envios por WhatsApp por dia;
- um teto diário total, ajustável na tela (padrão 50);
- arquivo só PDF, conferido pelos primeiros bytes (`%PDF-`), até 10 MB.

**O que o dono configura:** em Configurações > Captação, ligue **Página no ar** e copie o link. O teto diário e o modelo de
confirmação são opcionais. Desligada (o padrão), a página e o envio respondem 404.

**Privacidade:**

- o aceite LGPD é obrigatório e fica registrado no lead;
- o telefone, na tabela `LeadMagnetSubmissions` que conta os limites, é guardado só como hash;
- nada da página vai para serviços externos.

## 3. Páginas dos polos: captura (`/p/<endereço>`) e links (`/l/<endereço>`)

Em **Configurações > Captação > Páginas dos polos**. O `admin` cria páginas de qualquer polo; a `coordenacao` só dos polos em que está
(Polos e equipes). Os outros perfis não veem. Código: `backend/src/services/MarketingServices/PoloPages.ts`, rotas `poloPageRoutes.ts`
(gestão) e `poloPagePublicRoutes.ts` (públicas, em `/public/polo-pages`), telas `frontend/src/pages/PoloPages` e
`frontend/src/pages/SettingsHub/PoloPages.js`. Tabelas: `PoloPages`, `PoloPageLinks` e `PoloPageSubmissions`.

**Página de captura** (`/p/<endereço>`): título, texto, marca e cor da universidade, nome, WhatsApp, curso de interesse e aceite LGPD.

- o lead nasce **no polo da página** (a cidade não muda o polo), na primeira etapa aberta do funil do curso, com a origem
  **Página de captura** e o UTM do endereço (`utm_source`, `utm_medium`, `utm_campaign`), e vai para um consultor do polo (rodízio);
- a mesma pessoa de novo completa o lead que já existe (`upsertLead`), nunca cria outro contato;
- o curso precisa ser da universidade da página e oferecido pelo polo (quando o polo marca os cursos que oferece);
- limites: 6 envios a cada 10 minutos por endereço de internet (`POLO_PAGE_IP_MAX`), 3 por WhatsApp por dia e 300 por página por dia;
  campo escondido contra robô (o robô recebe "Recebido" e nada é gravado);
- **boas-vindas pelo WhatsApp: desligada por padrão.** Ligada, sai só pelo número oficial do polo (ou o oficial padrão) com um modelo
  aprovado da Meta que use no máximo o primeiro nome (`WelcomeTemplate.ts`, o mesmo envio da página de aproveitamento). Sem isso, nada sai.

**Página de links** (`/l/<endereço>`), para a bio das redes: WhatsApp do polo, a página de captura, o site da universidade e outros
links (até 12), na ordem escolhida. Só endereços `http(s)` e WhatsApp com DDD. Cada clique soma 1 no contador do link (no máximo 30
contados a cada 10 minutos por endereço de internet); quem clicou não é guardado.

**Privacidade:** o telefone, em `PoloPageSubmissions`, é só hash; nos cadastros da página a coordenação não vê o nome de quem já era lead
de outro polo; nada vai para serviços externos.

## Testes

- Unitários (pasta `backend`, `npx vitest run`):
  - `tests/channels/meta-conversions.test.ts`: montagem do evento, hash, consentimento e fila sem repetir, inclusive o `Lead` do site
    (`website`, `fbc`, sem aceite ou desligado nada entra);
  - `tests/channels/site-lead-meta.test.ts`: página do curso, `/leadform` e indicação pedem o `Lead` do site com o endereço certo;
  - `tests/channels/lead-magnet.test.ts`: conferência do PDF, hash do telefone e começo desligado;
  - `tests/channels/polo-pages.test.ts`: polo certo, sem contato duplicado, campo escondido, limite, aceite obrigatório, curso do polo,
    boas-vindas desligada, links seguros, cliques e o que a coordenação vê.
- Ponta a ponta (`scripts/channels-e2e.js`, com a Meta simulada):
  - API de Conversões:
    - desligada, nada é enviado;
    - ligada, a matrícula de um lead de anúncio manda um único `Purchase` com `ctwa_clid` e sem o telefone aberto;
    - uma falha fica visível;
    - o evento de teste funciona.
  - Página de aproveitamento:
    - desligada, responde 404;
    - ligada, cria o lead, a análise e a tarefa;
    - recusa o que não é PDF;
    - respeita o limite por WhatsApp e por endereço de internet.
  - Páginas dos polos: a coordenação só no seu polo, captura com origem e UTM sem duplicar, robô e aceite, clique contado, página
    desligada responde 404.
- Telas (`frontend/scripts/smoke-pages.js`): abre `/aproveitamento` no computador e no celular.
- Telas dos polos (`frontend`, `npx vitest run src/__tests__/polo-pages.test.js`): carregando, vazio, erro e envio das duas páginas
  públicas e da tela de gestão.
