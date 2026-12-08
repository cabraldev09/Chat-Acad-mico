import { beforeEach, describe, expect, it, vi } from "vitest";
import { Op } from "sequelize";

// IA fora do ar: só falta de chave, chave recusada, saldo acabado ou provedor fora do ar marcam o estado do sistema; um erro de uma
// conversa só (pedido estranho, limite diário do agente) não marca. Quando a IA volta, só as conversas passadas à equipe por esse
// motivo, ainda abertas e sem atendente, voltam para a IA (dados fictícios).
const settings = new Map<string, string>();
const setSetting = vi.fn(async (key: string, value: string) => { settings.set(key, value); });
vi.mock("../../src/helpers/AppSettings", () => ({
  getSetting: async (key: string, fallback = "") => (settings.has(key) ? settings.get(key) : fallback),
  setSetting: (key: string, value: string) => setSetting(key, value)
}));
const emit = vi.fn();
vi.mock("../../src/libs/socket", () => ({ getIO: () => ({ emit }) }));
vi.mock("../../src/utils/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock("../../src/helpers/WorkerBeat", () => ({ beat: vi.fn() }));
const notifyManagers = vi.fn(async () => 1);
vi.mock("../../src/services/NotificationServices/Notify", () => ({ notifyManagers: (n: any) => notifyManagers(n) }));

let found: any[] = [];
const findAll = vi.fn(async () => found);
const ticketUpdate = vi.fn(async () => [1]);
vi.mock("../../src/models/Ticket", () => ({ default: { findAll: (q: any) => findAll(q), update: (v: any, q: any) => ticketUpdate(v, q) } }));
const agent = { id: 4, name: "Agente Teste", provider: "openai", active: true };
vi.mock("../../src/models/AiAgent", () => ({ default: { findByPk: async () => agent, findOne: async () => agent } }));

let probe: () => Promise<any> = async () => ({ text: "OK" });
const askOnce = vi.fn(async () => probe());
vi.mock("../../src/services/AiServices/RunAiAgent", () => ({ askOnce: (...a: any[]) => (askOnce as any)(...a), resolveKey: async () => "chave-ficticia" }));
const resumeAfterOutage = vi.fn(async () => undefined);
vi.mock("../../src/services/AutomationServices/RunInboundAutomation", () => ({ resumeAfterOutage: (id: number) => resumeAfterOutage(id) }));

import { OUTAGE_HANDOFF, noteAiFailure, outageReasonOf, readOutage, tickOutage } from "../../src/services/AiServices/Outage";

const http = (status: number, message = "", extra: any = {}) => Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data: { error: { message, ...extra } } } });

beforeEach(() => {
  settings.clear();
  setSetting.mockClear(); emit.mockClear(); notifyManagers.mockClear(); findAll.mockClear(); ticketUpdate.mockClear(); askOnce.mockClear(); resumeAfterOutage.mockClear();
  found = [];
  probe = async () => ({ text: "OK" });
});

describe("o que conta como IA fora do ar", () => {
  it("sem chave, chave recusada, sem saldo e provedor fora do ar contam", () => {
    expect(outageReasonOf(new Error("ERR_AI_NO_API_KEY"))?.code).toBe("no_key");
    expect(outageReasonOf(http(401, "invalid x-api-key"))?.code).toBe("key_refused");
    expect(outageReasonOf(http(403, "permission denied"))?.code).toBe("key_refused");
    expect(outageReasonOf(http(429, "You exceeded your current quota, please check your plan and billing details"))?.code).toBe("no_balance");
    expect(outageReasonOf(http(503, "overloaded"))?.code).toBe("provider_down");
    expect(outageReasonOf(http(500))?.text).toMatch(/fora do ar/);
  });
  it("erro de uma conversa só não conta", () => {
    expect(outageReasonOf(new Error("ERR_AI_NO_HISTORY"))).toBeNull();
    expect(outageReasonOf(new Error("ERR_AI_TOKEN_CAP"))).toBeNull();
    expect(outageReasonOf(http(429, "Rate limit reached for requests"))).toBeNull();
    expect(outageReasonOf(http(400, "messages: text content blocks must be non-empty"))).toBeNull();
    expect(outageReasonOf(new TypeError("Cannot read properties of undefined"))).toBeNull();
  });
  it("a falha de chave marca o estado uma vez, com o início guardado; a falha de conversa não marca", async () => {
    expect(await noteAiFailure(agent as any, new Error("ERR_AI_NO_HISTORY"))).toBeNull();
    expect(setSetting).not.toHaveBeenCalled();
    expect(await readOutage()).toBeNull();

    const first = await noteAiFailure(agent as any, http(401, "invalid key"));
    expect(first?.code).toBe("key_refused");
    const outage = await readOutage();
    expect(outage).toMatchObject({ code: "key_refused", provider: "openai", agentId: 4 });
    expect(emit).toHaveBeenCalledWith("aiOutage", expect.objectContaining({ active: true }));

    // the second failure keeps when it started
    await new Promise(r => setTimeout(r, 5));
    await noteAiFailure(agent as any, http(503));
    const again = await readOutage();
    expect(again?.since).toBe(outage?.since);
    expect(again?.code).toBe("provider_down");
  });
});

