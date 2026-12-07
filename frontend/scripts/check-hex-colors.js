/* eslint-disable */
// ESP-025: nenhuma cor solta (#hex) NOVA fora do tema. As cores moram em src/theme/palette.js e em src/styles/ui.css (variáveis); o resto
// usa as variáveis. O sistema já tinha cores soltas, então a conta é contra a base do PR: um arquivo falha quando tem MAIS #hex do que tinha
// na base (o main), ou quando é um arquivo novo com #hex. Tirar cores sempre pode. Não há lista para manter e o main pode andar à vontade.
//   node scripts/check-hex-colors.js [base]     base = ref do git (padrão: HEX_BASE ou origin/main)
// No CI (PR): o commit testado é o merge do PR no main daquele momento; a base é o primeiro pai dele (HEX_BASE=HEAD^1), não a ponta de hoje do main.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const SRC = path.resolve(__dirname, "../src");
// onde as cores PODEM morar, e o que não é tela (testes)
const ALLOWED = [/^theme\//, /^styles\/ui\.css$/, /^__tests__\//];
const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;
const count = (text) => (String(text).match(HEX) || []).length;

const git = (args, cwd) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
const base = process.argv.slice(2).find((a) => !a.startsWith("-")) || process.env.HEX_BASE || "origin/main";

let root;
try {
  root = git(["rev-parse", "--show-toplevel"], __dirname).trim();
  git(["rev-parse", "--verify", `${base}^{commit}`], root);
} catch (e) {
  // sem a base não há como comparar: no CI isso é erro (nunca passar sem olhar); na máquina de quem escreve, só avisa
  const msg = `Não achei a base "${base}" para comparar as cores (git fetch origin main).`;
  if (process.env.CI) { console.error(msg); process.exit(1); }
  console.warn(`${msg} Nada conferido.`);
  process.exit(0);
}

const srcRel = path.relative(root, SRC).split(path.sep).join("/");
// o que mudou em relação à base, mais o que ainda nem foi versionado
const changed = [...new Set([
  ...git(["diff", "--name-only", "--diff-filter=AM", base, "--", srcRel], root).split("\n"),
  ...git(["ls-files", "--others", "--exclude-standard", "--", srcRel], root).split("\n"),
])].filter((f) => /\.(js|css)$/.test(f));
const bad = [];
let added = 0;
for (const file of changed) {
  const rel = file.slice(srcRel.length + 1);
  if (ALLOWED.some((re) => re.test(rel))) continue;
  const now = fs.existsSync(path.join(root, file)) ? count(fs.readFileSync(path.join(root, file), "utf8")) : 0;
  let before = 0;
  try { before = count(git(["show", `${base}:${file}`], root)); } catch (e) { before = 0; }
  if (now > before) { bad.push(`${rel}: ${now} cor(es) #hex (a base tinha ${before}). Use uma variável do tema (var(--...)) ou theme/palette.js.`); added += now - before; }
}
if (bad.length) {
  console.error(bad.join("\n"));
  console.error(`${added} cor(es) solta(s) nova(s) em relação a ${base}.`);
  process.exit(1);
}
console.log(`Cores soltas: nenhuma nova em relação a ${base} (${changed.length} arquivo(s) de tela mudado(s) conferido(s)).`);
