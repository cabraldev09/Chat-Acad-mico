// Guard of the migrations: a new migration only adds columns and tables. Removing, renaming or changing a column, or dropping a table,
// breaks the copy of the API that is still running during a deploy (it still reads the old column) and loses data with no way back.
// Such a change goes in two steps (first the code stops using it, in a later version the migration removes it) and only with the
// marker comment `// migracao-destrutiva-aprovada` in the file. See docs/BANCO-DE-DADOS.md.
// Run: node scripts/check-migrations.js (exit 1 when a new migration breaks the rule).
const fs = require("fs");
const path = require("path");

// the last migration before this guard existed: the older ones are already applied in production and are not checked again
const BASELINE = "20270203000001";
const MARKER = "// migracao-destrutiva-aprovada";
const DESTRUCTIVE = ["removeColumn", "dropTable", "renameColumn", "changeColumn"];

const timestampOf = file => (String(file).match(/^(\d{14})/) || [])[1] || null;

// the text of the `up` of a migration: from "up" to "down" (or to the end when there is no down)
const upPart = text => {
  const start = text.search(/\bup\s*[:(]|\basync\s+up\b/);
  if (start < 0) return text;
  const rest = text.slice(start);
  const end = rest.search(/\bdown\s*[:(]|\basync\s+down\b/);
  return end < 0 ? rest : rest.slice(0, end);
};

// the destructive calls in the `up` of one migration, unless the file carries the marker
const destructiveCalls = text => {
  if (text.includes(MARKER)) return [];
  const up = upPart(text)
    // comments do not count (a comment may explain why nothing is removed)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
  return DESTRUCTIVE.filter(call => new RegExp(`\\b${call}\\s*\\(`).test(up));
};

// the problems of a set of migration files ({ name, text }): only the ones newer than the baseline
const checkMigrations = (files, baseline = BASELINE) =>
  files
    .filter(f => /\.(ts|js)$/.test(f.name) && timestampOf(f.name) && timestampOf(f.name) > baseline)
    .map(f => ({ file: f.name, calls: destructiveCalls(f.text) }))
    .filter(p => p.calls.length);

module.exports = { BASELINE, MARKER, DESTRUCTIVE, timestampOf, upPart, destructiveCalls, checkMigrations };

if (require.main === module) {
  const dir = path.join(__dirname, "../src/database/migrations");
  const files = fs.readdirSync(dir).map(name => ({ name, text: fs.readFileSync(path.join(dir, name), "utf8") }));
  const newer = files.filter(f => timestampOf(f.name) && timestampOf(f.name) > BASELINE).length;
  const problems = checkMigrations(files);
  if (problems.length) {
    problems.forEach(p => console.error(`ERRO: ${p.file} usa ${p.calls.join(", ")} no up. Migração nova só acrescenta colunas e tabelas; para remover ou mudar, faça em duas etapas e marque o arquivo com "${MARKER}" (docs/BANCO-DE-DADOS.md).`));
    process.exit(1);
  }
  console.log(`Migrações conferidas: ${newer} nova(s) depois de ${BASELINE}, nenhuma remove ou muda coluna ou tabela sem o marcador.`);
}
