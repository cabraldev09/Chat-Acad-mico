# Origem das skills copiadas

Copiadas sem alteração (sem pasta `tests/`) em 2026-11-26. Não entram no `skills-lock.json`
porque o formato do `computedHash` dele não é documentado; ao atualizar, compare com a origem.

| Skill | Origem | Licença |
|---|---|---|
| systematic-debugging, test-driven-development, verification-before-completion, requesting-code-review, receiving-code-review | github.com/obra/superpowers, pasta `skills/` (commit 22f0b463) | MIT, arquivo `LICENSE` em cada pasta |
| replica-recon, replica-architect, replica-design, replica-build, replica-test, replica-diff | github.com/Jakeschincariol/replica-skill (commit 77c9436f), copiadas em 2026-12-06; ficaram de fora brand, backend, deploy, entrepreneur e launch | MIT, `LICENSE` em cada pasta |
| webapp-testing, frontend-design | github.com/anthropics/skills, pasta `skills/` (commit e4bb5d96) | Apache 2.0, `LICENSE.txt` em cada pasta |

Já existentes no repositório: `karpathy-guidelines`, `web-design-guidelines` (ver `skills-lock.json`).
Os scripts de `webapp-testing` e `systematic-debugging` rodam só localmente (sem chamar APIs externas).

As `replica-*` são de sala limpa: remodelam a organização e o fluxo de uma tela a partir de prints e da documentação pública, sem copiar código, textos, imagens, fontes ou marca do outro produto. Os scripts (`contrast.py`, `imgdiff.py`, `parity.py`) usam só a biblioteca padrão do Python e não acessam a rede. A pasta de trabalho `replica/` (prints de referência, mapa, comparações) fica fora do repositório (`.gitignore`): os prints podem ter dados de contas reais.

Avaliadas e não instaladas (06/12): `clone-ui` (santowilem/skills), que baixa imagens, fontes e textos do site de origem e pede regras amplas de permissão na configuração global; `clone-app-pat-pro` (per-simmons), sem licença e que copia as fontes e imagens reais; `REA_Skill` (smartworldarafath), que altera a configuração global do agente e traz uma skill para driblar recusas de segurança.
