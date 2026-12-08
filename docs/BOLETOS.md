# Boletos dos alunos (ESP-021)

A área **Boletos** recebe os boletos de mensalidade que a instituição emite no SIAA, confere cada um e monta, por polo e mês, um lote
que o dono aprova. O lote aprovado sai **pelo número QR do tutor de cada aluno**, numa fila espaçada (2C, abaixo). O envio pelo número
oficial do polo, o e-mail, a resposta da confirmação do número, os lembretes e a limpeza dos PDFs (Partes 3 e 4) ficam para a próxima
etapa. A chave da área (`billets_enabled`) segue o **plano da instalação** enquanto o administrador nunca a salvou: no plano `completo`
(o padrão, `INSTALL_PLAN` ausente) a área já vem **ligada** (docs/PLANOS.md). As outras chaves (modelos pelo número oficial, termo na
ficha) começam **desligadas**. Nada é enviado aos alunos sem um lote aprovado.

## Onde fica

| O quê | Onde | Quem |
|---|---|---|
| Ligar a área, código SIAA de cada polo, situações ativas, leitura dos PDFs, modelos dos boletos, termo da ficha, opt-in dos alunos atuais | Configurações > Boletos dos alunos | Só o administrador |
| Importar a relação do SIAA e os PDFs, conferir, ajustar aluno, sem boleto, anexar PDF, exportar CSV, opt-in de um aluno, cobrar, montar e enviar o lote para aprovação | Menu Boletos (`/boletos`) | Só o administrador |
| Ver os boletos e os lotes | Menu Boletos | Administrador, coordenação (só os próprios polos) e aprovadores |
| Aprovar ou recusar um lote | Menu Boletos, pelo link do aviso (`/boletos?lote=<id>`) | Só os aprovadores |
| Criar e remover modelos na Meta | Configurações > Modelos da Meta | Só o administrador (antes, também a coordenação) |
| Ritmo e variantes do envio pelo número do tutor | Configurações > Boletos dos alunos | Só o administrador |
| Canal do ciclo de cada polo (número do tutor ou oficial) | Menu Boletos, cartão dos polos do mês | Só o administrador |
| Números dos tutores: estado, pausa e retomada | Menu Boletos, "Números dos tutores" (`/boletos?numeros=1`) | Só o administrador retoma |
| Painel do lote por tutor | Menu Boletos, no lote | Administrador, aprovador e coordenação (só o próprio polo) |
| Envio dos próprios alunos (nome e estado) | Menu Boletos (`GET /billets/mine`) | O tutor, só os alunos com `responsibleUserId` = ele |

As rotas estão em `backend/src/routes/billetRoutes.ts`. Toda rota que altera tem `isSystemAdmin`, menos a decisão do lote (`billetApprover`).
Com a área desligada, toda rota `/billets` responde 404, inclusive o PDF.

## A tela de Boletos (relação por polo e situação do pagamento)

A tela abre no polo escolhido no alto (mês e polo lado a lado) e traz, de cima para baixo:

- **Indicadores do polo:** alunos, enviados, pagos, pendentes, vencidos e aguardando boleto, com a barra de pagos e o valor pago do total. Embaixo, a soma de todos os polos.
- **Cartões dos polos:** cada um mostra o progresso de pagos, o valor total e o valor pago, e a etapa do envio. Clicar abre a relação do polo. Polo sem dado de pagamento diz "Pagamento ainda não informado".
- **Abas:** Alunos (a relação), Importar, Conferir PDFs (com as contagens da conferência), Lotes, Pendências e Polos e números. Nada do que existia saiu: o que era a aba Resumo virou os indicadores e o botão "Exportar CSV" (que agora leva também a situação do pagamento); as ações de cada aluno (Ajustar, Opt-in, Anexar PDF, Sem boleto, Cobrar, PDF do em aberto) ficam em "Detalhes" na linha do aluno.
- **Relação de alunos:** aluno e curso, RGM, canal, envio, vencimento, valor e situação (Pago, Pendente, Vencido, Aguardando, Em análise, Cancelado, Sem boleto), com busca por nome ou RGM, filtro por situação e ordenação. No celular, e sempre que a área fica estreita (menos de 900 px), vira uma lista de cartões.
- **Dar baixa:** só o administrador, com motivo de 5 a 300 letras e data do pagamento opcional; "Desfazer a baixa" também só dele. Quem não é administrador não vê esses botões.
- **Perfis:** a coordenação vê só os próprios polos; o tutor vê só a lista dos próprios alunos (sem valor nem vencimento); a secretaria (`billetDesk`) vê só a situação, sem PDF, sem valor e sem vencimento; consultor, acadêmico e relacionamento não veem boletos. Nenhum CPF aparece na tela.

**Enquanto a API de pagamento não está no servidor** (PRs 1a e 1b da ESP-024), a tela não mostra situação, filtro, contagem nem "Dar baixa": só o nome, o RGM, o vencimento e o valor da conferência, com a frase "A situação de pagamento chega na próxima atualização." A baixa e o desfazer só aparecem quando o boleto traz a `situation` vinda do servidor (`hasSituation` em `billetStatus.js`).

**A tela nunca inventa "pago".** O arquivo `frontend/src/pages/Billets/billetStatus.js` é o único que conhece o formato da API de pagamento (contrato em `Shared/tecnologia/contrato_boletos_estados.md`): "Pago" só aparece quando a API devolve a situação `pago`; sem a situação, o boleto aparece como "Sem confirmação". "Vencido" e "sem confirmação de pagamento" são o mesmo estado, que o servidor calcula pelo calendário no fuso da empresa, e **não quer dizer que o aluno não pagou**. Enquanto não houver fonte de baixa, todo boleto não pago leva a legenda "Pagamento não verificado".

## Como funciona

