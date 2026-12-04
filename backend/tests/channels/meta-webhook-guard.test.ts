import { createHmac } from "crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { BlockedConnection, blockedDedupeKey, blockedNotice, isMetaWebhookPath, makeMetaWebhookGuard, markConnectionFailure, metaBodyLimit } from "../../src/middleware/metaWebhookGuard";
import { redactUrl } from "../../src/helpers/Redact";

// Segurança G-05: /webhooks/meta is guarded BEFORE its body (up to 5 MB) is read
const SECRET = "segredo";
const sign = (body: string) => `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`;
const appOf = (opts: { rateMax: number; failMax: number }, trustProxy = false) => {
  const seen = { parsed: 0 };
  const blocked: BlockedConnection[] = [];
  const app = express();
  app.set("trust proxy", trustProxy);
  const guard = makeMetaWebhookGuard({ ...opts, onBlock: c => blocked.push(c) });
  const other = { limited: 0 };
  // the same composition as app.ts: the Meta (any case) by its guard and its body limit, the other webhooks by theirs
  app.use(
    "/webhooks",
    (req, res, next) => (isMetaWebhookPath(req.path) ? guard(req, res, next) : (other.limited += 1, next())),
    (req, res, next) => express.json({ limit: isMetaWebhookPath(req.path) ? metaBodyLimit() : "5mb", verify: (r: any, _res, buf) => { seen.parsed += 1; r.rawBody = buf; } })(req, res, next)
  );
  // the route as the real one: the connections 1 to 8 (and the app) exist, another id is 404, the 9 fails on our side (500);
  // a wrong signature on a connection that exists is 401 marked as its failure, a right one 200 (a moment later, like the real insert)
  app.post(["/webhooks/meta", "/webhooks/meta/:id"], (req: any, res) => {
    const id = req.params.id ? Number(req.params.id) : 0;
    if (id > 9) return res.sendStatus(404);
    const ok = sign(req.rawBody.toString()) === req.headers["x-hub-signature-256"];
    if (id === 9) return setTimeout(() => res.sendStatus(500), 5);
    if (!ok) markConnectionFailure(res, id ? String(id) : "app", id ? `Polo ${id}` : undefined);
    return setTimeout(() => res.sendStatus(ok ? 200 : 401), 20);
  });
  app.get("/webhooks/meta", (req, res) => res.sendStatus(req.query["hub.verify_token"] === "ok" ? 200 : 403));
  app.use((err: any, _req: any, res: any, _next: any) => res.sendStatus(err.statusCode || 500));
  return { app, seen, other, blocked };
};

