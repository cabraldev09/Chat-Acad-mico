# O que construir: funcionalidades do AutomateFlow na Ingressa

Decisão do dono (05/12/2026): as funcionalidades abaixo aparecem na seção de planos do site (`#precos`,
`frontend/src/pages/Site/pricing.js`) **como se já existissem**, e vão para construção. Origem: `docs/REFERENCIA-AUTOMATEFLOW.md`.

> **Trava:** a versão do site com esses planos (branch `claude/site-identidade-vidro`) **não pode ser publicada** antes de as
> funcionalidades listadas nos cartões estarem no ar. Anunciar o que o sistema não faz é propaganda enganosa (CDC) e vai contra
> o AGENTS.md. A coordenação só aplica o rótulo `publicar` ao PR do site depois de as entregas abaixo estarem publicadas, ou
> com os itens que faltarem retirados de `pricing.js`.

Regras de sempre (AGENTS.md): uma branch e um PR pequeno por funcionalidade, migração para toda tabela nova, rota com permissão
por perfil, textos em português sem emoji, dados de leads fora de logs e de serviços externos, nada publicado sem o rótulo `publicar`.

## Ordem e equipe

| # | Funcionalidade | Equipe | Branch | Plano sugerido | Depende de |
|---|---|---|---|---|---|
| 1 | Página de captura do polo | Backend + Frontend | `claude/captura-do-polo` | Essencial | nada |
| 2 | Página de links do polo | Backend + Frontend | `claude/links-do-polo` | Essencial | 1 (mesma base de página pública) |
| 3 | Comentário do Instagram vira conversa | Meta e WhatsApp + Backend | `claude/comentario-vira-conversa` | Profissional | permissão da Meta |
| 4 | Mais modelos de IA (Gemini) | Backend (IA) | `claude/ia-gemini` | todos | chave do provedor |
| 5 | Operar pelo Claude (servidor MCP) | Backend + Segurança | `claude/servidor-mcp` | Avançado | API v1 |
| 6 | Agendamento de posts no Instagram e no Facebook | Meta e WhatsApp + Frontend | `claude/agendar-posts` | Profissional | permissão da Meta |

## 1. Página de captura do polo
- Página pública `/p/:slug` com a marca da universidade e do polo: nome, WhatsApp, curso de interesse e aceite LGPD.
- Reaproveita `MarketingServices/LeadMagnet.ts` e a rota pública da ficha (`enrollmentFormPublicRoutes.ts`): limite de envios por IP,
  campo escondido contra robô, origem e UTM gravadas no lead.
- O lead cai no CRM na primeira etapa do polo, com a origem "Página de captura"; opcional: mensagem de boas-vindas pelo WhatsApp do polo.
- Tela em Marketing para criar a página (título, texto, curso, polo, cor) e ver os envios. Perfis: admin e coordenação do polo.
- Testes: vitest do serviço (polo certo, sem duplicar contato), e2e do envio público, tela no celular.

## 2. Página de links do polo
- Página pública `/l/:slug` com a lista de links do polo (WhatsApp do polo, página de captura, site da universidade), para a bio.
- Cada clique conta (só número, sem dado pessoal). Mesma base de página pública da 1.

## 3. Comentário do Instagram vira conversa
- Webhook da Meta para `comments` do Instagram (`ChannelServices/MetaWebhookQueue.ts`). Palavra-chave por post ou geral.
- Ao casar: resposta privada no Direct (Private Replies da Graph API) **com botões de link**, resposta pública opcional ao comentário,
  até 10 variações de texto, e o lead criado com origem "Comentário do Instagram". Uma resposta por pessoa por post.
- **Exigir follow:** antes de entregar o link, conferir se a pessoa segue o perfil (campo `is_user_follow_business` do perfil do
  usuário na API de mensagens do Instagram); se não segue, pede para seguir e entrega quando ela tocar no botão de novo.
- A conversa segue com o agente de IA, que qualifica, e o CRM acompanha até a matrícula. Plano: Essencial (comentário vira DM,
  DM vira lead) e Profissional (exigir follow, variações, resposta pública, automação ligada ao post).
- Precisa da permissão `instagram_manage_comments` aprovada no app da Meta: **o dono pede à Meta**; nada é enviado a contas reais sem aval.
- Testes: webhook simulado no `channels-e2e`, idempotência (o mesmo comentário duas vezes não manda duas mensagens).

## 4. Mais modelos de IA
- Provedor Gemini ao lado de OpenAI e Anthropic (`AiServices/Provider.ts`, `helpers/SecretSettings.ts` com `ai_gemini_key` selada).
- Preço por modelo em `AiServices/Prices.ts`, mensagens de erro em `explainProviderError`, escolha nos Ajustes do agente.
- Testes: `npm run test:ai` com o provedor simulado; teto diário continua valendo.

## 5. Operar pelo Claude (servidor MCP)
- Servidor MCP por HTTP sobre a API v1 (`routes/apiV1Routes.ts`, `docs/API-V1.md`): mesmos tokens, escopos e polos.
- Ferramentas iniciais: buscar lead, mover etapa, criar tarefa, ver funil e metas, criar página de captura. Leitura de conversa só
  pseudonimizada, como `GET /api/v1/leituras`. **Nunca matricula ninguém.**
- Tela em Integrações: gerar o token MCP e copiar a configuração para o Claude.
- Testes: `npm run test:security` (escopo e polo de cada ferramenta), vitest de cada ferramenta.

## 6. Agendamento de posts no Instagram e no Facebook
- Calendário da semana com reels, carrosséis, imagens e stories; legenda e primeiro comentário; publicação pela Content Publishing API do Instagram e pela Graph API da Página do Facebook (`/{page-id}/feed`, `/photos`, `/videos`).
- Fila em `workers/` no processo líder, com nova tentativa e aviso de erro. Liga com a 3 (palavra-chave do post).
- Precisa de `instagram_content_publish`, `pages_manage_posts` e `pages_read_engagement` aprovadas pela Meta: **o dono pede à Meta**.

## Quando cada uma termina
1. CI verde e conferência do Auditor; merge e publicação pela coordenação (issue #201).
2. Conferir que o item em `PLANS` de `pricing.js` descreve o que foi entregue; atualizar `docs/REFERENCIA-AUTOMATEFLOW.md` (coluna "Ingressa").
