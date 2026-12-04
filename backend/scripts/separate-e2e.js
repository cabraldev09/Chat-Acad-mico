/* eslint-disable */
// Dois processos de verdade (APP_ROLE=api e APP_ROLE=whatsapp) no mesmo banco, em portas diferentes, com o provedor de teste (WHATSAPP_PROVIDER=fake,
// que não fala com ninguém e anota cada chamada com o pid de quem a fez). Prova:
//   - a API não abre sessão nem roda tarefa de fundo; o contêiner whatsapp sim (uma trava de líder, um só dono)
//   - uma mensagem enviada pela API sai pelo whatsapp (pid do whatsapp no registro do provedor), com e sem arquivo
//   - o QR Code, o estado do número e a mensagem recebida chegam ao socket.io da API (reemissão por /internal/events)
//   - com o whatsapp fora do ar a API segue de pé e o envio devolve o erro claro; ao voltar, tudo funciona de novo
//   - um segundo contêiner whatsapp (ou um "all") não abre as sessões enquanto o primeiro é o líder
//   - o servidor interno recusa quem não traz o segredo
// Uso (pasta backend, depois de npm run build): PGUSER=postgres PGHOST=localhost NODE_ENV=test node scripts/separate-e2e.js
const { spawn, execFileSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const axios = require("axios");
const FormData = require("form-data");
const { io: connectSocket } = require("socket.io-client");

const ROOT = path.resolve(__dirname, "..");
let PGBIN = process.env.PG_BIN || path.dirname(execFileSync("which", ["psql"]).toString().trim());
if (!process.env.PG_BIN && process.platform === "linux") {
  const major = Math.floor(Number(execFileSync(`${PGBIN}/psql`, ["-At", "-d", "postgres", "-c", "SHOW server_version_num"]).toString().trim()) / 10000);
  const matching = `/usr/lib/postgresql/${major}/bin`;
  if (fs.existsSync(`${matching}/pg_dump`)) PGBIN = matching;
}
const PGUSER = process.env.PGUSER || os.userInfo().username;
const psql = (db, q) => execFileSync(`${PGBIN}/psql`, ["-X", "-U", PGUSER, "-d", db, "-At", "-c", q]).toString().trim();
const DB = `sep_e2e_${process.pid}_${crypto.randomBytes(4).toString("hex")}`;
const [API_PORT, API_INTERNAL, WA_INTERNAL, WA2_INTERNAL, ALL_PORT, ALL_INTERNAL] = require("./e2e-ports").freePorts(6);
const API = `http://127.0.0.1:${API_PORT}`;
const SECRET = crypto.randomBytes(24).toString("hex");
const WORK = fs.mkdtempSync(path.join(process.env.P7_TMP || os.tmpdir(), "p7-sep-"));
const UPLOADS = path.join(WORK, "public");
const FAKE_LOG = path.join(WORK, "fake-provider.jsonl");
fs.mkdirSync(UPLOADS, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 20000, label = "condition") => {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try { last = await fn(); if (last) return last; } catch (e) { last = e; }
    await sleep(200);
  }
  throw new Error(`timeout waiting for ${label}`);
};
let failures = 0;
let passed = 0;
const test = async (name, fn) => {
  try { await fn(); passed += 1; console.log(`  ok  ${name}`); } catch (e) { failures += 1; console.log(`  FALHOU  ${name}\n      ${String(e.message).slice(0, 600)}`); }
};
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const fakeCalls = () => (fs.existsSync(FAKE_LOG) ? fs.readFileSync(FAKE_LOG, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)) : []);
const http = axios.create({ baseURL: API, validateStatus: () => true });

