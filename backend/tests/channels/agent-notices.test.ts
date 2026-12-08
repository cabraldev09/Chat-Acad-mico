import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Avisos gerais para os agentes de IA: texto curto, por polo (ou todos), com prazo de no máximo 72 horas. A coordenação só cria e
// encerra avisos dos seus polos; o agente só recebe os avisos válidos agora e do polo da conversa (dados fictícios).
const HOUR = 3600000;
let rows: any[] = [];
const create = vi.fn(async (v: any) => ({ id: 99, ...v }));
vi.mock("../../src/models/AgentNotice", () => ({
  default: {
    findAll: async (q: any) => {
      const now = q?.where?.startsAt ? Object.getOwnPropertySymbols(q.where.startsAt).map(s => q.where.startsAt[s])[0] : null;
      return rows.filter(r => !now || (r.startsAt <= now && r.endsAt > now));
    },
    findByPk: async (id: number) => rows.find(r => r.id === Number(id)) || null,
    create: (v: any) => create(v)
  }
}));
vi.mock("../../src/models/Queue", () => ({ default: { findByPk: async (id: number) => (id === 50 ? { id: 50, poloId: 3 } : null) } }));
vi.mock("../../src/models/Lead", () => ({ default: { findOne: async (q: any) => (q.where.contactId === 70 ? { id: 1, poloId: 8 } : null) } }));
vi.mock("../../src/models/Whatsapp", () => ({ default: { findByPk: async () => null } }));
vi.mock("../../src/models/PoloMember", () => ({ default: { findAll: async (q: any) => (q.where.userId === 2 ? [{ poloId: 3 }] : []) } }));

import { activeNoticesForTicket, cleanNotice, createNotice, endNotice, noticesBlock, noticesForUser } from "../../src/services/AiServices/AgentNotices";
import isManager from "../../src/middleware/isManager";

const at = (h: number) => new Date(Date.now() + h * HOUR);
const row = (id: number, text: string, poloIds: number[] | null, startsH: number, endsH: number, extra: any = {}) => {
  const r: any = { id, text, poloIds, institutionId: null, startsAt: at(startsH), endsAt: at(endsH), endedAt: null, ...extra };
  r.update = async (v: any) => Object.assign(r, v);
  return r;
};

beforeEach(() => { rows = []; create.mockClear(); });

describe("regras do aviso", () => {
  it("texto obrigatório e até 500 caracteres; prazo de no máximo 72 horas e no futuro", () => {
    expect(() => cleanNotice({ text: "  ", endsAt: at(2) })).toThrow(expect.objectContaining({ message: "ERR_NOTICE_TEXT" }));
    expect(() => cleanNotice({ text: "x".repeat(501), endsAt: at(2) })).toThrow(expect.objectContaining({ message: "ERR_NOTICE_TEXT" }));
    expect(() => cleanNotice({ text: "Sistema de provas fora do ar", endsAt: at(73) })).toThrow(expect.objectContaining({ message: "ERR_NOTICE_PERIOD" }));
    expect(() => cleanNotice({ text: "Sistema de provas fora do ar", endsAt: at(-1) })).toThrow(expect.objectContaining({ message: "ERR_NOTICE_PERIOD" }));
    expect(() => cleanNotice({ text: "Aviso", startsAt: at(5), endsAt: at(4) })).toThrow(expect.objectContaining({ message: "ERR_NOTICE_PERIOD" }));
    const ok = cleanNotice({ text: " Sistema de provas fora do ar até 18h. ", poloIds: [3, "3", 0, -1], endsAt: at(72) });
    expect(ok.text).toBe("Sistema de provas fora do ar até 18h.");
    expect(ok.poloIds).toEqual([3]);
    expect(cleanNotice({ text: "Para todos", poloIds: [], endsAt: at(1) }).poloIds).toBeNull();
  });
});