0. **Polos do envio do mês (2B):** o cliente pode ter 1 ou vários polos. No alto da tela, o administrador vê os polos ativos, o
   código SIAA de cada um e se a planilha do mês já entrou, e marca quais entram no envio (`GET /billets/months/:mes/polos`,
   `PUT /billets/months/:mes/selection` com a lista completa dos marcados). A escolha fica no ciclo de cada polo (`BilletCycles.selected`,
   com quem e quando).
   - Nada vem marcado. Polo sem código SIAA não pode ser marcado (fica fora, com aviso).
   - Polo não marcado não importa relação, PDFs nem cobrança e não vira lote (400 `ERR_BILLET_POLO_NOT_SELECTED`): nenhuma mensagem
     nem link.
   - Desmarcar polo com lote aguardando, aprovado, enviando ou pausado é recusado (409). Com lote em **rascunho**, o polo sai e a tela
     avisa que o rascunho fica parado até o polo ser marcado de novo (a lista dos polos traz `draftBatches`, e o lote aparece como
     "parado").
   - Só o administrador marca; a coordenação lê só os próprios polos.
   - O semestre do ciclo vem do mês (01–06 = `aaaa/1`, 07–12 = `aaaa/2`). Enquanto nenhuma relação foi importada, o administrador
     pode trocá-lo pelo semestre anterior ("Ajustar semestre"; `PUT /billets/cycles/:mes/:polo/term`); o ciclo guarda quem ajustou e quando (`termSetBy`, `termSetAt`).
1. **Relação do SIAA (WACDREL19, D1):** a planilha de cada polo é lida **no navegador** (módulo leitor da tela, do Construtor 2).
   Para o servidor vai só JSON: código do polo e semestre do título, SHA-256 do arquivo e, por aluno, linha, RGM, nome, celular,
   e-mail e situação. **O CPF nunca sai do navegador e nenhum arquivo é enviado** (`POST /billets/cycles/:mes/:polo/statuses`, só
   `application/json`; arquivo = 415). O formato exato (corpo, respostas e erros) está em
   `Shared/tecnologia/contrato_importacao_boletos.md`, combinado com o leitor da tela.
   - O leitor é `frontend/src/pages/Billets/siaaRelacao.js`. Ele aceita `.xlsx`, `.xlsm` (só os valores, nunca a macro) e HTML salvo como `.xls`, e reconhece o tipo
     pelo conteúdo. O polo e o semestre vêm do título; título e cabeçalho são procurados nas 10 primeiras linhas; a linha `Total` é obrigatória. O CPF serve só para
     avisar, pelas linhas, o mesmo aluno com 2 RGMs. Os avisos trazem só o número da linha.
   - **Várias planilhas de uma vez** (cartão "Relações do SIAA dos polos marcados"): cada planilha acha o seu polo pelo título. Só os polos marcados são enviados,
     um JSON por polo. Não entram, e aparecem com aviso: planilha de polo que não é do cliente (o aviso não diz qual), duas planilhas do mesmo polo (uma cópia
     idêntica é descartada), outro semestre, polo já importado, 0 alunos, polo sem código e polo não marcado. A coordenação vê os polos e as marcas, sem importar.
   - O servidor confere tudo de novo e recusa a relação **inteira** (nada é gravado) quando: há chave fora da lista (ex.: `cpf`),
     o polo não tem código SIAA, o polo não está marcado no mês, o código da planilha é de outro polo, o semestre não é o do ciclo
     (meses 01–06 = `aaaa/1`, 07–12 = `aaaa/2`), falta o SHA-256, ou
     o mesmo arquivo ou o mesmo semestre já entrou no ciclo. Com "substituir" entra de novo, registrado com quem e qual substituiu
     (`BilletImports`).
   - Por linha: RGM vazio, repetido ou novo sem nome é recusado (lista `errors`, com a linha e o código). RGM que existe: situação,
     semestre e polo seguem a relação (aluno que vem de outro polo entra em `warnings` como `mudou_de_polo`); o ajuste
     do administrador é apagado; celular e e-mail só preenchem o que está vazio (diferença vira divergência listada, pelo número da
     linha). RGM novo vira aluno do polo, **sem envio de acesso ao portal** e sem mensagem.
   - Celular: 10 ou 11 dígitos viram `+55`; 12 ou 13 começando com 55 viram `+`; o resto é "celular inválido" (pendência).
   - Ativo pelo padrão: código `0` (Em Curso). A lista da configuração aceita código, texto ou "código - texto". O administrador
     pode ajustar um aluno, sempre com motivo.
   - O resumo traz só contagens e números de linha com códigos (`errors`, `warnings`, `divergences`), nunca nome, RGM, celular ou e-mail.
2. **PDFs:** vários PDFs ou um `.zip` (até 1.000 arquivos, 2 MB cada; no `.zip`, o tamanho real é medido ao abrir, não o que o zip
   declara). Recusa o que não é PDF e PDF com JavaScript, anexo ou ação embutida. Os arquivos que chegam ficam na pasta temporária
   só durante a chamada e são apagados ao fim dela, mesmo quando ela falha. Pendência: a procura de JavaScript não abre os objetos
   comprimidos (`/ObjStm`) do PDF. Lê RGM, valor e vencimento pelo texto (regras ajustáveis); PDF de imagem fica para conferir.
   - **Conferido:** o RGM é de aluno ativo do polo, o valor é maior que zero e o vencimento cai no mês ou no seguinte.
   - **Conferir:** falta um campo, o RGM não é de aluno cadastrado, o aluno não está ativo, o valor é zero ou a data está fora.
   - **Bloqueado:** PDF repetido, RGM de outro polo, ou o nome do arquivo aponta outro aluno. Só pode ser removido.
   - **Sem boleto:** aluno ativo sem PDF, marcado pelo administrador com o motivo (não existem boletos no SIAA, acordo sem 2ª via,
     outro com descrição). Fica fora do lote e aparece contado e nas pendências.
   - **Anexar PDF (acordo):** na linha do aluno. PDF sem RGM legível fica com o aluno, para conferir; PDF com o RGM de outro aluno
     fica bloqueado e sem dono.
   - **Exportar CSV:** a lista da tela; célula que começa com `= + - @` sai com apóstrofo antes (nunca vira fórmula).

   Os PDFs ficam em `BILLETS_DIR` (padrão: `private/boletos`, ao lado da pasta pública, nunca dentro dela), com permissão 0600. Só saem
   pela API, com login e depois da checagem do polo, sem cache.