const baseEnv = {
  ...process.env, DATABASE_URL: "", DATABASE_URL_POOL: "", DB_SSL: "false", NODE_ENV: "test", DB_NAME: DB, DB_HOST: "localhost", DB_USER: PGUSER, DB_PASS: "", DB_PORT: "5432", DB_DIALECT: "postgres",
  BACKEND_URL: "http://localhost", PUBLIC_URL: API, FRONTEND_URL: "http://localhost:3000", JWT_SECRET: "e2e", JWT_REFRESH_SECRET: "e2e-r", LOGIN_RATE_MAX: "150",
  TRUST_PROXY: "loopback", SKIP_DEFAULT_DATA: "1", SETTINGS_CACHE_MS: "0", LOG_LEVEL: "info", WHATSAPP_MAX_QR: "50",
  WHATSAPP_PROVIDER: "fake", FAKE_PROVIDER_LOG: FAKE_LOG, WHATSAPP_START_STAGGER_MS: "100",
  UPLOAD_DIR: UPLOADS, INTERNAL_SHARED_DIR: UPLOADS, INTERNAL_API_SECRET: SECRET,
  WHATSAPP_INTERNAL_URL: `http://127.0.0.1:${WA_INTERNAL}`, API_INTERNAL_URL: `http://127.0.0.1:${API_INTERNAL}`,
  HUMAN_TRANSCRIBE_MS: "86400000", CRM_WATCH: "off"
};
delete baseEnv.SKIP_WHATSAPP_SESSIONS;

