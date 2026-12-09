# IA, chatbot e conversas: como funciona (e o que não dá para fazer)

## Agente de IA
**Menu → Agentes de IA → Novo agente.** O agente é editado numa tela própria, `/ai-agents/:id/editar?aba=…`
(`frontend/src/pages/AiAgents/AgentStudio.js`; `/ai-agents/novo/editar` cria um agente). Um menu à esquerda (no celular, uma linha
no alto) leva às seções, e cada opção aparece num cartão com a explicação e a chave ao lado:

| Seção | O que tem | Onde fica salvo |
|---|---|---|
| Editar agente | nome interno, nome de apresentação, universidade, descrição, ligado/desligado, **como trabalha** (responde as pessoas ou só acompanha; neste modo, **Gravar no CRM o que perceber**), cor do avatar | colunas e `persona.description`, `persona.mode`, `persona.observeWrites`, `persona.avatarColor` |
| Configurações | fila e conexões, espera antes de responder, mensagens consideradas, **limite de respostas** e **o que fazer ao atingir** (passar para a equipe ou encerrar), limite de tokens, **apenas atendimento atual**, **saudação automática**, assuntos (só da instituição, **também pode falar de**, **nunca fala de**), aprender com a equipe e avisos e, no bloco **Modelo**, provedor, modelo com faixa de custo e preço de referência, **temperatura** (opcional), tamanho da resposta, **entender áudios** e chave própria | `persona.turnLimitAction`, `persona.currentOnly`, `persona.greeting`, `persona.limitSubjects`, `persona.allowedTopics`, `persona.blockedTopics`, `persona.temperature`, `persona.understandAudio` |
| Comportamentos | estilo (pelo tom de voz, formal, informal, descontraído), tom, conduzir para a matrícula, **transferir para humano** (quem assume e a mensagem), dividir mensagens, assinar, FAQ sem IA, a **cadência de retomadas** e **o que descobrir** (os campos que qualificam o lead) | `persona.register`, `persona.handoffTarget`, `persona.followUp`, `slots` |
| Ferramentas internas | cada ação com a sua chave, em três grupos: consultar (buscar cursos, listar polos, estimar bolsa), agir no CRM (salvar os dados, **colocar** e **tirar etiqueta** só nas etiquetas escolhidas, **criar lead**, **corrigir dados do lead** só nos campos escolhidos, **mover de etapa** só para as etapas escolhidas, **criar tarefa**, **adicionar nota**) e conversa (passar para a equipe, **encerrar o atendimento sozinho**, fluxos que pode iniciar). No alto, a lista do que o agente pode fazer | `persona.tools`, `persona.toolTags`, `persona.leadFields`, `persona.toolStages`, `functions` |
| Interações | **marcar ligação, visita ou demonstração**, com o horário de atendimento que vale e quem recebe a tarefa | `persona.tools.agendar_horario` |
| Base de conhecimento | textos, PDFs e perguntas frequentes do agente salvo | — |
| Instruções | o texto do agente (até **15.000 caracteres**, `ERR_AI_INSTRUCTIONS_TOO_LONG`) com atalhos Persona, Objetivo, Tom, Restrições e Exemplos, e as regras e proibições | `systemPrompt`, `persona.rules`, `persona.forbidden` |
| Análises | por período (7 ou 30 dias): conversas, mensagens enviadas, ferramentas usadas (por ferramenta), atividades no CRM, passagens à equipe, consumo (tokens e US$) e, em **Consumo e limite**, o gráfico por dia e o preço do modelo | — |

Endereços antigos continuam abrindo onde o conteúdo está agora: `?aba=descobrir` abre Comportamentos, `?aba=modelo` abre
Configurações e `?aba=uso` abre Análises. O botão **Testar**, no pé do menu, abre a conversa de teste ao lado, com o que está na tela
naquele momento (sem salvar: o servidor aplica as mudanças só na memória, `POST /ai-agents/:id/test` com `draft`, `AiServices/Draft.ts`).
O teste usa o modelo salvo e o testador simples, mesmo para o agente comercial.

As opções novas são lidas só por `backend/src/services/AiServices/AgentOptions.ts` e `Style.ts`, e o controller as normaliza ao salvar.
A temperatura só vai ao provedor quando foi escolhida; se o modelo a recusa (modelos de raciocínio), a chamada é refeita sem ela.
Etiquetas: o modelo escolhe pelo nome entre as que o administrador marcou (no máximo 20). O servidor confere que existem e, no teste, não coloca nada.
Emojis com leads continuam proibidos e a tela não oferece essa opção: a regra vai sempre nas instruções (mesmo que um agente antigo tenha
`persona.emoji = true`, que é ignorado) e os emojis que o modelo ainda mandar são tirados das mensagens do agente antes do envio
(`RunAiAgent.withoutEmoji`). Mensagens da equipe e dos fluxos não passam por esse filtro.

### Opções de Configurações e Comportamentos
* **Apenas atendimento atual** (`persona.currentOnly`, desligada): o agente lê só as mensagens deste atendimento (desde `ticket.createdAt`,
  que recomeça quando a conversa é reaberta) e não usa o resumo nem a retomada de atendimentos anteriores.
* **Saudação automática** (`persona.greeting = { enabled, text }`, até 300 caracteres, desligada): um texto fixo enviado uma vez por
  atendimento, antes da primeira resposta da IA, só no agente que responde (o comercial usa a apresentação dele). O envio fica registrado
  como evento `ai_greeting` da conversa, então não se repete no mesmo atendimento.
* **Ao atingir o limite de respostas** (`persona.turnLimitAction`): `equipe` (padrão, a passagem de sempre) ou `encerrar` (despedida e
  encerramento com o motivo "limite"; a contagem de respostas volta a zero para a conversa não fechar de novo ao ser reaberta).
  Nas retomadas, **Se a última não for respondida** também aceita **Encerrar o atendimento** (motivo "sem resposta").
* **Transferir para humano** (`persona.handoffTarget`): **equipe do polo** (padrão, como em "Quem assume a conversa" na central), **uma fila**
  (um atendente disponível dela) ou **atendentes escolhidos** (sorteia um dos escolhidos que esteja ativo e disponível). Sem fila válida ou
  sem atendente ativo, vale a equipe do polo. Vale para as passagens do agente que responde; a tutoria e a secretaria do agente comercial
  seguem as regras delas (`Handoff.routeToChosen`).

### Ferramentas internas (CRM)
Todas começam desligadas e o servidor confere cada regra de novo na hora de usar (`AiServices/CrmTools.ts`). Nenhuma apaga nada. No modo
"só acompanha" nenhuma aparece para o modelo, e no teste nada é gravado (a resposta diz que foi simulado).
* **Criar lead** (`criar_lead`): só quando a conversa ainda não tem lead; entra na primeira etapa do funil, com o dono do número como consultor.
  Não depende da opção de criar leads automaticamente do CRM.
* **Corrigir dados do lead** (`atualizar_lead`): troca só os campos marcados em `persona.leadFields` (nome, e-mail, cidade, estado, curso,
  modalidade, forma de ingresso, turno). Valor inválido não é gravado e o agente pede de novo.
* **Mover de etapa** (`mover_etapa`): só para uma etapa de `persona.toolStages`, do mesmo funil, à frente da atual, aberta e sem "matrícula"
  no nome; nunca move lead ganho, matriculado ou perdido. A tela só oferece etapas abertas e o servidor filtra de novo ao salvar.
* **Criar tarefa** (`criar_tarefa`) e **Adicionar nota** (`adicionar_nota`): para o consultor responsável, no histórico do lead.
* **Tirar etiqueta** (`tirar_etiqueta`): só as etiquetas da mesma lista de **Colocar etiqueta**.
* **Gravar no CRM o que perceber** (`persona.observeWrites`, em Editar agente, só no modo "só acompanha", desligada): depois de cada nota,
  preenche só os campos **vazios** do lead e coloca as etiquetas da lista. Nunca troca um dado, não muda etapa nem passa a conversa. A nota
  diz o que foi gravado.

Cada uso de ferramenta fora do teste vira um evento `tool_used` (e cada mensagem enviada, `message_sent`) em `AgentMetricEvents`, que alimenta
a seção Análises (`AiServices/AgentMetrics.ts`, `GET /ai-agents/:id/usage` devolve `activity`). Só o agente que responde no modo simples
grava esses eventos; as mensagens dos roteiros comerciais e dos fluxos não entram na contagem de mensagens.

### Só acompanha, marcar horário e encerrar sozinho
* **Só acompanha** (`persona.mode = "acompanha"`, em Editar agente): o agente nunca envia nada ao lead. Depois que a pessoa para de escrever
  (20 s), ele lê a conversa, também a que alguém da equipe está atendendo, e deixa uma **nota interna** (a mesma das notas da conversa,
  `TicketNotes`, sem autor, assinada "Agente de IA") com a resposta que daria, os dados que percebeu e se uma pessoa deve assumir
  (`AiServices/Observe.ts`). Uma nota por mensagem nova; nenhuma quando outro agente já responde a conversa. A leitura roda como teste
  (nenhuma ferramenta grava, nenhum fluxo começa) e conta como sugestão do copiloto, dentro do limite diário do agente.
  Nesse modo o agente fica fora de toda escolha de quem responde: conexão, fila, roteiro em blocos, campanha (`ERR_CAMPAIGN_AI_AGENT`) e retomadas.
