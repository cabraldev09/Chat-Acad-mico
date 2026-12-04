import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

// Segurança G-05 W-6: an id that is not a number is refused (400) before the database, never a 500
const findByPk = vi.hoisted(() => vi.fn(async () => null));
vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/models/Whatsapp", () => ({ default: { findByPk } }));
vi.mock("../../src/channels/WebhookLog", () => ({ describeCloudBody: vi.fn(() => ({ text: "", messages: 0 })), noteWebhook: vi.fn() }));
vi.mock("../../src/services/ChannelServices/MetaWebhookQueue", () => ({ kickWebhook: vi.fn(), storeWebhook: vi.fn() }));
vi.mock("../../src/helpers/MetaApp", () => ({ getMetaApp: vi.fn(async () => ({})) }));

import metaWebhookRoutes from "../../src/routes/metaWebhookRoutes";

const app = express();
app.use(express.json());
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
});
