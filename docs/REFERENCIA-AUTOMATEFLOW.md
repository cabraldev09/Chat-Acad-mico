# Referência: AutomateFlow e Alcy (anotação de produto)

Anotação para construir. Lido em 05/12/2026 em `automateflow.chat/pt` e `tryalcy.com` (a página renderizada, sem login).
Nada aqui é texto para copiar: são ideias de funcionalidade e de formato. Os nomes entre aspas são os deles.

Legenda da coluna "Ingressa": **tem** (já existe), **parcial** (existe algo perto), **não tem**. "A conferir" quando a leitura do
código não foi suficiente para afirmar.

## 1. Funcionalidades do AutomateFlow

### Conteúdo
| Funcionalidade | O que faz | Ingressa |
|---|---|---|
| Agendamento de posts | Agenda reels, carrosséis, imagens e stories no Instagram, com legenda, hashtags e primeiro comentário. | não tem |
| Calendário de publicações | Grade da semana com os posts por dia e horário; clicar abre o detalhe. | não tem |
| Automação ligada ao post | Liga uma automação de comentário ao post antes de ele ir ao ar. | não tem |

### Automações de DM (Instagram)
| Funcionalidade | O que faz | Ingressa |
|---|---|---|
| Comentário vira DM | Quem comenta a palavra-chave recebe uma DM na hora. | não tem (a Ingressa recebe o Direct, mas não lê comentários) |
| Botões de link na DM | A DM sai com botões que abrem uma página. | parcial (botões rápidos no WhatsApp: `helpers/QuickButtons.ts`) |
| Exigir follow | Só entrega o material depois que a pessoa segue o perfil. | não tem |
| Resposta pública ao comentário | Responde o comentário no post automaticamente. | não tem |
| Variações de texto | Sorteia até 10 variações para não parecer robô. | parcial (variação de mensagem em campanhas: a conferir) |

### Funis e captura
| Funcionalidade | O que faz | Ingressa |
|---|---|---|
| Página de captura | Formulário (nome, e-mail, telefone) que joga o contato direto no CRM. | parcial (ficha de matrícula pelo link e página pública da análise: `MarketingServices/LeadMagnet.ts`, `docs/FICHA-DE-MATRICULA.md`) |
| Funil com VSL | Página com vídeo e botão para a oferta, depois do cadastro. | não tem |
| Página de links (link na bio) | Página com vários links, no estilo "linktree". | não tem |

### Atendimento com IA
| Funcionalidade | O que faz | Ingressa |
|---|---|---|
| Agente de IA no DM e no WhatsApp | Responde e qualifica sozinho. | tem (`pages/AiAgents`, `docs/AGENTE-COMERCIAL.md`) |
| Escolha do modelo | Gemini, OpenAI, Anthropic, Llama, Mistral ou DeepSeek. | parcial (OpenAI e Anthropic: `helpers/SecretSettings.ts`) |
| Base de conhecimento | Treina o agente com material, FAQ e regras da oferta. | tem (grades, catálogo e treino: `AiServices/TrainAnalyze.ts`, `EmbeddingRank.ts`) |
| Transferência para humano | O agente para e chama a pessoa; fuso e atraso de resposta configuráveis. | tem (`CrmServices/HandoffTasks.ts`) |
| Follow-up automático | Sequência por tempo (1 h a 7 dias) com botões de link. | tem (cadências: `CrmServices/Cadences.ts`, `FollowUp.ts`) |
| Canais | WhatsApp oficial e não oficial, Instagram DM e Webchat. | tem (mais Telegram e Messenger) |

### Venda (CRM)
| Funcionalidade | O que faz | Ingressa |
|---|---|---|
| Funil de vendas em kanban | Negociações em colunas, com valor total por etapa. | tem (`pages/CRM`, `CrmServices/Pipelines.ts`) |
| Gestão de leads com qualificação por IA | Leads de todos os canais entram e são qualificados sozinhos. | tem (`CrmServices/LeadScore.ts`) |
| Relatórios e métricas em tempo real | Desempenho do time. | tem (`pages/Statistics`, `docs/ANALYTICS.md`) |
| Tarefas e lembretes | Lembretes para ninguém esquecer de retornar. | tem (`CrmServices/Tasks.ts`, `docs/TAREFAS-E-AVISOS.md`) |

### Operar pela IA (MCP)
| Funcionalidade | O que faz | Ingressa |
|---|---|---|
| Servidor MCP | O cliente gera um token no painel, cola no Claude, Codex ou Cursor e opera tudo por mensagem ("agende o reel e crie a automação"). | parcial (API com tokens e escopos: `docs/API-V1.md`; não há servidor MCP) |
| Exemplos prontos de pedidos | Botões "Agendar reel + automação", "Captura + link na bio", "Follow-up de 24h". | não tem |

