# Polos

Cadastro, equipe e cidades atendidas ficam em **Configurações > Polos e equipes** (`/configuracoes?secao=polos`, administração e coordenação). As regras de quem vê os
leads de cada polo estão em `docs/ROTAS.md`; como o agente descobre o polo, em `docs/AGENTE-COMERCIAL.md`.

## Cursos que este polo pode oferecer (marco do EAD)

Com as novas regras do EAD, cada polo só pode vender os cursos e os formatos para os quais está autorizado.

- **Onde marcar:** Polos e equipes → botão **Cursos** no cartão do polo. Para cada curso ativo do catálogo há duas caixas: **EAD** e
  **Semipresencial**. O cartão mostra "Pode oferecer N cursos" ou "Pode oferecer todos os cursos".
- **Quem marca:** a administração (qualquer polo) e a coordenação **daquele polo** (`GET/PUT /polos/:id/offers`, rota da gestão; o
  controlador recusa com 403 a coordenação de outro polo). Consultor e tutor não veem nem mudam.
- **É por adesão:** polo **sem nada marcado vende tudo**, como antes. Basta marcar um curso para a regra valer naquele polo. "Desmarcar
  todos" desliga a regra.
- **Tabela:** `PoloCourseOffers` (`poloId`, `courseId`, `modality` = `ead` ou `semipresencial`; única por polo, curso e formato).
- **Uma só função decide:** `backend/src/services/PoloServices/Offers.ts`
  - `checkPoloOffer(poloId, courseId, formato)`: sem linhas no polo, tudo liberado; com linhas, o curso precisa estar marcado no
    formato do curso (EAD ou semipresencial). Formato desconhecido ou fora desses dois: vale o curso marcado em qualquer formato.
  - O formato vem do curso (`Courses.modality`) e, sem ele, do lead (`Leads.modality`).

### Onde a regra vale

| Onde | O que acontece |
|---|---|
| Proposta (`ProposalController`) | Criar (`POST /proposals`) e enviar (`POST /proposals/:id/send`) para lead de polo com restrição, com curso ou formato não marcado, é recusado com `ERR_POLO_COURSE_NOT_OFFERED`. A prévia (`POST /proposals/preview`) devolve `offer` com o aviso, e a tela da proposta mostra o aviso e trava "Enviar ao candidato" antes de enviar. Proposta avulsa (sem lead) não tem polo e não é conferida. |
| Agente comercial (`CommercialServices/Turn.ts`) | Diz, sem o modelo e sem prometer nada, que o curso não é oferecido naquele polo e passa a conversa ao consultor (motivo `polo_offer`, "Curso não oferecido no polo" na Central do agente). |

Testes: `backend/tests/channels/polo-offers.test.ts` (a regra) e o cenário "o que o polo pode vender" em `backend/scripts/analytics-e2e.js`
(polo com cursos marcados recusa a proposta de outro curso, polo sem nada marcado aceita tudo, envio recusado depois da restrição).

## Universidades que o polo atende

Um polo pode atender mais de uma universidade do grupo (tabela `PoloInstitutions`: `poloId`, `institutionId`).

- **Onde escolher:** Polos e equipes → **Editar** no cartão do polo → "Universidades que o polo atende" (escolha múltipla, salva com o
  polo). O campo só aparece com duas ou mais universidades ativas. Polo novo começa com a universidade padrão.
- **Quem escolhe:** a administração (qualquer polo) e a coordenação **daquele polo** (`GET/PUT /polos/:id/institutions`, rota da gestão;
  o controlador recusa com 403 a coordenação de outro polo).
- **Regras:** `PUT` com `{ institutionIds: [...] }` troca a lista inteira. Pelo menos uma (`ERR_POLO_INSTITUTION_REQUIRED`): todo polo atende
  alguma universidade, e "nenhuma" não teria significado. Cada uma precisa existir e estar ativa (`ERR_POLO_INSTITUTION_INVALID`). Polo sem
  nada salvo responde com a universidade padrão. Código: `backend/src/services/PoloServices/Institutions.ts`.
