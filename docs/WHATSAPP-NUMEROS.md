# Números de WhatsApp: oficial central + carteira do consultor

## A decisão
- **Conversa com cliente acontece nos números oficiais**, pela API Oficial (Cloud API) da Meta: um número por polo, ou um número institucional.
  - Esses números não são banidos.
  - Aceitam campanhas e mensagens fora da janela de 24h, por meio de modelos aprovados.
  - A gestão vê todas as conversas.
- **O cliente é do consultor ("carteira")**: quem já foi atendido volta direto para o mesmo consultor quando escreve de novo, mesmo no número compartilhado.
  - O consultor assina as mensagens com o próprio nome. A opção "Assinar" do campo de mensagem vem ligada.
- **O WhatsApp corporativo do consultor (QR code)** fica só para quem ainda não migrou. É uma conexão não oficial e corre risco de banimento, principalmente com contatos frios e envios em volume.

## Quem cria e quem vê as conexões
- **A gestão** (`admin` e `coordenacao`) adiciona, edita e apaga conexões, incluindo o Instagram.
- **Instagram pelo login:** pede `instagram_business_basic`, `instagram_business_manage_messages` e
  `instagram_business_manage_comments`, e inscreve o webhook em mensagens, reações e `comments`. O app da Meta precisa ter essas
  permissões aprovadas. O botão **Saúde** da conexão mostra se a permissão de comentários e o aviso de comentários estão ativos
  (gatilhos de comentário em `IA-E-CONVERSAS.md`).
- **Número próprio por QR Code (desde 25/11/2026):** consultor, tutor e relacionamento conectam o próprio WhatsApp em Conexões,
  no botão **"Conectar meu WhatsApp"** (`POST /whatsapp/mine`, `canConnectOwnQr`).
  - É um número por pessoa (`ERR_QR_ALREADY_HAS`) e respeita o limite de números QR do servidor (`WHATSAPP_MAX_QR`).
  - O número nasce com o nome "WhatsApp de <primeiro nome>", em proteção "rígida" contra bloqueio, e vira o número de envio da pessoa.
  - A tela avisa que é conexão não oficial: sem envio em massa e sem contato frio. Campanhas grandes e avisos da tutoria saem pelo oficial.
- **Número QR Code de uma pessoa:** ao criar um WhatsApp por QR Code, a gestão escolhe em **"Responsável pelo número"** o consultor
  ou tutor. O número vira dele:
  - as conversas que chegam nele vão para ele;
  - vira o número de envio dele.

  A gestão pode trocar o responsável ou devolver o número à empresa depois.
- **Conexões para quem não é da gestão:** o item aparece no menu para quem tem ou pode ter um número QR Code próprio.
  - A tela mostra só esse número. A pessoa lê o QR Code com o celular, reconecta, desconecta e escolhe quais grupos viram conversas.
  - Os números da empresa, o Instagram e os botões de adicionar, editar e apagar não aparecem.
  - Sem número próprio, a tela mostra o cartão "Conectar meu WhatsApp".
- **No servidor:**
  - `POST /whatsapp`, `DELETE /whatsapp/:id` e `/channels/instagram/authorize` são só da gestão;
  - `POST /whatsapp/mine` cria o número QR da própria pessoa (consultor, tutor, relacionamento e a gestão);
  - as rotas de sessão (`/whatsappsession/:id`) e `PUT /whatsapp/:id` aceitam a gestão e o dono do número QR (`canManageWhatsapp`);
  - no `PUT`, o dono só muda os grupos (`groupsMode` e `allowedGroups`).

## Número QR que não volta (reaberturas e processos do navegador)
- O vigia (`workers/WhatsappWatchdog.ts`) reabre sozinho um número QR caído com o login salvo, a cada 30 min no máximo.
  Depois de 3 reaberturas sem sucesso, avisa os administradores e passa a tentar só uma vez a cada 6 horas. Para voltar na hora,
  clique em QR CODE e leia o código no celular.
- Ao fechar o navegador de um número (ou antes de abrir de novo), os processos do Chromium daquele número que ficaram abertos são
  encerrados (`browserProcesses.ts`). Antes, eles se acumulavam até o contêiner não conseguir criar processos ("pthread_create",
  "Cannot fork"), a API ficar doente e as atualizações travarem.
- Se a API travar assim, rode o workflow **"Reiniciar a API"**: com `executar = nao` só mostra quem segura o bloqueio da
  atualização e quantos processos há; com `executar = sim` encerra as atualizações presas e reinicia só o contêiner da API
  (1 a 2 minutos fora). Depois, rode "Atualizar a VPS".

## Versão do WhatsApp Web dos números QR (fixar a versão)

Cada número QR abre o WhatsApp Web num navegador do servidor (`whatsapp-web.js`). Sem configuração, vale a página que o site do WhatsApp serve
naquele dia, e uma atualização do WhatsApp pode quebrar a biblioteca: os números caem e não voltam. A variável `WWEBJS_WEB_VERSION` fixa a versão.

- **Sem a variável** (padrão): nada muda, vale a página que o site servir.
- **Com a variável** (por exemplo `WWEBJS_WEB_VERSION=2.3000.1017054665`, no `.env` do servidor): o sistema pede a página salva daquela versão
  a um arquivo público de versões (`WEB_VERSION_REMOTE` em `providers/WhatsApp/WebVersion.ts`, o arquivo de versões do projeto wppconnect) e abre
  essa página no lugar da atual. É a opção `webVersion` com `webVersionCache` da `whatsapp-web.js` instalada (1.34.8). O servidor precisa alcançar
  `raw.githubusercontent.com`.
  - `WWEBJS_WEB_VERSION_URL`: outro endereço com as páginas salvas (https, com `{version}` no lugar da versão).
  - `WWEBJS_WEB_VERSION_DIR`: uma pasta do volume com as páginas salvas como `<versão>.html`, em vez de um endereço.
  - `WWEBJS_WEB_VERSION_STRICT=true`: se a versão não puder ser carregada, o número não abre (em vez de abrir a página atual). Sem isto, o
    sistema cai na página atual e o número abre como antes.
- **Como trocar:** edite a linha no `.env` e rode "Reiniciar a API". Para voltar ao comportamento antigo, apague a linha (ou deixe vazia).
  Que versão usar: a que estava no ar quando os números estavam bons (o registro do servidor mostra "carregando" ao abrir cada número) ou uma
  da lista do arquivo de versões. Teste com **um** número antes de reiniciar todos.
- **Aviso:** se um número QR cair (`DISCONNECTED`) em até 15 minutos depois de o servidor subir, a gestão recebe um aviso no sino, uma vez por
  dia por número, sugerindo conferir a versão (também lembra se a versão foi trocada nessa subida). Número desconectado pelo celular ou com QR
  Code que expirou não gera esse aviso.
- **O que não existe:** ainda **não há teste automático com um número real**. Os testes conferem só a montagem das opções e o aviso; que a
  página fixada abre e conecta só se vê subindo um número de verdade. A cada troca de versão, confira à mão um número.

## Memória por número QR (Prontidão)

