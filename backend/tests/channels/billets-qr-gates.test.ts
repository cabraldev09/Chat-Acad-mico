import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

// ESP-021 2C: the AI stays out of the conversation for 48 h after a slip (criterion 73) and the area never reaches the SIAA (criterion 69)
const count = vi.fn();
const findOne = vi.fn();
const update = vi.fn();
vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/providers/WhatsApp", () => ({ whatsappProvider: () => ({}) }));
vi.mock("../../src/models/BilletSend", () => ({ default: { count: (...a: any[]) => count(...a), findOne: (...a: any[]) => findOne(...a), update: (...a: any[]) => update(...a) } }));

import { billetEchoOf, recentBilletTo } from "../../src/services/BilletServices/QrQueue";
import { inBilletQuiet } from "../../src/services/BilletServices/Conversation";

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, "../..", p), "utf8");
beforeEach(() => { count.mockReset(); findOne.mockReset(); update.mockReset(); });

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
  it("as tarefas de fundo dos boletos são a fila do QR (lê só o banco e o PDF já importado) e o aviso das janelas de coleta (só banco, sino e e-mail)", () => {
    const boot = read("src/bootTasks.ts");
    expect(boot.match(/\w*Billet\w*/gi)?.filter(x => x !== "startBilletQrQueue" && x !== "startBilletCollectAlerts") ?? []).toEqual([]);
    // ESP-024 PR 3b: nada do SIAA a partir do servidor; o aviso das janelas não usa cliente de rede nem navegador
    expect(read("src/workers/BilletCollectAlerts.ts")).not.toMatch(/axios|puppeteer|playwright|fetch\(|https?:\/\//i);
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

describe("eco do boleto falha fechado (P-01)", () => {
  it("erro na conferência → o arquivo não é guardado", async () => {
    findOne.mockRejectedValue(new Error("db down"));
    expect(await billetEchoOf(3, 7, "M1", "boleto-2027-01.pdf")).toEqual({ send: null, hold: true });
  });
  it("eco não reconhecido com um boleto saindo pelo número → não guarda e não vira boleto de outro aluno", async () => {
    findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 1, contactId: 8, billetId: 5 });
    expect(await billetEchoOf(3, 7, "M1", "documento.pdf")).toEqual({ send: null, hold: true });
    expect(update).not.toHaveBeenCalled();
  });
  it("sem boleto saindo pelo número → mídia comum, guardada como sempre", async () => {
    findOne.mockResolvedValue(null);
    expect(await billetEchoOf(3, 7, "M1", "foto.jpg")).toEqual({ send: null, hold: false });
  });
  it("reconhecido pelo id ou pelo envio aberto do mesmo aluno → é o boleto", async () => {
    const row = { id: 1, contactId: 7, billetId: 5 };
    findOne.mockResolvedValueOnce(row);
    expect(await billetEchoOf(3, 7, "M1", null)).toEqual({ send: row, hold: true });
    findOne.mockResolvedValueOnce(null).mockResolvedValueOnce(row);
    update.mockResolvedValue([1]);
    expect(await billetEchoOf(3, 7, "M2", "x.pdf")).toEqual({ send: row, hold: true });
  });
  it("no evento: erro → não guarda; guardar só no caminho comum; sem webhook e sem nova tentativa de baixar", () => {
    const h = read("src/handlers/handleWhatsappEvents.ts");
    expect(h).toMatch(/\.catch\(\(\) => \(\{ send: null, hold: true \}\)\)/);
    const hold = h.indexOf("} else if (echo.hold) {");
    expect(hold).toBeGreaterThan(0);
    expect(hold).toBeLessThan(h.indexOf("const filename = await saveMediaFile(mediaPayload)"));
    expect(h).toMatch(/CreateMessageService\(\{ messageData, noWebhook: echo\.hold \}\)/);
    expect(h).toMatch(/!mediaPayload && !echo\.hold\) retryMediaLater/);
  });
  it("marcar o boleto zera o mediaUrl e apaga a cópia pública; o getter nunca assina link de boleto", () => {
    const c = read("src/services/BilletServices/Conversation.ts");
    expect(c).toMatch(/fs\.rmSync\(insideFolder\(PUBLIC_DIR, path\.basename/);
    expect(c).toMatch(/financeBilletId: billetId, mediaUrl: null/);
    expect(read("src/services/BilletServices/QrQueue.ts")).toMatch(/await markBilletMessage\(id, billet\.id\)/);
    const m = read("src/models/Message.ts");
    const getter = m.slice(m.indexOf("get mediaUrl()"), m.indexOf("signedFileUrl(", m.indexOf("get mediaUrl()")));
    expect(getter).toMatch(/getDataValue\("financeBilletId"\)\) return null/);
  });
});

describe("webhook, IA e saídas (P-02, P-03, A, B, P-04)", () => {
  it("P-02: nenhum webhook de mensagem para boleto", () => {
    const c = read("src/services/MessageServices/CreateMessageService.ts");
    const skip = c.indexOf("if (noWebhook || (message as any).financeBilletId) return message;");
    expect(skip).toBeGreaterThan(0);
    expect(skip).toBeLessThan(c.indexOf("dispatchWebhook(message.fromMe"));
  });
  it("P-03: respostas do aluno nas 48 h depois do boleto ficam fora da IA", () => {
    const sent = new Date("2027-01-10T12:00:00Z").getTime();
    const w: [number, number][] = [[sent, sent + 48 * 3600 * 1000]];
    expect(inBilletQuiet(w, { fromMe: false, createdAt: new Date(sent + 3600 * 1000) })).toBe(true);
    expect(inBilletQuiet(w, { fromMe: false, createdAt: new Date(sent + 49 * 3600 * 1000) })).toBe(false);
    expect(inBilletQuiet(w, { fromMe: false, createdAt: new Date(sent - 1000) })).toBe(false);
    expect(inBilletQuiet(w, { fromMe: true, createdAt: new Date(sent + 1000) })).toBe(false);
    expect(inBilletQuiet([], { fromMe: false, createdAt: new Date(sent + 1000) })).toBe(false);
    expect(read("src/services/TutoriaServices/Issues.ts")).toMatch(/\.filter\(m => !inBilletQuiet\(quiet, m\)\)/);
    expect(read("src/services/AiServices/RunAiAgent.ts")).toMatch(/rows\.reverse\(\)\.filter\(r => !inBilletQuiet\(quiet, r\)\)/);
  });
  it("A: só um lote `enviando` envia", () => {
    const q = read("src/services/BilletServices/QrQueue.ts");
    const fn = q.slice(q.indexOf("const sendOne = async"));
    expect(fn.indexOf('if (batch.status !== "enviando")')).toBeGreaterThan(0);
    expect(fn.indexOf('if (batch.status !== "enviando")')).toBeLessThan(fn.indexOf("SendWhatsAppMedia("));
  });
  it("B: os lembretes da IA respeitam as 48 h; o acompanhamento comercial só cria tarefas, nunca envia", () => {
    expect(read("src/workers/AiReactivation.ts")).toMatch(/recentBilletTo\(ticket\.contactId, ticket\.whatsappId\)/);
    expect(read("src/services/AiServices/FollowUp.ts")).toMatch(/recentBilletTo\(ticket\.contactId, ticket\.whatsappId\)/);
    const f = read("src/workers/CommercialFollowUp.ts");
    expect(f).not.toMatch(/SendWhatsApp|deliver|whatsappProvider|SendMessage|Campaign/);
    expect(read("src/services/CrmServices/Tasks.ts")).not.toMatch(/SendWhatsApp|deliver|whatsappProvider/);
  });
  it("P-04: apagar a conexão ou o tutor tenta \"apagar para mim\" antes", () => {
    const w = read("src/controllers/WhatsAppController.ts");
    expect(w.indexOf("m.beforeDisconnect(existing.id)")).toBeGreaterThan(0);
    expect(w.indexOf("m.beforeDisconnect(existing.id)")).toBeLessThan(w.indexOf("await DeleteWhatsAppService(whatsappId)"));
    const u = read("src/services/UserServices/DeleteUserService.ts");
    expect(u.indexOf("m.beforeDisconnect(w.id)")).toBeGreaterThan(0);
    expect(u.indexOf("m.beforeDisconnect(w.id)")).toBeLessThan(u.indexOf("await user.destroy()"));
  });
});