* **Marcar ligação, visita ou demonstração** (`agendar_horario`, em Interações, desligada por padrão): o agente pergunta o dia e depois o horário, uma coisa por vez.
  O servidor lê a hora no fuso da empresa, aceita só horários dentro do horário de atendimento (Configurações → Horário e atendimento;
  sem ele ligado, vale a semana padrão: segunda a quinta das 8 h às 18 h, sexta até 17 h), de 30 minutos a 30 dias à frente
  (`AiServices/Booking.ts`). Cria a tarefa "Ligação (ou Visita ao polo, ou Demonstração) marcada pelo agente de IA" com data (a demonstração, do agente de prospecção B2B, é uma tarefa do tipo "outro"), para o consultor dono
  do lead (`LeadTasks.kind = callback`), e só então devolve `agendado=true`: o agente só confirma o que ficou gravado. Um novo horário
  substitui o anterior marcado pelo agente (a tarefa antiga fecha como `remarcado`); sem lead no CRM, nada é marcado nem confirmado.
* **Encerrar o atendimento sozinho** (`encerrar_atendimento`, desligada por padrão): antes, o agente só passava para a equipe quando a pessoa
  pedia, quando não sabia a resposta ou ao terminar de qualificar. Agora, com a chave ligada, ele mesmo escolhe:
  - *resolvido*: manda uma despedida curta, sem pergunta, e a conversa é encerrada como no bloco "Encerrar" dos fluxos, com o motivo no
    histórico da conversa e no lead (`Handoff.endByAgent`). Se alguém da equipe assumiu nesse meio-tempo, a conversa fica aberta;
  - *equipe*: a passagem de sempre (`handoffToHuman`, motivo `pedido`), com a mensagem de transferência.

### Como o gasto fica baixo
| O que o sistema faz | Efeito |
|---|---|
| Espera o aluno terminar de escrever (4 s por padrão) e responde **uma vez** a várias mensagens seguidas | menos chamadas |
| **FAQ sem IA**, quando ativada pelo administrador em Comportamentos, envia a resposta aprovada com um próximo passo | sem tokens nessas respostas; mensagens do canal ainda podem ser cobradas |
| A base é dividida em trechos e só os **3 ou 4 mais parecidos com a pergunta** vão ao modelo (busca por palavra em português no Postgres somada à busca por sentido, veja abaixo) | prompt pequeno |
| Instruções fixas ficam antes do contexto variável; Anthropic recebe marcação explícita de cache | permite aproveitar cache conforme o modelo e as condições do provedor |
| Memória configurável de 6 a 24 falas (padrão 12) e **resumo** atualizado a cada 4 respostas, nos dois provedores | contexto limitado, preservando o resumo anterior |
| Modelo pequeno por padrão (`claude-haiku-5-5`) e respostas de até 350 tokens | custo por resposta baixo |
| Limite diário verificado antes de cada rodada; no máximo duas rodadas de ferramentas e uma resposta final | interrompe novas chamadas ao atingir o limite; chamadas em andamento e conversas simultâneas podem ultrapassá-lo |

A seção **Análises** do agente mostra, por período, conversas, mensagens, ferramentas, atividades no CRM, passagens e tokens; logo
abaixo, **Consumo e limite** mostra tokens do dia, da semana e por dia. O custo em dólar só aparece se você informar o preço do modelo
ali mesmo, em Consumo e limite (gravado como `ai_price_<modelo>` = `entrada,saída` por milhão de tokens): o sistema não inventa preços. A estimativa inclui os testes e considera o modelo usado em cada chamada. Tarifas específicas de cache e cobranças da Meta não entram na estimativa. Os tokens de cache dos dois provedores entram na contagem; testes são cobrados, mas ficam fora do limite diário de atendimento.

### O que o agente faz sozinho
* Responde só com o que está na base ou nas ferramentas: **buscar curso** (catálogo e mensalidade de tabela), **listar polos**,
  **simular bolsa** (estimativa, somente se habilitada pelo administrador e com percentual explicitamente informado pelo aluno) e **salvar dados do aluno** (nome, cidade, curso, modalidade, forma de ingresso, semestre).
* Nunca afirma mensalidade fixa até o fim do curso nem regressão de bolsa (regra fixa do prompt e aviso nas ferramentas).
* Quando os campos obrigatórios (Comportamentos, O que descobrir) estão preenchidos: atualiza o lead, anota o resumo no histórico da
  conversa, cria uma tarefa para o consultor e **passa a conversa para quem assume** (por padrão, a fila comercial do polo do aluno,
  respeitando a regra de distribuição da fila, rodízio ou menos ocupado).
* Quando o aluno pede uma pessoa, o assunto foge da base, o limite diário acaba ou algo falha: passa para a equipe, nunca fica mudo.

### O agente aprende com você (aba Aprendizado)
1. Se o agente não achar a resposta, ele diz ao aluno que vai confirmar, **guarda a pergunta** e passa a conversa para a equipe.
2. Se você preencheu **WhatsApp para receber os avisos** (Configurações, Aprender com a equipe), recebe uma mensagem: "o agente não soube responder…".
3. Quando alguém da equipe responde ao aluno, a resposta vira uma **sugestão** em *Aprendizado → Para revisar* (e você recebe outro aviso no WhatsApp, até 20 por hora).
4. Você edita e clica em **Aprovar e ensinar**. A partir daí o agente usa a resposta: como conhecimento (padrão) ou sempre com o mesmo texto.
5. Nada é aprendido sem a sua aprovação. Também dá para ensinar direto: na aba *Testar agente*, use **Corrigir esta resposta**.

Na aba *Base de conhecimento*, **Testar uma pergunta** mostra quais trechos o agente leria, e cada resposta do teste informa em quais documentos ela se baseou.

### Gemini (Google)
* Terceiro provedor, ao lado de OpenAI e Anthropic. A chave fica em **Agentes de IA → Chaves** (`ai_gemini_key`, guardada cifrada
  como as outras). Com ela salva, os modelos Gemini aparecem na escolha de modelo dos Ajustes do agente (`GET /ai-agents/providers`
  diz só se cada chave existe, nunca a chave).
* Chamada pela API REST oficial (`generateContent` da v1beta, com chamada de função), em `AiServices/Gemini.ts`: o pedido no formato
  do chat da OpenAI é traduzido para o Gemini e a resposta volta no mesmo formato, então ferramentas, resumo, revisão de resposta,
  teto diário e contagem de uso são os mesmos. A chave vai no cabeçalho `x-goog-api-key`, nunca no endereço.
* Os modelos 2.5 Flash respondem sem raciocínio (ele consumiria o limite curto de resposta); o 2.5 Pro usa o menor orçamento de
  raciocínio (128 tokens), cobrado como saída.
* Erros: chave inválida (o Gemini responde 400), cota esgotada e bloqueio pelos filtros de segurança do Google viram mensagens claras.
* Preço de referência em `AiServices/Prices.ts` (tabela pública do Google para prompts de até 200 mil tokens); confira com a sua conta.
* Ainda não usa o Gemini: busca por sentido (embeddings da OpenAI), transcrição de áudio, leitura de PDF escaneado e de prints,
  análise curricular e geração de fluxos. Essas partes seguem com a chave da Anthropic ou da OpenAI.
* LGPD: no nível gratuito da API, o Google pode usar o conteúdo para melhorar os produtos dele. Use uma chave de projeto com
  faturamento ativo.

### Limites honestos
* OpenAI, Anthropic e Gemini usam ferramentas, resumo e as mesmas orientações. A resposta depende do modelo; testes automáticos não garantem aderência absoluta a instruções livres nem conversão comercial.
* A busca por sentido depende da chave da OpenAI. Sem ela (ou desligada), a busca é só por palavras, e perguntas com sinônimos
  pouco comuns podem não achar o trecho; cadastre uma pergunta frequente com as variações.
* PDF escaneado só é lido com uma chave de IA e dentro dos limites abaixo. A leitura por imagem pode errar letras de uma digitalização
  ruim: confira o texto do documento na aba Base de conhecimento.
* A proposta em rascunho feita pela IA ainda não existe: hoje a IA entrega os dados e o resumo, e o consultor monta a proposta.

### Busca por sentido na base de conhecimento
* Cada trecho da base ganha um **embedding** da OpenAI (`text-embedding-3-small`, 512 números, guardado em `KbChunks.embedding`)
  quando o documento é salvo ou editado. Os trechos antigos são lidos em segundo plano (`workers/KbEmbeddings.ts`): 50 a cada
  2 minutos, uns 1.500 por hora.
* A pergunta também vira um embedding (com CPF, e-mail e telefone mascarados antes) e é comparada com os trechos do agente e os
  compartilhados, no próprio servidor (sem pgvector), no máximo `ai_kb_semantic_max_chunks` trechos (2.000).
* O resultado junta as duas buscas: 60% o sentido e 40% a posição na busca por palavra. Um trecho achado só pelo sentido precisa ser
  bem parecido com a pergunta; no máximo dois trechos do mesmo documento (`AiServices/EmbeddingRank.ts`).
* **Chave:** a mesma da transcrição de áudio (Configurações → IA, `OPENAI_API_KEY` do servidor ou um agente OpenAI ativo).
* **Sem chave, com `ai_kb_semantic` = `0`, com o limite diário atingido ou com a OpenAI fora:** a busca continua só por palavra, como antes.
* **Custo e limites:** cada chamada reserva espaço nos limites diários de IA (`ai_daily_token_cap`, `ai_daily_usd_cap`) antes e grava o
  uso depois, como "Resumos e leituras". O preço de tabela é US$ 0,02 por milhão de tokens: uma base de 1.000 trechos custa menos de
  US$ 0,01 para ser lida, e cada pergunta, uma fração disso. A mesma pergunta em 10 minutos não é paga de novo.
