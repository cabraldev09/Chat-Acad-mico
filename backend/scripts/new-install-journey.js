/* eslint-disable */
// The journey of a NEW client (ESP-015), on the screens, the way a real installation starts: an empty throw-away database, the migrations,
// the first administrator by invitation (bootstrap-production.js with ADMIN_INVITE=true, as deploy/tenants/novo-cliente.sh does), the API in
// production mode WITHOUT the test switches (no SKIP_DEFAULT_DATA, no COMPANY_PROFILE) and the production build of the screens. Then, in a
// headless Chrome: the administrator creates the password by the link, enters, lands on the setup assistant and goes through the five steps;
// the WhatsApp step adds a QR number (30 days of history by default, ESP-016/#319) and changes it to "only new messages"; the connections
// screen of T02 is checked with its key on and off; the invited people create their passwords and enter;
// the readiness agrees with the assistant; and no screen, e-mail preview, title or seeded data mentions the current operation.
// Nothing real is touched: local database (dropped at the end), local ports, no e-mail, no WhatsApp session (the QR number is marked
// connected in the throw-away database, there is no phone). Usage (folder backend, after `npm run build`; frontend with its packages):
//   node scripts/new-install-journey.js            (KEEP=1 keeps the database, the API and the screens running at the end)
const { spawn, execFileSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const axios = require("axios");
const puppeteer = require("puppeteer");

const ROOT = path.resolve(__dirname, "..");
const FRONT = path.resolve(ROOT, "../frontend");
const PGBIN = process.env.PG_BIN || path.dirname(execFileSync("which", ["psql"]).toString().trim());
const PGUSER = process.env.PGUSER || os.userInfo().username;
const DB = `chat_journey_${process.pid}_${crypto.randomBytes(3).toString("hex")}`;
const [API_PORT, WEB_PORT, SMTP_PORT] = require("./e2e-ports").freePorts(3);
// the e-mail of the installation, once the owner sets it up (the invites of the coordination go only by e-mail)
const smtp = require("./e2e-smtp")(SMTP_PORT);
const API = `http://localhost:${API_PORT}`;
const WEB = `http://localhost:${WEB_PORT}`;
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "journey-"));
const KEEP = process.env.KEEP === "1";
// the brand of the current operation: none of it may show in a new installation
const MENTION = /sested|cruzeiro|porto velho|porto_velho|vilhena|rond[oô]nia/gi;
const PASS = { owner: "Senha-da-dona-2026", team: "Senha-da-equipe-2026" };

const psql = q => execFileSync(`${PGBIN}/psql`, ["-X", "-U", PGUSER, "-d", DB, "-At", "-c", q]).toString().trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const check = (ok, name, detail = "") => { results.push([!!ok, name]); console.log(`  ${ok ? "✓" : "✗"} ${name}${!ok && detail ? `\n      ${detail}` : ""}`); return ok; };
const mentions = [];
const scan = (where, text) => { const m = String(text || "").match(MENTION); if (m) mentions.push(`${where}: ${[...new Set(m)].join(", ")}`); };

const env = {
  ...process.env, DATABASE_URL: "", DATABASE_URL_POOL: "", DB_SSL: "false", NODE_ENV: "production", DB_NAME: DB, DB_HOST: "localhost", DB_USER: PGUSER,
  DB_PASS: process.env.PGPASSWORD || "", DB_PORT: "5432", DB_DIALECT: "postgres", PORT: String(API_PORT), PROXY_PORT: String(API_PORT),
  BACKEND_URL: "http://localhost", PUBLIC_URL: API, FRONTEND_URL: WEB, SKIP_WHATSAPP_SESSIONS: "1", LOG_LEVEL: "warn",
  // throw-away values for this run only (production refuses to start without them)
  JWT_SECRET: crypto.randomBytes(24).toString("hex"), JWT_REFRESH_SECRET: crypto.randomBytes(24).toString("hex")
};
for (const k of ["COMPANY_PROFILE", "APP_TIMEZONE", "SKIP_DEFAULT_DATA", "ADMIN_PASSWORD", "ANTHROPIC_API_KEY", "OPENAI_API_KEY"]) delete env[k];

let api, web, browser;
const cleanup = () => {
  if (browser) browser.close().catch(() => {});
  smtp.close();
  if (KEEP) { console.log(`\nKEEP=1: database ${DB}, API ${API}, screens ${WEB} (stop them yourself)`); return; }
  for (const p of [api, web]) { try { process.kill(-p.pid); } catch (e) { try { p.kill(); } catch (x) {} } }
  try { execFileSync(`${PGBIN}/psql`, ["-X", "-U", PGUSER, "-d", "postgres", "-c", `DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`], { stdio: "ignore" }); } catch (e) {}
  fs.rmSync(OUT, { recursive: true, force: true });
};

