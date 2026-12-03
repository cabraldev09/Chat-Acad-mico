import express from "express";
import http from "http";
import net from "net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const logged: string[] = [];
vi.mock("../../src/utils/logger", () => {
  const rec = (...a: any[]) => { logged.push(a.map(x => (typeof x === "string" ? x : JSON.stringify(x))).join(" ")); };
  return { logger: { info: rec, warn: rec, error: rec, debug: rec, fatal: rec } };
});

const emitted: { event: string; data: any; rooms: string[] }[] = [];
vi.mock("../../src/libs/socket", () => ({
  emitFromInternal: async (event: string, data: any, rooms: string[]) => { emitted.push({ event, data, rooms }); }
}));

import { buildInternalApp } from "../../src/internal/InternalServer";
import { receiveEvent } from "../../src/internal/Handlers";
import { createEventSender } from "../../src/internal/RemoteEmitter";

const SECRET = "e".repeat(40);
let server: http.Server;
let base = "";
let mode: "ok" | "down" | "unauthorized" = "ok";
let hits = 0;

beforeAll(async () => {
  process.env.INTERNAL_API_SECRET = SECRET;
  const router = express.Router();
  router.post("/events", (req, res, next) => {
    hits += 1;
    if (mode === "down") { res.status(503).json({ error: "x" }); return; }
    receiveEvent(req, res).catch(next);
  });
  server = http.createServer(buildInternalApp(router));
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`;
});
afterAll(() => { server.close(); });
beforeEach(() => { emitted.length = 0; hits = 0; mode = "ok"; logged.length = 0; });

describe("o contêiner whatsapp reemite na API os avisos de tela", () => {
  it("o aviso chega ao socket da API com o mesmo nome, os mesmos dados e as mesmas salas, na ordem em que foi dado", async () => {
    const send = createEventSender({ baseUrl: base, secret: () => SECRET });
    send("whatsappSession", { action: "update", session: { id: 3, qrcode: "QR1", status: "qrcode" } }, []);
    send("appMessage", { action: "create", message: { id: "M1", ticketId: 9 } }, ["open", "9"]);
    send("ticket", { action: "update", ticket: { id: 9 } }, ["open"]);
    await send.idle();
    expect(emitted.map(e => e.event)).toEqual(["whatsappSession", "appMessage", "ticket"]);
    expect(emitted[0].data).toEqual({ action: "update", session: { id: 3, qrcode: "QR1", status: "qrcode" } });
    expect(emitted[1]).toMatchObject({ rooms: ["open", "9"], data: { message: { id: "M1", ticketId: 9 } } });
    expect(send.stats()).toMatchObject({ sent: 3, dropped: 0 });
  });

  it("o dado é gravado como o socket grava: o toJSON do modelo (que esconde o que é secreto) vale antes de sair", async () => {
    const send = createEventSender({ baseUrl: base, secret: () => SECRET });
    send("contact", { contact: { id: 1, toJSON: () => ({ id: 1, cpf: "***" }), cpf: "12345678900" } }, []);
    await send.idle();
    expect(emitted[0].data).toEqual({ contact: { id: 1, cpf: "***" } });
  });

  it("segredo errado: a API recusa (401), o aviso não é repetido e o segredo não aparece no log", async () => {
    const send = createEventSender({ baseUrl: base, secret: () => "z".repeat(40), retryDelayMs: 5 });
    send("whatsappSession", { a: 1 }, []);
    await send.idle();
    expect(emitted).toHaveLength(0);
    expect(hits).toBe(0);
    expect(logged.join("\n")).toMatch(/refused/);
    expect(logged.join("\n")).not.toContain("z".repeat(40));
    expect(logged.join("\n")).not.toContain(SECRET);
  });

  it("API fora do ar: tenta de novo duas vezes e depois descarta, contando o que perdeu, sem travar quem avisa", async () => {
    mode = "down";
    const send = createEventSender({ baseUrl: base, secret: () => SECRET, retryDelayMs: 5 });
    send("ticket", { x: 1 }, []);
    await send.idle();
    expect(hits).toBe(3);
    expect(send.stats()).toMatchObject({ sent: 0, dropped: 1 });
  });

  it("API volta no meio: o aviso seguinte sai normalmente", async () => {
    const send = createEventSender({ baseUrl: base, secret: () => SECRET, retryDelayMs: 5 });
    mode = "down";
    send("ticket", { x: 1 }, []);
    await send.idle();
    mode = "ok";
    send("ticket", { x: 2 }, []);
    await send.idle();
    expect(emitted.map(e => e.data.x)).toEqual([2]);
  });

  it("porta fechada: descarta sem exceção; a fila é limitada e os mais antigos saem primeiro", async () => {
    const closed = await new Promise<number>(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = (s.address() as net.AddressInfo).port; s.close(() => r(p)); }); });
    const send = createEventSender({ baseUrl: `http://127.0.0.1:${closed}`, secret: () => SECRET, retries: 0, maxQueue: 3, timeoutMs: 500 });
    for (let i = 0; i < 10; i += 1) send("ticket", { i }, []);
    await send.idle();
    expect(send.stats().sent).toBe(0);
    expect(send.stats().dropped).toBe(10);
  });

  it("a API recusa nome de evento ou sala malformados (400) e não reemite", async () => {
    const post = (body: unknown) => fetch(`${base}/internal/events`, { method: "POST", headers: { "content-type": "application/json", "x-internal-secret": SECRET }, body: JSON.stringify(body) });
    expect((await post({ event: "../x", data: {} })).status).toBe(400);
    expect((await post({ event: "ok", data: {}, rooms: [1] })).status).toBe(400);
    expect((await post({ event: "ok", data: {}, rooms: "open" })).status).toBe(400);
    expect((await post({ data: {} })).status).toBe(400);
    expect((await post({ event: "ticket", data: { a: 1 }, rooms: ["open"] })).status).toBe(200);
    await vi.waitFor(() => expect(emitted).toHaveLength(1));
    expect(emitted[0]).toEqual({ event: "ticket", data: { a: 1 }, rooms: ["open"] });
  });

  it("sem o segredo, a rota de eventos responde 401", async () => {
    const res = await fetch(`${base}/internal/events`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ event: "ticket", data: {} }) });
    expect(res.status).toBe(401);
    expect(emitted).toHaveLength(0);
  });
});
