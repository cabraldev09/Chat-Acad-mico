import { createHmac } from "crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { isMetaWebhookPath, makeMetaWebhookGuard, metaBodyLimit } from "../../src/middleware/metaWebhookGuard";
import { redactUrl } from "../../src/helpers/Redact";

// Segurança G-05: /webhooks/meta is guarded BEFORE its body (up to 5 MB) is read
const SECRET = "segredo";
const sign = (body: string) => `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`;
const appOf = (opts: { rateMax: number; failMax: number }) => {
  const seen = { parsed: 0 };
  const app = express();
  app.set("trust proxy", false);
  const guard = makeMetaWebhookGuard(opts);
  const other = { limited: 0 };
  // the same composition as app.ts: the Meta (any case) by its guard and its body limit, the other webhooks by theirs
  app.use(
    "/webhooks",
    (req, res, next) => (isMetaWebhookPath(req.path) ? guard(req, res, next) : (other.limited += 1, next())),
    (req, res, next) => express.json({ limit: isMetaWebhookPath(req.path) ? metaBodyLimit() : "5mb", verify: (r: any, _res, buf) => { seen.parsed += 1; r.rawBody = buf; } })(req, res, next)
  );
  // the route as the real one: a wrong signature is 401, a right one 200 (answered a moment later, like the real insert)
  app.post(["/webhooks/meta", "/webhooks/meta/:id"], (req: any, res) => {
    const ok = sign(req.rawBody.toString()) === req.headers["x-hub-signature-256"];
    setTimeout(() => res.sendStatus(ok ? 200 : 401), 20);
  });
  app.get("/webhooks/meta", (req, res) => res.sendStatus(req.query["hub.verify_token"] === "ok" ? 200 : 403));
  app.use((err: any, _req: any, res: any, _next: any) => res.sendStatus(err.statusCode || 500));
  return { app, seen, other };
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
    const { app } = appOf({ rateMax: 1000, failMax: 3 });
    const forged = `sha256=${"0".repeat(64)}`;
    for (let i = 0; i < 3; i += 1) expect((await request(app).post("/webhooks/meta/7").set("Content-Type", "application/json").set("X-Hub-Signature-256", forged).send("{}")).status).toBe(401); // eslint-disable-line no-await-in-loop
    expect((await request(app).post("/webhooks/meta/7").set("Content-Type", "application/json").set("X-Hub-Signature-256", forged).send("{}")).status).toBe(429);
    const body = JSON.stringify({ entry: [] });
    expect((await request(app).post("/webhooks/meta/8").set("Content-Type", "application/json").set("X-Hub-Signature-256", sign(body)).send(body)).status).toBe(200);
    expect((await request(app).post("/webhooks/meta").set("Content-Type", "application/json").set("X-Hub-Signature-256", sign(body)).send(body)).status).toBe(200);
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
  it("W-7: trocar de caminho (/meta/1, /meta/2...) não dá cota nova: o endereço todo tem teto de 4 × o limite", async () => {
    const { app } = appOf({ rateMax: 100000, failMax: 3 });
    const forged = `sha256=${"0".repeat(64)}`;
    const statuses: number[] = [];
    for (let i = 1; i <= 200; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      statuses.push((await request(app).post(`/webhooks/meta/${i}`).set("Content-Type", "application/json").set("X-Hub-Signature-256", forged).send("{}")).status);
    }
    expect(statuses.filter(s => s === 401).length).toBe(12);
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
