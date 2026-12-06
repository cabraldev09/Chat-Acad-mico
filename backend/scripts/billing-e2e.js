/* eslint-disable */
// ESP-018 — the billing of the reseller, end to end, with the Efí simulated (no real call, no real money):
//   an environment of a CLIENT (PLATFORM_FEE_PCT=5 and the reseller's Wallet ID) and the installation of the RESELLER (the panel, RESELLER_BILLING=on),
//   each with its own database and API, sharing one Efí mock.
//  - consultant 50% + platform 5%: one charge with the two receivers; Efí refusing the platform's: the charge goes out and the 5% is "a faturar";
//  - a refund (Efí) becomes a credit; a fee paid outside the system counts by the proposal; the statement of the environment (read-only token);
//  - the reseller: the monthly fee per polo, the statement and its CSV, the invoice in the reseller's own Efí account (once), 15 days late = notice,
//    30 days = suspension only after the reseller confirms, paid = reactivated; the operation of the owner (fee off) charges as before.
// Usage: npm run build && node scripts/billing-e2e.js
const { spawn, execFileSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const express = require("express");
const axios = require("axios");

const ROOT = path.resolve(__dirname, "..");
const PGBIN = process.env.PG_BIN || path.dirname(execFileSync("which", ["psql"]).toString().trim());
const PGUSER = process.env.PGUSER || os.userInfo().username;
const psql = (db, q) => execFileSync(`${PGBIN}/psql`, ["-X", "-U", PGUSER, "-d", db, "-At", "-c", q]).toString().trim();
const tag = `${process.pid}_${crypto.randomBytes(3).toString("hex")}`;
const DB_T = `chat_bill_t_${tag}`, DB_R = `chat_bill_r_${tag}`;
const [PT, PR, BILLET_PORT, SMTP_PORT] = require("./e2e-ports").freePorts(4);
const PANEL = fs.mkdtempSync(path.join(os.tmpdir(), "painel-"));
fs.mkdirSync(path.join(PANEL, "clientes")); fs.mkdirSync(path.join(PANEL, "pedidos"));
const TOKEN = crypto.randomBytes(32).toString("hex");
const OWNER_WALLET = "DONOWALLET01";

const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 20000, label = "condition") => { const end = Date.now() + ms; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch (e) {} await sleep(250); } throw new Error(`timeout waiting for ${label}`); };
const assert = (c, m) => { if (!c) throw new Error(m || "assertion failed"); };
const results = [];
const test = async (name, fn) => { try { await fn(); results.push([true, name]); console.log(`  ✓ ${name}`); } catch (e) { results.push([false, `${name} -> ${e.message}`]); console.log(`  ✗ ${name}\n      ${e.message}`); } };
const q = (db, sql) => { const out = psql(db, sql); return out === "t" ? "1" : out === "f" ? "0" : out; };

// ---- the Efí (Cobranças) simulated: records every charge; a payee code in `refuse` is refused like Efí does (400)
const billet = { n: 0, calls: [], charges: {}, refuse: new Set(), checks: [] };
const startBilletMock = () => {
  const app = express(); app.use(express.json());
  app.post("/v1/authorize", (req, res) => res.json({ access_token: "bt-1", expires_in: 600 }));
  app.post("/v1/charge/one-step", (req, res) => {
    const repasses = (req.body.items[0].marketplace || {}).repasses || [];
    if (repasses.some(r => billet.refuse.has(r.payee_code))) { billet.calls.push({ body: req.body, refused: true }); return res.status(400).json({ code: 3500034, error: "validation_error", error_description: "payee_code inválido" }); }
    billet.n += 1; const id = billet.n;
    billet.calls.push({ body: req.body, id });
    billet.charges[id] = { status: "waiting", body: req.body };
    res.json({ code: 200, data: { charge_id: id, status: "waiting", total: req.body.items[0].value, barcode: `0000 ${id}`, billet_link: `https://boleto.example/${id}`, pix: { qrcode: `PIX${id}` } } });
  });
  // the two-step charge (no payment method, no boleto) the Wallet ID check uses, and its cancellation (Segurança S-C3)
  app.post("/v1/charge", (req, res) => {
    const repasses = (req.body.items[0].marketplace || {}).repasses || [];
    if (req.body.payment) return res.status(400).json({ error: "two-step charge with a payment method" });
    if (repasses.some(r => billet.refuse.has(r.payee_code))) { billet.checks.push({ body: req.body, refused: true }); return res.status(400).json({ code: 3500034, error: "validation_error", error_description: "payee_code inválido" }); }
    const id = 9000 + billet.checks.length;
    billet.checks.push({ body: req.body, id, status: "new" });
    res.json({ code: 200, data: { charge_id: id, status: "new", total: req.body.items[0].value } });
  });
  app.put("/v1/charge/:id/cancel", (req, res) => {
    const c = billet.checks.find(x => String(x.id) === req.params.id);
    if (c) c.status = "canceled";
    res.json({ code: 200 });
  });
  app.get("/v1/charge/:id", (req, res) => { const c = billet.charges[req.params.id]; if (!c) return res.status(404).json({}); res.json({ code: 200, data: { charge_id: Number(req.params.id), status: c.status, total: c.body.items[0].value } }); });
  return new Promise(r => { const s = app.listen(BILLET_PORT, () => r(s)); });
};

