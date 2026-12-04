import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

// ESP-021 2C: the AI stays out of the conversation for 48 h after a slip (criterion 73) and the area never reaches the SIAA (criterion 69)
const count = vi.fn();
vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/providers/WhatsApp", () => ({ whatsappProvider: () => ({}) }));
vi.mock("../../src/models/BilletSend", () => ({ default: { count: (...a: any[]) => count(...a) } }));

import { recentBilletTo } from "../../src/services/BilletServices/QrQueue";

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, "../..", p), "utf8");
beforeEach(() => { count.mockReset(); });

describe("IA fora por 48 h depois do boleto (C-05, critério 73)", () => {
  it("conta só os boletos enviados a este contato por este número nas últimas 48 h", async () => {
    count.mockResolvedValue(1);
    const before = Date.now();
    expect(await recentBilletTo(7, 3)).toBe(true);
    const where = count.mock.calls[0][0].where;
    expect(where.contactId).toBe(7);
    expect(where.whatsappId).toBe(3);
    const since = (Object.values(Object.getOwnPropertySymbols(where.sentAt).map(s => where.sentAt[s]))[0] as Date).getTime();
    expect(before - since).toBeGreaterThanOrEqual(48 * 3600 * 1000 - 5);
    expect(before - since).toBeLessThan(48 * 3600 * 1000 + 5000);
  });
  it("depois de 48 h (nenhum envio na janela) a regra normal volta; sem contato ou número, nada é bloqueado", async () => {
    count.mockResolvedValue(0);
    expect(await recentBilletTo(7, 3)).toBe(false);
    expect(await recentBilletTo(null, 3)).toBe(false);
    expect(await recentBilletTo(7, undefined)).toBe(false);
    expect(count).toHaveBeenCalledTimes(1);
  });
  it("a trava vem antes de qualquer robô (fluxo, chatbot, agente de IA) e a conversa fica na fila humana", () => {
    const src = read("src/services/AutomationServices/RunInboundAutomation.ts");
    const main = src.slice(src.indexOf("const RunInboundAutomation = async"));
    const gate = main.indexOf("m.recentBilletTo(ticket.contactId, ticket.whatsappId)");
    expect(gate).toBeGreaterThan(0);
    const gateEnd = main.indexOf("return;", gate);
    for (const call of ["findAgentForTicket(ticket)", "findDedicatedAgent(ticket)", "runAiForTicket(", "commercialAgentForTicket("]) {
      const at = main.indexOf(call);
      if (at >= 0) expect(at).toBeGreaterThan(gateEnd);
    }
    // nothing assigns the ticket or changes its status on the way out: it stays pending for a person
    expect(main.slice(gate, gateEnd)).not.toMatch(/update\(|status/);
  });
});

describe("a área Boletos não acessa o SIAA (critério 69)", () => {
  const files = [
    ...fs.readdirSync(path.resolve(__dirname, "../../src/services/BilletServices")).map(f => `src/services/BilletServices/${f}`),
    "src/controllers/BilletController.ts",
    "src/routes/billetRoutes.ts"
  ];
  it("nenhum cliente HTTP, navegador ou endereço externo nos serviços, no controlador e nas rotas", () => {
    for (const f of files) {
      const src = read(f);
      expect(src, f).not.toMatch(/from "(axios|node-fetch|puppeteer[^"]*|playwright[^"]*|got|undici)"|require\("(axios|node-fetch|puppeteer|https?)"\)|from "https?"|\bfetch\(/);
      expect(src, f).not.toMatch(/https?:\/\/(?!localhost)/i);
    }
  });
  it("a única tarefa de fundo dos boletos é a fila do QR, que lê só o banco e o PDF já importado", () => {
    const boot = read("src/bootTasks.ts");
    expect(boot.match(/\w*Billet\w*/gi)?.filter(x => x !== "startBilletQrQueue") ?? []).toEqual([]);
    const q = read("src/services/BilletServices/QrQueue.ts");
    expect(q).toMatch(/fullPathOf/);
    expect(q).not.toMatch(/siaa/i);
  });
  it("os PDFs entram só pelo zip enviado na tela", () => {
    const routes = read("src/routes/billetRoutes.ts");
    const pdfIn = routes.split("\n").filter(l => /\.post\(/.test(l) && /pdf/i.test(l));
    expect(pdfIn.length).toBeGreaterThan(0);
    for (const l of pdfIn) expect(l).toMatch(/upload|zip/i);
  });
});
