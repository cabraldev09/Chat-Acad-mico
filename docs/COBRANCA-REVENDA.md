# Cobrança da revenda: mensalidade + taxa da plataforma (ESP-018)

Pedido do dono (02/12/2026): cobrar de cada cliente da revenda a **mensalidade** e **5% de cada taxa de matrícula**.
Tudo testado só com a Efí simulada (`backend/scripts/billing-e2e.js`). **Na operação atual nada muda:** a taxa da plataforma e a geração
de faturas ficam desligadas por padrão. Ligar em produção envolve dinheiro: Auditor + aprovação do dono.

## No ambiente de cada cliente: a taxa da plataforma
- Definida só pelo revendedor, no `.env` do cliente (criado por `deploy/tenants/novo-cliente.sh` a partir do `config.env` dos clientes):
  `PLATFORM_FEE_PCT` (padrão 5; vazio ou 0 = desligada) e `PLATFORM_PAYEE_CODE` (Wallet ID da Efí do dono). O cliente vê, não altera.
- Em toda cobrança de taxa de matrícula (boleto com Pix), o split da Efí leva **o consultor e a plataforma** (`helpers/PlatformFee.ts`):
  - a soma nunca passa de 100% (um consultor com 100% fica com 95%);
  - se a Efí recusar (4xx), tenta só o consultor, e os 5% ficam **"a faturar"**; se recusar de novo, sai sem split (como antes);
  - o aluno **nunca** fica sem cobrança;
  - Pix simples ou cliente sem Wallet ID da plataforma: os 5% ficam "a faturar".
- O pagamento guarda `platformFeePct`, `platformFeeAmount` e `platformFeeMode` (`split` | `fatura`).
- **Estorno:**
  - a Efí avisando (`refunded`) ou a administração marcando (`POST /payments/:id/refunded`) deixa o pagamento "estornado";
  - os 5% dele viram **crédito** na apuração do mês.
- **Taxa paga fora do sistema:** a matrícula confirmada no mês sem cobrança paga no sistema conta pelo valor da taxa da última proposta
  enviada, "a faturar".
- **Transparência:** na aba de cobranças do lead aparece "Taxa da plataforma: 5% (R$ 7,50), pelo repasse da Efí" (ou "na fatura mensal").
- `GET /revenda/cobranca?mes=AAAA-MM` (token só de leitura do painel): só contagens e valores, nenhum aluno. Traz:
  - taxas cobradas e pagas;
  - os 5% por split e os "a faturar";
  - as pagas fora do sistema;
  - os estornos.

## Na instalação do revendedor: mensalidade, apuração e fatura
Configurações → Clientes da revenda → **Cobrança dos clientes** (só o administrador):
- **Mensalidade de cada cliente:**
  - plano, valor por polo, mínimo de polos, dia do vencimento (1 a 28);
  - pagador: razão social e CNPJ/CPF, e e-mail.
  - Mensalidade = valor por polo × o maior entre os polos do cliente e o mínimo.
- **Apuração do mês** (tela e CSV `GET /revenda/apuracao?mes=&formato=csv`), por cliente:
  - taxas pagas;
  - os 5% recebidos por split;
  - os 5% a faturar;
  - os estornos;
  - mensalidade, **total = mensalidade + a faturar − estornos**, e a situação.
- **Fatura** (`ResellerInvoices`, uma por cliente e mês):
  - boleto com Pix na conta Efí **do dono** (as credenciais da Efí da operação), com o cliente como pagador e sem repasse;
  - vence no dia do cliente do mês seguinte;
  - só com `RESELLER_BILLING=on`; gera a do mês anterior sozinha (a cada 6 h) ou pelo botão;
  - nunca duas vezes: total zero vira "sem valor".
- **Atraso:**
  - **15 dias:** aviso ao dono no sino e por e-mail (`RESELLER_OWNER_EMAILS`), uma vez por fatura. Decisão do dono: o cliente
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
