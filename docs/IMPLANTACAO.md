# Guia de implantação: colocar a equipe no sistema

Para o dono e a coordenação. Siga na ordem: cada passo usa o que o anterior deixou pronto.
Leva cerca de 1 hora para uma equipe pequena. Faça tudo como **Administrador**.

Antes de começar, abra **Configurações > Prontidão do sistema**. Ela lista o que ainda falta para a equipe usar e leva a cada
tela. Volte nela no fim: tudo deve estar verde.

## 1. Chave de IA e agentes

1. Abra **Agentes de IA** e, no menu da tela, **Chave de IA**. Cole a chave da Anthropic (Claude) ou da OpenAI (GPT). A chave fica
   guardada no servidor; ninguém da equipe a vê depois.
2. Confira os agentes da lista: o agente comercial (atende os leads) e o do copiloto (sugere respostas ao consultor).
   Ajuste o nome e as instruções se precisar. As regras da IA (sem emojis, uma pergunta por vez, nunca inventar valor, bolsa
   ou prazo) já vêm prontas.
3. Em **Configurações > Limites e orçamento**, defina o teto de gasto da IA por dia e por mês.

## 2. Números de WhatsApp e canais

1. Abra **Conexões**.
2. **Número oficial (API da Meta):** confira se está **Conectado**. Os modelos de mensagem ficam em
   **Configurações > Modelos da Meta**: só modelos aprovados podem abrir conversa ou ser usados em campanha.
3. **Números por QR Code (WhatsApp do consultor ou do polo):** clique em **Adicionar conexão**, dê um nome (ex.: "Consultora Ana") e leia o
   QR Code com o celular da pessoa. Para tirar um número, use **Desconectar**: o sistema pede ao WhatsApp para remover o
   aparelho. Se ele continuar aparecendo no celular, remova por lá (Aparelhos conectados).
4. Telegram, Instagram e o chat do site também entram por **Conexões**, se forem usados.

Detalhes de cada tipo de número: `docs/WHATSAPP-NUMEROS.md`.

## 3. Polos, filas e funil

Em **Configurações**, no menu à esquerda (seções **Equipe** e **CRM e cursos**):

1. **Polos e equipes:** cadastre os polos e as cidades que cada um atende. As filas de cada polo são criadas sozinhas.
2. **Filas:** confira as filas de atendimento (Admissão, Tutoria etc.). Cada conversa nova cai numa fila.
3. **Etapas do funil, Cursos e Modelos de proposta:** confira as etapas do funil e os modelos de proposta.
4. **Etiquetas:** crie só as que a equipe vai usar.

Depois, em **Configurações**:

- **Horário e prazos:** o horário de trabalho e o prazo para responder (as estatísticas e os alertas usam esse prazo).
- **Distribuição e lembretes:** como os leads novos são divididos entre os consultores (rodízio) e os lembretes de retorno.
- **Calendário e documentos:** o período de ingresso, as turmas, os prazos de matrícula e os documentos exigidos.
- **Tutoria:** a mensagem de boas-vindas e o prazo do primeiro contato do tutor.
- **Copiloto:** as etapas do processo de vendas e o limite de sugestões por consultor.

## 4. Cadastrar os usuários

Abra **Configurações > Usuários** e clique em **Adicionar usuário** para cada pessoa.

| Campo | O que pôr |
|---|---|
| Nome e e-mail | O e-mail é o login da pessoa. |
| Senha | Uma senha provisória de 8 caracteres ou mais. Entregue pessoalmente, nunca por grupo ou e-mail aberto, e peça para a pessoa trocar no primeiro acesso. |
| Perfil | Veja a tabela abaixo. |
| Filas | As filas que a pessoa atende (as filas do polo entram sozinhas por Polos e equipes). |
| Número que a pessoa usa | O WhatsApp por QR Code dela, se tiver; senão, "Nenhum". |
| Horário | Os dias e horários de trabalho (a distribuição só entrega leads a quem está no horário). |

**O que cada perfil vê**

