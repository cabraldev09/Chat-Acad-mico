/* eslint-disable */
// ESP-024 PR 3b (parte E, critérios 63 a 80) de ponta a ponta: as janelas de coleta no SIAA e o alerta do 2º fator ao gestor. O backend real, um banco
// descartável, o transporte de e-mail SIMULADO (só aceita destino @exemplo.test; qualquer outro é recusado e a suíte falha), o relógio SIMULADO
// (tick(agora) num processo à parte) e o agente simulado pelo teste. Nada vai a pessoa real: só dados fictícios, nenhum aluno.
// Uso (pasta backend, depois de `npm run build`): node scripts/billets-alerts-e2e.js   (npm run test:billets-alerts)
const { spawn, execFile, execFileSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const axios = require("axios");

const ROOT = path.resolve(__dirname, "..");
const PGBIN = process.env.PG_BIN || path.dirname(execFileSync("which", ["psql"]).toString().trim());
const PGUSER = process.env.PGUSER || os.userInfo().username;
const psql = (db, q) => execFileSync(`${PGBIN}/psql`, ["-X", "-U", PGUSER, "-d", db, "-At", "-c", q]).toString().trim();
const DB = `chat_billetsalert_${process.pid}_${crypto.randomBytes(4).toString("hex")}`;
const [PORT, SMTP_PORT] = require("./e2e-ports").freePorts(2);
const API = `http://localhost:${PORT}`;
const FRONTEND = "http://localhost:3000";
const smtp = require("./e2e-smtp")(SMTP_PORT, { onlyDomain: "exemplo.test" });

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

const env = {
  ...process.env, DATABASE_URL: "", DATABASE_URL_POOL: "", DB_SSL: "false", NODE_ENV: "test", DB_NAME: DB, DB_HOST: "localhost", DB_USER: PGUSER, DB_PASS: process.env.PGPASSWORD || "", DB_PORT: "5432", DB_DIALECT: "postgres",
  PORT: String(PORT), PROXY_PORT: String(PORT), BACKEND_URL: "http://localhost", PUBLIC_URL: API, FRONTEND_URL: FRONTEND,
  JWT_SECRET: "e2e", JWT_REFRESH_SECRET: "e2e-r", LOGIN_RATE_MAX: "1000", SKIP_WHATSAPP_SESSIONS: "1", SKIP_DEFAULT_DATA: "1", LOG_LEVEL: "warn", SETTINGS_CACHE_MS: "0",
  BILLET_APPROVER_EMAILS: "aprovador1@exemplo.test, aprovador2@exemplo.test",
  // o relógio é do teste (tick(agora)): o worker do servidor não roda; poucos avisos por minuto para provar o 429
  SKIP_BILLET_COLLECT_ALERTS: "1", BILLET_COLLECT_RATE_MAX: "10"
};

// o relógio simulado: um processo à parte, no mesmo banco, chama tick(agora) para cada instante da lista
const tickAt = (...instants) => new Promise((resolve, reject) => {
  const list = JSON.stringify(instants.map(d => new Date(d).toISOString()));
  // asynchronous: the transport of e-mail of this process (simulated) must answer the clock while it runs
  execFile("node", ["-e", `
    require("./dist/database"); require("./dist/libs/socket").useRemoteEmitter(() => undefined);
    const { tick } = require("./dist/services/BilletServices/CollectWindows");
    (async () => { for (const t of ${list}) await tick(new Date(t)); process.exit(0); })().catch(e => { console.error(e); process.exit(1); });`], { cwd: ROOT, env: { ...env, LOG_LEVEL: "warn" } }, (err, out, errOut) => (err ? reject(new Error(`clock: ${errOut || err.message}`)) : resolve()));
});
const minutes = (from, to, step = 1) => { const out = []; for (let t = new Date(from).getTime(); t <= new Date(to).getTime(); t += step * 60000) out.push(t); return out; };

// horário de Brasília (UTC-3, sem horário de verão): o fuso padrão da empresa
const base = new Date();
const at = (dayOffset, h, m = 0) => new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + dayOffset, h + 3, m));

