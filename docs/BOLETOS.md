# Boletos dos alunos (ESP-021)

A área **Boletos** recebe os boletos de mensalidade que a instituição emite no SIAA, confere cada um e monta, por polo e mês, um lote
que o dono aprova. **Nesta versão nada é enviado aos alunos**: o envio (Parte 3), a resposta da confirmação do número, o anexo no e-mail,
os lembretes e a limpeza dos PDFs ficam para a próxima etapa. Tudo começa **desligado**.

## Onde fica

| O quê | Onde | Quem |
|---|---|---|
| Ligar a área, código SIAA de cada polo, situações ativas, leitura dos PDFs, modelos dos boletos, termo da ficha, opt-in dos alunos atuais | Configurações > Boletos dos alunos | Só o administrador |
| Importar a relação do SIAA e os PDFs, conferir, ajustar aluno, sem boleto, anexar PDF, exportar CSV, opt-in de um aluno, cobrar, montar e enviar o lote para aprovação | Menu Boletos (`/boletos`) | Só o administrador |
| Ver os boletos e os lotes | Menu Boletos | Administrador, coordenação (só os próprios polos) e aprovadores |
| Aprovar ou recusar um lote | Menu Boletos, pelo link do aviso (`/boletos?lote=<id>`) | Só os aprovadores |
| Criar e remover modelos na Meta | Configurações > Modelos da Meta | Só o administrador (antes, também a coordenação) |

As rotas estão em `backend/src/routes/billetRoutes.ts`. Toda rota que altera tem `isSystemAdmin`, menos a decisão do lote (`billetApprover`).
Com a área desligada, toda rota `/billets` responde 404, inclusive o PDF.

## Como funciona

0. **Polos do envio do mês (2B):** o cliente pode ter 1 ou vários polos. No alto da tela, o administrador vê os polos ativos, o
   código SIAA de cada um e se a planilha do mês já entrou, e marca quais entram no envio (`GET /billets/months/:mes/polos`,
   `PUT /billets/months/:mes/selection` com a lista completa dos marcados). A escolha fica no ciclo de cada polo (`BilletCycles.selected`,
   com quem e quando).
   - Nada vem marcado. Polo sem código SIAA não pode ser marcado (fica fora, com aviso).
   - Polo não marcado não importa relação, PDFs nem cobrança e não vira lote (400 `ERR_BILLET_POLO_NOT_SELECTED`): nenhuma mensagem
     nem link.
   - Desmarcar polo com lote aguardando, aprovado, enviando ou pausado é recusado (409).
   - Só o administrador marca; a coordenação lê só os próprios polos.
   - O semestre do ciclo vem do mês (01–06 = `aaaa/1`, 07–12 = `aaaa/2`). Enquanto nenhuma relação foi importada, o administrador
     pode trocá-lo pelo semestre anterior ("Ajustar semestre"; `PUT /billets/cycles/:mes/:polo/term`).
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
   - Quem enviou o lote não aprova.
   - Recusar pede motivo.
   - Se o conteúdo muda depois do envio para aprovação (PDF novo, conferência, opt-in retirado...), o lote volta para rascunho e a
     aprovação antiga não vale.
   - Uma conta com e-mail de aprovador só é criada ou alterada por um aprovador.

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
- O nome do PDF no envio é `boleto-<mes>-<ano>.pdf`, sem nome, RGM ou CPF.

## Para ligar no servidor (só com o dono)

- `BILLET_APPROVER_EMAILS` no `.env` do servidor (`deploy/vps/docker-compose.yml` lê o `.env`): os e-mails de quem aprova, separados
  por vírgula. Sem ela, nenhum lote vai para aprovação.
- Os PDFs ficam em `/data/private/boletos`, no volume `data` (sobrevive às atualizações, como `/data/public`).
- Depois: Configurações > Boletos dos alunos > ligar a área, preencher o código SIAA de cada polo e conferir as situações ativas
  (padrão: `0`, Em Curso).

## Verificar

- Unidade: `backend/tests/channels/billets.test.ts`, `frontend/src/__tests__/billets.test.js`.
- Ponta a ponta: `npm run test:billets` (pasta `backend`), também no CI (`api-ponta-a-ponta (boletos dos alunos)`).