Cada número QR conectado roda o seu próprio Chromium. Em Configurações > Prontidão, o cartão "Memória do servidor" mostra a memória total
(o teto do contêiner, se houver), a livre, o uso da própria API e o que os números QR conectados usam. O uso de cada número é **medido** somando a
memória dos processos do navegador dele (`/proc`, só em Linux); quando não dá para medir, é uma **estimativa** (400 MB por número, ou o valor de
`WHATSAPP_QR_MB`). A soma conta páginas compartilhadas mais de uma vez, então fica um pouco acima do real.
O máximo de números QR sugerido é `(memória total - 3 GB de reserva) / gasto de um número`, arredondado para baixo. O gasto é a média medida dos números conectados (ou 800 MB se nenhum puder ser medido; constantes em
O máximo de números QR sugerido é `(memória total - 1 GB de reserva) / 400 MB`, arredondado para baixo (constantes em
`services/SystemServices/ServerMemory.ts`). A Prontidão avisa quando o `WHATSAPP_MAX_QR` configurado passa do sugerido. É só informação: o limite
que a API aplica ao criar números continua sendo o `WHATSAPP_MAX_QR` (padrão 3; na VPS de 8 GB cabem 2 a 3, pois cada número mediu 1,9 GB) e não é alterado pela sugestão.

## Contêiner próprio para os números QR (`APP_ROLE`, desligado por padrão)

O passo a passo para o dono (ligar, voltar, riscos) está em `docs/VPS-HOSTINGER.md`, "API separada do WhatsApp por QR Code". Aqui, como funciona.

- **Papéis** (`config/appRole.ts`, o único lugar que lê `APP_ROLE`): `all` (padrão, igual a sempre), `api` (HTTP, telas, socket.io; não abre
  sessão nem roda tarefa) e `whatsapp` (sessões QR e as tarefas, sem HTTP público). `server.ts` decide o que inicia por esse papel; a lista das
  sessões e tarefas sob a trava de líder está em `bootTasks.ts`, na ordem de sempre, e um teste (`tests/channels/app-role-boot.test.ts`) compara essa
  lista com a de antes da separação, papel por papel.
- **Provedor no papel `api`** (`providers/WhatsApp/RemoteProvider.ts`): um cliente HTTP fino com as mesmas operações do provedor real
  (`PROVIDER_METHODS` em `whatsappProvider.ts`, igualadas ao objeto real por `scripts/separation.test.js`; por isso `if (whatsappProvider.sendPoll)`
  responde como antes). Cada operação vira `POST /internal/provider/<operação>` no contêiner `whatsapp`, que executa no provedor real e devolve o
  resultado ou o mesmo erro (`AppError` com código, situação e dados). Arquivo dentro do volume (`INTERNAL_SHARED_DIR`) vai por caminho, fora dele
  vai dentro do pedido em base64. A cópia do histórico (`importChats`) vem em linhas, uma conversa por vez, e a API as grava à medida que chegam.
- **Erros** (traduzidos em `pt.js`): `ERR_WHATSAPP_UNAVAILABLE` (503) quando o pedido nem chegou ou foi recusado (contêiner fora, ainda subindo,
  não é o líder, segredo diferente): nada saiu, e o envio conta como recusa segura (`Deliver`, `SendWhatsAppMessage`, `SendWhatsAppMedia`), então
  a fila tenta de novo. `ERR_WHATSAPP_TIMEOUT` (504) quando o pedido foi e a resposta não veio: o envio pode ter saído, fica "incerto" e nunca é
  repetido sozinho.
- **Avisos de tela**: no `whatsapp` não há socket.io; `getIO()` entrega ao reemissor (`internal/RemoteEmitter.ts`), que faz `POST /internal/events` na
  API (um por vez e em ordem, com 2 novas tentativas), e a API emite no seu socket com as **mesmas regras de visão de hoje** (`emitFromInternal`
  passa por `eventAllowed`; o QR Code só vai ao administrador e ao dono do número). O dado é gravado antes de sair (o `toJSON` dos modelos esconde
  CPF e credenciais). As mensagens recebidas são gravadas no banco pelo `whatsapp` com o código de sempre.
- **Segurança do servidor interno**: porta própria (`INTERNAL_PORT`, 8081), fora do `app.ts` público e do Caddy, nunca em `ports` do compose. Toda
  rota exige o `INTERNAL_API_SECRET` (mínimo 32 caracteres, comparação em tempo constante, antes de ler o corpo), sem login de usuário. As rotas
  estão em `routes/internalRoutes.ts` e cada uma tem o motivo em `docs/ROTAS.md` (seção "Internas").
- **Pequenos avisos entre contêineres** (`internal/Bridge.ts`): quem enviou uma mensagem (para a autoria da mensagem que o celular repete), "um
  atendente assumiu" (cancela os temporizadores do robô, que moram no `whatsapp`) e iniciar ou parar o Telegram (o `whatsapp` é quem consulta o bot;
  dois consultando dão conflito).
- **O que não atravessa os contêineres** (limites conhecidos): o cache de configurações (15 s); o ritmo de envio (`SendGuard`) é contado em cada
  contêiner (o envio de uma pessoa pela API e o automático pelo `whatsapp` não somam o mesmo contador); um tique que chega antes de a mensagem
  ser gravada pela API é corrigido pela reconciliação de tiques (`AckReconciler`) e não pelo registro em memória; a prioridade da foto de perfil
  de quem escreve por canal da API (`pictureSoon`) vira a varredura normal; o "digitando" do web chat quando a resposta sai de uma tarefa de
  fundo. Nenhum perde mensagem.
- **O que foi testado**: unidades (papel, segredo, cliente contra servidor falso em HTTP real: sucesso, erro, tempo esgotado, porta fechada, segredo
  errado, não líder, arquivos, cópia em linhas, reemissor); `scripts/separate-e2e.js` (dois processos `api` + `whatsapp`, mais um segundo `whatsapp` e
  um `all`, no mesmo banco, com o provedor de teste `WHATSAPP_PROVIDER=fake`): envio e arquivo saem pelo `whatsapp`, QR Code, estado e mensagem
  recebida chegam ao socket da API, a cópia do histórico grava, a trava de líder impede um segundo dono, o `whatsapp` cai e volta sem a API
  cair, segredo errado. **Não foi testado** com Chromium e WhatsApp reais nem com dois contêineres Docker.

## Número QR: escolha do histórico por número (ESP-016)
Cada número por QR Code tem a sua escolha do que traz do celular (`services/WbotServices/HistoryChoice.ts`, colunas `historyMode`,
`historyDays`, `historyAiReading`, `historyChoiceBy`, `historyChoiceAt` em `Whatsapps`):
- **Só mensagens novas** (`historyMode = none`): nada do que já está no celular entra; nem a cópia ao conectar, nem o botão, nem
  "mensagens mais antigas" ao rolar, nem o "+" de um contato. As mensagens novas entram como sempre.
- **Histórico de 7, 30 ou 90 dias** (`historyMode = days`): só as conversas com mensagem nesse prazo, e só esses dias de cada uma.
  Grupos ficam de fora.
- **A IA lê o histórico?** (`historyAiReading`): sem leitura, as conversas copiadas ficam só para consulta e não vão para a fila de
  leituras (`GET /api/v1/leituras`) nem para a leitura interna. As conversas novas seguem a regra de sempre.
- **Sem escolha, nada antigo é copiado.** Ao conectar um número sem escolha, a tela Conexões pergunta sozinha: "O que este número
  traz para o sistema?", com a quantidade de conversas do período no celular, a estimativa de tokens da leitura (pela média das
  leituras já feitas) e o aviso de dados pessoais (LGPD). A escolha pode ser feita antes de conectar (o assistente de implantação usa
  a mesma tela, `components/HistoryChoiceDialog`): a cópia roda sozinha quando o número conectar.
- **Quem escolhe:** a primeira escolha é do dono do número ou da gestão. Mudar depois: só a administração ou a coordenação do polo do
  dono (número sem dono: só a administração). Cada escolha fica registrada em `WhatsappHistoryChoices` (quem, quando, o quê), e a
  tela Conexões mostra "Histórico: Últimos 30 dias, sem leitura da IA".
- **Rotas:** `PUT /whatsapp/:id/history-choice` (`{ mode, days, aiReading, startCopy }`), `GET /whatsapp/:id/history-preview?days=30`,
  `GET /whatsapp/:id/history-choices`. O botão **"Trazer histórico"** (`POST /whatsapp/:id/import-history`) usa a escolha do número
  (ou uma escolha nova no corpo, registrada antes da cópia).
- **Números que já existiam:** a migração deu a cada um o que ele fazia: `days` com o valor de `whatsapp_copy_days` (90 por padrão)
  e a IA lendo (o interruptor das leituras do administrador continua decidindo acima disso). Nada mudou para eles.
- **Interruptor geral:** `whatsapp_copy_enabled` desligado continua parando toda cópia.

