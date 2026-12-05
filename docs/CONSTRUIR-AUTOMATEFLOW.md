# O que construir: funcionalidades do AutomateFlow na Ingressa

Decisão do dono (05/12/2026): as seis funcionalidades abaixo entram já no site, na seção de planos (`#precos`), marcadas
**Em breve**, e vão para construção. Origem: `docs/REFERENCIA-AUTOMATEFLOW.md`. Lista do site: `frontend/src/pages/Site/pricing.js`
(`SOON`). Quando uma ficar pronta e publicada, ela sai de `SOON` e entra no plano certo em `PLANS`, sem o "Em breve".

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
| 6 | Agendamento de posts do Instagram | Meta e WhatsApp + Frontend | `claude/agendar-posts` | Avançado | permissão da Meta |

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
- Ao casar: resposta privada no Direct (Private Replies da Graph API), resposta pública opcional ao comentário, variações de texto,
  e o lead criado com origem "Comentário do Instagram". Uma resposta por pessoa por post.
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

## 6. Agendamento de posts do Instagram
- Calendário da semana com reels, carrosséis, imagens e stories; legenda e primeiro comentário; publicação pela Content Publishing API.
- Fila em `workers/` no processo líder, com nova tentativa e aviso de erro. Liga com a 3 (palavra-chave do post).
- Precisa de `instagram_content_publish` aprovada pela Meta: **o dono pede à Meta**.

## Quando cada uma termina
1. CI verde e conferência do Auditor; merge e publicação pela coordenação (issue #201).
2. Tirar a linha de `SOON` em `pricing.js` e pôr a funcionalidade no plano em `PLANS`; atualizar `docs/REFERENCIA-AUTOMATEFLOW.md` (coluna "Ingressa").
