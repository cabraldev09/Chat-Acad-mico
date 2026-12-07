import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

// Segurança G-05 W-6: an id that is not a number is refused (400) before the database, never a 500
const findByPk = vi.hoisted(() => vi.fn(async (_id?: string): Promise<any> => null));
vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/models/Whatsapp", () => ({ default: { findByPk } }));
vi.mock("../../src/channels/WebhookLog", () => ({ describeCloudBody: vi.fn(() => ({ text: "", messages: 0 })), noteWebhook: vi.fn() }));
vi.mock("../../src/services/ChannelServices/MetaWebhookQueue", () => ({ kickWebhook: vi.fn(), storeWebhook: vi.fn() }));
vi.mock("../../src/helpers/MetaApp", () => ({ getMetaApp: vi.fn(async () => ({})) }));
vi.mock("../../src/helpers/FacebookApp", () => ({ getFacebookApp: vi.fn(async () => ({})) }));
vi.mock("../../src/channels/types", () => ({ getConfig: (w: any) => w.config || {} }));

import metaWebhookRoutes from "../../src/routes/metaWebhookRoutes";

const marks: any[] = [];
const app = express();
app.use(express.json());
app.use((_req, res, next) => {
  res.on("finish", () => marks.push(res.locals.metaConnectionFailure));
  next();
});
app.use(metaWebhookRoutes);

describe("webhook da Meta por conexão: id inválido (W-6)", () => {
  it("id que não é número → 400 sem consultar o banco; id numérico desconhecido → 404", async () => {
    for (const id of ["abc", "1e3", "0", "-1", "99999999999", "1;DROP"]) {
      // eslint-disable-next-line no-await-in-loop
      expect((await request(app).get(`/meta/${encodeURIComponent(id)}?hub.mode=subscribe`)).status).toBe(400);
      // eslint-disable-next-line no-await-in-loop
      expect((await request(app).post(`/meta/${encodeURIComponent(id)}`).send({})).status).toBe(400);
    }
    expect(findByPk).not.toHaveBeenCalled();
    expect((await request(app).post("/meta/12").send({})).status).toBe(404);
    expect(findByPk).toHaveBeenCalledWith("12");
  });
  it("assinatura errada ou App Secret faltando numa conexão que existe: marcada como falha dela (não conta no endereço); 404 não é marcado", async () => {
    marks.length = 0;
    findByPk.mockResolvedValueOnce({ id: 5, name: "Polo Sul", config: { appSecret: "certo" } });
    expect((await request(app).post("/meta/5").set("X-Hub-Signature-256", `sha256=${"0".repeat(64)}`).send({})).status).toBe(401);
    findByPk.mockResolvedValueOnce({ id: 6, name: "Polo Norte", config: {} });
    expect((await request(app).post("/meta/6").send({})).status).toBe(403);
    expect((await request(app).post("/meta").set("X-Hub-Signature-256", `sha256=${"0".repeat(64)}`).send({})).status).toBe(403);
    expect((await request(app).post("/meta/13").send({})).status).toBe(404);
    expect(marks).toEqual([{ key: "5", name: "Polo Sul" }, { key: "6", name: "Polo Norte" }, { key: "app", name: undefined }, undefined]);
  });
});