## Número QR: como a cópia funciona
Com o histórico escolhido, ao ler o QR Code o sistema copia o WhatsApp do celular, sem ninguém clicar em nada (`autoImportHistory`, em
`services/WbotServices/ImportHistoryService.ts`).
- **Espera o celular:** logo depois da leitura, o WhatsApp Web ainda está recebendo as conversas. A lista é lida a cada 20 s até
  ficar do mesmo tamanho três vezes, por no máximo 6 minutos (`settledChats`, em `Implementations/chatSync.ts`). Se falhar ou vier
  vazia, tenta de novo depois de 1, 3 e 10 minutos, e também no próximo "conectado", enquanto `historyImportedAt` estiver vazio.
- **Rápida, sem travar o celular:** duas conversas por vez (`WHATSAPP_IMPORT_PARALLEL`), com até 25 s cada
  (`WHATSAPP_IMPORT_CHAT_TIMEOUT_MS`). A que trava é tentada de novo no fim. As últimas 100 mensagens de cada conversa vêm na cópia.
  As fotos vêm depois, aos poucos. Durante a cópia e nos primeiros 30 minutos (`WHATSAPP_SYNC_GRACE_MS`), a checagem de vida do
  navegador é mais paciente, para não reabrir a página no meio da sincronização (o celular mostrava "a sincronização parou").
- **Sem avisar:** tudo o que veio do celular entra como histórico, sem som, sem aviso, sem IA, sem fluxo e sem prazo de resposta.
  Antes da cópia, a checagem de 5 minutos não traz nada como mensagem nova (`chatBehind`). Só o que chega depois avisa.
- **Igual ao celular:**
  - no número de uma pessoa, as conversas com mensagem nos últimos 30 dias (`WHATSAPP_IMPORT_RECENT_DAYS`) e não arquivadas
    entram em **Atendendo** com o dono, com o contador de não lidas do celular. As mais antigas ficam em **Todas** e na busca;
  - arquivadas e fixadas ficam iguais ao celular;
  - todos os grupos e comunidades viram conversa, mesmo sem mensagem recente. A comunidade aparece no chip "Comunidades" do dono;
  - o contato que só tinha o número recebe o nome salvo na agenda do celular (ou o do perfil). Um nome digitado no sistema não muda.
  - **Nomes sempre em dia** (`WbotServices/CompletePhoneNames.ts`): em toda conexão e a cada 6 horas (`workers/PhoneNamesSync.ts`),
    quem conversa com o número e ainda aparece só com o número recebe o nome da agenda do celular, senão o nome do perfil do
    WhatsApp, senão o da empresa verificada. O número da empresa e o de administradores trazem também a agenda inteira como
    contatos; o número próprio de consultor ou tutor não cria contato da agenda, porque ela é pessoal.
  - No número da empresa (sem dono), tudo fica como histórico, sem responsável.
- **Mensagens mais antigas:** na conversa aberta, ao rolar até o topo, as anteriores vêm do celular, de 100 em 100, até o começo
  (`ChatHistoryFromPhone.ts`, até 3000 por conversa, `WHATSAPP_HISTORY_MAX_PER_CHAT`).
- **Contato aberto pelo "+":** a conversa já vem com as últimas mensagens do celular.
- **Progresso:** o topo de Conversas e a tela Conexões mostram "Trazendo as conversas do WhatsApp: 120 de 340".
- **De novo:** o botão "Trazer histórico" de Conexões refaz a cópia com a escolha do número. O que já está aqui não se repete.

## Depois da cópia: a leitura das conversas
A cópia traz só os **dias escolhidos para o número** (7, 30 ou 90; os números de antes ficaram com `whatsapp_copy_days`): conversas sem
mensagem nesse prazo ficam de fora, e de cada conversa só entram as mensagens desses dias (no máximo 100). Grupos não entram. O relatório da
cópia diz quantas ficaram de fora por serem antigas. A leitura das conversas copiadas só acontece quando a escolha do número diz que a IA lê.

A IA lê **uma vez cada conversa dos consultores dos últimos 30 dias** (`READING_IMPORT_LOOKBACK_DAYS`), em ordem, da mais antiga para a
mais nova (`services/ReadingServices`):
- **Quais:**
  - as do WhatsApp por QR de cada consultor, copiadas do celular ou não;
  - as do número oficial em que um consultor respondeu (só a IA respondeu: fica de fora).
- **Quando:** a copiada, logo depois da cópia. A que continua, depois de 24 horas sem mensagem nova (`READING_SETTLED_HOURS`).
- **Ficam de fora:** grupos, equipe, contatos pessoais, afiliados e as conversas da tutoria e do relacionamento.
- **Quem é o consultor da conversa:** quem mais escreveu nela, pela tela ou pelo celular (`authorUserId`, só quem é da venda). Sem ninguém,
  é o dono do número. O lead novo vai para esse consultor. Só a conversa copiada vira "carteira importada"; a que continua mantém a chegada que
  o CRM já tinha.
- **Áudios antes da leitura** (`ReadingServices/Audio.ts`):
  - cada áudio da conversa sem transcrição é baixado do celular (a cópia não traz o arquivo; só pelo QR e até 60 dias) e transcrito pela
    OpenAI, com o limite diário de minutos (`ai_transcribe_human_daily_minutes`, padrão 120) e os limites de gasto;
  - com o limite atingido, a leitura espera a próxima rodada, até um dia. Depois disso, lê com o marcador "[áudio sem transcrição]", sem
    inventar o conteúdo.
- **Reler um número:** o workflow **"Reler as conversas de um número"** (`reler-conversas.yml`, roda `scripts/reread-number.js` no servidor).
  - `executar = nao`: mostra, por número, quantas conversas estão lidas, na fila, com falha e quantas esperam leitura.
  - `executar = sim`: põe de novo na fila as conversas daquele número (ou de todos), e a API lê na próxima rodada (até 30 minutos).
  - Imprime só ids e contagens. Com a leitura desligada, não mexe em nada.

Quem lê é a IA do sistema, com o
modelo mais barato, ou o OpenBot pela API (veja `docs/API-V1.md`, "Fila de leituras"). O texto vai pseudonimizado: nome, CPF, telefone, e-mail
e números trocados por marcadores.

- **Filtro local, antes da IA (custo baixo):** uma conversa copiada só vai ao modelo se tiver alguma palavra de venda, do cliente ou do
  consultor (curso, faculdade, graduação, pós, EAD, matrícula, mensalidade, bolsa, polo, inscrição, valor, proposta, grade, vestibular...)
  ou o nome de um curso do catálogo. Sem isso (amigo, família, fornecedor), a leitura é fechada pela regra (`doneBy = regra`, `sem_sinal`),
  não custa nada e não mexe no CRM. A lista fica em `ReadingServices/Kinds.ts` (`hasSalesSignal`). Pedido de informação, anúncio,
  interesse, turma, vaga e semipresencial também contam. Exceção: uma conversa pessoal longa (6 mensagens ou mais) cujo lead o sistema
  criou sozinho tira esse lead do funil, salvo se a pessoa também fala por outro número.
- **O que o modelo lê:** as 8 primeiras e as 40 últimas mensagens, com os arquivos como uma linha do seu tipo ("[enviou um PDF: proposta]",
  "[enviou uma imagem]"), nunca o nome do arquivo. No topo vão os fatos que o texto não mostra: as datas, quem falou por último e há quantos
  dias, o que o consultor já enviou e se o contato está no cadastro de alunos.
- **A resposta do modelo é conferida pelos fatos (`ReadingServices/Evidence.ts`), antes de mexer no CRM:**
  - a etapa nunca fica abaixo do que foi feito: grade enviada = Qualificado; proposta em PDF (ou registrada no sistema) ou a taxa por Pix ou
    boleto = Proposta; ficha de matrícula enviada ou preenchida, ou comprovante depois da taxa = Matrícula em andamento;
  - "parou de responder" só vale com a última mensagem do consultor há 7 dias ou mais; com o cliente por último ou poucos dias, é "em andamento";
  - ninguém da equipe respondeu: o lead não sai da primeira coluna;
  - o funil sem a coluna da etapa usa a coluna anterior que existe, nunca uma depois;
  - um lead em "Sem resposta" ou "Follow-up" que a conversa mostra decidindo volta para a etapa da jornada;
  - quem está no cadastro de alunos nunca vira "Matrícula a confirmar": o lead que o sistema criou sai do funil.