3. **Cobrar (mensalidade em aberto):** o administrador marca o valor e o vencimento e anexa o PDF atualizado; vira um lote "Em aberto".
4. **Lote:** leva só boletos conferidos de alunos ativos que não estão em outro lote vivo. Para cada aluno:
   - **WhatsApp:** com opt-in, sem "não quero receber" e com número. Se o número nunca conversou, a primeira mensagem é a
     confirmação do número (D3).
   - **E-mail:** quando o e-mail do CRM está configurado e o aluno tem e-mail.
   - **Nenhum dos dois:** o aluno fica de fora, com o motivo.

   O resumo (só contagens e total) e um hash do conteúdo são guardados. O hash cobre cada PDF, valor, vencimento, destino, origem do
   opt-in e modelo.
5. **Aprovação:** os aprovadores são os e-mails da variável `BILLET_APPROVER_EMAILS` (no servidor; vazio = nenhum lote vai para
   aprovação).
   - Recebem o aviso no sino e por e-mail, só com contagens e o link.
   - Um lote em que nenhum aluno tem canal (sem WhatsApp e sem e-mail) não vai para aprovação: o botão fica desligado com o motivo,
     e o servidor responde 409 `ERR_BILLET_BATCH_NO_CHANNEL` (`ERR_BILLET_BATCH_EMPTY` fica para o lote sem boleto).
   - Quem enviou o lote não aprova.
   - Recusar pede motivo.
   - Se o conteúdo muda depois do envio para aprovação (PDF novo, conferência, opt-in retirado...), o lote volta para rascunho e a
     aprovação antiga não vale.
   - Uma conta com e-mail de aprovador só é criada ou alterada por um aprovador.

## Envio pelo número do tutor (2C)

Decisão do dono (04/12): "cada tutor envie com o seu número, pois já conversa com o aluno, e na api oficial se o polo tiver". O canal de
cada ciclo é `qr_tutor` (padrão) ou `oficial` (`BilletCycles.channel`, com quem e quando); `oficial` só com o número oficial do polo
conectado (senão 400 `ERR_BILLET_NO_OFFICIAL`). Mudar o canal, as variantes ou o tutor/número de um aluno volta o lote aberto para
rascunho (tudo entra no `contentHash`).

- **Canal de cada aluno** (`services/BilletServices/QrChannel.ts`): o número QR do tutor (`Students.responsibleUserId` → `Users.whatsappId`),
  só se a conexão é do próprio tutor (`Whatsapp.ownerId`), está conectada, não está pausada e o aluno já escreveu para ESSE número depois
  do pareamento atual (`Whatsapp.pairedNumber`/`pairedAt`). Fora disso o aluno fica **sem canal** (lista da coordenação, não é falha):
  sem tutor, tutor sem número, número que não é do tutor, desconectado, pausado, sem conversa, sem contato, tutor ou número mudou.
  **Nunca** sai por outro número. Sem opt-in, nada pelo WhatsApp.
- **Fila no banco** (`QrQueue.ts`, tarefa `startBilletQrQueue`, só no líder): `BilletSends` (um por boleto) e `BilletSenders` (um por número:
  estado, intervalo guardado, contadores, trava). Um envio por vez por número, também entre processos (trava por `UPDATE` atômico);
  números diferentes em paralelo. Reiniciar não manda nada a mais: o intervalo continua do último envio gravado. Só sai boleto de lote
  `enviando`: em outro estado a linha volta para a fila.
- **Ritmo** (Configurações; `billets_qr_pace`): intervalo aleatório 45–120 s (aceita 30–600), 60 por dia por número (10–150; vale o
  menor com o aquecimento `SendGuard.dailyColdLimit`), 15 por hora (5–30), seg–sex 9h–18h no fuso da empresa e no horário do número. Os
  limites somam os lotes de todos os polos e as campanhas do mesmo número, contados no banco.
- **Texto:** 3 a 5 variantes (`billets_qr_variants`), sorteadas por aluno, aprovadas com o lote. Primeira linha neutra, sem 8 dígitos
  seguidos, sem caractere invisível, só `{{nome}} {{mes}} {{valor}} {{vencimento}} {{polo}}`. O PDF vai como `boleto-<AAAA-MM>.pdf`.
- **Pausa automática** (só dos boletos do número; o atendimento segue): falhas seguidas (padrão 3), 2 "SAIR"/"PARAR" no dia em
  resposta aos boletos (ou mais de 5% do enviado), 5 envios sem entrega depois de 2 h, outro número lido do aparelho, logout,
  bloqueio, disjuntor do `SendGuard` ou o número desconectado do CRM. O administrador recebe sino e e-mail só com contagens e o nome
  do tutor. **Retomada só manual**, pelo administrador, com motivo (`POST /billets/senders/:whatsappId/resume`).
- **Prazo:** antes da aprovação o painel mostra, por tutor, a estimativa de término em dias úteis e avisa quando passa de V−1. Boleto
  mensal ainda na fila depois do dia V vira `nao_enviado: prazo`.
- **Opt-out:** "SAIR" cancela o boleto do aluno que ainda está na fila (`cancelado: opt_out`).

Segurança do PDF (C-01, C-04, R-01 a R-03):

