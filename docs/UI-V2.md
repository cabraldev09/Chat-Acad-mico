# Telas novas (ESP-025): base visual e chave por tela

As telas remodeladas nascem **atrás de uma chave por empresa**, desligada por padrão. A tela de sempre continua no lugar e aparece idêntica com a
chave desligada. **Voltar atrás = desligar a chave** (sem publicar nada; vale depois de recarregar a tela e em até cerca de 1 minuto, veja "Quando a mudança chega"). Identidade visual própria (Catalina, Cerulean, Gorse); nada é copiado
de outro produto.

## As chaves
Escopo (decisão do dono, 06/12): ficam **intactos** o CRM (leads, funil, contatos), a proposta, a análise curricular e a análise acadêmica; o kanban do funil não entra. Entram o
menu, o atendimento (caixa), o painel, as conexões, as automações e as configurações. Cada tela ganha a sua chave **no PR dela**.

| Chave | Tela | PR |
|---|---|---|
| `ui_v2` | liga todas as telas novas de uma vez | 1 |
| `ui_v2_menu` | menu lateral agrupado e busca de tela | 2 |
| `ui_v2_caixa` | caixa de atendimento em 3 colunas | 4 |
| `ui_v2_dashboard` | painel de atendimento e de atividades (`/painel`, T03) | T03 |

**Como funciona.** Cada chave é uma configuração da empresa com o valor `"true"` ou `"false"`. Sem linha gravada, está **desligada**.
- **Quem altera:** só o administrador do sistema (`PUT /settings/:chave`, tela de Configurações). Coordenação e consultor recebem 403; sem login, 401. Qualquer valor que não seja exatamente `"true"` ou `"false"` dá 400 (`ERR_INVALID_SETTING`) e não grava.
- **Quem lê:** todo mundo, sem login, em `GET /company/public`, que devolve só `uiV2: { all, menu, caixa, dashboard }` em booleanos (nenhum outro dado de configuração).
  Essa resposta pode ficar até 1 minuto em cache e a empresa fica guardada no navegador: depois de ligar ou desligar, a mudança chega ao recarregar a página e em até cerca de 1 minuto.
- **No navegador:** `company.uiV2` e `useUiV2("caixa")` (`frontend/src/hooks/useUiV2.js`) devolvem `true` ou `false`. Sem o campo (servidor antigo ou erro de rede) tudo fica desligado.
- **Código:** `backend/src/helpers/UiFlags.ts` (as chaves, a validação e a leitura), `SettingController.ts` (só administrador) e `UpdateSettingService.ts` (valor).
- **Sem migração:** a primeira gravação cria a linha.

**Pré-visualização do dono:** só o perfil `admin`, só neste navegador, sem afetar a equipe. No console do navegador:
`localStorage.setItem("ui_v2_preview", "all")` (ou `"menu,caixa"`, ou `"off"`) e recarregue; para sair, `localStorage.removeItem("ui_v2_preview")`.
A pré-visualização vale por cima da chave da empresa. Os outros perfis a ignoram.

**Voltar atrás = desligar a chave** (uma chamada `PUT /settings/ui_v2_caixa` com `"false"`, ou o `localStorage` acima para só o seu navegador).

**Quando a mudança chega.** Não é instantâneo para quem está com o sistema aberto: `GET /company/public` responde com `Cache-Control: public, max-age=60` e o navegador guarda a empresa no `localStorage` (para mostrar a marca na hora).
Por isso ligar ou desligar uma chave vale **depois de recarregar a tela e em até cerca de 1 minuto**. Na dúvida (sem o campo, erro de rede) a tela de sempre aparece.

## Menu lateral novo (T01, PR 2, chave `ui_v2_menu`)
O menu de sempre já tinha grupos; o novo arruma o que faltava (roteiro `Shared/analise/especificacoes/telas/T01-menu-e-navegacao.md`):
- **Busca rápida de tela:** botão no alto do menu e atalho Ctrl+K (Cmd+K no Mac). Digitar filtra (sem acento, por nome, grupo e palavras do item), setas escolhem, Enter abre, Esc fecha.
  Só acha o que o menu mostra para a pessoa; o 403 da rota continua valendo. Com o menu recolhido vira um botão de ícone; no celular o alvo tem 44 px.
