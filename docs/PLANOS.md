# Plano da instalação e módulos

Cada instalação do CRM vem com um **plano**. O plano diz quais **módulos** (áreas opcionais) já vêm **ligados**, sem ninguém precisar
ligar nada. Decisão do dono (04/12/2026): "ela deve vir ativa, conforme o plano do cliente".

## Como se escolhe o plano

- Variável de ambiente do servidor `INSTALL_PLAN`.
- **Ausente ou vazia = `completo`**, com todos os módulos ligados. É o caso da instalação do dono.
- O nome não diferencia maiúsculas de minúsculas.
- Um nome que não existe no código (erro de digitação) **não liga nenhum módulo pelo plano**. Nesse caso:
  - o servidor avisa no log;
  - Configurações › Plano e módulos mostra "plano desconhecido".
  - Ele nunca vira "tudo ligado" por engano.

## O que o plano decide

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

## Limites e teste grátis (formato pronto; nada é aplicado ainda)

A ESP-022 v2, que o Relator está escrevendo, define planos vendidos (sem áreas avulsas), limites de uso por plano e um teste grátis de 7 dias, liberado à mão e com acesso parcial. O formato já está pronto para isso:

- **`limits` em cada plano:** chave → número. Um valor `null`, ou a chave ausente, quer dizer sem limite. Hoje **nada conta nem bloqueia**: os limites só aparecem em Configurações › Plano e módulos.
- **Estado da instalação:**
  - é `ativo`, ou `teste` quando `INSTALL_TRIAL_ENDS=AAAA-MM-DD` está definida e é uma data válida;
  - o acesso parcial do teste é o plano escolhido para ele (`INSTALL_PLAN`);
  - a data de fim aparece em Configurações;
  - **nada bloqueia no fim do teste** ainda. Cobrança, contagem e bloqueio ficam para a ESP-022.

## Catálogo (código)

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
  essencial: { label: "Essencial", modules: [], limits: { usuarios: 5, conexoes: 1 } },              // exemplo
  profissional: { label: "Profissional", modules: ["boletos"], limits: { usuarios: 20, conexoes: null } } // exemplo: conexões sem limite
};
```

## Onde aparece

- **Configurações › Plano e módulos** (só o administrador, só leitura): o plano da instalação e cada módulo, com o estado e a origem (`GET /install-plan`).
- **Configurações › Boletos dos alunos:** na chave da área, "Ligada (padrão do plano)" quando o estado vem do plano.
- **Menu lateral:**
  - Boletos aparece já no primeiro acesso quando a área está ligada (pelo plano ou salva), para quem tem acesso: o administrador, a coordenação, os aprovadores e o tutor (só os próprios alunos);
  - ao salvar a chave, o servidor manda o evento `billets` pelo socket a todos os conectados, e a tela de quem salvou dispara `billets:changed`;
  - o menu refaz a checagem (`/billets/area`) e o item aparece ou some sem recarregar.

## Ambiente por cliente (#303)

Ao criar o ambiente de um cliente, o provisionamento (#303, ainda em rascunho) deve passar `INSTALL_PLAN=<plano contratado>` no
ambiente do servidor do cliente e, num teste grátis, `INSTALL_TRIAL_ENDS=<data de fim>`. Sem a variável do plano, o cliente recebe o `completo`. Mudar o plano depois = trocar a variável e reiniciar o
servidor; os módulos que o administrador já salvou não mudam.