- O envio usa uma **cópia temporária** do PDF fora de `PUBLIC_DIR`, apagada no fim; o arquivo do boleto fica.
- **Guarda do PDF** (Parte 4, item 4; critérios 18 e 26): o PDF sai da pasta privada e, portanto, das cópias de segurança seguintes
  no dia **max(V, último envio, último anexo) + N** (`billet_pdf_retention_days`, padrão 7, de 1 a 60, em Configurações, só o
  administrador do sistema; dias no fuso da empresa). V é o vencimento lido no PDF; sem ele, o último dia do mês do ciclo. Assim a
  cobrança de um boleto já vencido some N dias depois de **enviada**, não N dias depois do vencimento antigo. O boleto fica com
  `purgedAt` e sem `filePath`, e as rotas do PDF (`/billets/items/:id/pdf` e `/messages/:id/billet-pdf`) dão 404. Valor, vencimento e
  histórico ficam. A limpeza roda a cada rodada da retenção (`workers/DataRetention.ts`, a cada 30 min), não só de madrugada, e
  escolhe no banco só os boletos que já passaram do dia (`Purge.ts`, `DUE_SQL`), até 500 por rodada.
  - **Nunca enquanto o boleto espera envio:** envio `na_fila`/`enviando` ou lote `aguardando`/`aprovado`/`enviando`/`pausado` seguram o
    PDF.
  - **Teto absoluto (B-2):** seja qual for o vencimento digitado ou lido (2030, um ano errado), o PDF não passa de **último PDF salvo
    + 60 + N dias** (`pdfSavedAt`, sempre o relógio do servidor; sem ele, a criação do boleto). Um PDF novo numa cobrança antiga tem o
    prazo normal. Só um envio em andamento (`enviando`, segundos) segura além do teto; a rodada seguinte apaga.
  - **Junto com o arquivo** sai o RGM lido do PDF (`pdfRgm`, E-2: num boleto bloqueado pode ser de outra pessoa). Valor, vencimento e
    histórico ficam.
  - **Depois de apagado (B):** a reimportação recusa o arquivo. O administrador (as rotas de anexo são só dele) pode **reabrir**
    anexando um PDF novo à cobrança ou à linha do aluno: `purgedAt` volta a nulo e ficam `pdfReopenedBy`/`pdfReopenedAt`; o PDF novo tem
    prazo próprio. `confirmBillet` continua recusando boleto apagado (410 `ERR_BILLET_PURGED`).
  - **Arquivo sem boleto (B-3):** a mesma rodada apaga da pasta o arquivo com mais de 24 h, com nome de boleto
    (`<polo>/<AAAA-MM>/<id>.pdf`, E-3), que nenhum boleto vivo aponta (uma queda entre gravar o arquivo e gravar o caminho). Um arquivo
    recém-gravado ou com outro nome nunca é tocado.
  - **Cópia temporária do envio QR (E-1):** as pastas `boleto-qr-*` do diretório temporário com mais de 1 h (de um processo que caiu
    no meio de um envio) saem na mesma rodada.
  - **Baixar o prazo** apaga de uma vez, na rodada seguinte, os PDFs que já passaram do novo prazo; a tela avisa e pede confirmação.
  - O PDF pela conversa (`/messages/:id/billet-pdf`) segue também o polo do boleto para a coordenação (B-4): boleto de outro polo → 404.
- O eco do envio (`message_create`) **não grava a mídia**: a mensagem da conversa ganha `financeBilletId` e nenhum `mediaUrl` (nem link
  assinado, nem no socket, nem no webhook). O PDF abre só por `GET /messages/:messageId/billet-pdf`, e só para o administrador e a coordenação do polo do boleto
  (ESP-024 D.2, S-4: consultor, acadêmico, relacionamento e tutor recebem 403, mesmo na conversa que eles têm; o texto da mensagem continua). Baixar a mídia do aparelho de novo e encaminhar a mensagem dão 403 para todos.
- O eco **falha fechado**: se a conferência dá erro, ou se chega um arquivo que não é reconhecido enquanto um boleto sai pelo número, o
  arquivo não é guardado e nenhum webhook sai. Ao marcar a mensagem como boleto, um arquivo público que exista é apagado e o
  `mediaUrl` é zerado; o link assinado nunca é gerado para mensagem com `financeBilletId`.
- Nenhum webhook (`message.sent` e afins) sai para mensagem de boleto: o texto (primeiro nome, valor, vencimento) fica no CRM.
- O contexto da IA não lê mensagens de boleto, e nas 48 h depois de um boleto nenhum robô responde àquele contato naquele número
  (resposta automática, lembretes da IA e o lembrete do agente). As respostas do aluno nessas 48 h ficam fora do histórico do agente
  de IA e da leitura de pendências da tutoria.
- **"Apagar para mim"** no aparelho do tutor (`Message.delete(false)` do whatsapp-web.js; nunca "para todos"): uma tentativa por
  momento (entregue, 24 h sem entrega, V+7, antes de desconectar ou apagar o número, ou de apagar o tutor), resultado em `tutorCopyTries`/`tutorCopyRemovedAt`/
  `tutorCopyRemoveError`. Não garante que o arquivo saia da galeria do celular: o tutor desliga o salvamento automático de mídia e,
  quando sai, o número dele é desconectado do CRM.
- **Fora deste PR (Parte 3):** envio pelo número oficial (modelo da Meta) e por e-mail. Um lote do canal `oficial` aprovado fica esperando.

## Opt-in (O-01)

- **Alunos atuais:** o dono confirmou (04/12) que o aceite está nas cláusulas do contrato de matrícula.
  - A ação "Registrar opt-in pela matrícula" mostra a contagem antes e confirma com o número visto.
  - Grava origem `matricula_confirmada_dono_2026-12-04`, o documento ("contrato de matrícula") e a data da matrícula (ou a da ação).
  - Quem já tem opt-in, ou o retirou, não muda.