- **Efeito hoje:** o portal do afiliado mostra o logo da universidade quando o polo atende só uma que não seja a padrão
  (`helpers/PortalBrand.ts`, `docs/UNIVERSIDADES.md`).

Testes: `backend/tests/channels/polo-institutions.test.ts` (permissão, validação e logo do portal) e
`frontend/src/__tests__/polo-institutions.test.js` (a escolha salva com o polo).

## Gatilhos do funil (CRM → Automatizar) e polos
- A administração cria gatilhos para qualquer polo, inclusive sem a condição de polo. Isso não mudou.
- A coordenação vê e altera só os gatilhos cuja condição "Do polo" é um dos seus polos. O polo é obrigatório (sem ele: 400 `ERR_AUTOMATION_POLO`; polo de fora: 403).
- "Mudar o responsável" só aceita pessoas da equipe desse polo.
- Na execução, um gatilho criado pela coordenação nunca alcança lead de outro polo: nem ao entrar na etapa, nem em "Aplicar aos que já estão", nem numa execução já agendada. "Passar para" alguém de fora da equipe do polo do lead é pulado, e o rodízio usa só a equipe desse polo.
- Isso vale também para gatilhos antigos da coordenação sem polo: o limite vem dos polos de quem criou o gatilho.

## Pacote de automações do funil (pronto, ligado)
Decisão do dono (08/12): cada instalação já vem com tarefas automáticas para o lead que fica parado numa etapa-chave. São gatilhos comuns
da grade CRM → Automatizar (`CrmServices/FunnelPack.ts`), criados pelo primeiro administrador, **só com tarefas** (nada vai para o lead e
nada muda de etapa sozinho):

| Etapa | Depois de | Tarefa para o responsável |
|---|---|---|
| Qualificado | 2 dias | Enviar a proposta (alta) |
| Pronto para proposta | 2 dias | Enviar a proposta (alta) |
| Aguardando histórico | 3 dias | Cobrar o histórico |
| Matrícula em andamento | 2 dias | Concluir a matrícula (alta) |
| Sem resposta | 7 dias | Última tentativa antes de encerrar |
| Em atendimento | 5 dias | Definir o próximo passo |

- Instalado uma vez por funil, na subida e a cada hora (um funil novo recebe as etapas que reconhecer). Um gatilho apagado ou desligado
  pela gestão não volta (os funis já atendidos ficam na configuração `crm_funnel_pack`).
- O tempo conta da última entrada na etapa; se o lead sai antes, nada é criado. Os leads que já estavam na etapa quando o pacote foi
  instalado não recebem tarefa (para eles existe "Aplicar aos que já estão", com a prévia).
- Lead sem responsável: a execução é pulada, com o motivo no histórico da automação.

## Páginas do polo (captura e links)

Ficam em **Configurações > Captação > Páginas dos polos**. A administração cuida das páginas de todos os polos; a coordenação, só das
páginas dos polos em que está (o servidor confere em `crmPolosOf`; página de outro polo responde 404). Serviço:
`backend/src/services/MarketingServices/PoloPages.ts`. Telas públicas: `frontend/src/pages/PoloPages/Capture.js` e `Links.js`.

- **Página de captura** (`/p/<endereço>`): foto de capa (ou uma faixa na cor do polo), marca da universidade, nome e cidade do polo,
  até 4 destaques, cursos agrupados por formato (tocar num curso escolhe o curso no formulário), "Como funciona" em 3 passos, endereço,
  horário e "Ver no mapa", perguntas frequentes e o formulário (nome, WhatsApp com máscara, curso e o aceite da LGPD). Com WhatsApp do
  polo, aparece o botão flutuante e, depois do envio, "Falar agora no WhatsApp". No celular, a barra "Quero ser contatado" fica no rodapé
  enquanto o formulário não está na tela.
