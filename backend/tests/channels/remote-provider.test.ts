import express from "express";
import fs from "fs";
import http from "http";
import net from "net";
import os from "os";
import path from "path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const logged: string[] = [];
vi.mock("../../src/utils/logger", () => {
  const rec = (...a: any[]) => { logged.push(a.map(x => (typeof x === "string" ? x : JSON.stringify(x))).join(" ")); };
  return { logger: { info: rec, warn: rec, error: rec, debug: rec, fatal: rec } };
});

import AppError from "../../src/errors/AppError";
import { buildInternalApp } from "../../src/internal/InternalServer";
import { providerCallHandler } from "../../src/internal/ProviderServer";
import { createRemoteProvider } from "../../src/providers/WhatsApp/RemoteProvider";

const SECRET = "k".repeat(40);
const calls: { method: string; args: any[] }[] = [];
let leader = true;
const marks: [number, boolean][] = [];

// the "real" provider of the whatsapp container (a plain object)
const real: Record<string, any> = {
  init: async (row: any) => { calls.push({ method: "init", args: [row.id] }); },
  removeSession: (id: number) => { calls.push({ method: "removeSession", args: [id] }); },
  sendMessage: async (id: number, to: string, body: string, options: any) => { calls.push({ method: "sendMessage", args: [id, to, body, options] }); return { id: "M1", body, fromMe: true, ack: 1 }; },
  sendMedia: async (id: number, to: string, media: any) => { calls.push({ method: "sendMedia", args: [id, to, media] }); return { id: "M2", size: media.data ? media.data.length : -1, path: media.path || null }; },
  checkNumber: async (_id: number, number: string) => {
    if (number === "0") throw new AppError("ERR_WAPP_INVALID_CONTACT", 400, { number });
    if (number === "boom") throw new Error("browser crashed");
    return `${number}@c.us`;
  },
  slow: async () => new Promise(() => undefined),
  getContacts: async () => [],
  importChats: async (_id: number, _opts: any, onChat: (c: any) => Promise<void>, onProgress?: (d: number, t: number) => void) => {
    for (let i = 1; i <= 3; i += 1) { await onChat({ chatId: `c${i}`, messages: [{ id: `m${i}` }] }); onProgress?.(i, 3); }
    return { phoneTotal: 3, considered: 3, empty: 0, failed: 0 };
  },
  importFails: async (_id: number, _opts: any, onChat: (c: any) => Promise<void>) => { await onChat({ chatId: "c1" }); throw new AppError("ERR_HISTORY_COPY_OFF", 409); }
};

let server: http.Server;
let base = "";
const remote = (over: Record<string, any> = {}) => createRemoteProvider({
  baseUrl: base, secret: () => SECRET, methods: ["init", "removeSession", "sendMessage", "sendMedia", "checkNumber", "slow", "getContacts", "importChats", "nope"], timeoutMs: 800, importIdleMs: 800, ...over
}) as any;

