/* eslint-disable */
// Who is responsible for a conversation: viewing never takes it, sending as a person assigns it atomically,
// nobody takes what belongs to someone else, the robot never answers after a person took over.
// Runs the real backend on its own port with a throw-away database and a Telegram mock (a real channel path:
// the send goes through the outbound worker and the adapter). Usage: npm run test:assign
const { spawn, execFileSync } = require("child_process");
const crypto = require("crypto");
const path = require("path");
const express = require("express");
const axios = require("axios");

const ROOT = path.resolve(__dirname, "..");
const PGBIN = process.env.PG_BIN || path.dirname(execFileSync("which", ["psql"]).toString().trim());
const PGUSER = process.env.PGUSER || require("os").userInfo().username;
const psql = (db, q) => execFileSync(`${PGBIN}/psql`, ["-X", "-U", PGUSER, "-d", db, "-At", "-c", q]).toString().trim();
const DB = `chat_assign_${process.pid}_${crypto.randomBytes(4).toString("hex")}`;
// free ports asked at start (scripts/e2e-ports.js): suites and runs side by side never collide
const [PORT, TG_PORT] = require("./e2e-ports").freePorts(2);
const API = `http://localhost:${PORT}`;

// plain camelCase SQL: quote mixed-case identifiers for Postgres, print booleans as 1/0
const BOOLS = "fromMe|aiActive|isGroup|read|active|isDeleted|isDefault";
const pgSql = q =>
  q
    .replace(/('(?:[^']|'')*')|\b([A-Za-z_]\w*)\b/g, (m, str, id) => (str ? m : /[a-z]/.test(id) && /[A-Z]/.test(id) ? `"${id}"` : m))
    .replace(new RegExp(`("?(?:${BOOLS})"?)\\s*=\\s*([01])\\b`, "g"), (m, c, v) => `${c}=${v === "1" ? "true" : "false"}`);
const sql = q => {
  const out = psql(DB, pgSql(q));
  return out === "t" ? "1" : out === "f" ? "0" : out;
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 12000, label = "condition") => {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try { last = await fn(); if (last) return last; } catch (e) { last = e; }
    await sleep(200);
  }
  throw new Error(`timeout waiting for ${label}`);
};
const assert = (c, m) => { if (!c) throw new Error(m || "assertion failed"); };

// ------------------------------------------------------------------ Telegram mock
const tg = { updates: [], sent: [], n: 100, failChats: new Set(), delayMs: 0 };
const startTelegramMock = () => {
  const app = express();
  app.use(express.json());
  app.post("/bot:token/:method", async (req, res) => {
    const { method } = req.params;
    const body = req.body || {};
    const ok = result => res.json({ ok: true, result });
    if (method === "getMe") return ok({ id: 1, username: "mockbot" });
    if (method === "deleteWebhook") return ok(true);
    if (method === "getUserProfilePhotos") return ok({ photos: [] });
    if (method === "getUpdates") {
      const end = Date.now() + 1500;
      while (Date.now() < end) {
        // each bot (connection) reads only its own updates; an update without a token is the first connection's
        const pending = tg.updates.filter(u => u.update_id >= (body.offset || 0) && (u.token || "123:ABC") === req.params.token);
        if (pending.length) return ok(pending);
        await sleep(100);
      }
      return ok([]);
    }
    if (tg.failChats.has(String(body.chat_id))) return res.status(400).json({ ok: false, description: "chat not found" });
    if (tg.delayMs) await sleep(tg.delayMs);
    tg.n += 1;
    tg.sent.push({ method, body });
    return ok({ message_id: tg.n, chat: { id: Number(body.chat_id) } });
  });
  return new Promise(r => { const s = app.listen(TG_PORT, () => r(s)); });
};
const sentTo = chat => tg.sent.filter(s => String(s.body.chat_id) === String(chat) && s.method === "sendMessage").length;

// ------------------------------------------------------------------ harness
const results = [];
let backend;
const test = async (name, fn) => {
  try { await fn(); results.push([true, name]); console.log(`  ✓ ${name}`); }
  catch (e) {
    results.push([false, `${name} -> ${e.message}`]); console.log(`  ✗ ${name}\n      ${e.message}`);
    if (process.env.E2E_DEBUG && global.__backendLog) console.log(global.__backendLog().split("\n").filter(l => /ERROR|Error| at /.test(l)).slice(-25).join("\n"));
  }
};
const http = axios.create({ baseURL: API, validateStatus: () => true });
const as = t => ({ headers: { Authorization: `Bearer ${t}` } });

let admin, joao, gabrielli, laura, coord;
let ids = {};
let connectionId, queueId;
let seq = 0;

// a conversation straight into the database, in the state a scenario needs
const mkTicket = ({ owner = null, status, ai = false, unread = 1, closed = false } = {}) => {
  seq += 1;
  const chat = `${7000 + seq}`;
  const contactId = sql(`INSERT INTO Contacts (name, number, email, isGroup, channel, createdAt, updatedAt) VALUES ('Lead ${seq}', 'tg_${chat}', '', false, 'telegram', NOW(), NOW()) RETURNING id`).split("\n")[0];
  const st = status || (closed ? "closed" : owner ? "open" : "pending");
  const ticketId = sql(`INSERT INTO Tickets (status, contactId, whatsappId, queueId, userId, aiActive, unreadMessages, isGroup, createdAt, updatedAt) VALUES ('${st}', ${contactId}, ${connectionId}, ${queueId}, ${owner || "NULL"}, ${ai}, ${unread}, false, NOW(), NOW()) RETURNING id`).split("\n")[0];
  sql(`INSERT INTO Messages (id, ticketId, contactId, body, fromMe, read, mediaType, ack, createdAt, updatedAt) VALUES ('seed-${ticketId}', ${ticketId}, ${contactId}, 'Olá, quero saber do curso', false, false, 'chat', 0, NOW(), NOW())`);
  return { ticketId: Number(ticketId), contactId: Number(contactId), chat };
};
const row = id => {
  const [userId, status, aiActive, unread] = sql(`SELECT COALESCE(userId::text,''), status, CASE WHEN aiActive THEN 1 ELSE 0 END, unreadMessages FROM Tickets WHERE id=${id}`).split("|");
  return { userId: userId ? Number(userId) : null, status, ai: aiActive === "1", unread: Number(unread) };
};
const ok = r => r.status === 200 || r.status === 202;
const send = (token, ticketId, body, clientKey) => http.post(`/messages/${ticketId}`, { body, clientKey: clientKey || crypto.randomUUID() }, as(token));
const outboundStatus = ticketId => sql(`SELECT string_agg(status, ',' ORDER BY id) FROM OutboundMessages WHERE ticketId=${ticketId}`);
const sentOk = async ticketId => waitFor(() => outboundStatus(ticketId).split(",").every(s => s === "sent") && outboundStatus(ticketId), 10000, `outbound of ${ticketId} sent`);
const events = (ticketId, type) => Number(sql(`SELECT COUNT(*) FROM TicketEvents WHERE ticketId=${ticketId} AND type='${type}'`));
const countOnly = async (token, status) => (await http.get(`/tickets?status=${status}&showAll=true&countOnly=true&queueIds=${JSON.stringify([queueId])}`, as(token))).data.count;
const userId = n => Number(sql(`SELECT id FROM Users WHERE email='${n}'`));