describe("guarda do webhook da Meta (G-05)", () => {
  it("sem assinatura no formato da Meta: 401 sem ler o corpo, mesmo grande", async () => {
    const { app, seen } = appOf({ rateMax: 1000, failMax: 1000 });
    // a big body: the server answers and closes before reading it (the client may see the 401 or the connection closed)
    const big = JSON.stringify({ x: "a".repeat(4 * 1024 * 1024) });
    const outcome = await request(app).post("/webhooks/meta").set("Content-Type", "application/json").send(big).then(r => r.status, (e: any) => e.code);
    expect([401, "ECONNRESET", "EPIPE"]).toContain(outcome);
    let r = await request(app).post("/webhooks/meta").set("Content-Type", "application/json").send(JSON.stringify({ x: "a".repeat(32 * 1024) }));
    expect(r.status).toBe(401);
    r = await request(app).post("/webhooks/meta").set("Content-Type", "application/json").set("X-Hub-Signature-256", "abc").send("{}");
    expect(r.status).toBe(401);
    expect(seen.parsed).toBe(0);
  });
  it("as falhas (assinatura errada, token errado) são limitadas por endereço: depois do limite, 429", async () => {
    const { app } = appOf({ rateMax: 1000, failMax: 3 });
    const forged = () => request(app).post("/webhooks/meta").set("Content-Type", "application/json").set("X-Hub-Signature-256", `sha256=${"0".repeat(64)}`).send("{}");
    expect((await forged()).status).toBe(401);
    expect((await forged()).status).toBe(401);
    expect((await request(app).get("/webhooks/meta?hub.verify_token=nope")).status).toBe(403);
    expect((await forged()).status).toBe(429);
    // a signed delivery of the Meta is also held while the address is blocked (the Meta tries again later)
    const body = JSON.stringify({ entry: [] });
    expect((await request(app).post("/webhooks/meta").set("Content-Type", "application/json").set("X-Hub-Signature-256", sign(body)).send(body)).status).toBe(429);
  });
  it("R2: uma rajada de entregas assinadas, todas juntas e acima do limite de falhas, passa inteira (a falha conta só depois da resposta)", async () => {
    const { app } = appOf({ rateMax: 1000, failMax: 3 });
    const body = JSON.stringify({ entry: [{ statuses: [] }] });
    const results = await Promise.all(Array.from({ length: 150 }, () => request(app).post("/webhooks/meta").set("Content-Type", "application/json").set("X-Hub-Signature-256", sign(body)).send(body)));
    expect(results.filter(r => r.status === 200).length).toBe(150);
    expect((await request(app).get("/webhooks/meta?hub.verify_token=ok")).status).toBe(200);
  });
  it("W-3: as falhas de uma conexão (App Secret errado) não barram as entregas boas das outras conexões do mesmo endereço", async () => {
    const { app, blocked } = appOf({ rateMax: 1000, failMax: 3 });
    const forged = `sha256=${"0".repeat(64)}`;
    for (let i = 0; i < 3; i += 1) expect((await request(app).post("/webhooks/meta/7").set("Content-Type", "application/json").set("X-Hub-Signature-256", forged).send("{}")).status).toBe(401); // eslint-disable-line no-await-in-loop
    expect((await request(app).post("/webhooks/meta/7").set("Content-Type", "application/json").set("X-Hub-Signature-256", forged).send("{}")).status).toBe(429);
    const body = JSON.stringify({ entry: [] });
    expect((await request(app).post("/webhooks/meta/8").set("Content-Type", "application/json").set("X-Hub-Signature-256", sign(body)).send(body)).status).toBe(200);
    expect((await request(app).post("/webhooks/meta").set("Content-Type", "application/json").set("X-Hub-Signature-256", sign(body)).send(body)).status).toBe(200);
    // the block of the connection 7 goes to the log and to the bell, once (no secret: only which connection)
    expect(blocked).toEqual([{ key: "7", name: "Polo 7", addresses: 1 }]);
  });
  it("W-3b: 5 conexões existentes com App Secret errado, acima do limite cada, não barram a entrega assinada de outra conexão do mesmo endereço", async () => {
    const { app, blocked } = appOf({ rateMax: 100000, failMax: 120 });
    const forged = `sha256=${"0".repeat(64)}`;
    const post = (path: string, sig: string, body = "{}") => request(app).post(path).set("Content-Type", "application/json").set("X-Hub-Signature-256", sig).send(body);
    for (const id of [1, 2, 3, 4, 5]) {
      // 130 deliveries with the wrong signature: 120 are 401 (the Meta's retries), then the path of that connection is 429
      const statuses: number[] = [];
      for (let k = 0; k < 130; k += 10) {
        // eslint-disable-next-line no-await-in-loop
        const rs = await Promise.all(Array.from({ length: 10 }, () => post(`/webhooks/meta/${id}`, forged)));
        statuses.push(...rs.map(r => r.status));
      }
      expect(statuses.filter(st => st === 401).length).toBe(120);
      expect(statuses.filter(st => st === 429).length).toBe(10);
    }
    // 600 failures of the address, more than 4 × 120: the good delivery of another connection still passes, and the app's too
    const body = JSON.stringify({ entry: [] });
    expect((await post("/webhooks/meta/6", sign(body), body)).status).toBe(200);
    expect((await post("/webhooks/meta", sign(body), body)).status).toBe(200);
    expect(blocked.map(b => b.key)).toEqual(["1", "2", "3", "4", "5"]);
    // and the sum of the address was not spent: forged ids that are no connection still have the whole 4 × 120, then 429
    const forgedIds: number[] = [];
    for (let k = 0; k < 480; k += 40) {
      // eslint-disable-next-line no-await-in-loop
      const rs = await Promise.all(Array.from({ length: 40 }, (_, j) => post(`/webhooks/meta/${1000 + k + j}`, forged)));
      forgedIds.push(...rs.map(r => r.status));
    }
    expect(forgedIds.every(st => st === 404)).toBe(true);
    expect((await post("/webhooks/meta/5000", forged)).status).toBe(429);
  });
  it("aviso do bloqueio: não afirma que o App Secret está errado (assinatura forjada não induz a trocar um segredo certo) e conta os endereços", async () => {
    const one = blockedNotice({ key: "7", name: "Polo Sul", addresses: 1 });
    expect(one.title).toBe('Webhook da Meta: a conexão "Polo Sul" (#7) recebeu entregas com assinatura que não confere');
    expect(one.body).toContain("Se o App Secret no CRM está igual ao do app da Meta, pode ser tentativa externa — confira antes de trocar.");
    expect(one.body).toContain("Falharam na última hora, até este aviso: 1 endereço");
    const app = blockedNotice({ key: "app", addresses: 3 });
    expect(app.title).toBe("Webhook da Meta: o app da Meta (Conexões › App da Meta) recebeu entregas com assinatura que não confere");
    expect(app.body).toContain("3 endereços diferentes");
    for (const n of [one, app]) {
      expect(`${n.title} ${n.body} ${n.log}`).not.toMatch(/App Secret (da conexão|do app)[^.]* não confere/);
      expect(n.title.length).toBeLessThanOrEqual(160);
    }
    expect(blockedNotice({ key: "8", name: "x".repeat(200), addresses: 2 }).title.length).toBeLessThanOrEqual(160);
    // the guard counts the different addresses that failed for the connection: 3 addresses, the third reaches the limit
    const { app: server, blocked } = appOf({ rateMax: 1000, failMax: 3 }, true);
    const forged = `sha256=${"0".repeat(64)}`;
    for (const ip of ["198.51.100.1", "198.51.100.2", "198.51.100.3"]) {
      for (let i = 0; i < 3; i += 1) {
        // eslint-disable-next-line no-await-in-loop
        expect((await request(server).post("/webhooks/meta/4").set("X-Forwarded-For", ip).set("Content-Type", "application/json").set("X-Hub-Signature-256", forged).send("{}")).status).toBe(401);
      }
    }
    expect(blocked).toEqual([
      { key: "4", name: "Polo 4", addresses: 1 },
      { key: "4", name: "Polo 4", addresses: 2 },
      { key: "4", name: "Polo 4", addresses: 3 }
    ]);
  });
  it("o aviso é um por conexão por dia da empresa (fuso dela, não UTC)", () => {
    // 22 h em Brasília de 04/12 já é 05/12 em UTC: continua o dia 04 (antes virava às 21 h)
    expect(blockedDedupeKey("7", new Date("2026-12-05T01:00:00Z"), "America/Sao_Paulo")).toBe("meta-secret:7:2026-12-04");
    expect(blockedDedupeKey("7", new Date("2026-12-05T03:00:00Z"), "America/Sao_Paulo")).toBe("meta-secret:7:2026-12-05");
    expect(blockedDedupeKey("app", new Date("2026-12-05T01:00:00Z"), "America/Manaus")).toBe("meta-secret:app:2026-12-04");
    expect(blockedDedupeKey("7", new Date("2026-12-05T01:00:00Z"), "UTC")).toBe("meta-secret:7:2026-12-05");
    const src = require("fs").readFileSync(require("path").join(__dirname, "../../src/middleware/metaWebhookGuard.ts"), "utf8");
    expect(src).toMatch(/dedupeKey: blockedDedupeKey\(connection\.key, new Date\(\), getAppTz\(\)\)/);
    expect(src).not.toMatch(/toISOString\(\)\.slice\(0, 10\)/);
  });
  it("W-3c: um erro nosso (5xx) conta só no caminho dele, não no endereço; e o verify token errado conta no endereço", async () => {
    const { app, blocked } = appOf({ rateMax: 100000, failMax: 3 });
    const body = JSON.stringify({ entry: [] });
    const post = (path: string, sig: string) => request(app).post(path).set("Content-Type", "application/json").set("X-Hub-Signature-256", sig).send(body);
    const fives: number[] = [];
    for (let i = 0; i < 20; i += 1) fives.push((await post("/webhooks/meta/9", sign(body))).status); // eslint-disable-line no-await-in-loop
    expect(fives.slice(0, 3)).toEqual([500, 500, 500]);
    expect(fives.slice(3).every(st => st === 429)).toBe(true);
    expect(blocked).toEqual([]);
    expect((await post("/webhooks/meta/2", sign(body))).status).toBe(200);
    // the signs of an attack fill the sum of the address (4 × 3): 6 wrong verify tokens (3 per path), 6 ids that are no connection
    for (const p of ["/webhooks/meta", "/webhooks/meta/"]) {
      for (let i = 0; i < 3; i += 1) expect((await request(app).get(`${p}?hub.verify_token=nope`)).status).toBe(403); // eslint-disable-line no-await-in-loop
    }
    for (let i = 0; i < 6; i += 1) expect((await post(`/webhooks/meta/${2001 + i}`, sign(body))).status).toBe(404); // eslint-disable-line no-await-in-loop
    expect((await post("/webhooks/meta/2", sign(body))).status).toBe(429);
  });
  it("W-1: /META, /Meta/1 e outras caixas passam pela mesma guarda (401 sem ler o corpo; nunca o limitador comum)", async () => {
    const { app, seen, other } = appOf({ rateMax: 1000, failMax: 1000 });
    for (const p of ["/webhooks/META", "/webhooks/Meta/1", "/webhooks/mEtA/"]) {
      // eslint-disable-next-line no-await-in-loop
      const r = await request(app).post(p).set("Content-Type", "application/json").send(JSON.stringify({ x: "a".repeat(32 * 1024) }));
      expect(r.status).toBe(401);
    }
    expect(seen.parsed).toBe(0);
    expect(other.limited).toBe(0);
    expect(isMetaWebhookPath("/metadata")).toBe(false);
    expect(isMetaWebhookPath("/efi/x")).toBe(false);
  });
  it("W-2: o corpo da Meta tem teto de 4 MB (folga sobre os 3 MB da Meta), não os 5 MB dos outros webhooks", async () => {
    expect(metaBodyLimit()).toBe("4mb");
    const { app } = appOf({ rateMax: 1000, failMax: 1000 });
    const big = JSON.stringify({ x: "a".repeat(4.5 * 1024 * 1024) });
    const outcome = await request(app).post("/webhooks/meta").set("Content-Type", "application/json").set("X-Hub-Signature-256", sign(big)).send(big).then(r => r.status, (e: any) => e.code);
    expect([413, "ECONNRESET", "EPIPE"]).toContain(outcome);
    const ok = JSON.stringify({ x: "a".repeat(3.5 * 1024 * 1024) });
    expect((await request(app).post("/webhooks/meta").set("Content-Type", "application/json").set("X-Hub-Signature-256", sign(ok)).send(ok)).status).toBe(200);
  });
  it("W-7: trocar de caminho (/meta/1001, /meta/1002...) não dá cota nova: o endereço todo tem teto de 4 × o limite", async () => {
    const { app } = appOf({ rateMax: 100000, failMax: 3 });
    const forged = `sha256=${"0".repeat(64)}`;
    const statuses: number[] = [];
    for (let i = 1001; i <= 1200; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      statuses.push((await request(app).post(`/webhooks/meta/${i}`).set("Content-Type", "application/json").set("X-Hub-Signature-256", forged).send("{}")).status);
    }
    // ids that are no connection (404): a sign of an attack, on the sum of the address
    expect(statuses.filter(s => s === 404).length).toBe(12);
    expect(statuses.slice(12).every(s => s === 429)).toBe(true);
    // a signed delivery of the same address is held too while it is blocked (the Meta tries again later)
    const body = JSON.stringify({ entry: [] });
    expect((await request(app).post("/webhooks/meta/999").set("Content-Type", "application/json").set("X-Hub-Signature-256", sign(body)).send(body)).status).toBe(429);
  });
  it("W-5: o verify token da Meta não vai para o log nem para o Sentry", () => {
    expect(redactUrl("/webhooks/meta?hub.mode=subscribe&hub.verify_token=segredo123&hub.challenge=9")).toBe("/webhooks/meta?hub.mode=subscribe&hub.verify_token=***&hub.challenge=9");
    expect(redactUrl("/webhooks/meta/3?hub.verify_token=segredo123")).toBe("/webhooks/meta/3?hub.verify_token=***");
    expect(redactUrl("hub.verify_token=segredo123&hub.mode=subscribe")).toBe("hub.verify_token=***&hub.mode=subscribe");
    expect(redactUrl("/webhooks/meta?hub%2Everify_token=segredo123")).toBe("/webhooks/meta?hub%2Everify_token=***");
    expect(redactUrl("/webhooks/efi/abc123/pix")).toBe("/webhooks/efi/***/pix");
  });
  it("há um teto geral por endereço", async () => {
    const { app } = appOf({ rateMax: 5, failMax: 1000 });
    const body = JSON.stringify({ entry: [] });
    const send = () => request(app).post("/webhooks/meta").set("Content-Type", "application/json").set("X-Hub-Signature-256", sign(body)).send(body);
    for (let i = 0; i < 5; i += 1) expect((await send()).status).toBe(200); // eslint-disable-line no-await-in-loop
    expect((await send()).status).toBe(429);
  });
});