| Perfil | Para quem | Vê |
|---|---|---|
| Administrador | O dono | Tudo, inclusive chaves, pagamentos, backup e e-mail. |
| Coordenador de polo | A coordenação | Todos os polos: conversas, funil, tarefas, estatísticas da equipe, metas, campanhas e configurações do dia a dia. |
| Consultor comercial | Quem vende | As próprias conversas e leads, o funil, as tarefas, as propostas, o copiloto e Meu desempenho. |
| Tutor | O setor acadêmico | Os alunos da tutoria, a ambientação, a retenção e Minha tutoria. |
| Relacionamento | Pós-venda | As conversas do número da instituição e os alunos. |

## 5. Primeiro dia da equipe

Peça a cada pessoa para:

1. Entrar com o e-mail e a senha provisória e trocar a senha: no menu do próprio nome (canto de baixo, à esquerda), **Perfil**,
   campo Senha. Quem esquecer a senha usa **Esqueci minha senha** na tela de login (precisa do e-mail configurado em
   **Configurações > E-mail**).
2. Consultor com número próprio: conferir em **Conexões** que o número dela está **Conectado**.
3. Abrir **Conversas**, assumir uma conversa e testar **Sugerir resposta** (o copiloto). Se o botão disser que a conversa não
   está assumida, use **Assumir e sugerir**.
4. Abrir **Tarefas** e ver os retornos do dia. A faixa no topo de Conversas e do Funil mostra as atrasadas.

## 6. Teste de campanha (antes de disparar para leads)

Faça com uma lista só com o seu número:

1. **Campanhas > Listas de contatos:** crie uma lista "Teste" com o seu número.
2. **Campanhas > Nova campanha:**
   - **Público:** a lista "Teste".
   - **Mensagem:** no número oficial, um modelo aprovado; no QR Code, o texto.
   - **Envio:** escolha o número que dispara e, em **Quem atende as respostas**, Ninguém, um bot ou um agente de IA (com o que
     ele deve fazer). No QR Code, dá para escolher **outro número para atender**: quando você responder, a conversa vai para ele.
3. Envie, responda pelo seu celular e confira em **Conversas** que a resposta chegou onde devia.
4. Repita com o outro tipo de número (oficial e QR Code).

Campanha por QR Code respeita um limite diário de envios para não bloquear o número. Comece com listas pequenas.

## 7. Backup antes da migração

Antes de trocar de hospedagem ou de banco:

1. **Configurações > Backup do catálogo > Exportar:** baixa um arquivo com cursos, grades, polos, filas, agentes de IA (sem as
   chaves), fluxos, modelos de proposta e configurações. Não leva dados de pessoas (leads, contatos, conversas).
2. Guarde o arquivo em lugar seguro.
3. O passo a passo completo da troca de servidor (banco, arquivos, variáveis e o `JWT_SECRET`) está em `docs/MIGRACAO.md`.

## Depois da implantação: Comece aqui

Administração e coordenação têm, no topo do menu lateral, a entrada **Comece aqui** (`/comece-aqui`). É a trilha da operação, em quatro
fases: preparar a instituição (empresa, polos, cursos, proposta), montar a equipe (usuários, etapas do funil), ligar os canais (conexão,
agente de IA, fluxo) e os primeiros resultados (lead, campanha, matrícula). Cada passo marca sozinho quando os dados existem
(`GET /system/getting-started`, só contagens) e o botão leva ao lugar de fazer. A entrada mostra quantos obrigatórios faltam, sai do menu
quando tudo está feito e pode ser escondida por cada pessoa (preferência `gettingStartedHidden`).

## Checklist final

- [ ] Comece aqui com todos os passos obrigatórios feitos.
- [ ] Prontidão do sistema toda verde.
- [ ] Chave de IA salva e teto de gasto definido.
- [ ] Número oficial conectado e modelos aprovados.
- [ ] Números por QR Code da equipe conectados.
- [ ] Polos, filas, funil, horário e calendário conferidos.
- [ ] Todos os usuários cadastrados, com perfil, filas e horário.
- [ ] Cada pessoa entrou, trocou a senha e testou Sugerir resposta.
- [ ] Campanha de teste feita no número oficial e no QR Code.
- [ ] Arquivo do catálogo exportado e guardado.