// ------------------------------------------------------------------ the browser helpers
const textOf = page => page.evaluate(() => document.body.innerText);
// the text, the title and every picture of the screen (an <img> or a CSS background: the file name of a picture with the brand, QA-R03)
const picturesOf = page => page.evaluate(() => [...document.images].map(i => i.currentSrc || i.src)
  .concat([...document.querySelectorAll("*")].map(e => getComputedStyle(e).backgroundImage).filter(b => b && b !== "none"))
  .filter(u => !/^(url\(")?data:/.test(u)).join(" "));
const look = async (page, where) => {
  const t = await textOf(page);
  scan(where, t);
  scan(`${where} (título)`, await page.title());
  scan(`${where} (imagens)`, await picturesOf(page));
  return t;
};
const click = async (page, label, within = "") => {
  const ok = await page.evaluate((label, within) => {
    const root = within ? document.querySelector(within) : document;
    const el = root && [...root.querySelectorAll("button, a, [role=button]")].find(e => e.offsetParent !== null && (e.innerText || "").trim() === label);
    if (el) el.click();
    return !!el;
  }, label, within);
  if (!ok) throw new Error(`no button "${label}" on ${page.url()}`);
};
const clickStarting = async (page, start) => {
  if (!(await page.evaluate(s => { const b = [...document.querySelectorAll("button")].find(x => x.offsetParent !== null && (x.innerText || "").replace(/^\d+\n/, "").startsWith(s)); if (b) b.click(); return !!b; }, start))) throw new Error(`no step "${start}"`);
};
const fill = async (page, label, value) => {
  const id = label.startsWith("#") ? label.slice(1) : await page.evaluate(l => { const lab = [...document.querySelectorAll("label")].find(x => x.offsetParent !== null && x.innerText.replace("*", "").trim() === l); return lab ? lab.htmlFor : null; }, label);
  if (!id) throw new Error(`no field "${label}"`);
  await page.click(`[id="${id}"]`, { clickCount: 3 });
  await page.keyboard.press("Backspace");
  await page.type(`[id="${id}"]`, value);
};
const choose = async (page, label, option) => {
  if (!(await page.evaluate(l => { const lab = [...document.querySelectorAll("label")].find(x => x.offsetParent !== null && x.innerText.trim() === l); const box = lab && lab.parentElement.querySelector("[role=button], [aria-haspopup]"); if (box) box.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); return !!box; }, label))) throw new Error(`no select "${label}"`);
  await page.waitForSelector("[role=listbox] li", { timeout: 5000 });
  if (!(await page.evaluate(o => { const li = [...document.querySelectorAll("[role=listbox] li")].find(x => x.innerText.trim() === o); if (li) li.click(); return !!li; }, option))) throw new Error(`no option "${option}" in "${label}"`);
  await sleep(300);
};
const newPage = async () => {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 1366, height: 900 });
  page.on("pageerror", e => check(false, `sem erro de script em ${page.url()}`, e.message));
  return page;
};
const login = async (page, email, password) => {
  await page.goto(`${WEB}/login`, { waitUntil: "networkidle0" });
  await page.type("input[type=email], input[name=email]", email);
  await page.type("input[type=password]", password);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => !location.pathname.startsWith("/login"), { timeout: 15000 });
  await sleep(1500);
};
// the screen Usuários: the row of one person, and a button in it
const rowText = (page, email) => page.evaluate(e => { const r = [...document.querySelectorAll("tr")].find(x => x.innerText.includes(e)); return r ? r.innerText : ""; }, email);
const clickInRow = async (page, email, label) => {
  if (!(await page.evaluate((e, l) => { const r = [...document.querySelectorAll("tr")].find(x => x.innerText.includes(e)); const b = r && [...r.querySelectorAll("button")].find(x => x.innerText.trim() === l); if (b) b.click(); return !!b; }, email, label))) throw new Error(`no "${label}" in the row of ${email}`);
};
const resendButtons = page => page.$$eval("button", bs => bs.filter(b => b.offsetParent !== null && b.innerText.trim() === "Reenviar convite").length);
const waitFor = async (fn, ms, label) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(300); } throw new Error(`timeout: ${label}`); };
const createPassword = async (page, link, password) => {
  await page.goto(link, { waitUntil: "networkidle0" });
  const t = await look(page, "link de convite");
  if (!t.includes("Crie a sua senha")) return false;
  for (const input of await page.$$("input[type=password]")) await input.type(password);
  await click(page, "Salvar a nova senha");
  await page.waitForFunction(() => location.pathname.startsWith("/login"), { timeout: 10000 });
  return true;
};