- **Fila inteira e sem espera:** todas as conversas copiadas entram na fila de uma vez (antes, 500 por rodada), e a leitura logo depois da
  cópia espera uma rodada em andamento terminar, em vez de ficar meia hora parada. Uma leitura que falhou 3 vezes volta à fila uma vez por
  dia, até 9 tentativas.
- **Interruptor:** Integrações, "Leituras das conversas". Vem ligado (decisão do dono registrada pela coordenação em 26/11). Só o
  administrador liga, desliga, escolhe quem lê e roda uma rodada agora (`isSystemAdmin`). Desligado, nada entra na fila nem é lido, e a API
  não entrega leituras.

O que vira no CRM:
- **Não é lead** (amigo, família, colega): nada. Um lead que o sistema tinha criado sozinho para essa conversa sai do funil.
- **Em andamento:**
  - o lead fica com o dono do número, na etapa que a conversa mostra (só para frente), com o resumo e o próximo passo;
  - a leitura não muda as datas que o lead já tem (criação, matrícula, perda); só preenche o que está vazio;
  - não entra em "Novos para conferir";
  - se a última mensagem foi do consultor há 7 dias ou mais, sem resposta, conta como **pronto para follow-up** no resultado da leitura.
- **Matriculado:** a leitura **nunca matricula** ninguém, porque qualquer pessoa pode escrever "RGM 123" na conversa.
  - O lead vai para a coluna "Matrícula a confirmar", com a tarefa "Confirmar a matrícula" para o dono.
  - Se a conversa tiver um RGM (lido no código, nunca pela IA), ele aparece só como sugestão (`rgmSuggested`), com a data da mensagem que
    cita a matrícula (`enrolledAtSuggested`) e o polo citado, se o lead não tiver um.
  - Em **Tarefas**, a tarefa "Confirmar a matrícula" tem dois botões: "Confirmar matrícula" abre a tela de matrícula já com o RGM;
    "Não é matrícula" (`POST /leads/:id/not-enrollment`) devolve o lead ao funil, apaga a sugestão e fecha a tarefa.
  - Uma pessoa confirma pela tela de matrícula, com o comprovante. Até lá, nada conta em Matrículas nem em Metas.
- **Parou de responder ou desistiu:** vai para "Sem resposta" ou "Sem interesse", com o motivo de perda. O resumo e o próximo passo ficam no
  histórico do lead.
- **Situação da leitura:** Integrações, "Leituras das conversas", mostra quantas foram lidas e quantas estão na fila. Sem chave de IA, a
  leitura para; o aviso no sino só existe com os avisos da leitura ligados (veja abaixo).
- **Situações** (`categoryOf`, guardada no resultado de cada leitura): **esquecido** (o cliente falou por último e ninguém respondeu),
  **qualificado** (em andamento, qualificado ou com proposta), **pronto para follow-up** (o consultor falou por último) e **perdido** (desistiu).
- **Avisos no sino: desligados por padrão** (decisão do dono, 01/12; configuração `readings_notices`). Ligados, há um aviso só ao dono do
  número e à gestão do polo quando a leitura termina ("Leitura do WhatsApp: 40 leads (8 qualificados, 12 prontos para follow-up,
  5 esquecidos, 9 perdidos, 6 matrículas a confirmar)") e um aviso por dia se faltar a chave de IA.

A antiga tela **Recuperação** (abas Parados, Esquecidos, Qualificados e Matrículas a confirmar, "Ler de novo", campanha com oferta) saiu do
sistema em 01/12. As matrículas a confirmar ficam na coluna do funil e em Tarefas; reler um número é pelo workflow acima.

### Diagnóstico da carteira (`/crm/diagnostico`)
A leitura continua colocando os leads no funil sozinha, como foi decidido em 01/12. O Diagnóstico mostra o que ela encontrou e deixa
corrigir em lote (decisão do dono em 07/12).

**A tela mostra:**
- **Por número:** a data da cópia e o progresso da leitura (lidas, na fila, com erro).
- **Seis situações**, tiradas do resultado de cada leitura (`services/ReadingServices/Diagnosis.ts`):
  - Quentes;
  - Para retomar;
  - Esquecidos;
  - Perdidos;
  - Matrículas a confirmar;
  - Não é lead.
- **Lista:** filtrável por número e por situação, com o resumo, o próximo passo, a etapa atual e "Abrir conversa".

**Correções em lote** (`POST /crm/diagnostico/lote`, até 200 por vez):
- **Mudar etapa.**
- **Não é lead:** o contato vira amigo ou família e sai do funil e das estatísticas, como o botão da conversa. Um lead já matriculado não muda.
- **Voltar ao funil:** desfaz o "Não é lead".

Cada correção fica na atividade do lead e na leitura, que passa a mostrar "corrigido".

**Quem vê:**
- a administração vê tudo;
- a coordenação, os leads dos seus polos;
- os demais, só as conversas em que foram o consultor ou que vieram pelo próprio número.

Um id fora do escopo dá 403 e nada muda. A tela abre pela linha "carteira importada" do Painel do CRM.

### Reorganizar a carteira (botão no Diagnóstico, só o administrador)
Os leads criados antes das datas reais (CRM-B) e do autor de cada mensagem (CRM-A) recebem o que as conversas já mostram.

**Sempre em dois passos:**
1. **A prévia** (`GET /crm/reorganizar`) não muda nada. Ela traz quatro correções, cada uma com a contagem e exemplos de antes e depois:
   - **primeiro contato vazio:** passa a ser a data da primeira mensagem escrita por alguém da equipe, inclusive pelo celular, depois da primeira mensagem do cliente;
   - **último contato:** passa a ser a data da mensagem mais recente, do cliente ou da equipe, sem contar as automáticas, só para leads abertos;
   - **dono:** o lead aberto sem dono, ou de alguém que nunca escreveu para a pessoa, vai para o dono do número QR por onde ela escreveu (um número com "IA atende primeiro" não conta). O destino precisa ser:
     - alguém da área comercial (consultor ou coordenação), nunca o administrador nem a tutoria;
     - ativo e recebendo leads (`acceptsNewTickets`);
     - do polo do lead (um lead ainda sem polo pode ir para qualquer um deles).

     Com a fila comum ligada, esta correção não é feita: o dono é quem pega o lead na fila.
   - **nome:** o lead que ainda é só o número recebe o nome do contato.

   Os grupos de duplicados aparecem só como contagem, com link para a tela Duplicados.
2. **Aplicar** (`POST /crm/reorganizar`, com `regras` e o `token` de cada regra escolhida da prévia):
   - se os dados de uma regra mudaram desde a prévia, essa regra dá 409 e nada é aplicado. Mudar o dono de um lead não impede aplicar os nomes;
   - cada lead é gravado numa transação, junto com a atividade, e só se ainda tiver o valor que a prévia leu. Se mudou, fica como está;
   - o erro de um lead não para os outros;
   - no máximo 500 leads por vez: a resposta diz quantos restam (`remaining`), e a tela pede uma prévia nova para o resto.

Nada é apagado. Cada lead alterado ganha uma atividade "Reorganização da carteira", com o antes e o depois, que é o caminho de volta (não há botão de desfazer). A troca de dono e de nome segue o caminho normal: o histórico que a API v1 lê em `/eventos`, as tarefas do dono anterior, o polo, a nota do lead, a tela e o webhook `lead.updated`. Isso só vale para o dono e o nome: as duas datas só gravam o campo e a atividade.

