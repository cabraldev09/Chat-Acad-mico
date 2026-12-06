# Cobrança da revenda: mensalidade + taxa da plataforma (ESP-018)

Pedido do dono (02/12/2026): cobrar de cada cliente da revenda a **mensalidade** e **7,82% de cada taxa de matrícula paga**.
Tudo testado só com a Efí simulada (`backend/scripts/billing-e2e.js`). **Na operação atual nada muda:** a taxa da plataforma e a geração
de faturas ficam desligadas por padrão. Ligar em produção envolve dinheiro: Auditor + aprovação do dono.

## No ambiente de cada cliente: a taxa da plataforma
- Definida só pelo revendedor, no `.env` do cliente (criado por `deploy/tenants/novo-cliente.sh` a partir do `config.env` dos clientes):
  `PLATFORM_FEE_PCT` (padrão 7,82 nos clientes novos, com até duas casas decimais; vazio ou 0 = desligada) e `PLATFORM_PAYEE_CODE` (Wallet ID da Efí do dono). O cliente vê, não altera.
- Em toda cobrança de taxa de matrícula (boleto com Pix), o split da Efí leva **o consultor, o polo (quando tem conta e percentual) e a
  plataforma**, num plano só (`helpers/FeeSplit.ts`; a regra do consultor mais a plataforma sozinhos está em `helpers/PlatformFee.ts`):
  - a soma nunca passa de 100%. Quem reserva primeiro é a plataforma, depois o consultor (um consultor com 100% fica com 92,18%) e o polo
    fica com o que sobrar (30% de consultor, 20% de polo e 7,82% de plataforma saem como 30, 20 e 7,82; consultor 60%, polo 50%: o polo cai para 32%);
  - se a Efí recusar (4xx), a ordem do que sai é: **primeiro a plataforma** (os 7,82% ficam **"a faturar"**), **depois o polo**, **depois o
    consultor**, e por fim sai sem split (como antes). Recusa do Wallet ID do polo: a cobrança sai só com o consultor e os 7,82% ficam "a faturar";
  - o aluno **nunca** fica sem cobrança;
  - Pix simples ou cliente sem Wallet ID da plataforma: os 7,82% ficam "a faturar".
- O pagamento guarda `platformFeePct`, `platformFeeAmount` e `platformFeeMode` (`split` | `fatura`).
- **Estorno:**
  - a Efí avisando (`refunded`) ou a administração marcando (`POST /payments/:id/refunded`) deixa o pagamento "estornado";
  - o pagamento guarda **quem disse** (`refundSource`): `efi` quando a cobrança na Efí está estornada (a marcação à mão consulta a Efí
    antes), `manual` quando não;
  - só os 7,82% de um estorno **`efi`** viram **crédito** na apuração do mês. O admin do cliente é quem paga a revenda: um estorno só marcado
    por ele aparece ao revendedor como **"a conferir"**, sem crédito (Segurança S-C1). Se o dono confirmar que o dinheiro voltou ao aluno
    por fora da Efí, o acerto é dele, na fatura seguinte.
- **Taxa paga fora do sistema:** a matrícula confirmada no mês sem cobrança paga no sistema conta pelo valor da taxa da última proposta
  enviada, "a faturar".
- **Transparência:** na aba de cobranças do lead aparece "Taxa da plataforma: 7,82% (R$ 11,73), pelo repasse da Efí" (ou "na fatura mensal").
- `GET /revenda/cobranca?mes=AAAA-MM` (token só de leitura do painel): só contagens e valores, nenhum aluno. Traz:
  - taxas cobradas e pagas;
  - os 7,82% por split e os "a faturar";
  - as pagas fora do sistema;
  - os estornos (crédito) e os estornos "a conferir";
  - o Wallet ID da plataforma: só os 4 últimos caracteres e se a Efí o aceitou.
- **Wallet ID conferido na Efí (Segurança S-C3):** a Efí não tem consulta de Wallet ID, só aceita ou recusa um num repasse. Por isso,
  com a taxa ligada, ao salvar ou testar Configurações → Pagamentos, o ambiente cria na Efí uma cobrança **sem boleto** (fluxo em duas
  etapas: só o item, sem forma de pagamento) com 1% de repasse para o `PLATFORM_PAYEE_CODE` e a cancela na hora. Recusa (4xx) =
  "recusado pela Efí"; falha de rede = "não conferido". Um código trocado depois da conferência volta a "não conferido". O resultado fica
  num ajuste `reseller_*`, que o admin do cliente não altera. Um Wallet ID **válido mas de outra conta** a Efí aceita: o dono confere
  os 4 últimos caracteres no painel. [NÃO VERIFICADO] na Efí real: o fluxo foi testado só com a Efí simulada.

## Na instalação do revendedor: mensalidade, apuração e fatura
Configurações → Clientes da revenda → **Cobrança dos clientes** (só o administrador):
- **Mensalidade de cada cliente:**
  - plano, valor por polo, mínimo de polos, dia do vencimento (1 a 28);
  - pagador: razão social e CNPJ/CPF, e e-mail.
  - Mensalidade = valor por polo × o maior entre os polos do cliente e o mínimo.