// ---- a tiny SMTP server that keeps what it receives (the late notices of the reseller)
const inbox = [];
const startSmtpMock = () => {
  const net = require("net");
  const srv = net.createServer(sock => {
    let mode = "cmd", buf = "", to = [];
    sock.write("220 mock ESMTP\r\n");
    sock.on("data", chunk => {
      buf += chunk.toString();
      if (mode === "data") {
        if (buf.endsWith("\r\n.\r\n")) { inbox.push({ to, raw: buf.replace(/=\r?\n/g, "") }); to = []; buf = ""; mode = "cmd"; sock.write("250 queued\r\n"); }
        return;
      }
      const lines = buf.split("\r\n"); buf = lines.pop();
      for (const line of lines) {
        if (/^EHLO|^HELO/i.test(line)) sock.write("250-mock\r\n250-AUTH PLAIN LOGIN\r\n250 8BITMIME\r\n");
        else if (/^AUTH PLAIN/i.test(line)) sock.write("235 ok\r\n");
        else if (/^RCPT TO/i.test(line)) { to.push(line.replace(/^RCPT TO:\s*<?([^>]*)>?.*$/i, "$1").toLowerCase()); sock.write("250 ok\r\n"); }
        else if (/^DATA/i.test(line)) { mode = "data"; sock.write("354 go\r\n"); }
        else if (/^QUIT/i.test(line)) { sock.write("221 bye\r\n"); sock.end(); }
        else sock.write("250 ok\r\n");
      }
    });
    sock.on("error", () => {});
  });
  return new Promise(r => srv.listen(SMTP_PORT, "127.0.0.1", () => r(srv)));
};
const cpfFor = n => { const d = String(n).padStart(9, "0").split("").map(Number); const dv = (a, w) => { const t = a.reduce((s, x, i) => s + x * (w - i), 0) % 11; return t < 2 ? 0 : 11 - t; }; const d1 = dv(d, 10); return [...d, d1, dv([...d, d1], 11)].join(""); };
const cnpjFor = base => { const d = String(base).padStart(12, "0").split("").map(Number); const calc = (a, w) => { const t = a.reduce((s, x, i) => s + x * w[i], 0) % 11; return t < 2 ? 0 : 11 - t; }; const d1 = calc(d, [5,4,3,2,9,8,7,6,5,4,3,2]); const d2 = calc([...d, d1], [6,5,4,3,2,9,8,7,6,5,4,3,2]); return [...d, d1, d2].join(""); };

