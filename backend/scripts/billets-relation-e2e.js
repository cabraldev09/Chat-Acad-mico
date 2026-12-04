/* eslint-disable */
// The relations of the SIAA (WACDREL19) end to end, the way the screen does it (ESP-021 2A/2B; contract: Shared/tecnologia/contrato_importacao_boletos.md):
// the READER OF THE SCREEN (frontend/src/pages/Billets/siaaRelacao.js) reads the fictitious spreadsheets of the QA
// (frontend/src/__tests__/fixtures/siaa/polos_cliente) and the real backend, on a throw-away database, receives only the JSON.
// A client with 8 polos (+1 without SIAA code) marks 3: only those 3 import; a polo of another client, the same polo twice, another semester and
// a polo not marked import nothing. The CPF never reaches the server.
// Usage (folder backend, after `npm run build`, with the frontend installed): node scripts/billets-relation-e2e.js
const { spawn, execFileSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { pathToFileURL } = require("url");
const axios = require("axios");

const ROOT = path.resolve(__dirname, "..");
const FIX = path.resolve(ROOT, "../frontend/src/__tests__/fixtures/siaa/polos_cliente");
const READER = path.resolve(ROOT, "../frontend/src/pages/Billets/siaaRelacao.js");
const PGBIN = process.env.PG_BIN || path.dirname(execFileSync("which", ["psql"]).toString().trim());
const PGUSER = process.env.PGUSER || os.userInfo().username;
const psql = (db, q) => execFileSync(`${PGBIN}/psql`, ["-X", "-U", PGUSER, "-d", db, "-At", "-c", q]).toString().trim();
const DB = `chat_billrel_${process.pid}_${crypto.randomBytes(4).toString("hex")}`;
const [PORT] = require("./e2e-ports").freePorts(1);
const API = `http://localhost:${PORT}`;
const BILLETS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "boletos-rel-e2e-"));

const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 12000, label = "condition") => {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { if (await fn()) return true; } catch (e) {} await sleep(200); }
  throw new Error(`timeout waiting for ${label}`);
};
const assert = (c, m) => { if (!c) throw new Error(m || "assertion failed"); };
const results = [];
const test = async (name, fn) => {
  try { await fn(); results.push([true, name]); console.log(`  ✓ ${name}`); }
  catch (e) { results.push([false, `${name} -> ${e.message}`]); console.log(`  ✗ ${name}\n      ${e.message}`); }
};
const http = axios.create({ baseURL: API, validateStatus: () => true });
const as = t => ({ headers: { Authorization: `Bearer ${t}` } });
const show = r => `${r.status} ${JSON.stringify(r.data).slice(0, 300)}`;
const M8 = "2026-11";
const M_REP = "2026-12";

const env = {
  ...process.env, DATABASE_URL: "", DATABASE_URL_POOL: "", DB_SSL: "false", NODE_ENV: "test", DB_NAME: DB, DB_HOST: "localhost", DB_USER: PGUSER, DB_PASS: process.env.PGPASSWORD || "", DB_PORT: "5432", DB_DIALECT: "postgres",
  PORT: String(PORT), PROXY_PORT: String(PORT), BACKEND_URL: "http://localhost", PUBLIC_URL: API, FRONTEND_URL: "http://localhost:3000",
  JWT_SECRET: "e2e", JWT_REFRESH_SECRET: "e2e-r", LOGIN_RATE_MAX: "1000", SKIP_WHATSAPP_SESSIONS: "1", SKIP_DEFAULT_DATA: "1", LOG_LEVEL: "warn", SETTINGS_CACHE_MS: "0",
  BILLETS_DIR
};