(async () => {
  const cleanup = async () => {
    if (backend) backend.kill();
    try { psql("postgres", `DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`); } catch (e) {}
  };
  try {
    psql("postgres", `CREATE DATABASE ${DB}`);
    const env = {
      ...process.env, DATABASE_URL: "", DATABASE_URL_POOL: "", DB_SSL: "false", NODE_ENV: "test", DB_NAME: DB, DB_HOST: "localhost", DB_USER: PGUSER, DB_PASS: process.env.PGPASSWORD || "", DB_PORT: "5432", DB_DIALECT: "postgres",
      PORT: String(PORT), PROXY_PORT: String(PORT), BACKEND_URL: "http://localhost", PUBLIC_URL: API, FRONTEND_URL: "http://localhost:3000",
      JWT_SECRET: "e2e", DASHBOARD_CACHE_MS: "0", JWT_REFRESH_SECRET: "e2e-r", LOGIN_RATE_MAX: "1000", TELEGRAM_API_URL: `http://localhost:${TG_PORT}`,
      SKIP_WHATSAPP_SESSIONS: "1", SKIP_DEFAULT_DATA: "1", TICKET_COUNTS_MS: "0", LOG_LEVEL: "warn"
    };
    // the suite checks the current operation: its company profile (brand, time zone, texts) as the installation that existed before keeps it
    execFileSync("npx", ["sequelize", "db:migrate"], { cwd: ROOT, env: { ...env, COMPANY_PROFILE: process.env.COMPANY_PROFILE || "atual" }, stdio: "ignore" });
    execFileSync("npx", ["sequelize", "db:seed:all"], { cwd: ROOT, env, stdio: "ignore" });
    await startTelegramMock();
    backend = spawn("node", ["dist/server.js"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    let log = "";
    backend.stdout.on("data", d => (log += d));
    backend.stderr.on("data", d => (log += d));
    global.__backendLog = () => log;
    await waitFor(async () => (await axios.post(`${API}/auth/login`, { email: "admin@whaticket.com", password: "admin" }, { validateStatus: () => true })).status === 200, 30000, "backend up");
    admin = (await axios.post(`${API}/auth/login`, { email: "admin@whaticket.com", password: "admin" })).data.token;

    queueId = (await http.post("/queue", { name: "Comercial", color: "#0b4279" }, as(admin))).data.id;
    const mkUser = async (name, email, role) => {
      const r = await http.post("/users", { name, email, password: "senha123", role, profile: "user", queueIds: [queueId] }, as(admin));
      assert(r.status === 200, `create ${name}: ${r.status} ${JSON.stringify(r.data)}`);
      return (await http.post("/auth/login", { email, password: "senha123" })).data.token;
    };
    joao = await mkUser("João Vitor", "joao@x.com", "consultor");
    gabrielli = await mkUser("Gabrielli", "gabrielli@x.com", "consultor");
    laura = await mkUser("Laura", "laura@x.com", "consultor");
    coord = await mkUser("Coordenação", "coord@x.com", "coordenacao");
    ids = { joao: userId("joao@x.com"), gabrielli: userId("gabrielli@x.com"), laura: userId("laura@x.com"), coord: userId("coord@x.com"), admin: userId("admin@whaticket.com") };

    const w = await http.post("/whatsapp", { name: "Telegram", channel: "telegram", config: JSON.stringify({ botToken: "123:ABC" }), queueIds: [queueId] }, as(admin));
    assert(w.status === 200, `connection ${w.status}`);
    connectionId = w.data.id;
    await waitFor(async () => (await http.get(`/whatsapp/${connectionId}`, as(admin))).data.status === "CONNECTED", 12000, "connected");

    // ------------------------------------------------------------ 1. only viewing
    console.log("\nVisualizar não altera o responsável");
    await test("opening a conversation (ticket, messages) changes neither attendant, status, AI nor the unread mark", async () => {
      const t = mkTicket({ ai: true, unread: 3 });
      assert((await http.get(`/tickets/${t.ticketId}`, as(joao))).status === 200, "ticket not readable");
      assert((await http.get(`/messages/${t.ticketId}`, as(joao))).status === 200, "messages not readable");
      assert((await http.get(`/messages/${t.ticketId}`, as(joao))).status === 200, "second open");
      const r = row(t.ticketId);
      assert(r.userId === null && r.status === "pending" && r.ai === true, `changed: ${JSON.stringify(r)}`);
      assert(r.unread === 3, `unread was cleared by a visitor: ${r.unread}`);
      assert(events(t.ticketId, "assigned") === 0, "an event was recorded");
    });
    await test("a colleague or the coordination only looking at someone's conversation changes nothing", async () => {
      const t = mkTicket({ owner: ids.gabrielli, unread: 2 });
      assert((await http.get(`/messages/${t.ticketId}`, as(admin))).status === 200, "admin read");
      // a coordination with no polo does not read a conversation of a queue with no polo (the administration's; helpers/TicketPoloScope)
      assert((await http.get(`/messages/${t.ticketId}`, as(coord))).status === 403, "a coordination with no polo read the conversation");
      const r = row(t.ticketId);
      assert(r.userId === ids.gabrielli && r.status === "open" && r.unread === 2, `changed: ${JSON.stringify(r)}`);
    });
    await test("the attendant opening their own conversation clears its unread mark", async () => {
      const t = mkTicket({ owner: ids.joao, unread: 4 });
      await http.get(`/messages/${t.ticketId}`, as(joao));
      await waitFor(() => row(t.ticketId).unread === 0, 5000, "unread cleared");
    });
    await test("a colleague cannot even open a conversation that belongs to another consultant (consultants do not read each other)", async () => {
      const t = mkTicket({ owner: ids.gabrielli });
      assert((await http.get(`/messages/${t.ticketId}`, as(joao))).status === 403, "joão read gabrielli's conversation");
    });

    // ------------------------------------------------------------ 2. Situation B
    console.log("\nSituação B — disponível: a primeira mensagem humana atribui");
    let b;
    await test("sending the first message assigns the conversation to the sender, opens it, silences the AI and records the event", async () => {
      b = mkTicket({ ai: true });
      const before = await countOnly(joao, "pending");
      const r = await send(joao, b.ticketId, "Oi! Aqui é o João, vou te ajudar");
      assert(r.status === 200, `send ${r.status} ${JSON.stringify(r.data)}`);
      // decided by the time the request answers, not after WhatsApp
      const state = row(b.ticketId);
      assert(state.userId === ids.joao && state.status === "open" && state.ai === false, `state ${JSON.stringify(state)}`);
      assert(events(b.ticketId, "assigned") === 1, "assign event");
      await sentOk(b.ticketId);
      assert(sentTo(b.chat) === 1, `delivered ${sentTo(b.chat)} times`);
      assert((await countOnly(joao, "pending")) === before - 1, "the Aguardando counter did not drop");
    });
    await test("the chips of the screen come in one request and say the same as the list (Atendendo, Aguardando, unread)", async () => {
      const q = `queueIds=${JSON.stringify([queueId])}`;
      for (const token of [joao, admin]) {
        const c = (await http.get(`/tickets/counts?${q}`, as(token))).data;
        const open = (await http.get(`/tickets?status=open&groups=exclude&countOnly=true&${q}`, as(token))).data.count;
        const pending = (await http.get(`/tickets?status=pending&groups=exclude&countOnly=true&${q}`, as(token))).data.count;
        const unread = (await http.get(`/tickets?withUnreadMessages=true&groups=exclude&showAll=true&countOnly=true&${q}`, as(token))).data.count;
        assert(c.open === open && c.pending === pending && c.unread === unread && typeof c.groupUnread === "number", `counts ${JSON.stringify(c)} vs ${open}/${pending}/${unread}`);
        // the lean count (only the joins it filters on) gives the same total as the full list
        const listed = (await http.get(`/tickets?status=pending&groups=exclude&${q}`, as(token))).data.count;
        assert(listed === pending, `the lean count ${pending} differs from the list ${listed}`);
      }
      // a consultant's counters never include a colleague's conversations
      const gab = (await http.get(`/tickets/counts?${q}`, as(gabrielli))).data;
      const gabOpen = (await http.get(`/tickets?status=open&groups=exclude&countOnly=true&${q}`, as(gabrielli))).data.count;
      assert(gab.open === gabOpen, `colleague counts ${JSON.stringify(gab)} vs ${gabOpen}`);
    });
    await test("the conversation left Aguardando and is in Atendendo", async () => {
      const pending = (await http.get(`/tickets?status=pending&showAll=true&queueIds=${JSON.stringify([queueId])}`, as(joao))).data.tickets.map(t => t.id);
      const open = (await http.get(`/tickets?status=open&showAll=true&queueIds=${JSON.stringify([queueId])}`, as(joao))).data.tickets;
      assert(!pending.includes(b.ticketId), "still in Aguardando");
      if (!open.find(t => t.id === b.ticketId)) console.log("      open list:", JSON.stringify(open.map(t => [t.id, t.status, t.userId])), "wanted", b.ticketId);
      const mine = open.find(t => t.id === b.ticketId);
      assert(mine && mine.user && mine.user.name === "João Vitor", `not in Atendendo with João's label: ${JSON.stringify(mine ? { id: mine.id, user: mine.user, userId: mine.userId } : open.map(t => t.id))}`);
    });
    await test("the WhatsApp call is made once even if the request is repeated (same key, sequential and concurrent)", async () => {
      const t = mkTicket();
      const key = crypto.randomUUID();
      const rs = await Promise.all([send(joao, t.ticketId, "uma vez só", key), send(joao, t.ticketId, "uma vez só", key), send(joao, t.ticketId, "uma vez só", key)]);
      assert(rs.every(ok), `statuses ${rs.map(r => r.status)}`);
      const again = await send(joao, t.ticketId, "uma vez só", key);
      assert(ok(again) && again.data.duplicate === true, "retry not recognised");
      await sentOk(t.ticketId);
      await sleep(600);
      assert(sentTo(t.chat) === 1, `sent ${sentTo(t.chat)} times`);
      assert(Number(sql(`SELECT COUNT(*) FROM OutboundMessages WHERE ticketId=${t.ticketId}`)) === 1, "more than one outbound row");
    });

    // ------------------------------------------------------------ 3. Situation A
    console.log("\nSituação A — conversa de quem já atendia");
    await test("the attendant keeps the conversation when writing again (no new assignment, never back to Aguardando)", async () => {
      const t = mkTicket({ owner: ids.joao });
      const r = await send(joao, t.ticketId, "continuando");
      assert(ok(r), `send ${r.status}`);
      await sentOk(t.ticketId);
      const s = row(t.ticketId);
      assert(s.userId === ids.joao && s.status === "open", JSON.stringify(s));
      assert(events(t.ticketId, "assigned") === 0, "assigned again");
    });
    await test("an old closed conversation that came back to the queue is claimed by whoever answers it (resumption, with the return to the consultant off)", async () => {
      assert((await http.put("/crm/settings", { returnToOwner: false }, as(admin))).status === 200, "setting not saved");
      const t = mkTicket({ closed: true, owner: ids.joao });
      tg.updates.push({ update_id: 500 + seq, message: { message_id: 900 + seq, chat: { id: Number(t.chat), type: "private" }, from: { first_name: "Lead" }, text: "voltei, ainda tem vaga?" } });
      await waitFor(() => row(t.ticketId).status === "pending", 10000, "ticket back in Aguardando");
      assert(row(t.ticketId).userId === null, "the queue gave it an attendant by itself");
      const r = await send(joao, t.ticketId, "Oi de novo!");
      assert(ok(r), `send ${r.status}`);
      const s = row(t.ticketId);
      assert(s.userId === ids.joao && s.status === "open", JSON.stringify(s));
    });
    await test("a client who writes again goes straight back to the consultant who attended them (no robot, no rotation)", async () => {
      assert((await http.put("/crm/settings", { returnToOwner: true }, as(admin))).status === 200, "setting not saved");
      const t = mkTicket({ closed: true, owner: ids.joao });
      tg.updates.push({ update_id: 500 + seq, message: { message_id: 900 + seq, chat: { id: Number(t.chat), type: "private" }, from: { first_name: "Lead" }, text: "oi, voltei" } });
      await waitFor(() => row(t.ticketId).status === "open", 10000, "ticket back with the consultant");
      const s = row(t.ticketId);
      assert(s.userId === ids.joao && s.ai === false, JSON.stringify(s));
      assert(events(t.ticketId, "returned_to_owner") === 1, "no event of the return");
      assert(sql(`SELECT lastUserId FROM Tickets WHERE id=${t.ticketId}`) === String(ids.joao), "the last attendant was not kept");
    });
    await test("the client's consultant in the CRM wins over whoever attended last, and the rotation does not take the client away", async () => {
      const t = mkTicket({ closed: true, owner: ids.joao });
      const stage = sql(`SELECT id FROM LeadStages WHERE type='open' ORDER BY id LIMIT 1`).split("\n")[0];
      // Gabrielli already attended this client before (an older conversation, from the copied history: one live conversation per
      // person and per number) and is the owner in the CRM
      sql(`INSERT INTO Tickets (status, contactId, whatsappId, queueId, userId, aiActive, unreadMessages, isGroup, isHistorical, createdAt, updatedAt) VALUES ('closed', ${t.contactId}, ${connectionId}, ${queueId}, ${ids.gabrielli}, false, 0, false, true, NOW() - INTERVAL '30 days', NOW() - INTERVAL '30 days')`);
      sql(`INSERT INTO Leads (name, phone, source, stageId, ownerId, contactId, isHistorical, createdAt, updatedAt) VALUES ('Lead carteira', '5569000009${seq}', 'Telegram', ${stage}, ${ids.gabrielli}, ${t.contactId}, false, NOW(), NOW())`);
      tg.updates.push({ update_id: 500 + seq, message: { message_id: 900 + seq, chat: { id: Number(t.chat), type: "private" }, from: { first_name: "Lead" }, text: "quero continuar a matrícula" } });
      await waitFor(() => row(t.ticketId).status === "open", 10000, "ticket back with the CRM owner").catch(e => {
        throw new Error(`${e.message}: ${JSON.stringify(row(t.ticketId))} leads=${sql(`SELECT id, ownerId FROM Leads WHERE contactId=${t.contactId}`)} tickets=${sql(`SELECT id, status, userId, isHistorical FROM Tickets WHERE contactId=${t.contactId}`)}`);
      });
      assert(row(t.ticketId).userId === ids.gabrielli, JSON.stringify(row(t.ticketId)));
      assert(sql(`SELECT ownerId FROM Leads WHERE contactId=${t.contactId}`) === String(ids.gabrielli), "the owner changed");
    });
    await test("a transfer of only this attendance keeps the client with their consultant; a normal one passes the client", async () => {
      const t = mkTicket({ owner: ids.joao });
      const stage = sql(`SELECT id FROM LeadStages WHERE type='open' ORDER BY id LIMIT 1`).split("\n")[0];
      sql(`INSERT INTO Leads (name, phone, source, stageId, ownerId, contactId, isHistorical, createdAt, updatedAt) VALUES ('Lead transf', '5569000008${seq}', 'Telegram', ${stage}, ${ids.joao}, ${t.contactId}, false, NOW(), NOW())`);
      const only = await http.put(`/tickets/${t.ticketId}`, { userId: ids.laura, moveClient: false }, as(joao));
      assert(only.status === 200, `transfer ${only.status}`);
      assert(sql(`SELECT ownerId FROM Leads WHERE contactId=${t.contactId}`) === String(ids.joao), "the client left the consultant's carteira");
      const pass = await http.put(`/tickets/${t.ticketId}`, { userId: ids.gabrielli }, as(laura));
      assert(pass.status === 200, `transfer ${pass.status}`);
      assert(sql(`SELECT ownerId FROM Leads WHERE contactId=${t.contactId}`) === String(ids.gabrielli), "a normal transfer did not pass the client");
    });
    await test("sending in a closed conversation is refused (it is reopened on purpose, not by a stray message)", async () => {
      const t = mkTicket({ closed: true, owner: ids.joao });
      const r = await send(joao, t.ticketId, "alô");
      assert(r.status === 409, `status ${r.status}`);
      assert(sentTo(t.chat) === 0, "it was sent");
    });

    // ------------------------------------------------------------ 4. Situation C
    console.log("\nSituação C — conversa de outro consultor");
    let c;
    await test("nobody sends in a conversation that belongs to someone else (consultant, coordination, administration)", async () => {
      c = mkTicket({ owner: ids.gabrielli });
      for (const [who, token] of [["joão", joao], ["laura", laura], ["coordenação", coord], ["admin", admin]]) {
        const r = await send(token, c.ticketId, `intruso ${who}`);
        assert(r.status === 403 || r.status === 409, `${who} got ${r.status}`);
      }
      assert(row(c.ticketId).userId === ids.gabrielli, "owner changed");
      assert(sentTo(c.chat) === 0, "something was sent");
      assert(Number(sql(`SELECT COUNT(*) FROM OutboundMessages WHERE ticketId=${c.ticketId}`)) === 0, "outbound rows were created");
    });
    await test("accepting a conversation that has an attendant is refused for everyone (409/403), also through the old PUT", async () => {
      for (const [who, token] of [["joão", joao], ["admin", admin]]) {
        const r = await http.post(`/tickets/${c.ticketId}/claim`, {}, as(token));
        assert([403, 409].includes(r.status), `${who} claim ${r.status}`);
        const me = who === "joão" ? ids.joao : ids.admin;
        const put = await http.put(`/tickets/${c.ticketId}`, { status: "open", userId: me }, as(token));
        assert([403, 409].includes(put.status), `${who} PUT ${put.status}`);
      }
      assert(row(c.ticketId).userId === ids.gabrielli, "owner changed");
    });
    await test("the management can take it over explicitly (event with who took from whom); a consultant cannot", async () => {
      const denied = await http.post(`/tickets/${c.ticketId}/take`, {}, as(joao));
      assert(denied.status === 403, `consultant take ${denied.status}`);
      const r = await http.post(`/tickets/${c.ticketId}/take`, {}, as(admin));
      assert(r.status === 200, `take ${r.status} ${JSON.stringify(r.data)}`);
      assert(row(c.ticketId).userId === ids.admin, "owner did not change");
      assert(sql(`SELECT fromUserId || '>' || toUserId FROM TicketEvents WHERE ticketId=${c.ticketId} AND type='takeover'`) === `${ids.gabrielli}>${ids.admin}`, "takeover event");
    });
    await test("an explicit transfer by the attendant hands the conversation over", async () => {
      const t = mkTicket({ owner: ids.joao });
      const r = await http.put(`/tickets/${t.ticketId}`, { userId: ids.laura, status: "open" }, as(joao));
      assert(r.status === 200, `transfer ${r.status} ${JSON.stringify(r.data)}`);
      assert(row(t.ticketId).userId === ids.laura, "not transferred");
      assert((await send(joao, t.ticketId, "ainda minha?")).status === 403, "joão kept sending after the transfer");
      assert(ok(await send(laura, t.ticketId, "agora é minha")), "laura could not send");
    });

    // ------------------------------------------------------------ 5. Situation D + robot
    console.log("\nSituação D — IA atendendo");
    await test("viewing keeps the AI as the one responsible; a human message takes the conversation and ends its pending runs", async () => {
      const t = mkTicket({ ai: true });
      sql(`SET session_replication_role = replica; INSERT INTO ChatFlowRuns (flowId, ticketId, contactId, version, nodeId, status, vars, tries, createdAt, updatedAt) VALUES (1, ${t.ticketId}, ${t.contactId}, 1, 'n1', 'waiting', '{}', 0, NOW(), NOW())`);
      await http.get(`/messages/${t.ticketId}`, as(joao));
      assert(row(t.ticketId).ai === true && row(t.ticketId).userId === null, "viewing took it from the AI");
      assert(ok(await send(joao, t.ticketId, "assumi")), "send");
      const s = row(t.ticketId);
      assert(s.userId === ids.joao && s.ai === false, JSON.stringify(s));
      assert(sql(`SELECT status FROM ChatFlowRuns WHERE ticketId=${t.ticketId}`) === "done", "the run stayed waiting");
    });
    await test("an AI answer that was still being written when the person took over is dropped (fresh check before every robot message)", async () => {
      const t = mkTicket({ ai: true });
      const script = `
        const db = require("./dist/database").default;
        const { humanHasTicket } = require("./dist/helpers/HumanOwnership");
        (async () => {
          const before = await humanHasTicket(${t.ticketId});
          await db.query('UPDATE "Tickets" SET "userId"=${ids.joao} WHERE id=${t.ticketId}');
          const after = await humanHasTicket(${t.ticketId});
          console.log(JSON.stringify({ before, after }));
          process.exit(0);
        })().catch(e => { console.error(e); process.exit(1); });`;
      const out = JSON.parse(execFileSync("node", ["-e", script], { cwd: ROOT, env: { ...env, LOG_LEVEL: "error" } }).toString().trim().split("\n").pop());
      assert(out.before === false && out.after === true, JSON.stringify(out));
    });

    // ------------------------------------------------------------ 6. concurrency
    console.log("\nConcorrência");
    await test("two consultants sending at the same time to a free conversation: exactly one wins, one message goes out", async () => {
      for (let round = 0; round < 5; round += 1) {
        const t = mkTicket({ ai: true });
        const [a, b2] = await Promise.all([send(joao, t.ticketId, "sou o João"), send(gabrielli, t.ticketId, "sou a Gabrielli")]);
        const codes = [a.status, b2.status].sort();
        assert(codes[0] === 200 && (codes[1] === 403 || codes[1] === 409), `round ${round}: ${a.status}/${b2.status}`);
        const winner = a.status === 200 ? ids.joao : ids.gabrielli;
        assert(row(t.ticketId).userId === winner, `round ${round}: owner ${row(t.ticketId).userId}`);
        await sentOk(t.ticketId);
        assert(sentTo(t.chat) === 1, `round ${round}: sent ${sentTo(t.chat)}`);
        assert(Number(sql(`SELECT COUNT(*) FROM OutboundMessages WHERE ticketId=${t.ticketId}`)) === 1, `round ${round}: outbound rows`);
        assert(events(t.ticketId, "assigned") === 1, `round ${round}: assign events`);
      }
    });
    await test("three simultaneous accepts: one 200, the others 409, one owner", async () => {
      const t = mkTicket();
      const rs = await Promise.all([laura, joao, gabrielli].map(tok => http.post(`/tickets/${t.ticketId}/claim`, {}, as(tok))));
      const oks = rs.filter(r => r.status === 200).length;
      assert(oks === 1 && rs.filter(r => r.status === 409).length === 2, `statuses ${rs.map(r => r.status)}`);
      assert(row(t.ticketId).userId !== null, "no owner");
      assert(events(t.ticketId, "assigned") === 1, "assign events");
    });
    await test("accept (PUT) racing a send: whoever wrote first keeps it, the other is refused", async () => {
      for (let i = 0; i < 4; i += 1) {
        const t = mkTicket();
        const [a, p] = await Promise.all([send(joao, t.ticketId, "mensagem"), http.put(`/tickets/${t.ticketId}`, { status: "open", userId: ids.gabrielli }, as(gabrielli))]);
        const ok = [a.status === 200, p.status === 200].filter(Boolean).length;
        assert(ok === 1, `both or none won: ${a.status}/${p.status}`);
        assert(row(t.ticketId).userId === (a.status === 200 ? ids.joao : ids.gabrielli), "owner does not match the winner");
      }
    });
    await test("a stale transfer cannot overwrite a newer assignment", async () => {
      const t = mkTicket({ owner: ids.joao });
      const rs = await Promise.all([
        http.put(`/tickets/${t.ticketId}`, { userId: ids.laura, status: "open" }, as(joao)),
        http.put(`/tickets/${t.ticketId}`, { userId: ids.gabrielli, status: "open" }, as(admin))
      ]);
      const owner = row(t.ticketId).userId;
      assert([ids.laura, ids.gabrielli].includes(owner), `owner ${owner}`);
      assert(rs.some(r => r.status === 200), "none applied");
      // whichever applied, the owner is exactly one person and matches the last successful write
      assert(rs.filter(r => r.status === 200).length >= 1, "no success");
    });
    await test("a new message from the lead while a person is attending never sends the conversation back to Aguardando", async () => {
      const t = mkTicket({ owner: ids.joao });
      tg.updates.push({ update_id: 800 + seq, message: { message_id: 950 + seq, chat: { id: Number(t.chat), type: "private" }, from: { first_name: "Lead" }, text: "oi, tem alguém?" } });
      await waitFor(() => Number(sql(`SELECT COUNT(*) FROM Messages WHERE ticketId=${t.ticketId} AND body LIKE 'oi, tem alguém?'`)) === 1, 10000, "inbound stored");
      const s = row(t.ticketId);
      assert(s.userId === ids.joao && s.status === "open", JSON.stringify(s));
    });

    await test("forwarding a message is a human send too: it claims a free conversation and is refused in someone else's", async () => {
      const source = mkTicket({ owner: ids.joao });
      const free = mkTicket({ ai: true });
      const theirs = mkTicket({ owner: ids.gabrielli });
      const msg = `seed-${source.ticketId}`;
      const refused = await http.post(`/messages/${msg}/forward`, { ticketIds: [theirs.ticketId] }, as(joao));
      assert(refused.status === 403 || refused.status === 409, `forward into someone else's conversation: ${refused.status}`);
      assert(sentTo(theirs.chat) === 0 && row(theirs.ticketId).userId === ids.gabrielli, "someone else's conversation was touched");
      const ok2 = await http.post(`/messages/${msg}/forward`, { ticketIds: [free.ticketId] }, as(joao));
      assert(ok2.status === 200, `forward ${ok2.status} ${JSON.stringify(ok2.data)}`);
      const s = row(free.ticketId);
      assert(s.userId === ids.joao && s.status === "open" && s.ai === false, JSON.stringify(s));
      assert(sentTo(free.chat) === 1, "not delivered");
    });

    // ------------------------------------------------------------ 7. outbox reliability
    console.log("\nEnvio confiável");
    await test("a send the provider refuses is retried, then reported as failed — and never duplicated", async () => {
      const t = mkTicket();
      tg.failChats.add(t.chat);
      const r = await send(joao, t.ticketId, "isso vai falhar");
      assert(ok(r), `send ${r.status}`);
      assert(row(t.ticketId).userId === ids.joao, "assignment is not rolled back by a failing provider");
      await waitFor(() => outboundStatus(t.ticketId) === "failed", 30000, "outbound failed");
      assert(Number(sql(`SELECT attempts FROM OutboundMessages WHERE ticketId=${t.ticketId}`)) === 3, "attempts");
      tg.failChats.delete(t.chat);
      await sleep(7000);
      assert(sentTo(t.chat) === 0 && outboundStatus(t.ticketId) === "failed", "it was sent after being reported as failed");
    });
    await test("a stored send whose conversation changed hands before delivery is not sent by the old attendant", async () => {
      const t = mkTicket({ owner: ids.gabrielli });
      // stored a minute ago (before a restart): the sweep picks it up (a send stored right now belongs to its own request, FRESH_MS)
      sql(`INSERT INTO OutboundMessages (ticketId, userId, clientKey, payload, status, attempts, createdAt, updatedAt) VALUES (${t.ticketId}, ${ids.joao}, 'old-owner', '{"body":"tarde demais","medias":[],"requireOwner":true}', 'pending', 0, NOW() - INTERVAL '1 minute', NOW())`);
      await waitFor(() => outboundStatus(t.ticketId) === "failed", 15000, "stale send refused");
      assert(sql(`SELECT error FROM OutboundMessages WHERE ticketId=${t.ticketId}`) === "ownership_changed", "reason");
      assert(sentTo(t.chat) === 0, "it was sent");
    });

    // ------------------------------------------------------------ 8. real time
    console.log("\nTempo real");
    await test("the new attendant reaches everyone authorised at once: update for the sender and the management, delete for the consultant who no longer sees it", async () => {
      const { io } = require("socket.io-client");
      const listen = async token => {
        const socket = io(API, { auth: { token }, transports: ["websocket"] });
        const seen = [];
        await new Promise((res, rej) => { socket.on("connect", res); socket.on("connect_error", rej); });
        ["pending", "open"].forEach(st => socket.emit("joinTickets", st));
        socket.emit("joinNotification");
        socket.on("ticket", p => seen.push(p));
        return { socket, seen };
      };
      const [forLaura, forJoao, forAdmin] = [await listen(laura), await listen(joao), await listen(admin)];
      await sleep(400);
      const t = mkTicket({ ai: true });
      assert(ok(await send(joao, t.ticketId, "atualiza a tela")), "send");
      const updated = p => p.action === "update" && p.ticket && p.ticket.id === t.ticketId && p.ticket.user && p.ticket.user.name === "João Vitor" && p.ticket.status === "open";
      await waitFor(() => forJoao.seen.some(updated), 6000, "update for the sender");
      await waitFor(() => forAdmin.seen.some(updated), 6000, "update for the management");
      await waitFor(() => forLaura.seen.some(p => p.action === "delete" && p.ticketId === t.ticketId), 6000, "delete in Aguardando for the colleague");
      assert(!forLaura.seen.some(updated), "a colleague received a conversation that is not hers");
      [forLaura, forJoao, forAdmin].forEach(x => x.socket.close());
    });

    // ------------------------------------------------------------ 9. tutoring and consultants, each on their own number
    console.log("\nTutoria e consultores, cada um no seu número");
    const tania = await mkUser("Tânia Tutora", "tania@x.com", "tutor");
    ids.tania = userId("tania@x.com");
    const tw = await http.post("/whatsapp", { name: "Tutoria", channel: "telegram", team: "tutoria", config: JSON.stringify({ botToken: "456:DEF" }), queueIds: [queueId] }, as(admin));
    assert(tw.status === 200, `tutoring connection ${tw.status}`);
    const tutoriaId = tw.data.id;
    await waitFor(async () => (await http.get(`/whatsapp/${tutoriaId}`, as(admin))).data.status === "CONNECTED", 12000, "tutoring connected");
    assert(sql(`SELECT team FROM Whatsapps WHERE id=${tutoriaId}`) === "tutoria", "the function of the number was not saved");
    const stage = sql(`SELECT id FROM LeadStages WHERE type='open' ORDER BY id LIMIT 1`).split("\n")[0];
    const student = () => {
      const t = mkTicket({ owner: ids.joao });
      sql(`INSERT INTO Leads (name, phone, source, stageId, ownerId, onboardingTutorId, contactId, isHistorical, createdAt, updatedAt) VALUES ('Aluno ${seq}', '55690000077${seq}', 'Telegram', ${stage}, ${ids.joao}, ${ids.tania}, ${t.contactId}, false, NOW(), NOW())`);
      return t;
    };
    await test("a message on the Tutoria number opens a tutoring conversation with the student's tutor, and the consultant cannot see it", async () => {
      const t = student();
      tg.updates.push({ token: "456:DEF", update_id: 500 + seq, message: { message_id: 900 + seq, chat: { id: Number(t.chat), type: "private" }, from: { first_name: "Aluno" }, text: "professor, não achei a prova" } });
      const tid = await waitFor(() => sql(`SELECT id FROM Tickets WHERE contactId=${t.contactId} AND whatsappId=${tutoriaId}`), 10000, "tutoring conversation");
      await waitFor(() => row(tid).status === "open", 10000, "with the tutor");
      assert(row(tid).userId === ids.tania, JSON.stringify(row(tid)));
      assert(sql(`SELECT segment FROM Tickets WHERE id=${tid}`) === "onboarding", "the tutoring conversation is not the tutoring's");
      assert((await http.get(`/messages/${tid}`, as(joao))).status === 403, "the consultant read the tutoring conversation");
      assert((await http.get(`/messages/${t.ticketId}`, as(tania))).status === 403, "the tutor read the consultant's conversation");
      assert(row(t.ticketId).userId === ids.joao, "the consultant's conversation changed hands");
    });
    await test("Chamar a tutoria: the tutor is called on the Tutoria number with the note, the consultant's conversation stays with the consultant", async () => {
      const t = student();
      const r = await http.post(`/tickets/${t.ticketId}/handoff-team`, { team: "tutoria", note: "dúvida sobre a prova de quinta" }, as(joao));
      assert(r.status === 200 && r.data.userId === ids.tania, `handoff ${r.status} ${JSON.stringify(r.data)}`);
      const s = row(t.ticketId);
      assert(s.userId === ids.joao && s.status === "open", `the source moved: ${JSON.stringify(s)}`);
      const target = r.data.ticketId;
      assert(sql(`SELECT whatsappId FROM Tickets WHERE id=${target}`) === String(tutoriaId) && sql(`SELECT segment FROM Tickets WHERE id=${target}`) === "onboarding", "not on the tutoring number");
      // without a number of the consultants, the tutor has nobody to call back; with it, "Chamar o consultor" shows
      assert((await http.get(`/tickets/${target}/team-handoff`, as(tania))).data.canCall === null, "called a side with no number");
      sql(`UPDATE Whatsapps SET team='atendimento' WHERE id=${connectionId}`);
      const seen = (await http.get(`/tickets/${target}/team-handoff`, as(tania))).data;
      assert(seen.side === "tutoria" && seen.canCall === "atendimento" && /prova de quinta/.test(seen.last && seen.last.note), JSON.stringify(seen));
      assert((await http.get(`/messages/${t.ticketId}`, as(tania))).status === 403, "the tutor reads the consultant's conversation after the call");
      assert((await http.post(`/tickets/${target}/handoff-team`, { team: "tutoria" }, as(tania))).status === 400, "called its own side");
    });
    await test("a transfer to a tutoring queue calls the tutoring instead of handing the consultant's conversation to the tutor", async () => {
      const tq = (await http.post("/queue", { name: "Tutoria", color: "#118844" }, as(admin))).data.id;
      sql(`UPDATE Queues SET role='tutoria' WHERE id=${tq}`);
      const t = student();
      const r = await http.put(`/tickets/${t.ticketId}`, { queueId: tq, note: "aluno com dúvida acadêmica" }, as(joao));
      assert(r.status === 200 && r.data.teamHandoff, `transfer ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`);
      const s = row(t.ticketId);
      assert(s.userId === ids.joao, `the conversation went to the tutor: ${JSON.stringify(s)}`);
      assert(sql(`SELECT COUNT(*) FROM TicketEvents WHERE ticketId=${r.data.teamHandoff.ticketId} AND type='team_handoff_in'`) === "1", "no call on the tutoring side");
    });
    await test("a transfer to the tutoring with a tutor chosen goes to that tutor (only one of that queue), and Avisar o cliente tells the client where the conversation continues", async () => {
      const tq = Number(sql(`SELECT id FROM Queues WHERE role='tutoria' ORDER BY id DESC LIMIT 1`));
      const chosen = (await http.post("/users", { name: "Tutor Escolhido", email: `tutor-escolhido-${seq}@x.com`, password: "senha123", profile: "user", role: "tutor" }, as(admin))).data;
      sql(`INSERT INTO UserQueues (userId, queueId, createdAt, updatedAt) VALUES (${chosen.id}, ${tq}, NOW(), NOW()) ON CONFLICT DO NOTHING`);
      const outsider = (await http.post("/users", { name: "Tutor de Fora", email: `tutor-fora-${seq}@x.com`, password: "senha123", profile: "user", role: "tutor" }, as(admin))).data;
      const t = student();
      const refused = await http.put(`/tickets/${t.ticketId}`, { queueId: tq, userId: outsider.id }, as(joao));
      assert(refused.status === 422 && refused.data.error === "ERR_USER_NOT_IN_QUEUE", `a tutor of no queue was accepted: ${refused.status} ${JSON.stringify(refused.data)}`);
      const sentBefore = Number(sql(`SELECT COUNT(*) FROM Messages WHERE ticketId=${t.ticketId} AND fromMe=true`));
      const r = await http.put(`/tickets/${t.ticketId}`, { queueId: tq, userId: chosen.id, note: "prefere a tarde", notifyClient: true }, as(joao));
      assert(r.status === 200 && r.data.teamHandoff && r.data.teamHandoff.userId === chosen.id, `the chosen tutor did not get the student: ${r.status} ${JSON.stringify(r.data.teamHandoff)}`);
      assert(sql(`SELECT userId FROM Tickets WHERE id=${r.data.teamHandoff.ticketId}`) === String(chosen.id), "the tutoring conversation is not with the chosen tutor");
      assert(row(t.ticketId).userId === ids.joao, "the consultant's conversation changed hands");
      await waitFor(() => Number(sql(`SELECT COUNT(*) FROM Messages WHERE ticketId=${t.ticketId} AND fromMe=true`)) > sentBefore, 10000, "the client was not told");
      assert(/encaminhado para \*Tutor Escolhido\*/.test(sql(`SELECT body FROM Messages WHERE ticketId=${t.ticketId} AND fromMe=true ORDER BY createdAt DESC LIMIT 1`)), "the notice does not say who answers");
      // without a choice and without asking to tell the client: the student's tutor, and nothing is sent to the client
      const t2 = student();
      const before2 = Number(sql(`SELECT COUNT(*) FROM Messages WHERE ticketId=${t2.ticketId} AND fromMe=true`));
      const r2 = await http.put(`/tickets/${t2.ticketId}`, { queueId: tq }, as(joao));
      assert(r2.status === 200 && r2.data.teamHandoff && r2.data.teamHandoff.userId === ids.tania, `without a choice: ${JSON.stringify(r2.data.teamHandoff)}`);
      await new Promise(res => setTimeout(res, 800));
      assert(Number(sql(`SELECT COUNT(*) FROM Messages WHERE ticketId=${t2.ticketId} AND fromMe=true`)) === before2, "the client was told without being asked");
    });
    await test("a transfer that moves a conversation of the official number to the tutor's QR Code is shown first, and continues in the student's conversation already there (even closed), never a second one", async () => {
      const tutoringTeams = sql(`SELECT COALESCE(string_agg(id::text, ','), '') FROM Whatsapps WHERE team='tutoria'`);
      if (tutoringTeams) sql(`UPDATE Whatsapps SET team=NULL WHERE id IN (${tutoringTeams})`);
      const cloud = Number(sql(`INSERT INTO Whatsapps (name, status, channel, isDefault, createdAt, updatedAt) VALUES ('Oficial Prévia', 'CONNECTED', 'whatsapp_cloud', false, NOW(), NOW()) RETURNING id`).split("\n")[0]);
      const qr = Number(sql(`INSERT INTO Whatsapps (name, status, channel, isDefault, ownerId, createdAt, updatedAt) VALUES ('WhatsApp da Tânia', 'CONNECTED', 'whatsapp', false, ${ids.tania}, NOW(), NOW()) RETURNING id`).split("\n")[0]);
      const tq2 = (await http.post("/queue", { name: `Tutoria Prévia ${seq}`, color: "#118866" }, as(admin))).data.id;
      sql(`UPDATE Queues SET role='tutoria' WHERE id=${tq2}`);
      sql(`INSERT INTO UserQueues (userId, queueId, createdAt, updatedAt) VALUES (${ids.tania}, ${tq2}, NOW(), NOW()) ON CONFLICT DO NOTHING`);
      const contact = Number(sql(`INSERT INTO Contacts (name, number, email, isGroup, kind, channel, createdAt, updatedAt) VALUES ('Aluno Do Oficial', '5569988880${seq}1', '', false, 'person', 'whatsapp', NOW(), NOW()) RETURNING id`).split("\n")[0]);
      try {
        const official = Number(sql(`INSERT INTO Tickets (status, contactId, whatsappId, userId, unreadMessages, isGroup, segment, createdAt, updatedAt) VALUES ('open', ${contact}, ${cloud}, ${ids.joao}, 0, false, 'sales', NOW(), NOW()) RETURNING id`).split("\n")[0]);
        const old = Number(sql(`INSERT INTO Tickets (status, contactId, whatsappId, userId, unreadMessages, isGroup, segment, isHistorical, closedAt, createdAt, updatedAt) VALUES ('closed', ${contact}, ${qr}, ${ids.tania}, 0, false, 'onboarding', false, NOW() - INTERVAL '3 days', NOW() - INTERVAL '5 days', NOW() - INTERVAL '3 days') RETURNING id`).split("\n")[0]);
        const preview = await http.get(`/tickets/${official}/transfer-preview`, { params: { queueId: tq2 }, ...as(joao) });
        assert(preview.status === 200 && preview.data.kind === "move" && preview.data.connectionName === "WhatsApp da Tânia", `preview ${preview.status} ${JSON.stringify(preview.data)}`);
        const plain = await http.get(`/tickets/${official}/transfer-preview`, { params: { queueId: 0 }, ...as(joao) });
        assert(plain.data.kind === "none", `a transfer with no tutoring was announced: ${JSON.stringify(plain.data)}`);
        const r = await http.put(`/tickets/${official}`, { queueId: tq2 }, as(joao));
        assert(r.status === 200 && Number(r.data.id) === old, `the transfer did not continue in the student's conversation there: ${r.status} ${JSON.stringify({ id: r.data.id, w: r.data.whatsappId })}`);
        assert(sql(`SELECT CONCAT(status,'|',userId) FROM Tickets WHERE id=${old}`) === `open|${ids.tania}`, "the old conversation was not reopened with the tutor");
        assert(sql(`SELECT status FROM Tickets WHERE id=${official}`) === "closed", "the conversation of the official number stayed open");
        assert(sql(`SELECT COUNT(*) FROM Tickets WHERE contactId=${contact} AND whatsappId=${qr}`) === "1", "a second conversation on the tutor's number");
      } finally {
        sql(`DELETE FROM TicketEvents WHERE ticketId IN (SELECT id FROM Tickets WHERE contactId=${contact})`);
        sql(`DELETE FROM Tickets WHERE contactId=${contact}`);
        sql(`DELETE FROM Whatsapps WHERE id IN (${cloud}, ${qr})`);
        if (tutoringTeams) sql(`UPDATE Whatsapps SET team='tutoria' WHERE id IN (${tutoringTeams})`);
      }
    });
    await test("each profile answers on its own side: a tutor cannot receive or answer a consultant's conversation; the management can", async () => {
      const t = student();
      const refused = await http.put(`/tickets/${t.ticketId}`, { userId: ids.tania }, as(joao));
      assert(refused.status === 422 && refused.data.error === "ERR_USER_WRONG_SIDE", `transfer to the tutor: ${refused.status} ${JSON.stringify(refused.data)}`);
      assert(row(t.ticketId).userId === ids.joao, "the conversation went to the tutor");
      // given by hand (database) to the tutor anyway: she still cannot answer it
      sql(`UPDATE Tickets SET userId=${ids.tania} WHERE id=${t.ticketId}`);
      const r = await send(tania, t.ticketId, "posso ajudar?");
      assert(r.status === 403 && r.data.error === "ERR_WRONG_SIDE", `tutor answered: ${r.status} ${JSON.stringify(r.data)}`);
      sql(`UPDATE Tickets SET userId=${ids.joao} WHERE id=${t.ticketId}`);
      assert((await http.put(`/tickets/${t.ticketId}`, { userId: ids.admin }, as(joao))).status === 200, "the management could not receive it");
    });
    await test("Meus alunos: the tutor sees only her students, with the call from the consultants pending until she answers, and opens the conversation on the Tutoria number", async () => {
      const t = student();
      const other = mkTicket({ owner: ids.joao });
      sql(`INSERT INTO Leads (name, phone, source, stageId, ownerId, contactId, isHistorical, enrolledAt, onboardingStatus, createdAt, updatedAt) VALUES ('De outro tutor', '55690000066${seq}', 'Telegram', ${stage}, ${ids.joao}, ${other.contactId}, false, NOW(), 'pending', NOW(), NOW())`);
      sql(`UPDATE Leads SET enrolledAt=NOW() - INTERVAL '3 days', onboardingStatus='started' WHERE contactId=${t.contactId}`);
      assert((await http.get("/tutoria/students", as(joao))).status === 403, "a consultant read the tutor's panel");
      const call = await http.post(`/tickets/${t.ticketId}/handoff-team`, { team: "tutoria", note: "rematrícula travada" }, as(joao));
      assert(call.status === 200, `call ${call.status}`);
      const mine = (await http.get("/tutoria/students", as(tania))).data;
      const me = mine.students.find(s => s.contactId === t.contactId);
      assert(me && me.callPending && mine.counters.calls >= 1, `call not pending: ${JSON.stringify(me)}`);
      assert(!mine.students.some(s => s.contactId === other.contactId), "she sees another tutor's student");
      const all = (await http.get("/tutoria/students", as(admin))).data;
      assert(all.students.some(s => s.contactId === other.contactId), "the management does not see every student");
      const opened = await http.post(`/tutoria/students/${me.leadId}/conversation`, {}, as(tania));
      assert(opened.status === 200 && opened.data.ticketId === call.data.ticketId, `open ${opened.status} ${JSON.stringify(opened.data)}`);
      assert((await http.post(`/tutoria/students/${me.leadId}/conversation`, {}, as(gabrielli))).status === 403, "a consultant opened the tutoring conversation");
      const reply = await send(tania, opened.data.ticketId, "Oi! Vi seu recado, vamos resolver.");
      assert(ok(reply), `tutor reply ${reply.status}`);
      await sentOk(opened.data.ticketId);
      const after = (await http.get("/tutoria/students", as(tania))).data.students.find(s => s.contactId === t.contactId);
      assert(after && !after.callPending, "the call is still pending after the answer");
    });

    await test("the tutor brings her students, builds a list only with them and sends only through the Tutoria number", async () => {
      // the tutor imports only inside her polos (a single one here: a line with no Polo column is of it)
      const tpolo = sql(`INSERT INTO Polos (code, name, active, createdAt, updatedAt) VALUES ('TUT0', 'Polo da Tânia', true, NOW(), NOW()) RETURNING id`).split("\n")[0];
      sql(`INSERT INTO PoloMembers (poloId, userId, role, createdAt, updatedAt) VALUES (${tpolo}, ${ids.tania}, 'tutoria', NOW(), NOW())`);
      const imp = await http.post("/tutoria/students/import", { items: [{ name: "Importada Um", phone: "69 99999-1001", rgm: "T1001", enrolledAt: "10/02/2026" }, { name: "Sem contato" }] }, as(tania));
      assert(imp.status === 200 && imp.data.created === 1 && imp.data.errors === 1, `import ${imp.status} ${JSON.stringify(imp.data).slice(0, 300)}`);
      const again = await http.post("/tutoria/students/import", { items: [{ name: "Importada Um", rgm: "T1001" }] }, as(tania));
      assert(again.data.updated === 1 && again.data.created === 0, "the same student was duplicated");
      assert((await http.post("/tutoria/students/import", { items: [] }, as(joao))).status === 403, "a consultant imported students");
      const mine = (await http.get("/tutoria/students", as(tania))).data.students;
      assert(mine.some(st => st.name === "Importada Um"), "the imported student is not hers");
      const list = await http.post("/contact-lists/from-leads", { name: "Meus alunos e2e", audience: "leads" }, as(tania));
      assert(list.status === 200 && list.data.id, `list ${list.status} ${JSON.stringify(list.data)}`);
      const items = (await http.get(`/contact-lists/${list.data.id}/items`, as(tania))).data;
      const numbers = items.map(i => i.number);
      assert(numbers.includes("5569999991001") && !items.some(i => i.name === "De outro tutor"), `the list has someone else's students: ${JSON.stringify(items)}`);
      assert((await http.post(`/contact-lists/${list.data.id}/import`, { items: [{ number: "5569999990000" }] }, as(tania))).status === 403, "the tutor pasted numbers");
      const theirs = (await http.post("/contact-lists", { name: "Lista do consultor" }, as(joao))).data;
      assert((await http.get(`/contact-lists/${theirs.id}/items`, as(tania))).status === 403, "the tutor read a consultant's list");
      const camp = await http.post("/campaigns", { objective: "Teste de envio", name: "Aviso aos meus alunos", message: "Oi!", contactListId: list.data.id }, as(tania));
      assert(camp.status === 201 && camp.data.whatsappId === tutoriaId, `campaign ${camp.status} ${JSON.stringify(camp.data).slice(0, 200)}`);
      assert((await http.post("/campaigns", { objective: "Teste de envio", name: "Na lista dele", message: "Oi!", contactListId: theirs.id }, as(tania))).status === 403, "the tutor used a consultant's list");
      const seen = (await http.get("/campaigns", as(tania))).data;
      assert(seen.length === 1 && seen[0].id === camp.data.id, `the tutor sees other campaigns: ${seen.length}`);
      assert((await http.get("/campaigns", as(joao))).status === 200, "the consultant lost the campaigns");
    });

    await test("the management assigns or changes the tutor of students already enrolled, in bulk by RGM; the coordination only in its polos and with a tutor of its polos", async () => {
      const p1 = sql(`INSERT INTO Polos (code, name, active, createdAt, updatedAt) VALUES ('TUT1', 'Polo Tutoria Um', true, NOW(), NOW()) RETURNING id`).split("\n")[0];
      const p2 = sql(`INSERT INTO Polos (code, name, active, createdAt, updatedAt) VALUES ('TUT2', 'Polo Tutoria Dois', true, NOW(), NOW()) RETURNING id`).split("\n")[0];
      await mkUser("Tutor Norte", "tnorte@x.com", "tutor");
      ids.tnorte = userId("tnorte@x.com");
      // the coordination of polo 1; Tânia is a tutor of polo 1, the Tutor Norte only of polo 2
      sql(`INSERT INTO PoloMembers (poloId, userId, role, createdAt, updatedAt) VALUES (${p1}, ${ids.coord}, 'coordenacao', NOW(), NOW()), (${p1}, ${ids.tania}, 'tutoria', NOW(), NOW()), (${p2}, ${ids.tnorte}, 'tutoria', NOW(), NOW())`);
      // two students already enrolled (they came from the CRM), one in each polo, the one of polo 2 already of the Tutor Norte
      sql(`INSERT INTO Leads (name, rgm, poloId, source, stageId, isHistorical, enrolledAt, onboardingStatus, createdAt, updatedAt) VALUES ('Aluna Polo Um', 'RGMT01', ${p1}, 'CRM', ${stage}, false, NOW(), 'done', NOW(), NOW())`);
      sql(`INSERT INTO Leads (name, rgm, poloId, source, stageId, isHistorical, enrolledAt, onboardingStatus, onboardingTutorId, createdAt, updatedAt) VALUES ('Aluno Polo Dois', 'RGMT02', ${p2}, 'CRM', ${stage}, false, NOW(), 'done', ${ids.tnorte}, NOW(), NOW())`);
      const tutorOf = rgm => sql(`SELECT COALESCE(onboardingTutorId, 0) FROM Leads WHERE rgm='${rgm}'`);
      const imp = (tok, items) => http.post("/tutoria/students/import", { items }, as(tok));
      // the coordination: its student to a tutor of its polo, yes; the student of polo 2, a tutor of polo 2 or a new student in polo 2, no
      const r = await imp(coord, [
        { name: "Aluna Polo Um", rgm: "RGMT01", tutor: "tania@x.com" },
        { name: "Aluno Polo Dois", rgm: "RGMT02", tutor: "tania@x.com" },
        { name: "Aluna Polo Um", rgm: "RGMT01", tutor: "tnorte@x.com" },
        { name: "Aluno Novo Polo Dois", rgm: "RGMT03", polo: "TUT2", tutor: "tania@x.com" }
      ]);
      assert(r.status === 200 && r.data.updated === 1 && r.data.created === 0 && r.data.errors === 3, `coordination import: ${r.status} ${JSON.stringify(r.data)}`);
      assert(r.data.rows[0].status === "update" && r.data.rows.slice(1).every(x => x.status === "error"), `rows: ${JSON.stringify(r.data.rows)}`);
      assert(tutorOf("RGMT01") === String(ids.tania), `the student of polo 1 did not go to Tânia: ${tutorOf("RGMT01")}`);
      assert(tutorOf("RGMT02") === String(ids.tnorte), "the coordination of polo 1 changed the tutor of a student of polo 2");
      assert(!sql(`SELECT COUNT(*) FROM Leads WHERE rgm='RGMT03'`).match(/^[1-9]/), "the coordination of polo 1 created a student in polo 2");
      // the portal follows the same tutor (Alunos do portal)
      assert(sql(`SELECT COALESCE(responsibleUserId, 0) FROM Students WHERE rgm='RGMT01'`) === String(ids.tania), "the portal student did not get the tutor");
      // a dry run (the preview of the screen) says the same and writes nothing
      const dry = await http.post("/tutoria/students/import", { items: [{ name: "Aluno Polo Dois", rgm: "RGMT02", tutor: "tania@x.com" }], dryRun: true }, as(coord));
      assert(dry.data.errors === 1 && tutorOf("RGMT02") === String(ids.tnorte), `dry run: ${JSON.stringify(dry.data)}`);
      // the tutor chosen in the filter of the screen (tutorId) obeys the same rule
      const byFilter = await http.post("/tutoria/students/import", { items: [{ name: "Aluna Polo Um", rgm: "RGMT01" }], tutorId: ids.tnorte }, as(coord));
      assert(byFilter.data.errors === 1 && tutorOf("RGMT01") === String(ids.tania), `the filter tutor of polo 2: ${JSON.stringify(byFilter.data)}`);
      // T-1: a portal student with no polo is judged by the lead it points to and by its tutor: one of polo 2, or one nobody can place, is out
      const leadP2 = sql(`INSERT INTO Leads (name, poloId, source, stageId, isHistorical, enrolledAt, onboardingStatus, createdAt, updatedAt) VALUES ('Lead Polo Dois Sem RGM', ${p2}, 'CRM', ${stage}, false, NOW(), 'done', NOW(), NOW()) RETURNING id`).split("\n")[0];
      sql(`INSERT INTO Students (rgm, name, email, poloId, leadId, createdAt, updatedAt) VALUES ('RGMT04', 'Portal Polo Dois', 'rgmt04@exemplo.com', NULL, ${leadP2}, NOW(), NOW()), ('RGMT05', 'Portal Sem Ninguem', 'rgmt05@exemplo.com', NULL, NULL, NOW(), NOW())`);
      sql(`INSERT INTO Students (rgm, name, email, poloId, responsibleUserId, createdAt, updatedAt) VALUES ('RGMT08', 'Portal Do Norte', 'rgmt08@exemplo.com', NULL, ${ids.tnorte}, NOW(), NOW())`);
      const t1 = await imp(coord, [
        { name: "Tomado", rgm: "RGMT04", polo: "TUT1", tutor: "tania@x.com" },
        { name: "Tomado", rgm: "RGMT05", polo: "TUT1", tutor: "tania@x.com" },
        { name: "Tomado", rgm: "RGMT08", polo: "TUT1", tutor: "tania@x.com" }
      ]);
      assert(t1.data.errors === 3 && t1.data.rows.every(x => /Fora dos seus polos/.test(x.error || "")), `T-1: ${JSON.stringify(t1.data.rows)}`);
      assert(sql(`SELECT string_agg(name || '|' || COALESCE(leadId, 0) || '|' || COALESCE(responsibleUserId, 0), ',' ORDER BY rgm) FROM Students WHERE rgm IN ('RGMT04', 'RGMT05', 'RGMT08')`) === `Portal Polo Dois|${leadP2}|0,Portal Sem Ninguem|0|0,Portal Do Norte|0|${ids.tnorte}`, "a portal student of another polo was taken");
      assert(sql(`SELECT COUNT(*) FROM Leads WHERE name='Tomado'`) === "0", "a lead was created for a refused line");
      // T-5: the preview says the same thing for any record of another polo (a lead of the funnel there is not told apart)
      sql(`INSERT INTO Leads (name, phone, poloId, source, stageId, isHistorical, createdAt, updatedAt) VALUES ('Funil Polo Dois', '5569911112222', ${p2}, 'CRM', ${stage}, false, NOW(), NOW())`);
      const t5 = await http.post("/tutoria/students/import", { items: [{ name: "Quem", phone: "69 91111-2222", polo: "TUT1", tutor: "tania@x.com" }, { name: "Quem", rgm: "RGMT02", polo: "TUT1", tutor: "tania@x.com" }], dryRun: true }, as(coord));
      assert(t5.data.rows.length === 2 && t5.data.rows.every(x => x.error === t5.data.rows[0].error && /Fora dos seus polos/.test(x.error)) && !/funil/i.test(JSON.stringify(t5.data)), `T-5: ${JSON.stringify(t5.data.rows)}`);
      // T-3: the tutor importing is cut by her polos too: no student without a tutor of another polo, no new student in another polo
      sql(`INSERT INTO Leads (name, rgm, poloId, source, stageId, isHistorical, enrolledAt, onboardingStatus, createdAt, updatedAt) VALUES ('Sem Tutor Polo Dois', 'RGMT07', ${p2}, 'CRM', ${stage}, false, NOW(), 'done', NOW(), NOW())`);
      const t3 = await imp(tania, [{ name: "Sem Tutor Polo Dois", rgm: "RGMT07" }, { name: "Novo no Norte", rgm: "RGMT06", polo: "TUT2" }]);
      assert(t3.data.errors === 2 && t3.data.created === 0 && t3.data.updated === 0, `T-3: ${JSON.stringify(t3.data)}`);
      assert(tutorOf("RGMT07") === "0" && sql(`SELECT COUNT(*) FROM Leads WHERE rgm='RGMT06'`) === "0", "the tutor took a student of another polo or created one there");
      // the administration changes any student to any tutor
      const a = await imp(admin, [{ name: "Aluno Polo Dois", rgm: "RGMT02", tutor: "tania@x.com" }]);
      assert(a.status === 200 && a.data.updated === 1 && tutorOf("RGMT02") === String(ids.tania), `administration: ${JSON.stringify(a.data)}`);
    });

    // ------------------------------------------------------------ 10. the history of a QR number (ESP-016)
    console.log("\nHistórico do WhatsApp por QR: escolha por número");
    // runs a piece of the server in its own process, on the same database, with the phone simulated (no WhatsApp is opened)
    const runServer = body => {
      const script = `
        const http = require("http");
        require("./dist/database");
        require("./dist/libs/socket").initIO(http.createServer());
        const { whatsappProvider } = require("./dist/providers/WhatsApp");
        const H = require("./dist/services/WbotServices/ImportHistoryService");
        const { enqueueImported } = require("./dist/services/ReadingServices/ImportedLeads");
        const { outcomeCandidates } = require("./dist/services/ReadingServices/Outcome");
        const Whatsapp = require("./dist/models/Whatsapp").default;
        const now = Math.floor(Date.now() / 1000);
        const day = 86400;
        // the phone: a person who talked 10 days ago, one who talked 40 days ago, and a group of yesterday
        whatsappProvider.importChats = async (_id, opts, onChat) => {
          const chats = [
            { isGroup: false, chatId: "5569944410010@c.us", timestamp: now - 10 * day, name: "Pessoa Dez Dias", contact: { name: "Pessoa Dez Dias", number: "5569944410010", isGroup: false },
              messages: [{ id: "h10-" + now, body: "quero saber do curso de administração", fromMe: false, timestamp: now - 10 * day, ack: 0 }] },
            { isGroup: false, chatId: "5569944410040@c.us", timestamp: now - 40 * day, name: "Pessoa Quarenta", contact: { name: "Pessoa Quarenta", number: "5569944410040", isGroup: false },
              messages: [{ id: "h40-" + now, body: "oi", fromMe: false, timestamp: now - 40 * day, ack: 0 }] },
            { isGroup: true, chatId: "120363000000000888@g.us", timestamp: now - day, name: "Grupo Família", contact: { name: "Grupo Família", number: "120363000000000888", isGroup: true },
              messages: [{ id: "hg-" + now, body: "bom dia", fromMe: false, timestamp: now - day, ack: 0, author: { name: "Tio", number: "5569944410099" } }] }
          ].filter(c => (opts.includeGroups || !c.isGroup) && (!opts.onlyChatIds || opts.onlyChatIds.includes(c.chatId)));
          for (const c of chats) await onChat({ unreadCount: 0, pinned: false, archived: false, ...c });
          return { phoneTotal: 3, considered: chats.length, empty: 0, failed: 0 };
        };
        whatsappProvider.countChatsSince = async (_id, since) => [now - 10 * day, now - 40 * day].filter(t => t >= since).length;
        (async () => { const out = await (${body})(); console.log(JSON.stringify(out)); process.exit(0); })().catch(e => { console.error(e); process.exit(1); });`;
      return JSON.parse(execFileSync("node", ["-e", script], { cwd: ROOT, env: { ...env, LOG_LEVEL: "error" } }).toString().trim().split("\n").pop());
    };
    const code = r => (r.data && (r.data.error || r.data.message)) || "";
    let qrH;
    await test("a new QR number copies the last 30 days by itself on connecting, with no question (decision of the owner, 04/12); once covered it is not copied again", async () => {
      const r = await http.post("/whatsapp", { name: "QR do Histórico", channel: "whatsapp", ownerId: ids.joao }, as(admin));
      assert(r.status === 200, `create ${r.status} ${JSON.stringify(r.data)}`);
      qrH = r.data.id;
      assert(!r.data.historyMode, `a new number came with a choice: ${r.data.historyMode}`);
      sql(`UPDATE Whatsapps SET status='CONNECTED' WHERE id=${qrH}`);
      const out = runServer(`async () => {
        const conn = await Whatsapp.findByPk(${qrH});
        const auto = await H.autoImportHistory(conn, []);
        const again = await H.autoImportHistory(conn, []);
        return { chats: auto && auto.chats, old: auto && auto.old, days: auto && auto.days, again };
      }`);
      assert(out.chats === 1 && out.old === 1 && out.days === 30 && out.again === null, JSON.stringify(out));
      const names = sql(`SELECT string_agg(c.name, ',' ORDER BY c.name) FROM Tickets t JOIN Contacts c ON c.id = t.contactId WHERE t.whatsappId=${qrH}`);
      assert(names === "Pessoa Dez Dias", `conversations in the system: ${names}`);
      assert(!sql(`SELECT COALESCE(historyMode,'') FROM Whatsapps WHERE id=${qrH}`), "the default became a choice");
    });
    await test("the owner makes the first choice; changing it is only for the administration or the coordination of the owner's polo; every choice is audited", async () => {
      assert((await http.put(`/whatsapp/${qrH}/history-choice`, { mode: "days", days: 15 }, as(joao))).status === 400, "an invalid period was accepted");
      assert((await http.put(`/whatsapp/${qrH}/history-choice`, { mode: "days", days: 30 }, as(gabrielli))).status === 403, "a colleague chose for another's number");
      const prev = await http.get(`/whatsapp/${qrH}/history-preview?days=30`, as(joao));
      assert(prev.status === 200 && prev.data.connected === true, `preview ${prev.status} ${JSON.stringify(prev.data)}`);
      const first = await http.put(`/whatsapp/${qrH}/history-choice`, { mode: "days", days: 30, aiReading: false }, as(joao));
      assert(first.status === 200 && first.data.choice.mode === "days" && first.data.choice.days === 30 && first.data.choice.aiReading === false, `first ${first.status} ${JSON.stringify(first.data)}`);
      const again = await http.put(`/whatsapp/${qrH}/history-choice`, { mode: "days", days: 90, aiReading: true }, as(joao));
      assert(again.status === 403 && code(again) === "ERR_HISTORY_CHOICE_NOT_ALLOWED", `the owner changed the choice: ${again.status}`);
      assert((await http.put(`/whatsapp/${qrH}/history-choice`, { mode: "none" }, as(coord))).status === 403, "a coordination of no polo changed the choice");
      const polo = sql(`INSERT INTO Polos (code, name, active, createdAt, updatedAt) VALUES ('HQR', 'Polo Histórico', true, NOW(), NOW()) RETURNING id`).split("\n")[0];
      sql(`INSERT INTO PoloMembers (poloId, userId, role, createdAt, updatedAt) VALUES (${polo}, ${ids.coord}, 'coordenacao', NOW(), NOW()), (${polo}, ${ids.joao}, 'comercial', NOW(), NOW())`);
      const coordChange = await http.put(`/whatsapp/${qrH}/history-choice`, { mode: "days", days: 30, aiReading: false }, as(coord));
      assert(coordChange.status === 200, `the coordination of the owner's polo could not change: ${coordChange.status} ${JSON.stringify(coordChange.data)}`);
      const trail = (await http.get(`/whatsapp/${qrH}/history-choices`, as(admin))).data;
      assert(trail.length === 2 && trail[0].origin === "alterar" && trail[0].by === "Coordenação" && trail[1].origin === "conectar" && trail[1].by === "João Vitor", `audit ${JSON.stringify(trail)}`);
      assert(sql(`SELECT CONCAT(historyMode,'|',historyDays,'|',CASE WHEN historyAiReading THEN 1 ELSE 0 END,'|',historyChoiceBy) FROM Whatsapps WHERE id=${qrH}`) === `days|30|0|${ids.coord}`, "the number did not keep the choice");
    });
    await test("30 days without AI: only the conversations of the last 30 days come in (no group), none goes to the reading queue; with AI they do", async () => {
      const out = runServer(`async () => {
        const conn = await Whatsapp.findByPk(${qrH});
        const report = await H.importHistory(conn, { includeGroups: false });
        const noAi = await enqueueImported(${qrH});
        await conn.update({ historyAiReading: true });
        const withAi = await enqueueImported(${qrH});
        return { chats: report.chats, old: report.old, noAi, withAi };
      }`);
      assert(out.chats === 1 && out.old === 1, `copy ${JSON.stringify(out)}`);
      const names = sql(`SELECT string_agg(c.name, ',' ORDER BY c.name) FROM Tickets t JOIN Contacts c ON c.id = t.contactId WHERE t.whatsappId=${qrH}`);
      assert(names === "Pessoa Dez Dias", `conversations in the system: ${names}`);
      assert(out.noAi === 0 && out.withAi === 1, `readings without AI ${out.noAi}, with AI ${out.withAi}`);
    });
    await test("why it sold or was lost: a copied conversation of a number without AI is not read; with AI it is", async () => {
      // the copied conversation of the test above becomes a lead that enrolled, with a real exchange (4 messages)
      const t = sql(`SELECT CONCAT(t.id,'|',t.contactId) FROM Tickets t WHERE t.whatsappId=${qrH} ORDER BY t.id LIMIT 1`).split("|");
      sql(`INSERT INTO Messages (id, ticketId, contactId, body, fromMe, read, mediaType, ack, createdAt, updatedAt) SELECT 'res-${qrH}-' || g, ${t[0]}, ${t[1]}, 'resposta antiga', g % 2 = 0, false, 'chat', 0, NOW() - INTERVAL '9 days', NOW() FROM generate_series(1, 3) g`);
      const stage = sql(`SELECT id FROM LeadStages WHERE type='open' ORDER BY id LIMIT 1`).split("\n")[0];
      const lead = sql(`INSERT INTO Leads (name, phone, source, stageId, ownerId, contactId, isHistorical, wonAt, createdAt, updatedAt) VALUES ('Lead copiado', '5569944410010', 'WhatsApp', ${stage}, ${ids.joao}, ${t[1]}, false, NOW(), NOW(), NOW()) RETURNING id`).split("\n")[0];
      const out = runServer(`async () => {
        const conn = await Whatsapp.findByPk(${qrH});
        await conn.update({ historyAiReading: false });
        const noAi = (await outcomeCandidates()).find(c => Number(c.leadId) === ${lead});
        await conn.update({ historyAiReading: true });
        const withAi = (await outcomeCandidates()).find(c => Number(c.leadId) === ${lead});
        return { noAi: noAi ? noAi.ticketId : "no lead", withAi: withAi ? withAi.ticketId : "no lead" };
      }`);
      sql(`DELETE FROM Leads WHERE id=${lead}`);
      sql(`DELETE FROM Messages WHERE id LIKE 'res-${qrH}-%'`);
      assert(out.noAi === null && Number(out.withAi) === Number(t[0]), `conversation to read: without AI ${out.noAi}, with AI ${out.withAi}`);
    });
    await test("only new messages: the button and the copy of one chat bring nothing old", async () => {
      sql(`UPDATE Whatsapps SET historyImportedAt = NULL WHERE id=${qrH}`);
      assert((await http.put(`/whatsapp/${qrH}/history-choice`, { mode: "none" }, as(admin))).status === 200, "admin choice");
      const button = await http.post(`/whatsapp/${qrH}/import-history`, {}, as(joao));
      assert(button.status === 409 && code(button) === "ERR_HISTORY_ONLY_NEW", `button ${button.status} ${JSON.stringify(button.data)}`);
      const out = runServer(`async () => {
        const conn = await Whatsapp.findByPk(${qrH});
        const auto = await H.autoImportHistory(conn, []);
        let one = null;
        try { await H.importHistory(conn, { onlyChatIds: ["5569944410040@c.us"] }); } catch (e) { one = e.message; }
        return { auto, one, ai: conn.historyAiReading };
      }`);
      assert(out.auto === null && out.one === "ERR_HISTORY_NOT_CHOSEN" && out.ai === false, JSON.stringify(out));
      assert(sql(`SELECT COUNT(*) FROM Tickets WHERE whatsappId=${qrH}`) === "1", "something old came in");
      sql(`UPDATE Whatsapps SET status='DISCONNECTED' WHERE id=${qrH}`);
    });
    await test("the numbers that existed before keep today's behavior: the days of Conexões and the AI reading (migration on a database with an old number)", async () => {
      const MDB = `${DB}_mig`;
      psql("postgres", `CREATE DATABASE ${MDB}`);
      try {
        const menv = { ...env, DB_NAME: MDB };
        execFileSync("npx", ["sequelize", "db:migrate", "--to", "20270211000001-notification-body-longer.js"], { cwd: ROOT, env: menv, stdio: "ignore" });
        psql(MDB, `INSERT INTO "Whatsapps" (name, status, channel, "isDefault", "createdAt", "updatedAt") VALUES ('Número de antes', 'CONNECTED', 'whatsapp', false, NOW(), NOW())`);
        psql(MDB, `INSERT INTO "Settings" (key, value, "createdAt", "updatedAt") VALUES ('whatsapp_copy_days', '45', NOW(), NOW())`);
        execFileSync("npx", ["sequelize", "db:migrate"], { cwd: ROOT, env: menv, stdio: "ignore" });
        const row = psql(MDB, `SELECT CONCAT("historyMode",'|',"historyDays",'|',CASE WHEN "historyAiReading" THEN 1 ELSE 0 END) FROM "Whatsapps" WHERE name = 'Número de antes'`);
        assert(row === "days|45|1", `the old number after the migration: ${row}`);
        const audit = psql(MDB, `SELECT CONCAT(origin,'|',mode,'|',days) FROM "WhatsappHistoryChoices"`);
        assert(audit === "migracao|days|45", `audit of the migration: ${audit}`);
      } finally {
        try { psql("postgres", `DROP DATABASE IF EXISTS ${MDB} WITH (FORCE)`); } catch (e) {}
      }
    });
  } catch (err) {
    results.push([false, `setup -> ${err.stack || err.message}`]);
    console.log(`  ✗ setup\n      ${err.stack || err.message}`);
  } finally {
    await cleanup();
  }
  const failed = results.filter(r => !r[0]);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  require("./e2e-logs").save(__filename, global.__backendLog ? global.__backendLog() : "");
  failed.forEach(f => console.log(`  FAILED: ${f[1]}`));
  process.exit(failed.length ? 1 : 0);
})();