### A avaliação do consultor (na mesma leitura)
A mesma resposta da leitura traz `avaliacao`, uma avaliação de como o consultor atendeu. Não há uma segunda chamada à IA. Vale só para leads; colega, amigo e conversa curta não são avaliados.
- **Notas de 0 a 10** (inteiras; `null` quando a conversa não mostra o ponto, e então ficam fora da média):
  - técnica: vínculo, perguntas para entender a pessoa, uma pergunta por vez, conduzir ao próximo passo;
  - persuasão: valor do curso, benefícios, prova e o prazo real da turma;
  - negociação: bolsa, resposta às objeções, proposta e fechamento;
  - escrita (`ortografia`): escrita correta e clara, sem abreviações;
  - agilidade: rapidez nas respostas e no retorno, pelo que a conversa mostra.
- **Sim, não ou sem evidência:** enviou a grade, apresentou a proposta, fez o retorno. Na transferência, segunda graduação ou aproveitamento
  (`transferencia`): apresentou a previsão de conclusão e as disciplinas aproveitadas. Fora disso, os dois ficam `null`.
- **Por que não converteu:** até 160 caracteres, vazio quando matriculou.
- **O que melhorar:** até 3 códigos de uma lista fixa (`IMPROVE` em `services/ReadingServices/Kinds.ts`, cada um com o nome e o "como fazer"
  que a tela mostra). Código fora da lista é descartado. A frase livre "melhorar" continua indo para o lead (`serviceTip`).
- A resposta é conferida no código (`parseEvaluation`): nota fora de 0 a 10 é limitada, texto não vira nota e o texto passa pela mesma
  limpeza de dados pessoais. Fica guardada em `ConversationReadings.result` (campo `evaluation`); nada novo em Leads.

Onde aparece (`GET /analytics/reading-coaching?from&to&userId`, padrão: últimos 90 dias pela última mensagem da conversa; `services/ReadingServices/Coaching.ts`):
- **Meu desempenho**, bloco "Como você atende (leitura das conversas)": as notas em barras, as porcentagens, os 3 pontos a melhorar com o que
  fazer e os leads de exemplo, e os motivos de não ter convertido (agrupados pelos motivos de perda). O consultor só recebe os próprios números,
  seja qual for o `userId` pedido.
- **Estatísticas › Treinamento**, "Como cada consultor atende": uma linha por consultor, com ordenação por coluna (no celular, um cartão por
  consultor); um clique abre os detalhes. A administração vê todos; a coordenação, só os consultores dos seus polos (a mesma regra de
  Estatísticas). Consultor fora dos polos da coordenação dá 403.
- **Conversas lidas antes da avaliação** contam como lidas, não como avaliadas. A tela diz "X de Y conversas já avaliadas". Para avaliar as
  antigas, releia o número pelo workflow "Reler as conversas de um número". Nada é lido de novo sozinho (custo).
- **Custo:** a instrução da leitura ficou cerca de 600 tokens maior e a resposta cerca de 150 a 200 tokens maior (o limite da resposta subiu de
  600 para 900 tokens). Com o modelo mais barato (gpt-4o-mini, US$ 0,15 por milhão de entrada e 0,60 de saída), são uns US$ 0,0002 a mais
  por conversa, e a leitura inteira fica em torno de US$ 0,0008 por conversa (mil conversas: menos de US$ 1). Com o OpenBot lendo, o
  custo é dele.

Uma vez por dia, a conversa de cada lead que se matriculou ou se perdeu nos últimos 30 dias também é lida.
- Estatísticas, Comercial, mostra "Por que perdemos" e "O que vendeu", com a comparação entre matrículas e perdas.
- As ideias saem das contas, sem IA.
- O limite por dia da IA do sistema fica em Integrações, "Leituras das conversas" (padrão 300).

## Como a carteira funciona
- **Dono do cliente**: é o **responsável no CRM**, se ele já conversou com o cliente. Se não, é **quem atendeu por último**.
- **Quando o cliente escreve de novo** num número compartilhado (sem dono), a conversa vai direto para esse consultor: sem robô, sem fluxo e sem rodízio.
  - Fica registrado o evento "returned_to_owner".
  - Vale também fora do horário do consultor. Nesse caso o cliente recebe um aviso, no máximo a cada 6 horas, dizendo quando o consultor responde.
  - O texto do aviso é editável em Configurações → Atendimento e CRM.
- **O que não tira o cliente do dono:**
  - o rodízio da fila;
  - o 2º alerta do prazo de atendimento: ele só avisa de novo;
  - a redistribuição de quem não tem número próprio: no número oficial não é preciso ter número próprio.
- **Transferência:** por padrão, a transferência manual passa o cliente para o novo consultor. Marque **"Só este atendimento"** para cobrir uma ausência sem tirar o cliente da carteira.
- **Desligar:** Configurações → Atendimento e CRM → "Cliente que volta a escrever fala com o mesmo consultor".

## Fila comum + carteira (desligada por padrão)

Configurações → Atendimento e CRM → "Fila comum" (`crm_queue_mode`, só a administração liga). Com ela **desligada** nada muda: o rodízio e a
distribuição por fila funcionam como hoje e o consultor só vê o que é dele.

Com a fila **ligada**:
- **Lead novo nasce sem dono** e a conversa fica "Aguardando", sem ir ao dono do número QR, ao rodízio da fila nem à distribuição do setor.
  Os leads que já existem sem dono (se houver) também entram na fila: confira a lista antes de ligar.
- **Todos os consultores veem o lead da fila** como um cartão (nome, telefone, curso, cidade e origem), no funil (filtro "Sem responsável" e a
  etiqueta "Na fila comum") e na aba **Fila** das Conversas, também quando ele chegou no QR de outra pessoa ou em outro setor.
  **CPF, documentos, e-mail e anotações só aparecem depois de assumir.** Grupos, conversas que já têm atendente, alunos matriculados, perdidos,
  alunos da tutoria e o histórico copiado do celular nunca entram na fila.
- **Assumir** (`POST /leads/:id/claim`, ou "Aceitar" na conversa): quem clicar primeiro vira o dono (a carteira); o segundo recebe "Outro consultor
  já assumiu". Tudo numa transação: o lead, as conversas dele sem atendente e o registro "Lead assumido da fila comum". O lead some das telas dos outros na hora.
- **Antes de assumir o consultor só lê.** Qualquer ação (editar, etapa, tarefa, nota, proposta, cobrança, responder a conversa) responde
  `ERR_LEAD_CLAIM_FIRST`. A administração e a coordenação (dos seus polos) também podem assumir.
- **A conversa continua no número onde chegou:** quem assume responde por esse número (se for o QR de outra pessoa, o cliente vê a resposta sair
  dele, e o celular dele mostra mensagens que ele não escreveu: avise a pessoa).
- **Quem assumiu não devolve** o lead à fila; só a gestão transfere.
- **Avisos:** um aviso "Lead novo na fila" por consultor (sem repetir) quando passa de 70% do prazo de resposta, em horário comercial; no prazo da
  escalada a gestão é avisada. Ao assumir, o aviso é marcado como lido. A tarefa de proposta e de taxa nasce quando o lead tem dono (ao assumir).
- **Desligar** devolve o rodízio; os leads já assumidos continuam com os donos. Nada é apagado.

## Montagem na Meta (uma vez)
1. Use **um app** no Meta for Developers e **uma conta do WhatsApp Business (WABA)** verificada no nome da instituição.
2. Cadastre cada número (polo ou institucional) na WABA. No Chat, cada número vira uma conexão "API Oficial", com o Phone Number ID dele.
3. Use um **token permanente** de "usuário do sistema", no Business Manager → Usuários do sistema, com as permissões `whatsapp_business_messaging` e `whatsapp_business_management`. Token temporário expira em 24h, e a conexão fica vermelha.
   - **Sem token permanente** (a Meta às vezes trava a verificação da conta ao gerar o do usuário do sistema): use o token de 24 h de Casos de uso → WhatsApp → Configuração da API e preencha também o **App ID** e o **App Secret** do mesmo app na conexão. Ao conectar, o Chat troca o token por um de **60 dias**; a validade aparece na conexão e, nos últimos 7 dias, um aviso pede um token novo.