let backend;
(async () => {
  const cleanup = () => {
    if (backend) backend.kill();
    try { psql("postgres", `DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`); } catch (e) {}
    try { fs.rmSync(BILLETS_DIR, { recursive: true, force: true }); } catch (e) {}
  };
  try {
    // the reader of the screen, as it is (ES module of the frontend; it uses the xlsx of the frontend)
    const reader = await import(pathToFileURL(READER).href);
    const readFile = rel => reader.readRelacao(new Uint8Array(fs.readFileSync(path.join(FIX, rel))), { fileName: path.basename(rel) });
    // every CPF of the fixtures (fictitious, invalid check digit), to make sure none reaches the server
    const XLSX = await import(pathToFileURL(path.resolve(ROOT, "../frontend/node_modules/xlsx/xlsx.mjs")).href);
    const cpfs = new Set();
    const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
      const p = path.join(d, e.name);
      if (e.isDirectory()) return walk(p);
      if (!/\.xls[xm]?$/.test(e.name)) return;
      const ws = XLSX.read(fs.readFileSync(p), { type: "buffer" });
      const rows = XLSX.utils.sheet_to_json(ws.Sheets[ws.SheetNames[0]], { header: 1, raw: true, defval: "" });
      const h = rows.findIndex(r => r.includes("CPF"));
      if (h >= 0) rows.slice(h + 1).forEach(r => { const v = reader.digitsOf(r[rows[h].indexOf("CPF")]); if (v.length >= 9) { cpfs.add(v); cpfs.add(v.padStart(11, "0")); } });
    });
    walk(FIX);
    assert(cpfs.size > 10, `few CPFs in the fixtures: ${cpfs.size}`);
    const sent = [];
    const post = (url, body, tok) => { sent.push(JSON.stringify(body)); return http.post(url, body, as(tok)); };

    psql("postgres", `CREATE DATABASE ${DB}`);
    execFileSync("npx", ["sequelize", "db:migrate"], { cwd: ROOT, env, stdio: "ignore" });
    execFileSync("npx", ["sequelize", "db:seed:all"], { cwd: ROOT, env, stdio: "ignore" });
    backend = spawn("node", ["dist/server.js"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    let log = "";
    backend.stdout.on("data", d => (log += d));
    backend.stderr.on("data", d => (log += d));
    global.__backendLog = () => log;
    await waitFor(async () => (await axios.post(`${API}/auth/login`, { email: "admin@whaticket.com", password: "admin" }, { validateStatus: () => true })).status === 200, 30000, "backend up");
    const admin = (await http.post("/auth/login", { email: "admin@whaticket.com", password: "admin" })).data.token;
    assert((await http.put("/billet-settings", { switches: { billets_enabled: true } }, as(admin))).status === 200, "billets on");

    // the client of 8 polos (+1 without SIAA code), from the register of the QA
    const register = fs.readFileSync(path.join(FIX, "cliente_8_polos/cadastro_polos.csv"), "utf8").trim().split(/\r?\n/).slice(1).map(l => l.split(";"));
    const polo = {};
    for (const [, name, code] of register) {
      const id = Number(psql(DB, `INSERT INTO "Polos" (name, active, "createdAt", "updatedAt") VALUES ('${name}', true, NOW(), NOW()) RETURNING id`).split("\n")[0]);
      polo[code || "sem"] = id;
    }
    const codes = Object.fromEntries(register.filter(([, , c]) => c).map(([, , c]) => [polo[c], c]));
    let r = await http.put("/billet-settings/polo-codes", { codes }, as(admin));
    assert(r.status === 200, `polo codes: ${show(r)}`);
    const students = () => Number(psql(DB, `SELECT COUNT(*) FROM "Students"`));
    const files8 = fs.readdirSync(path.join(FIX, "cliente_8_polos")).filter(f => f.endsWith(".xlsx")).sort().map(f => `cliente_8_polos/${f}`);
    assert(files8.length === 8, `fixtures of the 8 polos: ${files8.length}`);

    console.log("\nCliente com 8 polos: só os marcados importam");
    await test("o mês lista os 9 polos com o código; o polo sem código não pode ser marcado; nada vem marcado", async () => {
      r = await http.get(`/billets/months/${M8}/polos`, as(admin));
      assert(r.status === 200 && r.data.term === "2026/2" && r.data.polos.length === 9, `polos: ${show(r)}`);
      assert(r.data.polos.every(p => p.selected === false), "a polo came marked");
      assert(r.data.polos.find(p => p.id === polo.sem).siaaCode === "", "the polo without code has a code");
      r = await http.put(`/billets/months/${M8}/selection`, { poloIds: [polo["1893"], polo.sem] }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_SELECT_NO_SIAA_CODE", `marking the polo without code: ${show(r)}`);
      assert((await http.get(`/billets/months/${M8}/polos`, as(admin))).data.polos.every(p => !p.selected), "something was marked with the refused list");
    });

    await test("8 planilhas de uma vez, 3 polos marcados (1893, 2042, 8809): só os 3 vão ao servidor e só os alunos deles entram", async () => {
      r = await http.put(`/billets/months/${M8}/selection`, { poloIds: [polo["1893"], polo["2042"], polo["8809"]] }, as(admin));
      assert(r.status === 200, `marks: ${show(r)}`);
      const month = (await http.get(`/billets/months/${M8}/polos`, as(admin))).data;
      const files = await Promise.all(files8.map(readFile));
      assert(files.every(f => f.ok), "a fixture was not read");
      const plan = reader.planImport({ files, polos: month.polos, selectedPoloIds: month.polos.filter(p => p.selected).map(p => p.id), term: month.term });
      assert(JSON.stringify(plan.uploads.map(u => u.poloId).sort()) === JSON.stringify([polo["1893"], polo["2042"], polo["8809"]].sort()), `uploads: ${plan.uploads.map(u => u.poloId)}`);
      assert(plan.notices.filter(n => n.code === "polo_not_selected").length === 5, `notices: ${plan.notices.map(n => n.code)}`);
      const before = students();
      for (const u of plan.uploads) {
        r = await post(`/billets/cycles/${M8}/${u.poloId}/statuses`, u.body, admin);
        assert(r.status === 200 && r.data.read === 3 && r.data.active === 2 && !r.data.errors.length, `import of polo ${u.poloId}: ${show(r)}`);
      }
      assert(students() === before + 9, `students: ${students() - before} new`);
      // only RGMs of the 3 marked polos (9101NN, 9104NN, 9108NN)
      const rgms = psql(DB, `SELECT string_agg(rgm, ',' ORDER BY rgm) FROM "Students"`).split(",");
      assert(rgms.every(x => /^910[148]\d\d$/.test(x)), `RGMs of polos not marked: ${rgms.filter(x => !/^910[148]\d\d$/.test(x))}`);
      const after = (await http.get(`/billets/months/${M8}/polos`, as(admin))).data.polos;
      assert(after.filter(p => p.imported).map(p => p.id).sort().join() === [polo["1893"], polo["2042"], polo["8809"]].sort().join(), "imported polos");
    });

    await test("relação de polo não marcado enviada à mão → 400, nada gravado", async () => {
      const f = await readFile(files8.find(x => x.includes("WACDREL19-15")));
      assert(f.siaaCode === "2085", `fixture -15 is ${f.siaaCode}`);
      const before = students();
      r = await post(`/billets/cycles/${M8}/${polo["2085"]}/statuses`, reader.payloadOf(f), admin);
      assert(r.status === 400 && r.data.error === "ERR_BILLET_POLO_NOT_SELECTED", `not marked: ${show(r)}`);
      assert(students() === before, "students saved for a polo not marked");
    });

    await test("planilha de polo que não é do cliente (9999): o leitor não envia; JSON à mão com 9999 → 400, nada gravado", async () => {
      const month = (await http.get(`/billets/months/${M8}/polos`, as(admin))).data;
      const f = await readFile("outro_cliente/WACDREL19-20_04122026-141500.xlsx");
      const plan = reader.planImport({ files: [f], polos: month.polos, selectedPoloIds: month.polos.filter(p => p.selected).map(p => p.id), term: month.term });
      assert(plan.uploads.length === 0 && plan.notices.some(n => n.code === "other_client_polo"), `plan: ${JSON.stringify(plan.notices)}`);
      const before = students();
      r = await post(`/billets/cycles/${M8}/${polo["1893"]}/statuses`, { ...reader.payloadOf(f), replace: true }, admin);
      assert(r.status === 400 && r.data.error === "ERR_BILLET_IMPORT_POLO", `9999 by hand: ${show(r)}`);
      assert(students() === before, "students saved from another client's polo");
    });

    console.log("\nRepetida, outro semestre e já importada");
    await test("o mesmo polo duas vezes no envio e outro semestre: nada importa; depois uma só entra e a de novo é repetida", async () => {
      r = await http.put(`/billets/months/${M_REP}/selection`, { poloIds: [polo["2027"], polo["8251"]] }, as(admin));
      assert(r.status === 200, `marks: ${show(r)}`);
      let month = (await http.get(`/billets/months/${M_REP}/polos`, as(admin))).data;
      const reps = await Promise.all(["repetida_mesmo_envio/WACDREL19-21_04122026-143000.xlsx", "repetida_mesmo_envio/WACDREL19-22_04122026-144500.xlsx", "repetida_mesmo_envio/WACDREL19-23_04122026-150000.xlsx"].map(readFile));
      let plan = reader.planImport({ files: reps, polos: month.polos, selectedPoloIds: month.polos.filter(p => p.selected).map(p => p.id), term: month.term });
      assert(plan.uploads.length === 0, `uploads: ${plan.uploads.map(u => u.poloId)}`);
      assert(plan.notices.some(n => n.code === "repeated_polo") && plan.notices.some(n => n.code === "other_term"), `notices: ${plan.notices.map(n => n.code)}`);
      // only the -21 (2027): it goes in
      plan = reader.planImport({ files: [reps[0]], polos: month.polos, selectedPoloIds: month.polos.filter(p => p.selected).map(p => p.id), term: month.term });
      assert(plan.uploads.length === 1, "the -21 alone did not go");
      r = await post(`/billets/cycles/${M_REP}/${polo["2027"]}/statuses`, plan.uploads[0].body, admin);
      assert(r.status === 200, `-21: ${show(r)}`);
      // then the -13 of the same polo and semester: the reader says repeated, and the server refuses it by hand
      month = (await http.get(`/billets/months/${M_REP}/polos`, as(admin))).data;
      const f13 = await readFile(files8.find(x => x.includes("WACDREL19-13")));
      plan = reader.planImport({ files: [f13], polos: month.polos, selectedPoloIds: month.polos.filter(p => p.selected).map(p => p.id), term: month.term });
      assert(plan.uploads.length === 0 && plan.notices.some(n => n.code === "already_imported"), `-13: ${plan.notices.map(n => n.code)}`);
      r = await post(`/billets/cycles/${M_REP}/${polo["2027"]}/statuses`, reader.payloadOf(f13), admin);
      assert(r.status === 409 && r.data.error === "ERR_BILLET_IMPORT_REPEATED", `-13 by hand: ${show(r)}`);
      // the -23 (8251, 2026/1) by hand: another semester
      r = await post(`/billets/cycles/${M_REP}/${polo["8251"]}/statuses`, reader.payloadOf(reps[2]), admin);
      assert(r.status === 400 && r.data.error === "ERR_BILLET_IMPORT_TERM_CYCLE", `-23 by hand: ${show(r)}`);
    });

    await test("nenhum CPF chegou ao servidor (corpos enviados e log da API)", async () => {
      assert(sent.length >= 6, `bodies sent: ${sent.length}`);
      const text = sent.join("\n") + log;
      const leaked = [...cpfs].filter(c => text.includes(c));
      assert(!leaked.length, `${leaked.length} CPF(s) reached the server`);
      assert(!/"cpf"/i.test(sent.join("\n")), "a cpf key was sent");
    });
  } catch (err) {
    results.push([false, `setup -> ${err.stack || err.message}`]);
    console.log(`  ✗ setup\n      ${err.stack || err.message}`);
  } finally {
    cleanup();
  }
  const failed = results.filter(r => !r[0]);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  failed.forEach(f => console.log(`  FAILED: ${f[1]}`));
  if (failed.length && global.__backendLog) console.log("--- backend log tail ---\n" + global.__backendLog().slice(-2500));
  process.exit(failed.length ? 1 : 0);
})();