describe("quem pode", () => {
  it("consultor e tutor recebem 403 nas rotas de avisos e de IA fora do ar", () => {
    for (const role of ["consultor", "tutor"]) {
      expect(() => isManager({ user: { id: 5, profile: "user", role } } as any, {} as any, () => undefined)).toThrow(expect.objectContaining({ statusCode: 403 }));
    }
    const routes = fs.readFileSync(path.join(__dirname, "../../src/routes/extraRoutes.ts"), "utf8");
    for (const line of ['r.get("/agent-notices", isAuth, isManager', 'r.post("/agent-notices", isAuth, isManager', 'r.put("/agent-notices/:id/end", isAuth, isManager', 'r.get("/ai-outage", isAuth, isManager']) {
      expect(routes).toContain(line);
    }
  });
  it("coordenação só cria aviso para os seus polos (nunca para todos nem para outro polo)", async () => {
    const body = { text: "Aviso", endsAt: at(3) };
    await expect(createNotice({ ...body, poloIds: [9] }, 2, [3])).rejects.toMatchObject({ message: "ERR_NOTICE_POLO", statusCode: 403 });
    await expect(createNotice({ ...body, poloIds: [] }, 2, [3])).rejects.toMatchObject({ statusCode: 403 });
    await createNotice({ ...body, poloIds: [3] }, 2, [3]);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ poloIds: [3], createdBy: 2 }));
    // the administration: any polo, or all of them
    await createNotice({ ...body, poloIds: [] }, 1, null);
    expect(create).toHaveBeenLastCalledWith(expect.objectContaining({ poloIds: null, createdBy: 1 }));
  });
  it("coordenação não encerra aviso de outro polo nem o de todos os polos", async () => {
    rows = [row(1, "De outro polo", [9], -1, 5), row(2, "De todos", null, -1, 5), row(3, "Do polo", [3], -1, 5)];
    await expect(endNotice(1, 2, [3])).rejects.toMatchObject({ statusCode: 404 });
    await expect(endNotice(2, 2, [3])).rejects.toMatchObject({ message: "ERR_NOTICE_POLO", statusCode: 403 });
    const ended = await endNotice(3, 2, [3]);
    expect(ended.endedAt).toBeInstanceOf(Date);
    expect(ended.endsAt.getTime()).toBeLessThanOrEqual(Date.now());
  });
});

describe("o que o agente e a Caixa recebem", () => {
  it("aviso vencido ou ainda não começado fica fora do prompt", async () => {
    rows = [row(1, "Vencido", null, -5, -1), row(2, "Futuro", null, 2, 5), row(3, "Valendo", null, -1, 5)];
    const texts = await activeNoticesForTicket({ id: 1, contactId: 71, queueId: null, whatsappId: null } as any);
    expect(texts).toEqual(["Valendo"]);
    const block = noticesBlock(texts) as string;
    expect(block).toContain("Avisos da equipe válidos agora:");
    expect(block).toContain("- Valendo");
    expect(block).toContain("não mande o aviso sem motivo");
    expect(noticesBlock([])).toBeNull();
  });
  it("aviso de polo só vale para as conversas daquele polo (pela fila ou pelo lead)", async () => {
    rows = [row(1, "Polo 3", [3], -1, 5), row(2, "Polo 8", [8], -1, 5), row(3, "Polo 9", [9], -1, 5), row(4, "Todos", null, -1, 5)];
    expect(await activeNoticesForTicket({ id: 1, contactId: 71, queueId: 50 } as any)).toEqual(["Polo 3", "Todos"]);
    expect(await activeNoticesForTicket({ id: 2, contactId: 70, queueId: null } as any)).toEqual(["Polo 8", "Todos"]);
    expect(await activeNoticesForTicket({ id: 3, contactId: 71, queueId: null } as any)).toEqual(["Todos"]);
  });
  it("a Caixa mostra os avisos dos polos da pessoa; a administração vê todos", async () => {
    rows = [row(1, "Polo 3", [3], -1, 5), row(2, "Polo 9", [9], -1, 5), row(3, "Todos", null, -1, 5)];
    expect((await noticesForUser({ id: 2, profile: "user", role: "consultor" })).map(n => n.text)).toEqual(["Polo 3", "Todos"]);
    expect((await noticesForUser({ id: 1, profile: "admin", role: "admin" })).map(n => n.text)).toEqual(["Polo 3", "Polo 9", "Todos"]);
  });
});
