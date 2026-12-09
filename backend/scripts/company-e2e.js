/* eslint-disable */
// A NEW installation (ESP-015): an empty database, migrated, with no brand of the current operation; the administrator says who the company
// is (Configurações → Empresa) and the screens follow. Also: the installation that existed before keeps its values (the migration writes
// them only where nothing was chosen). Runs the real backend on its own port with throw-away databases. Usage: npm run test:company
const { spawn, execFileSync } = require("child_process");
const crypto = require("crypto");
const path = require("path");
const axios = require("axios");

const ROOT = path.resolve(__dirname, "..");
const PGBIN = process.env.PG_BIN || path.dirname(execFileSync("which", ["psql"]).toString().trim());
const PGUSER = process.env.PGUSER || require("os").userInfo().username;
const psql = (db, q) => execFileSync(`${PGBIN}/psql`, ["-X", "-U", PGUSER, "-d", db, "-At", "-c", q]).toString().trim();
const DB = `chat_company_${process.pid}_${crypto.randomBytes(4).toString("hex")}`;
const DB_OLD = `${DB}_old`;
const [PORT, SMTP_PORT] = require("./e2e-ports").freePorts(2);
const API = `http://localhost:${PORT}`;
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
// a valid CNPJ made up for the test (check digits computed), and a 1x1 PNG
const CNPJ = "11.222.333/0001-81";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const form = (buf, name, type) => { const FormData = require("form-data"); const f = new FormData(); f.append("file", buf, { filename: name, contentType: type }); return f; };

// a tiny SMTP server that keeps what it receives (the invites of the coordination go only by e-mail)
const smtp = require("./e2e-smtp")(SMTP_PORT);
const { inbox, mailedLinks } = smtp;
const startSmtp = smtp.start;

const baseEnv = db => {
  const env = {
    ...process.env, DATABASE_URL: "", DATABASE_URL_POOL: "", DB_SSL: "false", NODE_ENV: "test", DB_NAME: db, DB_HOST: "localhost", DB_USER: PGUSER, DB_PASS: process.env.PGPASSWORD || "", DB_PORT: "5432", DB_DIALECT: "postgres",
    PORT: String(PORT), PROXY_PORT: String(PORT), BACKEND_URL: "http://localhost", PUBLIC_URL: API, FRONTEND_URL: "http://localhost:3000",
    JWT_SECRET: "e2e", JWT_REFRESH_SECRET: "e2e-r", LOGIN_RATE_MAX: "1000", SKIP_WHATSAPP_SESSIONS: "1", SKIP_DEFAULT_DATA: "1", LOG_LEVEL: "warn", SETTINGS_CACHE_MS: "0"
  };
  // a new installation: no profile of the current operation and no time zone of the server
  delete env.COMPANY_PROFILE;
  delete env.APP_TIMEZONE;
  return env;
};

