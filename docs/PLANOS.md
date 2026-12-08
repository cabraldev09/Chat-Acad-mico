# Planos de revenda

Cada cliente que usa o sistema por revenda tem um plano. O plano é definido **só por quem fornece o sistema**, no `.env` da
instalação daquele cliente. O cliente não muda o plano pelas telas; ele só vê o plano e o uso em
**Configurações › Plano e uso** (perfil admin).

Sem nenhuma das variáveis abaixo, nada muda: a instalação funciona sem limite, como hoje.

## Variáveis

| Variável | O que limita | Exemplo |
|---|---|---|
| `PLANO` | Só o nome mostrado em "Plano e uso" | `Polo` |
| `MAX_USUARIOS` | Contas da equipe (todos os perfis). Criar ou convidar acima disso é recusado. | `6` |
| `MAX_POLOS` | Polos. Cadastrar ou importar acima disso é recusado. | `3` |
| `MAX_OFICIAIS` | Números da API oficial da Meta. | `1` |
| `WHATSAPP_MAX_QR` | Números por QR Code (já existia). | `1` |
| `IA_TETO_DIARIO_USD` | Gasto diário de IA, em dólares. O admin do cliente pode pôr um teto menor, nunca maior. | `6` |
| `MODULOS` | Módulos contratados, separados por vírgula. Os que ficam de fora somem do menu e as rotas respondem 404. | `campanhas,boletos` |

Módulos possíveis em `MODULOS`: `campanhas`, `boletos`, `afiliados`, `tutoria`, `analises`. O núcleo (conversas, CRM,
contatos, agentes de IA, relatórios, configurações) está sempre incluído. `MODULOS` vazio ou ausente = todos os módulos.

Valor vazio, zero ou que não é número = sem limite naquele item.

## Planos sugeridos

Valores de referência (dezembro de 2026). A taxa da Meta por conversa da API oficial é repassada ao cliente à parte.

| Plano | Mensal | Usuários | Usuário extra | Números | Respostas de IA por mês (aprox.) | Implantação |
|---|---|---|---|---|---|---|
| Captação | R$ 497 | 3 | R$ 59 | 1 por QR | 1.500 | R$ 997 |
| Polo | R$ 997 | 6 | R$ 49 | 1 por QR + 1 oficial | 5.000 | R$ 1.997 |
| Rede | R$ 1.897 | 12 | R$ 39 | 2 por QR + 2 oficiais | 15.000 | R$ 3.497 |
| Gestão Completa | R$ 3.900 a 5.900 + R$ 80 a 150 por matrícula paga | sob medida | incluído | sob medida | sob medida | R$ 3.997 |

No Gestão Completa a equipe do revendedor também opera o comercial do cliente (atendimento, CRM e envio dos boletos).

### Valores do `.env` para cada plano

```
# Captação
PLANO=Captação
MAX_USUARIOS=3
MAX_POLOS=1
MAX_OFICIAIS=0
WHATSAPP_MAX_QR=1
IA_TETO_DIARIO_USD=2
MODULOS=

# Polo
PLANO=Polo
MAX_USUARIOS=6
MAX_POLOS=3
MAX_OFICIAIS=1
WHATSAPP_MAX_QR=1
IA_TETO_DIARIO_USD=6
MODULOS=campanhas,boletos,analises

# Rede
PLANO=Rede
MAX_USUARIOS=12
MAX_POLOS=10
MAX_OFICIAIS=2
WHATSAPP_MAX_QR=2
IA_TETO_DIARIO_USD=18
MODULOS=campanhas,boletos,afiliados,tutoria,analises

# Gestão Completa: sem MAX_* e sem MODULOS (tudo liberado), teto de IA combinado em contrato
PLANO=Gestão Completa
IA_TETO_DIARIO_USD=30
```

`MAX_OFICIAIS=0` é o mesmo que "sem limite". No Captação, para não permitir número oficial, deixe sem número oficial
contratado e acompanhe em "Plano e uso"; o bloqueio vale a partir de 1.

O teto de IA em dólares por dia é uma conta aproximada das respostas do mês (cerca de US$ 0,04 por resposta com o modelo
padrão). Ajuste se o cliente usar outro modelo.

## Como mudar o plano de um cliente

1. No servidor do cliente, edite o `.env` da instalação e troque as linhas do plano.
2. Reinicie a API (`docker compose up -d api`) para o processo ler o `.env` novo.
3. Confira em **Configurações › Plano e uso** com a conta admin do cliente.

Baixar o plano não apaga nada: usuários, polos e números que já existem continuam funcionando; só não dá para criar mais
até ficar abaixo do limite. Um módulo retirado some do menu e das rotas, mas os dados continuam no banco e voltam se o
módulo voltar ao plano.

## Onde está no código

