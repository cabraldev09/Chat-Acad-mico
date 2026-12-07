/* eslint-disable */
// Boletos pelo número QR do tutor (ESP-021 2C, critérios 55–77) de ponta a ponta: o backend real em DOIS processos no mesmo banco (a fila é
// do banco: um envio por vez por número entre processos), o provedor de teste do WhatsApp (WHATSAPP_PROVIDER=fake, com eco message_create,
// tique de entregue e "apagar para mim" registrados em FAKE_PROVIDER_LOG), relógio da fila acelerado (BILLETS_QR_SECOND_MS, só NODE_ENV=test),
// e-mail local. Todos os dados são fictícios. Uso (pasta backend, depois de `npm run build`): node scripts/billets-qr-e2e.js
const { spawn, execFileSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const axios = require("axios");

const ROOT = path.resolve(__dirname, "..");
const PGBIN = process.env.PG_BIN || path.dirname(execFileSync("which", ["psql"]).toString().trim());
const PGUSER = process.env.PGUSER || os.userInfo().username;
const psql = (db, q) => execFileSync(`${PGBIN}/psql`, ["-X", "-U", PGUSER, "-d", db, "-At", "-c", q]).toString().trim();
const DB = `chat_billetsqr_${process.pid}_${crypto.randomBytes(4).toString("hex")}`;
const [PORT, PORT2, SMTP_PORT] = require("./e2e-ports").freePorts(3);
const API = `http://localhost:${PORT}`;
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "boletos-qr-e2e-"));
const BILLETS_DIR = path.join(WORK, "private-boletos");
const PUBLIC = path.join(WORK, "public");
const TMP = path.join(WORK, "tmp");
const FAKE_LOG = path.join(WORK, "fake.log");
const CONTROL = path.join(WORK, "control.json");
[BILLETS_DIR, PUBLIC, TMP].forEach(d => fs.mkdirSync(d, { recursive: true }));
const smtp = require("./e2e-smtp")(SMTP_PORT);
const { simplePdf } = require(path.join(ROOT, "dist/services/BilletServices/SamplePdf"));

// one "second" of the queue = 30 ms: the gap of 45–120 s becomes 1.35–3.6 s
const SECOND_MS = 30;
const GAP_MIN_MS = 45 * SECOND_MS;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 30000, label = "condition") => {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { if (await fn()) return true; } catch (e) {} await sleep(100); }
  throw new Error(`timeout waiting for ${label}`);
};
const assert = (c, m) => { if (!c) throw new Error(m || "assertion failed"); };
const results = [];
const test = async (name, fn) => {
  try { await fn(); results.push([true, name]); console.log(`  ✓ ${name}`); }
  catch (e) { results.push([false, `${name} -> ${e.message}`]); console.log(`  ✗ ${name}\n      ${e.message}`); }
};
// one connection per request: the setup blocks this process for seconds (execFileSync psql), and a kept-alive connection the server closed
// in the meantime (5 s idle) was reused without the client noticing ("socket hang up" on the first test once the area comes on by the plan)
const http = axios.create({ baseURL: API, validateStatus: () => true, httpAgent: new (require("http").Agent)({ keepAlive: false }) });
const as = t => ({ headers: { Authorization: `Bearer ${t}` } });
const show = r => `${r.status} ${JSON.stringify(r.data).slice(0, 300)}`;
const setControl = c => fs.writeFileSync(CONTROL, JSON.stringify(c));
const fakeLog = () => (fs.existsSync(FAKE_LOG) ? fs.readFileSync(FAKE_LOG, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)) : []);
const digits = to => String(to || "").split("@")[0].replace(/\D/g, "");
const sendsTo = number => fakeLog().filter(e => e.call === "sendMedia" && digits(e.to) === number);
const q1 = (sql) => psql(DB, sql);
const filesIn = dir => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => !f.startsWith(".")) : []);