4. Configure **um único webhook** no app, com a URL de qualquer uma das conexões (`/webhooks/meta/<id>`), o Verify Token dela e o campo `messages` assinado.
   - Os eventos de todos os números do mesmo app são entregues à conexão certa pelo `phone_number_id`.
   - Todas as conexões do app precisam ter o **mesmo App Secret**.
5. A cada 10 minutos o sistema confere cada número na Meta.
   - **Token expirado ou permissão removida:** a conexão aparece como desconectada, com o motivo.
   - **Qualidade amarela ou vermelha:** aparece um aviso abaixo do status, em Conexões.

## WhatsApp oficial em um clique (Cadastro Incorporado da Meta)
Em vez de colar o ID do número e o token, a gestão clica em **Entrar com o Facebook** no formulário do WhatsApp oficial (tela nova e antiga de
Conexões). O formulário manual continua em "Opções avançadas".

**Como funciona**
1. O navegador carrega o SDK do Facebook (`connect.facebook.net/pt_BR/sdk.js`) e abre o login da Meta com o `config_id` do Cadastro Incorporado.
2. Na janela da Meta, a pessoa escolhe a empresa, a conta do WhatsApp Business (WABA) e o número (ou cadastra um novo). A janela avisa a tela
   (mensagem `WA_EMBEDDED_SIGNUP`, evento `FINISH`) com o ID do número e da conta; o login devolve um código de uso único.
3. A tela manda o código, os dois IDs, o nome da conexão e o PIN opcional para `POST /channels/meta/embedded-signup`. O servidor:
   troca o código pelo token da empresa (`GET /oauth/access_token`, sem endereço de retorno), lê o número com esse token, assina a WABA no
   webhook do app (`POST /{waba_id}/subscribed_apps`), registra o número com o PIN (`POST /{phone_number_id}/register`; número já registrado
   segue) e cria a conexão "API Oficial" como no formulário manual, com o token lacrado e o App ID e App Secret do app do Facebook.
   **Sem o número no aviso** (evento `FINISH_ONLY_WABA`, ou o aviso da janela não chegou em 3 segundos): a tela manda o código assim mesmo e o
   servidor descobre o número com o token: a conta vem do aviso ou das permissões do login (`GET /debug_token`, escopo
   `whatsapp_business_management`) e o número é o único da conta (`GET /{waba_id}/phone_numbers`). Conta sem número:
   `ERR_EMBEDDED_SIGNUP_NO_NUMBER`; com mais de um: `ERR_EMBEDDED_SIGNUP_MANY_NUMBERS` (a pessoa entra de novo e escolhe o número na janela).
4. O mesmo número conectado de novo **atualiza** a conexão (token novo), sem duplicar.

**Regras:** só a gestão (`isManager`), com o mesmo teto de "Verificar" (20 por minuto e 200 por dia por pessoa). A coordenação conecta só para si
ou para alguém dos seus polos, e não toca um número que já está em outro polo ou é da instituição (403 antes de falar com a Meta). O token e o
código nunca voltam na resposta nem vão para o log. Os erros da Meta viram textos em português (`ERR_EMBEDDED_SIGNUP_*`).

**Webhook:** o número conectado assim recebe as mensagens pelo **webhook do app** (`/webhooks/meta`, o mesmo do Instagram e das Páginas,
com o Token de verificação do app). O sistema acha a conexão pelo ID da conta (WABA) de cada aviso. Ao assinar a WABA, o servidor manda junto
`override_callback_uri` (o endereço público desta instalação + `/webhooks/meta`) e `verify_token` (o Token de verificação do app desta
instalação, gerado uma vez e guardado lacrado): cada conta passa a avisar **a instalação que a conectou**, mesmo quando o app é o mesmo para
vários clientes. A Meta confere o endereço com um GET (o token) e assina cada aviso com a chave secreta do app (a da revenda, sem app
próprio). Sem `https` no endereço público (máquina de teste), a WABA é assinada sem override e vale o webhook do app.

### Revenda: um app da Meta para todos os clientes
A revenda tem **um** app da Meta (Provedor de Tecnologia) e cada cliente é uma instalação separada (`docs/AMBIENTES-POR-CLIENTE.md`).
O sistema lê o app da revenda do ambiente: `META_APP_ID`, `META_APP_SECRET` e `META_ES_CONFIG_ID` (ID da configuração do Cadastro
Incorporado). Valem quando a instalação não tem app próprio; o app cadastrado pelo administrador em Conexões vence (e nunca se mistura com
o da revenda: chave e configuração são sempre do mesmo app). Na tela do administrador do cliente aparece **Configurado pela revenda**, com o ID
do app e o da configuração só para leitura; a chave secreta nunca é mostrada. O botão **Usar um app próprio** libera os campos; **Voltar ao
app da revenda** apaga o app próprio (`PUT /channels/facebook/app` com `useReseller`).

**O que o dono faz uma vez:**
1. No servidor (nunca no Git), em `/opt/chat-academico-clientes/config.env`, preencha `META_APP_ID`, `META_APP_SECRET` e
   `META_ES_CONFIG_ID` (veja `deploy/tenants/config.env.example`). Os scripts deixam esse arquivo com permissão 600.
2. Rode `deploy/tenants/atualizar-clientes.sh` (ou espere a próxima atualização): cada cliente recebe os três valores no seu `.env` (600) e o
   contêiner é recriado. Cliente novo já nasce com eles; cliente suspenso recebe ao ser reativado. Apagar os valores no `config.env` e
   atualizar tira o app da revenda dos clientes. Os scripts nunca mostram a chave.
3. Para a própria operação, os mesmos nomes vão em `deploy/vps/.env` (opcional).
4. No app da Meta, em **Configurações do app → Básico → Domínios do app**, inclua o domínio base (por exemplo `ingressa.site`): ele cobre os
   subdomínios de todos os clientes (`<cliente>.app.ingressa.site`), onde a tela abre o login. Se o painel da Meta pedir cada endereço em
   **Domínios permitidos para o SDK do JavaScript** (Login do Facebook para Empresas → Configurações), adicione o endereço das telas de cada
   cliente novo.
5. Para conectar números dos clientes (outras empresas), o app precisa ser um **Provedor de Tecnologia aprovado**, com a empresa da revenda
   **verificada** e o acesso avançado a `whatsapp_business_management` e `whatsapp_business_messaging`.
6. O webhook de cada cliente não precisa de passo nenhum: é configurado sozinho na conta de cada número ao conectar (override acima). O
   webhook do app no painel da Meta continua sendo o da operação.

Testes: `backend/tests/channels/meta-reseller-app.test.ts` (Graph simulada: override enviado, GET de verificação com o token, assinatura com a
chave da revenda) e `deploy/tenants/tenants.test.js` (os valores chegam a cada cliente; a chave nunca aparece).

**O que o dono faz no painel da Meta (developers.facebook.com), uma vez:**
1. No app do Facebook do sistema (o mesmo de "Entrar com o Facebook" das Páginas), adicione os produtos **WhatsApp** e **Login do Facebook para
   Empresas** (Facebook Login for Business).
2. Em **Login do Facebook para Empresas → Configurações**, crie uma **configuração** do tipo **WhatsApp Embedded Signup** (Cadastro Incorporado
   do WhatsApp), com as permissões `whatsapp_business_management` e `whatsapp_business_messaging`, e copie o **ID da configuração**.
3. Ainda em **Login do Facebook para Empresas → Configurações**: ligue **Login com o SDK do JavaScript** e adicione `app.ingressa.site` aos
   **domínios permitidos** (e às URLs de redirecionamento OAuth válidas).
4. Em **WhatsApp → Configuração → Webhook**, cole a **URL de callback** e o **Token de verificação** do app (mostrados em Conexões → Configurar
   o login com o Facebook) e assine o campo `messages`.
5. No sistema, como administrador: Conexões → WhatsApp oficial → **Configurar o login com o Facebook** (ou Conectar Página do Facebook, na tela
   antiga): o ID e a chave secreta do app do Facebook e o **ID da configuração do Cadastro Incorporado**. Sem os três, o botão não aparece.