- **Novos alunos:** a ficha de matrícula mostra uma caixa própria, separada do aceite dos dados (LGPD).
  - Só aparece com a chave ligada e um termo aprovado; o rascunho do sistema nunca vai para a ficha.
  - Guarda a versão e o hash do termo. Na matrícula, o aceite vira o opt-in do aluno.
- **Um aluno:** o administrador registra (com a descrição de como o aluno aceitou) ou retira. Retirar só grava a data.

## Modelos da Meta (3A, 3C)

| Tipo | Nome sugerido | Cabeçalho | Variáveis |
|---|---|---|---|
| Boleto do mês | `boleto_mensalidade_v1` | PDF | nome, mês, valor, vencimento, polo |
| Lembrete no vencimento | `boleto_vence_hoje_v1` | PDF | as mesmas 5 |
| Mensalidade em aberto | `mensalidade_em_aberto_v1` | PDF | as mesmas 5 |
| Confirmação do número | `confirmacao_contato_financeiro_v1` | nenhum | polo |

- O modelo de boleto é criado pelo CRM (Configurações > Modelos da Meta, "Modelo de boleto") com o texto que o dono aprovou, quem
  aprovou e a data. O CRM registra cada criação e remoção em `TemplateSubmissions`.
- Ao salvar os modelos dos boletos, o sistema confere na Meta:
  - aprovado e na categoria Utilidade;
  - o número de variáveis e o cabeçalho do tipo;
  - o texto é o de uma submissão feita pelo CRM com o texto aprovado.
- O envio desses modelos só passa com a chave "Envio dos modelos dos boletos" ligada e só para os nomes salvos, mesmo com os outros
  modelos travados (`outbound_allow_templates`).
- O nome do PDF no envio é `boleto-<mes>.pdf` (por exemplo `boleto-2027-03.pdf`), sem nome, RGM ou CPF (`QrQueue.ts`).

## Pendente: conferência de pagamento no SIAA
Ainda não existe. Hoje o sistema não sabe se o aluno pagou o boleto (não há campo de pago nos boletos do mês) e não acessa o SIAA: só lê a planilha e os PDFs que o administrador sobe. O dono vai construir isso com o OpenBot.

O que o dono pediu (para quem for fazer):
- um robô que entra no SIAA, confere se os alunos pagaram o boleto e avisa o gestor do polo para liberar o aluno no SIAA;
- horário de rodar configurável, uma vez por dia;
- um responsável pela automação (recebe o resumo e os erros);
- o gestor que libera o SIAA em cada polo: hoje não há campo próprio, é um usuário `coordenacao` membro do polo.

Pontos de atenção:
- a senha do SIAA nunca vai em chat, código ou log: só pela tela do sistema, guardada criptografada como as outras chaves;
- o robô só lê, nunca muda nada no SIAA, e não guarda CPF nem a página;
- aviso no sino e por e-mail sem dado pessoal no texto (use `NotificationServices/Notify.ts` e `managerIdsOfPolos`);
- molde de tarefa diária: `workers/ConsultantReview.ts` (horário, data da última execução, só no processo líder);
- o que falta para começar: endereço do SIAA, um usuário de teste só de leitura e capturas da tela de pagamento (com nomes e CPFs borrados).
- depois de pronto, atualizar a seção "Cobrança" do site (`Site/topics.js`, assunto "cobranca") com a conferência de pagamento.

## Janelas de coleta no SIAA e aviso do 2º fator (ESP-024, parte E)
O CRM **não acessa o SIAA**. Esta parte só combina com o dono uma **janela** (um polo, até 2 h) e **pede a aprovação do acesso no autenticador do
celular** de quem aprova. O CRM não aprova nada por ninguém, nunca pede nem mostra o código, e o aviso não leva nome, RGM, CPF, valor nem telefone.
- **Quem faz o quê:** o administrador cria, cancela e marca "sessão iniciada" (aba **Boletos > Janelas do SIAA**; `/billets/windows*`, `isSystemAdmin`).
  O aprovador (`BILLET_APPROVER_EMAILS`), o administrador e a coordenação do polo leem. A janela mostra **quem a criou** (id e nome).
- **Quem recebe:** os e-mails de `BILLET_APPROVER_EMAILS`. Quem tem conta no CRM recebe sino e e-mail; quem não tem, só o e-mail
  (`sem_conta` no sino do registro). Nenhum usuário nem lista nova.
- **Estados:** `agendada → aguardando_aprovacao → aprovada → concluida`; ou `adiada` (sem aprovação), `expirada` (passou do fim sem aprovação) ou `cancelada`.
- **Gatilhos** (só com uma janela aberta; sem janela, nada sai): 15 min antes do começo (`billets_siaa_alert_lead_min`); o agente envia
  `second_factor_needed` ou `session_lost`; `session_started` (ou o botão do administrador) aprova e para os reenvios; `session_alive` a cada
  ≤10 min mantém a aprovação, que expira sozinha em 30 min sem sinal (`billets_siaa_session_ttl_min`) e volta a `aguardando_aprovacao` **sem aviso novo**.
- **Limites:** no máximo **3 avisos por janela** (`billets_siaa_alert_max`, 1 a 3), 10 min entre eles (`billets_siaa_wait_min`, 5 a 30), **só das 7h às
  21h** no fuso da empresa (`billets_siaa_alert_from_hour` e `..._to_hour`; **a confirmar com o dono**). Passou o prazo do 3º sem aprovação: `adiada: sem
  aprovação`, nada é coletado, o administrador recebe um aviso no sino. Novo aviso só com nova janela.
  - Um aviso devido fora do horário espera as 7h **se a janela ainda estiver aberta**. Como a janela dura no máximo 2 h, uma janela que começa às 22h
    termina antes das 7h: expira sem avisar. Marque a janela para depois das 7h15.