describe("a IA voltou", () => {
  it("sem estado de falha, nada é testado", async () => {
    await tickOutage();
    expect(askOnce).not.toHaveBeenCalled();
  });

  it("o teste ainda falha: o estado continua e nenhuma conversa volta", async () => {
    await noteAiFailure(agent as any, http(429, "insufficient_quota: check your billing"));
    probe = async () => { throw http(429, "insufficient_quota: check your billing"); };
    await tickOutage();
    expect(await readOutage()).not.toBeNull();
    expect(findAll).not.toHaveBeenCalled();
    expect(resumeAfterOutage).not.toHaveBeenCalled();
  });

  it("o limite de gasto impede o teste: o estado continua (nada é gasto além do limite)", async () => {
    await noteAiFailure(agent as any, http(500));
    probe = async () => { throw new Error("ERR_AI_TOKEN_CAP"); };
    await tickOutage();
    expect(await readOutage()).not.toBeNull();
    expect(resumeAfterOutage).not.toHaveBeenCalled();
  });

  it("o teste passa: limpa o estado, avisa a gestão e devolve à IA só as conversas sem atendente e com o motivo da falha", async () => {
    await noteAiFailure(agent as any, http(401));
    const since = (await readOutage())!.since;
    found = [{ id: 11, userId: null }, { id: 12, userId: 7 }, { id: 13, userId: null }];
    await tickOutage();

    expect(await readOutage()).toBeNull();
    const where = (findAll.mock.calls[0] as any)[0].where;
    expect(where.handoffReason).toBe(OUTAGE_HANDOFF);
    expect(where.userId).toEqual({ [Op.is]: null });
    expect(where.status).toEqual({ [Op.ne]: "closed" });
    expect(where.handoffAt[Op.gte].toISOString()).toBe(since);
    // a ticket with an attendant is never touched, even if the query returned it
    expect(resumeAfterOutage.mock.calls.map(c => c[0])).toEqual([11, 13]);
    const guard = (ticketUpdate.mock.calls[0] as any)[1].where;
    expect(guard.userId).toEqual({ [Op.is]: null });
    expect((ticketUpdate.mock.calls[0] as any)[0]).toMatchObject({ aiActive: true });
    expect(notifyManagers).toHaveBeenCalledWith(expect.objectContaining({ kind: "ai_outage", title: "A IA voltou a responder" }));
    expect(emit).toHaveBeenCalledWith("aiOutage", { active: false });
  });

  it("uma conversa que alguém assumiu entre a busca e a volta fica com a pessoa", async () => {
    await noteAiFailure(agent as any, http(500));
    found = [{ id: 21, userId: null }];
    ticketUpdate.mockResolvedValueOnce([0] as any);
    await tickOutage();
    expect(resumeAfterOutage).not.toHaveBeenCalled();
  });
});

describe("o agente usa o estado", () => {
  it("a falha do agente passa a conversa com o motivo da IA fora do ar só quando o estado foi marcado; os avisos entram na parte que muda do prompt", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const src = fs.readFileSync(path.join(__dirname, "../../src/services/AiServices/RunAiAgent.ts"), "utf8");
    const catchPart = src.slice(src.indexOf("} catch (err) {", src.indexOf("const answerTicket")));
    expect(catchPart).toContain("const outage = await noteAiFailure(agent, err)");
    expect(catchPart).toContain('outage ? "ia_indisponivel" : "sem_resposta"');
    const dynamic = src.slice(src.indexOf("const dynamicText = ["), src.indexOf("const safeDynamicText"));
    expect(dynamic).toContain("notices,");
    expect(src).toContain("noticesBlock(await activeNoticesForTicket(");
  });
});