const env = {
  ...process.env, DATABASE_URL: "", DATABASE_URL_POOL: "", DB_SSL: "false", NODE_ENV: "test", DB_NAME: DB, DB_HOST: "localhost", DB_USER: PGUSER, DB_PASS: process.env.PGPASSWORD || "", DB_PORT: "5432", DB_DIALECT: "postgres",
  BACKEND_URL: "http://localhost", PUBLIC_URL: API, FRONTEND_URL: "http://localhost:3000",
  JWT_SECRET: "e2e", JWT_REFRESH_SECRET: "e2e-r", LOGIN_RATE_MAX: "1000", SKIP_WHATSAPP_SESSIONS: "1", SKIP_DEFAULT_DATA: "1", LOG_LEVEL: "warn", SETTINGS_CACHE_MS: "0",
  BILLETS_DIR, UPLOAD_DIR: PUBLIC, BILLET_APPROVER_EMAILS: "dono@x.com",
  WHATSAPP_PROVIDER: "fake", FAKE_PROVIDER_LOG: FAKE_LOG, FAKE_PROVIDER_CONTROL: CONTROL,
  BILLETS_QR_SECOND_MS: String(SECOND_MS), BILLETS_QR_TICK_MS: "250",
  // two processes run the queue at the same time (the lease of each number is in the database)
  SINGLE_INSTANCE_LOCK: "false", HUMAN_TRANSCRIBE_MS: "86400000", CRM_WATCH: "off",
  // the retention run (the PDFs of the slips past V + N, G-02) every second instead of every 30 minutes
  DATA_RETENTION_MS: "1000"
};
const procs = {};
let logs = "";
const start = (name, port) => {
  const child = spawn("node", ["dist/server.js"], { cwd: ROOT, env: { ...env, PORT: String(port), TMPDIR: TMP }, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", d => (logs += d));
  child.stderr.on("data", d => (logs += d));
  child.exited = new Promise(r => child.on("exit", r));
  procs[name] = child;
};
const stopAll = async () => { for (const p of Object.values(procs)) { p.kill("SIGTERM"); await Promise.race([p.exited, sleep(8000)]); if (p.exitCode === null) p.kill("SIGKILL"); } };

// the month of the cycle: the current one (the due dates are 3 days ahead, so the batch starts as soon as it is approved)
const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const MONTH = today.slice(0, 7);
const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const DUE = addDays(today, 3);
const VARIANT_HEADS = ["Olá, ", "Oi, ", "Bom dia, "];

(async () => {
  const cleanup = async () => {
    await stopAll();
    smtp.close();
    if (process.env.E2E_KEEP_DB === "1") console.log(`E2E_KEEP_DB=1: banco ${DB}, pasta ${WORK}`);
    else {
      try { psql("postgres", `DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`); } catch (e) {}
      try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) {}
    }
  };
  try {
    await smtp.start();
    setControl({ echo: true, sendDelayMs: 300 });
    psql("postgres", `CREATE DATABASE ${DB}`);
    execFileSync("npx", ["sequelize", "db:migrate"], { cwd: ROOT, env, stdio: "ignore" });
    execFileSync("npx", ["sequelize", "db:seed:all"], { cwd: ROOT, env, stdio: "ignore" });
    start("one", PORT);
    await waitFor(async () => (await http.post("/auth/login", { email: "admin@whaticket.com", password: "admin" })).status === 200, 40000, "backend up");
    const admin = (await http.post("/auth/login", { email: "admin@whaticket.com", password: "admin" })).data.token;
    const adminId = Number(q1(`SELECT id FROM "Users" WHERE email = 'admin@whaticket.com'`));
    const mkUser = async (name, email, role, profile = "user") => {
      const r = await http.post("/users", { name, email, password: "senha123", role, profile }, as(admin));
      assert(r.status === 200, `create ${name}: ${show(r)}`);
      return { id: r.data.id, token: (await http.post("/auth/login", { email, password: "senha123" })).data.token };
    };
    // the approver (BILLET_APPROVER_EMAILS) is another administrator
    q1(`INSERT INTO "Users" (name, email, "passwordHash", profile, role, "createdAt", "updatedAt") SELECT 'Dono Teste', 'dono@x.com', "passwordHash", 'admin', 'admin', NOW(), NOW() FROM "Users" WHERE email = 'admin@whaticket.com'`);
    const dono = (await http.post("/auth/login", { email: "dono@x.com", password: "admin" })).data.token;
    const coord = await mkUser("Coordenação Teste", "coord@x.com", "coordenacao");
    const consultor = await mkUser("Consultor Teste", "consultor@x.com", "consultor");
    // while there are approvers of the slips, only an approver sets the e-mail of the system (G-01, R-1)
    await http.put("/mail/settings", { host: "127.0.0.1", port: SMTP_PORT, secure: false, user: "envio@x.com", fromName: "Teste", pass: "abcd efgh ijkl mnop" }, as(dono));
    let r = await http.put("/billet-settings", { switches: { billets_enabled: true } }, as(admin));
    assert(r.status === 200, `area on: ${show(r)}`);
    // every day, all day (the window itself is proved by the unit tests with a simulated clock)
    r = await http.put("/billet-settings/qr", { pace: { days: [0, 1, 2, 3, 4, 5, 6], start: "00:00", end: "23:59" } }, as(admin));
    assert(r.status === 200, `pace: ${show(r)}`);

    const poloA = Number(q1(`INSERT INTO "Polos" (name, active, "siaaCode", "createdAt", "updatedAt") VALUES ('Polo Centro Teste', true, '1893', NOW(), NOW()) RETURNING id`).split("\n")[0]);
    const poloB = Number(q1(`INSERT INTO "Polos" (name, active, "siaaCode", "createdAt", "updatedAt") VALUES ('Polo Norte Teste', true, '1959', NOW(), NOW()) RETURNING id`).split("\n")[0]);
    q1(`INSERT INTO "PoloMembers" ("poloId", "userId", role, "createdAt", "updatedAt") VALUES (${poloA}, ${coord.id}, 'coordenacao', NOW(), NOW())`);
    const cycleOf = polo => Number(q1(`INSERT INTO "BilletCycles" (month, "poloId", status, selected, "selectedBy", "selectedAt", term, "createdAt", "updatedAt") VALUES ('${MONTH}', ${polo}, 'aberto', true, ${adminId}, NOW(), '${MONTH.slice(0, 4)}/${Number(MONTH.slice(5)) <= 6 ? 1 : 2}', NOW(), NOW()) RETURNING id`).split("\n")[0]);
    const cycleA = cycleOf(poloA);
    const cycleB = cycleOf(poloB);

    // the tutors and their QR numbers (connected, the tutor is the owner, paired an hour ago, 40 days old: warm-up 150 a day)
    const tutors = {};
    const conn = (name, owner, status = "CONNECTED") => Number(q1(`INSERT INTO "Whatsapps" (name, channel, status, "ownerId", "pairedNumber", "pairedAt", "connectedSince", "createdAt", "updatedAt") VALUES ('${name}', 'whatsapp', '${status}', ${owner || "NULL"}, '55690000${String(Math.floor(Math.random() * 90000) + 10000)}', NOW() - interval '1 hour', NOW() - interval '40 days', NOW(), NOW()) RETURNING id`).split("\n")[0]);
    for (const k of ["A", "B", "C", "D", "E", "F", "G", "J", "K"]) {
      const u = await mkUser(`Tutor ${k} Teste`, `tutor${k.toLowerCase()}@x.com`, "tutor");
      const w = conn(`Número tutor ${k}`, k === "B" ? null : u.id, k === "C" ? "DISCONNECTED" : "CONNECTED");
      q1(`UPDATE "Users" SET "whatsappId" = ${w} WHERE id = ${u.id}`);
      tutors[k] = { ...u, w };
    }
    // the students (fictitious) and their conversation with the tutor's number (after the pairing)
    let n = 0;
    const students = {};
    const student = (key, tutorKey, { polo = poloA, cycle = cycleA, talkTo = tutorKey, due = DUE } = {}) => {
      n += 1;
      const phone = `556998800${String(n).padStart(4, "0")}`;
      const name = `Aluno ${key} Exemplo`;
      const t = tutorKey ? tutors[tutorKey] : null;
      const sid = Number(q1(`INSERT INTO "Students" (name, rgm, "poloId", phone, "responsibleUserId", "whatsappOptInAt", "whatsappOptInSource", "siaaStatusCode", "siaaStatusText", "siaaStatusMonth", "createdAt", "updatedAt") VALUES ('${name}', '9${String(n).padStart(7, "0")}', ${polo}, '${phone}', ${t ? t.id : "NULL"}, NOW(), 'matricula', '0', 'Em Curso', '${MONTH}', NOW(), NOW()) RETURNING id`).split("\n")[0]);
      const cid = Number(q1(`INSERT INTO "Contacts" (name, number, "createdAt", "updatedAt") VALUES ('${name}', '${phone}', NOW(), NOW()) RETURNING id`).split("\n")[0]);
      const talk = talkTo ? tutors[talkTo] : null;
      let ticket = null;
      if (talk) {
        ticket = Number(q1(`INSERT INTO "Tickets" ("contactId", "whatsappId", status, "createdAt", "updatedAt") VALUES (${cid}, ${talk.w}, 'pending', NOW(), NOW()) RETURNING id`).split("\n")[0]);
        q1(`INSERT INTO "Messages" (id, body, "ticketId", "contactId", "fromMe", "createdAt", "updatedAt") VALUES ('IN_${key}_${n}', 'Olá', ${ticket}, ${cid}, false, NOW() - interval '10 minutes', NOW())`);
      }
      // the PDF of the slip in the private folder
      const bid = Number(q1(`INSERT INTO "Billets" ("cycleId", "poloId", "studentId", kind, "checkStatus", "pdfRgm", "pdfAmountCents", "pdfDueDate", "fileSha256", "createdAt", "updatedAt") VALUES (${cycle}, ${polo}, ${sid}, 'mensal', 'ok', '9${String(n).padStart(7, "0")}', 19900, '${due}', '${crypto.randomBytes(32).toString("hex")}', NOW(), NOW()) RETURNING id`).split("\n")[0]);
      const rel = `${polo}/${MONTH}/${bid}.pdf`;
      fs.mkdirSync(path.join(BILLETS_DIR, `${polo}/${MONTH}`), { recursive: true });
      fs.writeFileSync(path.join(BILLETS_DIR, rel), simplePdf(["Instituicao Ficticia", `RGM: 9${String(n).padStart(7, "0")}`, `Vencimento: ${due}`, "Valor: R$ 199,00"]));
      q1(`UPDATE "Billets" SET "filePath" = '${rel}' WHERE id = ${bid}`);
      students[key] = { id: sid, phone, name, contactId: cid, billetId: bid, ticket };
      return students[key];
    };
    ["A1", "A2", "A3"].forEach(k => student(k, "A"));
    student("N1", null, { talkTo: "A" });
    student("B1", "B");
    student("C1", "C");
    student("A4", "A", { talkTo: "B" });
    ["D1", "D2", "D3"].forEach(k => student(k, "D"));
    ["E1", "E2", "E3"].forEach(k => student(k, "E"));
    ["F1", "F2", "F3", "F4", "F5"].forEach(k => student(k, "F"));
    ["G1", "G2", "G3"].forEach(k => student(k, "G"));
    ["J1", "J2", "J3"].forEach(k => student(k, "J"));
    ["K1", "K2", "K3", "K4", "K5"].forEach(k => student(k, "K"));
    // polo B: a batch due in 30 days (it waits for its date: used for the channel and the variants after the approval)
    student("P1", "A", { polo: poloB, cycle: cycleB, due: addDays(today, 30) });
    const S = students;
    // the phones that fail, that never get "delivered" and whose copy cannot be removed
    // P-01/P-02: the echo of A2 comes as from another contact and with another file name (not recognized); a webhook listens to every event
    q1(`INSERT INTO "Webhooks" (name, url, events, active, "createdAt", "updatedAt") VALUES ('e2e', 'http://127.0.0.1:9/hook', '["*"]', true, NOW(), NOW())`);
    setControl({ echo: true, sendDelayMs: 300, failTo: ["E1", "E2", "E3"].map(k => S[k].phone), noAck: ["K1", "K2", "K3", "K4", "K5"].map(k => S[k].phone), deleteForMeFail: [S.K1.phone], echoOther: [S.A2.phone] });
    const publicBefore = filesIn(PUBLIC).length;

    console.log("\nCanal do ciclo e configurações");
    await test("canal oficial sem número oficial do polo → 400; só o administrador escolhe (critério 58)", async () => {
      r = await http.put(`/billets/cycles/${MONTH}/${poloA}/channel`, { channel: "oficial" }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_NO_OFFICIAL", `oficial: ${show(r)}`);
      assert((await http.put(`/billets/cycles/${MONTH}/${poloA}/channel`, { channel: "qr_tutor" }, as(coord.token))).status === 403, "the coordination chose");
      const p = await http.get(`/billets/months/${MONTH}/polos`, as(admin));
      const a = p.data.polos.find(x => x.id === poloA);
      assert(a.channel === "qr_tutor" && a.officialAvailable === false, `polos: ${show(p)}`);
    });
    await test("ritmo e variantes: 20 s, mínimo ≥ máximo, 8 dígitos e primeira linha de cobrança → 400; coordenação 403 (59, 65)", async () => {
      for (const pace of [{ gapMinS: 20 }, { gapMinS: 120, gapMaxS: 100 }]) {
        r = await http.put("/billet-settings/qr", { pace }, as(admin));
        assert(r.status === 400 && r.data.error === "ERR_BILLET_QR_GAP", `pace ${JSON.stringify(pace)}: ${show(r)}`);
      }
      const v = (await http.get("/billet-settings/qr", as(admin))).data.variants;
      r = await http.put("/billet-settings/qr", { variants: [...v.slice(0, 2), "Olá {{nome}}\nlinha 12345678901"] }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_QR_VARIANT" && r.data.data.problem === "numero_longo", `8 digits: ${show(r)}`);
      r = await http.put("/billet-settings/qr", { variants: [...v.slice(0, 2), "Débito em aberto, {{nome}}\nsegue"] }, as(admin));
      assert(r.status === 400 && r.data.data.problem === "primeira_linha", `first line: ${show(r)}`);
      assert((await http.get("/billet-settings/qr", as(coord.token))).status === 403, "the coordination reads the QR settings");
    });

    // the batch of polo A: made, sent for approval and approved by the API
    r = await http.post(`/billets/cycles/${MONTH}/${poloA}/batches`, { kind: "mensal" }, as(admin));
    assert(r.status === 201, `batch: ${show(r)}`);
    const batchA = r.data.id;
    r = await http.post(`/billets/cycles/${MONTH}/${poloB}/batches`, { kind: "mensal" }, as(admin));
    assert(r.status === 201, `batch B: ${show(r)}`);
    const batchB = r.data.id;

    console.log("\nAntes da aprovação: plano, painel e prazo");
    await test("sem canal: sem tutor, número que não é do tutor, desconectado e sem conversa com o número do tutor (critérios 56 e 71)", async () => {
      const p = await http.get(`/billets/batches/${batchA}/panel`, as(admin));
      assert(p.status === 200 && p.data.started === false, `panel: ${show(p)}`);
      const reasons = Object.fromEntries(p.data.semCanal.map(x => [x.studentId, x.reason]));
      assert(reasons[S.N1.id] === "sem_tutor" && reasons[S.B1.id] === "numero_nao_e_do_tutor" && reasons[S.C1.id] === "numero_desconectado" && reasons[S.A4.id] === "sem_conversa", `reasons: ${JSON.stringify(reasons)}`);
      const a = p.data.tutors.find(t => t.tutorId === tutors.A.id);
      assert(a && a.counts.pendente === 3 && a.estimate && a.estimate.days === 1 && a.estimate.late === false, `tutor A: ${JSON.stringify(a)}`);
      assert(!p.data.tutors.some(t => t.counts.pendente && ![tutors.A, tutors.D, tutors.E, tutors.F, tutors.G, tutors.J, tutors.K].some(x => x.id === t.tutorId)), "a student without channel is pending");
    });
    await test("a coordenação vê o painel só do seu polo; o tutor não lê a área (67)", async () => {
      assert((await http.get(`/billets/batches/${batchA}/panel`, as(coord.token))).status === 200, "coordination of polo A");
      assert((await http.get(`/billets/batches/${batchB}/panel`, as(coord.token))).status === 404, "coordination reads polo B");
      assert((await http.get(`/billets/batches/${batchA}/panel`, as(tutors.A.token))).status === 403, "a tutor reads the panel");
      assert((await http.get(`/billets/batches/${batchA}`, as(tutors.A.token))).status === 403, "a tutor reads the batch");
    });
    const approve = async id => {
      let x = await http.post(`/billets/batches/${id}/submit`, {}, as(admin));
      assert(x.status === 200, `submit: ${show(x)}`);
      x = await http.post(`/billets/batches/${id}/decision`, { approve: true }, as(dono));
      assert(x.status === 200, `approve: ${show(x)}`);
    };

    await test("lote aprovado do polo B volta a rascunho quando as variantes mudam (critério 65)", async () => {
      await approve(batchB);
      const v = (await http.get("/billet-settings/qr", as(admin))).data.variants;
      r = await http.put("/billet-settings/qr", { variants: [v[1], v[0], v[2]] }, as(admin));
      assert(r.status === 200, `variants: ${show(r)}`);
      assert(q1(`SELECT status FROM "BilletBatches" WHERE id = ${batchB}`) === "rascunho", "the approved batch did not go back");
      await http.put("/billet-settings/qr", { variants: v }, as(admin));
    });
    await test("lote aprovado volta a rascunho quando o canal do ciclo muda; oficial só com número oficial conectado (critério 58)", async () => {
      await approve(batchB);
      const queue = Number(q1(`INSERT INTO "Queues" (name, color, "poloId", "createdAt", "updatedAt") VALUES ('Fila Norte', '#000000', ${poloB}, NOW(), NOW()) RETURNING id`).split("\n")[0]);
      const cloud = Number(q1(`INSERT INTO "Whatsapps" (name, channel, status, "createdAt", "updatedAt") VALUES ('Oficial Norte', 'whatsapp_cloud', 'CONNECTED', NOW(), NOW()) RETURNING id`).split("\n")[0]);
      q1(`INSERT INTO "WhatsappQueues" ("whatsappId", "queueId", "createdAt", "updatedAt") VALUES (${cloud}, ${queue}, NOW(), NOW())`);
      r = await http.put(`/billets/cycles/${MONTH}/${poloB}/channel`, { channel: "oficial" }, as(admin));
      assert(r.status === 200 && r.data.channel === "oficial", `oficial: ${show(r)}`);
      assert(q1(`SELECT status FROM "BilletBatches" WHERE id = ${batchB}`) === "rascunho", "the batch did not go back");
      assert(q1(`SELECT "channelBy" FROM "BilletCycles" WHERE id = ${cycleB}`) === String(adminId), "who chose is not kept");
    });

    console.log("\nEnvio pela fila do número de cada tutor");
    await approve(batchA);
    // J3 answers SAIR while still in the queue (the "person" answers through the fake phone)
    await waitFor(() => q1(`SELECT status FROM "BilletSends" WHERE "billetId" = ${S.J3.billetId}`) === "na_fila", 20000, "the queue of batch A");
    await http.post(`/messages/${S.J3.ticket}`, { body: "/responder SAIR" }, as(admin));
    // a second process of the queue on the same database, started after the first sends (no burst)
    await waitFor(() => fakeLog().filter(e => e.call === "sendMedia").length >= 3, 30000, "first sends");
    start("two", PORT2);
    // G: another phone on the connection after the first slip (C-03); D: the number drops after the first slip
    await waitFor(() => sendsTo(S.G1.phone).length === 1, 30000, "G1 sent");
    q1(`UPDATE "Whatsapps" SET "pairedNumber" = '5569000077777', "pairedAt" = NOW() WHERE id = ${tutors.G.w}`);
    await waitFor(() => sendsTo(S.D1.phone).length === 1, 30000, "D1 sent");
    q1(`UPDATE "Whatsapps" SET status = 'DISCONNECTED' WHERE id = ${tutors.D.w}`);
    // J1 answers SAIR to the slip
    await waitFor(() => sendsTo(S.J1.phone).length === 1, 30000, "J1 sent");
    // (the conversation went to the tutor with the slip: the test frees it so the administrator can send the test command)
    q1(`UPDATE "Tickets" SET "userId" = NULL, status = 'pending' WHERE "contactId" = ${S.J1.contactId}`);
    const sent = await http.post(`/messages/${S.J1.ticket}`, { body: "/responder SAIR" }, as(admin));
    if (sent.status >= 300) console.log(`  (resposta de J1: ${show(sent)})`);
    await waitFor(() => q1(`SELECT COUNT(*) FROM "BilletSends" WHERE "batchId" = ${batchA} AND status IN ('na_fila','enviando')`) === "0" || q1(`SELECT COUNT(*) FROM "BilletSends" s JOIN "BilletSenders" n ON n."whatsappId" = s."whatsappId" WHERE s."batchId" = ${batchA} AND s.status = 'na_fila' AND n.state = 'ativo'`) === "0", 90000, "queue done");
    await waitFor(() => sendsTo(S.K5.phone).length === 1 && sendsTo(S.F5.phone).length === 1, 30000, "K and F done");
    await sleep(1500);
    const log = fakeLog();
    const st = key => q1(`SELECT status || '|' || coalesce(reason, '') FROM "BilletSends" WHERE "billetId" = ${S[key].billetId}`);

    await test("pelo número do tutor, na conversa existente, com boleto-<mês>.pdf e uma das variantes; nenhuma chamada à Meta (55, 65)", async () => {
      for (const k of ["A1", "A2", "A3"]) {
        const s = sendsTo(S[k].phone);
        assert(s.length === 1 && s[0].sessionId === tutors.A.w, `${k}: ${JSON.stringify(s)}`);
        assert(s[0].displayName === `boleto-${MONTH}.pdf` && s[0].mimetype === "application/pdf" && s[0].size > 100, `${k} file: ${JSON.stringify(s[0])}`);
        assert(VARIANT_HEADS.some(h => s[0].caption.startsWith(h)) && /tutor/.test(s[0].caption) && /benefici/.test(s[0].caption), `${k} text: ${s[0].caption}`);
        assert(!/9\d{7}/.test(s[0].caption), `${k}: an RGM in the text`);
        assert(/^(entregue|lido)\|/.test(st(k)), `${k}: ${st(k)}`);
        assert(q1(`SELECT COUNT(*) FROM "Tickets" WHERE "contactId" = ${S[k].contactId}`) === "1", `${k}: a new conversation was opened`);
      }
      assert(!/graph\.facebook/.test(logs), "a call to the Meta");
    });
    await test("sem canal: nada sai por outro número (QR geral, outro tutor, oficial) (56)", async () => {
      for (const k of ["N1", "B1", "C1", "A4"]) {
        assert(sendsTo(S[k].phone).length === 0, `${k} received`);
        assert(st(k).startsWith("sem_canal|"), `${k}: ${st(k)}`);
      }
    });
    await test("C-01: eco sem arquivo na pasta pública; o PDF do boleto continua; a cópia temporária foi apagada; a mensagem aponta o boleto (70)", async () => {
      assert(filesIn(PUBLIC).length === publicBefore, `public: ${filesIn(PUBLIC).join(",")}`);
      assert(!filesIn(TMP).some(f => f.startsWith("boleto-qr-")), `tmp: ${filesIn(TMP).join(",")}`);
      assert(fs.existsSync(path.join(BILLETS_DIR, `${poloA}/${MONTH}/${S.A1.billetId}.pdf`)), "the PDF of the Billet is gone");
      const m = q1(`SELECT "financeBilletId" || '|' || coalesce("mediaUrl", '') || '|' || "fromMe" FROM "Messages" WHERE id = (SELECT "providerMsgId" FROM "BilletSends" WHERE "billetId" = ${S.A1.billetId})`);
      assert(m === `${S.A1.billetId}||true`, `message: ${m}`);
    });
    await test("P-01/P-02: eco não reconhecido não grava na pasta pública e vira o boleto; nenhum webhook leva mensagem de boleto", async () => {
      const id = q1(`SELECT "providerMsgId" FROM "BilletSends" WHERE "billetId" = ${S.A2.billetId}`);
      const m = q1(`SELECT coalesce("financeBilletId"::text, '') || '|' || coalesce("mediaUrl", '') || '|' || "mediaType" FROM "Messages" WHERE id = '${id}'`);
      assert(m === `${S.A2.billetId}||document`, `A2 message: ${m}`);
      assert(filesIn(PUBLIC).length === publicBefore, `public: ${filesIn(PUBLIC).join(",")}`);
      const ids = q1(`SELECT string_agg("providerMsgId", ',') FROM "BilletSends" WHERE "providerMsgId" IS NOT NULL`).split(",").filter(Boolean);
      const payloads = q1(`SELECT string_agg(payload, E'\n') FROM "WebhookDeliveries"`).split("\n").filter(Boolean).map(p => JSON.parse(p));
      assert(payloads.some(p => /^message\./.test(p.event)), `no message webhook at all: ${payloads.map(p => p.event).join(",")}`);
      const leaked = payloads.filter(p => /^message\./.test(p.event) && (ids.includes(p.data.messageId) || /benefici/i.test(String(p.data.body || ""))));
      assert(ids.length >= 3 && leaked.length === 0, `webhook of a slip: ${JSON.stringify(leaked.map(p => p.event))}`);
    });
    await test("G-06: a resposta do aluno nas 48 h depois do boleto não sai no webhook message.received; fora da janela, sai", async () => {
      const payloads = q1(`SELECT string_agg(payload, E'\n') FROM "WebhookDeliveries"`).split("\n").filter(Boolean).map(p => JSON.parse(p));
      const received = t => payloads.filter(p => p.event === "message.received" && Number(p.data.ticketId) === Number(t));
      // J1 answered SAIR to the slip (inside the window); J3 answered SAIR while still in the queue (no slip sent to it: no window)
      assert(q1(`SELECT COUNT(*) FROM "Messages" WHERE "ticketId" = ${S.J1.ticket} AND "fromMe" = false AND body ILIKE '%SAIR%'`) !== "0", "J1's answer is not in the conversation");
      assert(received(S.J1.ticket).length === 0, `the answer to the slip left by a webhook: ${JSON.stringify(received(S.J1.ticket).map(p => p.data.body))}`);
      assert(received(S.J3.ticket).some(p => /SAIR/.test(String(p.data.body || ""))), "an answer outside the window did not leave by the webhook");
    });
    await test("um envio por vez por número entre os 2 processos; números diferentes em paralelo; intervalo ≥ 45 s simulado (59, 60, 63)", async () => {
      const opens = log.filter(e => e.call === "sendMedia:start" || e.call === "sendMedia:end");
      const pids = new Set(log.filter(e => e.call === "sendMedia:start").map(e => e.pid));
      assert(pids.size === 2, `the two processes did not both send (${pids.size})`);
      const bySession = {};
      opens.forEach(e => (bySession[e.sessionId] = bySession[e.sessionId] || []).push(e));
      let maxOpen = 0;
      for (const list of Object.values(bySession)) {
        let open = 0;
        list.sort((a, b) => a.at - b.at || (a.call === "sendMedia:end" ? -1 : 1)).forEach(e => { open += e.call === "sendMedia:start" ? 1 : -1; maxOpen = Math.max(maxOpen, open); });
        const starts = list.filter(e => e.call === "sendMedia:start").map(e => e.at);
        for (let i = 1; i < starts.length; i += 1) assert(starts[i] - starts[i - 1] >= GAP_MIN_MS - 50, `gap of ${starts[i] - starts[i - 1]} ms on session ${list[0].sessionId}`);
      }
      assert(maxOpen === 1, `${maxOpen} open sends on one number`);
      const all = opens.filter(e => e.call === "sendMedia:start");
      const overlap = all.some(a => all.some(b => a.sessionId !== b.sessionId && b.at >= a.at && b.at < a.at + 300));
      assert(overlap, "different numbers did not go in parallel");
      // no student got the slip twice
      const per = {};
      log.filter(e => e.call === "sendMedia").forEach(e => (per[e.to] = (per[e.to] || 0) + 1));
      assert(Object.values(per).every(v => v === 1), `repeated: ${JSON.stringify(per)}`);
      const sender = q1(`SELECT ("nextAllowedAt" >= "lastSentAt" + interval '${GAP_MIN_MS} milliseconds')::text FROM "BilletSenders" WHERE "whatsappId" = ${tutors.F.w}`);
      assert(sender === "true", `the gap is not kept in the database: ${sender}`);
    });
    await test("número desconecta no meio da fila: os restantes viram sem canal, sem troca de número; os outros seguem (57)", async () => {
      assert(sendsTo(S.D1.phone).length === 1 && /^(entregue|lido|enviado)\|/.test(st("D1")), `D1 ${st("D1")}`);
      for (const k of ["D2", "D3"]) assert(st(k) === "sem_canal|numero_desconectado" && sendsTo(S[k].phone).length === 0, `${k}: ${st(k)}`);
      assert(sendsTo(S.F5.phone).length === 1, "another tutor stopped");
    });
    let pausedMailCount = 0;
    await test("3 falhas seguidas → número pausado, aviso no sino e por e-mail sem dado de aluno (64)", async () => {
      for (const k of ["E1", "E2", "E3"]) assert(st(k).startsWith("falhou|erro_envio"), `${k}: ${st(k)}`);
      assert(q1(`SELECT state || '|' || "pauseReason" FROM "BilletSenders" WHERE "whatsappId" = ${tutors.E.w}`) === "pausado|falhas", "E not paused");
      const bell = q1(`SELECT string_agg(title || ' ' || coalesce(body, ''), ' // ') FROM "Notifications" WHERE kind = 'billet_sender_paused' AND "userId" = ${adminId}`);
      assert(/Tutor E Teste/.test(bell), `bell: ${bell}`);
      await waitFor(() => smtp.inbox.some(m => /Boletos pausados/.test(m) && /Tutor E Teste/.test(m)), 15000, "pause e-mail");
      const mails = smtp.inbox.filter(m => /Boletos pausados/.test(m));
      pausedMailCount = mails.length;
      Object.values(S).forEach(s => {
        assert(!bell.includes(s.name) && !bell.includes(s.phone), "a student in the bell");
        mails.forEach(m => assert(!m.includes(s.name) && !m.includes(s.phone) && !m.includes(s.phone.slice(2)), "a student in the e-mail"));
      });
    });
    await test("retomada: coordenação e tutor 403; sem motivo 400; o administrador com motivo retoma (64)", async () => {
      const url = `/billets/senders/${tutors.E.w}/resume`;
      assert((await http.post(url, { note: "conferido" }, as(coord.token))).status === 403, "coordination resumed");
      assert((await http.post(url, { note: "conferido" }, as(tutors.E.token))).status === 403, "tutor resumed");
      r = await http.post(url, { note: "" }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_RESUME_REASON", `no reason: ${show(r)}`);
      r = await http.post(url, { note: "número conferido pelo administrador" }, as(admin));
      assert(r.status === 200 && r.data.senders.find(x => x.whatsappId === tutors.E.w).state === "ativo", `resume: ${show(r)}`);
      assert(q1(`SELECT "resumedBy" || '|' || "resumeNote" FROM "BilletSenders" WHERE "whatsappId" = ${tutors.E.w}`) === `${adminId}|número conferido pelo administrador`, "the resume is not recorded");
    });
    await test("C-03: outro número pareado → pausado e admin avisado; depois da confirmação, quem só conversou antes vira sem canal (72)", async () => {
      assert(q1(`SELECT state || '|' || "pauseReason" FROM "BilletSenders" WHERE "whatsappId" = ${tutors.G.w}`) === "pausado|numero_trocado", "G not paused");
      assert(st("G2") === "na_fila|" && st("G3") === "na_fila|", `G waiting: ${st("G2")} ${st("G3")}`);
      r = await http.post(`/billets/senders/${tutors.G.w}/resume`, { note: "aparelho novo do tutor conferido" }, as(admin));
      assert(r.status === 200, `resume G: ${show(r)}`);
      await waitFor(() => st("G2").startsWith("sem_canal") && st("G3").startsWith("sem_canal"), 20000, "G after the resume");
      assert(st("G2") === "sem_canal|sem_conversa" && sendsTo(S.G2.phone).length === 0, `G2: ${st("G2")}`);
    });
    await test("opt-out: SAIR na fila cancela o boleto; SAIR em resposta ao boleto conta para a pausa do número (66, 74)", async () => {
      assert(st("J3") === "cancelado|opt_out" && sendsTo(S.J3.phone).length === 0, `J3: ${st("J3")}`);
      assert(q1(`SELECT state || '|' || "pauseReason" FROM "BilletSenders" WHERE "whatsappId" = ${tutors.J.w}`) === "pausado|optout", "J not paused by the opt-out");
      assert(q1(`SELECT ("optOutAt" IS NOT NULL)::text FROM "BilletSends" WHERE "billetId" = ${S.J1.billetId}`) === "true", "the answer to the slip is not counted");
    });
    await test("baixa, pago informado, em análise ou cancelado DEPOIS da aprovação e ANTES da fila: o boleto não sai, com o motivo; o outro da mesma fila sai (C.4)", async () => {
      assert((await http.put("/billet-settings", { switches: { billets_payment_check_enabled: true } }, as(admin))).status === 200, "turn the key on");
      // five more students of tutor A, in the batch that is being sent: their rows wait in the queue (a future moment) while the administrator acts
      const keys = ["Z1", "Z2", "Z3", "Z4", "Z5"];
      keys.forEach(k => student(k, "A"));
      const batchOfA = Number(q1(`SELECT "batchId" FROM "BilletSends" WHERE "billetId" = ${S.A1.billetId}`));
      // the rows go in a batch BEING SENT: only "enviando" sends (QrQueue.sendOne). Batch A may have finished already ("concluido" as soon as
      // nothing of it waits on an active number: it depends on how fast the earlier sends went), and then the rows would wait 30 min more and
      // never go. The test sets the state it needs and puts back the one it found.
      const batchWas = q1(`SELECT status FROM "BilletBatches" WHERE id = ${batchOfA}`);
      for (const k of keys) {
        q1(`INSERT INTO "BilletSends" ("batchId", "billetId", "studentId", "poloId", channel, "tutorId", "whatsappId", "contactId", status, "nextAttemptAt", "dueDate", kind, "createdAt", "updatedAt") VALUES (${batchOfA}, ${S[k].billetId}, ${S[k].id}, ${poloA}, 'whatsapp', ${tutors.A.id}, ${tutors.A.w}, ${S[k].contactId}, 'na_fila', NOW() + interval '2 hours', '${DUE}', 'mensal', NOW(), NOW())`);
        // as in a real approved batch, the slip is an item of it with the SHA-256 the approval saw (ESP-024 S-2: the queue checks it)
        q1(`INSERT INTO "BilletBatchItems" ("batchId", "billetId", "approvedSha256", "createdAt", "updatedAt") SELECT ${batchOfA}, id, "fileSha256", NOW(), NOW() FROM "Billets" WHERE id = ${S[k].billetId}`);
      }
      // only after the rows exist: the sweep (every tick) closes a batch "enviando" with nothing waiting, so setting it before the INSERTs
      // could be undone in between
      q1(`UPDATE "BilletBatches" SET status = 'enviando' WHERE id = ${batchOfA}`);
      const act = async (k, what, body) => { const x = await http.post(`/billets/items/${S[k].billetId}/${what}`, body, as(admin)); assert(x.status === 200 && x.data.changed === true, `${k} ${what}: ${show(x)}`); };
      await act("Z1", "payment", { reason: "Pagamento conferido no extrato" });
      await act("Z3", "hold", { reason: "O aluno contestou o valor" });
      await act("Z4", "cancel", { reason: "Boleto emitido por engano" });
      await act("Z5", "paid-informed", { reason: "O polo disse que o aluno pagou" });
      // the moment of the queue comes: the four that stopped are cancelled with their reason and send nothing; the free one goes out
      q1(`UPDATE "BilletSends" SET "nextAttemptAt" = NOW() WHERE "billetId" IN (${keys.map(k => S[k].billetId).join(",")})`);
      const state = k => q1(`SELECT status || '|' || coalesce(reason, '') FROM "BilletSends" WHERE "billetId" = ${S[k].billetId}`);
      try { await waitFor(() => st("Z2").startsWith("enviado"), 150000, "the free slip going out"); } catch (e) {
        throw new Error(`${e.message}: ${keys.map(state).join(" ; ")} | batch: ${q1(`SELECT status FROM "BilletBatches" WHERE id = ${batchOfA}`)} (was ${batchWas}) | sender: ${q1(`SELECT state || '|' || coalesce("pauseReason", '') || '|' || coalesce("nextAllowedAt"::text, '') FROM "BilletSenders" WHERE "whatsappId" = ${tutors.A.w}`)} | now ${q1("SELECT NOW()")}`);
      }
      await waitFor(() => ["Z1", "Z3", "Z4", "Z5"].every(k => state(k).startsWith("cancelado")), 30000, "the stopped slips being cancelled");
      assert(state("Z1") === "cancelado|baixa_registrada" && state("Z3") === "cancelado|em_analise" && state("Z4") === "cancelado|boleto_cancelado" && state("Z5") === "cancelado|pago_informado", `reasons: ${keys.map(state).join(" ; ")}`);
      for (const k of ["Z1", "Z3", "Z4", "Z5"]) assert(sendsTo(S[k].phone).length === 0, `${k}: the slip went out although it was stopped`);
      assert(sendsTo(S.Z2.phone).length === 1, "the free slip did not go out once");
      // undoing the payment brings the slip back for a NEW batch (it does not resend this one)
      const undo = await http.post(`/billets/items/${S.Z1.billetId}/payment/undo`, { reason: "Baixa feita no aluno errado" }, as(admin));
      assert(undo.status === 200 && undo.data.billet.payStatus === "nao_verificado", `undo: ${show(undo)}`);
      assert(sendsTo(S.Z1.phone).length === 0 && state("Z1") === "cancelado|baixa_registrada", "the undo resent the slip");
      // the rows of this test leave: the panels of the tutor that follow count only the students of the batch itself
      q1(`DELETE FROM "BilletSends" WHERE "billetId" IN (${keys.map(k => S[k].billetId).join(",")})`);
      q1(`DELETE FROM "BilletBatchItems" WHERE "batchId" = ${batchOfA} AND "billetId" IN (${keys.map(k => S[k].billetId).join(",")})`);
      q1(`UPDATE "BilletBatches" SET status = '${batchWas}' WHERE id = ${batchOfA}`);
    });
    await test("apagar para mim: uma vez depois da entrega; nunca apagar para todos; a mensagem do CRM fica (76)", async () => {
      const del = log.filter(e => e.call === "deleteForMe");
      for (const k of ["A1", "A2", "A3"]) {
        const id = q1(`SELECT "providerMsgId" FROM "BilletSends" WHERE "billetId" = ${S[k].billetId}`);
        assert(del.filter(e => e.messageId === id).length === 1, `${k}: ${del.filter(e => e.messageId === id).length} tries`);
        assert(q1(`SELECT ("tutorCopyRemovedAt" IS NOT NULL)::text || '|' || ("tutorCopyTries"->>'entregue') FROM "BilletSends" WHERE "billetId" = ${S[k].billetId}`) === "true|ok", `${k} not recorded`);
        assert(q1(`SELECT COUNT(*) FROM "Messages" WHERE id = '${id}' AND NOT "isDeleted"`) === "1", `${k}: the CRM message changed`);
      }
      assert(!log.some(e => e.call === "deleteMessage"), "apagar para todos was called");
    });
    await test("sem entrega: 5 sem tique depois de 2 h → pausado; tentativas em 24 h, V+7 e antes de desconectar, uma por momento, falha registrada (74, 76)", async () => {
      for (const k of ["K1", "K2", "K3", "K4", "K5"]) assert(st(k) === "enviado|", `${k}: ${st(k)}`);
      // the clock: the 5 slips of K were sent one day ago
      q1(`UPDATE "BilletSends" SET "sentAt" = NOW() - interval '1 day' WHERE "whatsappId" = ${tutors.K.w}`);
      await waitFor(() => q1(`SELECT state FROM "BilletSenders" WHERE "whatsappId" = ${tutors.K.w}`) === "pausado", 15000, "K paused");
      assert(q1(`SELECT "pauseReason" FROM "BilletSenders" WHERE "whatsappId" = ${tutors.K.w}`) === "sem_entrega", "K reason");
      const k1 = q1(`SELECT "providerMsgId" FROM "BilletSends" WHERE "billetId" = ${S.K1.billetId}`);
      await waitFor(() => q1(`SELECT COUNT(*) FROM "BilletSends" WHERE "whatsappId" = ${tutors.K.w} AND "tutorCopyTries" ? '24h' AND "tutorCopyTries"->>'24h' <> 'tentando'`) === "5", 15000, "the 24 h tries");
      await sleep(1500);
      const tries = () => fakeLog().filter(e => e.call === "deleteForMe" && e.messageId === k1).length;
      assert(tries() === 1, `K1 tried ${tries()} times in 24 h`);
      assert(q1(`SELECT "tutorCopyRemoveError" FROM "BilletSends" WHERE "billetId" = ${S.K1.billetId}`) === "24h:ERR_MESSAGE_NOT_ON_PHONE", "the failure is not recorded");
      assert(st("K1") === "enviado|", "the failure of the removal changed the send");
      // V+7
      q1(`UPDATE "BilletSends" SET "dueDate" = '${addDays(today, -8)}' WHERE "whatsappId" = ${tutors.K.w}`);
      await waitFor(() => tries() === 2, 15000, "the V+7 try");
      // before the number leaves the CRM
      r = await http.delete(`/whatsappsession/${tutors.K.w}`, as(admin));
      assert(r.status === 200, `logout: ${show(r)}`);
      assert(tries() === 3, `K1 tries: ${tries()}`);
      assert(fakeLog().filter(e => e.call === "deleteForMe" && e.sessionId === tutors.K.w).length === 5 + 2, "removed copies were tried again");
      await sleep(1500);
      assert(tries() === 3, "the removal went into a loop");
    });
    await test("N-b: dois momentos do \"apagar para mim\" da mesma linha resolvidos juntos guardam as duas marcas", async () => {
      // the same SQL as the server (dist), in two sessions at the same time: the first holds the row for a moment
      const { SETTLE_TUTOR_COPY_SQL } = require(path.join(ROOT, "dist/services/BilletServices/TutorCopySql"));
      const id = q1(`SELECT id FROM "BilletSends" WHERE "billetId" = ${S.A2.billetId}`);
      const before = q1(`SELECT "tutorCopyTries"::text FROM "BilletSends" WHERE id = ${id}`);
      q1(`UPDATE "BilletSends" SET "tutorCopyTries" = COALESCE("tutorCopyTries", '{}'::jsonb) || '{"nb_a":"tentando","nb_b":"tentando"}'::jsonb WHERE id = ${id}`);
      const lit = (v) => (v === null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
      const sqlOf = (moment, result, error) => SETTLE_TUTOR_COPY_SQL.replace(/:moment/g, lit(moment)).replace(/:result/g, lit(result)).replace(/:error/g, lit(error)).replace(/:id/g, id);
      const run = (sql) => new Promise((resolve, reject) => {
        const p = spawn(`${PGBIN}/psql`, ["-X", "-U", PGUSER, "-d", DB, "-At", "-v", "ON_ERROR_STOP=1", "-c", sql]);
        p.on("exit", code => (code === 0 ? resolve() : reject(new Error(`psql ${code}`))));
      });
      const a = run(`BEGIN; ${sqlOf("nb_a", "erro", "nb_a:ERR_X")}; SELECT pg_sleep(0.8); COMMIT;`);
      await sleep(200);
      await Promise.all([a, run(sqlOf("nb_b", "erro", "nb_b:ERR_Y"))]);
      const marks = q1(`SELECT ("tutorCopyTries"->>'nb_a') || '|' || ("tutorCopyTries"->>'nb_b') || '|' || ("tutorCopyTries"->>'entregue') FROM "BilletSends" WHERE id = ${id}`);
      assert(marks === "erro|erro|ok", `marks: ${marks}`);
      // ok keeps the other marks and clears the error
      await run(sqlOf("nb_a", "ok", null));
      assert(q1(`SELECT ("tutorCopyTries"->>'nb_a') || '|' || ("tutorCopyTries"->>'nb_b') || '|' || COALESCE("tutorCopyRemoveError", '-') || '|' || ("tutorCopyRemovedAt" IS NOT NULL)::text FROM "BilletSends" WHERE id = ${id}`) === "ok|erro|-|true", "ok");
      q1(`UPDATE "BilletSends" SET "tutorCopyTries" = ${before ? `'${before.replace(/'/g, "''")}'::jsonb` : "NULL"} WHERE id = ${id}`);
    });
    await test("C-04/R-01/R-02: PDF pela rota autenticada (consultor sem acesso 403/404, tutor 403); sem link assinado; encaminhar 403 para todos (14, 75, 77)", async () => {
      const msg = q1(`SELECT "providerMsgId" FROM "BilletSends" WHERE "billetId" = ${S.A1.billetId}`);
      let x = await http.get(`/messages/${encodeURIComponent(msg)}/billet-pdf`, { ...as(admin), responseType: "arraybuffer" });
      assert(x.status === 200 && x.headers["content-type"] === "application/pdf" && Buffer.from(x.data).slice(0, 5).toString() === "%PDF-" && /no-store/.test(x.headers["cache-control"]), `admin pdf: ${x.status}`);
      // S-3: the opening is a line of the log (who, role, route); a refusal is a "denied" line
      const logOf = (route, action, role) => Number(q1(`SELECT COUNT(*) FROM "BilletAccessLog" WHERE route = '${route}' AND action = '${action}' AND role = '${role}'`));
      assert(logOf("messages/billet-pdf", "viewed", "admin") >= 1, "the opening of the PDF by the administrator is not in the log");
      x = await http.get(`/messages/${encodeURIComponent(msg)}/billet-pdf`, as(tutors.A.token));
      assert(x.status === 403 || x.status === 404, `tutor pdf: ${x.status}`);
      await waitFor(() => logOf("messages/billet-pdf", "denied", "tutor") >= 1, 5000, "the denied line of the tutor");
      x = await http.get(`/messages/${encodeURIComponent(msg)}/billet-pdf`, as(consultor.token));
      assert(x.status === 403 || x.status === 404, `consultant without access: ${x.status}`);
      await waitFor(() => logOf("messages/billet-pdf", "denied", "consultor") >= 1, 5000, "the denied line of the consultant");
      assert((await http.get(`/billets/items/${S.A1.billetId}/pdf`, as(tutors.A.token))).status === 403, "tutor by the area");
      // ESP-024 D.2: not even the consultant who owns the conversation opens the slip of the SIAA
      const ownerOfA1 = q1(`SELECT coalesce("userId"::text, 'NULL') FROM "Tickets" WHERE id = ${S.A1.ticket}`);
      q1(`UPDATE "Tickets" SET "userId" = ${consultor.id} WHERE id = ${S.A1.ticket}`);
      try {
        x = await http.get(`/messages/${encodeURIComponent(msg)}/billet-pdf`, as(consultor.token));
        assert(x.status === 403, `consultant owner of the conversation: ${x.status}`);
      } finally { q1(`UPDATE "Tickets" SET "userId" = ${ownerOfA1 === "NULL" ? "NULL" : ownerOfA1} WHERE id = ${S.A1.ticket}`); }
      const list = await http.get(`/messages/${S.A1.ticket}`, as(admin));
      const m = (list.data.messages || []).find(z => z.id === msg);
      assert(m && m.mediaUrl === null && m.financeBilletId === S.A1.billetId, `message: ${JSON.stringify(m)}`);
      for (const t of [admin, coord.token, consultor.token, tutors.A.token]) {
        x = await http.post(`/messages/${encodeURIComponent(msg)}/forward`, { ticketIds: [S.A2.ticket] }, as(t));
        assert(x.status === 403 || x.status === 404, `forward: ${show(x)}`);
      }
      x = await http.post(`/messages/forward-batch`, { messageIds: [msg], ticketIds: [S.A2.ticket] }, as(admin));
      assert(x.status === 403, `forward batch: ${show(x)}`);
      x = await http.post(`/messages/${encodeURIComponent(msg)}/media`, {}, as(admin));
      assert(x.status === 403, `media again: ${show(x)}`);
      assert(filesIn(PUBLIC).length === publicBefore, "a file reached the public folder");
    });
    await test("registro de acesso ao PDF: 12 meses; a linha de 13 meses sai na rodada da retenção, a de 11 fica (85)", async () => {
      q1(`INSERT INTO "BilletAccessLog" ("billetId", "userId", role, route, action, at, "createdAt", "updatedAt") VALUES (NULL, ${adminId}, 'admin', 'items/pdf', 'viewed', NOW() - interval '13 months', NOW(), NOW()), (NULL, ${adminId}, 'admin', 'items/pdf', 'viewed', NOW() - interval '11 months', NOW(), NOW())`);
      await waitFor(() => q1(`SELECT COUNT(*) FROM "BilletAccessLog" WHERE at < NOW() - interval '12 months'`) === "0", 15000, "the old line leaving");
      assert(q1(`SELECT COUNT(*) FROM "BilletAccessLog" WHERE at BETWEEN NOW() - interval '12 months' AND NOW() - interval '10 months'`) === "1", "the line of 11 months was erased");
    });
    await test("pago informado vencido volta a pagamento não verificado, sozinho, com a linha da trilha e o aviso à administração (39)", async () => {
      const id = S.A2.billetId;
      q1(`UPDATE "Billets" SET "payStatus" = 'pago_informado', "paidInformedUntil" = NOW() - interval '1 minute' WHERE id = ${id}`);
      await waitFor(() => q1(`SELECT "payStatus" || '|' || ("paidInformedUntil" IS NULL)::text FROM "Billets" WHERE id = ${id}`) === "nao_verificado|true", 15000, "the pago informado expiring");
      assert(q1(`SELECT COUNT(*) FROM "BilletEvents" WHERE "billetId" = ${id} AND field = 'payStatus' AND "fromValue" = 'pago_informado' AND "toValue" = 'nao_verificado' AND origin = 'sistema' AND "actorId" IS NULL`) === "1", "the expiry is not one line of the trail");
      assert(Number(q1(`SELECT COUNT(*) FROM "Notifications" WHERE kind = 'billet_pay' AND title = 'Pago informado venceu'`)) >= 1, "the administration was not told");
      // one that is still valid is left alone
      q1(`UPDATE "Billets" SET "payStatus" = 'pago_informado', "paidInformedUntil" = NOW() + interval '2 days' WHERE id = ${id}`);
      await sleep(3000);
      assert(q1(`SELECT "payStatus" FROM "Billets" WHERE id = ${id}`) === "pago_informado", "a valid pago informado was reset");
      q1(`UPDATE "Billets" SET "payStatus" = 'nao_verificado', "paidInformedUntil" = NULL WHERE id = ${id}`);
    });
    await test("B-4: pela conversa, a coordenação só abre o PDF de boleto do seu polo; o administrador abre os dois", async () => {
      const msg = q1(`SELECT "providerMsgId" FROM "BilletSends" WHERE "billetId" = ${S.A1.billetId}`);
      const url = `/messages/${encodeURIComponent(msg)}/billet-pdf`;
      // a conversation the coordination reads (given to it)
      const owner = q1(`SELECT coalesce("userId"::text, 'NULL') FROM "Tickets" WHERE id = ${S.A1.ticket}`);
      q1(`UPDATE "Tickets" SET "userId" = ${coord.id} WHERE id = ${S.A1.ticket}`);
      try {
        let x = await http.get(url, as(coord.token));
        assert(x.status === 200, `coordination, slip of its polo: ${show(x)}`);
        // the same conversation pointing to the slip of polo B
        q1(`UPDATE "Messages" SET "financeBilletId" = ${S.P1.billetId} WHERE id = '${msg}'`);
        x = await http.get(url, as(coord.token));
        assert(x.status === 404, `coordination, slip of polo B: ${show(x)}`);
        assert((await http.get(url, as(admin))).status === 200, "the administrator, slip of polo B");
      } finally {
        q1(`UPDATE "Messages" SET "financeBilletId" = ${S.A1.billetId} WHERE id = '${msg}'`);
        q1(`UPDATE "Tickets" SET "userId" = ${owner} WHERE id = ${S.A1.ticket}`);
      }
    });
    await test("painel por tutor e a tela do tutor: só os próprios alunos, sem valor, vencimento, PDF ou telefone (67)", async () => {
      const p = await http.get(`/billets/batches/${batchA}/panel`, as(admin));
      const a = p.data.tutors.find(t => t.tutorId === tutors.A.id);
      assert(p.data.started === true && a.counts.enviado === 3 && a.counts.sem_canal === 1, `A: ${JSON.stringify(a)}`);
      const e = p.data.tutors.find(t => t.tutorId === tutors.E.id);
      assert(e.counts.falhou === 3, `E: ${JSON.stringify(e)}`);
      const mine = await http.get("/billets/mine", as(tutors.A.token));
      assert(mine.status === 200, `mine: ${show(mine)}`);
      const ids = mine.data.students.map(s => s.studentId).sort();
      assert(JSON.stringify(ids) === JSON.stringify([S.A1.id, S.A2.id, S.A3.id, S.A4.id].sort()), `tutor A sees ${JSON.stringify(ids)}`);
      const body = JSON.stringify(mine.data);
      assert(!/amount|Cents|dueDate|venc|pdf|phone|5569988/i.test(body.replace(/"monthName":"[^"]*"/g, "")), `the tutor sees too much: ${body.slice(0, 300)}`);
      // ESP-024 (1a, decision of the coordination): the tutor's list stays as it was (C-07): NO state of payment, no count of payments, no "vencido"
      assert(mine.data.students.every(s => !("payStatus" in s) && !("situation" in s) && !("paidAt" in s)) && !("counts" in mine.data), `the tutor's list has payment data: ${JSON.stringify(mine.data.students[0])} ${JSON.stringify(Object.keys(mine.data))}`);
      assert(mine.data.number && mine.data.number.state === "ativo", `own number: ${JSON.stringify(mine.data.number)}`);
      const other = await http.get("/billets/mine", as(tutors.E.token));
      assert(!other.data.students.some(s => [S.A1.id, S.A2.id].includes(s.studentId)), "tutor E sees tutor A's students");
    });
    await test("o lote termina quando nada mais está na fila de números ativos; o histórico registra o início (63)", async () => {
      const ev = q1(`SELECT string_agg(action, ',' ORDER BY id) FROM "BilletBatchEvents" WHERE "batchId" = ${batchA}`);
      assert(/envio_iniciado/.test(ev), `events: ${ev}`);
      assert(q1(`SELECT COUNT(*) FROM "BilletSends" WHERE "batchId" = ${batchA} AND status = 'enviando'`) === "0", "a send stuck in enviando");
    });
    await test("G-02: o PDF sai no dia max(vencimento, último envio, último anexo) + N; nunca enquanto espera envio; nunca além de último PDF salvo + 60 + N; RGM do PDF sai junto; arquivo sem boleto também sai (18, 26)", async () => {
      // the day read NOW (a run that crosses midnight in Brasília would keep the day it started on, and every "N days ago" would be one off)
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
      let r = await http.put("/billet-settings", { pdfRetentionDays: 0 }, as(admin));
      assert(r.status === 400 && r.data.error === "ERR_BILLET_RETENTION_DAYS", `0 days: ${show(r)}`);
      assert((await http.put("/billet-settings", { pdfRetentionDays: 7 }, as(coord.token))).status === 403, "the coordination sets the retention");
      r = await http.put("/billet-settings", { pdfRetentionDays: 7 }, as(admin));
      assert(r.status === 200 && r.data.pdfRetentionDays === 7, `7 days: ${show(r)}`);
      const fileOf = k => path.join(BILLETS_DIR, `${poloA}/${MONTH}/${S[k].billetId}.pdf`);
      assert(fs.existsSync(fileOf("A1")) && fs.existsSync(fileOf("A3")), "the PDFs are not there before");
      const msg = q1(`SELECT "providerMsgId" FROM "BilletSends" WHERE "billetId" = ${S.A1.billetId}`);
      r = await http.get(`/messages/${encodeURIComponent(msg)}/billet-pdf`, as(admin));
      assert(r.status === 200, `before: ${r.status}`);
      const at = d => `'${addDays(today, d)} 12:00:00-03'`;
      // charges (example data) of slips past due 30 days ago, their PDF attached 30 days ago; each one in one situation
      const dir = path.join(BILLETS_DIR, `${poloA}/${MONTH}`);
      const cases = {
        X1: { due: addDays(today, -30), saved: -30, created: -30, batch: "aguardando" },    // in a batch waiting for approval: stays
        X2: { due: addDays(today, -30), saved: -30, created: -30, send: ["na_fila", null] },  // in the queue: stays
        X3: { due: addDays(today, -30), saved: -30, created: -30, send: ["enviado", -6] },    // sent 6 days ago: stays
        X4: { due: addDays(today, -30), saved: -30, created: -30, send: ["enviado", -7] },    // sent 7 days ago: goes
        X5: { due: addDays(today, -30), saved: -3, created: -30 },                            // attached 3 days ago: stays
        X6: { due: "2030-01-10", saved: -67, created: -67 },                                  // due date typed far ahead, created 67 days ago: goes (B-2)
        X7: { due: "2030-01-10", saved: -66, created: -66 },                                  // the same, created 66 days ago: stays
        X8: { due: "2030-01-10", saved: -67, created: -67, batch: "aguardando" },             // past the ceiling, even in a batch: goes
        X9: { due: addDays(today, -30), saved: -3, created: -100 }                            // an old charge with a new PDF: the normal term (stays)
      };
      const keys = ["D1", "D2", "D3", "E1", "E2", "E3", "G1", "G2", "G3"];
      const sql = ["BEGIN", `INSERT INTO "BilletBatches" ("cycleId", "poloId", kind, status, "createdAt", "updatedAt") VALUES (${cycleA}, ${poloA}, 'cobranca', 'aguardando', NOW(), NOW()), (${cycleA}, ${poloA}, 'cobranca', 'concluido', NOW(), NOW())`];
      Object.entries(cases).forEach(([k, c], i) => {
        const st = S[keys[i]];
        fs.writeFileSync(path.join(dir, `${k}.pdf`), simplePdf(["Instituicao Ficticia", `Cobranca ${k}`]));
        sql.push(`INSERT INTO "Billets" ("cycleId", "poloId", "studentId", kind, "checkStatus", "pdfRgm", "pdfAmountCents", "pdfDueDate", "filePath", "pdfSavedAt", "createdAt", "updatedAt") VALUES (${cycleA}, ${poloA}, ${st.id}, 'cobranca', 'ok', '99${i}00000', 18000, '${c.due}', '${poloA}/${MONTH}/${k}.pdf', ${at(c.saved)}, ${at(c.created)}, NOW())`);
        const bill = `(SELECT id FROM "Billets" WHERE "filePath" = '${poloA}/${MONTH}/${k}.pdf')`;
        const batch = st => `(SELECT max(id) FROM "BilletBatches" WHERE "cycleId" = ${cycleA} AND kind = 'cobranca' AND status = '${st}')`;
        if (c.batch) sql.push(`INSERT INTO "BilletBatchItems" ("batchId", "billetId", "createdAt", "updatedAt") VALUES (${batch(c.batch)}, ${bill}, NOW(), NOW())`);
        if (c.send) sql.push(`INSERT INTO "BilletSends" ("batchId", "billetId", "studentId", "poloId", status, kind, "sentAt", "createdAt", "updatedAt") VALUES (${batch("concluido")}, ${bill}, ${st.id}, ${poloA}, '${c.send[0]}', 'cobranca', ${c.send[1] === null ? "NULL" : at(c.send[1])}, NOW(), NOW())`);
      });
      sql.push("COMMIT");
      // files nobody points to: one 2 days old (goes), one just written (stays: it may be a write in progress), one 2 days old without the
      // name of a slip (stays, E-3)
      const old = new Date(Date.now() - 2 * 86400000);
      fs.writeFileSync(path.join(dir, "990001.pdf"), simplePdf(["Instituicao Ficticia", "sem boleto"]));
      fs.utimesSync(path.join(dir, "990001.pdf"), old, old);
      fs.writeFileSync(path.join(dir, "990002.pdf"), simplePdf(["Instituicao Ficticia", "sem boleto novo"]));
      fs.writeFileSync(path.join(dir, "leia-me.txt"), "nao e boleto");
      fs.utimesSync(path.join(dir, "leia-me.txt"), old, old);
      q1(sql.join(";\n"));
      // the batch of A1 and A3 may still be "enviando"/"pausado" (numbers paused with slips in the queue), and a live batch holds its PDFs:
      // it ends here, so only the dates count below
      assert(q1(`SELECT "purgedAt" IS NULL FROM "Billets" WHERE id = ${S.A1.billetId}`) === "t", "A1 erased before the test");
      q1(`UPDATE "BilletBatches" SET status = 'concluido' WHERE id IN (SELECT "batchId" FROM "BilletBatchItems" WHERE "billetId" IN (${S.A1.billetId}, ${S.A3.billetId}))`);
      // A1 was sent 7 days ago and is on the day V+7; A3 is on V+6 (sent 7 days ago too)
      q1(`UPDATE "BilletSends" SET "sentAt" = ${at(-7)} WHERE "billetId" IN (${S.A1.billetId}, ${S.A3.billetId})`);
      q1(`UPDATE "Billets" SET "pdfDueDate" = '${addDays(today, -7)}' WHERE id = ${S.A1.billetId}`);
      q1(`UPDATE "Billets" SET "pdfDueDate" = '${addDays(today, -6)}' WHERE id = ${S.A3.billetId}`);
      await waitFor(() => q1(`SELECT "purgedAt" IS NOT NULL FROM "Billets" WHERE id = ${S.A1.billetId}`) === "t" && !fs.existsSync(path.join(dir, "990001.pdf")), 20000, "the purge");
      await sleep(2500);
      assert(!fs.existsSync(fileOf("A1")), "the PDF is still in the folder");
      assert(q1(`SELECT coalesce("filePath", '') FROM "Billets" WHERE id = ${S.A1.billetId}`) === "", "the path is still there");
      r = await http.get(`/messages/${encodeURIComponent(msg)}/billet-pdf`, as(admin));
      assert(r.status === 404, `message route after: ${show(r)}`);
      r = await http.get(`/billets/items/${S.A1.billetId}/pdf`, as(admin));
      assert(r.status === 404, `area route after: ${show(r)}`);
      assert(fs.existsSync(fileOf("A3")) && q1(`SELECT "purgedAt" IS NULL FROM "Billets" WHERE id = ${S.A3.billetId}`) === "t", "A3 was erased before its day");
      const gone = { X1: false, X2: false, X3: false, X4: true, X5: false, X6: true, X7: false, X8: true, X9: false };
      for (const [k, g] of Object.entries(gone)) {
        const purged = q1(`SELECT "purgedAt" IS NOT NULL FROM "Billets" WHERE "studentId" = ${S[keys[Object.keys(cases).indexOf(k)]].id} AND kind = 'cobranca'`) === "t";
        assert(purged === g && fs.existsSync(path.join(dir, `${k}.pdf`)) === !g, `${k}: purged ${purged}, expected ${g}`);
        // E-2: the RGM read from the PDF goes with it
        const rgm = q1(`SELECT coalesce("pdfRgm", '') FROM "Billets" WHERE "studentId" = ${S[keys[Object.keys(cases).indexOf(k)]].id} AND kind = 'cobranca'`);
        assert((rgm === "") === g, `${k}: pdfRgm "${rgm}"`);
      }
      assert(fs.existsSync(path.join(dir, "990002.pdf")), "a file just written was erased");
      assert(fs.existsSync(path.join(dir, "leia-me.txt")), "a file without the name of a slip was erased");
    });
    console.log("\nESP-024 4a: validade do boleto (B.4) e o PDF aprovado (S-2)");
    // a polo of its own, a tutor whose number sends nothing until the test frees it, students due in 3 days
    const poloV = Number(q1(`INSERT INTO "Polos" (name, active, "siaaCode", "createdAt", "updatedAt") VALUES ('Polo Validade Teste', true, '1977', NOW(), NOW()) RETURNING id`).split("\n")[0]);
    const cycleV = cycleOf(poloV);
    {
      const u = await mkUser("Tutor V Teste", "tutorv@x.com", "tutor");
      const w = conn("Número tutor V", u.id);
      q1(`UPDATE "Users" SET "whatsappId" = ${w} WHERE id = ${u.id}`);
      tutors.V = { ...u, w };
      // active (a paused number would make the students "sem canal"), but its next slip only tomorrow: the queue holds until the test frees it
      q1(`INSERT INTO "BilletSenders" ("whatsappId", state, "knownNumber", "nextAllowedAt", "createdAt", "updatedAt") SELECT id, 'ativo', "pairedNumber", NOW() + interval '1 day', NOW(), NOW() FROM "Whatsapps" WHERE id = ${w}`);
    }
    ["V1", "V2"].forEach(k => student(k, "V", { polo: poloV, cycle: cycleV }));
    student("V3", "V", { polo: poloV, cycle: cycleV, talkTo: null });
    r = await http.post(`/billets/cycles/${MONTH}/${poloV}/batches`, { kind: "mensal" }, as(admin));
    assert(r.status === 201, `batch V: ${show(r)}`);
    const batchV = r.data.id;
    // a slip made after the batch: in no batch
    student("V4", "V", { polo: poloV, cycle: cycleV });
    await approve(batchV);
    await waitFor(() => q1(`SELECT status FROM "BilletBatches" WHERE id = ${batchV}`) === "enviando", 20000, "batch V started");
    const validity = (key, t = admin) => http.get(`/billets/items/${S[key].billetId}/validity`, as(t));

    await test("a aprovação guarda o SHA-256 do PDF de cada boleto do lote (S-2)", async () => {
      const rows = q1(`SELECT COUNT(*) || '|' || COUNT(*) FILTER (WHERE i."approvedSha256" = b."fileSha256") FROM "BilletBatchItems" i JOIN "Billets" b ON b.id = i."billetId" WHERE i."batchId" = ${batchV}`);
      assert(rows === "3|3", `approved SHA: ${rows}`);
    });
    await test("boleto válido: \"válido\" sempre com \"pagamento não verificado\"; só estado, sem PDF, link, valor ou dado do aluno (8, 10, 94)", async () => {
      const v = await validity("V1");
      assert(v.status === 200 && v.data.valid === true && v.data.reasons.length === 0 && v.data.paymentVerified === false, `V1: ${show(v)}`);
      assert(JSON.stringify(v.data.labels) === JSON.stringify(["válido", "pagamento não verificado"]), `labels: ${show(v)}`);
      assert(JSON.stringify(Object.keys(v.data).sort()) === JSON.stringify(["billetId", "effectiveDueDate", "labels", "paymentVerified", "reasons", "valid"]), `fields: ${Object.keys(v.data)}`);
      const body = JSON.stringify(v.data);
      assert(!/pdf|http|url|amount|19900|199,00/i.test(body) && !body.includes(S.V1.name) && !body.includes(S.V1.phone), `the answer has more than the state: ${body}`);
    });
    await test("quem lê: consultor e tutor 403; coordenação de outro polo 404; o aprovador lê (94)", async () => {
      assert((await validity("V1", consultor.token)).status === 403, "the consultant reads the validity");
      assert((await validity("V1", tutors.V.token)).status === 403, "the tutor reads the validity");
      assert((await validity("V1", coord.token)).status === 404, "the coordination of polo A reads polo V");
      assert((await validity("V1", dono)).status === 200, "the approver does not read");
      assert((await http.get(`/billets/items/${S.V1.billetId}/pdf`, as(consultor.token))).status === 403, "the consultant opens the PDF");
    });
    await test("uma condição inválida por vez, lida do banco (9)", async () => {
      const b = S.V2.billetId;
      const pdf = path.join(BILLETS_DIR, `${poloV}/${MONTH}/${b}.pdf`);
      const cases = [
        ["baixa_registrada", `UPDATE "Billets" SET "payStatus" = 'pago' WHERE id = ${b}`, `UPDATE "Billets" SET "payStatus" = 'nao_verificado' WHERE id = ${b}`],
        ["pago_informado", `UPDATE "Billets" SET "payStatus" = 'pago_informado', "paidInformedUntil" = NOW() + interval '3 days' WHERE id = ${b}`, `UPDATE "Billets" SET "payStatus" = 'nao_verificado', "paidInformedUntil" = NULL WHERE id = ${b}`],
        ["em_analise", `UPDATE "Billets" SET "holdAt" = NOW() WHERE id = ${b}`, `UPDATE "Billets" SET "holdAt" = NULL WHERE id = ${b}`],
        ["cancelado", `UPDATE "Billets" SET "canceledAt" = NOW() WHERE id = ${b}`, `UPDATE "Billets" SET "canceledAt" = NULL WHERE id = ${b}`],
        ["bloqueado", `UPDATE "Billets" SET "checkStatus" = 'bloqueado' WHERE id = ${b}`, `UPDATE "Billets" SET "checkStatus" = 'ok' WHERE id = ${b}`],
        ["sem_boleto", `UPDATE "Billets" SET "checkStatus" = 'sem_boleto' WHERE id = ${b}`, `UPDATE "Billets" SET "checkStatus" = 'ok' WHERE id = ${b}`],
        ["substituido", `UPDATE "Billets" SET "supersededById" = ${S.V1.billetId} WHERE id = ${b}`, `UPDATE "Billets" SET "supersededById" = NULL WHERE id = ${b}`],
        ["sem_pdf", `UPDATE "Billets" SET "purgedAt" = NOW() WHERE id = ${b}`, `UPDATE "Billets" SET "purgedAt" = NULL WHERE id = ${b}`],
        ["sem_pdf", () => fs.renameSync(pdf, `${pdf}.fora`), () => fs.renameSync(`${pdf}.fora`, pdf)],
        ["aluno_inativo", `UPDATE "Students" SET "financeActiveOverride" = false WHERE id = ${S.V2.id}`, `UPDATE "Students" SET "financeActiveOverride" = NULL WHERE id = ${S.V2.id}`],
        ["polo_nao_selecionado", `UPDATE "BilletCycles" SET selected = false WHERE id = ${cycleV}`, `UPDATE "BilletCycles" SET selected = true WHERE id = ${cycleV}`],
        ["fora_de_lote_aprovado", `UPDATE "BilletBatches" SET status = 'pausado' WHERE id = ${batchV}`, `UPDATE "BilletBatches" SET status = 'enviando' WHERE id = ${batchV}`],
        ["fora_de_lote_aprovado", `UPDATE "BilletBatches" SET status = 'cancelado' WHERE id = ${batchV}`, `UPDATE "BilletBatches" SET status = 'enviando' WHERE id = ${batchV}`],
        ["opt_out", `UPDATE "Contacts" SET "optOut" = true WHERE id = ${S.V2.contactId}`, `UPDATE "Contacts" SET "optOut" = false WHERE id = ${S.V2.contactId}`],
        ["sem_opt_in", `UPDATE "Students" SET "whatsappOptInRevokedAt" = NOW() WHERE id = ${S.V2.id}`, `UPDATE "Students" SET "whatsappOptInRevokedAt" = NULL WHERE id = ${S.V2.id}`]
      ];
      const run = step => (typeof step === "function" ? step() : q1(step));
      for (const [reason, change, undo] of cases) {
        run(change);
        try {
          // eslint-disable-next-line no-await-in-loop
          const v = await validity("V2");
          assert(v.status === 200 && v.data.valid === false && JSON.stringify(v.data.reasons) === JSON.stringify([reason]) && !v.data.labels.includes("válido"), `${reason}: ${show(v)}`);
        } finally { run(undo); }
      }
      assert((await validity("V2")).data.valid === true, "V2 did not come back to valid");
      // the slip made after the batch, and the student who never wrote from that number
      let v = await validity("V4");
      assert(JSON.stringify(v.data.reasons) === JSON.stringify(["fora_de_lote_aprovado"]), `V4: ${show(v)}`);
      v = await validity("V3");
      assert(JSON.stringify(v.data.reasons) === JSON.stringify(["numero_nao_usado"]), `V3: ${show(v)}`);
    });
    await test("vencido ontem: \"vencido (sem confirmação de pagamento)\", nada gravado; feriado na lista empurra o vencimento (11, 13)", async () => {
      const b = S.V2.billetId;
      const weekday = d => new Date(`${d}T12:00:00Z`).getUTCDay();
      let last = addDays(today, -1);
      while ([0, 6].includes(weekday(last))) last = addDays(last, -1);
      const before = q1(`SELECT "payStatus" || '|' || (SELECT COUNT(*) FROM "BilletEvents" WHERE "billetId" = ${b}) FROM "Billets" WHERE id = ${b}`);
      q1(`UPDATE "Billets" SET "pdfDueDate" = '${last}' WHERE id = ${b}`);
      try {
        let v = await validity("V2");
        assert(v.data.valid === false && JSON.stringify(v.data.reasons) === JSON.stringify(["vencido"]) && JSON.stringify(v.data.labels) === JSON.stringify(["vencido (sem confirmação de pagamento)"]) && v.data.paymentVerified === false, `due ${last}: ${show(v)}`);
        assert(q1(`SELECT "payStatus" || '|' || (SELECT COUNT(*) FROM "BilletEvents" WHERE "billetId" = ${b}) FROM "Billets" WHERE id = ${b}`) === before, "the due date wrote something on the slip");
        // that day a holiday of the polo: the due date moves to the next business day (today or later), the slip is valid again
        q1(`INSERT INTO "Settings" (key, value, "createdAt", "updatedAt") VALUES ('billets_holidays', '{"${poloV}": ["${last}"]}', NOW(), NOW())`);
        v = await validity("V2");
        assert(v.data.valid === true && v.data.effectiveDueDate > last, `holiday: ${show(v)}`);
      } finally {
        q1(`DELETE FROM "Settings" WHERE key = 'billets_holidays'`);
        q1(`UPDATE "Billets" SET "pdfDueDate" = '${DUE}' WHERE id = ${b}`);
      }
    });
    await test("S-2: outro PDF depois da aprovação → aguardando o aprovador, e a fila não o envia; o PDF aprovado sai (83)", async () => {
      // what the reopening of #337 does: another file on the same slip, with another SHA-256
      const novo = crypto.randomBytes(32).toString("hex");
      q1(`UPDATE "Billets" SET "fileSha256" = '${novo}', "pdfReopenedAt" = NOW() WHERE id = ${S.V1.billetId}`);
      const v = await validity("V1");
      assert(v.data.valid === false && JSON.stringify(v.data.reasons) === JSON.stringify(["aguardando_aprovador"]), `V1 after a new PDF: ${show(v)}`);
      const sendOf = key => q1(`SELECT status || '|' || coalesce(reason, '') FROM "BilletSends" WHERE "billetId" = ${S[key].billetId}`);
      assert(sendOf("V1") === "na_fila|" && sendOf("V2") === "na_fila|", `before the resume: ${sendOf("V1")} ${sendOf("V2")}`);
      q1(`UPDATE "BilletSenders" SET "nextAllowedAt" = NOW() WHERE "whatsappId" = ${tutors.V.w}`);
      await waitFor(() => sendOf("V1") !== "na_fila|" && /^(enviado|entregue|lido)\|/.test(sendOf("V2")), 30000, "the queue of V");
      assert(sendOf("V1") === "cancelado|pdf_diferente_do_aprovado", `V1: ${sendOf("V1")}`);
      assert(sendsTo(S.V1.phone).length === 0 && sendsTo(S.V2.phone).length === 1, `sends: V1 ${sendsTo(S.V1.phone).length}, V2 ${sendsTo(S.V2.phone).length}`);
    });

    await test("LGPD: o log dos processos não tem nome nem telefone dos alunos (19)", async () => {
      Object.values(S).forEach(s => assert(!logs.includes(s.name) && !logs.includes(s.phone), `log shows ${s.name}`));
    });
  } catch (e) {
    console.error(e);
    results.push([false, `setup -> ${e.message}`]);
  } finally {
    await cleanup();
  }
  const failed = results.filter(r => !r[0]);
  console.log(`\n${results.length - failed.length}/${results.length} ok`);
  if (failed.length) {
    failed.forEach(f => console.log(`  ✗ ${f[1]}`));
    if (logs && process.env.E2E_SHOW_LOG === "1") console.log(logs.slice(-6000));
    process.exit(1);
  }
  process.exit(0);
})();
