/* eslint-disable */
// Boletos (ESP-021, Partes 1 e 2, opt-in, 3A e 3C) end to end with the real backend: a throw-away database, synthetic PDFs (fictitious
// students), a local mail server, the approver in BILLET_APPROVER_EMAILS. Nothing goes to a student: there is no sending in this version.
// Usage (folder backend, after `npm run build`): node scripts/billets-e2e.js   (npm run test:billets)
const { spawn, execFileSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const axios = require("axios");
const FormData = require("form-data");
const JSZip = require("jszip");

const ROOT = path.resolve(__dirname, "..");
const PGBIN = process.env.PG_BIN || path.dirname(execFileSync("which", ["psql"]).toString().trim());
const PGUSER = process.env.PGUSER || os.userInfo().username;
const psql = (db, q) => execFileSync(`${PGBIN}/psql`, ["-X", "-U", PGUSER, "-d", db, "-At", "-c", q]).toString().trim();
const DB = `chat_billets_${process.pid}_${crypto.randomBytes(4).toString("hex")}`;
const [PORT, SMTP_PORT] = require("./e2e-ports").freePorts(2);
const API = `http://localhost:${PORT}`;
const BILLETS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "boletos-e2e-"));
// the temporary folder of the backend (multer writes the uploads there): it must stay empty after every route, even one that fails (D)
const UPLOAD_TMP = fs.mkdtempSync(path.join(os.tmpdir(), "boletos-e2e-tmp-"));
// (only the files multer leaves at the top; the folders other parts of the backend make there, e.g. grade-uploads, are not uploads of here)
const tmpFiles = () => fs.readdirSync(UPLOAD_TMP).filter(f => !f.startsWith(".") && fs.statSync(path.join(UPLOAD_TMP, f)).isFile());
const smtp = require("./e2e-smtp")(SMTP_PORT);
const { simplePdf } = require(path.join(ROOT, "dist/services/BilletServices/SamplePdf"));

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
// one connection per request: a test that runs the migrations or waits for seconds leaves a kept-alive connection the server closed ("socket hang up")
const http = axios.create({ baseURL: API, validateStatus: () => true, httpAgent: new (require("http").Agent)({ keepAlive: false }) });
const as = t => ({ headers: { Authorization: `Bearer ${t}` } });
const show = r => `${r.status} ${JSON.stringify(r.data).slice(0, 300)}`;
const upload = (url, files, tok) => {
  const f = new FormData();
  files.forEach(([name, buf, type]) => f.append("files", buf, { filename: name, contentType: type || "application/pdf" }));
  return http.post(url, f, { headers: { ...f.getHeaders(), Authorization: `Bearer ${tok}` }, maxBodyLength: Infinity });
};

// the month of the cycle and the synthetic slips (example data only)
const MONTH = "2027-03";
const slip = (rgm, amount, due, extra = []) => simplePdf(["Instituicao Ficticia de Ensino", `RGM: ${rgm}`, `Vencimento: ${due}`, `Valor do documento: R$ ${amount}`, ...extra]);
const NAMES = ["Aluna Um Exemplo", "Aluno Dois Exemplo", "Aluna Tres Exemplo", "Aluno Quatro Exemplo", "Aluna Cinco Exemplo", "Aluno Seis Exemplo", "Aluna Sete Exemplo"];
// the relation of the SIAA (WACDREL19) as the reader of the screen sends it: JSON only, never a file or a CPF (example data only)
const sha = v => crypto.createHash("sha256").update(v).digest("hex");
const row = (line, rgm, name, phone, email, statusCode, statusText) => ({ line, rgm, name, phone, email, statusCode, statusText });
// the month 2027-03 is in the semester 2027/1 (the cycle refuses the relation of another semester)
const relation = (siaaCode, rows, tag = "", term = "2027/1") => ({ siaaCode, term, fileSha256: sha(`${siaaCode}|${term}|${tag}|${JSON.stringify(rows)}`), rows });

const env = {
  ...process.env, DATABASE_URL: "", DATABASE_URL_POOL: "", DB_SSL: "false", NODE_ENV: "test", DB_NAME: DB, DB_HOST: "localhost", DB_USER: PGUSER, DB_PASS: process.env.PGPASSWORD || "", DB_PORT: "5432", DB_DIALECT: "postgres",
  PORT: String(PORT), PROXY_PORT: String(PORT), BACKEND_URL: "http://localhost", PUBLIC_URL: API, FRONTEND_URL: "http://localhost:3000",
  JWT_SECRET: "e2e", JWT_REFRESH_SECRET: "e2e-r", LOGIN_RATE_MAX: "1000", SKIP_WHATSAPP_SESSIONS: "1", SKIP_DEFAULT_DATA: "1", LOG_LEVEL: "warn", SETTINGS_CACHE_MS: "0",
  BILLETS_DIR, BILLET_APPROVER_EMAILS: "dono@x.com, dono2@x.com"
};
const backendEnv = { ...env, TMPDIR: UPLOAD_TMP };

