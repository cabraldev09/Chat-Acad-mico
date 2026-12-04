import { createHmac } from "crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { makeMetaWebhookGuard } from "../../src/middleware/metaWebhookGuard";

// Segurança G-05: /webhooks/meta is guarded BEFORE its body (up to 5 MB) is read
const SECRET = "segredo";
const sign = (body: string) => `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`;
const appOf = (opts: { rateMax: number; failMax: number }) => {
  const seen = { parsed: 0 };
  const app = express();
  app.set("trust proxy", false);
  app.use(
    "/webhooks",
    makeMetaWebhookGuard(opts),
    express.json({ limit: "5mb", verify: (req: any, _res, buf) => { seen.parsed += 1; req.rawBody = buf; } })
  );
  // the route as the real one: a wrong signature is 401, a right one 200
  app.post("/webhooks/meta", (req: any, res) => res.sendStatus(sign(req.rawBody.toString()) === req.headers["x-hub-signature-256"] ? 200 : 401));
  app.get("/webhooks/meta", (req, res) => res.sendStatus(req.query["hub.verify_token"] === "ok" ? 200 : 403));
  app.use((err: any, _req: any, res: any, _next: any) => res.sendStatus(err.statusCode || 500));
  return { app, seen };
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
  it("as entregas assinadas não contam como falha: uma rajada de campanha passa", async () => {
    const { app } = appOf({ rateMax: 1000, failMax: 3 });
    const body = JSON.stringify({ entry: [{ statuses: [] }] });
    const results = await Promise.all(Array.from({ length: 50 }, () => request(app).post("/webhooks/meta").set("Content-Type", "application/json").set("X-Hub-Signature-256", sign(body)).send(body)));
    expect(results.filter(r => r.status === 200).length).toBeGreaterThanOrEqual(47);
    expect((await request(app).get("/webhooks/meta?hub.verify_token=ok")).status).toBe(200);
  });
  it("há um teto geral por endereço", async () => {
    const { app } = appOf({ rateMax: 5, failMax: 1000 });
    const body = JSON.stringify({ entry: [] });
    const send = () => request(app).post("/webhooks/meta").set("Content-Type", "application/json").set("X-Hub-Signature-256", sign(body)).send(body);
    for (let i = 0; i < 5; i += 1) expect((await send()).status).toBe(200); // eslint-disable-line no-await-in-loop
    expect((await send()).status).toBe(429);
  });
});