(async () => {
  process.on("SIGINT", () => { cleanup(); process.exit(1); });
  try {
    console.log("\nInstalação nova, do jeito real (banco vazio, migrações, administrador por convite)");
    execFileSync(`${PGBIN}/psql`, ["-X", "-U", PGUSER, "-d", "postgres", "-c", `CREATE DATABASE ${DB}`], { stdio: "ignore" });
    execFileSync("npx", ["sequelize", "db:migrate"], { cwd: ROOT, env, stdio: "ignore" });
    const boot = execFileSync("node", ["scripts/bootstrap-production.js"], { cwd: ROOT, env: { ...env, ADMIN_EMAIL: "dona@rede-nova.test", ADMIN_NAME: "Dona da Rede", ADMIN_INVITE: "true" } }).toString();
    check(!/redefinir-senha|[a-f0-9]{64}/.test(boot), "o link do administrador não vai para o registro", boot);
    const link = execFileSync("node", ["scripts/admin-invite-link.js", "dona@rede-nova.test"], { cwd: ROOT, env }).toString().trim();
    check(/\/redefinir-senha\/[a-f0-9]{64}$/.test(link), "o comando manual gera o link do administrador");
    check(psql(`SELECT COUNT(*) FROM "Polos"`) === "0" && psql(`SELECT COUNT(*) FROM "Courses"`) === "0", "nenhum polo nem curso de outro cliente");

    await smtp.start();
    api = spawn("node", ["dist/server.js"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
    let apiLog = ""; api.stdout.on("data", d => (apiLog += d)); api.stderr.on("data", d => (apiLog += d));
    const up = async (url, ms) => { const end = Date.now() + ms; while (Date.now() < end) { try { if ((await axios.get(url, { validateStatus: () => true })).status === 200) return true; } catch (e) {} await sleep(500); } return false; };
    if (!(await up(`${API}/company/public`, 60000))) throw new Error(`the API did not start:\n${apiLog.slice(-2000)}`);
    await sleep(8000); // the leader tasks of the start (seeds) run now
    const dump = execFileSync(`${PGBIN}/pg_dump`, ["-U", PGUSER, "--data-only", "--exclude-table-data=\"SequelizeMeta\"", DB], { stdio: ["ignore", "pipe", "ignore"] }).toString();
    scan("dados do banco depois da partida", dump);

    console.log("\nTelas (build de produção)");
    execFileSync("npx", ["vite", "build", "--outDir", path.join(OUT, "build"), "--emptyOutDir"], { cwd: FRONT, env: { ...process.env, VITE_BACKEND_URL: `${API}/` }, stdio: "ignore" });
    web = spawn("npx", ["vite", "preview", "--outDir", path.join(OUT, "build"), "--port", String(WEB_PORT), "--strictPort"], { cwd: FRONT, env: { ...process.env, VITE_BACKEND_URL: `${API}/`, BROWSER: "none" }, stdio: "ignore", detached: true });
    if (!(await up(`${WEB}/login`, 60000))) throw new Error("the screens did not start");
    browser = await puppeteer.launch({ headless: "new", args: ["--no-sandbox"], executablePath: process.env.CHROME_BIN || undefined });

    // the public pages of the new installation
    let page = await newPage();
    for (const p of ["/login", "/aproveitamento", "/esqueci-a-senha"]) { await page.goto(`${WEB}${p}`, { waitUntil: "networkidle0" }); await look(page, `página pública ${p}`); }
    // the public site of the product (QA-R04: its sample conversation named the city of the current operation)
    await page.goto(`${WEB}/site`, { waitUntil: "networkidle0" }); await sleep(1500);
    const site = await look(page, "página pública /site");
    check(!new RegExp(MENTION.source, "i").test(site) && /quero saber de Pedagogia/i.test(site), "R04: o /site não cita a cidade nem a marca da operação atual (e mostra a conversa de exemplo)");

    console.log("\nAdministrador: senha pelo convite, entrada e assistente");
    check(await createPassword(page, link, PASS.owner), "a dona cria a senha pelo link do convite");
    await login(page, "dona@rede-nova.test", PASS.owner);
    // the first access of the administrator of an installation with no polo opens the assistant on the step Polos ("Fazer depois" does not trap)
    await page.waitForFunction(() => location.pathname === "/implantacao", { timeout: 15000 }); await sleep(1200);
    const first = await look(page, "assistente (início)");
    check(page.url().endsWith("/implantacao?passo=polos") && /Fazer depois/.test(first), "depois do login, a instalação sem polo abre o assistente no passo Polos, sem prender", page.url());
    // the company still comes first in this journey: the step Empresa
    await page.goto(`${WEB}/implantacao?passo=company`, { waitUntil: "networkidle0" }); await sleep(1500);
    // 1. the company and the institution it sells
    await fill(page, "Nome da empresa", "Rede Escola Nova");
    await fill(page, "CNPJ", "11.222.333/0001-81");
    await fill(page, "E-mail de suporte", "suporte@rede-nova.test");
    await fill(page, "Telefone de suporte", "(11) 3333-4444");
    await click(page, "Salvar"); await sleep(1500);
    await click(page, "Renomear"); await sleep(300);
    const inst = 'input[aria-label="Nome da instituição"]';
    await page.click(inst, { clickCount: 3 }); await page.keyboard.press("Backspace"); await page.type(inst, "Universidade Parceira");
    await page.evaluate(sel => [...document.querySelector(sel).closest("li").querySelectorAll("button")].find(b => b.innerText.trim() === "Salvar").click(), inst);
    await sleep(1500);
    let t = await look(page, "assistente: empresa");
    check(/Empresa\nFeito/.test(t) && t.includes("Universidade Parceira"), "passo 1: empresa e instituição salvas");
    // 2. a polo
    await click(page, "Próximo passo"); await sleep(800);
    await fill(page, "#polo-nome", "Polo Centro"); await fill(page, "#polo-cidade", "Campinas"); await fill(page, "#polo-uf", "SP");
    await click(page, "Cadastrar polo"); await sleep(1500);
    t = await look(page, "assistente: polos");
    check(/Polos\nFeito/.test(t), "passo 2: polo cadastrado");
    // 3. two people invited
    await click(page, "Próximo passo"); await sleep(800);
    for (const [name, email, role] of [["Coordenação Centro", "coord@rede-nova.test", "Coordenação"], ["Consultora Centro", "consultora@rede-nova.test", "Consultor"]]) {
      await fill(page, "#convite-nome", name); await fill(page, "#convite-email", email);
      await choose(page, "Perfil", role); await choose(page, "Polo", "Polo Centro");
      await click(page, "Convidar"); await sleep(1800);
    }
    t = await look(page, "assistente: funcionários");
    const links = await page.$$eval("code", c => c.map(x => x.innerText.trim()));
    check(/Funcionários\nFeito/.test(t) && links.length === 2 && /2 pessoa\(s\) na equipe, 2 ainda sem criar a senha/.test(t), "passo 3: dois convites, com o link na tela do administrador", `${links.length} links`);
    // 4. a number by QR Code, on the screen Conexões
    await click(page, "Próximo passo"); await sleep(800);
    await click(page, "Abrir Conexões"); await page.waitForFunction(() => location.pathname === "/connections"); await sleep(1500);
    // "Outros canais" opens the form already on another channel, never on the QR Code one (the defect of T02: both cards ran the same function)
    await clickStarting(page, "Outros canais"); await sleep(1200);
    const others = await page.evaluate(() => { const d = document.querySelector("[role=dialog]"); return d ? d.innerText : ""; });
    check(/WhatsApp Cloud API/.test(others) && !/Responsável pelo número/.test(others), "\"Outros canais\" abre o formulário em outro canal, não no WhatsApp por QR Code");
    await page.keyboard.press("Escape"); await sleep(800);
    await clickStarting(page, "Adicionar WhatsApp"); await sleep(1200);
    // the name is the first text field of the form (it has no id of its own)
    await page.type("[role=dialog] input:not([type=checkbox]):not([type=radio])", "WhatsApp Centro");
    await click(page, "Adicionar", "[role=dialog]"); await sleep(2500);
    t = await look(page, "Conexões");
    check(psql(`SELECT COUNT(*) FROM "Whatsapps" WHERE name = 'WhatsApp Centro' AND "historyMode" IS NULL`) === "1" && /Histórico: Últimos 30 dias \(padrão\), sem leitura da IA/.test(t), "o número novo fica no padrão: últimos 30 dias, sem leitura da IA");
    // there is no phone here: the number is marked connected in the throw-away database. Since #319 nothing is asked on connecting
    psql(`UPDATE "Whatsapps" SET status = 'CONNECTED' WHERE name = 'WhatsApp Centro'`);
    await page.reload({ waitUntil: "networkidle0" }); await sleep(2500);
    check(!(await page.$("[role=dialog]")), "ao conectar, nada é perguntado (a cópia usa o padrão)");
    // the management changes the choice on "Trazer histórico", with the warning about personal data
    await click(page, "Trazer histórico"); await page.waitForSelector("[role=dialog]", { timeout: 8000 }); await sleep(800);
    const dialog = await page.evaluate(() => document.querySelector("[role=dialog]").innerText);
    scan("pergunta do histórico", dialog);
    check(dialog.includes("O que este número traz para o sistema?") && /LGPD/.test(dialog), "\"Trazer histórico\" abre a escolha com o aviso de dados pessoais");
    await page.click('[role=dialog] input[type=radio][value=none]');
    await click(page, "Confirmar", "[role=dialog]"); await sleep(1500);
    t = await look(page, "Conexões (escolhido)");
    check(/Histórico: Só mensagens novas/.test(t), "escolha registrada: só mensagens novas");
    // 5. the AI (optional) and the end
    await page.goto(`${WEB}/implantacao`, { waitUntil: "networkidle0" }); await sleep(2000);
    await clickStarting(page, "IA"); await sleep(800);
    await click(page, "Criar o agente comercial"); await sleep(3000);
    t = await look(page, "assistente: IA");
    check(t.includes("já está pronto"), "o assistente diz que o sistema está pronto");
    const agent = psql(`SELECT COALESCE(string_agg(COALESCE("systemPrompt", ''), ' '), '') FROM "AiAgents"`);
    scan("texto do agente de IA criado", agent);
    scan("base de conhecimento do agente", psql(`SELECT COALESCE(string_agg(title || ' ' || content, ' '), '') FROM "KbDocuments"`));
    await click(page, "Concluir"); await sleep(1500);
    check(page.url().endsWith("/tickets"), "Concluir leva às conversas", page.url());
    // the readiness says the same as the assistant
    await page.goto(`${WEB}/configuracoes?secao=prontidao`, { waitUntil: "networkidle0" }); await sleep(2500);
    t = await look(page, "Prontidão");
    check(!/Faltam \d+ ajustes? obrigatórios?/.test(t), "a Prontidão não exige nada além do que o assistente pede", (t.match(/Faltam[^\n]+/) || [""])[0]);
    // every screen of the menu, as the administrator
    const menu = await page.$$eval(".MuiDrawer-paper a[href], nav a[href]", as => [...new Set(as.map(a => a.getAttribute("href")).filter(h => h && h.startsWith("/")))]);
    for (const href of menu) { await page.goto(`${WEB}${href}`, { waitUntil: "networkidle0" }).catch(() => {}); await sleep(800); await look(page, `menu ${href}`); }
    check(menu.length >= 10, `varredura do menu do administrador (${menu.length} telas)`);
    check(menu.includes("/analise-curricular"), "a Análise curricular está na varredura");
    check(!mentions.some(m => m.includes("(imagens)")), "R03: nenhuma imagem com a marca da operação atual (telas públicas, assistente e menu)", mentions.filter(m => m.includes("(imagens)")).join("\n      "));
    // the e-mails the system sends, in the preview of each one
    const token = (await axios.post(`${API}/auth/login`, { email: "dona@rede-nova.test", password: PASS.owner })).data.token;
    const auth = { headers: { Authorization: `Bearer ${token}` } };
    for (const m of (await axios.get(`${API}/mail/templates`, auth)).data) { const p = (await axios.get(`${API}/mail/templates/${m.key}/preview`, auth)).data; scan(`e-mail ${m.key}`, `${p.subject} ${p.html}`); }
    // the ready AI agents, with their keys (PM-04: the key of the commercial one named the current operation)
    scan("agentes de IA prontos (com as chaves)", JSON.stringify((await axios.get(`${API}/ai-agent-templates`, auth)).data));

    console.log("\nRegras do MEC ligadas (R07)");
    // the owner turns on "Regras do MEC" and makes a commercial agent: it learns the rules, the norms and the formats; none of them may
    // name the polos, the state or the brand of the current operation (QA-R07: "polos de Porto Velho e Vilhena")
    await axios.put(`${API}/company`, { mecRules: true }, auth);
    const mecAgent = (await axios.post(`${API}/ai-agents/from-template`, { template: "graduacao_comercial", name: "Agente com as Regras do MEC", createFunnel: false }, auth)).data;
    const mecKb = psql(`SELECT COALESCE(string_agg(title || ' ' || content, ' '), '') FROM "KbDocuments" WHERE "agentId" = ${Number(mecAgent.agentId)}`);
    scan("base do agente com as Regras do MEC ligadas", mecKb);
    scan("texto do agente com as Regras do MEC ligadas", psql(`SELECT COALESCE("systemPrompt", '') FROM "AiAgents" WHERE id = ${Number(mecAgent.agentId)}`));
    check(/Portaria MEC 378\/2025/.test(mecKb) && /polos liberados para isso/.test(mecKb), "R07: com as Regras do MEC ligadas, o agente aprende as regras com os polos liberados da empresa, sem cidade da operação atual");
    check(!new RegExp(MENTION.source, "i").test(psql(`SELECT COALESCE(string_agg(title || ' ' || content, ' '), '') FROM "KbDocuments"`)), "R07: nenhum documento dos agentes cita a marca, os polos ou o estado da operação atual", (mecKb.match(MENTION) || []).join(", "));
    // back as it was: the rest of the journey is the one of a new installation (rules off)
    await axios.delete(`${API}/ai-agents/${Number(mecAgent.agentId)}`, auth);
    await axios.put(`${API}/company`, { mecRules: false }, auth);

    console.log("\nConexões novas (T02, chave ui_v2_conexoes): ligada e desligada");
    // the new screen behind its key: the same installation, the key on. A new browser context (the public company answer is cached for a minute)
    const flag = v => axios.put(`${API}/settings/ui_v2_conexoes`, { value: v }, auth);
    const pick = (pg, start) => pg.evaluate(st => { const b = [...document.querySelectorAll('[aria-label="Canais"] button')].find(x => x.offsetParent !== null && x.innerText.trim().startsWith(st)); if (b) b.click(); return !!b; }, start);
    await flag("false");
    const before = await newPage(); await login(before, "dona@rede-nova.test", PASS.owner);
    await before.goto(`${WEB}/connections`, { waitUntil: "networkidle0" }); await sleep(1500);
    t = await look(before, "Conexões (chave desligada)");
    check(/Adicionar WhatsApp/.test(t) && !/Conectar canal/.test(t), "chave desligada: a tela de Conexões é a de sempre");
    await flag("true");
    const cx = await newPage(); await login(cx, "dona@rede-nova.test", PASS.owner);
    await cx.goto(`${WEB}/connections`, { waitUntil: "networkidle0" }); await sleep(1800);
    t = await look(cx, "Conexões (chave ligada)");
    check(/Conectar canal/.test(t) && /WhatsApp Centro/.test(t) && /Conectado/.test(t) && /1\s*conectado/i.test(t) && !/Adicionar WhatsApp/.test(t), "chave ligada: resumo de saúde, a lista com o estado em texto e o botão Conectar canal");
    // a WhatsApp by QR Code: 3 clicks, no field (the name comes suggested)
    await click(cx, "Conectar canal"); await cx.waitForSelector("[role=dialog]", { timeout: 8000 }); await sleep(600);
    check(await pick(cx, "WhatsApp por QR Code"), "o catálogo lista o WhatsApp por QR Code");
    await sleep(500);
    await click(cx, "Conectar", "[role=dialog]");
    await waitFor(async () => psql(`SELECT COUNT(*) FROM "Whatsapps" WHERE name = 'WhatsApp' AND channel = 'whatsapp'`) === "1", 15000, "the QR number of the new screen");
    await sleep(1500);
    const qrText = await cx.evaluate(() => { const d = document.querySelector("[role=dialog]"); return d ? d.innerText : ""; });
    scan("modal do QR (tela nova)", qrText);
    check(/QR Code/.test(qrText), "o QR Code (ou o aviso de que está sendo gerado) aparece na mesma janela do cadastro", qrText.slice(0, 200));
    await click(cx, "Concluir", "[role=dialog]"); await sleep(1500);
    // the chat of the site: 0 fields, and the code to paste comes in the last window (no need to open "Editar")
    await click(cx, "Conectar canal"); await cx.waitForSelector("[role=dialog]", { timeout: 8000 }); await sleep(500);
    await click(cx, "Chat do site", "[role=dialog]"); await sleep(300);
    check(await pick(cx, "Chat do site"), "o catálogo lista o chat do site");
    await sleep(400);
    await click(cx, "Conectar", "[role=dialog]");
    await waitFor(async () => /widget\.js\?token=/.test(await cx.evaluate(() => { const d = document.querySelector("[role=dialog]"); return d ? d.innerText : ""; })), 20000, "the code of the site chat in the last window");
    check(true, "chat do site: o código para colar no site aparece na janela final");
    await click(cx, "Concluir", "[role=dialog]"); await sleep(1500);
    t = await look(cx, "Conexões (depois de conectar)");
    check(/Chat do site/.test(t) && psql(`SELECT COUNT(*) FROM "Whatsapps"`) === "3", "os dois canais novos aparecem na lista");
    // every screen ok with the key on, then back: the key off returns the screen of always
    await flag("false");
    const after = await newPage(); await login(after, "dona@rede-nova.test", PASS.owner);
    await after.goto(`${WEB}/connections`, { waitUntil: "networkidle0" }); await sleep(1500);
    t = await look(after, "Conexões (chave desligada de novo)");
    check(/Adicionar WhatsApp/.test(t) && !/Conectar canal/.test(t), "desligar a chave devolve a tela de sempre");

    console.log("\nUsuários: convites pendentes (PM-02)");
    const owner = page;
    await owner.goto(`${WEB}/users`, { waitUntil: "networkidle0" }); await sleep(1500);
    await look(owner, "Usuários (administrador)");
    check(/Convite pendente/.test(await rowText(owner, "consultora@rede-nova.test")) && (await resendButtons(owner)) === 2, "os dois convidados aparecem com \"Convite pendente\" e \"Reenviar convite\"; a dona, que já entrou, sem botão");
    await clickInRow(owner, "consultora@rede-nova.test", "Reenviar convite"); await sleep(1500);
    const again = await owner.evaluate(() => { const c = document.querySelector("[role=dialog] code"); return c ? c.innerText.trim() : ""; });
    check(/\/redefinir-senha\/[a-f0-9]{64}$/.test(again) && again !== links[0], "o administrador reenvia e vê o link novo na tela");
    await click(owner, "Fechar", "[role=dialog]"); await sleep(400);
    const old = await newPage(); await old.goto(links[0], { waitUntil: "networkidle0" }); await sleep(800);
    check((await textOf(old)).includes("não vale mais"), "o link antigo deixa de valer quando sai um novo");
    links[0] = again;
    // the owner sets up the e-mail of the installation (the test mail server): from now on the coordination can invite
    await axios.put(`${API}/mail/settings`, { host: "127.0.0.1", port: SMTP_PORT, secure: false, user: "envio@rede-nova.test", fromName: "Rede Escola Nova", pass: "abcd efgh ijkl mnop" }, auth);

    console.log("\nCentral do Afiliado (pública, pelo link do afiliado)");
    const aff = (await axios.post(`${API}/affiliates`, { name: "Afiliada Jornada", phone: "5511988880001", email: "afiliada@rede-nova.test", city: "Campinas" }, auth)).data;
    check(aff && aff.portalToken, "afiliado de teste cadastrado");
    page = await newPage();
    for (const tab of ["home", "materials", "campaigns", "learn", "referrals"]) { await page.goto(`${WEB}/afiliado/${aff.portalToken}#${tab}`, { waitUntil: "networkidle0" }); await sleep(900); await look(page, `Central do Afiliado #${tab}`); }
    // every ready message, the caption of Instagram among them (QA-R05: its hashtag was the one of the current operation)
    await page.goto(`${WEB}/afiliado/${aff.portalToken}#home`, { waitUntil: "networkidle0" }); await sleep(1200);
    const captions = [];
    for (const title of await page.$$eval('[aria-label="Situação"] .ca-chip', b => b.map(x => x.innerText.trim()))) {
      await page.evaluate(t => [...document.querySelectorAll('[aria-label="Situação"] .ca-chip')].find(x => x.innerText.trim() === t).click(), title); await sleep(300);
      captions.push(await textOf(page));
    }
    const all = captions.join("\n");
    scan("textos prontos do afiliado", all);
    check(captions.length >= 3 && /#redeescolanova/.test(all) && !/cruzeiro/i.test(all), "R05: a legenda do afiliado usa a hashtag da empresa (#redeescolanova), sem a da operação atual", `${captions.length} textos`);

    console.log("\nEquipe: os convidados criam a senha e entram");
    for (const [email, invite] of [["consultora@rede-nova.test", links.find(l => l) && links[0]], ["coord@rede-nova.test", links[1]]]) {
      page = await newPage();
      check(await createPassword(page, invite, PASS.team), `${email.split("@")[0]}: o convite abre "Crie a sua senha"`);
      await login(page, email, PASS.team);
      check(page.url().endsWith("/tickets"), `${email.split("@")[0]}: entra e começa nas conversas`, page.url());
      await look(page, `entrada ${email.split("@")[0]}`);
      await page.goto(invite, { waitUntil: "networkidle0" }); await sleep(800);
      check((await textOf(page)).includes("não vale mais"), `${email.split("@")[0]}: o mesmo link não vale uma segunda vez`);
    }

    console.log("\nCoordenação: convite pela tela Usuários (PM-01)");
    const coord = await newPage();
    await login(coord, "coord@rede-nova.test", PASS.team);
    await coord.goto(`${WEB}/users`, { waitUntil: "networkidle0" }); await sleep(1500);
    await look(coord, "Usuários (coordenação)");
    await click(coord, "Convidar"); await sleep(600);
    await coord.evaluate(() => document.querySelector('[data-testid="campo-Perfil"] [role=button]').dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
    await coord.waitForSelector("[role=listbox] li", { timeout: 5000 });
    const roles = await coord.$$eval("[role=listbox] li", l => l.map(x => x.innerText.trim()));
    await coord.keyboard.press("Escape"); await sleep(300);
    check(roles.length > 0 && !roles.some(r => /Administra|Coordena/.test(r)), "a coordenação não convida para a gestão (sem Administrador e Coordenação)", roles.join(", "));
    await fill(coord, "#convidar-nome", "Tutora Centro"); await fill(coord, "#convidar-email", "tutora@rede-nova.test");
    await choose(coord, "Perfil", "Consultor"); await choose(coord, "Polo *", "Polo Centro");
    await click(coord, "Convidar", "[role=dialog]");
    // the server answers only after the e-mail leaves: wait for the answer on the screen, not a fixed time
    await waitFor(async () => /Convite enviado por e-mail/.test(await textOf(coord)), 20000, "the answer of the invite of the coordination");
    await sleep(300);
    const sent = await coord.evaluate(() => { const d = document.querySelector("[role=dialog]"); return d ? { text: d.innerText, code: !!d.querySelector("code") } : { text: "", code: false }; });
    check(sent.text.includes("Convite enviado por e-mail para tutora@rede-nova.test") && !sent.code, "a coordenação convida no seu polo e não vê o link (só vai por e-mail)", sent.text);
    await waitFor(() => smtp.mailedLinks("tutora@rede-nova.test").length === 1, 15000, "the invite e-mail");
    check(smtp.mailedLinks("tutora@rede-nova.test").length === 1, "o convite chega por e-mail");
    await click(coord, "Fechar", "[role=dialog]"); await sleep(1500);
    check(/Convite pendente/.test(await rowText(coord, "tutora@rede-nova.test")) && (await resendButtons(coord)) === 1, "na tela da coordenação, só o convite pendente tem \"Reenviar convite\"");
    await clickInRow(coord, "tutora@rede-nova.test", "Reenviar convite"); await sleep(1500);
    await waitFor(() => smtp.mailedLinks("tutora@rede-nova.test").length === 2, 15000, "the new invite e-mail");
    check(!(await coord.$("[role=dialog] code")) && (await textOf(coord)).includes("Novo convite enviado por e-mail"), "o reenvio da coordenação vai por e-mail, sem link na tela");
    const [firstMail, newMail] = smtp.mailedLinks("tutora@rede-nova.test").map(tk => `${WEB}/redefinir-senha/${tk}`);
    const tutor = await newPage();
    await tutor.goto(firstMail, { waitUntil: "networkidle0" }); await sleep(800);
    check((await textOf(tutor)).includes("não vale mais"), "o primeiro e-mail deixa de valer depois do reenvio");
    check(await createPassword(tutor, newMail, PASS.team), "a pessoa convidada pela coordenação cria a senha pelo e-mail novo");
    await login(tutor, "tutora@rede-nova.test", PASS.team);
    check(tutor.url().endsWith("/tickets"), "e entra", tutor.url());

    // everyone created a password: no invite is pending, no resend button is left
    await owner.goto(`${WEB}/users`, { waitUntil: "networkidle0" }); await sleep(1500);
    check((await resendButtons(owner)) === 0 && !/Convite pendente|Convite vencido/.test(await textOf(owner)), "com todos dentro, nenhum \"Reenviar convite\" sobra na tela do administrador");

    check(!mentions.length, "nenhuma menção à operação atual (telas, títulos, e-mails, dados, agente)", mentions.join("\n      "));
  } catch (e) {
    check(false, "a jornada chegou ao fim", e.message);
  } finally {
    cleanup();
    const failed = results.filter(r => !r[0]).length;
    console.log(`\n${results.length - failed}/${results.length} checks passed`);
    process.exit(failed ? 1 : 0);
  }
})();