* **O que vai para a OpenAI:** o texto da base (institucional) e a pergunta da pessoa com os dados pessoais mascarados.

### PDF escaneado
* **Base de conhecimento:** um PDF sem texto (escaneado, ou com as letras salvas como desenho) é lido pela IA de visão, página por
  página como imagem (`AiServices/ScannedPdf.ts`). Usa a chave da Anthropic (ou, sem ela, a da OpenAI), o mesmo modelo da análise
  curricular. O texto que volta segue o caminho de um PDF comum (trechos e busca), com CPF mascarado.
* **Análise curricular:** já era lida assim (`analysis/services/pdf/vision.ts`); agora segue o mesmo limite de páginas.
* **Limites:** no máximo `ai_vision_max_pages` páginas por PDF (6; Configurações → Limites e orçamento, cartão Leituras e gatilhos),
  e cada página reserva espaço nos limites diários de IA antes da chamada. Com páginas demais, sem chave ou com o limite atingido,
  a pessoa recebe uma mensagem clara do motivo e pode colar o texto.

### Comportamentos e retomadas
* **Conduzir para a matrícula**: habilitado por padrão. A IA responde à dúvida antes de qualificar e o sistema acrescenta uma pergunta específica quando a resposta termina sem pergunta. Ao completar a qualificação, avisa a transferência e registra o encaminhamento para a equipe.
* **FAQ sem IA**: desligada por padrão, pois o texto pronto não é adaptado às instruções. Desligada, a FAQ correspondente serve como fonte para a resposta do modelo.
* **Simulação de bolsa**: desligada por padrão; mesmo ligada, não confirma oferta, pagamento ou matrícula.
* **Retomadas**: o administrador ativa e monta uma cadência de **até 3 retomadas**, cada uma com o seu tempo (5 a 1.380 minutos, contados da última mensagem enviada) e o seu texto (até 600 caracteres), sem chamada à IA. Em **Se a última não for respondida** escolhe se a conversa fica aguardando o lead, passa para a equipe ou é encerrada. `Tickets.botReminderCount` guarda quantas já saíram; a próxima mensagem do lead zera a contagem e libera a cadência de novo. Um agente salvo antes da cadência continua com uma retomada só (`followUp.minutes` e `followUp.message`).
* A rotina verifica candidatos a cada minuto, em lotes de 50 por agente, dentro do horário da conexão e nas primeiras **23 horas desde a última mensagem do lead** (margem antes da janela de 24 horas). Não reabre conversas com templates. A cobrança da mensagem depende da Meta e do canal; não há promessa de gratuidade.
* Não envia retomada para contatos que recusaram mensagens, atendimentos encerrados, grupos, histórico, leads ganhos/perdidos, atendimentos assumidos por humanos ou fluxos em andamento. Uma atualização condicional evita duplicação entre workers; falha de envio não é repetida automaticamente, pois a entrega pode ter ocorrido.
* **Ação ao responder da FAQ** (`AiServices/FaqAction.ts`, colunas `KbDocuments.faqAction` e `faqSector`): cada pergunta frequente
  escolhe o que acontece depois da resposta pronta (só com **FAQ sem IA** ligada). **Responder e continuar** (padrão, como antes);
  **Passar para a equipe** (motivo `faq`; com **Setor** Secretaria, Financeiro, Comercial ou Tutoria, vai para a fila da conexão cujo nome
  tem o setor; sem essa fila, o destino de sempre); **Encerrar o atendimento** (`endByAgent`, que nunca fecha a conversa de um atendente).
  Só a ação Responder ganha o próximo passo da venda no fim do texto.
* **Limite de ofensas** (Comportamentos, `persona.offenseLimit`, padrão 2, 0 desliga; `AiServices/Offense.ts`): lista curta de palavrões e
  insultos em português, por palavra inteira, sem acento. `Tickets.aiOffenses` guarda só a contagem da conversa, nunca o texto. Antes do
  limite a IA responde normalmente e o prompt ganha uma linha pedindo respeito e foco no assunto; no limite a conversa vai para a equipe
  (motivo `ofensas`) e o agente para.
