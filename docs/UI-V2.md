# Telas novas (ESP-025): base visual e chave por tela

As telas remodeladas nascem **atrás de uma chave por empresa**, desligada por padrão. A tela de sempre continua no lugar e aparece idêntica com a
chave desligada. **Voltar atrás = desligar a chave** (sem publicar nada). Identidade visual própria (Catalina, Cerulean, Gorse); nada é copiado
de outro produto.

## As chaves
| Chave | Tela | PR |
|---|---|---|
| `ui_v2` | liga todas as telas novas de uma vez | 1 |
| `ui_v2_menu` | menu lateral agrupado e busca de tela | 2 |
| `ui_v2_funil` | funil kanban novo | 3 |
| `ui_v2_caixa` | caixa de atendimento em 3 colunas | 4 |

No navegador, as chaves chegam em `company.uiV2` (resposta pública da empresa, `GET /company/public`, só booleanos):
`{ "all": false, "menu": false, "funil": false, "caixa": false }`. **Sem esse campo (servidor antigo ou erro de rede) tudo fica desligado.**
Só o valor `true` liga. No código: `useUiV2("funil")` (`frontend/src/hooks/useUiV2.js`) devolve `true` ou `false`.

**Pré-visualização do dono:** só o perfil `admin`, só neste navegador, sem afetar a equipe. No console do navegador:
`localStorage.setItem("ui_v2_preview", "all")` (ou `"menu,funil"`, ou `"off"`) e recarregue; para sair, `localStorage.removeItem("ui_v2_preview")`.
A pré-visualização vale por cima da chave da empresa. Os outros perfis a ignoram.

**Falta no servidor (backend, fora do PR 1):** guardar as chaves (`ui_v2`, `ui_v2_menu`, `ui_v2_funil`, `ui_v2_caixa`, valores `"true"` ou `"false"`) como
configurações criáveis, e devolver `uiV2` em `/company/public`. Até lá o gancho lê tudo como desligado.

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
`node scripts/check-hex-colors.js` falha quando um arquivo passa da contagem de `#hex` da linha de base (`scripts/hex-baseline.json`) ou quando um arquivo novo traz `#hex`.
As cores moram em `src/theme/palette.js` e `src/styles/ui.css`. A linha de base só desce.