### Planos (como eles cobram)
- Creator R$ 247/mês (4.000 créditos, 2 perfis, 1 membro), Pro R$ 397/mês (12.000 créditos, 5 perfis, 3 membros, "Mais Popular"),
  Agency R$ 997/mês (30.000 créditos, 15 perfis, membros ilimitados), Enterprise sob medida (gerente de conta, SLA).
- Tudo ilimitado em todos os planos; o que muda é crédito, perfis e membros. Conexão não oficial do WhatsApp cobrada à parte (R$ 47/mês cada).
- Teste grátis de 7 dias sem cartão.
- Comparar com `docs/PLANOS.md` (os nossos limites por cliente).

## 2. Formato do site do AutomateFlow (de cima para baixo)

1. **Hero roxo cheio**: título em 3 linhas com a última mais clara, subtítulo, 2 botões ("Comece grátis" cheio e "Ver o MCP" contornado),
   4 etiquetas dos módulos e, à direita, um celular com a conversa da automação acontecendo.
2. **"Cinco ferramentas viraram uma"**: 4 cartões curtos (Conteúdo, Automações, Funis, Atendimento) com uma linha cada.
3. **MCP**: título, texto, um chat simulado com botões "Experimente:" que trocam o exemplo, e "Três passos e pronto" (gerar token, colar, pedir).
4. **Jornada em passos numerados**, cada um com a pílula "Passo N · Nome" e uma maquete grande e animada do produto:
   Passo 1 Conteúdo (calendário da semana + cartão do post), Passo 2 Engajamento (post do Instagram, comentário, DM, perfil, página de captura no celular),
   Passo 3 Lead (três telas: captura, funil VSL, página de links), Passo 4 Atendimento (4 recursos em lista + conversa no celular),
   Passo 5 Venda (4 recursos em lista clicável à esquerda + kanban grande à direita).
5. **Planos**: 3 colunas e um cartão Enterprise, o do meio destacado.
6. **FAQ** em acordeão.
7. **Faixa final**: "Pronto pra parar de colar ferramenta com fita?", botão e as 3 garantias ("Sem cartão", "Cancele quando quiser", "MCP em todos os planos").

## 3. Formato do site da Alcy (o que torna a página persuasiva)

- Faixa preta no topo com o preço de entrada; menu flutuante em pílula de vidro.
- Hero com fundo claro e manchas de cor suaves, título enorme e muito apertado (Bricolage Grotesque), etiqueta "Novo", um botão escuro,
  preço e garantia logo abaixo, uma frase de resultado real com o @ de quem disse, e cartões flutuantes do produto em volta do título.
- Os "agentes" do produto aparecem como personagens com nome e uma linha ("Pesquisador acha o que viraliza").
- **Prova real**: números da primeira conta, com a fonte dita ("vêm do painel").
- **Como funciona**: 5 cartões coloridos lado a lado ligados por setas, cada um com uma maquete do passo; o passo humano ("Você") em preto.
- **Comparação** "sozinho × com o produto" em tabela de duas colunas.
- Blocos texto + celular ("Você aprova. A Alcy executa.") com 3 itens de ícone em círculo colorido.
- **A oferta**: o que entra, com o valor de cada parte riscado até o "Valor total"; 3 planos, o do meio "Mais escolhido"; garantia de 7 dias.
- Carta do fundador, **"não é para você se..."**, FAQ e faixa final com o mesmo botão.

## 4. O que levar para a Ingressa

Ordem sugerida, das que mais ajudam a vender a matrícula:
1. **Formato do site**: jornada em passos numerados com maquete por passo (captação, atendimento, proposta, taxa, matrícula, aluno);
   comparação "planilha e WhatsApp solto × Ingressa"; "não é para você se..."; garantia e próximo passo claros.
   Só com fatos verdadeiros: nenhum número, cliente ou depoimento inventado.
2. **Comentário do Instagram vira conversa**: palavra-chave no comentário abre o Direct e cria o lead (precisa da permissão de comentários da Meta).
3. **Página de captura e página de links do polo**, com o contato caindo no CRM e a origem marcada.
4. **Servidor MCP** em cima da API v1 (mesmos tokens e escopos, mesma pseudonimização da `GET /api/v1/leituras`).
5. **Mais modelos de IA** (Gemini e outros) na escolha do agente.
6. **Agendamento de posts do Instagram**: por último, é outro produto.