beforeAll(async () => {
  process.env.INTERNAL_API_SECRET = SECRET;
  const router = express.Router();
  router.post("/provider/:method", providerCallHandler({
    provider: real, isLeader: () => leader,
    loadWhatsapp: async id => (id === 404 ? null : { id }),
    historyMark: (id, on) => { marks.push([id, on]); }
  }));
  const app = buildInternalApp(router);
  server = http.createServer(app);
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`;
});
afterAll(() => { server.close(); });
afterEach(() => { calls.length = 0; marks.length = 0; leader = true; });

describe("cliente do provedor QR (contêiner api) falando com o servidor interno (contêiner whatsapp)", () => {
  it("uma operação vai e volta com o mesmo resultado, e o argumento chega inteiro", async () => {
    const out = await remote().sendMessage(7, "5569@c.us", "Olá", { linkPreview: false, quotedMessageId: "Q1" });
    expect(out).toMatchObject({ id: "M1", body: "Olá", ack: 1 });
    expect(calls[0]).toEqual({ method: "sendMessage", args: [7, "5569@c.us", "Olá", { linkPreview: false, quotedMessageId: "Q1" }] });
  });

  it("init leva só o id e o servidor lê a linha; uma conexão que não existe devolve o erro de sempre", async () => {
    await remote().init({ id: 12, name: "x" });
    expect(calls[0]).toEqual({ method: "init", args: [12] });
    await expect(remote().init({ id: 404 })).rejects.toMatchObject({ message: "ERR_NO_WAPP_FOUND", statusCode: 404 });
  });

  it("o erro de negócio chega como AppError, com o código, a situação e os dados; um erro comum chega como Error", async () => {
    await expect(remote().checkNumber(1, "0")).rejects.toMatchObject({ message: "ERR_WAPP_INVALID_CONTACT", statusCode: 400, data: { number: "0" } });
    const err = await remote().checkNumber(1, "boom").catch((e: any) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe("browser crashed");
    expect(err).not.toBeInstanceOf(AppError);
  });

  it("segredo errado: 401 do outro lado vira ERR_WHATSAPP_UNAVAILABLE (nada foi feito) e o segredo nunca vai para o log", async () => {
    logged.length = 0;
    const wrong = remote({ secret: () => "w".repeat(40) });
    await expect(wrong.sendMessage(1, "a", "b")).rejects.toMatchObject({ message: "ERR_WHATSAPP_UNAVAILABLE", statusCode: 503 });
    expect(calls).toHaveLength(0);
    await expect(remote({ secret: () => "" }).sendMessage(1, "a", "b")).rejects.toMatchObject({ message: "ERR_WHATSAPP_UNAVAILABLE" });
    expect(logged.join("\n")).not.toContain("w".repeat(40));
    expect(logged.join("\n")).not.toContain(SECRET);
  });

  it("sem segredo no cabeçalho o servidor interno responde 401 a qualquer rota, antes de ler o corpo", async () => {
    const res = await fetch(`${base}/internal/provider/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: [1, "a", "b"] }) });
    expect(res.status).toBe(401);
    const other = await fetch(`${base}/qualquer`, { method: "GET" });
    expect(other.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("demora demais: ERR_WHATSAPP_TIMEOUT (o envio pode ter saído: fica incerto, nunca é tratado como recusa)", async () => {
    const started = Date.now();
    await expect(remote().slow()).rejects.toMatchObject({ message: "ERR_WHATSAPP_TIMEOUT", statusCode: 504 });
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it("contêiner fora do ar (porta fechada): ERR_WHATSAPP_UNAVAILABLE depressa, sem travar", async () => {
    const closed = await new Promise<number>(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = (s.address() as net.AddressInfo).port; s.close(() => r(p)); }); });
    const down = remote({ baseUrl: `http://127.0.0.1:${closed}` });
    const started = Date.now();
    await expect(down.sendMessage(1, "a", "b")).rejects.toMatchObject({ message: "ERR_WHATSAPP_UNAVAILABLE", statusCode: 503 });
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("contêiner que ainda não é o líder (ou perdeu o trava): 503 e nada é feito, nem abrir sessão", async () => {
    leader = false;
    await expect(remote().init({ id: 3 })).rejects.toMatchObject({ message: "ERR_WHATSAPP_UNAVAILABLE" });
    await expect(remote().sendMessage(1, "a", "b")).rejects.toMatchObject({ message: "ERR_WHATSAPP_UNAVAILABLE" });
    expect(calls).toHaveLength(0);
  });

  it("só chama o que o provedor real tem: nome inventado, herdado e protótipo dão 404", async () => {
    await expect(remote().nope()).rejects.toMatchObject({ message: "ERR_NOT_FOUND" });
    for (const name of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
      const res = await fetch(`${base}/internal/provider/${name}`, { method: "POST", headers: { "content-type": "application/json", "x-internal-secret": SECRET }, body: "{}" });
      expect(res.status).toBe(404);
    }
    expect(calls).toHaveLength(0);
  });

  it("removeSession não espera: volta na hora e o servidor recebe", async () => {
    expect(remote().removeSession(9)).toBeUndefined();
    await vi.waitFor(() => expect(calls).toEqual([{ method: "removeSession", args: [9] }]));
  });

  it("arquivo dentro do volume compartilhado vai por caminho; fora dele vai dentro do pedido, byte a byte", async () => {
    const shared = fs.mkdtempSync(path.join(os.tmpdir(), "p7-shared-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "p7-outside-"));
    const inside = path.join(shared, "a.pdf");
    const elsewhere = path.join(outside, "b.pdf");
    fs.writeFileSync(inside, "dentro");
    const bytes = Buffer.from([0, 1, 2, 250, 251, 252, 255]);
    fs.writeFileSync(elsewhere, bytes);
    const provider = remote({ sharedDir: shared });
    const byPath = await provider.sendMedia(1, "x", { filename: "a.pdf", mimetype: "application/pdf", path: inside });
    expect(byPath).toMatchObject({ path: inside, size: -1 });
    const inline = await provider.sendMedia(1, "x", { filename: "b.pdf", mimetype: "application/pdf", path: elsewhere });
    expect(inline).toMatchObject({ path: null, size: bytes.length });
    expect(Buffer.from(calls[1].args[2].data).equals(bytes)).toBe(true);
    const direct = await provider.sendMedia(1, "x", { filename: "c", mimetype: "image/png", data: bytes });
    expect(direct.size).toBe(bytes.length);
  });

  describe("cópia do histórico em linhas (importChats)", () => {
    it("entrega cada conversa na ordem, o andamento e o resumo; o servidor marca a cópia como em andamento e desmarca", async () => {
      const seen: string[] = [];
      const progress: number[][] = [];
      const summary = await remote().importChats(5, { perChat: 10 }, async (c: any) => { await new Promise(r => setTimeout(r, 20)); seen.push(c.chatId); }, (d: number, t: number) => progress.push([d, t]));
      expect(seen).toEqual(["c1", "c2", "c3"]);
      expect(progress).toEqual([[1, 3], [2, 3], [3, 3]]);
      expect(summary).toEqual({ phoneTotal: 3, considered: 3, empty: 0, failed: 0 });
      expect(marks).toEqual([[5, true], [5, false]]);
    });

    it("um erro do provedor no meio chega com o mesmo código, depois das conversas que já vieram", async () => {
      const seen: string[] = [];
      const viaImport = createRemoteProvider({ baseUrl: base, secret: () => SECRET, methods: ["importChats"], timeoutMs: 800 }) as any;
      // the same route with another real method: the name is "importChats" on the wire, so swap the real one for this case
      const original = real.importChats;
      real.importChats = real.importFails;
      try {
        await expect(viaImport.importChats(5, {}, async (c: any) => { seen.push(c.chatId); })).rejects.toMatchObject({ message: "ERR_HISTORY_COPY_OFF", statusCode: 409 });
      } finally { real.importChats = original; }
      expect(seen).toEqual(["c1"]);
      expect(marks).toEqual([[5, true], [5, false]]);
    });

    it("um erro de quem recebe a conversa (o gravar no banco falhou) interrompe e chega ao chamador", async () => {
      await expect(remote().importChats(5, {}, async () => { throw new Error("gravar falhou"); })).rejects.toThrow("gravar falhou");
    });

    it("sem líder: 503 antes de qualquer linha", async () => {
      leader = false;
      await expect(remote().importChats(5, {}, async () => undefined)).rejects.toMatchObject({ message: "ERR_WHATSAPP_UNAVAILABLE" });
    });
  });
});