- `backend/src/helpers/Plan.ts`: leitura das variáveis, `planGuard` (módulos), `assertRoom` (limites) e `cappedDailyUsd` (IA).
- `backend/src/services/PlanServices/Usage.ts`: o uso mostrado em "Plano e uso" (`GET /company/plan`, só admin).
- `frontend/src/utils/planModules.js`: esconde do menu as telas de módulos fora do plano.
- Testes: `backend/tests/channels/plan-limits.test.ts` e os casos de plano em `backend/scripts/company-e2e.js`.

## Limites de cada plano (`INSTALL_PLAN` = `captacao`, `polo` ou `rede`)

Os números ficam **num lugar só**: `backend/src/helpers/InstallPlan.ts`, com os valores da tabela do site (provisórios até o dono
confirmar): usuários, polos, números por QR Code, números oficiais e respostas de IA por mês (resposta do agente ou sugestão do copiloto).
Quem fornece o sistema troca um número **sem versão nova** com `PLAN_LIMITS` no `.env` da instalação (JSON), por exemplo
`PLAN_LIMITS={"polo":{"users":8}}`. As variáveis `MAX_*` acima continuam valendo por cima. `null` = sem limite; `0` = o plano não inclui.
Sem `INSTALL_PLAN` a instalação é `completo`, sem limite (a do dono).

## Planos e preços pelo painel de revenda

Em Configurações › Clientes da revenda, o **dono da revenda** (`RESELLER_OWNER_EMAILS`) edita, para Captação, Polo, Rede e Gestão
Completa: mensalidade, implantação, usuário extra e os limites (atrás da chave `ui_v2_config`). Os valores ficam no **banco da operação**
(`ResellerPlans`), com o registro de quem mudou o quê (`ResellerPlanLogs`). Enquanto nada é salvo valem os números da tabela do site (e o
`PLAN_LIMITS`). "Sob medida" só na Gestão Completa. A taxa do sistema **não** entra aqui: fica no contrato.
`GET /public/planos` (sem login, só leitura, cache de 1 minuto) devolve nome, preços e limites, para o site; só responde onde há dono da
revenda configurado. **Os ambientes dos clientes têm banco próprio:** os limites salvos chegam a eles pelo botão "Aplicar aos clientes deste plano" (um pedido por cliente: `PLAN_LIMITS` no `.env` dele e um reinício rápido, um por vez). Para mudar o plano de um cliente: Revenda › o cliente › Ações › "Trocar o plano" (`deploy/tenants/trocar-plano.sh`).

## Padrão das áreas pelo plano da instalação (`INSTALL_PLAN`)

Duas coisas diferentes, que convivem:

| | `MODULOS` (acima) | `INSTALL_PLAN` (esta seção) |
|---|---|---|
| O que faz | **Contrata** módulos: o que fica de fora some do menu e a API responde 404. | Só decide o **padrão** de uma área opcional: ligada ou desligada, enquanto o administrador nunca salvou a chave dela. |
| Quem muda | Quem fornece o sistema, no `.env`. | Quem fornece o sistema, no `.env`. O administrador pode ligar ou desligar a área depois, na tela dela. |
| Hoje | Todos os módulos da lista. | Só Boletos dos alunos (`billets_enabled`). |

Se uma área está fora de `MODULOS`, ela está fora, seja qual for o `INSTALL_PLAN`: o card "Áreas que já vêm ligadas" mostra
"Fora do plano contratado". O nome mostrado em "Plano e uso" vem de `PLANO`; o plano de `INSTALL_PLAN` aparece no card das áreas.

Cada instalação do CRM vem com um **plano**. O plano diz quais **módulos** (áreas opcionais) já vêm **ligados**, sem ninguém precisar
ligar nada. Decisão do dono (04/12/2026): "ela deve vir ativa, conforme o plano do cliente".

### Como se escolhe o plano

- Variável de ambiente do servidor `INSTALL_PLAN`.
- **Ausente ou vazia = `completo`**, com todos os módulos ligados. É o caso da instalação do dono.
- O nome não diferencia maiúsculas de minúsculas.
- Um nome que não existe no código (erro de digitação) **não liga nenhum módulo pelo plano**. Nesse caso:
  - o servidor avisa no log;
  - Configurações › Plano e uso mostra "plano desconhecido".
  - Ele nunca vira "tudo ligado" por engano.

### O que o plano decide

- **Só o padrão** de cada módulo. Enquanto o administrador **nunca salvou** a chave do módulo, vale o plano.
- Depois que o administrador salvou (ligado ou desligado), **vale o que ele salvou**, em qualquer plano.
- O plano não esconde nem trava um módulo.
- A tela mostra a origem do estado de cada módulo:
  - "Ligada (padrão do plano)" quando o estado vem do plano;
  - "Ligada" ou "Desligada" quando foi salvo.