const procs = [];
const boot = async (db, port, extra) => {
  psql("postgres", `CREATE DATABASE ${db}`);
  const env = {
    ...process.env, DATABASE_URL: "", DATABASE_URL_POOL: "", DB_SSL: "false", NODE_ENV: "test", DB_NAME: db, DB_HOST: "localhost", DB_USER: PGUSER, DB_PASS: process.env.PGPASSWORD || "", DB_PORT: "5432", DB_DIALECT: "postgres",
    PORT: String(port), PROXY_PORT: String(port), BACKEND_URL: "http://localhost", PUBLIC_URL: `http://localhost:${port}`, FRONTEND_URL: "http://localhost:3000",
    JWT_SECRET: `e2e-${port}`, JWT_REFRESH_SECRET: `e2e-r-${port}`, LOGIN_RATE_MAX: "1000", SKIP_WHATSAPP_SESSIONS: "1", SKIP_DEFAULT_DATA: "1", SETTINGS_CACHE_MS: "0", LOG_LEVEL: "warn",
    EFI_BILLET_API_URL: `http://localhost:${BILLET_PORT}`, EFI_POLL_MS: "86400000", ...extra
  };
  execFileSync("npx", ["sequelize", "db:migrate"], { cwd: ROOT, env, stdio: "ignore" });
  execFileSync("npx", ["sequelize", "db:seed:all"], { cwd: ROOT, env, stdio: "ignore" });
  const p = spawn("node", ["dist/server.js"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  let log = ""; p.stdout.on("data", d => (log += d)); p.stderr.on("data", d => (log += d));
  procs.push(p);
  const http = axios.create({ baseURL: `http://localhost:${port}`, validateStatus: () => true });
  await waitFor(async () => (await http.post("/auth/login", { email: "admin@whaticket.com", password: "admin" })).status === 200, 40000, `backend ${port}`);
  const token = (await http.post("/auth/login", { email: "admin@whaticket.com", password: "admin" })).data.token;
  return { http, token, as: t => ({ headers: { Authorization: `Bearer ${t || token}` } }), log: () => log };
};

(async () => {
  const cleanup = () => { procs.forEach(p => p.kill()); for (const db of [DB_T, DB_R]) { try { psql("postgres", `DROP DATABASE IF EXISTS ${db} WITH (FORCE)`); } catch (e) {} } fs.rmSync(PANEL, { recursive: true, force: true }); };
  try {
    await startBilletMock();
    // the environment of a client (the platform fee on) and the reseller's installation (the panel and the billing on)
    const T = await boot(DB_T, PT, { PLATFORM_FEE_PCT: "5", PLATFORM_PAYEE_CODE: OWNER_WALLET, RESELLER_METRICS_TOKEN: TOKEN });
    // the reseller's installation: the panel only for its owner (RESELLER_OWNER_EMAILS) and the late notice to the client turned on
    const R = await boot(DB_R, PR, { RESELLER_PANEL_DIR: PANEL, RESELLER_BILLING: "on", RESELLER_OWNER_EMAILS: "admin@whaticket.com", RESELLER_LATE_MAIL_CLIENT: "on" });
    const smtp = await startSmtpMock();
    procs.push({ kill: () => smtp.close() });
    assert((await R.http.put("/mail/settings", { host: "127.0.0.1", port: SMTP_PORT, secure: false, user: "revenda@x.test", fromName: "Revenda", pass: "abcd efgh ijkl mnop" }, R.as())).status === 200, "mail settings");
    fs.writeFileSync(path.join(PANEL, "clientes", "escola-a.json"), JSON.stringify({ slug: "escola-a", dominio: "escola-a.clientes.test", plano: "basico", estado: "ativo", criadoEm: new Date().toISOString(), url: `http://localhost:${PT}`, tokenMetricas: TOKEN }));
    for (const S of [T, R]) assert((await S.http.put("/payments/efi/settings", { clientId: "id", clientSecret: "secret", consultantPct: 50 }, S.as())).status === 200, "efi settings");
    const consultant = async S => {
      const email = `consultora-${crypto.randomBytes(3).toString("hex")}@x.test`;
      const u = (await S.http.post("/users", { name: "Consultora", email, password: "senha123", role: "consultor" }, S.as())).data;
      const tk = (await S.http.post("/auth/login", { email, password: "senha123" })).data.token;
      assert((await S.http.put("/me/efi", { payeeCode: "CONSULTOR01" }, S.as(tk))).status === 200, "wallet");
      return { id: u.id, token: tk };
    };
    let seq = 100;
    const charge = async (S, ownerId, amount) => {
      seq += 1;
      const lead = (await S.http.post("/leads", { name: `Aluno ${seq}`, phone: `55119555${String(seq).padStart(5, "0")}`, source: "Outro", ownerId }, S.as())).data.lead;
      await S.http.put(`/leads/${lead.id}`, { cpf: cpfFor(200000000 + seq) }, S.as());
      const due = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
      const r = await S.http.post(`/leads/${lead.id}/payments`, { method: "bolix", dueDate: due, amount: String(amount) }, S.as());
      assert(r.status === 201, `charge ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
      return r.data;
    };
    const row = (db, id) => q(db, `SELECT CONCAT(status,'|',COALESCE("platformFeePct"::text,''),'|',COALESCE("platformFeeAmount"::text,''),'|',COALESCE("platformFeeMode",''),'|',COALESCE("recipientCode",'')) FROM "Payments" WHERE id=${id}`);

    console.log("\nAmbiente do cliente: taxa da plataforma");
    const cT = await consultant(T);
    let p1, p2;
    await test("consultor 50% e plataforma 5%: a cobrança sai com os dois recebedores; o resto fica com o cliente", async () => {
      p1 = await charge(T, cT.id, 150);
      const call = billet.calls[billet.calls.length - 1];
      const rep = call.body.items[0].marketplace.repasses;
      assert(JSON.stringify(rep) === JSON.stringify([{ payee_code: "CONSULTOR01", percentage: 5000 }, { payee_code: OWNER_WALLET, percentage: 500 }]), `repasses ${JSON.stringify(rep)}`);
      assert(row(DB_T, p1.id) === "pending|5.00|7.50|split|CONSULTOR01", row(DB_T, p1.id));
    });
    await test("a Efí recusa o split da plataforma: a cobrança sai mesmo assim (com o consultor) e os 5% ficam a faturar", async () => {
      billet.refuse.add(OWNER_WALLET);
      const before = billet.calls.length;
      p2 = await charge(T, cT.id, 150);
      billet.refuse.delete(OWNER_WALLET);
      const calls = billet.calls.slice(before);
      assert(calls.length === 2 && calls[0].refused && !calls[1].refused, `calls ${JSON.stringify(calls.map(c => !!c.refused))}`);
      assert(JSON.stringify(calls[1].body.items[0].marketplace.repasses) === JSON.stringify([{ payee_code: "CONSULTOR01", percentage: 5000 }]), "the second try");
      assert(row(DB_T, p2.id) === "pending|5.00|7.50|fatura|CONSULTOR01", row(DB_T, p2.id));
    });
    await test("pagas as duas; um estorno na Efí vira crédito; só a administração marca estorno à mão", async () => {
      for (const p of [p1, p2]) { billet.charges[p.chargeId].status = "paid"; assert((await T.http.post(`/payments/${p.id}/refresh`, {}, T.as())).status === 200, "refresh"); }
      assert(q(DB_T, `SELECT string_agg(status, ',' ORDER BY id) FROM "Payments" WHERE id IN (${p1.id},${p2.id})`) === "paid,paid", "not paid");
      assert((await T.http.post(`/payments/${p1.id}/refunded`, {}, T.as(cT.token))).status === 403, "a consultant marked a refund");
      billet.charges[p1.chargeId].status = "refunded";
      assert((await T.http.post(`/payments/${p1.id}/refresh`, {}, T.as())).status === 200, "refresh refund");
      assert(q(DB_T, `SELECT CONCAT(status,'|',CASE WHEN "refundedAt" IS NULL THEN 0 ELSE 1 END) FROM "Payments" WHERE id=${p1.id}`) === "refunded|1", "the refund was not recorded");
      assert((await T.http.post(`/payments/${p1.id}/refunded`, {}, T.as())).status === 409, "a refunded charge refunded again");
      assert(q(DB_T, `SELECT "refundSource" FROM "Payments" WHERE id=${p1.id}`) === "efi", "the refund of Efí is not 'efi'");
    });
    await test("S-C1: o admin do cliente marca um estorno que a Efí não confirma: fica 'manual', a conferir, sem crédito", async () => {
      // Efí still says p2 is paid
      assert((await T.http.post(`/payments/${p2.id}/refunded`, {}, T.as())).status === 200, "manual refund");
      const r = q(DB_T, `SELECT CONCAT(status,'|',"refundSource") FROM "Payments" WHERE id=${p2.id}`);
      assert(r === "refunded|manual", r);
    });
    await test("taxa paga fora do sistema: a matrícula sem cobrança conta pelo valor da proposta, a faturar", async () => {
      const stage = q(DB_T, `SELECT id FROM "LeadStages" ORDER BY position LIMIT 1`);
      const lead = q(DB_T, `INSERT INTO "Leads" (name, "stageId", "enrolledAt", "createdAt", "updatedAt") VALUES ('Matriculado fora', ${stage}, NOW(), NOW(), NOW()) RETURNING id`).split("\n")[0];
      q(DB_T, `INSERT INTO "Proposals" (token, status, "grossFee", "firstMonthly", "bolsaPct", params, "leadId", "sentAt", "createdAt", "updatedAt") VALUES ('tk${tag}', 'sent', 0, 0, 0, '{"params":{"enrollmentFee":200}}', ${lead}, NOW(), NOW(), NOW())`);
    });
    const mes = new Date().toISOString().slice(0, 7);
    let st;
    await test("a apuração do ambiente (token só de leitura): taxas, 5% por split e a faturar, estornos; sem token, nada", async () => {
      const http = T.http;
      assert((await http.get(`/revenda/cobranca?mes=${mes}`)).status === 401, "without the token");
      const r = await http.get(`/revenda/cobranca?mes=${mes}`, { headers: { Authorization: `Bearer ${TOKEN}` } });
      assert(r.status === 200, `statement ${r.status}`);
      st = r.data;
      assert(st.taxaPlataformaPct === 5 && st.taxasCobradas.quantidade === 2 && st.taxasPagas.quantidade === 2 && st.taxasPagas.valor === 300, JSON.stringify(st));
      assert(st.viaSplit === 7.5 && st.aFaturar === 17.5 && st.pagasForaDoSistema.quantidade === 1 && st.pagasForaDoSistema.taxa === 10, JSON.stringify(st));
      assert(st.estornos.quantidade === 1 && st.estornos.credito === 7.5, `only the refund of Efí is a credit: ${JSON.stringify(st.estornos)}`);
      assert(st.estornosAConferir.quantidade === 1 && st.estornosAConferir.taxa === 7.5, JSON.stringify(st.estornosAConferir));
      // S-C3: the Wallet ID was checked at Efí when the payments were saved (a charge with no boleto, cancelled at once); the panel sees only its end
      assert(JSON.stringify(st.walletPlataforma && { final: st.walletPlataforma.final, situacao: st.walletPlataforma.situacao }) === JSON.stringify({ final: OWNER_WALLET.slice(-4), situacao: "conferido" }), JSON.stringify(st.walletPlataforma));
      assert(!JSON.stringify(st).includes(OWNER_WALLET), "the whole Wallet ID left the environment");
      assert(billet.checks.length >= 1 && billet.checks.every(c => c.refused || c.status === "canceled"), `a check charge was left open: ${JSON.stringify(billet.checks.map(c => c.status))}`);
    });
    await test("S-C3: um Wallet ID que a Efí recusa aparece como recusado no teste dos Pagamentos e na apuração", async () => {
      billet.refuse.add(OWNER_WALLET);
      const t1 = await T.http.post("/payments/efi/test", {}, T.as());
      billet.refuse.delete(OWNER_WALLET);
      assert(t1.status === 200 && t1.data.walletPlataforma === "recusado", JSON.stringify(t1.data));
      const s1 = (await T.http.get(`/revenda/cobranca?mes=${mes}`, { headers: { Authorization: `Bearer ${TOKEN}` } })).data;
      assert(s1.walletPlataforma.situacao === "recusado" && /payee_code/.test(s1.walletPlataforma.erro || ""), JSON.stringify(s1.walletPlataforma));
      assert((await T.http.put(`/settings/reseller_platform_wallet_check`, { value: "{}" }, T.as())).status === 403, "the client's admin rewrote the check");
      const t2 = await T.http.post("/payments/efi/test", {}, T.as());
      assert(t2.data.walletPlataforma === "conferido", JSON.stringify(t2.data));
      assert(!/Aluno|Matriculado/.test(JSON.stringify(st)), "a student in the statement");
    });

    console.log("\nAmbiente do cliente: taxa da plataforma junto com o repasse ao polo");
    // the lead of a polo that registered its Wallet ID and a share (20%): consultant 50% + polo 20% + platform 5% in the same charge. When Efí
    // refuses the Wallet ID of the polo, the platform goes out first (its fee is "a faturar"), then the polo; the student still gets the charge.
    const poloId = q(DB_T, `INSERT INTO "Polos" (code, name, active, "efiPayeeCode", "efiSplitPct", "createdAt", "updatedAt") VALUES ('PS${tag}', 'Polo do split', true, 'POLO000001', 20, NOW(), NOW()) RETURNING id`).split("\n")[0];
    const chargeOfPolo = async () => {
      seq += 1;
      const lead = (await T.http.post("/leads", { name: `Aluno ${seq}`, phone: `55119555${String(seq).padStart(5, "0")}`, source: "Outro", ownerId: cT.id }, T.as())).data.lead;
      await T.http.put(`/leads/${lead.id}`, { cpf: cpfFor(200000000 + seq) }, T.as());
      q(DB_T, `UPDATE "Leads" SET "poloId"=${poloId} WHERE id=${lead.id}`);
      const due = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
      const r = await T.http.post(`/leads/${lead.id}/payments`, { method: "bolix", dueDate: due, amount: "100" }, T.as());
      assert(r.status === 201, `charge ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
      return r.data;
    };
    await test("consultor, polo e plataforma: os três recebedores no mesmo split, a soma dentro de 100%", async () => {
      const p = await chargeOfPolo();
      const rep = billet.calls[billet.calls.length - 1].body.items[0].marketplace.repasses;
      assert(JSON.stringify(rep) === JSON.stringify([{ payee_code: "CONSULTOR01", percentage: 5000 }, { payee_code: "POLO000001", percentage: 2000 }, { payee_code: OWNER_WALLET, percentage: 500 }]), `repasses ${JSON.stringify(rep)}`);
      assert(row(DB_T, p.id) === "pending|5.00|5.00|split|CONSULTOR01", row(DB_T, p.id));
      assert(q(DB_T, `SELECT CONCAT("poloCode",'|',"poloPct") FROM "Payments" WHERE id=${p.id}`) === "POLO000001|20", "the polo share was not saved");
    });
    await test("a Efí recusa o Wallet do polo: sai a plataforma, depois o polo; a cobrança sai com o consultor e a taxa fica a faturar", async () => {
      billet.refuse.add("POLO000001");
      const before = billet.calls.length;
      const p = await chargeOfPolo();
      billet.refuse.delete("POLO000001");
      const calls = billet.calls.slice(before);
      const shape = calls.map(c => (c.body.items[0].marketplace ? c.body.items[0].marketplace.repasses.map(r => r.payee_code).join("+") : "-") + (c.refused ? "!" : ""));
      assert(JSON.stringify(shape) === JSON.stringify(["CONSULTOR01+POLO000001+" + OWNER_WALLET + "!", "CONSULTOR01+POLO000001!", "CONSULTOR01"]), `tries ${JSON.stringify(shape)}`);
      assert(row(DB_T, p.id) === "pending|5.00|5.00|fatura|CONSULTOR01", row(DB_T, p.id));
      assert(q(DB_T, `SELECT COALESCE("poloCode",'-') FROM "Payments" WHERE id=${p.id}`) === "-", "the polo that Efí refused stayed on the charge");
    });

    console.log("\nInstalação do revendedor: mensalidade, apuração e fatura");
    let inv;
    await test("mensalidade por polo, apuração do mês e CSV, sem dados de alunos", async () => {
      const cnpj = cnpjFor(112223330001);
      const save = await R.http.put("/revenda/clientes/escola-a/cobranca", { plano: "basico", valorPorPolo: 100, minimoPolos: 2, diaVencimento: 10, pagadorNome: "Escola A Ltda", pagadorDocumento: cnpj, pagadorEmail: "financeiro@escola-a.test", responsavelNome: "Maria Souza" }, R.as());
      assert(save.status === 200, `billing ${save.status} ${JSON.stringify(save.data)}`);
      assert((await R.http.put("/revenda/clientes/nao-existe/cobranca", { valorPorPolo: 1, minimoPolos: 1, diaVencimento: 10 }, R.as())).status === 404, "unknown client");
      assert((await R.http.put("/revenda/clientes/escola-a/cobranca", { valorPorPolo: 1, minimoPolos: 1, diaVencimento: 31 }, R.as())).status === 400, "due day 31");
      const a = (await R.http.get(`/revenda/apuracao?mes=${mes}`, R.as())).data;
      const c = a.clientes[0];
      const polos = Number(q(DB_T, `SELECT COUNT(*) FROM "Polos"`));
      const fee = 100 * Math.max(polos, 2);
      assert(c.cliente === "escola-a" && c.mensalidade === fee && c.aFaturar === 17.5 && c.estornos === 7.5 && c.viaSplit === 7.5, JSON.stringify(c));
      assert(c.total === fee + 17.5 - 7.5 && c.situacao === "sem fatura", JSON.stringify(c));
      const csv = String((await R.http.get(`/revenda/apuracao?mes=${mes}&formato=csv`, { ...R.as(), responseType: "text" })).data);
      assert(/Cliente.*Mensalidade/.test(csv) && /escola-a/.test(csv) && !/Aluno|Matriculado/.test(csv), csv.slice(0, 300));
    });
    await test("a fatura sai uma vez só, na conta Efí do dono, com a empresa como pagadora e sem repasse", async () => {
      const before = billet.calls.length;
      const g = await R.http.post("/revenda/faturas/gerar", { mes }, R.as());
      assert(g.status === 200 && g.data.criadas === 1, `generate ${g.status} ${JSON.stringify(g.data)}`);
      const call = billet.calls[billet.calls.length - 1];
      assert(billet.calls.length === before + 1 && !call.body.items[0].marketplace, "the invoice has a split");
      const total = Number(q(DB_R, `SELECT total FROM "ResellerInvoices" WHERE slug='escola-a' AND mes='${mes}'`));
      assert(call.body.items[0].value === Math.round(total * 100) && call.body.payment.banking_billet.customer.juridical_person.cnpj, JSON.stringify(call.body.payment.banking_billet.customer));
      const again = await R.http.post("/revenda/faturas/gerar", { mes }, R.as());
      assert(again.data.criadas === 0 && billet.calls.length === before + 1, "the invoice was charged twice");
      inv = { id: Number(q(DB_R, `SELECT id FROM "ResellerInvoices" WHERE slug='escola-a' AND mes='${mes}'`)), chargeId: call.id };
    });
    await test("15 dias de atraso: aviso; 30 dias: a suspensão só depois da confirmação do dono; pagou: volta sozinho", async () => {
      const pedidos = () => fs.readdirSync(path.join(PANEL, "pedidos")).filter(f => f.endsWith(".json")).map(f => JSON.parse(fs.readFileSync(path.join(PANEL, "pedidos", f), "utf8")).acao);
      assert((await R.http.post(`/revenda/faturas/${inv.id}/suspender`, {}, R.as())).status === 409, "suspended before being late");
      q(DB_R, `UPDATE "ResellerInvoices" SET "dueDate" = (CURRENT_DATE - INTERVAL '16 days')::date WHERE id=${inv.id}`);
      // the owner edits the text of the notice (an unknown field is refused); the e-mail goes to the owner and to the client's billing address
      assert((await R.http.put("/revenda/aviso-atraso", { assunto: "Mensalidade em aberto - {{empresa}}", corpo: "venceu em {{vencimneto}}" }, R.as())).status === 400, "an unknown field was accepted");
      const tpl = (await R.http.get("/revenda/aviso-atraso", R.as())).data;
      assert(tpl.ligado === true && tpl.assunto === "Mensalidade em aberto - {{empresa}}" && /Olá, Maria Souza/.test(tpl.exemplo.corpo), `template ${JSON.stringify(tpl).slice(0, 300)}`);
      const saved = await R.http.put("/revenda/aviso-atraso", { assunto: tpl.assunto, corpo: tpl.corpo, suporte: "suporte@revenda.test" }, R.as());
      assert(saved.status === 200 && saved.data.suporte === "suporte@revenda.test", `save ${saved.status}`);
      assert((await R.http.put("/settings/reseller_late_mail_body", { value: "x" }, R.as())).status === 403, "the template was written by the generic settings");
      let v = (await R.http.post("/revenda/faturas/verificar", {}, R.as())).data;
      assert(v.avisos === 1 && v.avisosAoCliente === 1 && v.suspensoesSugeridas === 0, JSON.stringify(v));
      await waitFor(() => inbox.length >= 2, 15000, "the two late e-mails");
      const toClient = inbox.find(m => m.to.includes("financeiro@escola-a.test"));
      const toOwner = inbox.find(m => m.to.includes("admin@whaticket.com"));
      assert(toClient && /Mensalidade em aberto - Escola A Ltda/.test(toClient.raw) && /Maria Souza/.test(toClient.raw) && /suporte@revenda\.test/.test(toClient.raw) && /boleto\.example/.test(toClient.raw), `client mail ${toClient ? toClient.raw.slice(0, 400) : "none"}`);
      assert(toOwner && /atrasada 1[56] dias/.test(toOwner.raw) && /recebeu o aviso/.test(toOwner.raw), `owner mail ${toOwner ? toOwner.raw.slice(0, 300) : "none"}`);
      assert(inbox.length === 2, `e-mails: ${inbox.length}`);
      q(DB_R, `UPDATE "ResellerInvoices" SET "dueDate" = (CURRENT_DATE - INTERVAL '31 days')::date WHERE id=${inv.id}`);
      v = (await R.http.post("/revenda/faturas/verificar", {}, R.as())).data;
      assert(v.avisos === 0 && v.suspensoesSugeridas === 1, JSON.stringify(v));
      assert(inbox.length === 2, "the notice of 15 days went out again");
      assert(pedidos().length === 0, "a suspension without the confirmation");
      assert(Number(q(DB_R, `SELECT COUNT(*) FROM "Notifications" WHERE kind IN ('reseller_late','reseller_suspend')`)) === 2, "the reseller was not told");
      assert((await R.http.post(`/revenda/faturas/${inv.id}/suspender`, {}, R.as())).status === 202, "confirm");
      assert(JSON.stringify(pedidos()) === JSON.stringify(["suspender"]), JSON.stringify(pedidos()));
      billet.charges[inv.chargeId].status = "paid";
      v = (await R.http.post("/revenda/faturas/verificar", {}, R.as())).data;
      assert(v.pagas === 1 && v.reativacoes === 1, JSON.stringify(v));
      assert(pedidos().sort().join() === "reativar,suspender", JSON.stringify(pedidos()));
    });
    await test("só o dono da revenda vê a cobrança dos clientes e o aviso de atraso (um consultor e outro administrador: 403)", async () => {
      const cR = await consultant(R);
      const email = `outro-admin-${crypto.randomBytes(3).toString("hex")}@x.test`;
      assert((await R.http.post("/users", { name: "Outro Admin", email, password: "senha123", role: "admin" }, R.as())).status === 200, "other admin");
      const other = (await R.http.post("/auth/login", { email, password: "senha123" })).data.token;
      for (const tk of [cR.token, other]) {
        for (const [m, u] of [["get", `/revenda/apuracao?mes=${mes}`], ["post", "/revenda/faturas/gerar"], ["put", "/revenda/clientes/escola-a/cobranca"], ["get", "/revenda/aviso-atraso"], ["put", "/revenda/aviso-atraso"], ["get", "/revenda/clientes"]]) {
          const r = m === "get" ? await R.http.get(u, R.as(tk)) : await R.http[m](u, {}, R.as(tk));
          assert(r.status === 403, `${m} ${u}: ${r.status}`);
        }
      }
    });
    await test("a operação do dono (taxa desligada): a cobrança sai como hoje, sem a plataforma", async () => {
      const cR = await consultant(R);
      const p = await charge(R, cR.id, 150);
      const rep = billet.calls[billet.calls.length - 1].body.items[0].marketplace.repasses;
      assert(JSON.stringify(rep) === JSON.stringify([{ payee_code: "CONSULTOR01", percentage: 5000 }]), JSON.stringify(rep));
      assert(row(DB_R, p.id) === "pending||||CONSULTOR01", row(DB_R, p.id));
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
  process.exit(failed.length ? 1 : 0);
})();