- **Apuração do mês** (tela e CSV `GET /revenda/apuracao?mes=&formato=csv`), por cliente:
  - taxas pagas;
  - os 7,82% recebidos por split;
  - os 7,82% a faturar;
  - os estornos (só os confirmados pela Efí) e, abaixo, os "a conferir", que não entram no total;
  - o Wallet ID de cada cliente (final e "aceito pela Efí", "recusado pela Efí", "ainda não conferido" ou "sem Wallet ID");
  - mensalidade, **total = mensalidade + a faturar − estornos**, e a situação.
  - Uma apuração com número negativo, não numérico ou acima de R$ 1.000.000 não é usada: o cliente aparece como "ambiente não respondeu" e
    fica sem fatura (Segurança S-C2).
- **Fatura** (`ResellerInvoices`, uma por cliente e mês):
  - boleto com Pix na conta Efí **do dono** (as credenciais da Efí da operação), com o cliente como pagador e sem repasse;
  - vence no dia do cliente do mês seguinte;
  - só com `RESELLER_BILLING=on`; gera a do mês anterior sozinha (a cada 6 h) ou pelo botão;
  - nunca duas vezes: total zero vira "sem valor".
- **Atraso:**
  - **15 dias:** aviso ao dono no sino e por e-mail (`RESELLER_OWNER_EMAILS`), uma vez por fatura. O sino avisa só os administradores da
    lista, não a equipe dos polos (Segurança S-C4). Decisão do dono: o cliente
    também recebe um e-mail, mas esse envio fica **desligado** até `RESELLER_LATE_MAIL_CLIENT=on`. O texto é um modelo editável em
    Clientes da revenda → Cobrança → **Aviso de atraso ao cliente**. Os campos são `{{empresa}}`, `{{responsavel}}`, `{{mes}}`,
    `{{valor}}`, `{{vencimento}}`, `{{link}}` e `{{suporte}}`; um campo desconhecido é recusado. O e-mail vai para o "E-mail de cobrança"
    do cliente, com o "Responsável" na saudação (sem ele, a razão social). Ele sai pela conta de e-mail da operação, sem a marca dela.
    O e-mail do dono diz se o cliente foi avisado. O texto sugerido (rascunho da coordenação, o dono aprova antes de ligar):
    "Mensalidade em aberto - {{empresa}}" / "Olá, {{responsavel}}. A mensalidade de {{mes}} do sistema da {{empresa}}, no valor de
    {{valor}}, venceu em {{vencimento}} e ainda consta em aberto. Para evitar a suspensão do acesso após 30 dias de atraso, pague pelo
    link: {{link}}. Se já pagou, desconsidere esta mensagem. Dúvidas: {{suporte}}.";
  - **30 dias:** o painel pede a confirmação; a suspensão só acontece quando o dono clica em **Suspender** (vira o pedido de
    `suspender-cliente.sh`);
  - **paga:** o cliente suspenso por isso é reativado sozinho.

## Ligar (produção, com aprovação do dono)
1. Wallet ID da Efí do dono em `PLATFORM_PAYEE_CODE` do `config.env` dos clientes (os clientes novos já nascem com ele; nos existentes,
   no `.env` de cada um e reiniciar).
2. Credenciais da Efí na operação (Configurações → Pagamentos) e `RESELLER_BILLING=on` no `deploy/vps/.env`.
3. Mensalidade de cada cliente no painel (com o e-mail de cobrança e o responsável).
4. Só depois de o dono aprovar o texto do aviso: `RESELLER_LATE_MAIL_CLIENT=on` no `deploy/vps/.env` e reiniciar a API.
5. Em Configurações → Pagamentos de cada cliente, **Testar**: o painel deve mostrar o Wallet ID "aceito pela Efí", com o final do seu.

## Segurança: o que fica para depois (análise de 03/12, `Shared/seguranca/revenda_303_305.md`)
| Achado | O que falta | Quando |
|---|---|---|
| S-C3 (resto) | script para trocar o `PLATFORM_PAYEE_CODE` dos clientes que já existem (hoje só o `.env` de cada um, à mão) e aviso ao dono quando o split da plataforma for recusado numa cobrança | antes do 2º cliente com split |
| S-C5 | conferir o remetente (`MAIL_FROM`) do e-mail ao cliente; prazo de guarda dos dados do pagador (LGPD) e citação no contrato; decidir se as faturas saem da conta Efí da operação ou de outra | decisão do dono, antes de `RESELLER_LATE_MAIL_CLIENT=on` |
| S-R7 | o token de métricas também abre a apuração; token próprio para a cobrança e procedimento de troca | junto com a S-R5 do #303 |
| Contrato | cliente que cobra fora do sistema ou não registra a proposta: cláusula de auditoria e conferência por amostragem | dono |
