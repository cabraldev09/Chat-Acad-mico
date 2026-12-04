# Planos de revenda

Cada cliente que usa o sistema por revenda tem um plano. O plano é definido **só por quem fornece o sistema**, no `.env` da
instalação daquele cliente. O cliente não muda o plano pelas telas; ele só vê o plano e o uso em
**Configurações › Plano e uso** (perfil admin).

Sem nenhuma das variáveis abaixo, nada muda: a instalação funciona sem limite, como hoje.

## Variáveis

| Variável | O que limita | Exemplo |
|---|---|---|
| `PLANO` | Só o nome mostrado em "Plano e uso" | `Profissional` |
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
| Essencial | R$ 497 | 3 | R$ 59 | 1 por QR | 1.500 | R$ 997 |
| Profissional | R$ 997 | 6 | R$ 49 | 1 por QR + 1 oficial | 5.000 | R$ 1.997 |
| Avançado | R$ 1.897 | 12 | R$ 39 | 2 por QR + 2 oficiais | 15.000 | R$ 3.497 |
| Gestão Completa | R$ 3.900 a 5.900 + R$ 80 a 150 por matrícula paga | sob medida | incluído | sob medida | sob medida | R$ 3.997 |

No Gestão Completa a equipe do revendedor também opera o comercial do cliente (atendimento, CRM e envio dos boletos).

### Valores do `.env` para cada plano

```
# Essencial
PLANO=Essencial
MAX_USUARIOS=3
MAX_POLOS=1
MAX_OFICIAIS=0
WHATSAPP_MAX_QR=1
IA_TETO_DIARIO_USD=2
MODULOS=boletos

# Profissional
PLANO=Profissional
MAX_USUARIOS=6
MAX_POLOS=3
MAX_OFICIAIS=1
WHATSAPP_MAX_QR=1
IA_TETO_DIARIO_USD=6
MODULOS=campanhas,boletos,analises

# Avançado
PLANO=Avançado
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

`MAX_OFICIAIS=0` é o mesmo que "sem limite". No Essencial, para não permitir número oficial, deixe sem número oficial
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