- **Chave:** `billets_siaa_alert_enabled` (padrão **desligada**; liga na aba Janelas do SIAA). Desligada, a janela e os eventos funcionam, mas nenhum aviso sai.
- **Registro:** `BilletAlertLogs` (um por aviso e canal; `recipient` é `usuário <id>` ou `aprovador nº N`, nunca o e-mail; guardado 12 meses).
  Falha de e-mail: `falhou`, o sino sai e o administrador recebe "Aviso por e-mail não saiu".
- **Anti-golpe (S-9):** o texto traz "Se você não iniciou o acesso ao SIAA agora, não aprove e avise o administrador" e o nome de quem criou a janela;
  o **único link do e-mail** é montado só com `FRONTEND_URL`, nunca com o host da requisição.
- **Token do agente (S-8):** escopo **`billets:collect`** sozinho e **um único polo** (o da janela), criado pelo administrador em API e webhooks.
  `POST /api/v1/billets/collect/windows/:id/events` com `{"event": "second_factor_needed|session_lost|session_started|session_alive"}`.
  O token com `*` (os antigos e o do OpenBot), sem o escopo ou de outro polo recebe **403**. Qualquer campo além de `event` (um código, por exemplo)
  é recusado **400** sem ser lido nem guardado. No máximo `BILLET_COLLECT_RATE_MAX` (30) avisos por minuto por token (`429`). `session_started` é uma
  afirmação que o CRM não verifica: só para os reenvios; nenhum boleto, lote ou envio muda.
- **Worker:** `workers/BilletCollectAlerts.ts` (a cada minuto, só no processo líder, só com a área ligada); `SKIP_BILLET_COLLECT_ALERTS=1` o desliga (os testes dirigem o relógio).

## RGMs ativos sem PDF (ESP-024, PR 10)
Na aba **Pendências** do polo: os alunos **ativos** do polo **marcado no mês** que ainda não têm um boleto mensal conferido (`ok`) com o PDF no
servidor, cada um com a situação (`sem PDF`, `PDF para conferir`, `marcado sem boleto`, `PDF apagado`). É a lista de onde a coleta dos PDFs parte.
- **Leitura** (`GET /billets/cycles/:mes/:poloId/without-pdf`): o administrador, o aprovador e a coordenação do polo (os mesmos que já leem os alunos do
  ciclo). Polo não marcado: 400 `ERR_BILLET_POLO_NOT_SELECTED`; polo de outro: 404.
- **Planilha** (`GET /billets/cycles/:mes/:poloId/without-pdf.csv`): **só o administrador** (S-10); leva **só o RGM** (nunca nome, telefone, e-mail ou valor);
  aluno sem RGM não entra. Cada exportação grava **1 linha** em `BilletExportLogs` (quem, quando, polo, mês e quantos; nunca os RGMs), guardada 12 meses.
- Quem foi marcado "sem boleto" continua na lista (com essa situação), porque o critério é "sem boleto conferido com PDF".

## Para ligar no servidor (só com o dono)

- `BILLET_APPROVER_EMAILS` no `.env` do servidor (`deploy/vps/docker-compose.yml` lê o `.env`): os e-mails de quem aprova, separados
  por vírgula. Sem ela, nenhum lote vai para aprovação.
- Os PDFs ficam em `/data/private/boletos`, no volume `data` (sobrevive às atualizações, como `/data/public`).
- Depois: Configurações > Boletos dos alunos > ligar a área, preencher o código SIAA de cada polo e conferir as situações ativas
  (padrão: `0`, Em Curso).

## Verificar

- Janelas de coleta e alerta do 2º fator (ESP-024 PR 3b): `npm run test:billets-alerts` (`backend/scripts/billets-alerts-e2e.js`; relógio e e-mail simulados,
  só destinos `@exemplo.test`), `backend/tests/billets/collect-windows.test.ts`, `frontend/src/__tests__/billets-collect-windows.test.js`.
- RGMs ativos sem PDF: um teste no `billets-e2e.js` e `frontend/src/__tests__/billets-without-pdf.test.js`.
- Unidade: `backend/tests/channels/billets.test.ts`, `backend/tests/channels/billets-qr.test.ts` (regras da fila com relógio simulado),
  `frontend/src/__tests__/billets.test.js`, `frontend/src/__tests__/billets-qr.test.js`, `frontend/src/__tests__/billets-payment.test.js` (a relação e a situação do pagamento).
- Ponta a ponta: `npm run test:billets` e `npm run test:billets-qr` (pasta `backend`; o segundo sobe dois processos da fila no mesmo banco,
  com o provedor de teste do WhatsApp e o relógio da fila acelerado por `BILLETS_QR_SECOND_MS`, só com `NODE_ENV=test`). Os dois rodam no
  CI, no job `api-ponta-a-ponta (boletos dos alunos)`.

## Guardas de taxa e de consultor (ESP-024 D.1 e D.2)

- **Taxa:** os 7,82% (`PLATFORM_FEE_PCT`) valem só sobre a taxa de matrícula paga pela Efí do CRM. O boleto do SIAA não tem taxa, divisão,
  repasse nem comissão: nenhum campo, tabela ou rota. O teste `billets-guards.test.ts` e o `billets-e2e.js` conferem o código, as migrações e o banco.
- **Consultor:** 403 em toda rota de boleto (`/billets/*`, `/billet-settings*`, inclusive `/billets/mine`, que é do tutor) e no PDF da conversa.
  Toda rota da área tem um guarda de papel depois do login (o teste lê o roteador e falha se uma rota ficar só com o login).



## Estado do boleto, pagamento e registro de acesso ao PDF (ESP-024, PR 1a)

