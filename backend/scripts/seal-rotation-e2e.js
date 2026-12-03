#!/usr/bin/env node
// Rotation of the seal key (scripts/rotate-seal-key.js) on a real Postgres: a throw-away database is migrated, filled with values sealed with the
// key of the JWT_SECRET, and the script is run (dry run, real, and again). Needs `npm run build` first.
//   PGUSER=postgres PGHOST=localhost node scripts/seal-rotation-e2e.js
// Nothing here is a real key: the values are made up for the test and never printed.
const { execFileSync, spawnSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const PGBIN = process.env.PG_BIN || "/usr/lib/postgresql/16/bin";
const PGUSER = process.env.PGUSER || "postgres";
const DB = `seal_rotation_${process.pid}_${crypto.randomBytes(3).toString("hex")}`;
const psql = (db, q) => execFileSync(`${PGBIN}/psql`, ["-X", "-v", "ON_ERROR_STOP=1", "-U", PGUSER, "-h", process.env.PGHOST || "localhost", "-d", db, "-At", "-c", q]).toString().trim();
const FICHAS = fs.mkdtempSync(path.join(os.tmpdir(), "seal-fichas-"));

const OLD_JWT = "jwt-secret-de-teste-do-e2e-0000000000000000";
const NEW_KEY = crypto.randomBytes(32).toString("hex");
const CPF = "52998224725";
const ENV = {
  ...process.env, DATABASE_URL: "", DATABASE_URL_POOL: "", DB_SSL: "false", NODE_ENV: "test", DB_NAME: DB, DB_HOST: process.env.PGHOST || "localhost", DB_USER: PGUSER,
  DB_PASS: process.env.PGPASSWORD || "", DB_PORT: "5432", DB_DIALECT: "postgres", JWT_SECRET: OLD_JWT, JWT_REFRESH_SECRET: "e2e-r", LOG_LEVEL: "error", FICHA_DIR: FICHAS
};
delete ENV.SEAL_KEY;
delete ENV.SEAL_KEY_NEW;

let failures = 0;
const check = (cond, msg) => { if (!cond) { failures += 1; console.error(`FALHOU: ${msg}`); } else console.log(`ok: ${msg}`); };
const run = (args, extraEnv) => spawnSync("node", ["scripts/rotate-seal-key.js", ...args], { cwd: ROOT, env: { ...ENV, ...extraEnv }, encoding: "utf8" });

(async () => {
  try {
    psql("postgres", `CREATE DATABASE ${DB}`);
    execFileSync("npx", ["sequelize", "db:migrate"], { cwd: ROOT, env: ENV, stdio: "ignore" });

    // everything below is made with the code of the server and the key of the JWT_SECRET (no SEAL_KEY yet)
    Object.assign(process.env, ENV);
    const S = require("../dist/helpers/Secrets");
    const { cpfLookup } = require("../dist/helpers/Cpf");
    const q = (s) => s.replace(/'/g, "''");
    const sealedKey = S.sealSecret("sk-ant-chave-falsa-1");
    psql(DB, `INSERT INTO "Settings" (key, value, "createdAt", "updatedAt") VALUES ('ai_anthropic_key', '${sealedKey}', now(), now()), ('mail_pass', '${S.sealSecret("senha-falsa")}', now(), now()), ('business_hours', '{}', now(), now())`);
    psql(DB, `INSERT INTO "AiAgents" (name, model, "apiKey", "createdAt", "updatedAt") VALUES ('Agente', 'm', '${S.sealSecret("sk-agente-falso")}', now(), now())`);
    const cfg = JSON.stringify({ phoneNumberId: "1", accessToken: S.sealSecret("EAA-falso"), appSecret: S.sealSecret("segredo-falso") });
    psql(DB, `INSERT INTO "Whatsapps" (name, channel, config, "createdAt", "updatedAt") VALUES ('Oficial', 'whatsapp_cloud', '${q(cfg)}', now(), now())`);
    psql(DB, `INSERT INTO "LeadStages" (name, color, "createdAt", "updatedAt") SELECT 'Novo', '#000', now(), now() WHERE NOT EXISTS (SELECT 1 FROM "LeadStages")`);
    psql(DB, `INSERT INTO "Leads" (name, "stageId", cpf, "cpfHash", "createdAt", "updatedAt") VALUES ('Lead de teste', (SELECT id FROM "LeadStages" LIMIT 1), '${S.sealSecret(CPF)}', '${cpfLookup(CPF)}', now(), now())`);
    psql(DB, `INSERT INTO "Proposals" (token, "grossFee", "firstMonthly", "bolsaPct", params, "recipientCpf", "recipientCpfHash", "createdAt", "updatedAt") VALUES ('t1', 1, 1, 1, '{}', '${S.sealSecret(CPF)}', '${cpfLookup(CPF)}', now(), now())`);
    const leadId = psql(DB, `SELECT id FROM "Leads" LIMIT 1`);
    psql(DB, `INSERT INTO "EnrollmentForms" ("leadId", token, data, "createdAt", "updatedAt") VALUES (${leadId}, 'tok', '${S.sealSecret('{"nome":"x"}')}', now(), now())`);
    const photo = `${"b".repeat(36)}.bin`;
    fs.writeFileSync(path.join(FICHAS, photo), S.sealBytes(Buffer.from("foto-falsa")));
    const before = psql(DB, `SELECT md5(string_agg(x, '|' ORDER BY x)) FROM (SELECT value AS x FROM "Settings" UNION ALL SELECT "apiKey" FROM "AiAgents" UNION ALL SELECT config FROM "Whatsapps" UNION ALL SELECT cpf || "cpfHash" FROM "Leads" UNION ALL SELECT "recipientCpf" || "recipientCpfHash" FROM "Proposals" UNION ALL SELECT data FROM "EnrollmentForms") t`);
    const photoBefore = fs.readFileSync(path.join(FICHAS, photo)).toString("hex");

    // the key never goes by argument; no key, no run
    check(run(["--dry-run"], {}).status === 1, "sem SEAL_KEY_NEW o script recusa");
    check(run([NEW_KEY], { SEAL_KEY_NEW: NEW_KEY }).status === 1, "chave por argumento é recusada");

    const dry = run(["--dry-run"], { SEAL_KEY_NEW: NEW_KEY });
    check(dry.status === 0 && /seriam trocados/.test(dry.stdout), "dry-run termina bem e só conta");
    check(psql(DB, `SELECT md5(string_agg(x, '|' ORDER BY x)) FROM (SELECT value AS x FROM "Settings" UNION ALL SELECT "apiKey" FROM "AiAgents" UNION ALL SELECT config FROM "Whatsapps" UNION ALL SELECT cpf || "cpfHash" FROM "Leads" UNION ALL SELECT "recipientCpf" || "recipientCpfHash" FROM "Proposals" UNION ALL SELECT data FROM "EnrollmentForms") t`) === before, "dry-run não alterou nada no banco");
    check(fs.readFileSync(path.join(FICHAS, photo)).toString("hex") === photoBefore, "dry-run não alterou as fotos");

    const real = run([], { SEAL_KEY_NEW: NEW_KEY });
    check(real.status === 0, "rotação termina bem");
    const out = `${real.stdout}${real.stderr}${dry.stdout}${dry.stderr}`;
    check(!out.includes(NEW_KEY) && !out.includes(OLD_JWT) && !out.includes(CPF) && !/sk-ant|EAA-|senha-falsa/.test(out), "a saída não traz chave, CPF nem valor");

    // read back as the server will: SEAL_KEY set, the old key still the fallback
    process.env.SEAL_KEY = NEW_KEY;
    const open = (table, col, where = "true") => S.openWith(NEW_KEY, psql(DB, `SELECT "${col}" FROM "${table}" WHERE ${where} LIMIT 1`));
    check(open("Settings", "value", `key='ai_anthropic_key'`) === "sk-ant-chave-falsa-1", "chave de IA aberta com a chave nova");
    check(open("Settings", "value", `key='mail_pass'`) === "senha-falsa", "senha de e-mail aberta com a chave nova");
    check(open("AiAgents", "apiKey") === "sk-agente-falso", "chave do agente aberta com a chave nova");
    check(S.openWith(NEW_KEY, JSON.parse(psql(DB, `SELECT config FROM "Whatsapps" LIMIT 1`)).accessToken) === "EAA-falso", "token da conexão aberto com a chave nova");
    check(open("Leads", "cpf") === CPF && open("Proposals", "recipientCpf") === CPF, "CPF de leads e propostas aberto com a chave nova");
    const { cpfLookup: lookupNew } = require("../dist/helpers/Cpf");
    check(psql(DB, `SELECT "cpfHash" FROM "Leads" LIMIT 1`) === lookupNew(CPF) && psql(DB, `SELECT "recipientCpfHash" FROM "Proposals" LIMIT 1`) === lookupNew(CPF), "hashes de busca recalculados com a chave nova");
    check(S.lookupHashes(CPF).length === 2 && S.lookupHashes(CPF)[0] === lookupNew(CPF), "a busca ainda aceita o hash antigo e o novo");
    check(open("EnrollmentForms", "data") === '{"nome":"x"}', "dados da ficha abertos com a chave nova");
    check(S.openBytes(fs.readFileSync(path.join(FICHAS, photo))).toString() === "foto-falsa" && S.openBytesWith(OLD_JWT, fs.readFileSync(path.join(FICHAS, photo))) === null, "foto da ficha selada com a chave nova");
    check(fs.readdirSync(FICHAS).length === 1, "nenhum arquivo temporário ficou");
    check(S.openSecret(psql(DB, `SELECT value FROM "Settings" WHERE key='ai_anthropic_key'`)) === "sk-ant-chave-falsa-1", "o servidor com SEAL_KEY lê o valor");

    // again: nothing more to do (idempotent), and the SEAL_KEY now in the environment is accepted as the key in use
    const afterOnce = psql(DB, `SELECT md5(string_agg(x, '|' ORDER BY x)) FROM (SELECT value AS x FROM "Settings" UNION ALL SELECT "apiKey" FROM "AiAgents" UNION ALL SELECT config FROM "Whatsapps" UNION ALL SELECT cpf || "cpfHash" FROM "Leads" UNION ALL SELECT data FROM "EnrollmentForms") t`);
    const again = run([], { SEAL_KEY_NEW: NEW_KEY, SEAL_KEY: NEW_KEY });
    check(again.status === 0 && / 0 trocados/.test(again.stdout), "segunda rodada não troca nada");
    check(psql(DB, `SELECT md5(string_agg(x, '|' ORDER BY x)) FROM (SELECT value AS x FROM "Settings" UNION ALL SELECT "apiKey" FROM "AiAgents" UNION ALL SELECT config FROM "Whatsapps" UNION ALL SELECT cpf || "cpfHash" FROM "Leads" UNION ALL SELECT data FROM "EnrollmentForms") t`) === afterOnce, "segunda rodada não mudou o banco");

    // a value that no key opens is left as it is and reported (exit 2), the rest still moves
    psql(DB, `INSERT INTO "Settings" (key, value, "createdAt", "updatedAt") VALUES ('meta_capi_token', 'enc:v1:AAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAA==:AAAA', now(), now())`);
    const lost = run([], { SEAL_KEY_NEW: NEW_KEY });
    check(lost.status === 2 && /nenhuma chave/.test(lost.stdout), "valor que nenhuma chave abre: avisa, sai com 2 e não o apaga");
    check(psql(DB, `SELECT count(*) FROM "Settings" WHERE key='meta_capi_token' AND value LIKE 'enc:v1:AAAA%'`) === "1", "o valor ilegível continua como estava");

    // the check of the server (by sample) sees it too
    // the models are only started by loading the database module (it used to be loaded by some other import; do not depend on that)
    const database = require("../dist/database").default;
    const { sealSummary } = require("../dist/services/SystemServices/SealCheck");
    const sum = await sealSummary();
    check(sum.ownKey && sum.unreadable === 1, "a conferência do servidor aponta 1 segredo que não abre");
    await database.close();
  } catch (err) {
    failures += 1;
    console.error(`FALHOU: ${(err && err.message) || err}`);
  } finally {
    try { psql("postgres", `DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`); } catch (e) { /* ignore */ }
    fs.rmSync(FICHAS, { recursive: true, force: true });
  }
  console.log(failures ? `${failures} verificação(ões) falharam` : "rotação da SEAL_KEY: tudo certo");
  process.exit(failures ? 1 : 0);
})();