- **Página de links** (`/l/<endereço>`): capa, logo ou iniciais, um ícone por tipo de link, endereço e horário do polo.
- **O WhatsApp do polo** é o primeiro link de WhatsApp ativo da página de links.
- **Foto de capa:** `POST /polo-pages/:id/cover` (campo `file`) e `DELETE /polo-pages/:id/cover`, mesma permissão do editor. Só JPG,
  PNG ou WebP, conferidos pelos primeiros bytes, até 2 MB. O arquivo fica na pasta de envios com nome aleatório (a coluna `coverUrl`
  guarda só o nome) e é servido sem login em `GET /public/polo-pages/<endereço>/capa`, como o logo da empresa.
- **Limites dos textos:** endereço e horário até 200 caracteres; link do mapa só `https://`; até 4 destaques de 80 caracteres; até
  6 perguntas (pergunta até 160, resposta até 600, as duas obrigatórias). Nada de preço, bolsa ou prazo nos textos.
- **Números por página:** visitas (`POST /public/polo-pages/<endereço>/visita`, só um contador, no máximo 10 contadas a cada 10 minutos
  por IP, nada de quem visitou é guardado), envios (linhas de `PoloPageSubmissions`) e a taxa (envios / visitas).
- **Origem da visita:** o envio aceita `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term`, `fbclid` e `gclid`
  (cortados em 120 caracteres), guardados no lead (`Leads.utmContent`, `utmTerm`, `fbclid`, `gclid`), como os UTMs que já existiam.
- **Prévia do link** (WhatsApp, Facebook, Instagram, Telegram...): esses leitores não rodam o app, então a Vercel manda só eles
  (pelo `user-agent`, a mesma regra do `/site` em `frontend/vercel.json`) de `/p/<endereço>`, `/l/<endereço>` e `/curso/<curso>`
  para `GET /public/og/<p|l|curso>/<endereço>` da API (`MarketingServices/PublicPagePreview.ts`). A resposta é um HTML pequeno com título,
  descrição, `og:image` (capa do polo; sem ela, logo da universidade em PNG/JPG/WebP, servida em `/public/og/universidade/<id>/logo`;
  sem ela, logo da empresa), `og:url` e `canonical` com o endereço público (`FRONTEND_URL`) e um link para a página. Tudo escapado.
  Página desligada ou desconhecida: 404 com marcas neutras. Quem abre no navegador continua no app.
  - **Endereço da API no `vercel.json`:** a Vercel não lê variáveis nesse arquivo, então o endereço está escrito nas três regras, o
    mesmo do `connect-src` da Content-Security-Policy do mesmo arquivo. Mudou a API de endereço, troque nos dois lugares
    (`frontend/src/__tests__/link-previews.test.js` falha se só um mudar).
  - Um ambiente por cliente (`VITE_TENANT_HOST_SUFFIX`) usa o mesmo `vercel.json`: as prévias dele viriam da API da operação. Hoje não
    há cliente nesse modo; quando houver, a regra precisa de `has` por endereço.
- **Editor:** seções Conteúdo, Contato e local, Perguntas, Links e Boas-vindas; prévia ao lado no computador e botão "Ver prévia" no
  celular (usa as mesmas telas públicas com o rascunho); QR Code em PNG dos dois endereços.
- **Tabelas:** `PoloPages` (com `coverUrl`, `address`, `mapsUrl`, `hours`, `highlights`, `faq`, `views`; migração
  `20270321000001-polo-pages-content.ts`), `PoloPageLinks` e `PoloPageSubmissions`.

Testes: `backend/tests/channels/polo-pages.test.ts`, `backend/tests/channels/public-og.test.ts`, `frontend/src/__tests__/polo-pages.test.js`
e `frontend/src/__tests__/link-previews.test.js`.