**Regra de ouro:** `pago` só existe com baixa registrada (hoje só a baixa manual do administrador, que chega no PR seguinte). "Vencido" **não é "não pagou"**: é o calendário.

- **Campos novos em `Billets`** (migração aditiva `20270312000001`; os boletos de antes ficam todos `nao_verificado`): `payStatus` (`nao_verificado` | `pago_informado` | `pago`), `paidAt`, `paidSource`, `paidBy`, `paidNote`, `paidInformedUntil`, `canceledAt/By/Reason`, `holdAt/By/Reason` ("em análise"), `supersededById`, `replacesBilletId` (usados nos PRs seguintes).
- **Tabelas novas:** `BilletEvents` (uma linha por mudança de campo de estado: campo, de, para, quem ou origem, motivo, quando), `BilletPayments` (uma linha por boleto: `billetId` único, data, fonte, `undone*`) e `BilletAccessLog` (quem abriu o PDF).
- **Situação mostrada na tela** (`situation`, derivada no servidor; `services/BilletServices/StatusRules.ts`), por precedência: `cancelado` > `pago` > `pago_informado` (vale 14 dias) > `em_analise` > `vencido_sem_confirmacao` > `enviado` > `registrado` > `aguardando`.
  - `vencido_sem_confirmacao`: boleto conferido cujo **vencimento efetivo** (a data do PDF; sábado, domingo e feriado passam para o próximo dia útil; feriados na chave `billets_holidays`, vazia por padrão) é anterior a hoje no fuso da empresa e que não tem baixa. Rótulo: "Vencido (sem confirmação de pagamento)". Nunca grava nem vira "pago".
  - `pago_informado` vencido o prazo volta a `nao_verificado` (a tela já mostra assim, sem esperar rotina).
- **`GET /billets/cycles/:mes/:polo`:** cada aluno ganha `course`, `situation` e `billet` (estado do boleto mensal, com `send`: o último envio); `counts.payment` traz as contagens do polo. **`GET /billets/months/:mes/summary`:** cada polo ganha `payment` (as mesmas chaves). Contrato com exemplos: `Shared/tecnologia/contrato_boletos_estados.md`.
- **`GET /billets/mine` (tutor):** não muda (C-07): sem valor, vencimento, PDF, telefone **nem situação de pagamento**. O tutor só verá a situação de pagamento no detalhe do PR 8, que a Segurança revisa.
- **Registro de acesso (S-3):** toda abertura de PDF (`GET /billets/items/:id/pdf` e `GET /messages/:id/billet-pdf`) grava uma linha em `BilletAccessLog` (boleto, usuário, papel, rota, hora); uma recusa grava `denied`. Um PDF que não pôde ser registrado não é servido. **Só o administrador lê** (`GET /billets/access-log`); nenhuma rota edita ou apaga linha. Só ids: sem nome, RGM, CPF ou valor. Retenção de **12 meses** (a rodada de retenção apaga as mais antigas). O relatório do titular (ESP-012) inclui as linhas dos boletos do aluno (`acessosAosBoletos`); como o registro só tem ids, o apagamento do titular não deixa dado pessoal nele.

## Ações de pagamento: baixa manual, pago informado, em análise, cancelar e desfazer (ESP-024, PR 1b)

Chave **`billets_payment_check_enabled`**, **desligada por padrão** (Configurações › Boletos dos alunos). Desligada, toda ação abaixo responde 409 `ERR_BILLET_PAYMENT_OFF` e nada muda. Todas com **motivo obrigatório** (5 a 300 caracteres, **sem CPF**: se parecer um, 400) e **idempotentes** (repetir a mesma ação responde `changed: false` e não grava nada de novo). Cada mudança é **uma linha** em `BilletEvents` (campo, de, para, quem, origem, motivo, quando).

| Ação | Rota | Quem | Efeito |
|---|---|---|---|
| **Baixa manual** | `POST /billets/items/:id/payment` `{ reason, paidAt? }` | só o administrador | `BilletPayments` (uma linha por boleto), `payStatus = pago`, data (padrão hoje, nunca no futuro), `paidSource = manual`. Recusa boleto "sem boleto", bloqueado, substituído ou cancelado |
| **Desfazer a baixa** | `POST /billets/items/:id/payment/undo` | só o administrador | marca `undone*` na baixa, volta a `nao_verificado`, o envio e o lembrete voltam a valer, avisa os aprovadores no sino (sem dado de aluno) |
| **Pago informado** | `POST /billets/items/:id/paid-informed` | só o administrador | `pago_informado` por 14 dias (`billets_paid_informed_days`, 3 a 30); depois volta sozinho a `nao_verificado` (uma rotina grava a linha e avisa a administração). Não é "pago" |
| **Em análise** | `POST /billets/items/:id/hold` e `/hold/release` | só o administrador | `holdAt`: bloqueia o envio e o lembrete |
| **Cancelar** | `POST /billets/items/:id/cancel` | só o administrador | `canceledAt`; sai de todo lote que não foi enviado. Não cancela um boleto pago |
| **Aluno diz que pagou** | `POST /billets/items/:id/claim` `{ note? }` | coordenação **do polo** e administrador | **só um aviso** ao administrador (sino) e uma linha da trilha; **não muda nada** do boleto nem bloqueia |
| **Trilha** | `GET /billets/items/:id/events` | só o administrador | as linhas de `BilletEvents` do boleto |

