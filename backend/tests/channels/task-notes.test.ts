import { beforeEach, describe, expect, it, vi } from "vitest";

// the database: the query of the next task of each lead (one per page)
const query = vi.fn();
vi.mock("../../src/database", () => ({ default: { query: (...a: any[]) => query(...a) } }));
const findAll = vi.fn();
vi.mock("../../src/models/LeadTask", () => ({ default: { findAll: (...a: any[]) => findAll(...a) } }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: async (_k: string, d = "") => d, setSetting: async () => undefined }));
vi.mock("../../src/models/Lead", () => ({ default: { findOne: async () => null, findByPk: async () => null } }));
vi.mock("../../src/models/Contact", () => ({ default: { findByPk: async () => null, findAll: async () => [] } }));

import {
  attachNextTasks, canTouchTask, cleanTaskNote, cleanTaskPriority, compareOpenTasks, openTaskOrderSql, previewNote, taskGroupOf, touchableOpenTasks
} from "../../src/services/CrmServices/TaskRules";
import { redactQueueLead } from "../../src/helpers/LeadQueue";

const req = (id: number, role: string) => ({ user: { id: String(id), profile: role === "admin" ? "admin" : "user", role } } as any);

beforeEach(() => { query.mockReset(); findAll.mockReset(); });

describe("tarefa: anotação e prioridade", () => {
  it("a anotação vem sem espaços nas pontas; vazia vira nula; ausente não muda nada", () => {
    expect(cleanTaskNote("  levar a grade do curso  ")).toBe("levar a grade do curso");
    expect(cleanTaskNote("   ")).toBeNull();
    expect(cleanTaskNote(null)).toBeNull();
    expect(cleanTaskNote(undefined)).toBeUndefined();
  });
  it("anotação com mais de 1000 caracteres é recusada", () => {
    expect(cleanTaskNote("a".repeat(1000))).toHaveLength(1000);
    expect(() => cleanTaskNote("a".repeat(1001))).toThrow(expect.objectContaining({ message: "ERR_TASK_NOTE_TOO_LONG" }));
  });
  it("prioridade só alta, normal ou baixa; ausente fica no padrão", () => {
    expect(cleanTaskPriority("high")).toBe("high");
    expect(cleanTaskPriority("normal")).toBe("normal");
    expect(cleanTaskPriority("low")).toBe("low");
    expect(cleanTaskPriority(undefined, "normal")).toBe("normal");
    expect(cleanTaskPriority("", "normal")).toBe("normal");
    expect(cleanTaskPriority(undefined)).toBeUndefined();
    expect(() => cleanTaskPriority("urgent")).toThrow(expect.objectContaining({ message: "ERR_TASK_PRIORITY" }));
  });
  it("a prévia da anotação tem até 120 caracteres", () => {
    expect(previewNote("curta")).toBe("curta");
    expect(previewNote(null)).toBeNull();
    const long = previewNote("x".repeat(300)) as string;
    expect(long.length).toBeLessThanOrEqual(120);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("cartão do CRM: a próxima tarefa", () => {
  const lead = (id: number, extra: any = {}) => {
    const data: any = { id, name: `Lead ${id}`, ownerId: 9, ...extra };
    return { id, ...data, setDataValue: (k: string, v: any) => { data[k] = v; }, toJSON: () => ({ ...data }) };
  };
  it("uma consulta só para a página inteira, com a tarefa mais cedo de cada lead", async () => {
    query.mockResolvedValue([
      { id: 5, leadId: 1, title: "Mandar a proposta", note: "Ela pediu o valor com desconto de pontualidade", dueAt: "2026-12-04T20:00:00.000Z", priority: "high" },
    ]);
    const rows = [lead(1), lead(2)];
    await attachNextTasks(rows as any);
    expect(query).toHaveBeenCalledTimes(1);
    const sql = String(query.mock.calls[0][0]);
    expect(sql).toContain('DISTINCT ON (t."leadId")');
    expect(sql).toMatch(/"dueAt" ASC NULLS LAST/);
    expect(sql).toContain('"doneAt" IS NULL');
    expect(query.mock.calls[0][1].replacements.ids).toEqual([1, 2]);
    expect(rows[0].toJSON().nextTask).toEqual({ id: 5, title: "Mandar a proposta", note: "Ela pediu o valor com desconto de pontualidade", dueAt: "2026-12-04T20:00:00.000Z", priority: "high" });
    expect(rows[1].toJSON().nextTask).toBeNull();
  });
  it("página vazia não consulta nada", async () => {
    await attachNextTasks([]);
    expect(query).not.toHaveBeenCalled();
  });
  it("o consultor que não é dono (cartão da fila) não vê o texto da tarefa", async () => {
    query.mockResolvedValue([{ id: 5, leadId: 1, title: "Ligar sobre a bolsa", note: "segredo", dueAt: "2026-12-04T20:00:00.000Z", priority: "normal" }]);
    const rows = [lead(1, { ownerId: null })];
    await attachNextTasks(rows as any);
    const card = redactQueueLead(rows[0]);
    expect(card.nextTask).toBeUndefined();
    expect(JSON.stringify(card)).not.toContain("Ligar sobre a bolsa");
  });
});

describe("conversa: as tarefas abertas que a pessoa pode mexer", () => {
  it("só as que são dela, que ela criou ou sem responsável; no máximo 3", async () => {
    findAll.mockResolvedValue([
      { id: 1, title: "A", note: null, dueAt: new Date("2026-12-04T12:00:00Z"), priority: "normal", userId: 7, createdById: 1 },
      { id: 2, title: "B", note: "nota", dueAt: new Date("2026-12-04T13:00:00Z"), priority: "high", userId: 8, createdById: 8 },
      { id: 3, title: "C", note: null, dueAt: new Date("2026-12-04T14:00:00Z"), priority: "low", userId: null, createdById: 8 },
      { id: 4, title: "D", note: null, dueAt: new Date("2026-12-04T15:00:00Z"), priority: "normal", userId: 8, createdById: 7 },
      { id: 5, title: "E", note: null, dueAt: new Date("2026-12-04T16:00:00Z"), priority: "normal", userId: 7, createdById: 7 },
    ]);
    const out = await touchableOpenTasks(req(7, "consultor"), 10);
    expect(out.map(t => t.id)).toEqual([1, 3, 4]);
    expect(Object.keys(out[0]).sort()).toEqual(["dueAt", "id", "note", "priority", "title"]);
    expect(findAll.mock.calls[0][0].where).toEqual({ leadId: 10, doneAt: null });
  });
  it("a gestão mexe em todas", async () => {
    findAll.mockResolvedValue([{ id: 2, userId: 8, createdById: 8, title: "B", dueAt: new Date() }]);
    expect((await touchableOpenTasks(req(1, "coordenacao"), 10)).map(t => t.id)).toEqual([2]);
    expect(canTouchTask(req(1, "admin"), { userId: 8, createdById: 8 } as any)).toBe(true);
    expect(canTouchTask(req(7, "tutor"), { userId: 8, createdById: 8 } as any)).toBe(false);
  });
});

describe("lista de tarefas: atrasadas, hoje, próximos dias, sem data; dentro de cada uma a prioridade e a hora", () => {
  const now = new Date("2026-12-04T15:00:00Z");
  const end = new Date("2026-12-05T03:59:59.999Z");
  it("cada tarefa cai no seu grupo", () => {
    expect(taskGroupOf("2026-12-04T14:00:00Z", now, end)).toBe("overdue");
    expect(taskGroupOf("2026-12-04T20:00:00Z", now, end)).toBe("today");
    expect(taskGroupOf("2026-12-06T12:00:00Z", now, end)).toBe("upcoming");
    expect(taskGroupOf(null, now, end)).toBe("none");
  });
  it("a ordem: grupo, prioridade (alta, normal, baixa), hora", () => {
    const tasks = [
      { id: 1, dueAt: "2026-12-06T12:00:00Z", priority: "high" },
      { id: 2, dueAt: "2026-12-04T20:00:00Z", priority: "low" },
      { id: 3, dueAt: "2026-12-04T21:00:00Z", priority: "high" },
      { id: 4, dueAt: "2026-12-03T12:00:00Z", priority: "normal" },
      { id: 5, dueAt: null, priority: "high" },
      { id: 6, dueAt: "2026-12-04T19:00:00Z", priority: "normal" },
      { id: 7, dueAt: "2026-12-02T12:00:00Z", priority: "normal" },
    ];
    expect([...tasks].sort(compareOpenTasks(now, end)).map(t => t.id)).toEqual([7, 4, 3, 6, 2, 1, 5]);
  });
  it("o SQL da lista segue a mesma ordem", () => {
    const sql = openTaskOrderSql(now, end);
    expect(sql).toContain(`'${now.toISOString()}'`);
    expect(sql).toContain(`'${end.toISOString()}'`);
    // Sequelize adds the direction at the end ([literal(sql), "ASC"]): the text must not carry one of its own
    expect(sql.trim().endsWith('"LeadTask"."dueAt"')).toBe(true);
    expect(sql).not.toMatch(/\b(ASC|DESC)\b/);
    expect(sql).toMatch(/WHEN 'high' THEN 0/);
    expect(sql).toMatch(/WHEN 'low' THEN 2/);
  });
});