6. Em **Revisão do app**, peça o **acesso avançado** a `whatsapp_business_management` e `whatsapp_business_messaging`. Até a aprovação, só
   quem tem função no app consegue concluir o login.
7. Para conectar números de **outras empresas** (contas do WhatsApp Business que não são da empresa dona do app), o app precisa ser um
   **Provedor de Tecnologia** (Tech Provider) aprovado pela Meta, com a empresa verificada.

Testes: `backend/tests/channels/whatsapp-embedded-signup.test.ts` e `frontend/src/__tests__/embedded-signup.test.js` (Meta simulada).

## Janela de 24h e modelos
- Dentro de 24h desde a última mensagem do cliente, o consultor escreve livremente.
- Fora dela, só com **modelo aprovado** pela Meta. Exemplo: "Olá {{1}}, aqui é {{2}} da Cruzeiro do Sul Virtual. Podemos continuar sua matrícula?"
  - O envio de modelos precisa ser liberado pelo administrador (`outbound_allow_templates`).
- Para retomar o contato com clientes da carteira, crie modelos de reengajamento na Meta.

## Migração de um consultor do QR para o oficial
1. Avise os clientes ativos pelo número antigo: "A partir de agora falamos pelo número oficial (XX) XXXX-XXXX."
2. Os clientes que escreverem no número oficial caem com o consultor que já os atendia, pela carteira. O CRM guarda o responsável.
3. Deixe o QR conectado só para responder durante a transição. Depois, desconecte.

## Custos
- A Meta cobra por mensagem entregue, pela categoria do modelo. No Brasil (tabela de 2026-11): Utilidade cerca de US$ 0,0068
  e Marketing cerca de US$ 0,0625, umas 9 vezes mais.
- Respostas livres dentro das 24 h (serviço): cada número oficial tem 1.000 grátis por mês; acima disso, cada uma é cobrada.
- O custo é por mensagem, não por número: um número a mais não encarece e traz mais 1.000 respostas grátis.
- QR Code não paga a Meta, mas disparo em massa por QR derruba o número. O sistema limita o QR a poucos contatos frios por dia.
- Transcrição dos áudios das conversas da equipe (oficial e QR): não é cobrança da Meta, é da OpenAI. Estimativa: cerca de
  US$ 0,006 por minuto de áudio; com o teto padrão de 120 minutos por dia, no máximo cerca de US$ 0,72 por dia. Regras em
  `IA-E-CONVERSAS.md` (Retomada, passagem para a equipe e áudio).

Como o sistema controla:
- Cada envio guarda a categoria (`OutboundDeliveries.category`) e o custo estimado pela tabela `ChannelServices/MetaRates.ts`
  (`estimateSendUsd`). A categoria de cada modelo vem da Meta e é guardada quando os modelos são lidos ou quando a Meta avisa que
  mudou (`template_category_update`). Modelo de categoria desconhecida conta como Marketing.
- **Teto do mês** (`outbound_monthly_usd`, padrão US$ 148, cerca de R$ 800): campanha que passaria dele não começa; ao chegar nele
  os envios pagos param e a campanha pausa (`ERR_OUTBOUND_MONTH_BUDGET`). Em 80% e 100% a gestão recebe aviso.
- **Marketing em campanhas** fica desligado (`outbound_allow_marketing`): um modelo que a Meta classificou como Marketing não começa.
- Tudo isso fica em Configurações → Custos: a aba WhatsApp oficial mostra o mês contra o teto, a aba Limites de gasto tem o teto,
  a cotação do dólar e os preços digitados (vazio usa a tabela).
- **Cota de disparos por pessoa** (`send_quota_monthly`, padrão 200 mensagens por mês; 0 desliga): conta as mensagens das campanhas
  e dos avisos que a pessoa criou no mês (enviadas, a caminho e as que esperam numa campanha em andamento; rascunho, pausada,
  cancelada e bloqueada antes de sair não contam). Passou da cota, a prévia do aviso e a conferência da campanha mostram
  `ERR_SEND_QUOTA` e o botão "Pedir liberação à gestão" (`SendReleases`, um pedido aguardando por vez). A gestão aprova ou recusa em
  Estatísticas → Disparos, e o que aprova soma à cota daquele mês. Administradores e coordenação não têm cota
  (`CampaignServices/SendQuota.ts`). Uma campanha agendada que não cabe mais na cota pausa na hora de começar.
- **Objetivo do disparo** (`Campaigns.objective`): obrigatório em toda campanha nova; o aviso da tutoria preenche sozinho.
- **Quem gastou** (`OutboundDeliveries.userId`, `AiUsage.userId`): cada mensagem da Meta e cada chamada da IA guarda quem a
  provocou. Vale a pessoa logada no pedido (`helpers/Actor.ts`, posto em `isAuth`), o criador da campanha (`CampaignRunner`) e
  quem agendou a mensagem (`Scheduler`). O que ninguém pediu (respostas automáticas, auditorias, rotinas) fica como "Automação".
  As sessões por QR Code começam sem pessoa, para não herdar quem as ligou. O relatório é `GET /operations/costs-by-user` (gestão),
  e a aba Disparos mostra disparos, mensagens, cota e o gasto da Meta e da IA de cada pessoa no período. As mensagens da Meta de
  antes disso ganharam a pessoa pela chave do envio (migração `20261230000001`); as chamadas antigas da IA ficam como Automação.

## Estratégia para os 8 polos (fase 1)

| Uso | Canal | Por quê |
|---|---|---|
| Avisos da tutoria (atividades e provas) | Número oficial da Tutoria, um para os 8 polos | Aviso é Utilidade (barato). Em massa por QR perderia o número. |
| Dúvidas dos alunos e secretaria | O mesmo número da Tutoria | O aluno guarda um número só; 1.000 respostas grátis por mês. |
| Leads que chegam e IA | O número oficial atual (Atendimento) | Já existe; 1.000 respostas grátis por mês. |
| Consultor chamando indicação | Número próprio (QR) de cada consultor, 1 a 1 | Sem custo; volume baixo, dentro dos limites do QR. |
| Retomar lead frio pelo oficial | Só modelo aprovado, dentro do teto | Marketing é a mensagem cara. |

**Avisos da tutoria** (tela Alunos da tutoria, botão Enviar aviso; tutor, coordenação e admin): dois por aluno por mês em vez de
quatro, o resumo das atividades (`aviso_atividades_mes`) e o lembrete na semana da prova (`lembrete_prova`), ambos de Utilidade.
A tela mostra quantos recebem, o custo e o que bloqueia antes de enviar, e pede confirmação. O envio usa a fila de campanhas pelo
número da Tutoria (`TutoriaServices/Notices.ts`). O tutor só alcança os próprios alunos. Para 1.600 alunos, 3.200 avisos ficam
perto de US$ 22 (cerca de R$ 120) por mês.

Para ligar: conectar o número oficial da Tutoria (Função do número = Tutoria), mandar o pacote de modelos para aprovação em
Modelos da Meta e autorizar o envio com modelos.

## Fora do escopo por enquanto
Os modelos da Meta já são listados, criados e apagados pelo sistema (Configurações > Modelos da Meta, `CampaignServices/Templates.ts`).
- **Coexistência:** o consultor usar o app WhatsApp Business no mesmo número oficial. Só faz sentido se cada consultor tiver um número oficial próprio.

## Dois números: Atendimento (consultores) e Tutoria (tutores)
- Cada número oficial tem uma **Função**, marcada em Conexões → editar o número → "Função do número":
  - **Atendimento / Matrículas:** usado pelos consultores;
  - **Tutoria:** usado pelos tutores, para os alunos matriculados.
- **Cada perfil atende só pelo seu número.**
  - O consultor não responde nem recebe conversa da tutoria, e o tutor não responde nem recebe conversa comercial. Os dois casos dão erro (`ERR_WRONG_SIDE`, `ERR_USER_WRONG_SIDE`).
  - Gestores (coordenação e admin) atendem os dois lados.
