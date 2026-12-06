/* eslint-disable */
// ESP-025: nenhuma cor solta (#hex) nova fora do tema. As cores moram em src/theme/palette.js e em src/styles/ui.css (variáveis); o resto
// usa as variáveis. Como o sistema já tinha cores soltas, o que existe hoje fica numa linha de base (scripts/hex-baseline.json, uma
// contagem por arquivo) e a conta só pode DESCER: arquivo que passa da contagem, ou arquivo novo com #hex, falha.
//   node scripts/check-hex-colors.js            confere
//   node scripts/check-hex-colors.js --update   regrava a linha de base (só depois de TIRAR cores; nunca para esconder cores novas)
const fs = require("fs");
const path = require("path");

const SRC = path.resolve(__dirname, "../src");
const BASE = path.resolve(__dirname, "hex-baseline.json");
// onde as cores PODEM morar, e o que não é tela (testes)
const ALLOWED = [/^theme\//, /^styles\/ui\.css$/, /^__tests__\//];
const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;

const walk = (dir, out = []) => {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, out);
    else if (/\.(js|css)$/.test(name)) out.push(full);
  }
  return out;
};

const counts = {};
for (const file of walk(SRC)) {
  const rel = path.relative(SRC, file).split(path.sep).join("/");
  if (ALLOWED.some((re) => re.test(rel))) continue;
  const n = (fs.readFileSync(file, "utf8").match(HEX) || []).length;
  if (n) counts[rel] = n;
}

if (process.argv.includes("--update")) {
  const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(BASE, `${JSON.stringify(sorted, null, 1)}\n`);
  console.log(`Linha de base gravada: ${Object.keys(sorted).length} arquivos, ${Object.values(sorted).reduce((a, b) => a + b, 0)} cores soltas.`);
  process.exit(0);
}

const base = JSON.parse(fs.readFileSync(BASE, "utf8"));
const bad = [];
for (const [file, n] of Object.entries(counts)) {
  const allowed = base[file] || 0;
  if (n > allowed) bad.push(`${file}: ${n} cor(es) #hex (a linha de base permite ${allowed}). Use uma variável do tema (var(--...)) ou theme/palette.js.`);
}
if (bad.length) {
  console.error(bad.join("\n"));
  process.exit(1);
}
const total = Object.values(counts).reduce((a, b) => a + b, 0);
const was = Object.values(base).reduce((a, b) => a + b, 0);
console.log(`Cores soltas: ${total} (linha de base ${was}); nenhuma nova.${total < was ? " Dá para baixar a linha de base com --update." : ""}`);
