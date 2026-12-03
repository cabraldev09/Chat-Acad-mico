#!/usr/bin/env node
// Troca da chave que sela os segredos (SEAL_KEY). Lê tudo que está selado (chaves salvas em Configurações, chaves dos agentes de IA, credenciais
// das conexões, CPF de leads e propostas, dados e fotos das fichas), abre com a chave que já vale e sela de novo com a nova, recalculando o
// hash de busca do CPF. Roda numa transação só no banco (tudo ou nada); as fotos das fichas são trocadas depois, uma a uma (pode rodar de novo).
//
//   SEAL_KEY_NEW=<chave nova> node scripts/rotate-seal-key.js --dry-run     (só conta, não grava nada)
//   SEAL_KEY_NEW=<chave nova> node scripts/rotate-seal-key.js
//
// A chave nova vem SÓ da variável de ambiente SEAL_KEY_NEW (nunca por argumento, nunca é impressa). As chaves antigas são as que o servidor já usa:
// a SEAL_KEY atual (se houver) e a derivada do JWT_SECRET. Pare a API antes (docs/MIGRACAO.md): um servidor ligado continuaria gravando com a chave antiga.
// Imprime só contagens: nenhum valor, nome, CPF ou chave.
// Saída: 0 tudo certo; 2 terminou, mas há valores que nenhuma chave abre (ficam como estão); 1 erro (nada foi gravado no banco).
require("reflect-metadata");
const path = require("path");

const dryRun = process.argv.includes("--dry-run");
const extra = process.argv.slice(2).filter(a => a !== "--dry-run");
if (extra.length) {
  // a key given as an argument would stay in the shell history and in the process list: refused, and not echoed
  console.error("Argumento não aceito. A chave nova vai só pela variável de ambiente SEAL_KEY_NEW. Uso: SEAL_KEY_NEW=... node scripts/rotate-seal-key.js [--dry-run]");
  process.exit(1);
}

const newSecret = (process.env.SEAL_KEY_NEW || "").trim();
if (!newSecret) {
  console.error("Falta a variável SEAL_KEY_NEW (a chave nova). Gere uma com: openssl rand -hex 32");
  process.exit(1);
}
if (newSecret.length < 32) {
  console.error("A chave nova é curta demais: use pelo menos 32 caracteres (openssl rand -hex 32).");
  process.exit(1);
}

let committed = false;
(async () => {
  const db = require("../dist/database").default;
  const { QueryTypes } = require("sequelize");
  const auth = require("../dist/config/auth").default;
  const { rotateDatabase, rotateFiles } = require("../dist/services/SystemServices/SealRotation");

  // the keys that open what is stored today: the SEAL_KEY in use (if any) and the one of the JWT_SECRET
  const olds = [...new Set([(process.env.SEAL_KEY || "").trim(), auth.secret].filter(Boolean))].filter(s => s !== newSecret);
  const dir = process.env.FICHA_DIR || path.join(path.dirname(require("../dist/config/paths").PUBLIC_DIR), "fichas");

  const line = (r) => `  ${r.label}: ${r.skipped ? "tabela ausente, pulada" : `${r.total} selados, ${r.moved} ${dryRun ? "seriam trocados" : "trocados"}, ${r.already} já na chave nova${r.hashes ? `, ${r.hashes} hashes de CPF ${dryRun ? "seriam recalculados" : "recalculados"}` : ""}${r.lost ? `, ${r.lost} que nenhuma chave abre` : ""}`}`;
  try {
    console.log(dryRun ? "Conferência (nada será gravado):" : "Trocando a chave de proteção:");
    const report = await db.transaction(async (t) => {
      const sql = {
        select: (q) => db.query(q, { type: QueryTypes.SELECT, transaction: t }),
        update: (q, replacements) => db.query(q, { replacements, transaction: t })
      };
      return rotateDatabase(sql, newSecret, olds, dryRun);
    });
    committed = !dryRun;
    report.forEach(r => console.log(line(r)));
    const files = rotateFiles(dir, newSecret, olds, dryRun);
    console.log(`  fotos das fichas: ${files.total} arquivos, ${files.moved} ${dryRun ? "seriam trocados" : "trocados"}, ${files.already} já na chave nova${files.lost ? `, ${files.lost} que nenhuma chave abre` : ""}`);
    const lost = report.reduce((n, r) => n + r.lost, 0) + files.lost;
    if (lost) console.log(`Atenção: ${lost} valores não abrem com nenhuma chave conhecida e ficaram como estavam (a chave que os selou se perdeu).`);
    if (dryRun) console.log("Só conferência: nada foi alterado.");
    else console.log("Pronto. Agora ponha SEAL_KEY=<a chave nova> no .env do servidor e suba a API de novo. Guarde a chave num cofre de senhas.");
    process.exitCode = lost ? 2 : 0;
  } finally {
    await db.close();
  }
})().catch(err => {
  // only the code: a database message may quote a row
  console.error(`Falhou (${(err && (err.code || err.name)) || "erro"}). ${committed ? "O banco já foi trocado; rode de novo para terminar as fotos (o script pode rodar quantas vezes precisar)." : "O banco não foi alterado por esta execução."}`);
  process.exit(1);
});