// o texto do aviso (E.4) e a leitura do e-mail (quoted-printable e base64)
const alertText = (polo, until, creator) => `Aprove o acesso ao SIAA no autenticador para a coleta do polo ${polo}, janela até ${until}. Janela criada por ${creator}. Se você não iniciou o acesso ao SIAA agora, não aprove e avise o administrador.`;
const qp = s => Buffer.from(s.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/g, (m, h) => String.fromCharCode(parseInt(h, 16))), "latin1").toString("utf8");
const readable = raw => {
  let out = "";
  raw.split(/\r?\n\r?\n/).forEach(chunk => { const c = chunk.replace(/\r?\n/g, ""); if (/^[A-Za-z0-9+/=]{24,}$/.test(c)) { try { out += `\n${Buffer.from(c, "base64").toString("utf8")}`; } catch (e) {} } });
  return `${out}\n${qp(raw)}`;
};
const mailsTo = addr => smtp.inbox.filter(m => new RegExp(`^To: .*${addr.replace(/\./g, "\\.")}`, "mi").test(m));
const countOf = t => Number(psql(DB, `SELECT COUNT(*) FROM "${t}"`));

let backend;
(async () => {
  const cleanup = () => {
    if (backend) backend.kill();
    smtp.close();
    try { psql("postgres", `DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`); } catch (e) {}
  };
  try {
    await smtp.start();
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
    const adminName = psql(DB, `SELECT name FROM "Users" WHERE email = 'admin@whaticket.com'`);
    // the owner (approver 1) has an account; approver 2 has none (only the e-mail). Made by the system, as in the other suites.
    psql(DB, `INSERT INTO "Users" (name, email, "passwordHash", profile, role, "createdAt", "updatedAt") SELECT 'Aprovador Um', 'aprovador1@exemplo.test', "passwordHash", 'admin', 'admin', NOW(), NOW() FROM "Users" WHERE email = 'admin@whaticket.com'`);
    const approver1 = (await http.post("/auth/login", { email: "aprovador1@exemplo.test", password: "admin" })).data.token;
    const approver1Id = Number(psql(DB, `SELECT id FROM "Users" WHERE email = 'aprovador1@exemplo.test'`));
    const mkUser = async (name, email, role) => {
      const r = await http.post("/users", { name, email, password: "senha123", role, profile: "user" }, as(admin));
      assert(r.status === 200, `create ${name}: ${show(r)}`);
      return { id: r.data.id, token: (await http.post("/auth/login", { email, password: "senha123" })).data.token };
    };
    const coord = await mkUser("Coordenação Teste", "coord@exemplo.test", "coordenacao");
    const consultor = await mkUser("Consultor Teste", "consultor@exemplo.test", "consultor");
    const poloA = Number(psql(DB, `INSERT INTO "Polos" (name, active, "createdAt", "updatedAt") VALUES ('Polo A Teste', true, NOW(), NOW()) RETURNING id`).split("\n")[0]);
    const poloB = Number(psql(DB, `INSERT INTO "Polos" (name, active, "createdAt", "updatedAt") VALUES ('Polo B Teste', true, NOW(), NOW()) RETURNING id`).split("\n")[0]);
    psql(DB, `INSERT INTO "PoloMembers" ("poloId", "userId", role, "createdAt", "updatedAt") VALUES (${poloA}, ${coord.id}, 'coordenacao', NOW(), NOW())`);
    // the mail of the system goes to the simulated transport (only an approver sets it while there are approvers)
    const mailCfg = await http.put("/mail/settings", { host: "127.0.0.1", port: SMTP_PORT, secure: false, user: "envio@exemplo.test", fromName: "Teste", pass: "abcd efgh ijkl mnop" }, as(approver1));
    assert(mailCfg.status === 200, `mail settings: ${show(mailCfg)}`);
    const hours = (from, to) => http.put("/billets/windows/settings", { hoursFrom: from, hoursTo: to }, as(admin));
    const newWindow = async (poloId, startsAt, endsAt, tok = admin) => http.post("/billets/windows", { poloId, startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString() }, as(tok));
    const view = async id => (await http.get(`/billets/windows/${id}`, as(admin))).data;
    const approver1Bell = () => psql(DB, `SELECT COALESCE(string_agg(title || '|' || COALESCE(body, ''), E'\\n' ORDER BY id), '') FROM "Notifications" WHERE "userId" = ${approver1Id} AND kind = 'billet_siaa'`);
    const tokenOf = async (scopes, poloIds) => { const r = await http.post("/api-tokens", { name: `coleta ${Math.random().toString(16).slice(2, 6)}`, scopes, poloIds }, as(admin)); assert(r.status === 201, `token: ${show(r)}`); return r.data.token; };
    const send = (tok, id, body, headers = {}) => http.post(`/api/v1/billets/collect/windows/${id}/events`, body, { headers: { Authorization: `Bearer ${tok}`, ...headers } });
    const ids = {};
    // one token of the agent (the scope alone, one polo) for each test: the limit per minute is of the token
    const goodToken = () => tokenOf(["billets:collect"], [poloA]);

    console.log("\nAjustes, permissões e a janela");
    await test("só o administrador cria, muda e cancela; o aprovador e a coordenação (do polo) leem; consultor 403; a janela tem no máximo 2 h e não se sobrepõe", async () => {
      assert((await http.get("/billets/windows", as(consultor.token))).status === 403, "a consultant read the windows");
      let r = await http.post("/billets/windows", { poloId: poloA, startsAt: at(5, 10).toISOString(), endsAt: at(5, 11).toISOString() }, as(coord.token));
      assert(r.status === 403, `the coordination created: ${show(r)}`);
      assert((await http.put("/billets/windows/settings", { enabled: true }, as(coord.token))).status === 403, "the coordination changed the settings");
      r = await newWindow(poloA, at(5, 10), at(5, 12, 1));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_WINDOW_LONG", `2h01: ${show(r)}`);
      r = await newWindow(poloA, at(-5, 10), at(-5, 11));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_WINDOW_TIMES", `in the past: ${show(r)}`);
      r = await newWindow(poloA, at(5, 11), at(5, 10));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_WINDOW_TIMES", `end before start: ${show(r)}`);
      r = await http.post("/billets/windows", { poloId: poloA, day: at(5, 10).toISOString().slice(0, 10), from: "10:00", to: "11:30" }, as(admin));
      assert(r.status === 201 && r.data.status === "agendada" && r.data.createdBy.id && r.data.createdBy.name === adminName, `day and hours: ${show(r)}`);
      assert(new Date(r.data.startsAt).getTime() === at(5, 10).getTime(), `the day and the hours are of the company time: ${r.data.startsAt}`);
      const dup = await newWindow(poloA, at(5, 11), at(5, 12));
      assert(dup.status === 409 && dup.data.error === "ERR_BILLET_WINDOW_OVERLAP", `overlap: ${show(dup)}`);
      assert((await http.post(`/billets/windows/${r.data.id}/cancel`, {}, as(admin))).data.status === "cancelada", "cancel");
      assert((await http.post(`/billets/windows/${r.data.id}/cancel`, {}, as(admin))).status === 409, "a cancelled window was cancelled again");
      for (const bad of [{ max: 4 }, { waitMin: 4 }, { leadMin: 61 }, { ttlMin: 9 }, { enabled: "sim" }, { hoursFrom: 21, hoursTo: 7 }]) assert((await http.put("/billets/windows/settings", bad, as(admin))).status === 400, `settings ${JSON.stringify(bad)} accepted`);
      assert((await http.put("/billets/windows/settings", { enabled: true, leadMin: 15, waitMin: 10, max: 3, ttlMin: 30 }, as(admin))).data.settings.enabled === true, "settings");
      // the approver and the coordination of the polo read; the coordination only its polo
      const wb = await newWindow(poloB, at(6, 10), at(6, 11));
      assert(wb.status === 201, `window of B: ${show(wb)}`);
      assert((await http.get("/billets/windows", as(approver1))).data.windows.some(w => w.id === wb.data.id), "the approver does not read the windows");
      const mine = (await http.get("/billets/windows", as(coord.token))).data.windows;
      assert(mine.every(w => w.poloId === poloA) && !mine.some(w => w.id === wb.data.id), "the coordination read a window of another polo");
      assert((await http.get(`/billets/windows/${wb.data.id}`, as(coord.token))).status === 404, "the coordination read the detail of another polo");
      await http.post(`/billets/windows/${wb.data.id}/cancel`, {}, as(admin));
    });

    console.log("\nO relógio simulado: o aviso, o texto e o registro");
    await test("63, 64, 72, 74, 80: 15 min antes do começo, o sino e o e-mail saem só para os aprovadores fictícios, com o texto exato e o criador", async () => {
      const w = await newWindow(poloA, at(5, 10), at(5, 11, 30));
      assert(w.status === 201, `window: ${show(w)}`);
      ids.main = w.data.id;
      const beforeCounts = ["Billets", "BilletBatches", "BilletSends"].map(countOf).join("|");
      await tickAt(at(5, 9, 44));
      assert((await view(ids.main)).status === "agendada" && mailsTo("aprovador1@exemplo.test").length === 0 && approver1Bell() === "", "an alert went out before the lead");
      await tickAt(at(5, 9, 45));
      const v = await view(ids.main);
      assert(v.status === "aguardando_aprovacao" && v.alertCount === 1, `after the lead: ${JSON.stringify(v)}`);
      const text = alertText("Polo A Teste", "11:30", adminName);
      assert(approver1Bell() === `Aprove o acesso ao SIAA|${text}`, `bell: ${approver1Bell()}`);
      const m1 = mailsTo("aprovador1@exemplo.test"), m2 = mailsTo("aprovador2@exemplo.test");
      assert(m1.length === 1 && m2.length === 1, `mails: ${m1.length} ${m2.length}; log: ${psql(DB, `SELECT string_agg(channel || ':' || result || ':' || COALESCE(outcome, ''), ' | ' ORDER BY id) FROM "BilletAlertLogs" WHERE "windowId" = ${ids.main}`)}`);
      assert(readable(m1[0]).includes(text) && readable(m2[0]).includes(text), "the text of the e-mail is not exactly the one of E.4");
      assert(readable(m1[0]).includes("Se você não iniciou o acesso ao SIAA agora, não aprove e avise o administrador.") && readable(m1[0]).includes(`Janela criada por ${adminName}.`), "the warning or the creator is missing");
      // 64: nothing of a student, an amount or a code
      for (const m of [...m1, ...m2]) assert(!/R\$|RGM|CPF|código/i.test(readable(String(m))), "personal or financial data in the e-mail");
      assert(!/R\$|RGM|CPF|\b\d{8,}\b|código/i.test(approver1Bell()), "personal or financial data in the bell");
      // 79 (the base of the link) and 74 (only fictitious addresses)
      const urls = readable(m1[0]).match(/https?:\/\/[^\s"'<>)]+/g) || [];
      assert(urls.length > 0 && urls.every(u => u.startsWith(FRONTEND)), `links: ${urls.join(", ")}`);
      assert(smtp.violations.length === 0, `the transport was called with ${smtp.violations.join(", ")}`);
      // 72 and 80: one line per alert and channel; the recipient is an id or a label, never the e-mail; who created the window
      const rows = psql(DB, `SELECT string_agg(channel || ':' || recipient || ':' || result || ':' || "createdByName", ' | ' ORDER BY id) FROM "BilletAlertLogs" WHERE "windowId" = ${ids.main}`);
      assert(rows === `sino:usuário ${approver1Id}:entregue:${adminName} | email:usuário ${approver1Id}:entregue:${adminName} | sino:aprovador nº 2:sem_conta:${adminName} | email:aprovador nº 2:entregue:${adminName}`, `log: ${rows}`);
      assert(!rows.includes("@"), "an e-mail in the log");
      const full = await view(ids.main);
      assert(full.createdBy.name === adminName && full.createdBy.id && full.log.length === 4 && full.log.every(l => l.createdBy.name === adminName), `the screen does not say who created it: ${JSON.stringify(full.createdBy)}`);
      assert(beforeCounts === ["Billets", "BilletBatches", "BilletSends"].map(countOf).join("|"), "a slip, a batch or a send changed");
    });

    await test("65: sem janela agendada, nenhum aviso, nem quando o agente envia second_factor_needed", async () => {
      const tokenB = await tokenOf(["billets:collect"], [poloB]);
      const mails = smtp.inbox.length, bells = approver1Bell();
      // no window of the polo B at all, a window of another polo, one that does not exist, one cancelled
      let r = await send(tokenB, ids.main, { event: "second_factor_needed" });
      assert(r.status === 403, `window of another polo: ${show(r)}`);
      assert((await send(tokenB, 999999, { event: "second_factor_needed" })).status === 403, "a window that does not exist");
      const far = await newWindow(poloB, at(9, 10), at(9, 11));
      r = await send(tokenB, far.data.id, { event: "second_factor_needed" });
      assert(r.status === 409 && r.data.error === "ERR_BILLET_WINDOW_NOT_OPEN", `window far from its time: ${show(r)}`);
      await http.post(`/billets/windows/${far.data.id}/cancel`, {}, as(admin));
      r = await send(tokenB, far.data.id, { event: "second_factor_needed" });
      assert(r.status === 409, `a cancelled window: ${show(r)}`);
      assert(smtp.inbox.length === mails && approver1Bell() === bells, "an alert went out without an open window");
    });

    await test("66, 69, 76: sem aprovação, o 2º aviso sai 10 min depois e o 3º, 10 min depois do 2º; nunca um 4º; depois do prazo do 3º a janela fica adiada, nada muda e o administrador é avisado", async () => {
      const counts = () => ["Billets", "BilletBatches", "BilletSends"].map(countOf).join("|");
      const before = counts();
      await tickAt(...minutes(at(5, 9, 46), at(5, 11, 30)));
      const v = await view(ids.main);
      const rounds = psql(DB, `SELECT string_agg(DISTINCT to_char("sentAt" AT TIME ZONE 'UTC', 'HH24:MI'), ',' ORDER BY to_char("sentAt" AT TIME ZONE 'UTC', 'HH24:MI')) FROM "BilletAlertLogs" WHERE "windowId" = ${ids.main}`);
      assert(rounds === "12:45,12:55,13:05", `the alerts went out at (UTC) ${rounds}`);
      assert(v.alertCount === 3 && v.status === "adiada" && v.statusNote === "sem aprovação", `window: ${JSON.stringify(v)}`);
      assert(mailsTo("aprovador1@exemplo.test").length === 3, `mails to approver 1: ${mailsTo("aprovador1@exemplo.test").length}`);
      assert(psql(DB, `SELECT COUNT(*) FROM "Notifications" WHERE kind = 'billet_siaa_window' AND "dedupeKey" = 'billet-siaa-window/${ids.main}/adiada'`) !== "0", "the administration was not told");
      assert(counts() === before, "something changed in the slips");
      // the next day nothing goes out by itself; a new window brings a new set of up to 3
      await tickAt(at(6, 9), at(6, 12));
      assert(mailsTo("aprovador1@exemplo.test").length === 3, "an alert went out the day after");
      const again = await newWindow(poloA, at(7, 10), at(7, 11, 30));
      await tickAt(...minutes(at(7, 9, 45), at(7, 11, 30)));
      assert((await view(again.data.id)).alertCount === 3 && mailsTo("aprovador1@exemplo.test").length === 6, "a new window did not bring its own 3 alerts");
    });

    await test("76: o aviso devido antes das 7h espera as 7h (o limite de 3 não se perde); o devido depois das 21h não sai e a janela expira", async () => {
      // 06:30–08:00: due at 06:15, goes at 07:00
      const early = await newWindow(poloA, at(8, 6, 30), at(8, 8));
      const mails = mailsTo("aprovador1@exemplo.test").length;
      await tickAt(at(8, 6, 15), at(8, 6, 45), at(8, 6, 59));
      assert((await view(early.data.id)).alertCount === 0 && mailsTo("aprovador1@exemplo.test").length === mails, "an alert went out before 7h");
      await tickAt(at(8, 7, 0));
      let v = await view(early.data.id);
      assert(v.alertCount === 1 && mailsTo("aprovador1@exemplo.test").length === mails + 1, `at 7h: ${JSON.stringify(v)}`);
      await tickAt(at(8, 7, 10), at(8, 7, 20));
      v = await view(early.data.id);
      assert(v.alertCount === 3, `the limit of 3 after the wait: ${v.alertCount}`);
      // 22:15–23:30: due at 22:00, out of the hours; the window ends before the next 7h, so it expires with no alert
      const late = await newWindow(poloA, at(8, 22, 15), at(8, 23, 30));
      const mails2 = mailsTo("aprovador1@exemplo.test").length;
      await tickAt(at(8, 22, 0), at(8, 22, 30), at(8, 23, 0), at(8, 23, 31));
      v = await view(late.data.id);
      assert(v.alertCount === 0 && v.status === "expirada" && mailsTo("aprovador1@exemplo.test").length === mails2, `late window: ${JSON.stringify(v)}`);
    });

    console.log("\nO agente simulado (o relógio é o de verdade)");
    await hours(0, 24);
    await test("75: o endpoint de eventos só aceita o token com o escopo billets:collect, sem *, e do polo da janela; o token só pode ter esse escopo e um polo", async () => {
      const real = await newWindow(poloA, new Date(Date.now() - 60000), new Date(Date.now() + 3600000));
      assert(real.status === 201, `real window: ${show(real)}`);
      ids.real = real.data.id;
      // how the token is made
      for (const bad of [[["billets:collect", "leads:read"], [poloA]], [["billets:collect"], []], [["billets:collect"], [poloA, poloB]]]) {
        const r = await http.post("/api-tokens", { name: "coleta ruim", scopes: bad[0], poloIds: bad[1] }, as(admin));
        assert(r.status === 400 && r.data.error === "ERR_API_TOKEN_COLLECT", `token ${JSON.stringify(bad)}: ${show(r)}`);
      }
      const good = await goodToken();
      const noScope = await tokenOf(["leads:read"], [poloA]);
      const tokenB = await tokenOf(["billets:collect"], [poloB]);
      // a token of full access ("*": the legacy ones and the one of the OpenBot) and the legacy single token
      const full = `wt_${crypto.randomBytes(24).toString("hex")}`;
      psql(DB, `INSERT INTO "ApiTokens" (name, "tokenHash", "tokenPrefix", scopes, legacy, "createdAt", "updatedAt") VALUES ('acesso total fictício', '${crypto.createHash("sha256").update(full).digest("hex")}', '${full.slice(0, 9)}', '["*"]', true, NOW(), NOW())`);
      for (const [label, tok] of [["without the scope", noScope], ["full access", full], ["the token of the other polo", tokenB]]) {
        const r = await send(tok, ids.real, { event: "session_alive" });
        assert(r.status === 403, `${label}: ${show(r)}`);
      }
      assert((await send("wt_naoexiste", ids.real, { event: "session_alive" })).status === 401, "an unknown token");
      // the right token reads nothing: no GET answers it, and the other routes of the API refuse it
      for (const u of ["/api/v1/leads", "/api/v1/eventos", "/api/v1/tickets"]) assert((await http.get(u, as(good))).status === 403, `GET ${u} by the collect token`);
      assert((await http.get(`/api/v1/billets/collect/windows/${ids.real}/events`, as(good))).status !== 200, "a GET was answered");
    });

    await test("77: um campo extra, com o código de 6 dígitos, é recusado inteiro (400) e o valor não aparece em log nem em registro", async () => {
      const good = await goodToken();
      for (const body of [{ event: "session_started", code: "483920" }, { event: "second_factor_needed", otp: "483920" }, { code: "483920" }, { event: "session_alive", note: "483920" }]) {
        const r = await send(good, ids.real, body);
        assert(r.status === 400 && r.data.error === "ERR_BILLET_EVENT_FIELDS", `${JSON.stringify(body)}: ${show(r)}`);
      }
      assert((await send(good, ids.real, { event: "abrir_portas" })).data.error === "ERR_BILLET_EVENT_KIND", "an unknown event");
      assert(!global.__backendLog().includes("483920"), "the code is in the log of the server");
      const dump = psql(DB, `SELECT COALESCE((SELECT string_agg(w::text, ' ') FROM "BilletCollectWindows" w), '') || COALESCE((SELECT string_agg(l::text, ' ') FROM "BilletAlertLogs" l), '') || COALESCE((SELECT string_agg(n::text, ' ') FROM "Notifications" n), '') || COALESCE((SELECT string_agg(p::text, ' ') FROM "ApiTokens" p), '')`);
      assert(!dump.includes("483920"), "the code was kept");
      assert((await view(ids.real)).status === "agendada", "a refused event changed the window");
    });

    await test("79 e 70: o aviso por evento usa só a base FRONTEND_URL (mesmo com o Host forjado) e conta no mesmo limite de 3", async () => {
      const good = await goodToken();
      const mails = mailsTo("aprovador1@exemplo.test").length;
      let r = await send(good, ids.real, { event: "second_factor_needed" }, { Host: "evil.exemplo.test:9999", "X-Forwarded-Host": "evil.exemplo.test" });
      assert(r.status === 200 && r.data.status === "aguardando_aprovacao", `event: ${show(r)}`);
      await waitFor(() => mailsTo("aprovador1@exemplo.test").length === mails + 1, 8000, "the alert by event");
      const mail = readable(mailsTo("aprovador1@exemplo.test")[mails]);
      const urls = mail.match(/https?:\/\/[^\s"'<>)]+/g) || [];
      assert(urls.length > 0 && urls.every(u => u.startsWith(FRONTEND)) && !/evil/.test(mail), `links with a forged Host: ${urls.join(", ")}`);
      assert(psql(DB, `SELECT COUNT(*) FROM "BilletAlertLogs" WHERE "windowId" = ${ids.real} AND kind = 'sessao_caiu'`) !== "0", "the alert of the event is not recorded");
      // 70: the second and the third by session_lost; a fourth never goes out
      assert((await send(good, ids.real, { event: "session_lost" })).status === 200 && (await send(good, ids.real, { event: "session_lost" })).status === 200, "session_lost");
      assert((await view(ids.real)).alertCount === 3, `count: ${(await view(ids.real)).alertCount}`);
      const after3 = mailsTo("aprovador1@exemplo.test").length;
      for (let i = 0; i < 2; i += 1) assert((await send(good, ids.real, { event: "second_factor_needed" })).status === 200, "event after the limit");
      assert((await view(ids.real)).alertCount === 3 && mailsTo("aprovador1@exemplo.test").length === after3, "a 4th alert went out");
      assert(smtp.violations.length === 0, `the transport was called with ${smtp.violations.join(", ")}`);
    });

    await test("67, 68, 78: session_started para os reenvios e deixa a janela aprovada; 30 min sem sinal volta a aguardando sem aviso novo; o evento nunca muda boleto nem lote", async () => {
      const good = await goodToken();
      const w = await newWindow(poloA, new Date(Date.now() - 60000), new Date(Date.now() + 90 * 60000), admin);
      assert(w.status === 409, `the overlap with the window already open: ${show(w)}`);
      await http.post(`/billets/windows/${ids.real}/cancel`, {}, as(admin));
      const win = await newWindow(poloA, new Date(Date.now() - 60000), new Date(Date.now() + 3600000));
      ids.live = win.data.id;
      const counts = () => ["Billets", "BilletBatches", "BilletSends", "BilletImports", "BilletCycles"].map(countOf).join("|");
      const before = counts();
      // the first alert by event, then the agent says the session started: the alerts stop
      { const e = await send(good, ids.live, { event: "second_factor_needed" }); assert(e.status === 200, `event: ${show(e)}`); }
      const mails = mailsTo("aprovador1@exemplo.test").length;
      const r = await send(good, ids.live, { event: "session_started" });
      assert(r.status === 200 && r.data.status === "aprovada", `started: ${show(r)}`);
      await tickAt(Date.now() + 11 * 60000, Date.now() + 25 * 60000);
      assert((await view(ids.live)).status === "aprovada" && mailsTo("aprovador1@exemplo.test").length === mails, "the alerts went on after the approval");
      assert(counts() === before, `the event changed the slips: ${before} -> ${counts()}`);
      // 68: 30 minutes without a sign: back to waiting, no new alert; a late session_alive does not bring it back
      await tickAt(Date.now() + 31 * 60000);
      let v = await view(ids.live);
      assert(v.status === "aguardando_aprovacao" && mailsTo("aprovador1@exemplo.test").length === mails, `after 30 min: ${JSON.stringify(v)}`);
      await tickAt(Date.now() + 45 * 60000);
      assert(mailsTo("aprovador1@exemplo.test").length === mails && (await view(ids.live)).status === "aguardando_aprovacao", "an alert went out after the approval expired");
      assert((await send(good, ids.live, { event: "session_alive" })).status === 409, "session_alive of a window not approved");
      // the agent says it again (a new approval): approved; the alive signs keep it
      assert((await send(good, ids.live, { event: "session_started" })).data.status === "aprovada", "started again");
      assert((await send(good, ids.live, { event: "session_alive" })).status === 200, "session_alive");
      assert(counts() === before, "the events changed the slips");
      // 67: the button of the administrator does the same, in another window
      await http.post(`/billets/windows/${ids.live}/cancel`, {}, as(admin));
      const other = await newWindow(poloA, new Date(Date.now() - 60000), new Date(Date.now() + 3600000));
      assert((await http.post(`/billets/windows/${other.data.id}/started`, {}, as(coord.token))).status === 403, "the coordination marked a session as started");
      const b = await http.post(`/billets/windows/${other.data.id}/started`, {}, as(admin));
      assert(b.status === 200 && b.data.status === "aprovada", `button: ${show(b)}`);
      await http.post(`/billets/windows/${other.data.id}/cancel`, {}, as(admin));
    });

    await test("71: a janela que passou do fim sem aprovação expira, sem aviso depois", async () => {
      const good = await goodToken();
      const w = await newWindow(poloA, new Date(Date.now() - 60000), new Date(Date.now() + 20 * 60000));
      const mails = mailsTo("aprovador1@exemplo.test").length;
      assert((await send(good, w.data.id, { event: "session_lost" })).status === 200, "event (the window may not be open)");
      assert(mailsTo("aprovador1@exemplo.test").length === mails + 1, "the alert of the event");
      await tickAt(Date.now() + 21 * 60000, Date.now() + 40 * 60000);
      const v = await view(w.data.id);
      assert(v.status === "expirada" && v.alertCount === 1 && mailsTo("aprovador1@exemplo.test").length === mails + 1, `expired: ${JSON.stringify(v)}`);
      assert((await send(good, w.data.id, { event: "second_factor_needed" })).status === 409, "an event of an expired window");
    });

    await test("73: o e-mail falha (simulado): o registro diz falhou, o sino sai e o administrador vê \"aviso por e-mail não saiu\"", async () => {
      const good = await goodToken();
      const w = await newWindow(poloA, new Date(Date.now() - 60000), new Date(Date.now() + 3600000));
      const bell = approver1Bell().split("\n").length;
      smtp.failing = true;
      try {
        assert((await send(good, w.data.id, { event: "second_factor_needed" })).status === 200, "event (the window may not be open)");
        await waitFor(() => Number(psql(DB, `SELECT COUNT(*) FROM "BilletAlertLogs" WHERE "windowId" = ${w.data.id} AND channel = 'email'`)) === 2, 8000, "the e-mail attempts");
      } finally { smtp.failing = false; }
      assert(psql(DB, `SELECT string_agg(result, ',' ORDER BY id) FROM "BilletAlertLogs" WHERE "windowId" = ${w.data.id} AND channel = 'email'`) === "falhou,falhou", "the failure is not recorded");
      assert(psql(DB, `SELECT string_agg(result, ',' ORDER BY id) FROM "BilletAlertLogs" WHERE "windowId" = ${w.data.id} AND channel = 'sino'`) === "entregue,sem_conta", "the bell did not go out");
      assert(approver1Bell().split("\n").length === bell + 1, "the bell of the approver");
      const v = await view(w.data.id);
      assert(v.emailFailed === 2, `the screen does not show the failure: ${v.emailFailed}`);
      assert(psql(DB, `SELECT COUNT(*) FROM "Notifications" WHERE kind = 'billet_siaa_mail' AND title = 'Aviso por e-mail não saiu'`) !== "0", "the administration was not told");
      assert(smtp.violations.length === 0, `the transport was called with ${smtp.violations.join(", ")}`);
      await http.post(`/billets/windows/${w.data.id}/cancel`, {}, as(admin));
    });

    await test("alertas desligados (padrão): a janela e os eventos funcionam, mas nenhum aviso sai", async () => {
      const good = await goodToken();
      assert((await http.put("/billets/windows/settings", { enabled: false }, as(admin))).data.settings.enabled === false, "off");
      const w = await newWindow(poloA, new Date(Date.now() - 60000), new Date(Date.now() + 3600000));
      const mails = smtp.inbox.length, bell = approver1Bell();
      assert((await send(good, w.data.id, { event: "second_factor_needed" })).status === 200, "event (the window may not be open)");
      await tickAt(Date.now() + 2 * 60000);
      assert(smtp.inbox.length === mails && approver1Bell() === bell && (await view(w.data.id)).alertCount === 0, "an alert went out with the alerts off");
      await http.post(`/billets/windows/${w.data.id}/cancel`, {}, as(admin));
      await http.put("/billets/windows/settings", { enabled: true }, as(admin));
    });

    await test("78: acima do limite por minuto (configurado em 10), o evento responde 429", async () => {
      const w = await newWindow(poloA, new Date(Date.now() - 60000), new Date(Date.now() + 3600000));
      const tok = await tokenOf(["billets:collect"], [poloA]);
      let last;
      for (let i = 0; i < 11; i += 1) { last = await send(tok, w.data.id, { event: "session_alive" }); if (last.status === 429) break; }
      assert(last.status === 429 && last.headers["retry-after"], `no 429: ${show(last)}`);
      await http.post(`/billets/windows/${w.data.id}/cancel`, {}, as(admin));
    });

    await test("a área de boletos desligada: as rotas das janelas e dos eventos respondem 404", async () => {
      const w = await newWindow(poloA, new Date(Date.now() - 60000), new Date(Date.now() + 3600000));
      const tok = await tokenOf(["billets:collect"], [poloA]);
      assert((await http.put("/billet-settings", { switches: { billets_enabled: false } }, as(admin))).status === 200, "area off");
      assert((await http.get("/billets/windows", as(admin))).status === 404, "the list answers while the area is off");
      assert((await send(tok, w.data.id, { event: "session_alive" })).status === 404, "the event answers while the area is off");
      await http.put("/billet-settings", { switches: { billets_enabled: true } }, as(admin));
      await http.post(`/billets/windows/${w.data.id}/cancel`, {}, as(admin));
    });

    await test("74 e LGPD: em nenhum momento o transporte foi chamado com um destino fora de @exemplo.test, e o log do servidor não tem e-mail de aprovador nem o texto do aviso", async () => {
      assert(smtp.violations.length === 0, `violations: ${smtp.violations.join(", ")}`);
      assert(smtp.inbox.length > 0 && smtp.inbox.every(m => /^To: .*@exemplo\.test/mi.test(m)), "an e-mail went to an unexpected address");
      assert(!/aprovador[12]@exemplo/.test(global.__backendLog()), "an approver's e-mail is in the log");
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