- **`GET /billets/cycles/:mes/:polo` devolve `paymentActionsEnabled`** (a chave), para a tela só oferecer "Dar baixa" e "Desfazer a baixa" quando funcionam (em vez de um 409). O aviso "o aluno diz que pagou" é **um por boleto e pessoa por dia**: o segundo clique do mesmo dia não muda nada nem avisa de novo.
- **A coordenação não marca pago, não marca "pago informado" e não segura nem cancela boleto.** O consultor e o tutor, 403 em tudo.
- **O que a ação bloqueia:** boleto pago, "pago informado" vigente, em análise ou cancelado **sai do plano do lote** (o conteúdo muda e o lote que estava aprovado volta a rascunho para nova aprovação) e, se já estava na fila, **não sai no momento do envio** (a linha vira `cancelado` com o motivo `baixa_registrada`, `pago_informado`, `em_analise` ou `boleto_cancelado`). Desfazer a baixa ou liberar a análise devolve o boleto ao plano do próximo lote.
- **Sem fonte de baixa** (planilha, tela do SIAA), **nenhum boleto vira `pago` sozinho** e nenhum lembrete é montado: a única fonte hoje é esta, a manual.

## Validade do boleto: quando ele pode ir ao aluno (ESP-024, PR 4a)

Uma função só, **`billetValidity()`** (`services/BilletServices/Validity.ts`; as regras puras em `ValidityRules.ts`), lida do banco **a cada chamada**: no clique e de novo na hora do envio. Ela não muda nada. Um boleto é **válido** só quando **todas** as condições valem:

1. conferido (`checkStatus = ok`); nunca bloqueado, "sem boleto" ou substituído;
2. vencimento efetivo ≥ hoje no fuso da empresa (sábado, domingo e feriado de `billets_holidays` passam para o próximo dia útil);
3. sem baixa, sem "pago informado" vigente, sem "em análise", não cancelado;
4. PDF presente (não apagado e o arquivo na pasta);
5. aluno ativo no mês (com o ajuste do administrador) e polo selecionado no ciclo;
6. num lote `aprovado`, `enviando` ou `concluido` **e com o mesmo PDF que o aprovador viu** (S-2, abaixo); `pausado`, `cancelado`, `recusado`, `rascunho` e `aguardando` não valem;
7. o aluno não pediu para sair (`optOut`) e tem opt-in registrado e não revogado;
8. o número é um contato que o aluno já usou com a gente (escreveu antes); numa conversa, tem de ser o contato do próprio aluno;
9. quando o número do envio é informado, o horário comercial dele.

A resposta traz **todas** as condições que falham (`reasons`) e o texto de cada uma (`labels`). **"Válido" nunca vem sozinho:** vem com "pagamento não verificado" e `paymentVerified: false`. Vencido é `vencido` ("vencido (sem confirmação de pagamento)"): só o calendário, nada é gravado e o `payStatus` não muda.

- **`GET /billets/items/:id/validity`**: quem lê a área (administrador, coordenação do polo, aprovador); consultor e tutor 403; boleto de outro polo 404. **Só estado**: sem PDF, link, valor ou dado do aluno. Não há botão de envio neste PR (o envio avulso é do 6b, que chama `assertBilletValid()`: 409 `ERR_BILLET_NOT_VALID` com os motivos).
- **S-2, o PDF aprovado:** na aprovação, cada item do lote guarda o SHA-256 do PDF que a aprovação cobriu (`BilletBatchItems.approvedSha256`, migração `20270313000001`). Se o PDF do boleto mudar depois (por exemplo, o administrador reabre um boleto apagado e anexa outro arquivo), o boleto fica **"aguardando o aprovador"** e a fila do número do tutor **não o envia** (a linha vira `cancelado` com o motivo `pdf_diferente_do_aprovado`). Ele volta a valer quando um lote aprovado vir o PDF novo (a 2ª via, PR 4b). Um lote que volta a rascunho perde os SHA guardados. **Migração, falha fechada:** só os itens de lotes já aprovados cujo arquivo foi salvo antes da decisão (e não reaberto depois) recebem o SHA de hoje; o resto fica vazio e conta como "aguardando o aprovador".

## Secretaria dos boletos: permissão e painel "Boleto do aluno" (ESP-024, PR 6a)
- **Quem é a secretaria:** uma pessoa com a chave `Users.billetDesk` ligada. **Só o administrador liga ou desliga** (no cadastro da pessoa, ao editar; nunca na criação nem em convite) e só ele define o **número oficial da secretaria de cada polo** (Configurações › Boletos). A regra mora no serviço (`UpdateUserService`, que só lê a chave quando quem pede é administrador), não só na rota: coordenação, consultor e a própria pessoa não conseguem se dar o papel. Cada concessão ou retirada, e cada número de polo escolhido, entra em `BilletDeskLog` (quem, quando, valor). A pessoa precisa também do polo (`PoloMember`); sair do polo ou perder a chave fecha o painel na hora.
- **Número oficial do polo (S-1):** uma única conexão oficial (API da Meta) ligada às filas do polo, escolhida pelo administrador (`Polos.billetDeskWhatsappId`). Outro número, o QR de tutor ou um número oficial de outro polo são recusados (`ERR_BILLET_DESK_NUMBER`).
- **Painel (só leitura):** `GET /billets/desk/tickets/:ticketId` devolve só `slip` (mês, situação e, se vencido, desde quando), `channel` (`oficial` ou `sem_canal` com o motivo: `polo_sem_numero_oficial`, `conversa_em_outra_conexao`, `numero_oficial_desconectado`), `canSend` (sempre falso nesta versão) e `canAskTutor`. **Sem valor, sem PDF, sem link, sem id de boleto.** Conversa que não é de aluno, ou aluno de outro polo: o mesmo 404. Cada abertura entra no registro de acesso (`desk/panel`, só ids).
- **Sem canal:** `POST /billets/desk/tickets/:ticketId/ask-tutor` cria uma tarefa para o tutor do aluno ("Aluno pediu o boleto: enviar pelo painel") ou, sem tutor, avisa a coordenação; uma por aluno por dia. Com canal oficial a rota responde 409.
- **O PDF continua fora do alcance da secretaria** (S-4): as rotas de PDF seguem só para administração e coordenação. O envio pelo número oficial é o PR 6b.