let backend;
(async () => {
  const cleanup = () => {
    if (backend) backend.kill();
    smtp.close();
    for (const db of [DB, DB_OLD]) { try { psql("postgres", `DROP DATABASE IF EXISTS ${db} WITH (FORCE)`); } catch (e) {} }
  };
  try {
    // ------------------------------------------------------------ the installation that existed before keeps its values
    console.log("\nInstalação que já existia");
    await test("the migration writes the values of the current operation only where nothing was chosen, and only where there are people", async () => {
      psql("postgres", `CREATE DATABASE ${DB_OLD}`);
      const env = baseEnv(DB_OLD);
      execFileSync("npx", ["sequelize", "db:migrate", "--to", "20270211000001-notification-body-longer.js"], { cwd: ROOT, env, stdio: "ignore" });
      // a running installation: people, and a time zone chosen on the screen
      psql(DB_OLD, `INSERT INTO "Users" (name, email, "passwordHash", profile, "createdAt", "updatedAt") VALUES ('Pessoa', 'p@x.com', 'x', 'admin', NOW(), NOW())`);
      psql(DB_OLD, `UPDATE "Settings" SET value = 'America/Manaus' WHERE key = 'appTimezone'`);
      psql(DB_OLD, `INSERT INTO "Settings" (key, value, "createdAt", "updatedAt") VALUES ('institution_name', 'Nome escolhido na tela', NOW(), NOW())`);
      execFileSync("npx", ["sequelize", "db:migrate"], { cwd: ROOT, env, stdio: "ignore" });
      const s = k => psql(DB_OLD, `SELECT value FROM "Settings" WHERE key = '${k}'`);
      assert(s("company_name") === "Cruzeiro do Sul Virtual" && s("company_logo") === "builtin" && s("company_footer") === "Educação a distância", `company of the current operation: ${s("company_name")}|${s("company_logo")}|${s("company_footer")}`);
      assert(s("appTimezone") === "America/Manaus", `the time zone chosen on the screen changed: ${s("appTimezone")}`);
      assert(s("mec_rules_enabled") === "true", "the rules of the MEC were not kept on");
      assert(s("company_article") === "o" && s("company_profile") === "atual", "the article of the name or the profile of the current operation was not kept");
      // its data are not renamed (that is only for an empty database)
      assert(psql(DB_OLD, `SELECT COUNT(*) FROM "QuickAnswers" WHERE message LIKE '%Cruzeiro do Sul Virtual%'`) === "2", "the quick replies of the current operation changed");
      assert(psql(DB_OLD, `SELECT COUNT(*) FROM "Institutions" WHERE name = 'Cruzeiro do Sul Virtual'`) === "1", "the university of the current operation was renamed");
      assert(s("institution_name") === "Nome escolhido na tela", `the name chosen on the screen changed: ${s("institution_name")}`);
    });

    // ------------------------------------------------------------ a new installation
    console.log("\nInstalação nova (banco vazio)");
    psql("postgres", `CREATE DATABASE ${DB}`);
    const env = baseEnv(DB);
    execFileSync("npx", ["sequelize", "db:migrate"], { cwd: ROOT, env, stdio: "ignore" });
    execFileSync("npx", ["sequelize", "db:seed:all"], { cwd: ROOT, env, stdio: "ignore" });
    // the start of a real container: the first administrator comes from the variables of the environment (no public sign-up), and the
    // catalogue of the current operation is not loaded
    await test("the first administrator comes from the environment; the sign-up stays closed; no catalogue of another client", async () => {
      execFileSync("node", ["scripts/bootstrap-production.js"], { cwd: ROOT, env: { ...env, ADMIN_EMAIL: "dono@rede-teste.com", ADMIN_PASSWORD: "Senha-forte-123", ADMIN_NAME: "Dono da Rede" }, stdio: "ignore" });
      assert(psql(DB, `SELECT CONCAT(profile, '|', role) FROM "Users" WHERE email = 'dono@rede-teste.com'`) === "admin|admin", "the administrator of the environment was not created");
      assert(psql(DB, `SELECT value FROM "Settings" WHERE key = 'userCreation'`) === "disabled", "the public sign-up is open");
      assert(psql(DB, `SELECT COUNT(*) FROM "Courses"`) === "0", "the catalogue of the current operation was loaded on a new installation");
    });
    await test("ADMIN_INVITE=true: the administrator is created with no known password, the link never goes to the log, the manual command makes one", async () => {
      const out = execFileSync("node", ["scripts/bootstrap-production.js"], { cwd: ROOT, env: { ...env, ADMIN_EMAIL: "convite@rede-teste.com", ADMIN_NAME: "Dona da Rede", ADMIN_INVITE: "true", ADMIN_PASSWORD: "" } }).toString();
      assert(psql(DB, `SELECT CONCAT(profile, '|', role) FROM "Users" WHERE email = 'convite@rede-teste.com'`) === "admin|admin", "the invited administrator was not created");
      assert(/Convite não enviado: configure o e-mail ou gere o link com `node scripts\/admin-invite-link\.js <email>`/.test(out), `the log does not say how to get the link: ${out}`);
      assert(!/redefinir-senha|[a-f0-9]{64}|SENHA INICIAL/.test(out), `a link or a password went to the log: ${out}`);
      assert(!out.includes("convite@rede-teste.com") && out.includes("c***@rede-teste.com"), `the e-mail of the administrator went to the log unmasked: ${out}`);
      assert(psql(DB, `SELECT COUNT(*) FROM "PasswordResets" r JOIN "Users" u ON u.id = r."userId" WHERE u.email = 'convite@rede-teste.com' AND r.purpose = 'invite' AND r."usedAt" IS NULL`) === "1", "no open invite for the administrator");
      // idempotent: a second start changes nothing
      execFileSync("node", ["scripts/bootstrap-production.js"], { cwd: ROOT, env: { ...env, ADMIN_EMAIL: "convite@rede-teste.com", ADMIN_INVITE: "true", ADMIN_PASSWORD: "" }, stdio: "ignore" });
      assert(psql(DB, `SELECT COUNT(*) FROM "Users" WHERE email = 'convite@rede-teste.com'`) === "1", "the administrator was created twice");
      // the manual command prints a new link (the old one stops working)
      const link = execFileSync("node", ["scripts/admin-invite-link.js", "convite@rede-teste.com"], { cwd: ROOT, env }).toString().trim();
      assert(/\/redefinir-senha\/[a-f0-9]{64}$/.test(link), `manual link: ${link}`);
      global.__adminInviteLink = link;
      // G-01: never for the e-mail of an approver of the slips (the link would be in the hands of whoever runs the command)
      let refused = null;
      try { execFileSync("node", ["scripts/admin-invite-link.js", "convite@rede-teste.com"], { cwd: ROOT, env: { ...env, BILLET_APPROVER_EMAILS: "convite@rede-teste.com" }, stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { refused = e; }
      assert(refused && refused.status === 3 && /aprovador dos boletos/.test(String(refused.stderr)) && !/redefinir-senha/.test(String(refused.stdout)), "the link of an approver was printed");
      assert(psql(DB, `SELECT COUNT(*) FROM "PasswordResets" r JOIN "Users" u ON u.id = r."userId" WHERE u.email = 'convite@rede-teste.com' AND r."usedAt" IS NULL`) === "1", "the old link still works");
    });
    backend = spawn("node", ["dist/server.js"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    let log = "";
    backend.stdout.on("data", d => (log += d));
    backend.stderr.on("data", d => (log += d));
    global.__backendLog = () => log;
    await waitFor(async () => (await axios.post(`${API}/auth/login`, { email: "admin@whaticket.com", password: "admin" }, { validateStatus: () => true })).status === 200, 30000, "backend up");
    const admin = (await http.post("/auth/login", { email: "admin@whaticket.com", password: "admin" })).data.token;
    await test("the administrator invited by the environment creates the password by the link and enters", async () => {
      const token = String(global.__adminInviteLink || "").split("/").pop();
      const check = await http.get(`/auth/reset/${token}`);
      assert(check.data.valid === true && check.data.purpose === "invite", `the link: ${JSON.stringify(check.data)}`);
      assert((await http.post("/auth/reset", { token, password: "senha-da-dona-1" })).status === 200, "create the password");
      const login = await http.post("/auth/login", { email: "convite@rede-teste.com", password: "senha-da-dona-1" });
      assert(login.status === 200 && login.data.user.profile === "admin", `login ${login.status}`);
    });
    const mkUser = async (name, email, role) => {
      const r = await http.post("/users", { name, email, password: "senha123", role, profile: "user" }, as(admin));
      assert(r.status === 200, `create ${name}: ${r.status} ${JSON.stringify(r.data)}`);
      return (await http.post("/auth/login", { email, password: "senha123" })).data.token;
    };
    // the coordination and the consultant come from the invites of the setup assistant (below)
    let coord, consultor;

    await test("a new installation has no brand: no name, no logo, not configured, the time zone of Brasília", async () => {
      const r = await http.get("/company/public");
      assert(r.status === 200, `public ${r.status}`);
      assert(r.data.configured === false && r.data.name === "" && r.data.logo === "" && r.data.cnpj === "" && r.data.footer === "", `public company: ${JSON.stringify(r.data)}`);
      assert(r.data.timezone === "America/Sao_Paulo", `time zone ${r.data.timezone}`);
      assert(!/cruzeiro|sested|porto velho|porto_velho/i.test(JSON.stringify(r.data)), "the public company mentions the current operation");
      assert(psql(DB, `SELECT COUNT(*) FROM "Settings" WHERE key IN ('company_name', 'company_logo', 'company_footer', 'mec_rules_enabled', 'institution_name')`) === "0", "the migration wrote values of the current operation on an empty database");
      assert(psql(DB, `SELECT value FROM "Settings" WHERE key = 'appTimezone'`) === "America/Sao_Paulo", "the time zone of the current operation stayed on a new installation");
      assert((await http.get("/company/logo")).status === 404, "a logo is served on a new installation");
    });

    // the criterion of ESP-015: a new installation shows no name, place or brand of the current operation on its screens, e-mails and pages
    const MENTION = /cruzeiro|sested|porto[ _]velho|rond[oô]nia|vilhena|ter estrela/i;
    const noMention = (what, value) => { const s = typeof value === "string" ? value : JSON.stringify(value); const m = s.match(MENTION); assert(!m, `${what} mentions the current operation: "...${m ? s.slice(Math.max(0, m.index - 60), m.index + 40) : ""}..."`); };
    await test("a new installation: no mention of the current operation in its data, e-mails, ready flows and agents, or public page", async () => {
      noMention("institutions", (await http.get("/institutions", as(admin))).data);
      noMention("proposal models", (await http.get("/proposal-templates", as(admin))).data);
      const quick = (await http.get("/quickAnswers", as(admin))).data;
      noMention("quick replies", quick);
      assert(JSON.stringify(quick).includes("{{empresa}}"), "the quick replies lost the name of the company");
      noMention("settings", (await http.get("/settings", as(admin))).data);
      const flows = (await http.get("/flow-templates", as(admin))).data;
      assert(flows.length > 0 && !flows.some(f => f.key === "sested-qualificacao"), "the bot of another client is offered");
      noMention("ready flows", flows);
      // the ready agents, their internal keys included (the key of the commercial one used to carry the name of the current operation)
      noMention("ready agents", (await http.get("/ai-agent-templates", as(admin))).data);
      // an agent made from the ready commercial template: its prompt and its knowledge carry no name nor rule of the current operation
      const made = await http.post("/ai-agents/from-template", { template: "graduacao_comercial", name: "Comercial", createFunnel: false }, as(admin));
      assert(made.status === 200 || made.status === 201, `agent from the template: ${made.status} ${JSON.stringify(made.data)}`);
      noMention("agent prompt", psql(DB, `SELECT COALESCE("systemPrompt", '') FROM "AiAgents" WHERE id = ${Number(made.data.agentId)}`));
      noMention("agent knowledge", psql(DB, `SELECT COALESCE(string_agg(title || ' ' || content, ' '), '') FROM "KbDocuments" WHERE "agentId" = ${Number(made.data.agentId)}`));
      assert(psql(DB, `SELECT COUNT(*) FROM "KbDocuments" WHERE "agentId" = ${Number(made.data.agentId)} AND topic LIKE 'institutional/mec%'`) === "0", "the rules of the MEC went to a new installation");
      // the default catalogue of the current operation is not offered
      const catalog = await http.post("/courses/load-default", {}, as(admin));
      assert(catalog.status === 409 && catalog.data.error === "ERR_CATALOG_NOT_AVAILABLE", `the catalogue of the current operation: ${catalog.status}`);
      // every e-mail the system sends
      const mails = (await http.get("/mail/templates", as(admin))).data;
      assert(mails.length >= 5, `e-mails: ${mails.length}`);
      for (const m of mails) {
        const p = await http.get(`/mail/templates/${m.key}/preview`, as(admin));
        assert(p.status === 200, `preview ${m.key}: ${p.status}`);
        noMention(`e-mail ${m.key}`, `${p.data.subject} ${p.data.html} ${p.data.text}`);
      }
      // the public form of leads
      psql(DB, `INSERT INTO "Settings" (key, value, "createdAt", "updatedAt") VALUES ('crm_form_token', 'formteste123', NOW(), NOW()) ON CONFLICT (key) DO UPDATE SET value = 'formteste123'`);
      const page = await http.get("/leadform/formteste123");
      assert(page.status === 200, `lead form ${page.status}`);
      noMention("lead form", page.data);
    });

    // ------------------------------------------------------------ the setup assistant: from 0 to ready
    console.log("\nAssistente de implantação");
    const status = async () => (await http.get("/setup/status", as(admin))).data;
    const accept = async link => {
      const token = link.split("/").pop();
      const check = await http.get(`/auth/reset/${token}`);
      assert(check.data.valid === true && check.data.purpose === "invite", `the invite link: ${JSON.stringify(check.data)}`);
      const r = await http.post("/auth/reset", { token, password: "senha-forte-1" });
      assert(r.status === 200, `create the password: ${r.status} ${JSON.stringify(r.data)}`);
      return token;
    };
    let poloA, poloB, coordInvite;
    await test("the assistant takes an empty installation to ready: company, a polo, two people invited, a connection", async () => {
      const s0 = await status();
      assert(JSON.stringify(s0.steps) === JSON.stringify({ company: false, polos: false, team: false, whatsapp: false, ai: false }) && s0.ready === false, `at the start: ${JSON.stringify(s0.steps)}`);
      assert((await http.get("/setup/status", as(admin))).status === 200, "status");
      // 1. the company
      assert((await http.put("/company", { name: "Rede Assistente", timezone: "America/Sao_Paulo" }, as(admin))).status === 200, "company");
      // 2. one polo (and another, for the cut by polo below)
      poloA = (await http.post("/polos", { name: "Polo Centro", city: "Campinas", state: "SP" }, as(admin))).data.id;
      poloB = (await http.post("/polos", { name: "Polo Norte", city: "Manaus", state: "AM" }, as(admin))).data.id;
      assert(poloA && poloB, "polos");
      // 3. two people invited: the coordination of polo A and a consultant of polo A
      const c1 = await http.post("/invites", { name: "Coordenação Teste", email: "coord@x.com", role: "coordenacao", poloId: poloA }, as(admin));
      assert(c1.status === 201 && /\/redefinir-senha\/[a-f0-9]{64}$/.test(c1.data.link) && c1.data.mailed === false, `invite 1: ${c1.status} ${JSON.stringify(c1.data)}`);
      const c2 = await http.post("/invites", { name: "Consultor Teste", email: "consultor@x.com", role: "consultor", poloId: poloA }, as(admin));
      assert(c2.status === 201, `invite 2: ${c2.status}`);
      coordInvite = c1.data;
      const s3 = await status();
      assert(s3.steps.company && s3.steps.polos && s3.steps.team && !s3.steps.whatsapp && s3.team.total === 2 && s3.team.invited === 2 && !s3.ready, `after the team: ${JSON.stringify(s3)}`);
      // the invited are in the team of their polo, with their function
      assert(psql(DB, `SELECT string_agg(role, ',' ORDER BY role) FROM "PoloMembers" WHERE "poloId" = ${poloA}`) === "comercial,coordenacao", "the invited were not placed in the polo");
      // 4. a connection (a number by QR Code: a client may use no official number at all)
      psql(DB, `INSERT INTO "Whatsapps" (name, status, channel, "isDefault", "createdAt", "updatedAt") VALUES ('WhatsApp do polo', 'CONNECTED', 'whatsapp', true, NOW(), NOW())`);
      const s4 = await status();
      assert(s4.ready === true && s4.steps.whatsapp && !s4.steps.ai, `ready: ${JSON.stringify(s4.steps)} ${s4.ready}`);
      // the readiness of the system says the same, with nothing required left: what the assistant leaves optional (official number and
      // the Meta, the AI, the tutoring) is a recommendation while the installation does not use it
      psql(DB, `UPDATE "AiAgents" SET active = false`);
      const items = (await http.get("/system/readiness", as(admin))).data.items;
      for (const key of ["company", "polos", "team", "connections"]) assert(items.find(i => i.key === key)?.ok === true, `readiness ${key}: ${JSON.stringify(items.find(i => i.key === key))}`);
      const requiredLeft = items.filter(i => i.level === "required" && !i.ok).map(i => i.key);
      assert(!requiredLeft.length, `the assistant says ready, the readiness still requires: ${requiredLeft.join(", ")}`);
      // once the installation uses them, they are required again (as in the current operation)
      psql(DB, `INSERT INTO "Whatsapps" (name, status, channel, "isDefault", "createdAt", "updatedAt") VALUES ('Número oficial', 'CONNECTED', 'whatsapp_cloud', false, NOW(), NOW())`);
      psql(DB, `UPDATE "AiAgents" SET active = true`);
      psql(DB, `INSERT INTO "Users" (name, email, "passwordHash", profile, role, "createdAt", "updatedAt") VALUES ('Tutor Provisório', 'tutor-provisorio@x.com', 'x', 'user', 'tutor', NOW(), NOW())`);
      const using = (await http.get("/system/readiness", as(admin))).data.items;
      const levelOf = key => (using.find(i => i.key === key) || {}).level;
      for (const key of ["numbers", "webhook", "templates_allowed", "templates", "tutoria"]) assert(levelOf(key) === "required", `${key} is not required once in use: ${levelOf(key)}`);
      if (psql(DB, `SELECT COUNT(*) FROM "AiAgents"`) !== "0") assert(levelOf("ai") === "required", `ai is not required with an agent on: ${levelOf("ai")}`);
      psql(DB, `DELETE FROM "Whatsapps" WHERE name = 'Número oficial'; DELETE FROM "Users" WHERE email = 'tutor-provisorio@x.com'; UPDATE "AiAgents" SET active = false`);
      // the invited create their own passwords and enter
      await accept(c1.data.link);
      await accept(c2.data.link);
      coord = (await http.post("/auth/login", { email: "coord@x.com", password: "senha-forte-1" })).data.token;
      consultor = (await http.post("/auth/login", { email: "consultor@x.com", password: "senha-forte-1" })).data.token;
      assert(coord && consultor, "the invited could not enter with the password they created");
      assert((await status()).team.invited === 0, "an invite stays pending after the password was created");
    });

    await test("the ready pack: installed once the company has a name, all turned off, never again (not even what the client deleted)", async () => {
      // the company was named above: the pack goes in, in the background
      let installed = "";
      for (let i = 0; i < 40 && !installed; i++) {
        installed = psql(DB, `SELECT value FROM "Settings" WHERE key = 'starter_pack_installed'`);
        if (Object.keys(JSON.parse(installed || "{}")).length < 7) { installed = ""; await new Promise(r => setTimeout(r, 250)); }
      }
      assert(installed, "the ready pack was not installed after the company was named");
      const ids = JSON.parse(installed);
      const agentIds = Object.keys(ids).filter(k => k.startsWith("agent:")).map(k => ids[k]);
      const flowIds = Object.keys(ids).filter(k => k.startsWith("flow:")).map(k => ids[k]);
      assert(agentIds.length === 4 && flowIds.length === 3, `pack: ${installed}`);
      assert(psql(DB, `SELECT COUNT(*) FROM "AiAgents" WHERE id IN (${agentIds}) AND active = false AND "whatsappId" IS NULL AND "whatsappIds" IS NULL`) === "4", "an agent of the pack was born on or with a number");
      assert(psql(DB, `SELECT COUNT(*) FROM "ChatFlows" WHERE id IN (${flowIds}) AND status = 'draft' AND "whatsappId" IS NULL`) === "3", "a flow of the pack was born published");
      assert(psql(DB, `SELECT COUNT(*) FROM "AutomationTriggers" WHERE "flowId" IN (${flowIds}) AND active = false`) === "3", "the triggers of the pack");
      assert(psql(DB, `SELECT COUNT(*) FROM "AutomationTriggers" WHERE "flowId" IN (${flowIds}) AND active = true`) === "0", "a trigger of the pack was born on");
      noMention("ready pack", psql(DB, `SELECT COALESCE(string_agg(COALESCE("systemPrompt", '') || ' ' || name, ' '), '') FROM "AiAgents" WHERE id IN (${agentIds})`));
      const ready = (await http.get("/starter-pack", as(admin))).data;
      assert(ready.agents.length === 4 && ready.flows.length === 3, `ready to activate: ${JSON.stringify(ready)}`);
      assert((await http.get("/starter-pack", as(consultor))).status === 403, "a consultant sees the pack");
      // nothing of it counts in "Comece aqui"
      const steps = (await http.get("/system/getting-started", as(admin))).data.steps || [];
      const counted = key => (steps.find(x => x.key === key) || {}).count;
      assert(counted("agente") === 0 && counted("fluxo") === 0, `the pack counts in Comece aqui: ${JSON.stringify(steps.filter(x => ["agente", "fluxo"].includes(x.key)))}`);
      // the client deletes an agent and a flow; a new start (and a new save of the company) brings nothing back
      assert((await http.delete(`/ai-agents/${agentIds[0]}`, as(admin))).status === 200, "delete an agent of the pack");
      assert((await http.delete(`/flows/${flowIds[0]}`, as(admin))).status === 200, "delete a flow of the pack");
      const before = psql(DB, `SELECT (SELECT COUNT(*) FROM "AiAgents") || '/' || (SELECT COUNT(*) FROM "ChatFlows") || '/' || (SELECT COUNT(*) FROM "AutomationTriggers")`);
      execFileSync("node", ["scripts/bootstrap-production.js"], { cwd: ROOT, env: baseEnv(DB), stdio: "ignore" });
      await http.put("/company", { footer: "Cursos a distância" }, as(admin));
      await new Promise(r => setTimeout(r, 1000));
      const after = psql(DB, `SELECT (SELECT COUNT(*) FROM "AiAgents") || '/' || (SELECT COUNT(*) FROM "ChatFlows") || '/' || (SELECT COUNT(*) FROM "AutomationTriggers")`);
      assert(after === before, `the pack came back: ${before} -> ${after}`);
    });

    await test("the invite: single use, expires, a new one cancels the old; nobody enters before creating the password", async () => {
      const r = await http.post("/invites", { name: "Tutora Teste", email: "tutora@x.com", role: "tutor", poloId: poloA }, as(admin));
      assert(r.status === 201, `invite ${r.status}`);
      // no known password: the login is refused before the person creates one
      assert((await http.post("/auth/login", { email: "tutora@x.com", password: "" })).status !== 200, "the invited entered with no password");
      // a new link cancels the old one
      const again = await http.post(`/invites/${r.data.userId}/resend`, {}, as(admin));
      assert(again.status === 200 && again.data.link !== r.data.link, `resend ${again.status}`);
      assert((await http.get(`/auth/reset/${r.data.link.split("/").pop()}`)).data.valid === false, "the old link still works");
      // expired: refused
      const token = again.data.link.split("/").pop();
      psql(DB, `UPDATE "PasswordResets" SET "expiresAt" = NOW() - INTERVAL '1 minute' WHERE "userId" = ${r.data.userId} AND "usedAt" IS NULL`);
      assert((await http.get(`/auth/reset/${token}`)).data.valid === false, "an expired invite is valid");
      assert((await http.post("/auth/reset", { token, password: "senha-forte-1" })).data.error === "ERR_INVALID_RESET_TOKEN", "an expired invite set the password");
      // a fresh one, used once: the second use is refused
      const fresh = await http.post(`/invites/${r.data.userId}/resend`, {}, as(admin));
      const t2 = await accept(fresh.data.link);
      assert((await http.post("/auth/reset", { token: t2, password: "outra-senha-2" })).data.error === "ERR_INVALID_RESET_TOKEN", "an invite was used twice");
      // a reset link is still a reset (not an invite)
      assert(psql(DB, `SELECT value FROM "Settings" WHERE key = 'userCreation'`) === "disabled", "the sign-up opened");
    });

    await test("the invite respects the cut by polo: the coordination invites only into its polos and never the management", async () => {
      const inv = (tok, body) => http.post("/invites", body, as(tok));
      // the link of an invite of the coordination goes only by e-mail: with no e-mail set up, refused, and nobody is created
      const noMail = await inv(coord, { name: "Sem E-mail", email: "semmail@x.com", role: "consultor", poloId: poloA });
      assert(noMail.status === 400 && noMail.data.error === "ERR_MAIL_NOT_CONFIGURED" && !noMail.data.link, `the coordination invited with no e-mail: ${noMail.status} ${JSON.stringify(noMail.data)}`);
      assert(psql(DB, `SELECT COUNT(*) FROM "Users" WHERE email = 'semmail@x.com'`) === "0", "a refused invite created someone");
      await startSmtp();
      const mail = await http.put("/mail/settings", { host: "127.0.0.1", port: SMTP_PORT, secure: false, user: "envio@exemplo.com", fromName: "Rede Teste", pass: "abcd efgh ijkl mnop" }, as(admin));
      assert(mail.status === 200, `mail settings ${mail.status} ${JSON.stringify(mail.data)}`);
      const ok = await inv(coord, { name: "Consultor do Centro", email: "c2@x.com", role: "consultor", poloId: poloA });
      assert(ok.status === 201 && ok.data.mailed === true && !ok.data.link, `the coordination into its polo (by e-mail, no link on the screen): ${ok.status} ${JSON.stringify(ok.data)}`);
      await waitFor(() => mailedLinks("c2@x.com").length === 1, 12000, "the invite e-mail");
      // the administrator still gets the link on the screen (to send it another way)
      const byAdmin = await inv(admin, { name: "Consultor Admin", email: "c8@x.com", role: "consultor", poloId: poloA });
      assert(byAdmin.status === 201 && /\/redefinir-senha\/[a-f0-9]{64}$/.test(byAdmin.data.link), `the administrator lost the link: ${byAdmin.status}`);
      assert((await inv(coord, { name: "Consultor do Norte", email: "c3@x.com", role: "consultor", poloId: poloB })).status === 403, "the coordination invited into another polo");
      assert((await inv(coord, { name: "Sem Polo", email: "c4@x.com", role: "consultor" })).data.error === "ERR_INVITE_POLO_REQUIRED", "the coordination invited with no polo");
      assert((await inv(coord, { name: "Outro Admin", email: "c5@x.com", role: "admin", poloId: poloA })).status === 403, "the coordination invited an administrator");
      assert((await inv(coord, { name: "Outra Coord", email: "c6@x.com", role: "coordenacao", poloId: poloA })).status === 403, "the coordination invited a coordination");
      assert((await inv(consultor, { name: "X", email: "c7@x.com", role: "consultor", poloId: poloA })).status === 403, "a consultant invited");
      assert((await http.get("/setup/status", as(coord))).status === 403, "the coordination read the setup");
      const dup = await inv(admin, { name: "Repetido", email: "COORD@x.com", role: "consultor", poloId: poloA });
      assert(dup.status === 409 && dup.data.error === "ERR_USER_EMAIL_EXISTS", `a repeated e-mail: ${dup.status}`);
      assert((await inv(admin, { name: "R", email: "r@x.com", role: "consultor" })).data.error === "ERR_USER_NAME_SHORT", "a short name");
      assert((await inv(admin, { name: "Rui", email: "r@x.com", role: "gerente" })).data.error === "ERR_INVALID_ROLE", "an unknown role");
      assert(psql(DB, `SELECT COUNT(*) FROM "Users" WHERE email IN ('c3@x.com', 'c4@x.com', 'c5@x.com', 'c6@x.com', 'c7@x.com')`) === "0", "a refused invite created someone");
    });

    await test("a new invite link only for an invite still pending: never for a person who already created the password (no account taken)", async () => {
      const idOf = email => Number(psql(DB, `SELECT id FROM "Users" WHERE email = '${email}'`));
      const links = () => psql(DB, `SELECT COUNT(*) FROM "PasswordResets"`);
      const resend = (tok, email) => http.post(`/invites/${idOf(email)}/resend`, {}, as(tok));
      const before = links();
      // active people: the consultant of the polo of the coordination, the coordination itself, the administrator
      for (const [who, tok, email] of [["the coordination", coord, "consultor@x.com"], ["the administrator", admin, "consultor@x.com"], ["the administrator", admin, "coord@x.com"], ["the administrator", admin, "tutora@x.com"]]) {
        const r = await resend(tok, email);
        assert(r.status === 409 && r.data.error === "ERR_INVITE_NOT_PENDING" && !r.data.link, `${who} got a new link for the active ${email}: ${r.status} ${JSON.stringify(r.data)}`);
      }
      const adminId = Number(psql(DB, `SELECT id FROM "Users" WHERE profile = 'admin' ORDER BY id LIMIT 1`));
      const self = await http.post(`/invites/${adminId}/resend`, {}, as(admin));
      assert(self.status === 409 && !self.data.link, `a link for the administrator who was never invited: ${self.status}`);
      assert(links() === before, "a refused resend created a link");
      // a person who asked "Esqueci minha senha" after the invite is no longer an open invite
      const asked = await http.post("/invites", { name: "Acadêmico Teste", email: "acad@x.com", role: "academico", poloId: poloA }, as(admin));
      assert(asked.status === 201, `invite ${asked.status}`);
      psql(DB, `UPDATE "PasswordResets" SET "usedAt" = NOW() WHERE "userId" = ${asked.data.userId} AND "usedAt" IS NULL`);
      psql(DB, `INSERT INTO "PasswordResets" ("userId", "tokenHash", "expiresAt", purpose, "createdAt", "updatedAt") VALUES (${asked.data.userId}, 'x', NOW() + INTERVAL '1 hour', 'reset', NOW(), NOW())`);
      assert((await resend(admin, "acad@x.com")).status === 409, "a new invite link after a reset link");
      // still pending (never used, even if it expired): the coordination of the polo (by e-mail) and the administrator get a new one
      const open = await http.post("/invites", { name: "Consultora Pendente", email: "pendente@x.com", role: "consultor", poloId: poloA }, as(coord));
      assert(open.status === 201 && !open.data.link, `invite ${open.status}`);
      await waitFor(() => mailedLinks("pendente@x.com").length === 1, 12000, "the invite e-mail");
      psql(DB, `UPDATE "PasswordResets" SET "expiresAt" = NOW() - INTERVAL '1 minute' WHERE "userId" = ${open.data.userId} AND "usedAt" IS NULL`);
      const byCoord = await resend(coord, "pendente@x.com");
      assert(byCoord.status === 200 && byCoord.data.mailed === true && !byCoord.data.link, `the coordination resending a pending invite of its polo: ${byCoord.status} ${JSON.stringify(byCoord.data)}`);
      await waitFor(() => mailedLinks("pendente@x.com").length === 2, 12000, "the new invite e-mail");
      const [first, second] = mailedLinks("pendente@x.com");
      assert(first !== second && (await http.get(`/auth/reset/${first}`)).data.valid === false && (await http.get(`/auth/reset/${second}`)).data.valid === true, "the new link by e-mail did not replace the old one");
      const byAdmin = await resend(admin, "pendente@x.com");
      assert(byAdmin.status === 200 && byAdmin.data.link && !byAdmin.data.link.endsWith(second), `the administrator resending a pending invite: ${byAdmin.status}`);
      // once the password is created, no more links
      await accept(byAdmin.data.link);
      assert((await resend(admin, "pendente@x.com")).status === 409, "a new invite link after the password was created");
    });

    await test("the screen Usuários: who is still invited, the roles and the polos each one may invite into, cut by who asks", async () => {
      const opts = async tok => (await http.get("/invites", as(tok)));
      const a = await opts(admin);
      assert(a.status === 200 && a.data.roles.includes("admin") && a.data.polos.length >= 2, `administrator: ${a.status} ${JSON.stringify(a.data)}`);
      const idOf = email => Number(psql(DB, `SELECT id FROM "Users" WHERE email = '${email}'`));
      const pendingOf = d => d.pending.map(p => p.userId);
      // c2@x.com: invited by the coordination into polo A, never created the password; the consultant of polo A is active
      assert(pendingOf(a.data).includes(idOf("c2@x.com")) && !pendingOf(a.data).includes(idOf("consultor@x.com")), `pending for the administrator: ${JSON.stringify(a.data.pending)}`);
      assert(a.data.pending.every(p => p.expiresAt && typeof p.expired === "boolean" && !("link" in p) && !("email" in p)), "the pending list carries a link or personal data");
      const c = await opts(coord);
      assert(c.status === 200 && !c.data.roles.includes("admin") && !c.data.roles.includes("coordenacao"), `coordination roles: ${JSON.stringify(c.data.roles)}`);
      assert(JSON.stringify(c.data.polos.map(p => p.id)) === JSON.stringify([poloA]), `coordination polos: ${JSON.stringify(c.data.polos)}`);
      assert(pendingOf(c.data).includes(idOf("c2@x.com")), "the coordination does not see the pending invite of its polo");
      // a pending person only of polo B is not listed for the coordination of polo A
      const norte = await http.post("/invites", { name: "Pendente do Norte", email: "pnorte@x.com", role: "consultor", poloId: poloB }, as(admin));
      assert(norte.status === 201, `invite ${norte.status}`);
      assert(pendingOf((await opts(admin)).data).includes(norte.data.userId) && !pendingOf((await opts(coord)).data).includes(norte.data.userId), "the coordination sees a pending invite of another polo");
      assert((await opts(consultor)).status === 403, "a consultant read the invites");
    });

    await test("the resend looks at every polo of the person, not only the first: the coordination resends to someone also in its polo", async () => {
      // invited into polo B (not of the coordination), then also placed in polo A: polo B stays the first one listed
      const two = await http.post("/invites", { name: "Tutor Dois Polos", email: "doispolos@x.com", role: "tutor", poloId: poloB }, as(admin));
      assert(two.status === 201, `invite ${two.status}`);
      psql(DB, `INSERT INTO "PoloMembers" ("poloId", "userId", role, "createdAt", "updatedAt") VALUES (${poloA}, ${two.data.userId}, 'tutoria', NOW(), NOW())`);
      const r = await http.post(`/invites/${two.data.userId}/resend`, {}, as(coord));
      assert(r.status === 200 && !r.data.link, `the coordination of polo A resending to a person of polos B and A: ${r.status} ${JSON.stringify(r.data)}`);
      // only in polo B: refused
      const other = await http.post("/invites", { name: "Tutor do Norte", email: "norte@x.com", role: "tutor", poloId: poloB }, as(admin));
      assert((await http.post(`/invites/${other.data.userId}/resend`, {}, as(coord))).status === 403, "the coordination resent to a person of another polo");
    });

    await test("only the administrator reads and changes the company; anyone reads the public part", async () => {
      assert((await http.get("/company")).status === 401 && (await http.put("/company", { name: "X" })).status === 401, "without login");
      assert((await http.get("/company", as(coord))).status === 403 && (await http.put("/company", { name: "Rede Teste" }, as(coord))).status === 403, "the coordination changed the company");
      assert((await http.get("/company", as(consultor))).status === 403 && (await http.put("/company", { name: "Rede Teste" }, as(consultor))).status === 403, "a consultant changed the company");
      const pub = await http.get("/company/public");
      assert(JSON.stringify(Object.keys(pub.data).sort()) === JSON.stringify(["article", "cnpj", "color", "colorAccent", "configured", "footer", "legacy", "legalName", "logo", "mecRules", "modules", "name", "prospeccao", "socialFacebook", "socialInstagram", "socialLinkedin", "supportEmail", "supportPhone", "timezone", "uiV2"]), `public fields: ${Object.keys(pub.data)}`);
      assert(pub.data.legacy === false && pub.data.mecRules === false, "a new installation is marked as the current operation, or with its educational content on");
    });

    await test("the administrator fills the company: wrong data is refused with a clear code, right data shows at once", async () => {
      const bad = async (body, code) => { const r = await http.put("/company", body, as(admin)); assert(r.status === 400 && r.data.error === code, `${JSON.stringify(body)}: ${r.status} ${JSON.stringify(r.data)}`); };
      await bad({ name: "" }, "ERR_COMPANY_NAME");
      await bad({ name: "Rede Teste", cnpj: "11.222.333/0001-80" }, "ERR_COMPANY_CNPJ");
      await bad({ name: "Rede Teste", color: "azul" }, "ERR_COMPANY_COLOR");
      await bad({ name: "Rede Teste", supportEmail: "não é e-mail" }, "ERR_COMPANY_EMAIL");
      await bad({ name: "Rede Teste", supportPhone: "123" }, "ERR_COMPANY_PHONE");
      await bad({ name: "Rede Teste", socialInstagram: "http://instagram.com/x" }, "ERR_COMPANY_SOCIAL");
      await bad({ name: "Rede Teste", socialLinkedin: "https://evil.example/linkedin.com" }, "ERR_COMPANY_SOCIAL");
      await bad({ name: "Rede Teste", timezone: "Lua/Base" }, "ERR_INVALID_TIMEZONE");
      assert(psql(DB, `SELECT value FROM "Settings" WHERE key = 'company_name'`) === "Rede Assistente", "a refused change was saved");
      const ok = await http.put("/company", { name: "Rede Teste de Polos", legalName: "Rede Teste Ltda", cnpj: "11222333000181", color: "#123ABC", colorAccent: "#00AA55", footer: "Cursos a distância", supportEmail: "Suporte@Exemplo.com", supportPhone: "(11) 3333-4444", timezone: "America/Manaus" }, as(admin));
      assert(ok.status === 200 && ok.data.cnpj === CNPJ && ok.data.color === "#123abc" && ok.data.supportEmail === "suporte@exemplo.com" && ok.data.supportPhone === "1133334444", `saved: ${ok.status} ${JSON.stringify(ok.data)}`);
      const pub = (await http.get("/company/public")).data;
      assert(pub.configured === true && pub.name === "Rede Teste de Polos" && pub.timezone === "America/Manaus" && pub.footer === "Cursos a distância", `public after saving: ${JSON.stringify(pub)}`);
      // a field that did not come stays as it was
      assert((await http.put("/company", { footer: "Outra frase" }, as(admin))).data.name === "Rede Teste de Polos", "a partial change erased the name");
    });

    await test("the e-mails and the public form carry the name, the footer and the color of the company just saved", async () => {
      await http.put("/company", { article: "a" }, as(admin));
      const p = await http.get("/mail/templates/staff-welcome/preview", as(admin));
      const any = p.status === 200 ? p : await http.get(`/mail/templates/${(await http.get("/mail/templates", as(admin))).data[0].key}/preview`, as(admin));
      assert(any.data.html.includes("Rede Teste de Polos") && any.data.html.includes("#123abc"), "the e-mail does not carry the name and the color of the company");
      assert(any.data.html.includes("Outra frase"), "the e-mail does not carry the footer of the company");
      const page = (await http.get("/leadform/formteste123")).data;
      assert(page.includes("Rede Teste de Polos") && page.includes("Outra frase"), "the lead form does not carry the company");
      assert((await http.put("/company", { article: "x" }, as(admin))).data.error === "ERR_COMPANY_ARTICLE", "a wrong article was accepted");
    });

    await test("the time zone of the company decides the days of the system at once (no restart)", async () => {
      const settings = (await http.get("/settings", as(admin))).data;
      assert(settings.find(s => s.key === "appTimezone").value === "America/Manaus", "the time zone is not the one of the company");
      await http.put("/company", { timezone: "America/Sao_Paulo" }, as(admin));
      assert((await http.get("/company/public")).data.timezone === "America/Sao_Paulo", "the time zone did not change");
    });

    await test("the logo: only PNG, JPEG or WebP up to 1 MB; served to anyone with its type; removed on request", async () => {
      const send = (buf, name, type, tok = admin) => { const f = form(buf, name, type); return http.post("/company/logo", f, { headers: { ...f.getHeaders(), Authorization: `Bearer ${tok}` } }); };
      const svg = await send(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), "logo.svg", "image/svg+xml");
      assert(svg.status === 400 && svg.data.error === "ERR_COMPANY_LOGO", `an SVG was accepted: ${svg.status}`);
      const fake = await send(Buffer.from("not a png at all"), "logo.png", "image/png");
      assert(fake.status === 400 && fake.data.error === "ERR_COMPANY_LOGO", `a file named .png that is not one was accepted: ${fake.status}`);
      const big = await send(Buffer.concat([PNG, Buffer.alloc(1024 * 1024 + 10)]), "grande.png", "image/png");
      assert(big.status === 413 || (big.status === 400 && big.data.error === "ERR_COMPANY_LOGO_SIZE"), `a file over 1 MB: ${big.status} ${JSON.stringify(big.data)}`);
      assert((await send(PNG, "logo.png", "image/png", coord)).status === 403, "the coordination changed the logo");
      const ok = await send(PNG, "logo.png", "image/png");
      assert(ok.status === 200 && ok.data.logo === "custom", `upload ${ok.status} ${JSON.stringify(ok.data)}`);
      const served = await http.get("/company/logo", { responseType: "arraybuffer" });
      assert(served.status === 200 && served.headers["content-type"] === "image/png" && served.headers["x-content-type-options"] === "nosniff" && Buffer.from(served.data).equals(PNG), `served: ${served.status} ${served.headers["content-type"]}`);
      const first = psql(DB, `SELECT value FROM "Settings" WHERE key = 'company_logo'`);
      assert((await send(PNG, "outro.png", "image/png")).status === 200, "second upload");
      assert(!require("fs").existsSync(path.join(ROOT, "public", first)), "the replaced logo stayed on the disk");
      const removed = await http.delete("/company/logo", as(admin));
      assert(removed.status === 200 && removed.data.logo === "" && (await http.get("/company/logo")).status === 404, "the logo was not removed");
    });

    // ------------------------------------------------------------ the switches of the new screens (ESP-025, docs/UI-V2.md)
    console.log("\nChaves das telas novas (ui_v2)");
    const KEYS = ["ui_v2", "ui_v2_menu", "ui_v2_boasvindas", "ui_v2_caixa", "ui_v2_conexoes", "ui_v2_automacoes", "ui_v2_config", "ui_v2_boletos", "ui_v2_dashboard", "ui_v2_agentes", "ui_v2_revenda", "ui_v2_stats"];
    const flags = async () => (await http.get("/company/public")).data.uiV2;
    await test("ui_v2: sem login, /company/public traz só os booleanos, tudo desligado numa instalação nova (menos automações, agentes, configurações e estatísticas, ligadas por padrão), e nenhuma configuração interna", async () => {
      const r = await http.get("/company/public");
      assert(r.status === 200, `public ${r.status}`);
      assert(JSON.stringify(r.data.uiV2) === JSON.stringify({ all: false, menu: false, boasvindas: false, caixa: false, conexoes: false, automacoes: true, config: true, boletos: false, dashboard: false, agentes: true, revenda: false, stats: true }), `uiV2: ${JSON.stringify(r.data.uiV2)}`);
      // the answer carries no raw setting: no key of the table, no secret, no switch beyond these
      const text = JSON.stringify(r.data);
      for (const word of ["mail_pass", "userApiToken", "ui_v2", "retention_", "efi_", "meta_capi", "billets_", "token", "password"]) assert(!text.includes(word), `the public company carries "${word}"`);
      assert(Object.keys(r.data).every(k => !/_/.test(k)), `a raw setting key in the public company: ${Object.keys(r.data).join(",")}`);
    });
    await test("ui_v2: o administrador liga e desliga cada chave, na primeira gravação cria a linha, e o /company/public acompanha", async () => {
      assert(psql(DB, `SELECT COUNT(*) FROM "Settings" WHERE key IN ('ui_v2', 'ui_v2_menu', 'ui_v2_boasvindas', 'ui_v2_caixa', 'ui_v2_conexoes', 'ui_v2_automacoes', 'ui_v2_config', 'ui_v2_boletos', 'ui_v2_dashboard', 'ui_v2_agentes', 'ui_v2_revenda', 'ui_v2_stats')`) === "0", "a switch existed before anybody saved it");
      for (const k of KEYS) {
        const on = await http.put(`/settings/${k}`, { value: "true" }, as(admin));
        assert(on.status === 200 && on.data.value === "true", `${k} on: ${on.status} ${JSON.stringify(on.data)}`);
      }
      assert(JSON.stringify(await flags()) === JSON.stringify({ all: true, menu: true, boasvindas: true, caixa: true, conexoes: true, automacoes: true, config: true, boletos: true, dashboard: true, agentes: true, revenda: true, stats: true }), `all on: ${JSON.stringify(await flags())}`);
      for (const k of KEYS) assert((await http.put(`/settings/${k}`, { value: "false" }, as(admin))).status === 200, `${k} off`);
      assert((await http.put("/settings/ui_v2_menu", { value: "true" }, as(admin))).status === 200, "menu on");
      assert(JSON.stringify(await flags()) === JSON.stringify({ all: false, menu: true, boasvindas: false, caixa: false, conexoes: false, automacoes: false, config: false, boletos: false, dashboard: false, agentes: false, revenda: false, stats: false }), `only menu: ${JSON.stringify(await flags())}`);
      assert((await http.put("/settings/ui_v2_menu", { value: "false" }, as(admin))).status === 200, "menu off");
      assert(JSON.stringify(await flags()) === JSON.stringify({ all: false, menu: false, boasvindas: false, caixa: false, conexoes: false, automacoes: false, config: false, boletos: false, dashboard: false, agentes: false, revenda: false, stats: false }), "the switch did not go back off");
    });
    await test("ui_v2: valor que não é exatamente \"true\" ou \"false\" dá 400 e não grava", async () => {
      for (const bad of ["1", "sim", "TRUE", "", " true", "talvez", true, 1, null]) {
        const r = await http.put("/settings/ui_v2_caixa", { value: bad }, as(admin));
        assert(r.status === 400 && r.data.error === "ERR_INVALID_SETTING", `value ${JSON.stringify(bad)}: ${r.status} ${JSON.stringify(r.data)}`);
      }
      assert(JSON.stringify(await flags()) === JSON.stringify({ all: false, menu: false, boasvindas: false, caixa: false, conexoes: false, automacoes: false, config: false, boletos: false, dashboard: false, agentes: false, revenda: false, stats: false }), "a refused value changed a switch");
      // a key that is not one of these is not created by this route either
      assert((await http.put("/settings/ui_v2_outra", { value: "true" }, as(admin))).status === 404, "an unknown switch was created");
    });
    await test("ui_v2: coordenação e consultor recebem 403 ao alterar; nada muda", async () => {
      for (const [who, token] of [["coordination", coord], ["consultant", consultor]]) {
        for (const k of KEYS) {
          const r = await http.put(`/settings/${k}`, { value: "true" }, as(token));
          assert(r.status === 403, `${who} ${k}: ${r.status}`);
        }
      }
      assert((await http.put("/settings/ui_v2", { value: "true" })).status === 401, "an anonymous request changed a switch");
      assert(JSON.stringify(await flags()) === JSON.stringify({ all: false, menu: false, boasvindas: false, caixa: false, conexoes: false, automacoes: false, config: false, boletos: false, dashboard: false, agentes: false, revenda: false, stats: false }), "a refused request changed a switch");
    });

    // ------------------------------------------------------------ the plan of the installation (resale, helpers/Plan)
    console.log("\nPlano da instalação (revenda)");
    backend.kill("SIGTERM");
    await new Promise(r => backend.once("exit", r));
    const users = Number(psql(DB, `SELECT COUNT(*) FROM "Users"`));
    const polos = Number(psql(DB, `SELECT COUNT(*) FROM "Polos"`));
    backend = spawn("node", ["dist/server.js"], { cwd: ROOT, env: { ...env, PLANO: "Essencial", MAX_USUARIOS: String(users), MAX_POLOS: String(polos), MAX_OFICIAIS: "1", MODULOS: "campanhas", IA_TETO_DIARIO_USD: "2", RESELLER_OWNER_EMAILS: "admin@whaticket.com" }, stdio: ["ignore", "pipe", "pipe"] });
    backend.stdout.on("data", d => (log += d));
    backend.stderr.on("data", d => (log += d));
    await waitFor(async () => (await axios.get(`${API}/health`, { validateStatus: () => true })).status === 200, 30000, "backend up with the plan");
    const admin2 = (await http.post("/auth/login", { email: "admin@whaticket.com", password: "admin" })).data.token;
    await test("the limits of the plan: no user, polo or official number past them; the error says it is the plan", async () => {
      const inv = await http.post("/invites", { name: "Além do plano", email: "alem@x.com", role: "consultor", poloId: poloA }, as(admin2));
      assert(inv.status === 403 && inv.data.error === "ERR_PLAN_USERS_LIMIT", `invite past the plan: ${inv.status} ${JSON.stringify(inv.data)}`);
      assert(Number(psql(DB, `SELECT COUNT(*) FROM "Users"`)) === users, "a user was created past the plan");
      const polo = await http.post("/polos", { name: "Polo Extra", city: "Natal", state: "RN" }, as(admin2));
      assert(polo.status === 403 && polo.data.error === "ERR_PLAN_POLOS_LIMIT", `polo past the plan: ${polo.status} ${JSON.stringify(polo.data)}`);
      const imp = await http.post("/polos/import", { items: [{ name: "Polo Importado", city: "Natal", state: "RN" }] }, as(admin2));
      assert(imp.status !== 200 || (imp.data.created === 0 && imp.data.errors === 1), `polo import past the plan: ${imp.status} ${JSON.stringify(imp.data).slice(0, 200)}`);
      // the one official number the plan allows (the readiness step above removes the one it made)
      psql(DB, `INSERT INTO "Whatsapps" (name, status, channel, "isDefault", "createdAt", "updatedAt") VALUES ('Número oficial', 'CONNECTED', 'whatsapp_cloud', false, NOW(), NOW())`);
      const wa = await http.post("/whatsapp", { name: "Oficial 2", channel: "whatsapp_cloud", isDefault: false, queueIds: [], config: JSON.stringify({ phoneNumberId: "1", accessToken: "x" }) }, as(admin2));
      assert(wa.status === 403 && wa.data.error === "ERR_PLAN_OFFICIAL_LIMIT", `official number past the plan: ${wa.status} ${JSON.stringify(wa.data)}`);
    });
    await test("modules out of the plan answer 404 and are not offered; the core and the contracted ones work", async () => {
      const pub = (await http.get("/company/public")).data;
      assert(JSON.stringify(pub.modules) === JSON.stringify(["campanhas"]), `public modules: ${JSON.stringify(pub.modules)}`);
      const off = await http.get("/billets", as(admin2));
      assert(off.status === 404 && off.data.error === "ERR_PLAN_MODULE_OFF", `billets off: ${off.status}`);
      assert((await http.get("/affiliate-portal/x")).status === 404, "a public page of a module out of the plan answered");
      assert((await http.get("/campaigns", as(admin2))).status === 200, "a contracted module stopped");
      assert((await http.get("/tickets", as(admin2))).status === 200, "the core stopped");
    });
    await test("Plano e uso: the administrator reads the plan and the use; nobody else", async () => {
      const r = await http.get("/company/plan", as(admin2));
      assert(r.status === 200 && r.data.plan === "Essencial" && r.data.usage.users.limit === users && r.data.usage.users.used === users && r.data.ai.resellerCapUsd === 2, `plan: ${JSON.stringify(r.data)}`);
      assert(r.data.modules.find(m => m.key === "boletos").on === false && r.data.modules.find(m => m.key === "campanhas").on === true, "modules of the plan");
      assert((await http.get("/company/plan", as(coord))).status === 403, "the coordination read the plan");
    });
    await test("Planos e uso: the administrator reads the use of the installation; the coordination (of one polo) and the others never, with the switch on or off", async () => {
      const mine = await http.get("/company/plan-usage", as(admin2));
      const bar = key => mine.data.bars.find(b => b.key === key);
      assert(mine.status === 200 && bar("users").used === users && bar("users").limit === users && bar("polos").used === polos && bar("official").limit === 1, `plan usage: ${JSON.stringify(mine.data)}`);
      assert(typeof mine.data.ai.monthUsd === "number" && Array.isArray(mine.data.modules), "the administrator did not get the values");
      for (const on of ["false", "true"]) {
        assert((await http.put("/settings/ui_v2_config", { value: on }, as(admin2))).status === 200, `switch ${on}`);
        assert((await http.get("/company/plan-usage", as(coord))).status === 403, `the coordination read it (switch ${on})`);
        assert((await http.get("/company/plan-usage", as(consultor))).status === 403, "a consultant read it");
      }
      assert((await http.get("/company/plan-usage")).status === 401, "it answered without a login");
      await http.put("/settings/ui_v2_config", { value: "false" }, as(admin2));
    });
    await test("Planos e preços: only the owner of the resale edits (with a record); anyone reads the saved prices, with nothing else", async () => {
      // another administrator of the operation, who is not the owner (the same password as the first one)
      psql(DB, `INSERT INTO "Users" (name, email, "passwordHash", profile, role, "createdAt", "updatedAt") SELECT 'Outro Admin', 'outro-admin@x.com', "passwordHash", 'admin', 'admin', NOW(), NOW() FROM "Users" WHERE email = 'admin@whaticket.com'`);
      const other = (await http.post("/auth/login", { email: "outro-admin@x.com", password: "admin" })).data.token;
      assert(other, "the second administrator");
      const polo = { monthly: 1097.5, setup: 1997, extraUser: 49, users: 8, polos: 3, qr: 1, official: 1, aiCredits: 5000 };
      for (const [who, t] of [["another administrator", other], ["the coordination", coord], ["a consultant", consultor]]) {
        assert((await http.get("/revenda/planos", as(t))).status === 403, `${who} read the panel`);
        assert((await http.put("/revenda/planos/polo", polo, as(t))).status === 403, `${who} changed a price`);
      }
      assert((await http.put("/revenda/planos/polo", polo)).status === 401, "without a login");
      assert(psql(DB, `SELECT COUNT(*) FROM "ResellerPlans"`) === "0", "a refused request saved");
      const bad = await http.put("/revenda/planos/polo", { ...polo, monthly: -1 }, as(admin2));
      assert(bad.status === 400 && bad.data.error === "ERR_PLAN_VALUE", `negative: ${bad.status}`);
      const saved = await http.put("/revenda/planos/polo", polo, as(admin2));
      const mine = saved.data.plans.find(p => p.id === "polo");
      assert(saved.status === 200 && mine.saved && mine.monthly === 1097.5 && mine.users === 8, `save: ${saved.status} ${JSON.stringify(saved.data).slice(0, 200)}`);
      assert(saved.data.changes.some(c => c.field === "monthly" && c.from === "997" && c.to === "1097.5" && c.by), `the record: ${JSON.stringify(saved.data.changes)}`);
      const open = await http.get("/public/planos");
      assert(open.status === 200 && open.headers["cache-control"] === "public, max-age=60", `public: ${open.status}`);
      assert(open.data.plans.length === 4 && open.data.plans.find(p => p.id === "polo").monthly === 1097.5, "the public price is not the saved one");
      assert(!/@|updated|actor|saved|7\.82|fee/i.test(JSON.stringify(open.data)), `the public answer says too much: ${JSON.stringify(open.data).slice(0, 300)}`);
      // the generic settings route is not a way around: the values live in their own tables
      assert(Number(psql(DB, `SELECT COUNT(*) FROM "Settings" WHERE key ILIKE '%plan%price%'`)) === 0, "prices in the settings");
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