let backend;
(async () => {
  const cleanup = () => {
    if (backend) backend.kill();
    smtp.close();
    try { psql("postgres", `DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`); } catch (e) {}
    try { fs.rmSync(BILLETS_DIR, { recursive: true, force: true }); } catch (e) {}
    try { fs.rmSync(UPLOAD_TMP, { recursive: true, force: true }); } catch (e) {}
  };
  try {
    await smtp.start();
    psql("postgres", `CREATE DATABASE ${DB}`);
    execFileSync("npx", ["sequelize", "db:migrate"], { cwd: ROOT, env, stdio: "ignore" });
    execFileSync("npx", ["sequelize", "db:seed:all"], { cwd: ROOT, env, stdio: "ignore" });
    backend = spawn("node", ["dist/server.js"], { cwd: ROOT, env: backendEnv, stdio: ["ignore", "pipe", "pipe"] });
    let log = "";
    backend.stdout.on("data", d => (log += d));
    backend.stderr.on("data", d => (log += d));
    global.__backendLog = () => log;
    await waitFor(async () => (await axios.post(`${API}/auth/login`, { email: "admin@whaticket.com", password: "admin" }, { validateStatus: () => true })).status === 200, 30000, "backend up");
    const admin = (await http.post("/auth/login", { email: "admin@whaticket.com", password: "admin" })).data.token;
    const mkUser = async (name, email, role) => {
      const r = await http.post("/users", { name, email, password: "senha123", role, profile: "user" }, as(admin));
      assert(r.status === 200, `create ${name}: ${show(r)}`);
      return { id: r.data.id, token: (await http.post("/auth/login", { email, password: "senha123" })).data.token };
    };
    const coord = await mkUser("Coordenação Teste", "coord@x.com", "coordenacao");
    const consultor = await mkUser("Consultor Teste", "consultor@x.com", "consultor");
    const tutorQa = await mkUser("Tutora Teste", "tutora@x.com", "tutor");
    // two polos; the coordination is a member of the first only
    const poloA = Number(psql(DB, `INSERT INTO "Polos" (name, active, "createdAt", "updatedAt") VALUES ('Polo Centro Teste', true, NOW(), NOW()) RETURNING id`).split("\n")[0]);
    const poloB = Number(psql(DB, `INSERT INTO "Polos" (name, active, "createdAt", "updatedAt") VALUES ('Polo Norte Teste', true, NOW(), NOW()) RETURNING id`).split("\n")[0]);
    // a third polo, without the code of the SIAA (it can never enter the sending)
    const poloC = Number(psql(DB, `INSERT INTO "Polos" (name, active, "createdAt", "updatedAt") VALUES ('Polo Sul Teste', true, NOW(), NOW()) RETURNING id`).split("\n")[0]);
    psql(DB, `INSERT INTO "PoloMembers" ("poloId", "userId", role, "createdAt", "updatedAt") VALUES (${poloA}, ${coord.id}, 'coordenacao', NOW(), NOW())`);
    // the students (fictitious): RGM, polo, phone, e-mail
    const student = (name, rgm, polo, phone, email) => Number(psql(DB, `INSERT INTO "Students" (name, rgm, "poloId", phone, email, "createdAt", "updatedAt") VALUES ('${name}', '${rgm}', ${polo}, ${phone ? `'${phone}'` : "NULL"}, ${email ? `'${email}'` : "NULL"}, NOW() - interval '30 days', NOW()) RETURNING id`).split("\n")[0]);
    const S1 = student(NAMES[0], "10010001", poloA, "5569999990001", "um@exemplo.com");
    const S2 = student(NAMES[1], "10020002", poloA, null, "dois@exemplo.com");
    const S3 = student(NAMES[2], "10030003", poloA, null, "tres@exemplo.com");
    const S4 = student(NAMES[3], "20010001", poloB, null, "quatro@exemplo.com");
    const S5 = student(NAMES[4], "10040004", poloA, null, null);
    // the contact of the number of S1 exists (it never wrote to us: the first message would be the confirmation, D3)
    psql(DB, `INSERT INTO "Contacts" (name, number, "createdAt", "updatedAt") VALUES ('${NAMES[0]}', '5569999990001', NOW(), NOW())`);
    const cycleA = `/billets/cycles/${MONTH}/${poloA}`;
    const cycleB = `/billets/cycles/${MONTH}/${poloB}`;
    const noNames = (label, text) => NAMES.forEach(n => assert(!String(text).includes(n), `${label} shows the name of a student`));

    console.log("\nPlano da instalação, área e configurações");
    await test("plano completo (INSTALL_PLAN ausente): sem configuração salva a área vem ligada; salvo \"false\" → 404; permissões e nada enviado", async () => {
      const sends = () => psql(DB, `SELECT (SELECT COUNT(*) FROM "BilletSends") || '|' || (SELECT COUNT(*) FROM "BilletBatches") || '|' || (SELECT COUNT(*) FROM "Messages" WHERE "financeBilletId" IS NOT NULL)`);
      assert(psql(DB, `SELECT COUNT(*) FROM "Settings" WHERE key = 'billets_enabled'`) === "0", "a billets_enabled setting exists before anyone saved it");
      // the plan turns the area on: the administrator and the coordination see it; the consultant and the tutor keep their refusals
      assert((await http.get("/billets/area", as(admin))).status === 204, "the plan did not turn the area on for the administrator");
      assert((await http.get("/billets/area", as(coord.token))).status === 204, "the coordination lost the area");
      assert((await http.get("/billets/area", as(consultor.token))).status === 403 && (await http.get("/billets", as(consultor.token))).status === 403, "a consultant reads the area");
      assert((await http.get("/billets/area", as(tutorQa.token))).status === 403 && (await http.get("/billets/mine", as(tutorQa.token))).status === 200, "the tutor's access changed");
      let s = await http.get("/billet-settings", as(admin));
      assert(s.status === 200 && s.data.switches.billets_enabled === true && s.data.switchSources.billets_enabled === "plano" && s.data.plan.id === "completo" && s.data.plan.known === true, `plan: ${show(s)}`);
      // the switches that send or need a legal text are not in the plan: still off
      assert(!s.data.switches.billets_templates_enabled && !s.data.switches.finance_consent_in_form && !s.data.switches.billets_qr_fallback, `others: ${show(s)}`);
      const p = await http.get("/install-plan", as(admin));
      assert(p.status === 200 && p.data.plan.id === "completo" && p.data.modules.some(m => m.id === "boletos" && m.on === true && m.source === "plano" && m.inPlan === true), `install-plan: ${show(p)}`);
      for (const t of [coord.token, consultor.token, tutorQa.token]) assert((await http.get("/install-plan", as(t))).status === 403, "the plan is read by someone who is not the administrator");
      assert(sends() === "0|0|0", `something was sent without an approved batch: ${sends()}`);
      // saved "false" wins over the plan: 404 for everyone
      s = await http.put("/billet-settings", { switches: { billets_enabled: false } }, as(admin));
      assert(s.status === 200 && s.data.switches.billets_enabled === false && s.data.switchSources.billets_enabled === "salvo", `off: ${show(s)}`);
      for (const t of [admin, coord.token, consultor.token]) assert((await http.get("/billets", as(t))).status === 404, "the area answered while off");
      assert((await http.get("/billets/area", as(admin))).status === 404 && (await http.get("/billets/mine", as(tutorQa.token))).status === 404, "the menu check answered while off");
      assert((await http.get("/install-plan", as(admin))).data.modules.some(m => m.id === "boletos" && m.on === false && m.source === "salvo"), "install-plan after saving off");
      s = await http.get("/billet-settings", as(admin));
      assert(s.data.financeTerm.draft === true && s.data.currentStudentsDoc === "contrato de matrícula" && s.data.approvers === 2, `settings: ${show(s)}`);
      assert(JSON.stringify(s.data.activeStatuses) === '["0"]' && JSON.stringify(s.data.defaultActiveStatuses) === '["0"]', `active by default: ${show(s)}`);
      assert((await http.get("/billet-settings", as(coord.token))).status === 403 && (await http.put("/billet-settings", { switches: { billets_enabled: true } }, as(coord.token))).status === 403, "the coordination reads or changes the settings");
      assert((await http.get("/billet-settings", as(consultor.token))).status === 403, "a consultant reads the settings");
      assert(sends() === "0|0|0", `something was sent: ${sends()}`);
    });

    await test("nunca por QR Code; o termo em rascunho não vai para a ficha; o termo aprovado vai", async () => {
      let r = await http.put("/billet-settings", { switches: { billets_qr_fallback: true } }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_QR_FALLBACK", `qr: ${show(r)}`);
      r = await http.put("/billet-settings", { switches: { finance_consent_in_form: true } }, as(admin));
      assert(r.status === 409 && r.data.error === "ERR_CONSENT_TERM_DRAFT", `draft term: ${show(r)}`);
      r = await http.post("/billet-settings/consent-term", { version: "1", text: "curto" }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_CONSENT_TERM", `short text: ${show(r)}`);
      r = await http.post("/billet-settings/consent-term", { version: "1", text: "Texto de exemplo do termo de aceite dos boletos, para o teste." }, as(admin));
      assert(r.status === 200 && r.data.version === "1", `term: ${show(r)}`);
      r = await http.post("/billet-settings/consent-term", { version: "1", text: "Outro texto de exemplo do termo de aceite dos boletos." }, as(admin));
      assert(r.status === 409 && r.data.error === "ERR_CONSENT_TERM_VERSION_EXISTS", `same version: ${show(r)}`);
      r = await http.put("/billet-settings", { switches: { finance_consent_in_form: true, billets_enabled: true }, activeStatuses: ["0", "0", " "] }, as(admin));
      assert(r.status === 200 && r.data.switches.finance_consent_in_form && r.data.switches.billets_enabled && JSON.stringify(r.data.activeStatuses) === '["0"]', `on: ${show(r)}`);
      assert(r.data.financeTerm.version === "1" && r.data.financeTerm.draft === false, "the approved term is not the current one");
    });

    await test("ESP-024 D.1 e D.2: o consultor tem 403 em toda rota de boleto; o tutor só lê o dele; nenhuma tabela de taxa, divisão, repasse ou comissão liga a boleto", async () => {
      // the routes as the router file lists them (the area is on here)
      const text = fs.readFileSync(path.join(ROOT, "src/routes/billetRoutes.ts"), "utf8");
      const routes = [...text.matchAll(/^r\.(get|post|put|delete|patch)\(\s*"([^"]+)"/gm)].map(m => ({ method: m[1], url: m[2].replace(":month", MONTH).replace(/:\w+/g, "1") }));
      assert(routes.length > 30, `only ${routes.length} routes found`);
      assert((await http.get("/billets/area", as(admin))).status === 204, "the area is not on for the sweep");
      const failures = [];
      for (const r of routes) {
        for (const [who, token] of [["consultor", consultor.token], ["tutor", tutorQa.token]]) {
          if (who === "tutor" && r.url === "/billets/mine") continue;
          const x = await http[r.method](r.url, ...(r.method === "get" || r.method === "delete" ? [as(token)] : [{}, as(token)])); // eslint-disable-line no-await-in-loop
          if (x.status !== 403) failures.push(`${who} ${r.method.toUpperCase()} ${r.url}: ${x.status}`);
        }
      }
      assert(failures.length === 0, `roles without 403: ${failures.join(" | ")}`);
      assert((await http.get("/billets/mine", as(consultor.token))).status === 403, "mine: the consultant");
      assert((await http.get("/billets/mine", as(tutorQa.token))).status === 200, "mine: the tutor lost it");
      for (const t of [admin, coord.token]) assert((await http.get("/billets/mine", as(t))).status === 403, "mine answers to someone who is not a tutor");
      // no table, column or key of fee, split, commission or repasse is tied to a slip
      const words = "(commission|comiss|split|payout|repasse|fee|wallet|platform|royalt)";
      assert(psql(DB, `SELECT COALESCE(to_regclass('"BilletSplits"')::text, 'none')`) === "none", "BilletSplits exists");
      const tablesOfBillets = psql(DB, `SELECT string_agg(DISTINCT t.relname, ',') FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_class f ON f.oid = c.confrelid WHERE c.contype = 'f' AND f.relname = 'Billets'`);
      assert(!new RegExp(words, "i").test(tablesOfBillets || ""), `a table of fee/split/commission points at Billets: ${tablesOfBillets}`);
      const billetColumns = psql(DB, `SELECT string_agg(table_name || '.' || column_name, ',') FROM information_schema.columns WHERE table_schema = 'public' AND table_name LIKE 'Billet%' AND column_name ~* '${words}'`);
      assert(!billetColumns, `a slip table has a fee/split/commission column: ${billetColumns}`);
      const outside = psql(DB, `SELECT string_agg(table_name || '.' || column_name, ',') FROM information_schema.columns WHERE table_schema = 'public' AND table_name !~ '^Billet' AND table_name ~* '${words}|Payments?$' AND column_name ~* '^(finance)?billetId$'`);
      assert(!outside, `a fee/payment table refers to a slip: ${outside}`);
    });
    await test("ficha de matrícula: o aceite dos boletos é uma caixa própria, com a versão e o hash do termo", async () => {
      const lead = await http.post("/leads", { name: "Lead Ficha Exemplo", email: "lead.ficha@exemplo.com" }, as(admin));
      assert([200, 201].includes(lead.status) && lead.data.lead, `lead: ${show(lead)}`);
      const leadId = lead.data.lead.id;
      const made = await http.post(`/leads/${leadId}/enrollment-form`, {}, as(admin));
      const token = String(made.data.link || "").split("/ficha/")[1];
      assert(token, `form: ${show(made)}`);
      let v = (await http.get(`/ficha-publica/${token}`)).data;
      assert(v.financeConsent && v.financeConsent.version === "1" && v.financeConsent.given === false && /boletos/i.test(v.financeConsent.text), `public view: ${JSON.stringify(v.financeConsent)}`);
      assert(v.ready === false && v.missing.includes("Aceite de boletos e avisos financeiros"), `missing: ${JSON.stringify(v.missing)}`);
      // the consent of the data (LGPD) does not give the financial one
      v = (await http.put(`/ficha-publica/${token}`, { consent: true })).data;
      assert(v.financeConsent.given === false, "the LGPD agreement gave the financial consent");
      v = (await http.put(`/ficha-publica/${token}`, { financeConsent: true })).data;
      assert(v.financeConsent.given === true && !v.missing.includes("Aceite de boletos e avisos financeiros"), `after the box: ${JSON.stringify(v.financeConsent)}`);
      const row = psql(DB, `SELECT "financeCommsTermVersion" || '|' || length("financeCommsTermHash") || '|' || ("financeCommsConsentAt" IS NOT NULL) FROM "EnrollmentForms" WHERE "leadId" = ${leadId}`);
      assert(row === "1|64|true", `kept: ${row}`);
      const staff = (await http.get(`/leads/${leadId}/enrollment-form`, as(admin))).data;
      assert(staff.financeCommsTermVersion === "1" && staff.financeCommsConsentAt, `staff view: ${JSON.stringify(staff).slice(0, 200)}`);
      // with the switch off the form is as before
      await http.put("/billet-settings", { switches: { finance_consent_in_form: false } }, as(admin));
      assert(!("financeConsent" in (await http.get(`/ficha-publica/${token}`)).data), "the box shows with the switch off");
    });

    await test("conta de aprovador só por aprovador (criar e trocar o e-mail)", async () => {
      let r = await http.post("/users", { name: "Dono", email: "dono@x.com", password: "senha123", role: "admin", profile: "admin" }, as(admin));
      assert(r.status === 403 && r.data.error === "ERR_BILLET_APPROVER_ACCOUNT", `create approver: ${show(r)}`);
      r = await http.put(`/users/${consultor.id}`, { email: "DONO2@x.com" }, as(admin));
      assert(r.status === 403 && r.data.error === "ERR_BILLET_APPROVER_ACCOUNT", `email to an approver's: ${show(r)}`);
      assert(psql(DB, `SELECT email FROM "Users" WHERE id = ${consultor.id}`) === "consultor@x.com", "the e-mail changed");
    });
    // the owner's account, made by the system (the path of the installation, not of a request)
    psql(DB, `INSERT INTO "Users" (name, email, "passwordHash", profile, role, "createdAt", "updatedAt") SELECT 'Dono Teste', 'dono@x.com', "passwordHash", 'admin', 'admin', NOW(), NOW() FROM "Users" WHERE email = 'admin@whaticket.com'`);
    const dono = (await http.post("/auth/login", { email: "dono@x.com", password: "admin" })).data.token;
    assert(dono, "the approver cannot log in");

    console.log("\nParte 1: situação do SIAA e PDFs");
    const relA = relation("1893", [
      row(4, "10010001", NAMES[0], "11900000099", "um@exemplo.com", "0", "Em Curso"),
      row(5, "10020002", NAMES[1], "69999990002.0", "dois@exemplo.com", "3", "Trancado"),
      row(6, "10030003", NAMES[2], "", "tres@exemplo.com", "0", "Em Curso"),
      row(7, "10040004", NAMES[4], "", "", "0", "Em Curso"),
      row(8, "10050005", NAMES[5], "5511900000006", "seis@exemplo.com", "0", "Em Curso"),
      row(9, "10060006", NAMES[6], "11900000007", "sete@exemplo.com", "", "Formado"),
      row(10, "", "Sem RGM Exemplo", "11900000010", "", "0", "Em Curso"),
      row(11, "10050005", NAMES[5], "5511900000006", "seis@exemplo.com", "0", "Em Curso"),
      row(12, "10070007", "", "11900000012", "", "0", "Em Curso")
    ]);
    const countOf = table => psql(DB, `SELECT COUNT(*) FROM "${table}"`);
    await test("o código SIAA de cada polo: só o administrador, só dígitos, sem repetir; sem ele a relação não entra", async () => {
      // a polo without the code cannot be selected, so its relation never enters; the refusal writes nothing (not even an empty cycle)
      let r = await http.post(`${cycleA}/statuses`, relA, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_POLO_NOT_SELECTED", `without a code: ${show(r)}`);
      assert(countOf("BilletCycles") === "0", "a refused import made a cycle");
      assert((await http.put("/billet-settings/polo-codes", { codes: { [poloA]: "1893" } }, as(coord.token))).status === 403, "the coordination sets a code");
      r = await http.put("/billet-settings/polo-codes", { codes: { [poloA]: "18a3" } }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_POLO_CODE", `letters: ${show(r)}`);
      r = await http.put("/billet-settings/polo-codes", { codes: { [poloA]: "1893", [poloB]: "1893" } }, as(admin));
      assert(r.status === 409 && r.data.error === "ERR_BILLET_POLO_CODE_TAKEN", `the same code twice: ${show(r)}`);
      r = await http.put("/billet-settings/polo-codes", { codes: { [poloA]: "1959", [poloB]: "1893" } }, as(admin));
      assert(r.status === 200, `codes: ${show(r)}`);
      // a swap of codes between two polos (the unique index never trips)
      r = await http.put("/billet-settings/polo-codes", { codes: { [poloA]: "1893", [poloB]: "1959" } }, as(admin));
      const code = id => (r.data.polos.find(p => p.id === id) || {}).siaaCode;
      assert(r.status === 200 && code(poloA) === "1893" && code(poloB) === "1959", `swap: ${show(r)}`);
      // the polos screens: the code of the SIAA goes to the administrator alone (not to the coordination, not in the answer of an edit)
      const mine = x => x.find(p => p.id === poloA) || {};
      assert(mine((await http.get("/polos", as(admin))).data).siaaCode === "1893", "the administrator lost the code");
      const seen = (await http.get("/polos", as(coord.token))).data;
      assert(seen.length > 0 && seen.every(p => !("siaaCode" in p) && !("efiPayeeCode" in p)), `the coordination reads a code: ${JSON.stringify(seen).slice(0, 200)}`);
      const edited = await http.put(`/polos/${poloA}`, { name: mine(seen).name }, as(coord.token));
      assert(edited.status === 200 && !("siaaCode" in edited.data), `the answer of the coordination's edit: ${show(edited)}`);
      assert(psql(DB, `SELECT "siaaCode" FROM "Polos" WHERE id = ${poloA}`) === "1893", "the edit changed the code");
    });

    const monthUrl = `/billets/months/${MONTH}`;
    await test("2B: seleção dos polos do mês: nada marcado de início, só o administrador marca, polo sem código fica fora; polo não marcado não importa", async () => {
      let r = await http.get(`${monthUrl}/polos`, as(admin));
      assert(r.status === 200 && r.data.term === "2027/1" && r.data.polos.length === 3 && r.data.polos.every(p => p.selected === false && p.imported === null), `start: ${show(r)}`);
      assert(r.data.polos.find(p => p.id === poloC).siaaCode === "", "the polo without a code");
      // the coordination reads only its polo and never selects
      r = await http.get(`${monthUrl}/polos`, as(coord.token));
      assert(r.status === 200 && r.data.polos.length === 1 && r.data.polos[0].id === poloA, `coordination reads: ${show(r)}`);
      assert((await http.put(`${monthUrl}/selection`, { poloIds: [poloA] }, as(coord.token))).status === 403, "the coordination selects");
      assert((await http.get(`${monthUrl}/polos`, as(consultor.token))).status === 403, "a consultant reads the polos");
      // a polo not selected: the relation, the PDFs and the batch are refused, nothing is written (the upload is erased)
      const before = `${countOf("Students")}|${countOf("BilletImports")}|${countOf("Billets")}`;
      r = await http.post(`${cycleA}/statuses`, relA, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_POLO_NOT_SELECTED", `import not selected: ${show(r)}`);
      r = await upload(`${cycleA}/pdfs`, [["a.pdf", slip("10010001", "199,00", "10/03/2027")]], admin);
      assert(r.status === 400 && r.data.error === "ERR_BILLET_POLO_NOT_SELECTED", `pdfs not selected: ${show(r)}`);
      r = await http.post(`${cycleA}/batches`, { kind: "mensal" }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_POLO_NOT_SELECTED", `batch not selected: ${show(r)}`);
      assert(before === `${countOf("Students")}|${countOf("BilletImports")}|${countOf("Billets")}`, "a polo not selected wrote something");
      assert(countOf("BilletCycles") === "0", "a refused call made an empty cycle (auditoria final #316, item 2)");
      assert(tmpFiles().length === 0, `uploads left in the temporary folder: ${tmpFiles().join(", ")}`);
      // the polo without the code of the SIAA cannot be selected; an unknown polo neither; nothing is written
      r = await http.put(`${monthUrl}/selection`, { poloIds: [poloA, poloC] }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_SELECT_NO_SIAA_CODE" && JSON.stringify(r.data.data.poloIds) === JSON.stringify([poloC]), `no code: ${show(r)}`);
      r = await http.put(`${monthUrl}/selection`, { poloIds: [poloA, 999999] }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_SELECT_POLO", `unknown polo: ${show(r)}`);
      assert(psql(DB, `SELECT COUNT(*) FROM "BilletCycles" WHERE selected`) === "0", "a refused selection was kept");
      // selected, with who and when
      r = await http.put(`${monthUrl}/selection`, { poloIds: [poloA, poloB] }, as(admin));
      const sel = id => r.data.polos.find(p => p.id === id);
      assert(r.status === 200 && sel(poloA).selected && sel(poloB).selected && !sel(poloC).selected && sel(poloA).selectedAt && sel(poloA).selectedBy, `select: ${show(r)}`);
      assert(psql(DB, `SELECT COUNT(*) FROM "BilletCycles" WHERE selected AND "selectedBy" IS NOT NULL AND "selectedAt" IS NOT NULL AND term = '2027/1'`) === "2", "the selection is not recorded");
    });

    await test("relação do SIAA (JSON): situação, contato e alunos novos; resumo só com contagens e linhas", async () => {
      const mailsBefore = smtp.inbox.length;
      const r = await http.post(`${cycleA}/statuses`, relA, as(admin));
      assert(r.status === 200, `import: ${show(r)}`);
      const d = r.data;
      assert(d.read === 6 && d.ignored === 3 && d.active === 4 && d.created === 2 && d.updated === 4 && d.invalidPhone === 2 && d.noEmail === 1 && d.replaced === false, `summary: ${show(r)}`);
      assert(d.byStatus["0 - Em Curso"] === 4 && d.byStatus["3 - Trancado"] === 1 && d.byStatus.Formado === 1, `by status: ${JSON.stringify(d.byStatus)}`);
      assert(JSON.stringify(d.divergences) === '[{"line":4,"field":"celular"}]', `divergences: ${JSON.stringify(d.divergences)}`);
      // the contract (Shared/tecnologia/contrato_importacao_boletos.md): lines refused in "errors", lines written with a remark in
      // "warnings", each one with the line the reader sent and a code, never a value
      assert(JSON.stringify(d.errors) === JSON.stringify([{ line: 10, code: "rgm_invalido" }, { line: 11, code: "rgm_repetido" }, { line: 12, code: "rgm_novo_sem_nome" }]), `errors: ${JSON.stringify(d.errors)}`);
      assert(JSON.stringify(d.warnings) === JSON.stringify([{ line: 6, code: "celular_invalido" }, { line: 7, code: "celular_invalido" }]), `warnings: ${JSON.stringify(d.warnings)}`);
      assert(d.movedPolo === 0 && !("lines" in d), `old fields: ${show(r)}`);
      noNames("the summary", JSON.stringify(d));
      assert(!/1190000|exemplo\.com|100[0-9]000[0-9]/.test(JSON.stringify(d)), "the summary shows a mobile, an e-mail or an RGM");
      // the mobile of the CRM is kept (the difference is listed); an empty one is filled; a number of Excel keeps every digit
      assert(psql(DB, `SELECT phone FROM "Students" WHERE id = ${S1}`) === "5569999990001", "the mobile of the CRM changed");
      assert(psql(DB, `SELECT phone FROM "Students" WHERE id = ${S2}`) === "+5569999990002", "the empty mobile was not filled");
      assert(psql(DB, `SELECT "siaaStatusCode" || '|' || "siaaStatusText" || '|' || "siaaTerm" FROM "Students" WHERE id = ${S2}`) === "3|Trancado|2027/1", "the status of the SIAA");
      // the new students: in the polo, with no access to the portal sent and no e-mail
      assert(psql(DB, `SELECT COUNT(*) FROM "Students" WHERE rgm IN ('10050005', '10060006') AND "poloId" = ${poloA} AND "accessSentAt" IS NULL`) === "2", "the new students");
      assert(psql(DB, `SELECT COUNT(*) FROM "Students" WHERE rgm = '10070007' OR name = 'Sem RGM Exemplo'`) === "0", "an ignored line became a student");
      await sleep(500);
      assert(smtp.inbox.length === mailsBefore, "the import sent an e-mail");
      assert(psql(DB, `SELECT COUNT(*) || '|' || MAX(term) || '|' || MAX("siaaCode") FROM "BilletImports"`) === "1|2027/1|1893", "the import is not recorded");
      assert((await http.post(`${cycleB}/statuses`, relation("1959", [row(4, "20010001", NAMES[3], "", "quatro@exemplo.com", "0", "Em Curso")]), as(admin))).data.active === 1, "polo B");
      const v = await http.get(cycleA, as(admin));
      assert(v.status === 200 && v.data.counts.active === 4, `counts: ${JSON.stringify(v.data.counts)}`);
      assert(v.data.students.find(s => s.id === S2).active === false, "a locked student counts as active");
      assert(v.data.pending.some(p => p.studentId === S3 && p.reason === "celular inválido ou vazio"), `pending: ${JSON.stringify(v.data.pending)}`);
    });

    await test("relação recusada inteira: outro polo, cópia, mesmo semestre, campo a mais (CPF), arquivo; substituir fica registrado", async () => {
      const before = `${countOf("Students")}|${countOf("BilletImports")}|${psql(DB, `SELECT COALESCE(SUM(length(phone)), 0) FROM "Students"`)}`;
      let r = await http.post(`${cycleB}/statuses`, relA, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_IMPORT_POLO" && r.data.data.detail === "a planilha é do polo 1893", `another polo: ${show(r)}`);
      r = await http.post(`${cycleA}/statuses`, relA, as(admin));
      assert(r.status === 409 && r.data.error === "ERR_BILLET_IMPORT_REPEATED", `the same file: ${show(r)}`);
      r = await http.post(`${cycleA}/statuses`, relation("1893", relA.rows.slice(0, 3), "outro"), as(admin));
      assert(r.status === 409 && r.data.error === "ERR_BILLET_IMPORT_REPEATED", `the same semester: ${show(r)}`);
      r = await http.post(`${cycleA}/statuses`, { ...relation("1893", relA.rows, "x"), term: "2026/3" }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_IMPORT_TERM", `term: ${show(r)}`);
      // C: the relation of another semester (right format) would rewrite the status of everybody: refused whole
      const statusesBefore = psql(DB, `SELECT string_agg(coalesce("siaaStatusCode", '') || coalesce("siaaTerm", ''), ',' ORDER BY id) FROM "Students"`);
      r = await http.post(`${cycleA}/statuses`, { ...relation("1893", relA.rows, "velha", "2026/2"), replace: true }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_IMPORT_TERM_CYCLE" && r.data.data.expected === "2027/1", `another semester: ${show(r)}`);
      assert(statusesBefore === psql(DB, `SELECT string_agg(coalesce("siaaStatusCode", '') || coalesce("siaaTerm", ''), ',' ORDER BY id) FROM "Students"`), "another semester rewrote the statuses");
      // B: a key outside the contract (the old "semester") refuses the body
      const { term: _t, ...noTerm } = relation("1893", relA.rows, "sem");
      r = await http.post(`${cycleA}/statuses`, { ...noTerm, semester: "2027/1" }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_IMPORT_FIELDS" && r.data.data.detail === "semester", `semester: ${show(r)}`);
      r = await http.post(`${cycleA}/statuses`, { ...relA, fileSha256: "abc" }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_IMPORT_SHA", `sha: ${show(r)}`);
      r = await http.post(`${cycleA}/statuses`, relation("1893", [{ ...relA.rows[0], cpf: "01234567891" }], "cpf"), as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_IMPORT_FIELDS" && r.data.data.detail === "cpf" && !JSON.stringify(r.data).includes("01234567891"), `cpf: ${show(r)}`);
      const f = new FormData();
      f.append("files", Buffer.from("RGM;Situacao"), { filename: "WACDREL19-1.csv", contentType: "text/csv" });
      r = await http.post(`${cycleA}/statuses`, f, { headers: { ...f.getHeaders(), Authorization: `Bearer ${admin}` } });
      assert(r.status === 415 && r.data.error === "ERR_BILLET_IMPORT_JSON", `a file: ${show(r)}`);
      const after = `${countOf("Students")}|${countOf("BilletImports")}|${psql(DB, `SELECT COALESCE(SUM(length(phone)), 0) FROM "Students"`)}`;
      assert(before === after, `a refused relation wrote something: ${before} -> ${after}`);
      assert(!psql(DB, `SELECT string_agg(t::text, '') FROM "Students" t`).includes("01234567891"), "the CPF was kept");
      // "substituir": the same polo and semester again, recorded with the one it replaces
      r = await http.post(`${cycleA}/statuses`, { ...relation("1893", relA.rows, "v2"), replace: true }, as(admin));
      assert(r.status === 200 && r.data.replaced === true && r.data.created === 0 && r.data.updated === 6, `replace: ${show(r)}`);
      assert(psql(DB, `SELECT COUNT(*) FROM "BilletImports" b JOIN "BilletImports" p ON p.id = b."replacesId" WHERE b."cycleId" = p."cycleId"`) === "1", "the replacement is not recorded");
    });

    await test("a coordenação só lê o próprio polo; o consultor não entra", async () => {
      assert((await http.get(cycleA, as(coord.token))).status === 200, "coordination reads its polo");
      assert((await http.get(cycleB, as(coord.token))).status === 404, "coordination reads another polo");
      assert((await http.post(`${cycleA}/statuses`, relA, as(coord.token))).status === 403, "coordination imports");
      assert((await http.post(`${cycleA}/statuses`, relA, as(consultor.token))).status === 403, "a consultant imports");
      assert((await http.get("/billets", as(consultor.token))).status === 403 && (await http.get(cycleA, as(consultor.token))).status === 403, "a consultant enters");
      assert((await http.get("/billets/area", as(consultor.token))).status === 403 && (await http.get("/billets/area", as(coord.token))).status === 204, "the menu check of the area");
      const ov = await http.get("/billets", as(coord.token));
      assert(ov.status === 200 && ov.data.polos.length === 1 && ov.data.polos[0].id === poloA && ov.data.me.admin === false, `overview: ${show(ov)}`);
    });

    const P1 = slip("10010001", "199,00", "10/03/2027");
    let ids = {};
    await test("PDFs: conferidos, para conferir, bloqueados e recusados (um .zip também)", async () => {
      const zip = new JSZip();
      zip.file("lote/10040004.pdf", slip("10040004", "199,00", "10/03/2027"));
      zip.file("__MACOSX/lote/._10040004.pdf", "lixo");
      const zbuf = await zip.generateAsync({ type: "nodebuffer" });
      const r = await upload(`${cycleA}/pdfs`, [
        ["a.pdf", P1], ["b.pdf", slip("10020002", "199,00", "10/03/2027")], ["a-copia.pdf", P1], ["10030003.pdf", simplePdf([], { drawOnly: true })],
        ["outro-polo.pdf", slip("20010001", "199,00", "10/03/2027")], ["js.pdf", Buffer.from("%PDF-1.4\n1 0 obj<</S/JavaScript/JS(app.alert(1))>>endobj\n%%EOF")],
        ["texto.pdf", Buffer.from("não é PDF")], ["lote.zip", zbuf, "application/zip"]
      ], admin);
      assert(r.status === 200 && r.data.accepted === 6 && r.data.refused.length === 2, `import: ${show(r)}`);
      assert(r.data.byStatus.ok === 2 && r.data.byStatus.conferir === 2 && r.data.byStatus.bloqueado === 2, `by status: ${JSON.stringify(r.data.byStatus)} ${JSON.stringify((await http.get(cycleA, as(admin))).data.billets.map(b => [b.studentId, b.check, b.reason, b.rgm, b.amountCents, b.dueDate]))}`);
      const v = (await http.get(cycleA, as(admin))).data;
      const of = sid => v.billets.find(b => b.studentId === sid && b.kind === "mensal");
      ids = { p1: of(S1).id, p2: of(S2).id, img: of(S3).id, zip: of(S5).id, blocked: v.billets.filter(b => b.check === "bloqueado").map(b => b.id) };
      assert(of(S1).check === "ok" && of(S1).amountCents === 19900 && of(S1).dueDate === "2027-03-10", `S1: ${JSON.stringify(of(S1))}`);
      assert(of(S2).check === "conferir" && /ativos/.test(of(S2).reason), `S2: ${JSON.stringify(of(S2))}`);
      assert(of(S3).check === "conferir" && of(S3).rgm === null, `the PDF without text: ${JSON.stringify(of(S3))}`);
      assert(of(S5).check === "ok", "the PDF of the zip");
      assert(ids.blocked.length === 2 && v.billets.filter(b => b.check === "bloqueado").every(b => b.studentId === null), "a blocked PDF belongs to somebody");
      // kept outside the public folder, readable only by the owner of the process
      const files = execFileSync("find", [BILLETS_DIR, "-type", "f"]).toString().trim().split("\n").filter(Boolean);
      assert(files.length === 6, `files on disk: ${files.length}`);
      files.forEach(f => assert((fs.statSync(f).mode & 0o777) === 0o600, `mode of ${f}: ${(fs.statSync(f).mode & 0o777).toString(8)}`));
      assert(!files.some(f => /\/public\//.test(f)), "a PDF in the public folder");
    });

    await test("D: PDFs enviados numa chamada que falha antes da leitura não ficam na pasta temporária", async () => {
      const pdfFile = [["x.pdf", slip("10010001", "199,00", "10/03/2027")]];
      assert(tmpFiles().length === 0, `the temporary folder is not empty before: ${tmpFiles().join(", ")}`);
      let r = await upload(`/billets/cycles/2027-13/${poloA}/pdfs`, pdfFile, admin);
      assert(r.status === 400 && r.data.error === "ERR_BILLET_MONTH", `bad month: ${show(r)}`);
      r = await upload(`${cycleA}/students/999999/pdf`, pdfFile, admin);
      assert(r.status === 404, `unknown student: ${show(r)}`);
      r = await upload("/billets/items/999999/pdf", pdfFile, admin);
      assert(r.status === 404, `unknown slip: ${show(r)}`);
      r = await upload(`/billets/cycles/${MONTH}/${poloC}/pdfs`, pdfFile, admin);
      assert(r.status === 400 && r.data.error === "ERR_BILLET_POLO_NOT_SELECTED", `polo not selected: ${show(r)}`);
      await sleep(200);
      assert(tmpFiles().length === 0, `uploads left in the temporary folder: ${tmpFiles().join(", ")}`);
    });

    await test("zip: o tamanho real do PDF é medido ao abrir, não o que o zip declara", async () => {
      // a "PDF" of 3 MB that compresses to almost nothing, with the sizes of the zip changed to say 1 KB
      const big = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(3 * 1024 * 1024, 0x20), Buffer.from("\n%%EOF")]);
      const z = new JSZip();
      z.file("10020002.pdf", big, { compression: "DEFLATE" });
      const buf = await z.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
      // local header (offset 22) and central directory (offset 24) of the only entry: uncompressed size → 1024
      buf.writeUInt32LE(1024, 22);
      const cd = buf.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
      buf.writeUInt32LE(1024, cd + 24);
      const before = countOf("Billets");
      const r = await upload(`${cycleA}/pdfs`, [["bomba.zip", buf, "application/zip"]], admin);
      assert(r.status === 200 && r.data.accepted === 0 && r.data.refused.length === 1 && /2 MB/.test(r.data.refused[0].reason), `zip: ${show(r)}`);
      assert(countOf("Billets") === before, "the big PDF was kept");
      assert(tmpFiles().length === 0, "the zip stayed in the temporary folder");
    });

    await test("o PDF só com login e do polo, nunca em cache", async () => {
      const r = await http.get(`/billets/items/${ids.p1}/pdf`, { ...as(admin), responseType: "arraybuffer" });
      assert(r.status === 200 && r.headers["content-type"] === "application/pdf" && /no-store/.test(r.headers["cache-control"]) && Buffer.from(r.data).equals(P1), `pdf: ${r.status} ${r.headers["content-type"]} ${r.headers["cache-control"]}`);
      assert((await http.get(`/billets/items/${ids.p1}/pdf`)).status === 401, "without login");
      for (const u of ["/billets/items/x/pdf", "/billets/batches/undefined", "/billets/items/1.5/pdf"]) assert((await http.get(u, as(admin))).status === 404, `a bad id: ${u}`);
      assert((await http.get(`/billets/items/${ids.p1}/pdf`, as(consultor.token))).status === 403, "a consultant");
      assert((await http.get(`/billets/items/${ids.p1}/pdf`, as(coord.token))).status === 200, "the coordination of the polo");
      const b = await upload(`${cycleB}/pdfs`, [["n.pdf", slip("20010001", "150,00", "10/03/2027")]], admin);
      assert(b.status === 200 && b.data.byStatus.ok === 1, `polo B: ${show(b)}`);
      const idB = (await http.get(cycleB, as(admin))).data.billets[0].id;
      assert((await http.get(`/billets/items/${idB}/pdf`, as(coord.token))).status === 404, "the coordination reads the PDF of another polo");
    });

    await test("conferir à mão e ajustar o aluno (sempre com motivo)", async () => {
      let r = await http.put(`/billets/items/${ids.img}/confirm`, { rgm: "10030003", amountCents: 15000, dueDate: "2027-03-15" }, as(admin));
      assert(r.status === 200, `confirm: ${show(r)}`);
      r = await http.put(`/billets/items/${ids.blocked[0]}/confirm`, { rgm: "10030003", amountCents: 15000, dueDate: "2027-03-15" }, as(admin));
      assert(r.status === 409 && r.data.error === "ERR_BILLET_BLOCKED", `blocked: ${show(r)}`);
      r = await http.put(`/billets/items/${ids.p2}/confirm`, { rgm: "20010001", amountCents: 19900, dueDate: "2027-03-10" }, as(admin));
      assert(r.status === 409 && r.data.error === "ERR_BILLET_OTHER_POLO", `other polo: ${show(r)}`);
      r = await http.put(`/billets/items/${ids.p2}/confirm`, { rgm: "10020002", amountCents: 19900, dueDate: "2027-03-10" }, as(admin));
      assert(r.status === 409 && r.data.error === "ERR_BILLET_NOT_ACTIVE", `not active: ${show(r)}`);
      assert((await http.put(`/billets/items/${ids.img}/confirm`, { rgm: "10030003", amountCents: 15000, dueDate: "2027-03-15" }, as(coord.token))).status === 403, "the coordination confirms");
      r = await http.put(`/billets/students/${S2}/active`, { active: true, note: "ok" }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_ADJUST_NOTE", `short note: ${show(r)}`);
      const v = (await http.get(cycleA, as(admin))).data;
      assert(v.billets.find(b => b.id === ids.img).check === "ok" && v.billets.find(b => b.id === ids.img).confirmed, "the confirmed slip");
    });

    await test("sem boleto com motivo; PDF do acordo anexado à mão: sem RGM para conferir, com o RGM de outro aluno bloqueado", async () => {
      const S6 = Number(psql(DB, `SELECT id FROM "Students" WHERE rgm = '10050005'`));
      let v = (await http.get(cycleA, as(admin))).data;
      assert(v.counts.semBoleto === 1 && v.pending.some(p => p.studentId === S6 && p.reason === "sem boleto"), `before: ${JSON.stringify(v.counts)}`);
      const url = `${cycleA}/students/${S6}/no-billet`;
      let r = await http.put(url, {}, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_NO_BILLET_REASON", `no reason: ${show(r)}`);
      r = await http.put(url, { reason: "outro", note: "x" }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_NO_BILLET_REASON", `other without a note: ${show(r)}`);
      assert((await http.put(url, { reason: "acordo_sem_2a_via" }, as(coord.token))).status === 403, "the coordination marks");
      r = await http.put(url, { reason: "acordo_sem_2a_via" }, as(admin));
      assert(r.status === 200, `mark: ${show(r)}`);
      v = (await http.get(cycleA, as(admin))).data;
      const mine = () => v.billets.find(b => b.studentId === S6 && b.kind === "mensal");
      assert(mine().check === "sem_boleto" && mine().noBilletReason === "acordo_sem_2a_via" && v.counts.semBoletoMarcado === 1, `marked: ${JSON.stringify(mine())}`);
      assert(v.pending.some(p => p.studentId === S6 && p.reason === "sem boleto: acordo sem 2ª via"), `pending: ${JSON.stringify(v.pending.filter(p => p.studentId === S6))}`);
      assert((await http.put(`/billets/items/${mine().id}/confirm`, { rgm: "10050005", amountCents: 9900, dueDate: "2027-03-20" }, as(admin))).data.error === "ERR_BILLET_NO_PDF", "a slip without a PDF confirmed");
      // the agreement (ACORDO DDM) without a readable RGM stays with the student, to check
      r = await upload(`${cycleA}/students/${S6}/pdf`, [["acordo.pdf", simplePdf(["ACORDO DDM", "Vencimento: 20/03/2027", "Valor do documento: R$ 99,00"])]], admin);
      assert(r.status === 200 && r.data.check === "conferir", `agreement: ${show(r)}`);
      // with the RGM of another student: blocked, and the row of S6 stays as it was
      r = await upload(`${cycleA}/students/${S6}/pdf`, [["acordo2.pdf", slip("10010001", "99,00", "20/03/2027", ["ACORDO"])]], admin);
      assert(r.status === 200 && r.data.check === "bloqueado", `another's RGM: ${show(r)}`);
      v = (await http.get(cycleA, as(admin))).data;
      assert(mine().check === "conferir" && mine().noBilletReason === null && v.billets.find(b => b.id === r.data.id).studentId === null, `after: ${JSON.stringify(mine())}`);
      r = await http.put(url, { reason: "nao_existem_boletos" }, as(admin));
      assert(r.status === 409 && r.data.error === "ERR_BILLET_HAS_PDF", `no billet over a PDF: ${show(r)}`);
      r = await upload(`${cycleA}/students/${S6}/pdf`, [["x.pdf", Buffer.from("não é PDF")]], admin);
      assert(r.status === 400 && r.data.error === "ERR_BILLET_FILE", `not a PDF: ${show(r)}`);
    });

    console.log("\nESP-024 PR 10: RGMs ativos sem PDF");
    await test("6 e 92: a lista traz só os alunos ativos do polo marcado sem boleto conferido com PDF; a planilha leva só o RGM, é só do administrador e fica registrada", async () => {
      const url = `${cycleA}/without-pdf`;
      let r = await http.get(url, as(admin));
      assert(r.status === 200, `list: ${show(r)}`);
      // what the list must be, worked out from the view of the cycle: active students without a monthly slip "ok" that still has its file
      const view = (await http.get(cycleA, as(admin))).data;
      const hasPdf = sid => view.billets.some(b => b.studentId === sid && b.kind === "mensal" && b.check === "ok" && b.hasPdf);
      const expected = view.students.filter(x => x.active === true && !hasPdf(x.id)).map(x => x.rgm).sort();
      assert(expected.length >= 1 && JSON.stringify(r.data.students.map(x => x.rgm).sort()) === JSON.stringify(expected) && r.data.count === expected.length, `list: ${JSON.stringify(r.data.students)} expected ${JSON.stringify(expected)}`);
      assert(!r.data.students.some(x => x.id === S1 || x.id === S2 || x.id === S5), "a student with the PDF ok, or one not active, is listed");
      assert(r.data.students.every(x => ["sem_pdf", "conferir"].includes(x.state)) && r.data.withoutRgm === 0, `states: ${JSON.stringify(r.data.students)}`);
      // another polo's student never appears; a polo not marked is refused
      assert(!r.data.students.some(x => x.rgm === "20010001"), "a student of another polo is listed");
      assert((await http.get(`/billets/cycles/${MONTH}/${poloC}/without-pdf`, as(admin))).data.error === "ERR_BILLET_POLO_NOT_SELECTED", "a polo not marked");
      // who reads: the coordination of the polo (only its polo) and the approver; the consultant and the tutor do not
      assert((await http.get(url, as(coord.token))).status === 200, "the coordination of the polo");
      assert((await http.get(`${cycleB}/without-pdf`, as(coord.token))).status === 404, "the coordination read another polo");
      assert((await http.get(url, as(consultor.token))).status === 403 && (await http.get(url, as(tutorQa.token))).status === 403, "a consultant or a tutor read the list");
      // the spreadsheet: the administrator only (S-10), the RGM only, recorded
      const logs = () => psql(DB, `SELECT COUNT(*) FROM "BilletExportLogs"`);
      assert(logs() === "0", "an export is recorded before it happened");
      // an approver who is not an administrator (an account made by the system, as the owner's: never by a request)
      psql(DB, `INSERT INTO "Users" (name, email, "passwordHash", profile, role, "createdAt", "updatedAt") SELECT 'Aprovadora Dois', 'dono2@x.com', "passwordHash", 'user', 'consultor', NOW(), NOW() FROM "Users" WHERE email = 'admin@whaticket.com'`);
      const approver2 = (await http.post("/auth/login", { email: "dono2@x.com", password: "admin" })).data.token;
      assert(approver2, "the second approver cannot log in");
      assert((await http.get(url, as(approver2))).status === 200, "the approver does not read the list");
      for (const [label, t] of [["the coordination", coord.token], ["the approver", approver2], ["the consultant", consultor.token], ["the tutor", tutorQa.token]]) {
        assert((await http.get(`${url}.csv`, as(t))).status === 403, `${label} exported`);
      }
      assert(logs() === "0", "a refused export was recorded");
      r = await http.get(`${url}.csv`, { ...as(admin), responseType: "text" });
      assert(r.status === 200 && /text\/csv/.test(r.headers["content-type"]) && /attachment/.test(r.headers["content-disposition"]), `export: ${r.status} ${r.headers["content-type"]}`);
      const lines = String(r.data).replace(/^\uFEFF/, "").trim().split(/\r?\n/);
      assert(lines[0] === '"RGM"' && lines.length === expected.length + 1 && lines.slice(1).every(l => /^="\d+"$/.test(l)), `csv: ${JSON.stringify(lines)}`);
      expected.forEach(rgm => assert(String(r.data).includes(rgm), "an RGM is missing"));
      NAMES.forEach(n => assert(!String(r.data).includes(n), "the spreadsheet carries a name"));
      assert(!/@|1190000|5569/.test(String(r.data)), "the spreadsheet carries a phone or an e-mail");
      // one line recorded: who, polo, month, how many; never the RGMs
      assert(logs() === "1", `export log: ${logs()}`);
      assert(psql(DB, `SELECT "userId" = (SELECT id FROM "Users" WHERE email = 'admin@whaticket.com') AND "poloId" = ${poloA} AND month = '${MONTH}' AND kind = 'sem_pdf' AND rows = ${expected.length} FROM "BilletExportLogs"`) === "t", "the export log is wrong");
      expected.forEach(rgm => assert(!psql(DB, `SELECT string_agg(l::text, ' ') FROM "BilletExportLogs" l`).includes(rgm), "an RGM in the export log"));
      // the account of the second approver was made only for this test: the later tests start without it
      psql(DB, `DELETE FROM "Users" WHERE email = 'dono2@x.com'`);
    });

    console.log("\nOpt-in");
    await test("alunos atuais pelo contrato de matrícula: conta, confere o número visto e registra a origem", async () => {
      let r = await http.post("/billet-settings/current-students-opt-in", { confirm: false }, as(admin));
      assert(r.status === 200 && r.data.count === 7, `count: ${show(r)}`);
      r = await http.post("/billet-settings/current-students-opt-in", { confirm: true, expected: 6 }, as(admin));
      assert(r.status === 409 && r.data.error === "ERR_OPTIN_COUNT_CHANGED", `wrong count: ${show(r)}`);
      assert((await http.post("/billet-settings/current-students-opt-in", { confirm: true, expected: 7 }, as(coord.token))).status === 403, "the coordination registers");
      r = await http.post("/billet-settings/current-students-opt-in", { confirm: true, expected: 7 }, as(admin));
      assert(r.status === 200 && r.data.registered === 7, `register: ${show(r)}`);
      assert(psql(DB, `SELECT COUNT(*) FROM "Students" WHERE "whatsappOptInSource" = 'matricula_confirmada_dono_2026-12-04' AND "whatsappOptInDocRef" = 'contrato de matrícula' AND "whatsappOptInAt" IS NOT NULL`) === "7", "origin or document not recorded");
      assert((await http.post("/billet-settings/current-students-opt-in", { confirm: false }, as(admin))).data.count === 0, "a second run would register again");
      r = await http.put(`/billets/students/${S5}/opt-in`, { revoke: true }, as(admin));
      assert(r.status === 200 && psql(DB, `SELECT "whatsappOptInRevokedAt" IS NOT NULL FROM "Students" WHERE id = ${S5}`) === "t", "revoke");
      r = await http.put(`/billets/students/${S5}/opt-in`, { source: "admin", note: "" }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_OPTIN_NOTE", `manual without a note: ${show(r)}`);
    });

    console.log("\nParte 2: lote e aprovação");
    // while there are approvers of the slips, only an approver sets the e-mail of the system (G-01, R-1)
    await http.put("/mail/settings", { host: "127.0.0.1", port: SMTP_PORT, secure: false, user: "envio@x.com", fromName: "Teste", pass: "abcd efgh ijkl mnop" }, as(dono));
    let batchId;
    await test("o lote leva só boletos conferidos de alunos ativos, com o canal de cada um", async () => {
      const r = await http.post(`${cycleA}/batches`, { kind: "mensal" }, as(admin));
      assert(r.status === 201, `create: ${show(r)}`);
      batchId = r.data.id;
      const b = (await http.get(`/billets/batches/${batchId}`, as(admin))).data;
      assert(b.status === "rascunho" && b.items.length === 3, `items: ${JSON.stringify(b.items)}`);
      const it = sid => b.items.find(i => i.studentId === sid);
      // 2C: the default channel of the cycle is the tutor's QR number; S1 has no tutor → "sem canal" on the WhatsApp (never the confirmation
      // of the official number nor another number), the e-mail stays
      assert(it(S1).whatsapp === null && it(S1).email === true, `S1: ${JSON.stringify(it(S1))}`);
      assert(it(S3).whatsapp === null && it(S3).email === true, `S3: ${JSON.stringify(it(S3))}`);
      assert(!it(S5).whatsapp && !it(S5).email && it(S5).reason, `S5: ${JSON.stringify(it(S5))}`);
      assert(!b.items.some(i => i.studentId === S2), "a student not active is in the batch");
      assert(b.summary.students === 2 && b.summary.totalCents === 34900 && b.summary.leftOut === 1 && b.summary.confirmacao === 0 && b.summary.channel === "qr_tutor" && b.summary.semCanal === 1 && b.summary.mailConfigured === true && b.summary.officialNumber === false, `summary: ${JSON.stringify(b.summary)}`);
      const again = await http.post(`${cycleA}/batches`, { kind: "mensal" }, as(admin));
      assert(again.status === 409 && again.data.error === "ERR_BILLET_BATCH_EMPTY", `a second batch with the same slips: ${show(again)}`);
      assert((await http.post(`${cycleA}/batches`, { kind: "mensal" }, as(coord.token))).status === 403, "the coordination makes a batch");
      const cb = (await http.get(`/billets/batches/${batchId}`, as(coord.token))).data;
      assert(cb.sample.length === 0, "the coordination sees the sample");
    });

    await test("só o aprovador decide; aviso no sino e por e-mail só com contagens", async () => {
      let r = await http.post(`/billets/batches/${batchId}/decision`, { approve: true }, as(dono));
      assert(r.status === 409 && r.data.error === "ERR_BILLET_BATCH_NOT_WAITING", `before submit: ${show(r)}`);
      assert((await http.post(`/billets/batches/${batchId}/submit`, {}, as(coord.token))).status === 403, "the coordination submits");
      r = await http.post(`/billets/batches/${batchId}/submit`, {}, as(admin));
      assert(r.status === 200, `submit: ${show(r)}`);
      r = await http.post(`/billets/batches/${batchId}/decision`, { approve: true }, as(admin));
      assert(r.status === 403 && r.data.error === "ERR_BILLET_NOT_APPROVER", `admin decides: ${show(r)}`);
      assert((await http.post(`/billets/batches/${batchId}/decision`, { approve: true }, as(coord.token))).status === 403, "the coordination decides");
      r = await http.post(`/billets/batches/${batchId}/decision`, { approve: false, note: "x" }, as(dono));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_REJECT_REASON", `reject without a reason: ${show(r)}`);
      await waitFor(() => smtp.inbox.some(m => /^To: .*dono@x\.com/mi.test(m)), 15000, "the approval e-mail");
      const mail = smtp.inbox.find(m => /^To: .*dono@x\.com/mi.test(m));
      assert(mail.includes(`/boletos?lote=${batchId}`), "the e-mail has no link to the batch");
      noNames("the approval e-mail", mail);
      assert(!smtp.inbox.some(m => /^To: .*(admin@whaticket|coord@x|consultor@x)/mi.test(m)), "the e-mail went to someone who does not approve");
      const bell = psql(DB, `SELECT title || ' ' || coalesce(link, '') FROM "Notifications" WHERE "userId" = (SELECT id FROM "Users" WHERE email = 'dono@x.com')`);
      assert(bell.includes(`/boletos?lote=${batchId}`), `bell: ${bell}`);
      noNames("the bell", bell);
    });

    await test("mudou depois do envio para aprovação: a aprovação não vale e o lote volta para rascunho", async () => {
      // the opt-in of S1 is withdrawn: the destination changes, so the approval would be for another content
      await http.put(`/billets/students/${S1}/opt-in`, { revoke: true }, as(admin));
      let r = await http.post(`/billets/batches/${batchId}/decision`, { approve: true }, as(dono));
      assert(r.status === 409 && r.data.error === "ERR_BILLET_BATCH_CHANGED", `changed content approved: ${show(r)}`);
      let b = (await http.get(`/billets/batches/${batchId}`, as(admin))).data;
      assert(b.status === "rascunho" && b.history.some(h => h.action === "voltou_para_rascunho"), `status ${b.status}`);
      // a new PDF of a student in the batch also takes it back
      await http.put(`/billets/students/${S1}/opt-in`, { source: "admin", note: "Pediu por escrito no atendimento" }, as(admin));
      assert((await http.post(`/billets/batches/${batchId}/submit`, {}, as(admin))).status === 200, "submit again");
      r = await upload(`${cycleA}/pdfs`, [["a2.pdf", slip("10010001", "209,00", "10/03/2027")]], admin);
      assert(r.status === 200 && r.data.byStatus.ok === 1, `new PDF: ${show(r)}`);
      b = (await http.get(`/billets/batches/${batchId}`, as(admin))).data;
      assert(b.status === "rascunho" && b.summary.totalCents === 35900, `after a new PDF: ${b.status} ${b.summary.totalCents}`);
      assert((await http.post(`/billets/batches/${batchId}/submit`, {}, as(admin))).status === 200, "submit a third time");
      r = await http.post(`/billets/batches/${batchId}/decision`, { approve: true }, as(dono));
      assert(r.status === 200 && r.data.status === "aprovado", `approve: ${show(r)}`);
      b = (await http.get(`/billets/batches/${batchId}`, as(admin))).data;
      assert(b.history.some(h => h.action === "aprovado" && h.by === "Dono Teste"), "the approval is not in the history");
      assert((await http.delete(`/billets/batches/${batchId}/items/${ids.p1}`, as(admin))).data.error === "ERR_BILLET_BATCH_NOT_DRAFT", "an approved batch changed");
    });

    await test("quem enviou para aprovação não aprova (aprovador que também é administrador)", async () => {
      let r = await http.post(`${cycleA}/charges`, { studentId: S3, amountCents: 18000, dueDate: "2027-02-10" }, as(dono));
      assert(r.status === 200, `charge: ${show(r)}`);
      const chargeId = r.data.id;
      r = await upload(`/billets/items/${chargeId}/pdf`, [["c.pdf", slip("10030003", "180,00", "10/02/2027")]], dono);
      assert(r.status === 200, `charge pdf: ${show(r)}`);
      r = await http.post(`${cycleA}/batches`, { kind: "cobranca" }, as(dono));
      assert(r.status === 201, `charge batch: ${show(r)}`);
      const id = r.data.id;
      assert((await http.post(`/billets/batches/${id}/submit`, {}, as(dono))).status === 200, "submit");
      r = await http.post(`/billets/batches/${id}/decision`, { approve: true }, as(dono));
      assert(r.status === 403 && r.data.error === "ERR_BILLET_SELF_APPROVAL", `self approval: ${show(r)}`);
      r = await http.post(`/billets/batches/${id}/cancel`, { note: "teste" }, as(admin));
      assert(r.status === 200 && (await http.get(`/billets/batches/${id}`, as(admin))).data.status === "cancelado", "cancel");
    });
    await test("QA-B01/B03: lote só de alunos sem canal recusa com o motivo real; a lista dos polos conta o rascunho", async () => {
      // S5: no opt-in and no e-mail; a charge of its own makes a batch where nobody has a way to receive it
      let r = await http.post(`${cycleA}/charges`, { studentId: S5, amountCents: 12000, dueDate: "2027-02-12" }, as(dono));
      assert(r.status === 200, `charge: ${show(r)}`);
      const chargeId = r.data.id;
      r = await upload(`/billets/items/${chargeId}/pdf`, [["s5.pdf", slip("10040004", "120,00", "12/02/2027")]], dono);
      assert(r.status === 200, `charge pdf: ${show(r)}`);
      r = await http.post(`${cycleA}/batches`, { kind: "cobranca" }, as(dono));
      assert(r.status === 201, `batch: ${show(r)}`);
      const id = r.data.id;
      // the charge of S3 (e-mail) from the cancelled batch comes along: taken out, only S5 stays
      let b = (await http.get(`/billets/batches/${id}`, as(admin))).data;
      for (const it of b.items.filter(x => x.studentId !== S5)) {
        // eslint-disable-next-line no-await-in-loop
        assert((await http.delete(`/billets/batches/${id}/items/${it.billetId}`, as(admin))).status === 200, "take a student out");
      }
      b = (await http.get(`/billets/batches/${id}`, as(admin))).data;
      assert(b.items.length === 1 && b.summary.students === 0 && b.summary.leftOut === 1, `summary: ${JSON.stringify(b.summary)}`);
      r = await http.post(`/billets/batches/${id}/submit`, {}, as(dono));
      assert(r.status === 409 && r.data.error === "ERR_BILLET_BATCH_NO_CHANNEL", `no channel: ${show(r)}`);
      assert((await http.get(`/billets/batches/${id}`, as(admin))).data.status === "rascunho", "the refused batch left the draft");
      r = await http.get(`${monthUrl}/polos`, as(admin));
      assert(r.status === 200 && r.data.polos.find(p => p.id === poloA).draftBatches === 1 && r.data.polos.find(p => p.id === poloB).draftBatches === 0, `drafts: ${show(r)}`);
      assert((await http.post(`/billets/batches/${id}/cancel`, { note: "teste" }, as(admin))).status === 200, "cancel");
      r = await http.get(`${monthUrl}/polos`, as(admin));
      assert(r.data.polos.find(p => p.id === poloA).draftBatches === 0, `a cancelled batch counts as a draft: ${show(r)}`);
    });
    await test("G-02 (B): boleto com o PDF já apagado: a importação recusa; só o administrador reabre anexando um PDF novo, com registro de quem e quando", async () => {
      const S6 = Number(psql(DB, `SELECT id FROM "Students" WHERE rgm = '10050005'`));
      const charge = Number(psql(DB, `SELECT id FROM "Billets" WHERE "studentId" = ${S3} AND kind = 'cobranca' AND "cycleId" = (SELECT "cycleId" FROM "Billets" WHERE "studentId" = ${S6} AND kind = 'mensal')`));
      const mensal = Number(psql(DB, `SELECT id FROM "Billets" WHERE "studentId" = ${S6} AND kind = 'mensal'`));
      const adminId = psql(DB, `SELECT id FROM "Users" WHERE email = 'admin@whaticket.com'`);
      // what the retention does on V + N: the file leaves the folder, the slip keeps purgedAt and loses its path and the RGM read
      for (const id of [charge, mensal]) {
        const rel = psql(DB, `SELECT coalesce("filePath", '') FROM "Billets" WHERE id = ${id}`);
        if (rel) fs.rmSync(path.join(BILLETS_DIR, rel), { force: true });
        psql(DB, `UPDATE "Billets" SET "purgedAt" = NOW() - interval '1 day', "filePath" = NULL, "pdfRgm" = NULL WHERE id = ${id}`);
      }
      const files = () => execFileSync("find", [BILLETS_DIR, "-type", "f"]).toString().trim().split("\n").filter(Boolean).sort().join(",");
      const before = files();
      // the import in bulk never reopens
      let r = await upload(`${cycleA}/pdfs`, [["s6.pdf", slip("10050005", "99,00", "20/03/2027", ["de novo"])]], admin);
      assert(r.status === 200 && r.data.accepted === 0 && r.data.refused.length === 1 && /apagado pelo prazo de guarda/.test(r.data.refused[0].reason), `import again: ${show(r)}`);
      // the coordination never attaches
      r = await upload(`/billets/items/${charge}/pdf`, [["c2.pdf", slip("10030003", "180,00", "10/02/2027", ["de novo"])]], coord.token);
      assert(r.status === 403, `coordination attaches: ${show(r)}`);
      assert(files() === before, `a file reached the folder: ${files()}`);
      const row = id => psql(DB, `SELECT ("purgedAt" IS NULL)::text || '|' || coalesce("pdfReopenedBy"::text, '') || '|' || ("pdfReopenedAt" > NOW() - interval '1 minute')::text || '|' || ("pdfSavedAt" > NOW() - interval '1 minute')::text || '|' || coalesce("filePath", '') FROM "Billets" WHERE id = ${id}`);
      // the administrator attaches a new PDF to the old charge: reopened, recorded, the file back with a new term
      r = await upload(`/billets/items/${charge}/pdf`, [["c2.pdf", slip("10030003", "180,00", "10/02/2027", ["de novo"])]], admin);
      assert(r.status === 200, `charge reopened: ${show(r)}`);
      let [open, by, at, saved, rel] = row(charge).split("|");
      assert(open === "true" && by === adminId && at === "true" && saved === "true" && rel && fs.existsSync(path.join(BILLETS_DIR, rel)), `charge after: ${row(charge)}`);
      r = await upload(`${cycleA}/students/${S6}/pdf`, [["acordo3.pdf", simplePdf(["ACORDO DDM", "Vencimento: 20/03/2027", "Valor do documento: R$ 98,00"])]], admin);
      assert(r.status === 200, `student pdf reopened: ${show(r)}`);
      [open, by, at, saved, rel] = row(mensal).split("|");
      assert(open === "true" && by === adminId && at === "true" && saved === "true" && rel && fs.existsSync(path.join(BILLETS_DIR, rel)), `mensal after: ${row(mensal)}`);
    });

    await test("G-01: administrador que não aprova não apaga nem convida aprovador; a conta do aprovador só sai por convite, com o link no e-mail dele", async () => {
      const ids = () => psql(DB, `SELECT COUNT(*) FROM "Users" WHERE LOWER(email) = 'dono2@x.com'`);
      // the approver who has no account yet: the administrator cannot invite (no account, no link)
      let r = await http.post("/invites", { name: "Dono Dois", email: "dono2@x.com", role: "admin" }, as(admin));
      assert(r.status === 403 && r.data.error === "ERR_BILLET_APPROVER_ACCOUNT" && !r.data.link && ids() === "0", `admin invites: ${show(r)}`);
      // another approver: never with a password typed by someone else
      r = await http.post("/users", { name: "Dono Dois", email: "dono2@x.com", password: "senha123", role: "admin", profile: "admin" }, as(dono));
      assert(r.status === 403 && r.data.error === "ERR_BILLET_APPROVER_BY_INVITE" && ids() === "0", `approver creates with a password: ${show(r)}`);
      // by invite: the link goes only to the e-mail of the approver, never on the screen
      const before = smtp.inbox.length;
      r = await http.post("/invites", { name: "Dono Dois", email: "dono2@x.com", role: "admin" }, as(dono));
      assert(r.status === 201 && !("link" in r.data) && r.data.mailed === true && ids() === "1", `approver invites: ${show(r)}`);
      const dono2 = r.data.userId;
      await waitFor(() => smtp.inbox.slice(before).some(m => /^To: .*dono2@x\.com/mi.test(m)), 15000, "the invite e-mail");
      r = await http.post(`/invites/${dono2}/resend`, {}, as(admin));
      assert(r.status === 403 && !r.data.link, `admin resends: ${show(r)}`);
      r = await http.post(`/invites/${dono2}/resend`, {}, as(dono));
      assert(r.status === 200 && !("link" in r.data), `approver resends: ${show(r)}`);
      // the password and the e-mail of an approver: only the person
      r = await http.put(`/users/${dono2}`, { password: "outrasenha1" }, as(dono));
      assert(r.status === 403 && r.data.error === "ERR_BILLET_APPROVER_OWN_ACCESS", `approver sets the other's password: ${show(r)}`);
      // deleting: never by an administrator who does not approve; an approver may
      r = await http.delete(`/users/${dono2}`, as(admin));
      assert(r.status === 403 && r.data.error === "ERR_BILLET_APPROVER_ACCOUNT" && ids() === "1", `admin deletes: ${show(r)}`);
      r = await http.delete(`/users/${dono2}`, as(dono));
      assert(r.status === 200 && ids() === "0", `approver deletes: ${show(r)}`);
      // the batch approved before by the other approver is still approved (the two-person approval is untouched)
      const st = (await http.get(`/billets/batches/${batchId}`, as(admin))).data.status;
      assert(["aprovado", "enviando", "concluido"].includes(st), `the approved batch changed: ${st}`);
    });

    await test("G-01 R-1/R-2: só um aprovador muda o e-mail do sistema; nenhuma conta passa a ter o e-mail de um aprovador por edição", async () => {
      const host = () => psql(DB, `SELECT value FROM "Settings" WHERE key = 'mail_host'`);
      let r = await http.put("/mail/settings", { host: "smtp.do-admin.example", port: 25 }, as(admin));
      assert(r.status === 403 && r.data.error === "ERR_BILLET_APPROVER_MAIL" && host() === "127.0.0.1", `admin changes the e-mail: ${show(r)}`);
      r = await http.put("/settings/mail_host", { value: "smtp.do-admin.example" }, as(admin));
      assert(r.status === 403 && r.data.error === "ERR_BILLET_APPROVER_MAIL" && host() === "127.0.0.1", `admin by the generic route: ${show(r)}`);
      // the approver writes by the generic route too (the same value: nothing changes for the rest of the run)
      r = await http.put("/settings/mail_host", { value: "127.0.0.1" }, as(dono));
      assert(r.status === 200 && host() === "127.0.0.1", `approver by the generic route: ${show(r)}`);
      r = await http.put("/mail/settings", { fromName: "Teste" }, as(dono));
      assert(r.status === 200 && host() === "127.0.0.1", `approver: ${show(r)}`);
      // R-2: an account whose password someone knows never takes the e-mail of an approver who has no account yet
      r = await http.post("/users", { name: "Conta Comum", email: "comum@x.com", password: "senha123", role: "consultor", profile: "user" }, as(dono));
      assert(r.status === 200 && r.data.id, `common account: ${show(r)}`);
      const y = r.data.id;
      r = await http.put(`/users/${y}`, { email: "DONO2@x.com" }, as(dono));
      assert(r.status === 403 && r.data.error === "ERR_BILLET_APPROVER_BY_INVITE" && psql(DB, `SELECT email FROM "Users" WHERE id = ${y}`) === "comum@x.com", `to an approver's e-mail: ${show(r)}`);
      const donoId = psql(DB, `SELECT id FROM "Users" WHERE email = 'dono@x.com'`);
      r = await http.put(`/users/${donoId}`, { email: "dono2@x.com" }, as(dono));
      assert(r.status === 403 && r.data.error === "ERR_BILLET_APPROVER_BY_INVITE", `the approver's own account to another approver's e-mail: ${show(r)}`);
      r = await http.put(`/users/${donoId}`, { name: "Dono Teste" }, as(dono));
      assert(r.status === 200, `the approver edits its own name: ${show(r)}`);
      assert((await http.delete(`/users/${y}`, as(dono))).status === 200, "clean up");
    });

    console.log("\nESP-024 1a: estado do boleto, contagens e registro de acesso ao PDF");
    await test("estado do boleto derivado (nunca pago por inferência), contagens por polo e o registro de quem abre o PDF (35, 43, 49, 50, 84, 85)", async () => {
      const billetOf = sid => Number(psql(DB, `SELECT id FROM "Billets" WHERE "studentId" = ${sid} AND kind = 'mensal' ORDER BY id LIMIT 1`));
      const b1 = billetOf(S1);
      const view = async (token = admin) => (await http.get(cycleA, as(token))).data;
      const stateOf = (v, sid) => v.students.find(x => x.id === sid);
      // the slips of today: nobody said they were paid, so none is "pago" (and "vencido" is the calendar alone)
      let v = await view();
      assert(v.students.every(st => ["aguardando", "registrado", "enviado", "pago", "pago_informado", "em_analise", "cancelado", "vencido_sem_confirmacao", null].includes(st.situation)), "a situation that does not exist");
      assert(v.billets.every(b => b.payStatus === "nao_verificado" && b.paidAt === null && b.paidSource === null && b.canceledAt === null && b.onHold === false), "a slip is not 'nao_verificado'");
      assert(!v.students.some(st => st.situation === "pago" || st.situation === "pago_informado") && v.counts.payment.pagos === 0 && v.counts.payment.paidCents === 0, "something was paid with no payment recorded");
      const s1 = stateOf(v, S1);
      assert(s1.course === null || typeof s1.course === "string", "course");
      const amount1 = Number(psql(DB, `SELECT "pdfAmountCents" FROM "Billets" WHERE id = ${b1}`));
      assert(s1.billet && s1.billet.id === b1 && s1.billet.payStatus === "nao_verificado" && s1.billet.dueDate === "2027-03-10" && s1.billet.effectiveDueDate === "2027-03-10" && s1.billet.amountCents === amount1 && s1.billet.hasPdf === true, `the slip of S1: ${JSON.stringify(s1.billet)}`);
      assert(["registrado", "enviado"].includes(s1.situation) && s1.situation === s1.billet.situation, `situation ${s1.situation}`);
      const keys = Object.keys(v.counts.payment).sort().join(",");
      assert(keys === "aguardando,cancelados,emAnalise,enviados,pagoInformado,pagos,pendentes,paidCents,total,totalCents,vencidosSemConfirmacao".split(",").sort().join(","), `counts.payment keys: ${keys}`);
      assert(v.counts.payment.total === v.counts.payment.pendentes + v.counts.payment.aguardando + v.counts.payment.vencidosSemConfirmacao + v.counts.payment.pagos + v.counts.payment.pagoInformado + v.counts.payment.emAnalise + v.counts.payment.cancelados, `the parts do not sum: ${JSON.stringify(v.counts.payment)}`);
      // a due date in the past, with no payment: "vencido_sem_confirmacao" (the calendar), never "pago" and never "did not pay"
      const due = psql(DB, `SELECT "pdfDueDate" FROM "Billets" WHERE id = ${b1}`);
      psql(DB, `UPDATE "Billets" SET "pdfDueDate" = '2026-01-05' WHERE id = ${b1}`);
      v = await view();
      assert(stateOf(v, S1).situation === "vencido_sem_confirmacao" && stateOf(v, S1).billet.payStatus === "nao_verificado" && v.counts.payment.vencidosSemConfirmacao >= 1, `overdue: ${JSON.stringify(stateOf(v, S1))}`);
      // a payment recorded (the next PR makes the action; here the stored fields) is "pago" with its date and source, and counts in the paid amount
      psql(DB, `UPDATE "Billets" SET "payStatus" = 'pago', "paidAt" = '2026-02-01', "paidSource" = 'manual' WHERE id = ${b1}`);
      v = await view();
      assert(stateOf(v, S1).situation === "pago" && stateOf(v, S1).billet.paidAt === "2026-02-01" && stateOf(v, S1).billet.paidSource === "manual" && v.counts.payment.pagos === 1 && v.counts.payment.paidCents === amount1, `paid: ${JSON.stringify(stateOf(v, S1))} ${JSON.stringify(v.counts.payment)}`);
      // "pago informado" expires: after its day it is "nao_verificado" again (and the overdue date counts again)
      psql(DB, `UPDATE "Billets" SET "payStatus" = 'pago_informado', "paidAt" = NULL, "paidSource" = NULL, "paidInformedUntil" = NOW() + interval '3 days' WHERE id = ${b1}`);
      assert(stateOf(await view(), S1).situation === "pago_informado", "pago informado");
      psql(DB, `UPDATE "Billets" SET "paidInformedUntil" = NOW() - interval '1 minute' WHERE id = ${b1}`);
      assert(stateOf(await view(), S1).situation === "vencido_sem_confirmacao" && stateOf(await view(), S1).billet.payStatus === "nao_verificado", "pago informado did not expire");
      psql(DB, `UPDATE "Billets" SET "payStatus" = 'nao_verificado', "paidInformedUntil" = NULL, "holdAt" = NOW() WHERE id = ${b1}`);
      assert(stateOf(await view(), S1).situation === "em_analise", "em análise");
      psql(DB, `UPDATE "Billets" SET "holdAt" = NULL, "canceledAt" = NOW() WHERE id = ${b1}`);
      assert(stateOf(await view(), S1).situation === "cancelado" && (await view()).counts.payment.cancelados === 1, "cancelado");
      psql(DB, `UPDATE "Billets" SET "canceledAt" = NULL, "pdfDueDate" = '${due}' WHERE id = ${b1}`);
      // the cards of the polos have the same numbers as the relation; the coordination reads its own polo, never another
      const mine = await view();
      const sum = (await http.get(`/billets/months/${MONTH}/summary`, as(admin))).data.polos.find(p => p.id === poloA);
      assert(JSON.stringify(sum.payment) === JSON.stringify(mine.counts.payment), `summary ${JSON.stringify(sum.payment)} vs relation ${JSON.stringify(mine.counts.payment)}`);
      assert((await http.get(`/billets/months/${MONTH}/summary`, as(admin))).data.polos.every(p => p.payment && typeof p.payment.total === "number"), "a polo with no payment numbers");
      assert((await http.get(cycleA, as(coord.token))).data.students.length === mine.students.length && (await http.get(cycleB, as(coord.token))).status === 404, "the coordination and the polos");
      for (const t of [consultor.token, tutorQa.token]) assert((await http.get(cycleA, as(t))).status === 403, "the relation read by consultant or tutor");

      // S-3: every opening of the PDF is a line of the log (who, role, route, when); a refusal is a "denied" line; only the administrator reads it
      const countLog = (where = "TRUE") => Number(psql(DB, `SELECT COUNT(*) FROM "BilletAccessLog" WHERE ${where}`));
      const lastLog = () => psql(DB, `SELECT COALESCE("billetId"::text, '-') || '|' || COALESCE("userId"::text, '-') || '|' || COALESCE(role, '-') || '|' || route || '|' || action FROM "BilletAccessLog" ORDER BY id DESC LIMIT 1`);
      const waitLog = async (n, label) => waitFor(() => countLog() >= n, 5000, label);
      const base = countLog();
      const url = `/billets/items/${b1}/pdf`;
      let x = await http.get(url, { ...as(admin), responseType: "arraybuffer" });
      assert(x.status === 200, `admin pdf: ${x.status}`);
      assert(countLog() === base + 1 && lastLog() === `${b1}|${psql(DB, `SELECT id FROM "Users" WHERE email = 'admin@whaticket.com'`)}|admin|items/pdf|viewed`, `admin line: ${lastLog()}`);
      x = await http.get(url, { ...as(coord.token), responseType: "arraybuffer" });
      assert(x.status === 200 && countLog() === base + 2 && lastLog() === `${b1}|${coord.id}|coordenacao|items/pdf|viewed`, `coordination line: ${x.status} ${lastLog()}`);
      x = await http.get(url, { ...as(dono), responseType: "arraybuffer" });
      assert(x.status === 200 && countLog() === base + 3 && /\|admin\|items\/pdf\|viewed$/.test(lastLog()), `approver line: ${x.status} ${lastLog()}`);
      // refused: the consultant and the tutor (403) are logged as "denied", with who they are; the file is not served
      for (const [label, t, id, role] of [["consultor", consultor, null, "consultor"], ["tutor", tutorQa, null, "tutor"]]) {
        const before = countLog();
        x = await http.get(url, { ...as(t.token), responseType: "arraybuffer" });
        assert(x.status === 403 && String(Buffer.from(x.data).slice(0, 5)) !== "%PDF-", `${label}: ${x.status}`);
        await waitLog(before + 1, `the denied line of the ${label}`);
        assert(lastLog() === `${b1}|${t.id}|${role}|items/pdf|denied`, `${label} line: ${lastLog()}`);
      }
      // a slip of another polo for the coordination: 404 and a "denied" line; an id that does not exist: a "denied" line with no slip
      const bB = billetOf(S4);
      let before = countLog();
      x = await http.get(`/billets/items/${bB}/pdf`, { ...as(coord.token), responseType: "arraybuffer" });
      assert(x.status === 404, `other polo: ${x.status}`);
      await waitLog(before + 1, "the denied line of the other polo");
      assert(lastLog() === `${bB}|${coord.id}|coordenacao|items/pdf|denied`, `other polo line: ${lastLog()}`);
      before = countLog();
      x = await http.get("/billets/items/999999/pdf", { ...as(coord.token), responseType: "arraybuffer" });
      await waitLog(before + 1, "the denied line of a slip that is none");
      assert(x.status === 404 && lastLog() === `-|${coord.id}|coordenacao|items/pdf|denied`, `none: ${x.status} ${lastLog()}`);
      // only the administrator reads the log, and nobody edits or erases a line
      const logged = await http.get("/billets/access-log", as(admin));
      assert(logged.status === 200 && logged.data.lines.length >= 6 && logged.data.lines[0].user && logged.data.lines[0].action, `the log: ${show(logged)}`);
      assert(!/(@|\d{3}\.?\d{3}\.?\d{3}-?\d{2}|19900|199,00|RGM)/.test(JSON.stringify(logged.data)), "the log has a name of a student, an amount, a CPF or an e-mail");
      assert((await http.get(`/billets/access-log?billetId=${b1}`, as(admin))).data.lines.every(l => l.billetId === b1), "the filter by slip");
      for (const t of [coord.token, consultor.token, tutorQa.token]) assert((await http.get("/billets/access-log", as(t))).status === 403, "the log read by someone who is not the administrator");
      for (const m of ["post", "put", "patch", "delete"]) assert([403, 404].includes((await http[m]("/billets/access-log", ...(m === "delete" ? [as(admin)] : [{}, as(admin)]))).status), `${m} on the log`);
      assert(countLog() >= base + 7, "a line was erased");
    });

    await test("migração 20270312000001: os 20 boletos de antes ficam não verificados, nada mais muda e reverter remove só o que ela criou (35)", async () => {
      const MIG = `${DB}_mig`;
      const migEnv = { ...env, DB_NAME: MIG };
      const dir = path.join(ROOT, "dist/database/migrations");
      const names = fs.readdirSync(dir).filter(f => /^\d+-.*\.js$/.test(f)).sort();
      const mine = names.find(f => /^20270312000001-billet-pay-status\.js$/.test(f));
      assert(mine, "the migration is not built");
      const before = names[names.indexOf(mine) - 1];
      const run = args => execFileSync("npx", ["sequelize", ...args], { cwd: ROOT, env: migEnv, stdio: "pipe" });
      try {
        psql("postgres", `CREATE DATABASE ${MIG}`);
        run(["db:migrate", "--to", before]);
        psql(MIG, `INSERT INTO "Polos" (name, active, "createdAt", "updatedAt") VALUES ('Polo Migração', true, NOW(), NOW())`);
        psql(MIG, `INSERT INTO "BilletCycles" (month, "poloId", status, "createdAt", "updatedAt") SELECT '2027-03', id, 'aberto', NOW(), NOW() FROM "Polos" WHERE name = 'Polo Migração'`);
        for (let i = 1; i <= 20; i += 1) psql(MIG, `INSERT INTO "Billets" ("cycleId", "poloId", kind, "pdfRgm", "pdfAmountCents", "pdfDueDate", "checkStatus", "createdAt", "updatedAt") SELECT c.id, c."poloId", 'mensal', '9000${String(i).padStart(2, "0")}', ${10000 + i}, '2027-03-10', 'ok', NOW(), NOW() FROM "BilletCycles" c LIMIT 1`);
        const snapshot = () => psql(MIG, `SELECT COUNT(*) || '|' || COALESCE(SUM("pdfAmountCents"), 0) || '|' || string_agg("pdfRgm", ',' ORDER BY id) FROM "Billets"`);
        const was = snapshot();
        run(["db:migrate"]);
        assert(psql(MIG, `SELECT COUNT(*) FROM "Billets" WHERE "payStatus" = 'nao_verificado' AND "holdAt" IS NULL AND "canceledAt" IS NULL AND "supersededById" IS NULL AND "paidAt" IS NULL`) === "20", "the old slips are not all 'nao_verificado'");
        assert(snapshot() === was, "the migration changed a slip");
        for (const t of ["BilletEvents", "BilletPayments", "BilletAccessLog"]) assert(psql(MIG, `SELECT to_regclass('"${t}"') IS NOT NULL`) === "t" && psql(MIG, `SELECT COUNT(*) FROM "${t}"`) === "0", `${t} after the migration`);
        run(["db:migrate:undo", "--name", mine]);
        assert(snapshot() === was, "the reversal changed a slip");
        assert(psql(MIG, `SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'Billets' AND column_name IN ('payStatus','paidAt','paidSource','paidBy','paidNote','paidInformedUntil','canceledAt','canceledBy','canceledReason','holdAt','holdBy','holdReason','supersededById','replacesBilletId')`) === "0", "a column of the migration stayed");
        for (const t of ["BilletEvents", "BilletPayments", "BilletAccessLog"]) assert(psql(MIG, `SELECT to_regclass('"${t}"') IS NULL`) === "t", `${t} stayed`);
        // and it goes up again
        run(["db:migrate"]);
        assert(psql(MIG, `SELECT COUNT(*) FROM "Billets" WHERE "payStatus" = 'nao_verificado'`) === "20", "the second run");
      } finally { try { psql("postgres", `DROP DATABASE IF EXISTS ${MIG} WITH (FORCE)`); } catch (e) { /* gone */ } }
    });

    await test("migração 20270313000001 (S-2): só o item aprovado com o PDF salvo antes da decisão recebe o SHA; o resto fica vazio (falha fechada); reverter remove só a coluna (4a)", async () => {
      const MIG = `${DB}_mig2`;
      const migEnv = { ...env, DB_NAME: MIG };
      const names = fs.readdirSync(path.join(ROOT, "dist/database/migrations")).filter(f => /^\d+-.*\.js$/.test(f)).sort();
      const mine = names.find(f => /^20270313000001-billet-batch-item-approved-sha\.js$/.test(f));
      assert(mine, "the migration is not built");
      const before = names[names.indexOf(mine) - 1];
      const run = args => execFileSync("npx", ["sequelize", ...args], { cwd: ROOT, env: migEnv, stdio: "pipe" });
      try {
        psql("postgres", `CREATE DATABASE ${MIG}`);
        run(["db:migrate", "--to", before]);
        psql(MIG, `INSERT INTO "Polos" (name, active, "createdAt", "updatedAt") VALUES ('Polo Migração', true, NOW(), NOW())`);
        psql(MIG, `INSERT INTO "BilletCycles" (month, "poloId", status, "createdAt", "updatedAt") SELECT '2027-03', id, 'aberto', NOW(), NOW() FROM "Polos" WHERE name = 'Polo Migração'`);
        // one batch per case: [status, PDF saved before (-) or after (+) the decision, reopened after the decision]
        const cases = { ok: ["concluido", "-1 day", false], enviando: ["enviando", "-1 day", false], aprovado: ["aprovado", "-1 day", false], depois: ["concluido", "+1 day", false], reaberto: ["concluido", "-1 day", true], rascunho: ["rascunho", "-1 day", false], pausado: ["pausado", "-1 day", false] };
        for (const [k, [status, saved, reopened]] of Object.entries(cases)) {
          psql(MIG, `INSERT INTO "BilletBatches" ("cycleId", "poloId", kind, status, "decidedAt", "createdAt", "updatedAt") SELECT id, "poloId", 'mensal', '${status}', ${status === "rascunho" ? "NULL" : "NOW() - interval '10 days'"}, NOW(), NOW() FROM "BilletCycles" LIMIT 1`);
          psql(MIG, `INSERT INTO "Billets" ("cycleId", "poloId", kind, "pdfRgm", "fileSha256", "checkStatus", "pdfSavedAt", "pdfReopenedAt", "createdAt", "updatedAt") SELECT c.id, c."poloId", 'mensal', '${k}', '${sha(k)}', 'ok', NOW() - interval '10 days' + interval '${saved}', ${reopened ? "NOW() - interval '2 days'" : "NULL"}, NOW() - interval '20 days', NOW() FROM "BilletCycles" c LIMIT 1`);
          psql(MIG, `INSERT INTO "BilletBatchItems" ("batchId", "billetId", "createdAt", "updatedAt") SELECT (SELECT max(id) FROM "BilletBatches"), (SELECT id FROM "Billets" WHERE "pdfRgm" = '${k}'), NOW(), NOW()`);
        }
        const items = () => psql(MIG, `SELECT COUNT(*) FROM "BilletBatchItems"`);
        run(["db:migrate"]);
        const got = psql(MIG, `SELECT string_agg(b."pdfRgm" || '=' || (i."approvedSha256" = b."fileSha256")::text, ',' ORDER BY b."pdfRgm") FROM "BilletBatchItems" i JOIN "Billets" b ON b.id = i."billetId" WHERE i."approvedSha256" IS NOT NULL`);
        assert(got === "aprovado=true,enviando=true,ok=true", `backfill: ${got}`);
        assert(items() === "7", "the migration changed the items");
        run(["db:migrate:undo", "--name", mine]);
        assert(psql(MIG, `SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'BilletBatchItems' AND column_name = 'approvedSha256'`) === "0" && items() === "7", "the reversal");
        run(["db:migrate"]);
      } finally { try { psql("postgres", `DROP DATABASE IF EXISTS ${MIG} WITH (FORCE)`); } catch (e) { /* gone */ } }
    });

    console.log("\n3A e 3C: modelos");
    await test("modelos dos boletos: sem número oficial nada é salvo; criar modelo na Meta é só do administrador", async () => {
      let r = await http.put("/billet-settings/templates", { templates: { mensal: "boleto_mensalidade_v1" } }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_TEMPLATES_UNSUPPORTED", `templates: ${show(r)}`);
      assert(psql(DB, `SELECT COUNT(*) FROM "Settings" WHERE key = 'billet_templates'`) === "0", "templates saved");
      for (const [m, u] of [["post", "/meta/templates"], ["post", "/meta/templates/pack"], ["delete", "/meta/templates/x"]]) {
        r = await http[m](u, ...(m === "post" ? [{ name: "x", body: "y" }, as(coord.token)] : [as(coord.token)]));
        assert(r.status === 403, `${m} ${u} by the coordination: ${r.status}`);
      }
      assert((await http.get("/billet-settings", as(admin))).data.switches.billets_templates_enabled === false, "the templates switch turned on by itself");
    });

    console.log("\n2B: seleção com lotes, mudança de polo e clientes de 1 e de 8 polos");
    await test("desmarcar polo com lote aprovado é recusado; polo sem lote sai; fora da seleção nada importa nem vira lote", async () => {
      let r = await http.put(`${monthUrl}/selection`, { poloIds: [poloB] }, as(admin));
      assert(r.status === 409 && r.data.error === "ERR_BILLET_SELECT_LIVE_BATCH" && JSON.stringify(r.data.data.poloIds) === JSON.stringify([poloA]), `busy polo: ${show(r)}`);
      assert(psql(DB, `SELECT COUNT(*) FROM "BilletCycles" WHERE selected AND month = '${MONTH}'`) === "2", "a refused unselection was kept");
      r = await http.put(`${monthUrl}/selection`, { poloIds: [poloA] }, as(admin));
      assert(r.status === 200 && !r.data.polos.find(p => p.id === poloB).selected, `polo B out: ${show(r)}`);
      for (const [label, call] of [
        ["relation", () => http.post(`${cycleB}/statuses`, { ...relation("1959", [row(4, "20010001", NAMES[3], "", "quatro@exemplo.com", "0", "Em Curso")], "fora"), replace: true }, as(admin))],
        ["pdfs", () => upload(`${cycleB}/pdfs`, [["n2.pdf", slip("20010001", "150,00", "10/03/2027")]], admin)],
        ["charge", () => http.post(`${cycleB}/charges`, { studentId: S4, amountCents: 1000, dueDate: "2027-02-10" }, as(admin))],
        ["batch", () => http.post(`${cycleB}/batches`, { kind: "mensal" }, as(admin))]
      ]) {
        // eslint-disable-next-line no-await-in-loop
        const x = await call();
        assert(x.status === 400 && x.data.error === "ERR_BILLET_POLO_NOT_SELECTED", `${label} of a polo out: ${show(x)}`);
      }
      assert(tmpFiles().length === 0, "uploads left in the temporary folder");
      r = await http.put(`${monthUrl}/selection`, { poloIds: [poloA, poloB] }, as(admin));
      assert(r.status === 200 && r.data.polos.find(p => p.id === poloB).selected, "polo B back");
      assert((await http.get(cycleB, as(admin))).data.cycle.selected === true, "the cycle does not show the selection");
    });

    await test("G: o RGM de outro polo passa para o polo da relação com aviso, nunca em silêncio", async () => {
      const S7 = student("Aluno Oito Exemplo", "10080008", poloA, null, null);
      const r = await http.post(`${cycleB}/statuses`, { ...relation("1959", [row(4, "20010001", NAMES[3], "", "quatro@exemplo.com", "0", "Em Curso"), row(5, "10080008", "Aluno Oito Exemplo", "", "", "0", "Em Curso")], "g"), replace: true }, as(admin));
      assert(r.status === 200 && r.data.movedPolo === 1 && r.data.warnings.some(w => w.line === 5 && w.code === "mudou_de_polo"), `moved: ${show(r)}`);
      assert(!JSON.stringify(r.data).includes("Oito"), "the answer shows the name");
      assert(psql(DB, `SELECT "poloId" FROM "Students" WHERE id = ${S7}`) === String(poloB), "the student did not move");
    });

    await test("cliente com 8 polos, 3 marcados: só os 3 importam; planilha de polo alheio é recusada", async () => {
      const more = [];
      for (let i = 0; i < 5; i += 1) more.push(Number(psql(DB, `INSERT INTO "Polos" (name, active, "siaaCode", "createdAt", "updatedAt") VALUES ('Polo Extra ${i} Teste', true, '${3000 + i}', NOW(), NOW()) RETURNING id`).split("\n")[0]));
      psql(DB, `UPDATE "Polos" SET "siaaCode" = '2999' WHERE id = ${poloC}`);
      const month = "2027-04";
      let r = await http.get(`/billets/months/${month}/polos`, as(admin));
      assert(r.status === 200 && r.data.polos.length === 8 && r.data.polos.every(p => !p.selected), `8 polos: ${show(r)}`);
      r = await http.put(`/billets/months/${month}/selection`, { poloIds: [poloA, more[0], more[1]] }, as(admin));
      assert(r.status === 200 && r.data.polos.filter(p => p.selected).length === 3, `3 selected: ${show(r)}`);
      const rel = (code, tag) => ({ ...relation(code, [row(4, `9${code}01`, "Aluno Extra Exemplo", "", "", "0", "Em Curso")], tag), term: "2027/1" });
      assert((await http.post(`/billets/cycles/${month}/${more[0]}/statuses`, rel("3000", "a"), as(admin))).status === 200, "a selected polo imports");
      r = await http.post(`/billets/cycles/${month}/${more[2]}/statuses`, rel("3002", "b"), as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_POLO_NOT_SELECTED", `a polo not selected: ${show(r)}`);
      // the spreadsheet of a polo that is not this one (another client's code) is refused whole
      r = await http.post(`/billets/cycles/${month}/${more[1]}/statuses`, rel("7777", "c"), as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_IMPORT_POLO", `another's polo: ${show(r)}`);
      r = await http.get(`/billets/months/${month}/polos`, as(admin));
      assert(r.data.polos.find(p => p.id === more[0]).imported && !r.data.polos.find(p => p.id === more[1]).imported, `imported marks: ${show(r)}`);
      psql(DB, `UPDATE "Polos" SET active = false WHERE id IN (${more.join(",")}, ${poloC})`);
    });

    await test("semestre do ciclo: janeiro vem como /1 e o administrador ajusta para o semestre anterior enquanto não há relação", async () => {
      const month = "2027-01";
      assert((await http.put(`/billets/months/${month}/selection`, { poloIds: [poloA] }, as(admin))).status === 200, "select");
      const url = `/billets/cycles/${month}/${poloA}`;
      let r = await http.get(`/billets/months/${month}/polos`, as(admin));
      assert(r.data.polos.find(p => p.id === poloA).term === "2027/1" && r.data.polos.find(p => p.id === poloA).termLocked === false, `default: ${show(r)}`);
      const rel = term => ({ ...relation("1893", [row(4, "10010001", NAMES[0], "", "", "0", "Em Curso")], `jan-${term}`), term });
      // the relation of the semester before is refused until the administrator adjusts the cycle
      r = await http.post(`${url}/statuses`, rel("2026/2"), as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_IMPORT_TERM_CYCLE" && r.data.data.expected === "2027/1", `before the adjustment: ${show(r)}`);
      assert((await http.put(`${url}/term`, { term: "2026/2" }, as(coord.token))).status === 403, "the coordination adjusts the semester");
      r = await http.put(`${url}/term`, { term: "2025/2" }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_TERM_RANGE", `far semester: ${show(r)}`);
      r = await http.put(`${url}/term`, { term: "2026/2" }, as(admin));
      assert(r.status === 200 && r.data.polos.find(p => p.id === poloA).term === "2026/2", `adjust: ${show(r)}`);
      // who adjusted it and when stay on the cycle
      const setBy = psql(DB, `SELECT c."termSetBy" = u.id AND c."termSetAt" IS NOT NULL FROM "BilletCycles" c JOIN "Users" u ON u.email = 'admin@whaticket.com' WHERE c.month = '${month}' AND c."poloId" = ${poloA}`);
      assert(setBy === "t", `termSetBy/termSetAt: ${setBy}`);
      r = await http.post(`${url}/statuses`, rel("2026/2"), as(admin));
      assert(r.status === 200 && r.data.updated === 1, `the relation of the semester before: ${show(r)}`);
      // after a relation came, the semester is fixed
      r = await http.put(`${url}/term`, { term: "2027/1" }, as(admin));
      assert(r.status === 409 && r.data.error === "ERR_BILLET_TERM_LOCKED", `after the import: ${show(r)}`);
      // a polo not selected: no cycle is made to refuse it
      const cycles = countOf("BilletCycles");
      r = await http.put(`/billets/cycles/${month}/${poloB}/term`, { term: "2026/2" }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_POLO_NOT_SELECTED" && countOf("BilletCycles") === cycles, `not selected: ${show(r)}`);
    });

    await test("cliente com 1 polo: a lista tem 1 polo, que só entra marcado", async () => {
      psql(DB, `UPDATE "Polos" SET active = false WHERE id = ${poloB}`);
      const month = "2027-05";
      let r = await http.get(`/billets/months/${month}/polos`, as(admin));
      assert(r.status === 200 && r.data.polos.length === 1 && r.data.polos[0].id === poloA && !r.data.polos[0].selected, `1 polo: ${show(r)}`);
      const rel = { ...relation("1893", [row(4, "10010001", NAMES[0], "", "", "0", "Em Curso")], "um"), term: "2027/1" };
      assert((await http.post(`/billets/cycles/${month}/${poloA}/statuses`, rel, as(admin))).data.error === "ERR_BILLET_POLO_NOT_SELECTED", "imported before the selection");
      assert((await http.put(`/billets/months/${month}/selection`, { poloIds: [poloA] }, as(admin))).status === 200, "select the only polo");
      r = await http.post(`/billets/cycles/${month}/${poloA}/statuses`, rel, as(admin));
      assert(r.status === 200 && r.data.updated === 1, `import: ${show(r)}`);
      psql(DB, `UPDATE "Polos" SET active = true WHERE id = ${poloB}`);
    });

    console.log("\nESP-024 1b: baixa manual, pago informado, em análise, cancelar e o que o aluno diz");
    await test("ações de pagamento: só o administrador, com motivo; coordenação só avisa; idempotente; desfazer; trilha (36 a 42, 93)", async () => {
      const billetOf = sid => Number(psql(DB, `SELECT id FROM "Billets" WHERE "studentId" = ${sid} AND kind = 'mensal' ORDER BY id LIMIT 1`));
      const b = billetOf(S1);
      const url = (act = "payment", id = b) => `/billets/items/${id}/${act}`;
      const adminId = Number(psql(DB, `SELECT id FROM "Users" WHERE email = 'admin@whaticket.com'`));
      const row = () => psql(DB, `SELECT "payStatus" || '|' || COALESCE("paidAt"::text, '-') || '|' || COALESCE("paidSource", '-') || '|' || COALESCE("paidBy"::text, '-') || '|' || ("holdAt" IS NOT NULL)::text || '|' || ("canceledAt" IS NOT NULL)::text FROM "Billets" WHERE id = ${b}`);
      const events = () => psql(DB, `SELECT COALESCE(string_agg(field || ':' || COALESCE("fromValue", '-') || '>' || COALESCE("toValue", '-') || ':' || origin, ';' ORDER BY id), '') FROM "BilletEvents" WHERE "billetId" = ${b}`);
      const payments = () => psql(DB, `SELECT COUNT(*) || '|' || COUNT("undoneAt") FROM "BilletPayments" WHERE "billetId" = ${b}`);
      psql(DB, `UPDATE "Billets" SET "payStatus" = 'nao_verificado', "paidAt" = NULL, "paidSource" = NULL, "paidBy" = NULL, "paidNote" = NULL, "paidInformedUntil" = NULL, "holdAt" = NULL, "canceledAt" = NULL WHERE id = ${b}`);
      psql(DB, `DELETE FROM "BilletPayments" WHERE "billetId" = ${b}`); psql(DB, `DELETE FROM "BilletEvents" WHERE "billetId" = ${b}`);
      // the key is off at first: nothing is allowed
      assert((await http.get("/billet-settings", as(admin))).data.switches.billets_payment_check_enabled === false, "the key starts on");
      // the relation tells the screen whether the actions on the payment work (so it does not offer them to answer a 409)
      assert((await http.get(cycleA, as(admin))).data.paymentActionsEnabled === false && (await http.get(cycleA, as(coord.token))).data.paymentActionsEnabled === false, "the relation does not say the key is off");
      for (const act of ["payment", "payment/undo", "paid-informed", "hold", "hold/release", "cancel"]) {
        const x = await http.post(url(act), { reason: "Motivo de teste" }, as(admin));
        assert(x.status === 409 && x.data.error === "ERR_BILLET_PAYMENT_OFF", `${act} with the key off: ${show(x)}`);
      }
      assert(row() === `nao_verificado|-|-|-|false|false`, `the key off changed a slip: ${row()}`);
      assert((await http.put("/billet-settings", { switches: { billets_payment_check_enabled: true } }, as(admin))).status === 200, "turn the key on");
      assert((await http.get(cycleA, as(admin))).data.paymentActionsEnabled === true, "the relation does not say the key is on");

      // 36: no reason → 400 (nothing recorded); a CPF in the reason → 400; a reason → the payment, ONE line of the trail with author, date and reason
      for (const body of [{}, { reason: "" }, { reason: "oi" }, { reason: "x".repeat(301) }, { reason: "Pago, CPF 123.456.789-09 confirmado" }, { reason: "cpf 12345678909 ok ok" }]) {
        const x = await http.post(url(), body, as(admin));
        assert(x.status === 400, `a bad reason was accepted: ${JSON.stringify(body).slice(0, 60)} ${x.status}`);
      }
      assert(row() === `nao_verificado|-|-|-|false|false` && payments() === "0|0" && events() === "", "a refused payment left a trace");
      let x = await http.post(url(), { reason: "Pagamento conferido no extrato do banco", paidAt: "2999-01-01" }, as(admin));
      assert(x.status === 400, `a payment date in the future: ${x.status}`);
      x = await http.post(url(), { reason: "Pagamento conferido no extrato do banco", paidAt: "2027-02-30" }, as(admin));
      assert(x.status === 400, `an impossible date: ${x.status}`);
      x = await http.post(url(), { reason: "Pagamento conferido no extrato do banco", paidAt: "2026-02-03" }, as(admin));
      assert(x.status === 200 && x.data.changed === true && x.data.billet.situation === "pago" && x.data.billet.payStatus === "pago" && x.data.billet.paidAt === "2026-02-03" && x.data.billet.paidSource === "manual", `payment: ${show(x)}`);
      assert(row() === `pago|2026-02-03|manual|${adminId}|false|false` && payments() === "1|0" && events() === "payStatus:nao_verificado>pago:manual", `after the payment: ${row()} ${payments()} ${events()}`);
      const ev = (await http.get(url("events"), as(admin))).data.events;
      assert(ev.length === 1 && ev[0].field === "payStatus" && ev[0].from === "nao_verificado" && ev[0].to === "pago" && ev[0].actor.id === adminId && ev[0].origin === "manual" && ev[0].reason === "Pagamento conferido no extrato do banco" && ev[0].at, `the trail: ${JSON.stringify(ev)}`);
      // 41: the same payment twice: one effect, no second line
      x = await http.post(url(), { reason: "Segundo clique no mesmo pagamento" }, as(admin));
      assert(x.status === 200 && x.data.changed === false && payments() === "1|0" && events() === "payStatus:nao_verificado>pago:manual", `the second payment: ${show(x)} ${payments()} ${events()}`);
      const sametime = await Promise.all([1, 2, 3].map(() => http.post(url("payment/undo"), { reason: "Desfeito ao mesmo tempo" }, as(admin))));
      assert(sametime.filter(r => r.data.changed === true).length === 1 && sametime.every(r => r.status === 200), `three undo clicks together: ${sametime.map(r => `${r.status}/${r.data.changed}`).join(",")}`);
      assert(row() === `nao_verificado|-|-|-|false|false` && payments() === "1|1" && events() === "payStatus:nao_verificado>pago:manual;payStatus:pago>nao_verificado:manual", `after the undo: ${row()} ${payments()} ${events()}`);
      // 40: the undo needs a reason, goes back to "nao_verificado", the approvers are told (no student data), and a new payment takes the same row again
      assert(psql(DB, `SELECT COUNT(*) FROM "BilletPayments" WHERE "billetId" = ${b} AND "undoneBy" = ${adminId} AND "undoneReason" = 'Desfeito ao mesmo tempo' AND "undoneAt" IS NOT NULL`) === "1", "the undo is not recorded on the payment");
      assert((await http.post(url("payment/undo"), { reason: "" }, as(admin))).status === 400, "an undo without a reason");
      const told = psql(DB, `SELECT COUNT(*) FROM "Notifications" WHERE kind = 'billet_pay' AND title = 'Uma baixa de boleto foi desfeita' AND "userId" = (SELECT id FROM "Users" WHERE email = 'dono@x.com')`);
      assert(Number(told) >= 1 && !/(Aluno|RGM|R\$)/.test(psql(DB, `SELECT body FROM "Notifications" WHERE kind = 'billet_pay' ORDER BY id DESC LIMIT 1`)), "the approver was not told, or the notice has student data");
      x = await http.post(url(), { reason: "Pagamento de novo, agora conferido" }, as(admin));
      assert(x.status === 200 && x.data.changed === true && payments() === "1|0", `a payment after the undo: ${show(x)} ${payments()}`);
      // an undo of a slip that was never paid: nothing
      psql(DB, `UPDATE "Billets" SET "payStatus" = 'nao_verificado', "paidAt" = NULL, "paidSource" = NULL, "paidBy" = NULL WHERE id = ${b}`); psql(DB, `UPDATE "BilletPayments" SET "undoneAt" = NOW() WHERE "billetId" = ${b}`);
      assert((await http.post(url("payment/undo"), { reason: "Nunca foi pago" }, as(admin))).data.changed === false, "an undo with no payment");

      // 37 / 93: nobody but the administrator (the coordination included) pays, informs, holds, cancels or undoes: 403, nothing recorded
      const snapshot = `${row()}|${payments()}|${events()}`;
      for (const [who, t] of [["coordination", coord.token], ["consultant", consultor.token], ["tutor", tutorQa.token]]) {
        for (const act of ["payment", "payment/undo", "paid-informed", "hold", "hold/release", "cancel"]) {
          // eslint-disable-next-line no-await-in-loop
          const r = await http.post(url(act), { reason: "Tentativa sem poder" }, as(t));
          assert(r.status === 403, `${who} ${act}: ${r.status}`);
        }
        assert((await http.get(url("events"), as(t))).status === 403, `${who} reads the trail`);
      }
      assert(`${row()}|${payments()}|${events()}` === snapshot, "a refused action left a trace");
      // 38: "the student says they paid": the coordination of the polo (and the administrator): only a warning, nothing changes, nothing is blocked
      const noticesBefore = Number(psql(DB, `SELECT COUNT(*) FROM "Notifications" WHERE title = 'Aluno diz que pagou o boleto'`));
      x = await http.post(url("claim"), { note: "Aluno mandou o comprovante pelo WhatsApp" }, as(coord.token));
      assert(x.status === 200 && x.data.changed === true, `claim: ${show(x)}`);
      assert(row().startsWith("nao_verificado|-|-|-|false|false") && x.data.billet.situation !== "pago" && x.data.billet.situation !== "pago_informado", `the claim changed the slip: ${row()}`);
      assert(/claim:-\>aluno_diz_que_pagou:manual$/.test(events()), `the claim is not in the trail: ${events()}`);
      assert(Number(psql(DB, `SELECT COUNT(*) FROM "Notifications" WHERE title = 'Aluno diz que pagou o boleto'`)) > noticesBefore, "the administration was not told");
      assert(!/(Aluno [A-Z]|RGM|R\$)/.test(psql(DB, `SELECT body FROM "Notifications" WHERE title = 'Aluno diz que pagou o boleto' ORDER BY id DESC LIMIT 1`)), "the warning has student data");
      // one warning per slip and person a day: the second click of the same person the same day changes nothing and warns nobody again
      const claimLines = () => Number(psql(DB, `SELECT COUNT(*) FROM "BilletEvents" WHERE "billetId" = ${b} AND field = 'claim' AND "actorId" = ${coord.id}`));
      assert(claimLines() === 1, `claim lines: ${claimLines()}`);
      const noticesAfterFirst = Number(psql(DB, `SELECT COUNT(*) FROM "Notifications" WHERE title = 'Aluno diz que pagou o boleto'`));
      const again = await http.post(url("claim"), { note: "Aluno mandou o comprovante de novo" }, as(coord.token));
      assert(again.status === 200 && again.data.changed === false && claimLines() === 1, `the second claim of the day: ${show(again)} ${claimLines()}`);
      assert(Number(psql(DB, `SELECT COUNT(*) FROM "Notifications" WHERE title = 'Aluno diz que pagou o boleto'`)) === noticesAfterFirst, "the second claim warned the administration again");
      assert((await http.post(url("claim", billetOf(S4)), {}, as(coord.token))).status === 404, "the coordination of polo A claims on polo B");
      for (const t of [consultor.token, tutorQa.token]) assert((await http.post(url("claim"), {}, as(t))).status === 403, "the claim by a consultant or a tutor");
      assert((await http.post(url("claim"), {}, as(admin))).status === 200, "the administrator claim");
      // a claim does not erase a payment and a payment does not erase the claim (the trail keeps both)
      await http.post(url(), { reason: "Pagamento depois do aviso do aluno" }, as(admin));
      assert(/claim:-\>aluno_diz_que_pagou/.test(events()) && /payStatus:nao_verificado>pago/.test(events()), `the trail lost a line: ${events()}`);
      await http.post(url("payment/undo"), { reason: "Voltando para as outras ações" }, as(admin));

      // 39: "pago informado": 14 days (the day counts as written), blocks the sending, and is NOT "pago"
      x = await http.post(url("paid-informed"), { reason: "O polo disse que o aluno pagou no balcão" }, as(admin));
      assert(x.status === 200 && x.data.changed === true && x.data.billet.situation === "pago_informado" && x.data.billet.payStatus === "pago_informado" && x.data.billet.paidAt === null, `pago informado: ${show(x)}`);
      const days = Number(psql(DB, `SELECT ROUND(EXTRACT(EPOCH FROM ("paidInformedUntil" - NOW())) / 86400)::int FROM "Billets" WHERE id = ${b}`));
      assert(days === 14, `valid for ${days} days`);
      assert((await http.post(url("paid-informed"), { reason: "Mais um clique" }, as(admin))).data.changed === false, "pago informado twice");
      assert((await http.post(url("payment"), { reason: "Agora a baixa de verdade" }, as(admin))).data.billet.payStatus === "pago", "the payment after pago informado");
      x = await http.post(url("paid-informed"), { reason: "Já está pago de verdade" }, as(admin));
      assert(x.status === 409 && x.data.error === "ERR_BILLET_ALREADY_PAID", `informed over a payment: ${show(x)}`);
      await http.post(url("payment/undo"), { reason: "Voltando para as outras ações" }, as(admin));

      // "em análise": blocks, reversible, idempotent; cancel: idempotent, blocks, not over a payment
      x = await http.post(url("hold"), { reason: "O aluno contestou o valor com a secretaria" }, as(admin));
      assert(x.status === 200 && x.data.changed === true && x.data.billet.onHold === true && x.data.billet.situation === "em_analise", `hold: ${show(x)}`);
      assert((await http.post(url("hold"), { reason: "Segundo clique em análise" }, as(admin))).data.changed === false, "hold twice");
      x = await http.post(url("hold/release"), { reason: "Valor conferido, segue o envio" }, as(admin));
      assert(x.status === 200 && x.data.changed === true && x.data.billet.onHold === false, `release: ${show(x)}`);
      assert((await http.post(url("hold/release"), { reason: "Já tinha saído de análise" }, as(admin))).data.changed === false, "release twice");
      x = await http.post(url("cancel"), { reason: "Boleto emitido por engano no SIAA" }, as(admin));
      assert(x.status === 200 && x.data.changed === true && x.data.billet.situation === "cancelado" && x.data.billet.canceledAt, `cancel: ${show(x)}`);
      assert((await http.post(url("cancel"), { reason: "Segundo clique em cancelar" }, as(admin))).data.changed === false, "cancel twice");
      x = await http.post(url("payment"), { reason: "Baixa de um boleto cancelado" }, as(admin));
      assert(x.status === 409 && x.data.error === "ERR_BILLET_CANCELED", `payment of a canceled slip: ${show(x)}`);
      psql(DB, `UPDATE "Billets" SET "canceledAt" = NULL, "canceledBy" = NULL, "canceledReason" = NULL WHERE id = ${b}`);
      // 42: nothing was paid by the passing of time or by anything else: the slips that nobody acted on are still "nao_verificado"
      assert(psql(DB, `SELECT COUNT(*) FROM "Billets" WHERE "payStatus" <> 'nao_verificado' AND id <> ${b}`) === "0", "a slip became paid with no action");
      // every change is ONE line, with the origin
      assert(Number(psql(DB, `SELECT COUNT(*) FROM "BilletEvents" WHERE "billetId" = ${b} AND origin = 'manual' AND "actorId" = ${adminId} AND reason IS NOT NULL AND at IS NOT NULL`)) >= 10, "the trail lacks lines");
      // a slip that is no slip: "sem boleto" and a mark of a polo that is not the polo of the slip
      const noBillet = Number(psql(DB, `SELECT id FROM "Billets" WHERE "checkStatus" = 'sem_boleto' LIMIT 1`) || 0);
      if (noBillet) assert((await http.post(url("payment", noBillet), { reason: "Baixa de uma marca sem boleto" }, as(admin))).status === 409, "a payment of a 'sem boleto' mark");
      assert((await http.post(url("payment", 999999), { reason: "Boleto que não existe" }, as(admin))).status === 404, "a slip that does not exist");
    });

    await test("o boleto baixado, informado, em análise ou cancelado sai do lote: o conteúdo muda e o lote precisa de nova aprovação (C.4)", async () => {
      const bB = Number(psql(DB, `SELECT id FROM "Billets" WHERE "studentId" = ${S4} AND kind = 'mensal' ORDER BY id LIMIT 1`));
      const made = await http.post(`${cycleB}/batches`, { kind: "mensal" }, as(admin));
      if (made.status !== 201) { assert(made.data.error === "ERR_BILLET_BATCH_EMPTY", `batch: ${show(made)}`); return; }
      const id = made.data.id;
      const students = async () => (await http.get(`/billets/batches/${id}`, as(admin))).data.summary.students;
      assert(await students() === 1, "the batch lacks the student");
      const hash = () => psql(DB, `SELECT "contentHash" FROM "BilletBatches" WHERE id = ${id}`);
      const first = hash();
      assert((await http.post(`/billets/items/${bB}/hold`, { reason: "Em análise para o teste do lote" }, as(admin))).status === 200, "hold");
      await waitFor(async () => (await students()) === 0, 8000, "the batch read again");
      assert(hash() !== first, "the content of the batch did not change");
      assert((await http.post(`/billets/items/${bB}/hold/release`, { reason: "Saiu de análise no teste" }, as(admin))).status === 200, "release");
      await waitFor(async () => (await students()) === 1, 8000, "the slip coming back");
      assert(hash() === first, "the content did not come back with the slip");
      assert((await http.post(`/billets/items/${bB}/cancel`, { reason: "Cancelado no teste do lote" }, as(admin))).status === 200, "cancel");
      await waitFor(async () => (await students()) === 0, 8000, "the canceled slip leaving");
      psql(DB, `UPDATE "Billets" SET "canceledAt" = NULL, "canceledBy" = NULL, "canceledReason" = NULL WHERE id = ${bB}`);
      assert((await http.post(`/billets/batches/${id}/cancel`, { note: "fim do teste" }, as(admin))).status === 200, "cancel the batch");
    });

    await test("LGPD: apagar o titular troca os textos livres dos boletos dele (motivo da baixa, da análise, do cancelamento, do desfazer e da trilha); os de outro aluno ficam", async () => {
      const ERASED = "[apagado a pedido do titular]";
      const stage = psql(DB, `SELECT id FROM "LeadStages" ORDER BY id LIMIT 1`);
      const contact = Number(psql(DB, `INSERT INTO "Contacts" (name, number, "createdAt", "updatedAt") VALUES ('Titular Boleto Exemplo', '5569900001234', NOW(), NOW()) RETURNING id`).split("\n")[0]);
      const lead = Number(psql(DB, `INSERT INTO "Leads" (name, "stageId", "contactId", "createdAt", "updatedAt") VALUES ('Titular Boleto Exemplo', ${stage}, ${contact}, NOW(), NOW()) RETURNING id`).split("\n")[0]);
      const student = Number(psql(DB, `INSERT INTO "Students" (name, rgm, "poloId", "leadId", "createdAt", "updatedAt") VALUES ('Titular Boleto Exemplo', '30090009', ${poloA}, ${lead}, NOW(), NOW()) RETURNING id`).split("\n")[0]);
      const cycle = psql(DB, `SELECT id FROM "BilletCycles" WHERE month = '${MONTH}' AND "poloId" = ${poloA}`);
      const mine = Number(psql(DB, `INSERT INTO "Billets" ("cycleId", "poloId", "studentId", kind, "checkStatus", "paidNote", "holdReason", "canceledReason", "createdAt", "updatedAt") VALUES (${cycle}, ${poloA}, ${student}, 'cobranca', 'ok', 'Pago pela Titular Boleto Exemplo', 'Titular contestou', 'Titular desistiu', NOW(), NOW()) RETURNING id`).split("\n")[0]);
      psql(DB, `INSERT INTO "BilletEvents" ("billetId", field, "fromValue", "toValue", origin, reason, at, "createdAt", "updatedAt") VALUES (${mine}, 'payStatus', 'nao_verificado', 'pago', 'manual', 'Titular mandou o comprovante', NOW(), NOW(), NOW())`);
      const mark = Number(psql(DB, `INSERT INTO "Billets" ("cycleId", "poloId", "studentId", kind, "checkStatus", "noBilletReason", "checkReason", "createdAt", "updatedAt") VALUES (${cycle}, ${poloA}, ${student}, 'mensal', 'sem_boleto', 'outro', 'sem boleto: Titular mudou para outra cidade', NOW(), NOW()) RETURNING id`).split("\n")[0]);
      psql(DB, `INSERT INTO "BilletPayments" ("billetId", "paidAt", source, "importedAt", "undoneAt", "undoneReason", "createdAt", "updatedAt") VALUES (${mine}, '2027-03-01', 'manual', NOW(), NOW(), 'Baixa no aluno errado, era da Titular', NOW(), NOW())`);
      // another student's slip with a reason: it stays
      const other = Number(psql(DB, `SELECT id FROM "Billets" WHERE "studentId" = ${S4} ORDER BY id LIMIT 1`));
      const otherWas = psql(DB, `SELECT COALESCE("holdReason", '') FROM "Billets" WHERE id = ${other}`);
      psql(DB, `UPDATE "Billets" SET "holdReason" = 'Motivo de outro aluno' WHERE id = ${other}`);
      try {
        assert((await http.post(`/contacts/${contact}/erase`, { confirm: "APAGAR" }, as(admin))).status === 200, "erase");
        const texts = psql(DB, `SELECT "paidNote" || '|' || "holdReason" || '|' || "canceledReason" FROM "Billets" WHERE id = ${mine}`);
        assert(texts === `${ERASED}|${ERASED}|${ERASED}`, `the reasons of the slip: ${texts}`);
        assert(psql(DB, `SELECT reason || '|' || field || '|' || "toValue" FROM "BilletEvents" WHERE "billetId" = ${mine}`) === `${ERASED}|payStatus|pago`, "the trail kept the text, or lost what changed");
        assert(psql(DB, `SELECT "undoneReason" || '|' || ("undoneAt" IS NOT NULL)::text FROM "BilletPayments" WHERE "billetId" = ${mine}`) === `${ERASED}|true`, "the undone reason");
        assert(psql(DB, `SELECT "holdReason" FROM "Billets" WHERE id = ${other}`) === "Motivo de outro aluno", "the reason of another student was erased");
        assert(psql(DB, `SELECT "checkReason" FROM "Billets" WHERE id = ${mark}`) === `sem boleto: ${ERASED}`, "the typed reason of the \"sem boleto\" mark");
      } finally {
        psql(DB, `UPDATE "Billets" SET "holdReason" = ${otherWas ? `'${otherWas}'` : "NULL"} WHERE id = ${other}`);
      }
    });

    console.log("\nESP-024 6a: a secretaria (permissão billetDesk) e o painel Boleto do aluno");
    await test("secretaria: só o administrador liga a permissão (com registro); o painel é só leitura, sem PDF nem valor, do polo dela, pelo número oficial; revoga na próxima chamada (24, 25, 81, 86, 87, 95)", async () => {
      const mk = async (name, email, role) => { const u = await mkUser(name, email, role); return u; };
      const deskA = await mk("Secretaria A", "secretaria-a@x.com", "relacionamento");
      const deskB = await mk("Secretaria B", "secretaria-b@x.com", "relacionamento");
      const plain = await mk("Sem permissão", "sem-permissao@x.com", "relacionamento");
      psql(DB, `INSERT INTO "PoloMembers" ("poloId", "userId", role, "createdAt", "updatedAt") VALUES (${poloA}, ${deskA.id}, 'tutoria', NOW(), NOW()), (${poloB}, ${deskB.id}, 'tutoria', NOW(), NOW()), (${poloA}, ${plain.id}, 'tutoria', NOW(), NOW())`);
      const flag = id => psql(DB, `SELECT "billetDesk"::text FROM "Users" WHERE id = ${id}`);
      const adminId = Number(psql(DB, `SELECT id FROM "Users" WHERE email = 'admin@whaticket.com'`));
      const deskLog = () => psql(DB, `SELECT COALESCE(string_agg(kind || ':' || COALESCE("userId"::text, '-') || ':' || COALESCE("poloId"::text, '-') || ':' || "actorId" || ':' || value, ';' ORDER BY id), '') FROM "BilletDeskLog"`);

      // S-5 (86): the coordination, the person on their own profile, the creation of a user and the administrator
      assert(flag(deskA.id) === "false", "the permission starts on");
      let x = await http.put(`/users/${deskA.id}`, { billetDesk: true }, as(coord.token));
      assert(x.status === 200 && flag(deskA.id) === "false" && deskLog() === "", `the coordination changed the permission: ${x.status} ${flag(deskA.id)}`);
      x = await http.put(`/users/${deskA.id}`, { billetDesk: true, name: "Secretaria A" }, as(deskA.token));
      assert(flag(deskA.id) === "false", "a person turned the permission on in their own profile");
      x = await http.post("/users", { name: "Criada com a permissão", email: "criada-com-permissao@x.com", password: "senha123", role: "relacionamento", profile: "user", billetDesk: true }, as(admin));
      assert(x.status === 200 && flag(x.data.id) === "false", `a new user came with the permission: ${show(x)}`);
      x = await http.put(`/users/${deskA.id}`, { billetDesk: true }, as(admin));
      assert(x.status === 200 && x.data.billetDesk === true && flag(deskA.id) === "true", `the administrator: ${show(x)}`);
      assert(psql(DB, `SELECT "billetDeskBy" || '|' || ("billetDeskAt" IS NOT NULL)::text FROM "Users" WHERE id = ${deskA.id}`) === `${adminId}|true` && deskLog() === `user:${deskA.id}:-:${adminId}:on`, `the record: ${deskLog()}`);
      x = await http.put(`/users/${deskB.id}`, { billetDesk: true }, as(admin));
      assert(flag(deskB.id) === "true", "desk B");
      assert((await http.put(`/users/${deskA.id}`, { billetDesk: true }, as(admin))).status === 200 && deskLog().split(";").length === 2, "the same value was recorded again");

      // the official number of the polo (S-1): only the administrator; only an official connection of the polo
      const queueA = Number(psql(DB, `INSERT INTO "Queues" (name, color, "poloId", "createdAt", "updatedAt") VALUES ('Fila Desk A', '#111111', ${poloA}, NOW(), NOW()) RETURNING id`).split("\n")[0]);
      const cloudA = Number(psql(DB, `INSERT INTO "Whatsapps" (name, channel, status, "createdAt", "updatedAt") VALUES ('Oficial Desk A', 'whatsapp_cloud', 'CONNECTED', NOW(), NOW()) RETURNING id`).split("\n")[0]);
      const cloudOther = Number(psql(DB, `INSERT INTO "Whatsapps" (name, channel, status, "createdAt", "updatedAt") VALUES ('Oficial de outro polo', 'whatsapp_cloud', 'CONNECTED', NOW(), NOW()) RETURNING id`).split("\n")[0]);
      const qrOfTutor = Number(psql(DB, `INSERT INTO "Whatsapps" (name, channel, status, "createdAt", "updatedAt") VALUES ('QR do tutor', 'whatsapp', 'CONNECTED', NOW(), NOW()) RETURNING id`).split("\n")[0]);
      psql(DB, `INSERT INTO "WhatsappQueues" ("whatsappId", "queueId", "createdAt", "updatedAt") VALUES (${cloudA}, ${queueA}, NOW(), NOW())`);
      for (const t of [coord.token, consultor.token, deskA.token]) assert((await http.put("/billet-settings/polo-desk", { poloId: poloA, whatsappId: cloudA }, as(t))).status === 403, "the number of the desk set by someone who is not the administrator");
      for (const bad of [qrOfTutor, cloudOther, 999999]) assert((await http.put("/billet-settings/polo-desk", { poloId: poloA, whatsappId: bad }, as(admin))).status === 400, `a number that is not an official one of the polo was accepted: ${bad}`);
      const settings = (await http.get("/billet-settings", as(admin))).data;
      assert(settings.polos.find(p => p.id === poloA).officialNumbers.some(n => n.id === cloudA) && settings.polos.find(p => p.id === poloA).billetDeskWhatsappId === null, "the settings do not list the official numbers of the polo");

      // the conversations: S1's in the official number (once marked), S1's in the QR of a tutor, a student of polo B, a contact that is no student
      const contactS1 = Number(psql(DB, `SELECT id FROM "Contacts" WHERE number = '5569999990001'`));
      const S8 = student("Aluno Oito Polo B", "30010009", poloB, "5569999990009", null);
      const contactS8 = Number(psql(DB, `INSERT INTO "Contacts" (name, number, "createdAt", "updatedAt") VALUES ('Aluno Oito Polo B', '5569999990009', NOW(), NOW()) RETURNING id`).split("\n")[0]);
      const contactNone = Number(psql(DB, `INSERT INTO "Contacts" (name, number, "createdAt", "updatedAt") VALUES ('Contato Qualquer', '5569999991234', NOW(), NOW()) RETURNING id`).split("\n")[0]);
      const ticket = (contact, wa, user) => Number(psql(DB, `INSERT INTO "Tickets" ("contactId", "whatsappId", status, "userId", "createdAt", "updatedAt") VALUES (${contact}, ${wa}, 'open', ${user}, NOW(), NOW()) RETURNING id`).split("\n")[0]);
      const tOfficial = ticket(contactS1, cloudA, deskA.id);
      const tQr = ticket(contactS1, qrOfTutor, deskA.id);
      const tPoloB = ticket(contactS8, cloudA, deskA.id);
      const tNoStudent = ticket(contactNone, cloudA, deskA.id);
      const panel = (t, who = deskA) => http.get(`/billets/desk/tickets/${t}`, as(who.token));

      // before the polo has its number: no channel, and the desk can ask the tutor
      x = await panel(tOfficial);
      assert(x.status === 200 && x.data.channel.mode === "sem_canal" && x.data.channel.reason === "polo_sem_numero_oficial" && x.data.canSend === false && x.data.canAskTutor === true, `without a number for the polo: ${show(x)}`);
      x = await http.put("/billet-settings/polo-desk", { poloId: poloA, whatsappId: cloudA }, as(admin));
      assert(x.status === 200 && x.data.whatsappId === cloudA && deskLog().endsWith(`polo:-:${poloA}:${adminId}:whatsapp:${cloudA}`), `the number of the desk: ${show(x)} ${deskLog()}`);
      assert((await http.get("/billet-settings", as(admin))).data.polos.find(p => p.id === poloA).billetDeskWhatsappId === cloudA, "the settings do not show the number");
      // the panel by the official number of the polo: read only; no PDF, no link, no amount, no id of a slip (95)
      x = await panel(tOfficial);
      assert(x.status === 200 && x.data.channel.mode === "oficial" && x.data.channel.reason === null && x.data.canSend === false && x.data.canAskTutor === false, `the panel: ${show(x)}`);
      assert(["ticketId", "slip", "channel", "canSend", "canAskTutor"].sort().join() === Object.keys(x.data).sort().join(), `panel keys: ${Object.keys(x.data)}`);
      assert(x.data.slip && ["aguardando", "registrado", "enviado", "pago", "pago_informado", "em_analise", "cancelado", "vencido_sem_confirmacao"].includes(x.data.slip.situation), `the slip: ${JSON.stringify(x.data.slip)}`);
      assert(!/(pdf|link|url|mediaUrl|amount|cents|R\$|valor|dueDate|\bid\b)/i.test(JSON.stringify(x.data).replace(/"ticketId":\d+/, "")), `the panel brings forbidden data: ${JSON.stringify(x.data)}`);
      // "vencido em dd/mm": only when the slip is overdue
      const billetS1 = Number(psql(DB, `SELECT id FROM "Billets" WHERE "studentId" = ${S1} AND kind = 'mensal' ORDER BY id LIMIT 1`));
      const dueS1 = psql(DB, `SELECT "pdfDueDate" FROM "Billets" WHERE id = ${billetS1}`);
      psql(DB, `UPDATE "Billets" SET "pdfDueDate" = '2026-01-07' WHERE id = ${billetS1}`);
      x = await panel(tOfficial);
      assert(x.data.slip.situation === "vencido_sem_confirmacao" && x.data.slip.overdueSince === "2026-01-07", `overdue: ${JSON.stringify(x.data.slip)}`);
      psql(DB, `UPDATE "Billets" SET "pdfDueDate" = '${dueS1}' WHERE id = ${billetS1}`);
      assert(["registrado", "enviado"].includes((await panel(tOfficial)).data.slip.situation) && (await panel(tOfficial)).data.slip.overdueSince === null, "not overdue");
      // S-1 (81): a conversation in another connection (the QR of a tutor): no channel, the desk asks the tutor; nothing goes out
      x = await panel(tQr);
      assert(x.status === 200 && x.data.channel.mode === "sem_canal" && x.data.channel.reason === "conversa_em_outra_conexao" && x.data.canAskTutor === true, `QR of a tutor: ${show(x)}`);
      const tasksBefore = Number(psql(DB, `SELECT COUNT(*) FROM "LeadTasks" WHERE title = 'Aluno pediu o boleto: enviar pelo painel'`));
      const asked = await http.post(`/billets/desk/tickets/${tQr}/ask-tutor`, {}, as(deskA.token));
      assert(asked.status === 200 && asked.data.to, `ask the tutor: ${show(asked)}`);
      assert((await http.post(`/billets/desk/tickets/${tOfficial}/ask-tutor`, {}, as(deskA.token))).status === 409, "asking the tutor of a conversation that has a channel");
      assert(Number(psql(DB, `SELECT COUNT(*) FROM "LeadTasks" WHERE title = 'Aluno pediu o boleto: enviar pelo painel'`)) >= tasksBefore, "the task count went down");
      // the official number disconnected: no channel again
      psql(DB, `UPDATE "Whatsapps" SET status = 'DISCONNECTED' WHERE id = ${cloudA}`);
      assert((await panel(tOfficial)).data.channel.reason === "numero_oficial_desconectado", "a disconnected official number");
      psql(DB, `UPDATE "Whatsapps" SET status = 'CONNECTED' WHERE id = ${cloudA}`);

      // 24: another polo, a contact that is no student, a conversation of someone else: nothing to tell apart; no permission: 403
      assert((await panel(tPoloB)).status === 404 && (await panel(tNoStudent)).status === 404, "another polo or a contact that is no student");
      assert((await panel(tPoloB)).data.error === (await panel(tNoStudent)).data.error, "the two refusals differ");
      for (const [who, t] of [["admin", admin], ["coordination", coord.token], ["consultant", consultor.token], ["tutor", tutorQa.token], ["no permission", plain.token]]) {
        const r = await http.get(`/billets/desk/tickets/${tOfficial}`, as(t));
        assert(r.status === 403, `${who} without the permission: ${r.status}`);
        assert((await http.post(`/billets/desk/tickets/${tOfficial}/ask-tutor`, {}, as(t))).status === 403, `${who} asks the tutor`);
      }
      { const bad = await http.get("/billets/desk/tickets/abc", as(deskA.token)); assert([400, 404].includes(bad.status), `a bad ticket id: ${show(bad)}`); }
      // the permission does not widen the access to the conversation: deskB reading a conversation of deskA
      const other = await panel(tOfficial, deskB);
      assert(other.status !== 200, `the desk of polo B read a conversation that is not theirs: ${other.status}`);

      // 95: the desk never opens the PDF, in the area or in the conversation
      assert((await http.get(`/billets/items/${billetS1}/pdf`, { ...as(deskA.token), responseType: "arraybuffer" })).status === 403, "the desk opened the PDF by the area");
      const msg = `desk-msg-${Date.now()}`;
      psql(DB, `INSERT INTO "Messages" (id, body, "ticketId", "contactId", "fromMe", "financeBilletId", "mediaType", "createdAt", "updatedAt") VALUES ('${msg}', 'Boleto', ${tOfficial}, ${contactS1}, true, ${billetS1}, 'document', NOW(), NOW())`);
      assert((await http.get(`/messages/${msg}/billet-pdf`, { ...as(deskA.token), responseType: "arraybuffer" })).status === 403, "the desk opened the PDF by the conversation");
      for (const t of [deskA.token]) for (const url of ["/billets", `/billets/cycles/${MONTH}/${poloA}`, "/billets/mine", "/billets/access-log"]) assert((await http.get(url, as(t))).status === 403, `the desk reads the area: ${url}`);
      // S-3: who looked at the panel is on the record, with ids only
      assert(Number(psql(DB, `SELECT COUNT(*) FROM "BilletAccessLog" WHERE route = 'desk/panel' AND action = 'viewed' AND "userId" = ${deskA.id} AND role = 'relacionamento'`)) >= 3, "the panel views are not in the log");

      // 87 / S-5: revocation counts on the NEXT call of the same session (the token does not carry the permission)
      assert((await panel(tOfficial)).status === 200, "before revoking");
      assert((await http.put(`/users/${deskA.id}`, { billetDesk: false }, as(admin))).status === 200 && flag(deskA.id) === "false", "revoke");
      assert((await panel(tOfficial)).status === 403 && (await http.post(`/billets/desk/tickets/${tQr}/ask-tutor`, {}, as(deskA.token))).status === 403, "the revoked desk still reads the panel");
      assert(deskLog().endsWith(`user:${deskA.id}:-:${adminId}:off`), `the revocation is not in the record: ${deskLog()}`);
      // leaving the polo does the same (the permission is valid only in the polos the person belongs to)
      await http.put(`/users/${deskA.id}`, { billetDesk: true }, as(admin));
      assert((await panel(tOfficial)).status === 200, "on again");
      psql(DB, `DELETE FROM "PoloMembers" WHERE "userId" = ${deskA.id}`);
      assert((await panel(tOfficial)).status === 403, "a desk that left the polo still reads the panel");
      psql(DB, `INSERT INTO "PoloMembers" ("poloId", "userId", role, "createdAt", "updatedAt") VALUES (${poloB}, ${deskA.id}, 'tutoria', NOW(), NOW())`);
      assert((await panel(tOfficial)).status === 404, "a desk of another polo read a student of polo A");
      // the number of the polo can be taken away: "no channel" again
      assert((await http.put("/billet-settings/polo-desk", { poloId: poloA, whatsappId: null }, as(admin))).data.whatsappId === null, "take the number away");
    });

    console.log("\nESP-024 4b: nova 2ª via, repetido, um só vigente e o lote segunda_via");
    await test("2ª via: repetido; 2 importações ao mesmo tempo → 1 vigente e 1 substituído; índice único; pedido de nova 2ª via; lote segunda_via no ciclo aberto, aprovado por outra pessoa; texto muda → rascunho (28 a 34)", async () => {
      const donoId = Number(psql(DB, `SELECT id FROM "Users" WHERE email = 'dono@x.com'`));
      const current = () => psql(DB, `SELECT COALESCE(string_agg(id::text, ',' ORDER BY id), '') FROM "Billets" WHERE "studentId" = ${S1} AND kind = 'mensal' AND "cycleId" = (SELECT id FROM "BilletCycles" WHERE month = '${MONTH}' AND "poloId" = ${poloA}) AND "supersededById" IS NULL`);
      const all = () => Number(psql(DB, `SELECT COUNT(*) FROM "Billets" WHERE "studentId" = ${S1} AND kind = 'mensal'`));
      const A = Number(current());
      // S1 on the list of active students of March during this test (an earlier test imported the relation of another month)
      const monthWas = psql(DB, `SELECT COALESCE("siaaStatusMonth", '') FROM "Students" WHERE id = ${S1}`);
      psql(DB, `UPDATE "Students" SET "siaaStatusMonth" = '${MONTH}' WHERE id = ${S1}`);
      assert(A > 0 && !current().includes(","), `the slip of S1: ${current()}`);
      const sentBefore = psql(DB, `SELECT (SELECT COUNT(*) FROM "Messages") || '|' || (SELECT COUNT(*) FROM "BilletSends")`);
      // the slip of S1 was approved and sent: a batch "concluido" saw its PDF
      psql(DB, `INSERT INTO "BilletBatches" ("cycleId", "poloId", kind, status, "decidedAt", "createdAt", "updatedAt") SELECT "cycleId", "poloId", 'mensal', 'concluido', NOW(), NOW(), NOW() FROM "Billets" WHERE id = ${A}`);
      psql(DB, `INSERT INTO "BilletBatchItems" ("batchId", "billetId", "approvedSha256", "createdAt", "updatedAt") SELECT (SELECT max(id) FROM "BilletBatches"), id, "fileSha256", NOW(), NOW() FROM "Billets" WHERE id = ${A}`);
      // 28: the same PDF again → "repetido", nothing new
      const same = fs.readFileSync(path.join(BILLETS_DIR, psql(DB, `SELECT "filePath" FROM "Billets" WHERE id = ${A}`)));
      const due = psql(DB, `SELECT to_char("pdfDueDate", 'DD/MM/YYYY') FROM "Billets" WHERE id = ${A}`);
      const n0 = all();
      let r = await upload(`${cycleA}/pdfs`, [["s1-de-novo.pdf", same]], admin);
      assert(r.status === 200 && r.data.accepted === 0 && /repetido/.test(r.data.refused[0]?.reason || ""), `the same PDF: ${show(r)}`);
      assert(all() === n0 && current() === String(A), `the same PDF made a slip: ${all()} ${current()}`);
      // a slip with a payment, "pago informado", "em análise" or canceled does not take another PDF (the new one would be born not paid)
      for (const [state, set, unset] of [
        ["pago", `"payStatus" = 'pago'`, `"payStatus" = 'nao_verificado'`],
        ["pago informado", `"payStatus" = 'pago_informado', "paidInformedUntil" = NOW() + interval '5 days'`, `"payStatus" = 'nao_verificado', "paidInformedUntil" = NULL`],
        ["em análise", `"holdAt" = NOW()`, `"holdAt" = NULL`],
        ["cancelado", `"canceledAt" = NOW()`, `"canceledAt" = NULL`]
      ]) {
        psql(DB, `UPDATE "Billets" SET ${set} WHERE id = ${A}`);
        try {
          // eslint-disable-next-line no-await-in-loop
          const x = await upload(`${cycleA}/pdfs`, [["s1-com-estado.pdf", slip("10010001", "249,00", due, [`com estado ${state}`])]], admin);
          assert(x.status === 200 && x.data.accepted === 0 && /baixa, pago informado, está em análise ou foi cancelado/.test(x.data.refused[0]?.reason || ""), `${state}: ${show(x)}`);
          assert(all() === n0 && current() === String(A), `${state}: a new slip was made`);
        } finally { psql(DB, `UPDATE "Billets" SET ${unset} WHERE id = ${A}`); }
      }
      // 29: two different PDFs of the same student, kind and due date at the same moment: no error, one current slip and the old one replaced
      const [r1, r2] = await Promise.all([
        upload(`${cycleA}/pdfs`, [["s1-2via-a.pdf", slip("10010001", "219,00", due, ["segunda via a"])]], admin),
        upload(`${cycleA}/pdfs`, [["s1-2via-b.pdf", slip("10010001", "229,00", due, ["segunda via b"])]], admin)
      ]);
      assert(r1.status === 200 && r2.status === 200 && r1.data.accepted === 1 && r2.data.accepted === 1, `two imports: ${show(r1)} ${show(r2)}`);
      const B = Number(current());
      assert(B && B !== A && !current().includes(","), `current after the race: ${current()}`);
      assert(psql(DB, `SELECT "supersededById" FROM "Billets" WHERE id = ${A}`) === String(B) && psql(DB, `SELECT "replacesBilletId" FROM "Billets" WHERE id = ${B}`) === String(A), "the 2nd copy is not linked");
      assert(Number(psql(DB, `SELECT COUNT(*) FROM "Billets" WHERE "studentId" = ${S1} AND kind = 'mensal' AND "supersededById" IS NOT NULL`)) === 1 && all() === n0 + 1, `replaced slips: ${all()}`);
      assert(psql(DB, `SELECT COUNT(*) FROM "BilletEvents" WHERE "billetId" = ${A} AND field = 'supersededById' AND "toValue" = '${B}'`) === "1", "the replacement is not in the trail");
      // the database keeps one current slip per student, kind and due date
      let dup = "";
      try { psql(DB, `INSERT INTO "Billets" ("cycleId", "poloId", "studentId", kind, "pdfDueDate", "checkStatus", "createdAt", "updatedAt") SELECT "cycleId", "poloId", "studentId", kind, "pdfDueDate", 'ok', NOW(), NOW() FROM "Billets" WHERE id = ${B}`); } catch (e) { dup = String(e.message); }
      assert(/billets_current_unique/.test(dup), `a second current slip was accepted: ${dup.slice(0, 200)}`);
      // 30: the replaced slip is never valid
      r = await http.get(`/billets/items/${A}/validity`, as(admin));
      assert(r.status === 200 && r.data.valid === false && r.data.reasons.includes("substituido"), `validity of the replaced slip: ${show(r)}`);
      // the relation shows the current slip, and the old one as history
      const rel = (await http.get(cycleA, as(admin))).data;
      assert(rel.students.find(s => s.id === S1).billet.id === B && rel.billets.find(b => b.id === A).supersededById === B, "the relation does not show the 2nd copy");
      // 34: "Pedir nova 2ª via": one request, nothing to the student; consultant and tutor 403
      r = await http.post(`/billets/items/${B}/refresh-request`, { reason: "Aluno pediu boleto novo" }, as(coord.token));
      assert(r.status === 200 && r.data.changed === true && r.data.request.status === "pedido", `request: ${show(r)}`);
      const again = await http.post(`/billets/items/${B}/refresh-request`, {}, as(admin));
      assert(again.status === 200 && again.data.changed === false && again.data.request.id === r.data.request.id, `second request: ${show(again)}`);
      for (const t of [consultor.token, tutorQa.token]) assert((await http.post(`/billets/items/${B}/refresh-request`, {}, as(t))).status === 403, "a consultant or a tutor asked");
      assert((await http.post(`/billets/items/${B}/refresh-request`, { reason: "CPF 123.456.789-09" }, as(admin))).status === 400, "a CPF in the reason was accepted");
      assert(psql(DB, `SELECT COUNT(*) FROM "BilletRefreshRequests" WHERE "billetId" = ${B}`) === "1", "more than one request");
      assert(psql(DB, `SELECT (SELECT COUNT(*) FROM "Messages") || '|' || (SELECT COUNT(*) FROM "BilletSends")`) === sentBefore, "something was sent to the student");
      // LGPD: erasing the person erases the reason typed in the request (the request itself stays)
      {
        const stage = psql(DB, `SELECT id FROM "LeadStages" ORDER BY id LIMIT 1`);
        const contact = Number(psql(DB, `INSERT INTO "Contacts" (name, number, "createdAt", "updatedAt") VALUES ('Titular Pedido Exemplo', '5569900004321', NOW(), NOW()) RETURNING id`).split("\n")[0]);
        const lead = Number(psql(DB, `INSERT INTO "Leads" (name, "stageId", "contactId", "createdAt", "updatedAt") VALUES ('Titular Pedido Exemplo', ${stage}, ${contact}, NOW(), NOW()) RETURNING id`).split("\n")[0]);
        const leadWas = psql(DB, `SELECT COALESCE("leadId"::text, '') FROM "Students" WHERE id = ${S1}`);
        psql(DB, `UPDATE "Students" SET "leadId" = ${lead} WHERE id = ${S1}`);
        try {
          assert((await http.post(`/contacts/${contact}/erase`, { confirm: "APAGAR" }, as(admin))).status === 200, "erase");
          assert(psql(DB, `SELECT reason || '|' || status FROM "BilletRefreshRequests" WHERE "billetId" = ${B}`) === "[apagado a pedido do titular]|pedido", "the reason of the request was not erased");
        } finally { psql(DB, `UPDATE "Students" SET "leadId" = ${leadWas || "NULL"} WHERE id = ${S1}`); }
      }
      // 32: the month of the slip is closed → the batch of the 2nd copies needs the open cycle ("abra o ciclo do mês")
      psql(DB, `UPDATE "BilletCycles" SET status = 'fechado' WHERE month = '${MONTH}' AND "poloId" = ${poloA}`);
      try {
        r = await http.post(`${cycleA}/batches`, { kind: "segundavia" }, as(admin));
        assert(r.status === 409 && r.data.error === "ERR_BILLET_SECOND_COPY_CYCLE", `closed cycle: ${show(r)}`);
        // the cycle of April of the polo (it may exist already, from the tests of the selection): open and selected
        const april = psql(DB, `SELECT COALESCE(MAX(id)::text, '') FROM "BilletCycles" WHERE month = '2027-04' AND "poloId" = ${poloA}`);
        const aprilWas = april ? psql(DB, `SELECT status || '|' || selected::text FROM "BilletCycles" WHERE id = ${april}`) : "";
        if (april) psql(DB, `UPDATE "BilletCycles" SET status = 'aberto', selected = true WHERE id = ${april}`);
        else psql(DB, `INSERT INTO "BilletCycles" (month, "poloId", status, selected, "selectedAt", term, "createdAt", "updatedAt") VALUES ('2027-04', ${poloA}, 'aberto', true, NOW(), '2027/1', NOW(), NOW())`);
        // the 2nd copy followed the draft monthly batch of the old slip; taken out of it here, it goes in the batch of the 2nd copies
        for (const held of psql(DB, `SELECT COALESCE(string_agg(i."batchId"::text, ','), '') FROM "BilletBatchItems" i JOIN "BilletBatches" b ON b.id = i."batchId" WHERE i."billetId" = ${B} AND b.status = 'rascunho'`).split(",").filter(Boolean)) {
          // eslint-disable-next-line no-await-in-loop
          assert((await http.delete(`/billets/batches/${held}/items/${B}`, as(admin))).status === 200, "take the 2nd copy out of the draft");
        }
        // Auditor 429-B: the relation of the SIAA imported now is of April (the open month): the 2nd copy of the closed March is judged by it
        psql(DB, `UPDATE "Students" SET "siaaStatusMonth" = '2027-04' WHERE id = ${S1}`);
        r = await http.post(`/billets/cycles/2027-04/${poloA}/batches`, { kind: "segundavia" }, as(admin));
        assert(r.status === 201, `batch of the 2nd copies: ${show(r)}`);
        const sv = r.data.id;
        const items = psql(DB, `SELECT string_agg("billetId"::text, ',') FROM "BilletBatchItems" WHERE "batchId" = ${sv}`).split(",").map(Number);
        assert(items.includes(B) && !items.includes(A), `items: ${items}; B: ${psql(DB, `SELECT concat_ws('|', "checkStatus", "checkReason", ("filePath" IS NOT NULL)::text, ("purgedAt" IS NULL)::text, "payStatus", ("canceledAt" IS NULL)::text, ("holdAt" IS NULL)::text, "replacesBilletId", "cycleId", "poloId") FROM "Billets" WHERE id = ${B}`)}; S1: ${psql(DB, `SELECT concat_ws('|', "siaaStatusCode", "siaaStatusMonth", "financeActiveOverride") FROM "Students" WHERE id = ${S1}`)}; batches of B: ${psql(DB, `SELECT COALESCE(string_agg(b.status, ','), '-') FROM "BilletBatchItems" i JOIN "BilletBatches" b ON b.id = i."batchId" WHERE i."billetId" = ${B}`)}`);
        // 31: without the approval the 2nd copy is not valid; the approver approves the N with one decision; who made the batch does not
        assert((await http.get(`/billets/items/${B}/validity`, as(admin))).data.reasons.includes("fora_de_lote_aprovado"), "valid before the approval");
        assert((await http.post(`/billets/batches/${sv}/submit`, {}, as(admin))).status === 200, "submit");
        psql(DB, `UPDATE "BilletBatches" SET "createdBy" = ${donoId} WHERE id = ${sv}`);
        r = await http.post(`/billets/batches/${sv}/decision`, { approve: true }, as(dono));
        assert(r.status === 403 && r.data.error === "ERR_BILLET_SELF_APPROVAL", `the maker approved: ${show(r)}`);
        psql(DB, `UPDATE "BilletBatches" SET "createdBy" = (SELECT id FROM "Users" WHERE email = 'admin@whaticket.com') WHERE id = ${sv}`);
        r = await http.post(`/billets/batches/${sv}/decision`, { approve: true }, as(dono));
        assert(r.status === 200 && r.data.status === "aprovado", `approve: ${show(r)}`);
        const v = (await http.get(`/billets/items/${B}/validity`, as(admin))).data;
        assert(!v.reasons.includes("fora_de_lote_aprovado") && !v.reasons.includes("aguardando_aprovador"), `after the approval: ${JSON.stringify(v)}`);
        assert(!v.reasons.includes("aluno_inativo") && !v.reasons.includes("polo_nao_selecionado"), `the closed month judged by its own cycle: ${JSON.stringify(v)}`);
        // it sends nothing by itself
        await new Promise(res => setTimeout(res, 2500));
        assert(psql(DB, `SELECT status FROM "BilletBatches" WHERE id = ${sv}`) === "aprovado" && psql(DB, `SELECT COUNT(*) FROM "BilletSends" WHERE "batchId" = ${sv}`) === "0", "the batch of the 2nd copies started a queue");
        // 33: the text of the single send is part of what was approved
        psql(DB, `INSERT INTO "Settings" (key, value, "createdAt", "updatedAt") VALUES ('billet_single_text', 'Texto de teste do envio avulso', NOW(), NOW())`);
        r = await http.get(`/billets/batches/${sv}`, as(admin));
        assert(r.data.status === "rascunho", `the text changed and the approval stayed: ${r.data.status}`);
        assert(psql(DB, `SELECT COUNT(*) FROM "BilletBatchItems" WHERE "batchId" = ${sv} AND "approvedSha256" IS NOT NULL`) === "0", "the approved SHA stayed");
        psql(DB, `DELETE FROM "Settings" WHERE key = 'billet_single_text'`);
        assert((await http.post(`/billets/batches/${sv}/cancel`, { note: "fim do teste" }, as(admin))).status === 200, "cancel the batch");
        // the 2nd copy of a slip of a CLOSED month arrives through the open cycle: it replaces the current slip of that due date (in its own
        // cycle), with no clash of the unique index (no 409 in the middle of the import)
        psql(DB, `INSERT INTO "BilletBatches" ("cycleId", "poloId", kind, status, "decidedAt", "createdAt", "updatedAt") SELECT "cycleId", "poloId", 'mensal', 'concluido', NOW(), NOW(), NOW() FROM "Billets" WHERE id = ${B}`);
        psql(DB, `INSERT INTO "BilletBatchItems" ("batchId", "billetId", "approvedSha256", "createdAt", "updatedAt") SELECT (SELECT max(id) FROM "BilletBatches"), id, "fileSha256", NOW(), NOW() FROM "Billets" WHERE id = ${B}`);
        r = await upload(`/billets/cycles/2027-04/${poloA}/pdfs`, [["s1-2via-abril.pdf", slip("10010001", "239,00", due, ["segunda via pelo ciclo aberto"])]], admin);
        assert(r.status === 200 && r.data.accepted === 1, `2nd copy through the open cycle: ${show(r)}`);
        const sameDue = psql(DB, `SELECT string_agg(id::text || ':' || "cycleId" || ':' || COALESCE("replacesBilletId"::text, '-'), ',') FROM "Billets" WHERE "studentId" = ${S1} AND kind = 'mensal' AND "pdfDueDate" = (SELECT "pdfDueDate" FROM "Billets" WHERE id = ${B}) AND "supersededById" IS NULL AND "canceledAt" IS NULL`);
        const marchCycle = psql(DB, `SELECT "cycleId" FROM "Billets" WHERE id = ${B}`);
        assert(new RegExp(`^\\d+:${marchCycle}:${B}$`).test(sameDue), `current slips of that due date: ${sameDue}`);
        // a blocked PDF (another student's RGM) never replaces a charge already sent
        const charge = Number(psql(DB, `SELECT id FROM "Billets" WHERE "studentId" = ${S3} AND kind = 'cobranca' AND "supersededById" IS NULL AND "filePath" IS NOT NULL AND "purgedAt" IS NULL ORDER BY id LIMIT 1`) || 0);
        if (charge) {
          psql(DB, `INSERT INTO "BilletBatches" ("cycleId", "poloId", kind, status, "decidedAt", "createdAt", "updatedAt") SELECT "cycleId", "poloId", 'cobranca', 'concluido', NOW(), NOW(), NOW() FROM "Billets" WHERE id = ${charge}`);
          psql(DB, `INSERT INTO "BilletBatchItems" ("batchId", "billetId", "approvedSha256", "createdAt", "updatedAt") SELECT (SELECT max(id) FROM "BilletBatches"), id, "fileSha256", NOW(), NOW() FROM "Billets" WHERE id = ${charge}`);
          const chargeWas = psql(DB, `SELECT "fileSha256" || '|' || "checkStatus" FROM "Billets" WHERE id = ${charge}`);
          const charges = () => psql(DB, `SELECT COUNT(*) FROM "Billets" WHERE "studentId" = ${S3} AND kind = 'cobranca'`);
          const chargesWas = charges();
          r = await upload(`/billets/items/${charge}/pdf`, [["outro-aluno.pdf", slip("10010001", "180,00", "10/02/2027", ["de outro aluno"])]], admin);
          assert(r.status === 400 && r.data.error === "ERR_BILLET_FILE", `a blocked PDF on a sent charge: ${show(r)}`);
          assert(psql(DB, `SELECT "fileSha256" || '|' || "checkStatus" FROM "Billets" WHERE id = ${charge}`) === chargeWas && psql(DB, `SELECT COALESCE("supersededById"::text, '') FROM "Billets" WHERE id = ${charge}`) === "" && charges() === chargesWas, "the good charge was replaced");
        }
        // S-1 / Auditor 429-A: a PDF attached to a charge whose due date is of ANOTHER current charge: refused, nothing changes in either
        if (charge) {
          const aprilCycle = psql(DB, `SELECT id FROM "BilletCycles" WHERE month = '2027-04' AND "poloId" = ${poloA}`);
          const other = Number(psql(DB, `INSERT INTO "Billets" ("cycleId", "poloId", "studentId", kind, "checkStatus", "pdfRgm", "pdfAmountCents", "pdfDueDate", "fileSha256", "createdAt", "updatedAt") VALUES (${aprilCycle}, ${poloA}, ${S3}, 'cobranca', 'ok', '10030003', 15000, '2027-04-15', '${sha("outra-cobranca")}', NOW(), NOW()) RETURNING id`).split("\n")[0]);
          const otherRel = `${poloA}/2027-04/${other}.pdf`;
          fs.mkdirSync(path.join(BILLETS_DIR, `${poloA}/2027-04`), { recursive: true });
          fs.writeFileSync(path.join(BILLETS_DIR, otherRel), simplePdf(["Instituicao Ficticia", "outra cobranca"]));
          psql(DB, `UPDATE "Billets" SET "filePath" = '${otherRel}' WHERE id = ${other}`);
          const ownRel = psql(DB, `SELECT "filePath" FROM "Billets" WHERE id = ${charge}`);
          const rowOf = id => psql(DB, `SELECT concat_ws('|', "fileSha256", "filePath", "pdfDueDate", COALESCE("supersededById"::text, '-')) FROM "Billets" WHERE id = ${id}`);
          const [ownWas, otherWas] = [rowOf(charge), rowOf(other)];
          r = await upload(`/billets/items/${charge}/pdf`, [["cobranca-abril.pdf", slip("10030003", "150,00", "15/04/2027", ["cobranca de abril"])]], admin);
          assert(r.status === 409 && r.data.error === "ERR_BILLET_COPY_OTHER_SLIP", `charge PDF of another due date: ${show(r)}`);
          assert(rowOf(charge) === ownWas && rowOf(other) === otherWas, "a charge changed");
          assert(fs.existsSync(path.join(BILLETS_DIR, ownRel)) && fs.existsSync(path.join(BILLETS_DIR, otherRel)), "a PDF was erased (S-1)");
        }
        // S-1: a student who changed polo: the 2nd copy imported in the new polo stays in the new polo (and the old slip is replaced)
        {
          const poloWas = psql(DB, `SELECT "poloId" FROM "Students" WHERE id = ${S1}`);
          const cycleBId = psql(DB, `SELECT id FROM "BilletCycles" WHERE month = '${MONTH}' AND "poloId" = ${poloB}`);
          const cycleBWas = psql(DB, `SELECT status || '|' || selected::text FROM "BilletCycles" WHERE id = ${cycleBId}`);
          const curBefore = Number(psql(DB, `SELECT id FROM "Billets" WHERE "studentId" = ${S1} AND kind = 'mensal' AND "pdfDueDate" = (SELECT "pdfDueDate" FROM "Billets" WHERE id = ${B}) AND "supersededById" IS NULL AND "canceledAt" IS NULL`));
          psql(DB, `INSERT INTO "BilletBatches" ("cycleId", "poloId", kind, status, "decidedAt", "createdAt", "updatedAt") SELECT "cycleId", "poloId", 'mensal', 'concluido', NOW(), NOW(), NOW() FROM "Billets" WHERE id = ${curBefore}`);
          psql(DB, `INSERT INTO "BilletBatchItems" ("batchId", "billetId", "approvedSha256", "createdAt", "updatedAt") SELECT (SELECT max(id) FROM "BilletBatches"), id, "fileSha256", NOW(), NOW() FROM "Billets" WHERE id = ${curBefore}`);
          // a draft batch of the OLD polo holding the slip (it follows the 2nd copy, which goes to the new polo)
          const oldDraft = Number(psql(DB, `INSERT INTO "BilletBatches" ("cycleId", "poloId", kind, status, "createdAt", "updatedAt") SELECT "cycleId", "poloId", 'mensal', 'rascunho', NOW(), NOW() FROM "Billets" WHERE id = ${curBefore} RETURNING id`).split("\n")[0]);
          psql(DB, `INSERT INTO "BilletBatchItems" ("batchId", "billetId", "createdAt", "updatedAt") VALUES (${oldDraft}, ${curBefore}, NOW(), NOW())`);
          psql(DB, `UPDATE "Students" SET "poloId" = ${poloB} WHERE id = ${S1}`);
          psql(DB, `UPDATE "BilletCycles" SET status = 'aberto', selected = true WHERE id = ${cycleBId}`);
          try {
            r = await upload(`${cycleB}/pdfs`, [["s1-polo-novo.pdf", slip("10010001", "259,00", due, ["no polo novo"])]], admin);
            assert(r.status === 200 && r.data.accepted === 1, `2nd copy in the new polo: ${show(r)}`);
            const now = psql(DB, `SELECT id || ':' || "poloId" || ':' || "cycleId" || ':' || COALESCE("replacesBilletId"::text, '-') FROM "Billets" WHERE "studentId" = ${S1} AND kind = 'mensal' AND "pdfDueDate" = (SELECT "pdfDueDate" FROM "Billets" WHERE id = ${B}) AND "supersededById" IS NULL AND "canceledAt" IS NULL`);
            assert(new RegExp(`^\\d+:${poloB}:${cycleBId}:${curBefore}$`).test(now), `the 2nd copy of the student of the new polo: ${now}`);
            // Segurança S-2: the batch of the OLD polo does not show (nor send) the slip that went to the new polo: not to the old coordination,
            // not to the administrator
            for (const t of [coord.token, admin]) {
              // eslint-disable-next-line no-await-in-loop
              const view = await http.get(`/billets/batches/${oldDraft}`, as(t));
              assert(view.status === 200 && !view.data.items.some(i => i.studentId === S1) && !JSON.stringify(view.data).includes("259"), `the old polo's batch shows the slip of the new polo: ${show(view)}`);
            }
          } finally {
            psql(DB, `UPDATE "Students" SET "poloId" = ${poloWas} WHERE id = ${S1}`);
            const [st, sel] = cycleBWas.split("|");
            psql(DB, `UPDATE "BilletCycles" SET status = '${st}', selected = ${sel} WHERE id = ${cycleBId}`);
          }
        }
        if (april) { const [st, sel] = aprilWas.split("|"); psql(DB, `UPDATE "BilletCycles" SET status = '${st}', selected = ${sel} WHERE id = ${april}`); }
      } finally {
        psql(DB, `UPDATE "BilletCycles" SET status = 'aberto' WHERE month = '${MONTH}' AND "poloId" = ${poloA}`);
        psql(DB, `UPDATE "Students" SET "siaaStatusMonth" = ${monthWas ? `'${monthWas}'` : "NULL"} WHERE id = ${S1}`);
      }
    });

    await test("desligar a área esconde tudo de novo (o PDF também)", async () => {
      assert((await http.put("/billet-settings", { switches: { billets_enabled: false } }, as(admin))).status === 200, "off");
      assert((await http.get(`/billets/items/${ids.p1}/pdf`, as(admin))).status === 404 && (await http.get("/billets", as(dono))).status === 404, "the area answers while off");
    });
    await test("primeiro acesso: o administrador cadastra o polo com o código SIAA (só ele, sem repetir); a pendência só existe com a área ligada e some com todos os códigos", async () => {
      const missing = async (path, t) => { const x = await http.get(`/system/${path}`, as(t)); assert(x.status === 200, `${path}: ${show(x)}`); return x.data.siaaMissing; };
      // the area is off here: no notice at all
      assert((await missing("getting-started", admin)) === 0 && (await missing("readiness", admin)) === 0, "a notice with the area off");
      assert((await http.put("/billet-settings", { switches: { billets_enabled: true } }, as(admin))).status === 200, "on");
      const before = await missing("getting-started", admin);
      const make = (body, t = admin) => http.post("/polos", body, as(t));
      let x = await make({ name: "Polo Primeiro Acesso", city: "Cidade Exemplo", state: "RO", siaaCode: "7001" }, coord.token);
      assert(x.status === 403, `the coordination typed a code: ${show(x)}`);
      x = await make({ name: "Polo Primeiro Acesso", siaaCode: "70a1" });
      assert(x.status === 400 && x.data.error === "ERR_BILLET_POLO_CODE", `not only digits: ${show(x)}`);
      x = await make({ name: "Polo Primeiro Acesso", siaaCode: "1893" });
      assert(x.status === 409 && x.data.error === "ERR_BILLET_POLO_CODE_TAKEN", `a code of another polo: ${show(x)}`);
      assert(psql(DB, `SELECT COUNT(*) FROM "Polos" WHERE name = 'Polo Primeiro Acesso'`) === "0", "a refused creation left a polo");
      x = await make({ name: "Polo Primeiro Acesso", city: "Cidade Exemplo", state: "RO", siaaCode: "7001" });
      assert(x.status === 201 && psql(DB, `SELECT "siaaCode" FROM "Polos" WHERE id = ${x.data.id}`) === "7001", `created with the code: ${show(x)}`);
      const withCode = x.data.id;
      // editing a polo never changes the code (it stays the matter of Boletos dos alunos)
      x = await http.put(`/polos/${withCode}`, { name: "Polo Primeiro Acesso", siaaCode: "9999" }, as(admin));
      assert(x.status === 200 && psql(DB, `SELECT "siaaCode" FROM "Polos" WHERE id = ${withCode}`) === "7001", "the edit changed the code");
      x = await make({ name: "Polo Sem Código" });
      assert(x.status === 201, `without a code: ${show(x)}`);
      const noCode = x.data.id;
      assert((await missing("getting-started", admin)) === before + 1 && (await missing("readiness", admin)) === before + 1, "the polo without a code is not counted");
      assert((await missing("getting-started", coord.token)) === 0 && (await missing("readiness", coord.token)) === 0, "the coordination got the notice");
      const st = (await http.get("/setup/status", as(admin))).data;
      assert(st.siaa.on === true && st.siaa.codes[withCode] === "7001" && !st.siaa.codes[noCode], `setup status: ${JSON.stringify(st.siaa)}`);
      assert((await http.get("/setup/status", as(coord.token))).status === 403, "the coordination reads the setup assistant");
      // every active polo with a code: the notice goes away
      const codes = {};
      psql(DB, `SELECT id FROM "Polos" WHERE active AND COALESCE("siaaCode", '') = ''`).split("\n").filter(Boolean).forEach((id, i) => { codes[id] = String(7100 + i); });
      assert((await http.put("/billet-settings/polo-codes", { codes }, as(admin))).status === 200, "codes");
      assert((await missing("getting-started", admin)) === 0 && (await missing("readiness", admin)) === 0, "the notice stayed");
      // "fazer depois" is kept for the person
      assert((await http.put("/me/preferences", { polosSetupLater: true }, as(admin))).status === 200 && (await http.get("/me/preferences", as(admin))).data.polosSetupLater === true, "later");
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