- **Carteira por lado:**
  - no número da Tutoria, o aluno cai com o **tutor dele** (definido na matrícula);
  - no de Atendimento, com o **consultor dono** no CRM.
- **Histórico separado:** cada lado vê só as próprias conversas. O resumo da IA também lê só o próprio lado.
- **"Chamar a tutoria" / "Chamar o consultor"**, na barra da conversa:
  - abre ou acha a conversa do aluno no número do outro lado, com o responsável de lá;
  - o recado e um resumo da IA vão junto;
  - a conversa de origem continua com quem estava.
  - A IA do número de matrículas faz o mesmo quando o assunto é acadêmico e avisa o aluno de que a tutoria vai falar pelo número da Tutoria.
- **Mensagem de abertura:** fora das 24h, o número oficial só pode iniciar uma conversa com um modelo aprovado.
  - Configure em Configurações → Tutoria: nome do modelo e idioma, um para cada lado.
  - Parâmetros: {{1}} = primeiro nome do aluno, {{2}} = primeiro nome de quem escreve.
- **Meus alunos** (menu da tutoria): a carteira do tutor, com:
  - primeiro contato atrasado;
  - aluno sem contato há N dias (`tutoria_idle_days`, padrão 15);
  - chamados do comercial ainda sem resposta;
  - mensagens não lidas;
  - janela de 24h fechada.
  - Ações: abrir a conversa no número da Tutoria e enviar a abertura.

## Primeira abordagem do tutor
- Quando a conversa chega ao tutor e ninguém respondeu ainda, aparece um aviso no topo com o texto de apresentação pronto. O sistema
  **nunca envia sozinho**: o tutor clica em "Usar texto de apresentação", confere e envia.
- **Aluno com matrícula:** o aviso mostra curso, polo, RGM, data da matrícula, consultor e a observação do consultor (por exemplo
  "Prefere à noite"). O texto padrão responde ao aluno, apresenta o tutor, cita o polo e o curso e convida para a ambientação, com uma
  pergunta só:
  > Olá, Ana, que bom que você chamou! Eu sou João, tutor(a) da Cruzeiro do Sul Virtual no polo Porto Velho, e vou acompanhar você no curso de Pedagogia. O primeiro passo é a sua ambientação, a apresentação da plataforma de estudos. Qual o melhor dia e horário para falarmos?
- **Contato sem matrícula no sistema** (alguém que escreveu no número da Tutoria e não tem matrícula): o aviso diz isso e o texto não
  fala de matrícula nem de ambientação, só apresenta o tutor e pede o RGM.
- **Texto da empresa e de cada tutor:** Configurações → Tutoria e Ambientação → "Meu texto de boas-vindas". Variáveis: `{{saudacao}}`
  ("Olá, Ana, que bom que você chamou!" quando o aluno escreveu primeiro, senão "Olá, Ana!"), `{{primeiro_nome}}`, `{{nome}}`,
  `{{tutor}}`, `{{polo}}`, `{{curso}}` e `{{instituicao}}`, preenchidas com os dados da matrícula. O trecho entre `[[` e `]]` só aparece
  quando todas as variáveis dentro dele têm valor: `[[ no polo {{polo}}]]` some se o aluno ainda não tem polo.
- Código: `backend/src/helpers/OnboardingWelcome.ts` (`fillWelcome`, `welcomeFacts`) e `GET /tickets/:id/welcome`.

## Criar o número da Tutoria
### 1. O número
- **Mais fácil e garantido: um chip pré-pago** de qualquer operadora, de preferência com DDD 69 (cerca de R$ 15). Ele só serve para receber o código uma vez; não precisa ficar num celular depois.
- **Alternativa virtual:** um **número fixo virtual brasileiro** de operadora VoIP (por exemplo Nvoip ou Telnyx), validado **por ligação**.
  - A Meta aceita fixo com código por voz, mas alguns números VoIP são recusados.
  - Durante a validação, desligue desvio de chamada e URA.
  - Evite números gratuitos ou compartilhados.
- **Regra da Meta:** o número **não pode estar em nenhum WhatsApp**, nem no app WhatsApp Business. Depois de ir para a API, ele não funciona mais no app.

### 2. Na Meta (uma vez)
1. Abra o Business Manager → WhatsApp Manager → **Números de telefone → Adicionar número de telefone**, na **mesma conta (WABA)** do número dos polos.
2. Preencha o nome de exibição (ex.: "Cruzeiro do Sul Virtual – Tutoria"), a categoria Educação e o fuso horário.
3. Valide por SMS (chip) ou por ligação (fixo ou VoIP).
4. Copie o **Phone Number ID** do novo número, na tela da API do app.
5. Garanta que o **token permanente** (usuário do sistema) tenha acesso ao novo número: Usuários do sistema → Atribuir ativos → a WABA.
6. Crie dois **modelos** na categoria **Utilidade**:
   - `abertura_tutoria`: "Olá, {{1}}! Aqui é {{2}}, da tutoria da Cruzeiro do Sul Virtual. Podemos falar sobre o seu curso?"
   - `abertura_atendimento`: "Olá, {{1}}! Aqui é {{2}}, da Cruzeiro do Sul Virtual. Podemos continuar seu atendimento?"
   - Espere a aprovação.

### 3. No Chat
1. Em **Conexões → Adicionar → WhatsApp (API Oficial)**, informe o Phone Number ID do novo número, o **mesmo** token de acesso, o **mesmo** App Secret e o **mesmo** Verify Token do número dos polos. Em **Função do número**, escolha **Tutoria**.
2. **Não crie outro webhook.** O app da Meta já envia para a URL do número dos polos, e o Chat entrega cada mensagem à conexão do número certo.
3. No número dos polos, marque **Função do número = Atendimento / Matrículas**.
4. Em **Configurações → Tutoria → Mensagem de abertura**, informe `abertura_tutoria` e `abertura_atendimento`, com idioma `pt_BR`.
5. Em **Operação e custos**, libere o envio de modelos (`outbound_allow_templates`).
6. Faça o teste: mande uma mensagem do seu celular para o número da Tutoria. A conversa deve aparecer para o tutor do aluno, ou na fila da tutoria do polo, e nunca para os consultores.


## Grupos (número por QR Code)

- **Quem escreveu:** cada mensagem recebida em grupo guarda o participante (`Messages.contactId`). Na conversa, cada pessoa aparece com o nome, uma cor e o avatar no primeiro balão, como no WhatsApp. Sem nome, aparece o telefone; sem telefone, "Participante".
- **Nome do participante:** o nome salvo no celular, depois o nome que a pessoa mostra no WhatsApp (`notifyName`). "Contato sem telefone" e os números são trocados assim que o nome real aparece; um nome digitado no sistema não muda.
- **Nome do grupo:** segue o assunto do WhatsApp; quando o grupo é renomeado, o sistema também muda (evento `group_update` e cada mensagem nova).
- **Encaminhada:** a mensagem encaminhada no WhatsApp mostra "Encaminhada" (`Messages.isForwarded`).
- **Participantes:** no painel do contato, a lista com criador e admins primeiro, busca por nome ou número, e "Número oculto pelo WhatsApp" quando o celular só conhece a identificação interna (LID). A LID nunca aparece como telefone.
- **Dados da mensagem** (menu da mensagem enviada, `GET /messages/:messageId/info`): quem leu, quem ouviu (áudio) e a quem foi entregue, com o horário, como o celular mostra. Só em números por QR Code; no número oficial a Meta não informa por pessoa.
- **Quem reagiu** (clique nas reações embaixo da mensagem, `GET /messages/:messageId/reactions`): como no WhatsApp, "2 reações" com um filtro por emoji e cada pessoa com a foto e o emoji. O nome vem do contato salvo, depois do nome do perfil e por último do telefone; as reações deste lado aparecem como "Você".
- **Nome do arquivo:** um documento (planilha, PDF, texto) sai com o nome que tinha no computador, nunca com o nome sorteado do servidor; o nome não se repete como legenda e o "_" dentro de uma palavra não vira itálico.