- **Fora do plano**, de propósito: as chaves que enviam mensagem aos alunos ou dependem de texto jurídico continuam com o padrão delas (desligadas). São elas:
  - `billets_templates_enabled`;
  - `finance_consent_in_form`;
  - `nps_enabled`;
  - `crm_queue_mode`.

### Limites e teste grátis (formato pronto; nada é aplicado ainda)

A ESP-022 v2, que o Relator está escrevendo, define planos vendidos (sem áreas avulsas), limites de uso por plano e um teste grátis de 7 dias, liberado à mão e com acesso parcial. O formato já está pronto para isso:

- **`limits` em cada plano:** chave → número. Um valor `null`, ou a chave ausente, quer dizer sem limite. Hoje **nada conta nem bloqueia**: os limites só aparecem em Configurações › Plano e uso.
- **Estado da instalação:**
  - é `ativo`, ou `teste` quando `INSTALL_TRIAL_ENDS=AAAA-MM-DD` está definida e é uma data válida;
  - o acesso parcial do teste é o plano escolhido para ele (`INSTALL_PLAN`);
  - a data de fim aparece em Configurações;
  - **nada bloqueia no fim do teste** ainda. Cobrança, contagem e bloqueio ficam para a ESP-022.

### Catálogo (código)

`backend/src/helpers/InstallPlan.ts`:

- **`MODULES`:** um módulo por linha. Cada linha tem:
  - `id`;
  - `label`;
  - `setting`, a chave de Configurações que liga o módulo;
  - `description`.
  Uma área nova entra com **uma linha**, e o plano `completo` (`modules: "all"`) já a traz ligada.
- **`PLANS`:** cada plano tem um nome, a lista de módulos que vêm ligados (`"all"` ou uma lista de `id`s) e os `limits`.

| Módulo | Chave | Completo |
|---|---|---|
| `boletos`: Boletos dos alunos | `billets_enabled` | ligado |

Hoje só existe o plano `completo`. Os níveis da revenda o dono define depois. Exemplo do formato, que **ainda não existe**:

```ts
export const PLANS: Record<string, InstallPlanDef> = {
  completo: { label: "Completo", modules: "all", limits: {} },
  captacao: { label: "Captação", modules: [], limits: { usuarios: 5, conexoes: 1 } },              // exemplo
  polo: { label: "Polo", modules: ["boletos"], limits: { usuarios: 20, conexoes: null } } // exemplo: conexões sem limite
};
```

### Onde aparece

- **Configurações › Plano e uso** (só o administrador, só leitura), no card "Áreas que já vêm ligadas", logo depois dos módulos contratados: o plano da instalação e cada área, com o estado e a origem (`GET /install-plan`).
- **Configurações › Boletos dos alunos:** na chave da área, "Ligada (padrão do plano)" quando o estado vem do plano.
- **Menu lateral:**
  - Boletos aparece já no primeiro acesso quando a área está ligada (pelo plano ou salva), para quem tem acesso: o administrador, a coordenação, os aprovadores e o tutor (só os próprios alunos);
  - ao salvar a chave, o servidor manda o evento `billets` pelo socket a todos os conectados, e a tela de quem salvou dispara `billets:changed`;
  - o menu refaz a checagem (`/billets/area`) e o item aparece ou some sem recarregar.

### Ambiente por cliente (#303)

Ao criar o ambiente de um cliente, o provisionamento (#303, ainda em rascunho) deve passar `INSTALL_PLAN=<plano contratado>` no
ambiente do servidor do cliente e, num teste grátis, `INSTALL_TRIAL_ENDS=<data de fim>`. Sem a variável do plano, o cliente recebe o `completo`. Mudar o plano depois = trocar a variável e reiniciar o
servidor; os módulos que o administrador já salvou não mudam.

## Bloqueio por limite (INSTALL_PLAN)

Quando a instalação tem `INSTALL_PLAN` definido (`captacao`, `polo`, `rede` ou `gestao`), criar usuário, polo ou número acima do
limite do plano é recusado com erro traduzido: `ERR_PLAN_USERS_LIMIT`, `ERR_PLAN_POLOS_LIMIT`, `ERR_PLAN_QR_LIMIT` (QR Code) e
`ERR_PLAN_OFFICIAL_LIMIT` (API oficial). O limite vale na ordem: o que o dono salvou em "Planos e preços" (tabela `ResellerPlans`),
senão o padrão de `backend/src/helpers/InstallPlan.ts` (com `PLAN_LIMITS`). Limite vazio ("sob medida", como na Gestão Completa) não
limita; `0` quer dizer que o plano não inclui. As variáveis `MAX_*` do `.env` continuam valendo junto. Sem `INSTALL_PLAN` (instalação
do dono) nada muda. O módulo Boletos não vem ligado no plano Captação (o administrador pode ligar em Configurações).
