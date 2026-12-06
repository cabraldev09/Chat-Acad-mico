import { describe, expect, it, vi } from "vitest";

// the coordination (user 5) is in polo 10, with the people 2 and 3
vi.mock("../../src/models/PoloMember", () => ({
  default: {
    findAll: vi.fn(async ({ where }: any) => {
      const rows = [{ userId: 5, poloId: 10 }, { userId: 2, poloId: 10 }, { userId: 3, poloId: 10 }, { userId: 1, poloId: 20 }];
      if (where.userId !== undefined) return rows.filter(r => r.userId === where.userId);
      const polos = (where.poloId && where.poloId[Object.getOwnPropertySymbols(where.poloId)[0]]) || [];
      return rows.filter(r => polos.includes(r.poloId));
    })
  }
}));
vi.mock("../../src/models/TaskTemplate", () => ({ default: {} }));
vi.mock("../../src/models/LeadTask", () => ({ default: {} }));
vi.mock("../../src/database", () => ({ default: { query: vi.fn() } }));
vi.mock("../../src/models/Lead", () => ({ default: {} }));
vi.mock("../../src/models/Contact", () => ({ default: {} }));
vi.mock("../../src/models/Payment", () => ({ default: {} }));
vi.mock("../../src/models/Proposal", () => ({ default: {} }));
vi.mock("../../src/models/Queue", () => ({ default: { findAll: async () => [] } }));
vi.mock("../../src/models/UserQueue", () => ({ default: { findAll: async () => [] } }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: async (_k: string, d = "") => d, setSetting: async () => undefined }));

import { assertTemplateScope, cleanTemplate } from "../../src/controllers/TaskTemplateController";

const req = (id: number, role: string) => ({ user: { id: String(id), profile: role === "admin" ? "admin" : "user", role } } as any);

describe("rotina: o modelo de tarefa", () => {
  it("limpa o que veio: título obrigatório, hora HH:MM, perfis conhecidos, números", () => {
    const t = cleanTemplate({ title: "  Conferir a fila  ", note: " ", type: "xx", priority: "low", dueTime: "08:15", roles: ["consultor", "hacker"], userIds: ["2", "x", 3], poloIds: [10], active: false, position: "3" });
    expect(t).toEqual({ title: "Conferir a fila", note: null, type: "outro", priority: "low", dueTime: "08:15", roles: ["consultor"], userIds: [2, 3], poloIds: [10], active: false, position: 3 });
  });
  it("sem título, hora errada ou sem ninguém para receber: recusa", () => {
    expect(() => cleanTemplate({ title: "", roles: ["consultor"] })).toThrow(expect.objectContaining({ message: "ERR_TASK_TEMPLATE_TITLE" }));
    expect(() => cleanTemplate({ title: "A", dueTime: "25:00", roles: ["consultor"] })).toThrow(expect.objectContaining({ message: "ERR_TASK_TEMPLATE_TIME" }));
    expect(() => cleanTemplate({ title: "A", roles: [], userIds: [], poloIds: [] })).toThrow(expect.objectContaining({ message: "ERR_TASK_TEMPLATE_TARGET" }));
    expect(() => cleanTemplate({ title: "A", roles: ["consultor"], priority: "urgente" })).toThrow(expect.objectContaining({ message: "ERR_TASK_PRIORITY" }));
  });
});

describe("rotina: a coordenação só mira os seus polos", () => {
  it("a administração mira qualquer um", async () => {
    await expect(assertTemplateScope(req(1, "admin"), { roles: ["consultor"], userIds: [9], poloIds: [] })).resolves.toBeUndefined();
  });
  it("coordenação: polos e pessoas dos seus polos passam", async () => {
    await expect(assertTemplateScope(req(5, "coordenacao"), { roles: ["consultor"], userIds: [2], poloIds: [10] })).resolves.toBeUndefined();
  });
  it("coordenação: polo de fora, pessoa de fora ou perfil sem polo é recusado", async () => {
    await expect(assertTemplateScope(req(5, "coordenacao"), { roles: [], userIds: [], poloIds: [20] })).rejects.toMatchObject({ message: "ERR_NO_PERMISSION" });
    await expect(assertTemplateScope(req(5, "coordenacao"), { roles: [], userIds: [1], poloIds: [] })).rejects.toMatchObject({ message: "ERR_NO_PERMISSION" });
    await expect(assertTemplateScope(req(5, "coordenacao"), { roles: ["consultor"], userIds: [], poloIds: [] })).rejects.toMatchObject({ message: "ERR_NO_PERMISSION" });
  });
});
