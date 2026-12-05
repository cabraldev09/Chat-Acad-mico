# Capturas do sistema no site

O site (`/site`) mostra telas reais do sistema em **um lugar só**: a seção "Por dentro do sistema" (`#produto`,
`frontend/src/pages/Site/sections/Gallery.js`). As faixas de cada área (atendimento, canais, proposta, alunos, gestão) usam
desenhos feitos em código, que não envelhecem quando o sistema muda.

## Onde ficam

- A lista das telas: `frontend/src/assets/site/screens.js` (título da aba, legenda, arquivo e texto alternativo).
- Os arquivos: `frontend/src/assets/site/*.webp`.

## Como trocar uma tela depois de mudar o sistema

1. Use uma instalação de teste com **dados de exemplo** (nenhum nome, CPF ou telefone real de aluno ou lead).
2. Abra a tela no navegador em 1440 x 900, tema claro, e tire a captura da área útil, sem a barra do navegador.
3. Salve em WebP com qualidade perto de 80 e largura de 1600 px (por exemplo `cwebp -q 80 -resize 1600 0 tela.png -o crm.webp`).
4. Substitua o arquivo com o mesmo nome em `frontend/src/assets/site/`. Se a tela for nova, acrescente uma linha em `screens.js`.
5. Confira a legenda e o texto alternativo: dizem o que a tela mostra, e "Dados de exemplo" quando houver valores.
6. Rode `npx vitest run src/__tests__/site-landing.test.js` e `npx vite build` (pasta `frontend`).

## Regra

Nenhuma captura de tela fora de `screens.js`. O teste "cada assunto aparece na sua faixa, uma vez" falha se uma imagem `.webp`
do sistema aparecer fora de `#produto`.
