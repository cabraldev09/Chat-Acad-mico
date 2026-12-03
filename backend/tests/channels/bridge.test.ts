import express from "express";
import http from "http";
import net from "net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/utils/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() } }));
const local = { start: vi.fn(async () => undefined), stop: vi.fn(async () => undefined) };
vi.mock("../../src/channels", () => ({ getAdapter: () => local }));

import { resetAppRole } from "../../src/config/appRole";
import { buildInternalApp } from "../../src/internal/InternalServer";
import { startChannel, stopChannel, tellWhatsapp } from "../../src/internal/Bridge";

const SECRET = "b".repeat(40);
const seen: { url: string; body: any }[] = [];
let server: http.Server;

beforeAll(async () => {
  const router = express.Router();
  router.post("/hook/:name", (req, res) => { seen.push({ url: req.originalUrl, body: req.body }); res.json({ ok: true }); });
  router.post("/channel/:action", (req, res) => { seen.push({ url: req.originalUrl, body: req.body }); res.json({ ok: true }); });
  server = http.createServer(buildInternalApp(router));
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  process.env.WHATSAPP_INTERNAL_URL = `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`;
  process.env.INTERNAL_API_SECRET = SECRET;
});
afterAll(() => { server.close(); });
beforeEach(() => { seen.length = 0; local.start.mockClear(); local.stop.mockClear(); });

describe("avisos do contêiner api ao whatsapp (internal/Bridge)", () => {
  it("no papel all (o padrão) nada sai pela rede: os avisos não existem e o canal inicia localmente, como antes", async () => {
    delete process.env.APP_ROLE;
    resetAppRole();
    tellWhatsapp("author", { messageId: "M1", author: 3 });
    await startChannel({ id: 1, channel: "telegram" } as any);
    await stopChannel({ id: 1, channel: "telegram" } as any);
    await new Promise(r => setTimeout(r, 100));
    expect(seen).toHaveLength(0);
    expect(local.start).toHaveBeenCalledTimes(1);
    expect(local.stop).toHaveBeenCalledTimes(1);
  });

  it("no papel api: quem enviou e o 'atendente assumiu' vão ao whatsapp; Telegram inicia e para lá; os outros canais seguem locais", async () => {
    process.env.APP_ROLE = "api";
    resetAppRole();
    tellWhatsapp("author", { messageId: "M1", author: 3 });
    tellWhatsapp("silence", { ticketId: 9 });
    await vi.waitFor(() => expect(seen).toHaveLength(2));
    expect(seen.map(s => s.url).sort()).toEqual(["/internal/hook/author", "/internal/hook/silence"]);
    expect(seen.find(s => s.url.endsWith("author"))!.body).toEqual({ messageId: "M1", author: 3 });

    seen.length = 0;
    await startChannel({ id: 5, channel: "telegram" } as any);
    await stopChannel({ id: 5, channel: "telegram" } as any);
    expect(seen.map(s => [s.url, s.body])).toEqual([["/internal/channel/start", { whatsappId: 5 }], ["/internal/channel/stop", { whatsappId: 5 }]]);
    expect(local.start).not.toHaveBeenCalled();

    await startChannel({ id: 6, channel: "webchat" } as any);
    await stopChannel({ id: 6, channel: "whatsapp_cloud" } as any);
    expect(local.start).toHaveBeenCalledTimes(1);
    expect(local.stop).toHaveBeenCalledTimes(1);
    expect(seen).toHaveLength(2);
    delete process.env.APP_ROLE;
    resetAppRole();
  });

  it("whatsapp fora do ar: o aviso falha em silêncio (só log), sem exceção, e iniciar o Telegram avisa o erro", async () => {
    process.env.APP_ROLE = "api";
    resetAppRole();
    const real = process.env.WHATSAPP_INTERNAL_URL;
    process.env.WHATSAPP_INTERNAL_URL = "http://127.0.0.1:1";
    expect(() => tellWhatsapp("silence", { ticketId: 1 })).not.toThrow();
    await expect(startChannel({ id: 5, channel: "telegram" } as any)).rejects.toBeDefined();
    process.env.WHATSAPP_INTERNAL_URL = real;
    delete process.env.APP_ROLE;
    resetAppRole();
  });
});