* **Encerrar quando a pessoa some** (Configurações, `persona.idleClose`, desligado por padrão; `workers/AiIdleClose.ts`): X minutos (padrão
  10, mínimo 3) depois da última mensagem do agente sem resposta, pergunta **uma vez por conversa** "Posso ajudar em mais alguma coisa?"
  (`Tickets.aiIdleAskedAt`); Y minutos depois (padrão 30) sem resposta, encerra com `endByAgent` (motivo "a pessoa não respondeu à pergunta
  final"; a pesquisa de satisfação vai se a conexão a envia ao encerrar). Se a pessoa respondeu no meio, não pergunta de novo: encerra Y
  minutos depois da última resposta do agente. Nunca com atendente, IA desligada, conversa fechada, etapa de roteiro esperando a pessoa ou
  boleto recente; e nunca junto com a **Retomada automática** (ligar um desliga o outro na tela, e o servidor ignora o encerrar quando a
  retomada está ligada). No pacote pronto, vem ligado só no Atendimento geral e na Secretaria; agentes que já existem não mudam.
* A recusa explícita no atendimento com IA desativa a automação e registra `optOut`. Orientações comerciais ficam em **Regras do atendimento**; fatos, cursos e respostas aprovadas ficam na base de conhecimento. Abrir **Testar agente** salva as orientações atuais antes do teste.

### Verificação antes de usar com leads reais
Execute `cd backend && npm run test:ai` para testar o fluxo com dependências simuladas, sem banco, tokens pagos ou mensagens reais. Os builds de backend e frontend também precisam passar. No painel, valide as orientações da sua instituição com exemplos de preço, objeção, dados já informados, pedido de atendente e informação desconhecida. As mudanças no código precisam ser publicadas e a retomada precisa ser ativada no agente para valer em produção.

Referências: [instruções e contexto na OpenAI](https://developers.openai.com/api/docs/guides/prompt-engineering), [cache de prompts](https://developers.openai.com/api/docs/guides/prompt-caching) e [política de mensagens do WhatsApp](https://whatsappbusiness.com/policy/).

### Retomada, passagem para a equipe e áudio

- **A pessoa voltou depois de um tempo** (6 h ou mais desde a nossa última mensagem):
  - o histórico enviado ao modelo marca a volta com uma nota, por exemplo
    `[Nova conversa em 23/11 às 00:03, 3 dias depois da anterior]`;
  - mensagens curtas repetidas, como "oi", "oi", são lidas uma vez só;
  - o prompt ganha o bloco **Retomada da conversa** (`resumeContextOf`, `AiServices/RunAiAgent.ts`), com:
    - há quanto tempo a pessoa sumiu;
    - se o atendimento anterior terminou (conversa encerrada e reaberta, matrícula feita ou perdida) ou ficou pela metade;
    - a etapa do funil, o resumo e a nossa última mensagem.
  - O agente responde à mensagem nova:
    - se for só um cumprimento e o atendimento anterior ficou pela metade, lembra em uma frase onde parou e faz **uma** pergunta para continuar;
    - se o atendimento anterior terminou, cumprimenta de volta e pergunta como ajudar agora, citando o último assunto.
  - Ele nunca cumprimenta como se fosse a primeira conversa e nunca diz que uma mensagem "não chegou".
  - No modo simples, o resumo é atualizado antes de responder.
  - Vale para o modo simples e para as etapas de IA dos roteiros, inclusive o agente comercial.
- **Passar para a equipe sem deixar pergunta no ar:**
  - no modo simples, a conversa só é passada quando **a própria resposta** completou os dados. Dados que sobraram de um atendimento anterior não disparam a passagem no primeiro "oi";
  - a resposta perde a pergunta final, e o aviso de que um consultor continua vai num balão separado;
  - ao reabrir uma conversa depois de 2 h, a contagem de respostas da IA recomeça. Os dados coletados e o resumo ficam como memória.
- **Áudio:**
  - toda nota de voz que chega para a IA, no modo simples e nos roteiros, é transcrita uma vez (`transcribeMessage`, `AiServices/Transcribe.ts`) e guardada em `Messages.transcript`;
  - o histórico mostra `[áudio] "o que a pessoa disse"` em todos os turnos seguintes, então o agente não perde o raciocínio;
  - um áudio que ainda está baixando é esperado por alguns segundos.
  - **Sem chave da OpenAI**, ou com a transcrição desligada: o agente pede uma vez para a pessoa escrever e, na segunda, passa para a equipe.
  - **Chave usada, em ordem:**
    1. a de Configurações → IA;
    2. a variável `OPENAI_API_KEY` do servidor;
    3. a de um agente OpenAI ativo.
  - **Interruptor:** `ai_transcribe_audio` (ligado por padrão).
  - **Áudios das conversas entre pessoas** (lead, consultor e tutor, nos números de WhatsApp oficial e QR Code; grupos e outros canais
    ficam de fora): `workers/HumanTranscription.ts` transcreve em segundo plano, a cada minuto, até 10 áudios por vez, nunca no
    caminho que recebe a mensagem (`services/AiServices/HumanTranscription.ts`).
    - Só áudios das últimas 48 horas e com pelo menos 2 minutos (o agente de IA e o download vêm primeiro). Ligar não transcreve o
      que é mais antigo.
    - **Uma vez por mensagem** (`Messages.transcribeTriedAt`, também quando não havia fala ou deu erro): o mesmo áudio nunca é pago
      duas vezes. O agente de IA marca o mesmo campo.
    - **Interruptores:** precisa de `ai_transcribe_audio` e da chave da OpenAI, e do próprio `ai_transcribe_human`, **desligado por padrão**: o dono liga depois do aviso à equipe e aos leads (LGPD).
      Ficam em **Agentes de IA > Passagem para a equipe > Mensagens de voz** (gestão).
    - **Limites:** os limites diários de gasto da IA (`ai_daily_token_cap`, `ai_daily_usd_cap`) e um teto próprio de minutos por dia
      (`ai_transcribe_human_daily_minutes`, 120; zero para). Áudio com mais de `ai_transcribe_human_max_minutes` (10) ou mais de
      12 MB não é enviado. Com o teto atingido o áudio espera e é transcrito quando houver espaço, dentro das 48 horas.
    - **Custo (estimativa):** a OpenAI cobra cerca de US$ 0,006 por minuto de áudio (`whisper-1`, tabela de 2026-11). Com o teto
      padrão de 120 minutos por dia, no máximo cerca de US$ 0,72 por dia (uns US$ 22 por mês). Com áudios de 30 segundos, 120
      minutos são uns 240 áudios por dia. O uso entra em Custos como "Resumos e leituras", sem agente.
    - **Na conversa:** o texto aparece embaixo do áudio, com o rótulo "Transcrição", para quem já pode ver a conversa (a mesma
      permissão das mensagens; a conversa aberta recebe o texto na hora).
    - **LGPD:** o áudio vai para a OpenAI só para virar texto. A equipe e os leads devem saber que as conversas são analisadas.
      Na revisão diária o texto é **pseudonimizado, não anonimizado**: CPF, telefone, e-mail, números longos e os nomes da conversa
      (lead e consultor) viram marcadores, mas nomes de terceiros (parentes, empregador), endereços e números falados por extenso
      podem passar.

### Agente escolhido numa campanha
Em Campanhas, no passo Envio, **Quem atende as respostas › Um agente de IA** entrega ao próprio agente as conversas de quem respondeu à
campanha nos 7 dias seguintes ao envio (`CampaignServices/ReplyAgent.ts`, `FlowServices/CampaignFlow.ts`). A primeira resposta marca a
conversa (`Tickets.campaignId`, `Tickets.campaignUntil` = 7 dias depois da resposta) e, enquanto a marca vale, esse agente é o agente da
conversa (`findAgentForTicket`), mesmo sem estar ligado naquele número: responde pelo caminho de sempre (`RunAiAgent.ts` ou o roteiro em
blocos dele), com as ferramentas, opções, base de conhecimento, limites e custos dele. O objetivo da campanha e "O que ele deve fazer" entram
na parte variável do prompt, só nessas conversas e só para esse agente (nunca no teste nem no copiloto). As outras conversas do número
seguem o atendimento de sempre.
Ele responde a qualquer hora, na frente do agente do número, dos fluxos que começam em qualquer mensagem e do menu antigo; só um fluxo por
palavra-chave ou o roteiro dele em andamento vêm antes. Não entra quando: a resposta chegou depois dos 7 dias do envio, a pessoa pediu para
sair (SAIR, "não tenho interesse": só a confirmação vai), alguém da equipe já escreveu depois do envio, a conversa está com um atendente,
o agente passou para a equipe (`aiActive` desligado), está desligado ou saiu da campanha. Sem chave de IA, a pessoa é avisada e a equipe
assume, como em qualquer conversa do agente.

### Pacote pronto e "Ativar" em um passo

- **O que vem pronto** (`SystemServices/StarterPack.ts`): quatro agentes do modo simples (Atendimento geral, Secretaria e documentos,
  Recuperação de lead parado, Pós-venda do aluno; `FlowServices/AgentTemplates.ts`) e três automações (Confirmação de matrícula,
  Documentos recebidos e Follow-up de lead parado; `FlowServices/Templates.ts`), cada automação com o gatilho do seu evento. Textos
  genéricos, sem emoji, sem valor, bolsa ou prazo. Ferramentas só no necessário: secretaria e pós-venda não usam curso nem polo; nenhuma
  ferramenta que mexe no CRM vem ligada.
- **Quando instala:** no início do contêiner (`scripts/bootstrap-production.js`) e logo depois de salvar a empresa. Pula enquanto a empresa
  não tem nome ou não há instituição. Instala **uma vez**: a configuração `starter_pack_installed` guarda cada modelo já instalado, e o
  que o cliente apagar não volta.
- **Tudo nasce desligado:** agentes desligados e sem número, fluxos em rascunho e gatilhos desligados. Nada disso conta no "Comece aqui"
  (que conta agentes ligados e fluxos publicados).
- **Ativar** (`POST /ai-agents/:id/activate {whatsappIds}` e `POST /flows/:id/activate {whatsappId}`, só gestão;
  `FlowServices/Activate.ts`): grava o número, publica o roteiro com as mesmas regras do Publicar (`FlowServices/Publish.ts`) e liga o
  agente ou o fluxo e os gatilhos dele. Roteiro com erro: 422 com os pontos a corrigir e nada gravado. Sem chave de IA:
  `ERR_AI_KEY_REQUIRED` ("Cadastre a chave de IA em Configurações antes de ativar o agente."); um agente criado antes da chave passa ao
  provedor que tem chave. Sem número: `ERR_ACTIVATE_CONNECTION_REQUIRED`.
- **Na tela:** Agentes de IA e Automações (aba Fluxos) mostram "Pronto para ativar" (`GET /starter-pack`) com o botão Ativar, que abre uma
  janela pedindo só o número (o agente aceita mais de um). No assistente de implantação, ligar um agente passa pelo mesmo Ativar.
- **Modo simples sem curso:** as regras fixas de curso, polo e bolsa só entram no prompt quando "Buscar curso" ou "Listar polos" está
  ligada no agente. Sem texto próprio, o agente se apresenta como assistente virtual de atendimento da empresa configurada
  (`institutionName()`).
- **Prospecção B2B** (`prospeccao_b2b`): modelo genérico para vender a empresas, só na galeria de modelos (não entra no pacote). Confere se
  fala com quem decide, entende o cenário, apresenta pela base de conhecimento e marca uma demonstração. Sem ferramentas de curso e sem
  a lista de cursos (`persona.catalog = false`). O uso da Ingressa para vender o sistema está em `docs/INGRESSA-VENDAS.md`.
- Fora do pacote: boleto a vencer (não há evento de boleto nos gatilhos; o envio de boletos tem a área própria), pesquisa de satisfação
  ao finalizar (já existe a pesquisa ao finalizar por número, K10) e aniversário (o lead não tem data de nascimento).
- Testes: `backend/tests/channels/starter-pack.test.ts`, `starter-activate.test.ts`, `starter-templates.test.ts`,
  `scripts/ai-agent.test.js` (modo simples) e `frontend/src/__tests__/pronto-para-ativar.test.js`.

## Chatbot de menus
Além de submenu, texto, fila, atendente, IA e encerrar, há passos que **seguem o fluxo**: *perguntar e guardar a resposta*,
*perguntar o polo e enviar à equipe dele*, *mover o lead de etapa*, *etiquetar* e *avisar outro sistema (webhook)*. O botão
**Testar o fluxo** simula a conversa sem enviar nada. Quem larga o menu pela metade recebe **um** lembrete depois de 30 minutos
(configuração `chatbot_reminder_minutes`, 0 desliga), dentro do horário comercial e da janela de atendimento.

## Construtor de fluxos: blocos de lógica e integração
Em **Chatbot e fluxos**, além das mensagens, perguntas e ações no CRM:

- **Requisição de API** (`webhook` no código, compatível com os fluxos antigos):
  - Configura método (GET, POST, PUT, PATCH, DELETE), endereço, até 10 cabeçalhos e corpo em JSON.
  - Variáveis como `{{curso}}`, `{{nome}}` e `{{lead.course}}` vão codificadas no caminho e na consulta, e nunca no domínio, que é o que a administração aprovou (C-02). No corpo, vão entre aspas.
  - Com o corpo vazio, o bloco envia o mesmo de antes: ids e respostas guardadas.
  - "Guardar da resposta" leva um caminho do JSON (`dados.situacao`, `itens.0.nome`) para uma variável. Com o nome de um campo do lead, o valor vai também para o cadastro.
  - `{{api_status}}` guarda o código HTTP.
  - Uma resposta 2xx segue por "Deu certo". Um erro ou tempo esgotado segue por "Deu erro", ou pela saída normal se "Deu erro" não estiver ligada.
  - Os limites: só endereços públicos (`SafeUrl`), sem redirecionamento, 8 s e 100 KB.
  - Os valores dos cabeçalhos voltam mascarados à tela, não vão na cópia do fluxo e não seguem o bloco para outro domínio. O log mostra só o domínio.
  - No simulador nada é chamado.
- **Atualizar campo** (`setfield`): até 10 alterações em ordem. As ações são:
  - definir, com variáveis;
  - limpar;
  - somar, para números, como um contador de tentativas;
  - acrescentar texto.
- **Condição**: cada condição vale com todas as regras (E, o padrão dos fluxos antigos) ou com qualquer uma (OU). Os operadores incluem "começa com", "maior que" e "menor que" (números; vazio nunca vale).
- **Execuções** (aba do painel lateral do fluxo, `GET /flows/:id/runs`, só gestão):
  - lista as execuções da mais nova para a mais antiga, com filtro por situação (esperando, em espera, terminou, com a equipe);
  - mostra o bloco onde cada execução espera e o link do atendimento;
  - não mostra texto da conversa nem nome. Clicar destaca o bloco no quadro.
- **Galeria de modelos**:
  - Ao criar um fluxo, os modelos aparecem em grupos (Captação, Atendimento, Retomada, Instagram), com busca.
  - Os modelos do Instagram ("Comentário no post vira conversa" e "Menção no story") começam por gatilho.
  - "Consulta a outro sistema" mostra o bloco de API. Troque o endereço antes de publicar.

Não há bloco de código (JavaScript) nos fluxos, por segurança. A paleta lembra: para chamar outro sistema, use Requisição de API.

### Início, espera, anexos e ligar no editor
- **Quando a automação começa** (bloco de início, `StartTrigger.js`): o painel do bloco escolhe entre
  - mensagem recebida: a primeira mensagem da conversa, uma palavra-chave ou **qualquer mensagem sem fluxo em andamento**
    (`any_message`, `FlowServices/Entry.ts`). Esta roda no máximo uma vez a cada 10 minutos por conversa. A precedência é
    palavra-chave, depois primeira mensagem, depois qualquer mensagem. A entrada antiga `any` continua valendo como primeira mensagem;
  - execução manual: só por gatilho, pelo bloco Chamar fluxo ou pelo teste;
  - um acontecimento do sistema: os mesmos gatilhos da aba Gatilhos (mesma tabela, mesmas rotas e travas), ligados a esta automação.
    O painel lista, liga, pausa, edita e exclui os gatilhos dela.
  O cartão de início mostra o resumo ("Quando: Etiqueta colocada (Bolsista)").
- **Espera**: em segundos, minutos, horas ou dias (de 5 segundos a 30 dias). Grava `seconds`; fluxos antigos com `minutes` continuam
  iguais. O worker confere as esperas a cada 5 segundos.
  "Como esperar → Até uma data e hora" (`mode: "until"`, `date` e `time`) espera até o dia e horário escolhidos, no fuso da empresa
  (`BlockRules.delayResumeAt`). Uma data que já passou segue na hora. O cartão mostra "Espera até dd/mm/aaaa às HH:MM".
- **Rodar automação na mão** (`POST /flows/:id/run` com `{ticketId}` ou `{leadId}`, `FlowServices/ManualRun.ts`): o botão
  "Rodar automação" fica na ficha do contato da conversa e na ficha do lead, e lista os fluxos publicados. Podem usar admin,
  coordenação, consultor e tutor, só em conversas e leads que já podem ver (`middleware/canRunFlow.ts`).
  - Pelo lead, o sistema acha ou cria a conversa e a abre em nome de quem clicou.
  - Não roda em grupo, em quem pediu para sair, em conversa com outro fluxo em andamento, nem, na API oficial, fora das
    24 horas quando o primeiro bloco envia texto livre.
  - Como quem clicou já atende a conversa, o fluxo envia mesmo assim (`vars.__manualBy`): a regra "conversa com atendente, o robô
    não fala" só é pulada para a pessoa que rodou.
- **Anexo na mensagem**: imagem (até 5 MB), áudio e vídeo (até 16 MB) ou arquivo (até 30 MB), enviados pelo envio de mídia de
  sempre, com o texto como legenda. No simulador aparece "[Imagem: nome]".
- **Condição "Mensagem"**: compara com a última mensagem da pessoa (no simulador, a resposta digitada).
- **Transferir**: a opção "Coordenação do polo do aluno".
- **Colocar etiqueta**: "Criar a etiqueta se não existir" (só para quem pode criar etiquetas) cria pelo nome na hora de rodar.
- **Ligar e desligar no editor**: o mesmo botão da lista (publicar e despublicar, com as mesmas confirmações).

### Alcançar o lead fora das 24 horas e outros blocos
- **Modelo aprovado** (`FlowServices/TemplateBlock.ts`): escolhe um modelo aprovado da Meta (a lista vem da mesma leitura das campanhas,
  `GET /campaigns/templates`) e preenche cada `{{n}}` com texto e campos do fluxo (vazio vira "-"). Sai pelo número oficial da conversa,
  pelo mesmo envio das campanhas (chave "modelos liberados", orçamento e teto do mês). Mesmas travas das campanhas: quem pediu para sair e
  quem não tem consentimento não recebem. Número por QR Code, recusa da Meta ou uma pessoa atendendo dentro das 24 horas: segue pela saída
  "Falhou", com o motivo em `{{modelo_motivo}}` e no histórico da automação. O bloco conta `ERR_TEMPLATE_FAILED`.
- **Primeiro bloco = modelo:** quando o primeiro bloco que fala é o Modelo aprovado (passando por Início, Comentário, Ação no CRM e
  Atualizar campo), o gatilho Data e hora e os gatilhos de lead não deixam de fora quem está fora das 24 horas (`Graph.firstActionIsTemplate`).
- **Campos personalizados do lead** (`cf_<código>`, de Configurações do CRM): Pergunta aberta guarda neles, Atualizar campo define, limpa,
  soma e acrescenta, e a Condição lê (`lead.cf_<código>`). O valor passa pela validação do tipo do campo; o que não cabe fica só no fluxo.
- **Condições novas:** "A última mensagem tem anexo" e "O lead existe no CRM".
- **Variáveis novas:** `{{responsavel}}` (primeiro nome do responsável), `{{telefone}}`, `{{email}}` e `{{data_hoje}}` (fuso da empresa).
  São lidas na hora e não ficam guardadas na execução. Uma resposta da pessoa com o mesmo nome vale mais. (Conversas não têm protocolo,
  então não há `{{protocolo}}`.)
- **Criar tarefa:** tipo, prioridade e quem faz (o responsável pelo lead, uma pessoa ou ninguém).
- **Anexo de um endereço** (bloco Mensagem, `FlowServices/RemoteMedia.ts`): só `https`, variáveis só depois do domínio, endereço público
  (a mesma proteção do bloco API, conferida de novo na conexão, sem redirecionamento), tipo e tamanho do anexo escolhido. O log guarda só o
  domínio.
- **Espera com horário:** "Continuar só dentro de um horário" (por exemplo 9h às 11h, fuso da empresa). Se o tempo acabar fora do horário,
  a conversa continua no próximo horário, num momento sorteado dentro dele.
- **Repetir para cada item:** lê uma lista de uma variável (JSON ou separada por vírgula, ponto e vírgula ou linha), até 50 itens. A saída
  "Para cada item" leva aos blocos que usam `{{item}}` e `{{item_numero}}` e volta ao bloco; "Terminou" segue depois do último.

## Gatilhos dos fluxos
**Menu → Chatbot e fluxos → aba Gatilhos.** Um gatilho liga um acontecimento a um fluxo publicado, que roda na conversa aberta (ou aguardando)
da pessoa. A aba lista todos os gatilhos; "Abrir na automação" abre o editor com o bloco de início selecionado, e "Novo gatilho"
pergunta a automação e abre o início dela. Gatilhos sem automação (só avisar a equipe ou responder comentários) seguem pela janela
antiga, no botão "Sem automação". Além dos acontecimentos de contato, CRM, etiqueta e conversa, há:

* **Data e hora** (`FlowServices/ScheduledTriggers.ts`, `workers/FlowSchedules.ts`, a cada minuto):
  - uma vez (dia e horário) ou toda semana (dias escolhidos e horário), no fuso da empresa;
  - para os leads de uma etapa e/ou de uma etiqueta, e opcionalmente de um polo (etapa ou etiqueta é obrigatória);
  - o horário é marcado no banco (`lastRunAt`) antes de enviar: o mesmo horário nunca roda duas vezes, mesmo com o servidor
    reiniciado. Um horário perdido por mais de 6 horas é pulado, em vez de sair atrasado;
  - cada lead passa pelas mesmas travas das mensagens automáticas da retenção: quem pediu para sair fica de fora; nos números por
    QR Code valem o modo seguro, o teto diário e o intervalo entre envios; na API oficial, quem está fora das 24 horas fica de fora
    (o fluxo envia texto livre). Conversa no meio de outro fluxo não é interrompida;
  - na API oficial, um fluxo cujo primeiro bloco é um Modelo aprovado alcança também quem está fora das 24 horas;
  - no máximo `flow_datetime_max_leads` leads por vez (200). `runCount` soma os leads alcançados.
* **Lead parado, Lead perdido há alguns dias e Sem resposta há alguns dias na etapa** (`CrmServices/Cadences.ts`, `FlowServices/LeadTicket.ts`):
  - abrem ou reabrem a conversa do lead (o número do histórico dele, senão o padrão), como "Rodar automação", só depois de conferir que o
    lead pode ser alcançado (saída, janela de 24 horas com a exceção do modelo, teto do QR Code). Conversa no meio de outro fluxo fica de fora;
  - o lembrete (`LeadReminderLogs`) só é gravado depois que o fluxo começou. Quem não foi alcançado fica marcado como tentado
    (`tried:...`) e só é procurado de novo no dia seguinte;
  - perdido: uma vez por perda, do dia marcado até 7 dias depois; sem resposta na etapa: contado da entrada na etapa ou da última mensagem
    do lead, uma vez por silêncio;
  - os dois de reativação juntos alcançam no máximo `flow_reactivation_daily_max` leads por dia (100, em Configurações, Limites e orçamento).
* **Campo do lead mudou:** a etapa mudou (de uma etapa e/ou para uma etapa), uma etiqueta foi colocada no lead (pela ficha ou por um
  fluxo) ou o curso mudou (para um curso).
  - **Uma vez por lead a cada 24 horas** por gatilho, marcado no banco (`LeadReminderLogs`, chave `trigger:<id>`).
  - **Sem laço:** um fluxo iniciado por um gatilho que muda a etapa ou a etiqueta não dispara o mesmo gatilho de novo, e no máximo
    dois gatilhos desse tipo podem se encadear (`FlowServices/TriggerSchedule.ts`).

* **Webhook recebido** (`webhook.received`, `FlowServices/FlowHook.ts`): outro sistema chama
  `POST /public/flow-hooks/<endereço>` com JSON (até 64 KB) que traz o telefone (`phone`, `telefone`, `whatsapp` ou `celular`) e, se quiser,
  `name`, `email` e `baseLegal`.
  - O endereço aparece **uma vez**, ao salvar o gatilho ou em "Gerar novo endereço" (o antigo para de valer). O banco guarda só o
    hash (`AutomationTriggers.hookTokenHash`), e o log mascara o endereço.
  - O lead é criado ou atualizado com origem "Webhook". Sem base legal no corpo nem consentimento anterior, nada é enviado.
  - Responde `202` com `started` e, quando não roda, `reason` (`sem_base_legal`, `pediu_para_sair`, `fora_da_janela`,
    `automacao_em_andamento`, `nao_iniciada`). Endereço errado ou gatilho pausado: `404`; fluxo despublicado: `409`.
  - Os campos do corpo viram variáveis `{{webhook.campo}}` (até 50, 500 caracteres cada).

### Instagram: comentários e menções em story
`services/ChannelServices/InstagramComments.ts`, eventos `instagram.comment` e `instagram.story_mention` em `FlowServices/Events.ts`.
* **Comentário em post:** filtros de conta, post (escolhido entre os últimos 24, ou todos) e palavras (uma por linha ou vírgula;
  maiúsculas e acentos não importam; a palavra precisa aparecer inteira). Quando vários gatilhos servem, vale o mais específico
  (post escolhido, depois palavras, depois o mais antigo).
  - **Como a palavra aparece** (`matchMode`): palavra inteira em qualquer parte (padrão, como antes), contém (também dentro de outra
    palavra), começa com (o começo do comentário) ou frase exata (o comentário inteiro; pontuação e espaços repetidos não contam).
  - **Exigir seguir o perfil** (`requireFollow`, **desligado por padrão**): a Meta só informa se a pessoa segue
    (`is_user_follow_business` do perfil do usuário na API de mensagens) depois que ela escreve, então a conferência acontece quando a
    pessoa responde a mensagem privada. Se não segue, o sistema pede **uma vez** com os botões "Abrir o perfil" e "Já sigo" (postback;
    o toque chega como a mensagem "Já sigo") e guarda quando pediu (`InstagramCommentActions.followAskedAt`, migração
    `20270304000002`). Tocou "Já sigo": confere de novo; segue, entrega os botões e o fluxo; ainda não segue, avisa que não encontrou.
    Se a pessoa escreve outra coisa depois do pedido, a conversa segue com o agente ou a equipe. Se a Meta não responder a consulta,
    a entrega acontece mesmo assim (o lead não fica preso).
  - **Resposta pública:** uma das variações (uma por linha) é sorteada e publicada como resposta ao comentário.
  - **Mensagem privada:** a resposta privada que o Instagram permite uma vez por comentário, em até 7 dias.
  - **Fluxo (opcional):** começa quando a pessoa responde a mensagem privada (uma vez, em até 7 dias). Sem fluxo, a resposta segue
    para o agente ou a equipe como qualquer mensagem.
  - **Botões de link (opcional):** até 3 botões que abrem uma página. **Decisão:** a doc da Meta de respostas privadas só mostra
    texto (`message.text`), então a resposta privada sai como texto e os botões vão na mensagem seguinte, uma vez, assim que a pessoa
    responde (antes do fluxo, se houver). Sem a mensagem privada os botões não são aceitos (`ERR_TRIGGER_IG_LINKS_NEED_DM`).
  - Cada comentário vira uma linha em `InstagramCommentActions` (chave única `commentId`): um webhook repetido é atendido uma vez.
    Os comentários da própria conta são ignorados. O botão **Execuções** do gatilho mostra quem comentou e como foi cada passo.
* **Menção em story:** o story aparece na conversa como "Mencionou você em um story" e o fluxo do gatilho responde no direct. Com
  esse gatilho ativo, o agente e os outros fluxos não respondem a menção.
* **Botões de link** (`helpers/LinkButtons.ts`): no Instagram e no Messenger saem como o modelo genérico da Meta (um cartão com até
  3 botões `web_url`, nome do botão até 20 letras; texto de até 80 letras vira o título do cartão, texto maior vai antes numa
  mensagem própria). No WhatsApp e nos outros canais os links vão escritos embaixo do texto ("Nome: endereço"), e é isso que a
  conversa guarda em todos os canais. Três lugares usam: o bloco de fluxo **Mensagem com botões de link** (variáveis no texto e no
  endereço; um endereço que ficar inválido é deixado de fora), o gatilho de comentário e o item **Botões de link** do "+" da conversa
  (`POST /messages/:ticketId/links`, mesma permissão de enviar mensagem). Nenhuma permissão nova da Meta.
* **Moderação dos comentários** (Conexões, botão **Moderação** da conexão Instagram; só a gestão, `GET/PUT
  /channels/:whatsappId/instagram/moderation`): **desligada por padrão**, uma regra por conexão. Ligada, oculta no post
  (`POST /{comment-id}?hide=true`) o comentário com telefone, CPF (com dígito conferido), e-mail ou palavra da lista (palavra inteira,
  sem diferença de acento). Quem comentou ainda vê o próprio comentário. A gestão que alcança a conexão recebe um aviso no sino com o
  motivo ("um telefone", "um CPF"...), **sem copiar o comentário nem o dado**; se a Meta recusar, o aviso pede para conferir a
  permissão. Todo comentário que o webhook traz fica em `InstagramComments` (chave única `commentId`): um webhook repetido não é
  ocultado nem avisado de novo, e o gatilho de comentário continua respondendo normalmente. `services/ChannelServices/InstagramModeration.ts`.
* **Comentários** (menu lateral, `/instagram/comentarios`; `services/ChannelServices/InstagramCommentInbox.ts`): os últimos comentários
  que o webhook trouxe (`InstagramComments`), com o post, o que já foi feito (oculto, respondido no post, mensagem privada enviada) e
  dois botões: **Responder no post** (`POST /{comment-id}/replies`, quantas vezes quiser) e **Mensagem privada** (a resposta privada
  da Meta: **uma por comentário, em até 7 dias**). A trava é `InstagramComments.privateReplyAt` (migração `20270304000003`), tomada
  antes de chamar a Meta e devolvida se a Meta recusar; um gatilho que já mandou a mensagem privada também conta. A conversa aparece
  em Conversas quando a pessoa responde. Comentários anteriores a esta versão não aparecem (a lista vem do webhook).
  - **Quem usa:** a gestão que alcança a conexão (a coordenação só as conexões dos seus polos, como em Conexões) e a equipe que
    atende a conta: consultor numa conexão de atendimento (ou sem equipe), tutor numa de tutoria; nunca a conexão de outra pessoa;
    relacionamento não usa (`canUseInstagramConnection` em `middleware/canManageWhatsapp.ts`). Ocultar ou mostrar de novo um
    comentário é só da gestão (`POST .../visibility`).
* **Saúde da conexão** (Conexões, botão Saúde): conta, validade do acesso, permissão de comentários, aviso de comentários no webhook
  e última atividade, com o que fazer em cada item.
* Precisa da permissão `instagram_business_manage_comments` e do campo `comments` no webhook (pedidos no login do Instagram).
  Contas conectadas antes disso precisam usar **Entrar de novo**.

## Conversas
* **Fixar** (até 5, pessoal) e **Arquivar** (some da caixa para todos; a próxima mensagem do contato traz de volta). Menu da
  setinha no item da lista e botões no cabeçalho da conversa; a aba *Arquivadas* mostra as arquivadas.
* **Listas e permissões**: cada pessoa vê as próprias conversas e as que aguardam atendimento nas suas filas. Consultor e tutor
  não veem as conversas um do outro, nem na lista.

* **Retenção de dados** (desligada por padrão): o administrador pode definir em **Configurações > Retenção de dados** depois de
  quantos dias o arquivo dos áudios já transcritos de conversas encerradas é apagado (a transcrição fica; áudio sem transcrição não
  é apagado) e depois de quantos dias o conteúdo das conversas encerradas e paradas é apagado. Conversa aberta, de contato com outro
  atendimento aberto ou de lead com matrícula esperando confirmação nunca é tocada. Ligar exige uma simulação recente. A conversa mostra "Conteúdo apagado pela política de retenção" no lugar. Regras e proteções em
  `BANCO-DE-DADOS.md` (Backup, teste de restauração e limpeza).

### Mensagem com falha, contato bloqueado e resposta rápida com arquivo
* **Tentar de novo**: a mensagem da equipe que não chegou (ícone vermelho) mostra o motivo e o botão "Tentar de novo", que envia o
  mesmo texto ou arquivo como uma mensagem nova (`POST /messages/:id/retry`, pelo mesmo envio de sempre). Só quem pode enviar na
  conversa; cada falha é reenviada uma vez. No WhatsApp oficial, fora das 24 horas, é recusado com o aviso de usar um modelo.
* **Erros da Meta em português**: os códigos mais comuns do WhatsApp oficial (24 horas, número sem WhatsApp, Meta escolheu não
  entregar, tipo não aceito, problemas de modelo, muitas mensagens ao mesmo número, número não registrado, pagamento, país) viram
  uma frase curta com o que fazer, na bolha e na nota da conversa (`backend/src/helpers/MetaErrors.ts`). Código desconhecido mostra
  o texto da Meta.
* **Bloquear contato** (spam), no menu da conversa, com confirmação: a gestão (nos contatos que vê) ou o atendente da conversa.
  As mensagens do contato continuam guardadas, mas não abrem nem reabrem conversa, não contam como não lidas, não avisam ninguém e
  não acionam fluxo, chatbot, IA nem webhook (`InboundServices/BlockedInbound.ts`). Ao bloquear, a conversa sai da caixa e a IA
  desliga. Campanhas pulam o contato. "Desbloquear" fica no menu da conversa e no painel do contato.
* **Resposta rápida com arquivo**: imagem, áudio, vídeo ou PDF de até 16 MB (o tipo é conferido pelo conteúdo). Ao inserir com "/",
  o arquivo abre na prévia com o texto como legenda, e sai pelo "Enviar" de sempre. As permissões das respostas rápidas não mudam.

### "Digitando…" e reações por canal
| Canal | Atendente → contato: digitando | Contato → atendente: digitando | Reações (enviar) | Reações (receber) |
|---|---|---|---|---|
| WhatsApp por QR Code | sim | **não** (o WhatsApp não informa) | sim | sim |
| WhatsApp Cloud API | não (a API não oferece sem responder uma mensagem) | **não** | sim | sim |
| Telegram | sim | **não** (bots não recebem) | sim (emojis aceitos pelo Telegram) | sim |
| Messenger | sim | **não** | sim (👍 ❤️ 😂 😮 😢 😡) | sim |
| Instagram | sim | **não** | só ❤️ | sim |
| Chat do site | sim | sim | não | não |

Os canais que dizem **não** não entregam o evento a sistemas de atendimento. Não é uma limitação deste sistema.

### Quando um contato vira lead

- O contato vira lead quando a pessoa escreve para nós pela primeira vez, em qualquer canal.
- Um contato digitado pela equipe, ou uma conversa aberta pela equipe (mensagem do sistema, do celular, campanha, modelo),
  fica só em Contatos e na carteira de quem conversa com ele. Não entra no funil nem nas contagens do Painel do CRM.
- Para levar ao CRM antes de a pessoa responder: marque "Incluir no CRM como lead agora" ao cadastrar o contato, ou use
  "Criar lead" no painel do contato na conversa.
- A rotina que roda a cada atualização do servidor (`backfillLeads`) segue a mesma regra: só registra quem já escreveu.

## Operação e custos

As regras da operação ficam no grupo de cada assunto em Configurações:

- **Horário e atendimento:** prazos de resposta, escalonamento, fila de fallback, tarefas comerciais e a capacidade de cada atendente. Administração e coordenação alteram.
- **Custos → Limites de gasto:** limites diários da IA e da Meta e o consumo de hoje. Só a administração altera.
- **Leitura das conversas copiadas do WhatsApp do consultor:** a mesma chamada que classifica a conversa também avalia o atendimento (técnica,
  persuasão, negociação, escrita, agilidade, grade, proposta, retorno, previsão de conclusão e disciplinas na transferência, o que melhorar e
  por que não converteu). Custa uns US$ 0,0002 a mais por conversa com o modelo mais barato (limite da resposta: 900 tokens). Os campos, as telas
  e as regras de quem vê estão em `docs/WHATSAPP-NUMEROS.md`, "A avaliação do consultor".
- **Modelos da Meta:** a autorização de envio com modelos. Só a administração altera.
- **Entregas e arquivos:** as entregas a conferir e a revogação de links de arquivos.

- Cada período sem resposta é acompanhado, mesmo depois do primeiro contato humano. Um alerta inicial e um escalonamento são registrados por período. Horário comercial, grupos, contatos de equipe e contatos que recusaram mensagens são respeitados.
- A distribuição automática considera pausa de recebimento e capacidade de conversas abertas. Zero significa sem limite. Se ninguém estiver disponível, a conversa fica visível na lista de atendimentos sem responsável; o sistema tenta distribuir novamente. A pessoa também pode pausar o recebimento em **Meu dia**.
- Tarefas automáticas e manuais atualizam `nextFollowUpAt`; conclusão e exclusão recalculam a próxima pendência. A migração recalcula os registros existentes.
- Propostas enviadas e abertas sem retorno, e cobranças pendentes, criam uma única tarefa por evento. Respostas do candidato, conclusão, recusa de contato e pagamento interrompem o acompanhamento correspondente. Esses acompanhamentos não enviam mensagens por conta própria.
- A tela **Meu dia** reúne pessoas aguardando resposta, tarefas, propostas e cobranças. A equipe abre o lead para decidir a próxima ação.

### Autorizações de envio

Inbox, IA, campanhas, agendamentos e cobranças passam pela mesma validação. Um contato que pediu para parar não recebe novos envios, exceto a confirmação de saída. Mensagens automáticas respeitam o horário da conexão; a confirmação de saída e o aviso de fora do horário são exceções de serviço. A janela de Meta é verificada por contato e conexão. Fora da janela, o WhatsApp Cloud exige um template aprovado; templates ficam bloqueados até autorização administrativa. Instagram e Messenger não recebem essa exceção de WhatsApp. Exceção própria deles, **desligada por padrão**: com `outbound_meta_human_agent` ligado (Configurações, Modelos; só a administração), uma mensagem **digitada por uma pessoa da equipe** (`byHuman`: não automática e com autor) depois das 24 horas e até 7 dias da última mensagem da pessoa sai com `messaging_type: MESSAGE_TAG` e `tag: HUMAN_AGENT` (`helpers/HumanAgentTag.ts`). IA, fluxos, campanhas, cadências e lembretes nunca usam a etiqueta. Só ligue depois que a Meta aprovar o recurso "Human Agent" do app; sem a aprovação, a Meta recusa o envio.

Cada tentativa autorizada tem um registro persistido. Campanhas e agendamentos usam identificadores estáveis. Mensagens que ficaram em envio durante uma interrupção passam para conferência; não voltam automaticamente à fila. Em **Conferir entregas**, o gestor verifica a conversa e registra entrega ou falha. Para reenviar, cria um novo envio deliberadamente. A revisão não apaga a reserva de custo de uma tentativa ambígua, pois não comprova a cobrança do provedor.

### Orçamento

Os limites globais são opcionais (zero = ilimitado). A administração recebe alertas ao atingir 80% e 100% dos valores configurados, considerando valores utilizados e reservados. O limite global de IA inclui atendimento, resumo e testes. Antes da chamada, o sistema reserva uma margem conservadora baseada nos bytes do pedido e no limite de saída; pedidos concorrentes não podem reservar o mesmo saldo. Ao registrar o consumo, a reserva é liberada na mesma transação. Chamadas de resultado incerto conservam a reserva até o fim do dia.

Preços por modelo continuam no agente, em **Análises → Consumo e limite**. Um orçamento em dólares depende de preços cadastrados; consumo do dia sem preço impede autorizar um novo gasto por esse orçamento. Tarifas estimadas de serviço e de templates Meta são configuradas separadamente. São estimativas de controle, sem importação ou conciliação automática das faturas. Categoria, destino, cache e tarifas reais podem diferir dos valores cadastrados. Indicadores por matrícula/qualificado comparam totais do dia, sem afirmar atribuição causal.

### Anexos privados

Arquivos em `/public` agora exigem links assinados com validade de uma hora. Links de mensagens também verificam se a mensagem foi excluída. A tela renova anexos quando necessário; usuários autenticados só renovam anexos de conversas a que têm acesso. Logos e fotos locais também recebem URLs assinadas. Links antigos sem assinatura deixam de funcionar: reabra o cadastro/conversa para obter o endereço atualizado.

O administrador pode revogar um arquivo pelo nome em **Operação e custos**; isso bloqueia novos acessos, inclusive com links ainda válidos. Downloads já realizados não podem ser recolhidos.

### Publicação

A migração `20261110000001-operational-continuity` adiciona disponibilidade/capacidade, marcadores de alerta, chaves de tarefas e registros de envio/reserva. As tabelas novas usam RLS sem acesso pelo cliente Supabase. Publique backend e frontend juntos, aplique a migração e só então habilite as opções de envio desejadas.

`npm run test:ai`, `npm run test:security`, `npm run test:channels`, i18n, build e lint são verificações de publicação. A integração cria e remove um banco PostgreSQL temporário e usa provedores simulados. Railway e o atualizador da VPS conferem os jobs `verificar` e `integracao` da revisão exata antes de publicar. O bloqueio precisa ser instalado no servidor e as regras de proteção da branch precisam exigir esses jobs. Um serviço externo que publica por conta própria, como a Vercel, precisa respeitar os mesmos checks nas configurações da conta.

## Sem roteiro publicado a IA não atende

Um agente que tem roteiro (criado por modelo ou com IA) e nunca o publicou não fala com as pessoas: sem o roteiro o modelo responderia
livre, fora do processo ensinado. A conversa vai para a equipe (motivo `sem_roteiro`), o registro da conversa diz por quê e o responsável
pelo agente é avisado. O cartão do agente mostra "Roteiro não publicado". Exceção: o rascunho feito a partir de um agente
que já atende pelo formulário ("converter em blocos" e o roteiro aprendido) não muda nada até ser publicado
(`RunAiAgent.scriptNotPublished`).

Em qualquer modo, a lista de cursos ofertados (com o formato de cada um) vai ao modelo, e uma resposta que afirma um curso fora dela é
trocada antes de chegar à pessoa (`CommercialServices/InventedCourse.ts`). Curso que deixou de ser ofertado é desligado em Cursos e
materiais (coluna Oferta) ou em Configurações do CRM, aba Cursos.


## IA fora do ar, avisos gerais e NPS baixo

**IA fora do ar** (`AiServices/Outage.ts`). Quando o agente não responde por um motivo que para todas as conversas (chave não cadastrada,
chave recusada com 401/403, saldo acabado com 429 de cota, provedor com 5xx ou fora de alcance), o sistema guarda o estado na configuração
`ai_outage` (início, motivo e provedor) e a conversa vai para a equipe com o motivo `ia_indisponivel`. Erro de uma conversa só (pedido
estranho, limite diário do agente, 429 de muitas chamadas) não marca o estado e segue com `sem_resposta`. A administração e a coordenação
veem uma faixa vermelha no topo de todas as telas ("A IA não está respondendo: motivo. As conversas estão indo para a equipe."), lida de
`GET /ai-outage` e do aviso ao vivo `aiOutage`. A cada 5 minutos, enquanto o estado existe, uma chamada mínima ao provedor do agente que
falhou testa se ele voltou (dentro dos limites de gasto: com o limite atingido, o teste espera). Quando responde, o estado é limpo, a gestão
recebe "A IA voltou a responder" no sino e as conversas passadas à equipe com `ia_indisponivel` depois do início, ainda abertas e **sem
atendente**, voltam para a IA, que responde a última mensagem da pessoa. Conversa com atendente nunca volta.

**Avisos gerais** (Agentes de IA > Configurações gerais > Avisos gerais; tabela `AgentNotices`). Um aviso curto (até 500 caracteres) para
alguns polos ou todos, por no máximo 72 horas. O agente recebe os avisos válidos agora para o polo da conversa (pela fila ou pelo lead; sem
os dois, pelos polos do dono do número) na parte do prompt que muda, com a regra de usar só quando a pessoa perguntar. A Caixa mostra os
avisos valendo para os polos de quem está atendendo numa faixa fina no topo da lista. A administração cria para qualquer polo; a coordenação
só para os seus polos e só encerra os avisos dos seus polos. Rotas: `GET/POST /agent-notices`, `PUT /agent-notices/:id/end` (gestão) e
`GET /agent-notices/active` (qualquer perfil, só os avisos dos seus polos).

**NPS baixo vira ação** (`CrmServices/NpsDetractor.ts`). Nota de 0 a 6, além da tarefa do tutor e da etiqueta "Detrator NPS", avisa no sino
a coordenação do polo do aluno (sem coordenação no polo, a administração). Se a conversa ainda está aberta e sem atendente, ela passa para a
equipe com o motivo `nps_baixo`: o robô para e a fila da secretaria do polo recebe a conversa, quando existe.

## Tutoria: auditoria de pendências, sem venda

A tutoria fala com quem já é aluno. Nela, a IA não conversa, não qualifica e não vende:
- `POST /tickets/:id/ai` recusa com `ERR_AI_NOT_ON_TUTORING`;
- o atendimento automático (fluxos, chatbot antigo, menu de filas, pasta de cursos) não responde em conversa da tutoria, a não ser que haja um agente posto de propósito no número ou na fila da Tutoria;
- as sugestões e os resumos nunca usam o agente comercial;
- o copiloto comercial não aparece na tutoria.

A IA da tutoria só **audita**, e para a **gestão acadêmica** (administração e coordenação da área acadêmica, a mesma regra de Retenção). O tutor não vê nem usa.

- **Quando lê:** a cada 30 minutos (`workers/TutoringAudit.ts`), lê as conversas da tutoria que:
  - têm mensagem nova desde a última leitura (`Tickets.tutoringAuditedMessageId`);
  - estão paradas há meia hora;
  - têm mensagem do tutor.
- **O que aponta** (`services/TutoriaServices/Issues.ts`):
  - chamado, CAA ou protocolo aberto;
  - retorno prometido;
  - documento pedido;
  - problema de acesso sem solução.
  - Também marca como resolvida a pendência que a conversa mostra resolvida.
  - Cada pendência traz uma ideia curta para a coordenação.
- **Custo baixo:**
  - usa o modelo mais barato do provedor da chave (`claude-haiku-5-5` ou `gpt-4o-mini`);
  - a resposta tem no máximo 300 tokens, sobre as últimas 30 mensagens de texto;
  - lê no máximo `tutoring_audit_max_tickets` conversas por dia (padrão 40);
  - respeita os tetos diários de gasto, com uso registrado como `reading`.
  - Liga e desliga em Alunos da tutoria → Pendências.
- **Dados pessoais:** o texto vai mascarado (CPF, telefones, e-mails, números de 8 dígitos ou mais, como protocolo e RGM, e os nomes viram marcadores). Fica guardado só o resumo curto.
- **Alerta:** aviso no sino para a gestão acadêmica (`tutoring_issue`), nunca para o tutor.
- **Tela:** Alunos da tutoria → aba **Pendências**, só para a gestão acadêmica. Nela a gestão:
  - registra o número e o nome do protocolo;
  - marca como resolvida, dispensa ou reabre;
  - cria uma pendência à mão;
  - pede "Ler as conversas agora".
- **Rotas:** `/tutoria/issues` (GET, POST), `/tutoria/issues/:id` (PUT), `/tutoria/issues/count`, `/tutoria/audit/settings` (GET, PUT) e `/tutoria/audit/run`. Todas exigem a gestão acadêmica.

### O lado do tutor: protocolos

O tutor vê uma versão simples, sem nada sobre a leitura da IA.

**Onde o tutor encontra os protocolos:**
- **Na conversa da tutoria:**
  - uma faixa "Falta o protocolo: …" para cada caso aberto, com o botão "Registrar protocolo";
  - os protocolos ainda abertos, com o botão "Resolvido";
  - em Mais ações, "Registrar protocolo" para um caso novo.
- **Em Meus alunos → Protocolos:** os casos do tutor que aguardam protocolo, os abertos e os resolvidos nos últimos 30 dias.

**O que o tutor faz:**
- Registra o número e o assunto do protocolo. Com "Avisar o aluno nesta conversa", o aluno recebe: "Registrei o seu atendimento com o protocolo N (assunto). Assim que eu tiver o retorno, te aviso por aqui."
- Marca como resolvido e, se quiser, avisa o aluno.

**Onde fica registrado:**
- Tudo fica no histórico do aluno (atividade do lead) e nos eventos da conversa (`TicketEvents.type = protocol`).
- A gestão vê o protocolo registrado pelo tutor na aba Pendências.

**Rotas** (tutor, acadêmico e gestão; o tutor só nas próprias conversas, e só em conversas da tutoria):
- `GET /tutoria/protocols`;
- `POST /tutoria/protocols`;
- `POST /tutoria/protocols/:id/resolve`;
- `GET /tickets/:ticketId/protocols`.

## Alertas de prazo de resposta (`workers/LeadSlaAlert.ts`)

- **Quando avisa:** a cada minuto, em horário comercial. O alerta sai quando o lead espera resposta além de `crm_sla_minutes` (padrão 15 min). Além de `crm_escalation_minutes` (padrão 30 min), o alerta é escalado para a gestão do polo.
- **Quando não avisa** (`services/NotificationServices/SlaRules.ts`):
  - a última mensagem do cliente encerra o assunto: "obrigado", "ok", "blz", uma figurinha ou uma reação (`helpers/ClosingMessage.ts`). Com "?" ela sempre conta como pergunta;
  - a espera começou há mais de `crm_sla_max_age_hours` (padrão 24 h; 0 desliga essa regra). Isso acontece com conversas copiadas do celular ou depois de uma parada do servidor. Essas conversas vão uma vez por dia para o sino, como "N conversas esquecidas", sem pop-up.
- **Na tela** (`components/CrmReminders`, `components/NotificationCenter`):
  - um aviso aparece uma vez só, e não mais como "Atenção" e "Algo deu errado" ao mesmo tempo;
  - o tempo aparece por extenso ("2 h 10 min", "3 dias");
  - vários avisos do mesmo tipo em poucos segundos viram um cartão só ("5 leads esperando resposta"), com o botão para abrir;
  - se a conversa do aviso já está aberta na tela, não aparece pop-up; o aviso fica no sino.

## Topo da conversa: resumir, marcar como respondida e pesquisa ao finalizar (K10)

- **Resumir:** o balão mostra o que o agente comercial guardou do lead (fora da tutoria) e o botão "Resumir com IA", que usa o resumo do
  copiloto (`POST /tickets/:id/copilot/brief`, texto mascarado, dentro do teto da IA). "Salvar como nota interna" grava o resumo, as
  pendências e o próximo passo como nota da conversa (`TicketNotes`), que só a equipe vê. Segue a chave do copiloto da conexão.
- **Marcar como respondida:** no menu, quando a última mensagem é do cliente (`POST /tickets/:id/reply-dismiss`). Sai de "Responder agora"
  e volta sozinha quando o cliente escreve de novo.
- **Pesquisa de satisfação ao finalizar:** chave por número (`Whatsapps.npsOnClose`, desligada por padrão; em Conexões). Ao finalizar,
  depois da despedida, o contato recebe a pergunta da Retenção (`CrmServices/Nps.sendCloseSurvey`, tipo `close`): só quem está no CRM,
  nunca grupo, equipe ou contato pessoal, uma vez a cada 20 dias e, no número oficial, só dentro das 24 horas (sem modelo). A nota, o
  tipo do toque e o motivo seguinte não passam por fluxo, chatbot ou agente (`answeringCloseSurvey` em `RunInboundAutomation`); a
  conversa volta a ficar finalizada, menos com nota de 0 a 6, que fica aberta e vira tarefa. A nota entra no histórico do lead e na
  Retenção (pesquisa de satisfação, linha "Ao finalizar a conversa").