const procs = {};
const logs = {};
const start = (name, env) => {
  const child = spawn("node", ["dist/server.js"], { cwd: ROOT, env: { ...baseEnv, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  logs[name] = "";
  child.stdout.on("data", d => (logs[name] += d));
  child.stderr.on("data", d => (logs[name] += d));
  child.exited = new Promise(r => child.on("exit", r));
  procs[name] = child;
  return child;
};
const stop = async name => { const p = procs[name]; if (!p) return; p.kill("SIGTERM"); await Promise.race([p.exited, sleep(15000)]); if (p.exitCode === null) p.kill("SIGKILL"); delete procs[name]; };
const internal = (port, route, headers = {}) => axios.get(`http://127.0.0.1:${port}/internal/${route}`, { validateStatus: () => true, headers });
const withSecret = { "x-internal-secret": SECRET };

(async () => {
  let socket;
  const cleanup = async () => {
    try { socket && socket.close(); } catch (e) {}
    for (const n of Object.keys(procs)) await stop(n);
    if (process.env.E2E_KEEP_DB === "1") console.log(`E2E_KEEP_DB=1: banco ${DB}, registros em ${WORK}`);
    else { try { psql("postgres", `DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`); } catch (e) {} }
  };
  try {
    psql("postgres", `CREATE DATABASE ${DB}`);
    execFileSync("npx", ["sequelize", "db:migrate"], { cwd: ROOT, env: baseEnv, stdio: "ignore" });
    execFileSync("npx", ["sequelize", "db:seed:all"], { cwd: ROOT, env: baseEnv, stdio: "ignore" });

    console.log("\nSubindo a API (APP_ROLE=api) e o contêiner whatsapp (APP_ROLE=whatsapp)");
    start("api", { APP_ROLE: "api", PORT: String(API_PORT), INTERNAL_PORT: String(API_INTERNAL) });
    await waitFor(async () => (await http.get("/health")).status === 200, 40000, "API up");
    start("wa", { APP_ROLE: "whatsapp", INTERNAL_PORT: String(WA_INTERNAL), PORT: "1" });
    await waitFor(async () => { const r = await internal(WA_INTERNAL, "health", withSecret); return r.status === 200 && r.data.leader === true; }, 40000, "whatsapp container is leader");

    await test("os papéis estão certos e só o whatsapp tem a trava de líder (uma trava de líder em todo o banco)", async () => {
      const wa = (await internal(WA_INTERNAL, "health", withSecret)).data;
      const api = (await internal(API_INTERNAL, "health", withSecret)).data;
      assert(wa.role === "whatsapp" && wa.leader === true, `whatsapp ${JSON.stringify(wa)}`);
      assert(api.role === "api", `api ${JSON.stringify(api)}`);
      assert(psql(DB, "SELECT count(*) FROM pg_locks WHERE locktype='advisory' AND objid=7420131") === "1", "o número de donos da trava de líder não é 1");
      assert(/Container role: api/.test(logs.api) && !/Leader lock acquired/.test(logs.api), "a API tentou a trava de líder");
      assert(/Leader lock acquired/.test(logs.wa), "o whatsapp não assumiu a trava");
    });

    await test("o servidor interno recusa quem não traz o segredo (nas duas pontas) e a rota interna não existe na porta pública", async () => {
      for (const port of [WA_INTERNAL, API_INTERNAL]) {
        assert((await internal(port, "health")).status === 401, `sem segredo na porta ${port}`);
        assert((await internal(port, "health", { "x-internal-secret": "x".repeat(64) })).status === 401, `segredo errado na porta ${port}`);
      }
      assert((await axios.post(`http://127.0.0.1:${WA_INTERNAL}/internal/provider/sendMessage`, { args: [1, "a", "b"] }, { validateStatus: () => true })).status === 401, "provider sem segredo");
      assert((await axios.post(`http://127.0.0.1:${API_INTERNAL}/internal/events`, { event: "ticket", data: {} }, { validateStatus: () => true })).status === 401, "events sem segredo");
      assert((await http.post("/internal/events", { event: "ticket", data: {}, rooms: [] }, { headers: withSecret })).status === 404, "/internal/events existe na porta pública");
      assert((await http.get("/internal/health", { headers: withSecret })).status === 404, "/internal/health existe na porta pública");
      assert(!logs.api.includes(SECRET) && !logs.wa.includes(SECRET), "o segredo apareceu no log");
    });

    const login = await http.post("/auth/login", { email: "admin@whaticket.com", password: "admin" });
    assert(login.status === 200, `login ${login.status}`);
    const token = login.data.token;
    const auth = { headers: { Authorization: `Bearer ${token}` } };
    const events = [];
    socket = connectSocket(API, { auth: { token }, transports: ["websocket"] });
    await waitFor(() => socket.connected, 10000, "socket connected");
    ["whatsappSession", "appMessage", "ticket", "contact", "whatsapp"].forEach(ev => socket.on(ev, data => events.push({ ev, data })));
    socket.emit("joinNotification");
    ["open", "pending", "closed"].forEach(s => socket.emit("joinTickets", s));

    let waId;
    await test("conectar um número QR na API: quem abre a sessão é o whatsapp, e o QR Code chega ao socket da API", async () => {
      const r = await http.post("/whatsapp", { name: "Número QR", channel: "whatsapp" }, auth);
      assert(r.status === 200, `create ${r.status} ${JSON.stringify(r.data)}`);
      waId = r.data.id;
      const init = await waitFor(() => fakeCalls().find(c => c.call === "init" && c.sessionId === waId), 15000, "init in the provider log");
      assert(init.pid === procs.wa.pid && init.role === "whatsapp", `init foi feito pelo pid ${init.pid} (${init.role}), o whatsapp é ${procs.wa.pid}`);
      assert(!fakeCalls().some(c => c.pid === procs.api.pid), "a API chamou o provedor por conta própria");
      const qr = await waitFor(() => events.find(e => e.ev === "whatsappSession" && e.data.session && e.data.session.id === waId && e.data.session.qrcode === `FAKE-QR-${waId}`), 15000, "QR Code event on the API socket");
      assert(qr, "o QR Code não chegou ao socket");
      await waitFor(() => events.find(e => e.ev === "whatsappSession" && e.data.session && e.data.session.id === waId && e.data.session.status === "CONNECTED"), 15000, "CONNECTED event on the API socket");
      assert((await http.get(`/whatsapp/${waId}`, auth)).data.status === "CONNECTED", "estado no banco");
    });

    let ticketId;
    const contactNumber = "5569999990001";
    await test("mensagem enviada pela API sai pelo whatsapp, é gravada na conversa e o aviso chega ao socket", async () => {
      const cid = psql(DB, `INSERT INTO "Contacts" (name, number, email, "isGroup", channel, "createdAt", "updatedAt") VALUES ('Pessoa do teste', '${contactNumber}', '', false, 'whatsapp', NOW(), NOW()) RETURNING id`).split("\n")[0];
      const opened = await http.post("/tickets", { contactId: Number(cid), status: "open", userId: 1, whatsappId: waId }, auth);
      assert(opened.status === 200 || opened.status === 201, `ticket ${opened.status} ${JSON.stringify(opened.data).slice(0, 200)}`);
      ticketId = opened.data.id;
      assert(Number(psql(DB, `SELECT "whatsappId" FROM "Tickets" WHERE id=${ticketId}`)) === waId, "a conversa não está no número QR");
      socket.emit("joinChatBox", String(ticketId));
      const sent = await http.post(`/messages/${ticketId}`, { body: "Olá, tudo bem?" }, auth);
      assert(sent.status === 200, `envio ${sent.status} ${JSON.stringify(sent.data)}`);
      const call = await waitFor(() => fakeCalls().find(c => c.call === "sendMessage" && c.body === "Olá, tudo bem?"), 10000, "sendMessage in the provider log");
      assert(call.pid === procs.wa.pid, `sendMessage saiu pelo pid ${call.pid}, o whatsapp é ${procs.wa.pid}`);
      assert(psql(DB, `SELECT count(*) FROM "Messages" WHERE "ticketId"=${ticketId} AND "fromMe"=true AND body LIKE 'Olá, tudo bem?%'`) === "1", "mensagem não gravada");
    });

    await test("um arquivo enviado pela API chega ao whatsapp (pelo volume compartilhado)", async () => {
      const form = new FormData();
      const bytes = Buffer.from("%PDF-1.4\n%arquivo de teste\n%%EOF\n");
      form.append("medias", bytes, { filename: "Documento.pdf", contentType: "application/pdf" });
      const r = await http.post(`/messages/${ticketId}`, form, { headers: { ...form.getHeaders(), Authorization: `Bearer ${token}` } });
      assert(r.status === 200, `media ${r.status} ${JSON.stringify(r.data)}`);
      const call = await waitFor(() => fakeCalls().find(c => c.call === "sendMedia"), 10000, "sendMedia in the provider log");
      assert(call.pid === procs.wa.pid, "o arquivo não saiu pelo whatsapp");
      assert(call.size === bytes.length && call.inline === false, `o arquivo chegou com ${call.size} bytes (inline ${call.inline})`);
    });

    await test("mensagem RECEBIDA no whatsapp é gravada por ele e o aviso de tela chega ao socket da API", async () => {
      const before = events.length;
      const sent = await http.post(`/messages/${ticketId}`, { body: "/eco ping" }, auth);
      assert(sent.status === 200, `envio ${sent.status}`);
      const inbound = await waitFor(() => fakeCalls().find(c => c.call === "inbound"), 10000, "inbound in the provider log");
      assert(inbound.pid === procs.wa.pid, "a mensagem recebida não foi tratada pelo whatsapp");
      await waitFor(() => psql(DB, `SELECT count(*) FROM "Messages" WHERE "ticketId"=${ticketId} AND "fromMe"=false AND body='eco: ping'`) === "1", 10000, "message saved");
      const got = await waitFor(() => events.slice(before).find(e => e.ev === "appMessage" && e.data.message && e.data.message.body === "eco: ping"), 10000, "appMessage on the API socket");
      assert(got.data.message.ticketId === ticketId, "aviso de outra conversa");
    });

    await test("a cópia do histórico (linhas pela rede interna) grava as conversas pela API", async () => {
      // ESP-016: nothing old is copied without a choice; the choice goes with the copy (saved and audited before it)
      const r = await http.post(`/whatsapp/${waId}/import-history`, { perChat: 10, mode: "days", days: 30, aiReading: false }, auth);
      assert(r.status === 200 || r.status === 202, `cópia ${r.status} ${JSON.stringify(r.data)}`);
      await waitFor(() => fakeCalls().find(c => c.call === "importChats"), 15000, "importChats in the provider log");
      await waitFor(() => psql(DB, `SELECT count(*) FROM "Messages" WHERE id LIKE 'HIST_%'`) === "2", 20000, "history messages saved");
    });

    await test("o Prontidão mostra o papel e que o whatsapp responde e é o dono das sessões", async () => {
      const r = await http.get("/system/readiness", auth);
      assert(r.status === 200, `readiness ${r.status}`);
      const item = r.data.items.find(i => i.key === "app_role");
      assert(item && item.ok === true && /Separado \(api\)/.test(item.detail) && /responde/.test(item.detail), `item ${JSON.stringify(item)}`);
      assert(r.data.memory && r.data.memory.totalMb > 0, "a memória do whatsapp não veio");
      assert(!JSON.stringify(r.data).includes(SECRET), "segredo na resposta");
    });

    await test("um segundo contêiner whatsapp NÃO abre as sessões enquanto o primeiro é o líder (nunca duas sessões QR ativas)", async () => {
      const before = fakeCalls().length;
      start("wa2", { APP_ROLE: "whatsapp", INTERNAL_PORT: String(WA2_INTERNAL), PORT: "1" });
      await waitFor(async () => (await internal(WA2_INTERNAL, "health", withSecret)).status === 200, 30000, "second whatsapp container up");
      await sleep(2500);
      const h = (await internal(WA2_INTERNAL, "health", withSecret)).data;
      assert(h.leader === false, `o segundo contêiner se disse líder: ${JSON.stringify(h)}`);
      const direct = await axios.post(`http://127.0.0.1:${WA2_INTERNAL}/internal/provider/init`, { args: [waId] }, { headers: withSecret, validateStatus: () => true });
      assert(direct.status === 503 && direct.data.error.message === "ERR_WHATSAPP_NOT_LEADER", `init no não líder: ${direct.status} ${JSON.stringify(direct.data)}`);
      assert(!fakeCalls().slice(before).some(c => c.pid === procs.wa2.pid), "o segundo contêiner mexeu no provedor");
      assert(psql(DB, "SELECT count(*) FROM pg_locks WHERE locktype='advisory' AND objid=7420131") === "1", "mais de um dono da trava");
      assert(/Another instance owns/.test(logs.wa2), "o segundo contêiner não avisou que outro é o dono");
      await stop("wa2");
    });

    await test("um processo no papel all (o padrão) ao lado do whatsapp também não abre sessões nem tarefas: fica só servindo a API", async () => {
      const before = fakeCalls().length;
      start("all", { APP_ROLE: "all", PORT: String(ALL_PORT), INTERNAL_PORT: String(ALL_INTERNAL) });
      await waitFor(async () => (await axios.get(`http://127.0.0.1:${ALL_PORT}/health`, { validateStatus: () => true })).status === 200, 40000, "all up");
      await sleep(2500);
      assert(/Another instance owns/.test(logs.all) && !/Leader lock acquired/.test(logs.all), "o processo all assumiu a trava ou não avisou");
      assert(!fakeCalls().slice(before).some(c => c.pid === procs.all.pid), "o processo all mexeu no provedor");
      assert((await axios.get(`http://127.0.0.1:${ALL_INTERNAL}/internal/health`, { validateStatus: () => true, headers: withSecret }).catch(() => ({ status: 0 }))).status === 0, "o papel all abriu uma porta interna");
      await stop("all");
    });

    const outbound = body => psql(DB, `SELECT status || '|' || COALESCE(error, '') || '|' || attempts FROM "OutboundMessages" WHERE payload::text LIKE '%${body}%' ORDER BY id DESC LIMIT 1`);
    await test("o whatsapp cai: a API segue de pé, o envio fica na fila com o erro claro (nada saiu) e o Prontidão avisa", async () => {
      await stop("wa");
      assert((await http.get("/health")).status === 200, "a API caiu junto");
      const started = Date.now();
      const sent = await http.post(`/messages/${ticketId}`, { body: "com o whatsapp fora" }, auth);
      assert(sent.status === 202, `envio ${sent.status} ${JSON.stringify(sent.data)}`);
      assert(Date.now() - started < 8000, `o envio travou ${Date.now() - started} ms`);
      const row = outbound("com o whatsapp fora");
      assert(/^pending\|ERR_WHATSAPP_UNAVAILABLE\|1$/.test(row), `linha da fila: ${row}`);
      assert(!fakeCalls().some(c => c.body === "com o whatsapp fora"), "a mensagem saiu mesmo assim");
      assert((await http.get("/tickets?status=open", auth)).status === 200, "as outras rotas da API pararam");
      const item = (await http.get("/system/readiness", auth)).data.items.find(i => i.key === "app_role");
      assert(item && item.ok === false && /não responde/.test(item.detail), `item ${JSON.stringify(item)}`);
    });

    await test("o whatsapp volta: assume a trava de novo, entrega o que ficou na fila (uma vez só) e o envio novo funciona", async () => {
      start("wa", { APP_ROLE: "whatsapp", INTERNAL_PORT: String(WA_INTERNAL), PORT: "1" });
      await waitFor(async () => { const r = await internal(WA_INTERNAL, "health", withSecret); return r.status === 200 && r.data.leader === true; }, 40000, "whatsapp back as leader");
      const sent = await http.post(`/messages/${ticketId}`, { body: "de volta" }, auth);
      assert(sent.status === 200 || sent.status === 202, `envio ${sent.status} ${JSON.stringify(sent.data)}`);
      const call = await waitFor(() => fakeCalls().find(c => c.body === "de volta"), 15000, "sendMessage after the restart");
      assert(call.pid === procs.wa.pid, "saiu por outro processo");
      await waitFor(() => fakeCalls().find(c => c.body === "com o whatsapp fora"), 30000, "the queued message delivered by the sweep");
      await sleep(7000);
      assert(fakeCalls().filter(c => c.body === "com o whatsapp fora").length === 1, "a mensagem da fila saiu mais de uma vez");
      assert(/^sent\|/.test(outbound("com o whatsapp fora")), `linha da fila: ${outbound("com o whatsapp fora")}`);
    });

    await test("segredo diferente entre os dois contêineres: o envio fica na fila com o erro claro e nada sai; o Prontidão aponta o segredo", async () => {
      await stop("wa");
      start("wa", { APP_ROLE: "whatsapp", INTERNAL_PORT: String(WA_INTERNAL), PORT: "1", INTERNAL_API_SECRET: crypto.randomBytes(24).toString("hex") });
      await waitFor(async () => (await internal(WA_INTERNAL, "health", {})).status === 401, 40000, "whatsapp with another secret up");
      const sent = await http.post(`/messages/${ticketId}`, { body: "segredo errado" }, auth);
      assert(sent.status === 202, `envio ${sent.status} ${JSON.stringify(sent.data)}`);
      assert(/^pending\|ERR_WHATSAPP_UNAVAILABLE\|1$/.test(outbound("segredo errado")), `linha da fila: ${outbound("segredo errado")}`);
      assert(!fakeCalls().some(c => c.body === "segredo errado"), "saiu com o segredo errado");
      const item = (await http.get("/system/readiness", auth)).data.items.find(i => i.key === "app_role");
      assert(item && item.ok === false && /segredo interno/.test(item.detail), `item ${JSON.stringify(item)}`);
    });
  } catch (e) {
    failures += 1;
    console.log(`  FALHOU (preparação) ${e.stack || e.message}`);
  } finally {
    if (failures) {
      for (const [n, l] of Object.entries(logs)) fs.writeFileSync(path.join(WORK, `log-${n}.txt`), l);
      console.log(`registros dos processos em ${WORK}`);
    }
    await cleanup();
  }
  console.log(`\n${passed} passaram, ${failures} falharam`);
  process.exit(failures ? 1 : 0);
})();