- **Grupos:** Atendimento, CRM, Cursos e alunos, Tutoria, Automação e IA (agora com Agendamentos e Campanhas), **Análises** (Estatísticas, Meu desempenho ou Minha tutoria) e **Administração** (Configurações). Grupo sem item não aparece.
- **Nada muda:** os itens de cada perfil, os nomes, as rotas e os contadores são os de sempre. Quem decide é `frontend/src/layout/menuModel.js` (dados); `MenuV2.js` e `MenuSearch.js` só desenham.
  `src/__tests__/menu-v2.test.js` compara, para 7 perfis, os itens do menu novo com os do menu de sempre. Com a chave desligada, o menu é o de sempre.
- CRM, propostas e as análises curricular e acadêmica ficam intactos (só o item é o mesmo, no mesmo lugar).

## Painel (T03, chave `ui_v2_dashboard`)
Roteiro `Shared/analise/especificacoes/telas/T03-dashboard.md`. Rota nova `/painel` e item **Painel** no alto de Análises (nos dois menus), só com a chave
ligada; desligada, a rota manda para a tela de sempre e nada muda (`/estatisticas`, `/meu-desempenho` e o Painel do CRM ficam como estão).
- **Abas:** Atendimento (iniciados, finalizados, em atendimento, aguardando; tempos de resposta, para iniciar e duração; por dia; mapa de calor
  hora x dia da semana com o pico escrito; por fila, atendente, conexão e canal; tabelas por fila e atendente; conversas em andamento agora) e
  Atividades (tarefas do CRM com data no período: total, em aberto, finalizadas, atrasadas, tempo para concluir; por dia, responsável e tipo).
- **Quem vê o quê** (decide o servidor, `services/PainelServices/Painel.ts`): administrador tudo e filtra por polo; coordenação os seus polos e o
  que é seu (outro polo = 403); consultor, tutor, acadêmico e relacionamento só o que é seu. Só conversas de clientes (sem grupo, histórico,
  equipe ou contato pessoal). Os tempos são em segundos; a resposta usa o horário de atendimento quando ele está configurado.
- **API:** `GET /painel/atendimento` e `GET /painel/atividades` (`range`, `from`, `to`, `poloId`); `GET /painel/exportar.csv` (`aba`) só do
  administrador, com números agregados (sem nome de contato) e registro no log.
- **Testes:** `frontend/src/__tests__/painel.test.js`, `backend/tests/channels/painel-scope.test.ts` e o caso "painel (T03)" de `analytics-e2e.js`
  (números contra o banco, mapa de calor, polo, perfis e planilha).

## Tokens (`frontend/src/styles/ui.css`, bloco "base visual v2")
- Tipografia: 5 tamanhos (`--fs-xs` 12, `--fs-sm` 14, `--fs-md` 16, `--fs-lg` 20, `--fs-xl` 28) e 2 pesos (400 e 600).
- Espaço em grade de 8 px (`--sp-1` 4, `--sp-2` 8, `--sp-3` 16, `--sp-4` 24, `--sp-5` 32); alvo de toque `--touch-min` 44 px; altura de campo e botão `--ctl-h` 40 px.
- Tons de estado com **tinta própria** (`--ink-won`, `--ink-warn`, `--ink-lost`, `--ink-info`, `--ink-muted`), com contraste AA (4,5:1) sobre a superfície e sobre o fundo suave do tom, nos dois temas.
  `src/__tests__/ui-tokens.test.js` confere isso. Estado nunca só pela cor: o chip `.v2-chip[data-tone]` leva texto ou ícone.
- Foco visível (`--focus-ring`) nas telas com a classe `v2-screen`.

## Regras para uma tela nova
Sem emojis; ícones só do `phosphor-shim.js` e sem repetir os do menu; carregando (esqueleto), vazio (texto e ação) e erro (tentar de novo); nada passa de 390 px; campo e botão lado a lado com a mesma altura;
perfis explícitos (403 no que não é permitido); textos em português.

## Cores soltas
`node scripts/check-hex-colors.js` (no CI, só em PR) compara com o main: um arquivo falha quando tem **mais** `#hex` do que tinha na base, ou quando é um arquivo novo com `#hex`. Tirar cores sempre pode.
As cores moram em `src/theme/palette.js` e `src/styles/ui.css`. Não há lista para manter, então o main pode andar e os PRs em curso não quebram por causa de cores que já estavam lá.
