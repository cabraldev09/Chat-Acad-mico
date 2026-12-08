import { beforeEach, describe, expect, it, vi } from "vitest";
import { Op } from "sequelize";

// O sino: "Limpar" esconde só os avisos lidos da própria pessoa, sem apagar; os tipos silenciados somem da lista, da contagem e do envio ao
// vivo, e o urgente aparece sempre. Dados de exemplo, sem banco: os modelos guardam em memória e entendem os operadores usados.
const db = vi.hoisted(() => ({ rows: [] as any[], users: [] as any[], nextId: 1 }));
const emit = vi.hoisted(() => vi.fn());

// a tiny evaluator of the `where` the controller writes (equality, lists, Op.is, Op.ne, Op.notIn and Op.or)
const matches = (row: any, where: any): boolean => {
  const ops = Object.getOwnPropertySymbols(where);
  for (const sym of ops) {
    if (sym === Op.or) { if (!where[sym].some((w: any) => matches(row, w))) return false; } else throw new Error(`operador não suportado: ${String(sym)}`);
  }
  return Object.keys(where).every(key => {
    const cond = where[key];
    const value = row[key] ?? null;
    if (Array.isArray(cond)) return cond.includes(value);
    if (cond && typeof cond === "object" && !(cond instanceof Date)) {
      return Object.getOwnPropertySymbols(cond).every(sym => {
        if (sym === Op.is) return value === cond[sym];
        if (sym === Op.ne) return value !== cond[sym];
        if (sym === Op.notIn) return !cond[sym].includes(value);
        throw new Error(`operador não suportado: ${String(sym)}`);
      });
    }
    return value === cond;
  });
};

vi.mock("../../src/models/Notification", () => ({
  default: {
    findAll: vi.fn(async (q: any) => {
      const found = db.rows.filter(r => matches(r, q.where));
      if (q.group) return [...new Set(found.map(r => r.kind))].map(kind => ({ kind }));
      return found.sort((a, b) => b.createdAt - a.createdAt).slice(0, q.limit || 1000);
    }),
    count: vi.fn(async (q: any) => db.rows.filter(r => matches(r, q.where)).length),
    update: vi.fn(async (values: any, q: any) => {
      const hit = db.rows.filter(r => matches(r, q.where));
      hit.forEach(r => Object.assign(r, values));
      return [hit.length];
    }),
    bulkCreate: vi.fn(async (rows: any[]) => rows.map(r => { const row = { ...r, id: db.nextId++, readAt: null, clearedAt: null, createdAt: new Date() }; db.rows.push(row); return row; }))
  }
}));
vi.mock("../../src/models/User", () => ({
  default: {
    findByPk: vi.fn(async (id: number) => {
      const u = db.users.find(x => x.id === Number(id));
      return u ? { ...u, update: async (v: any) => Object.assign(u, v) } : null;
    }),
    findAll: vi.fn(async (q: any) => db.users.filter(u => q.where.id.includes(u.id)))
  }
}));
vi.mock("../../src/models/PoloMember", () => ({ default: {} }));
vi.mock("../../src/libs/socket", () => ({ getIO: () => ({ emit }) }));

import { clear, count, index, preferences, setPreferences } from "../../src/controllers/NotificationController";
import { notify } from "../../src/services/NotificationServices/Notify";

const call = async (fn: any, userId: number, extra: any = {}) => {
  const res: any = { json: vi.fn((v: any) => v) };
  return fn({ user: { id: userId }, params: {}, query: {}, body: {}, ...extra }, res);
};
const at = (min: number) => new Date(Date.UTC(2026, 11, 7, 12, min));
const row = (id: number, userId: number, kind: string, level: string, read: boolean) => ({ id, userId, kind, level, title: `Aviso ${id}`, readAt: read ? at(id) : null, clearedAt: null, createdAt: at(id) });

beforeEach(() => {
  emit.mockClear();
  db.nextId = 100;
  db.users = [{ id: 1, preferences: null }, { id: 2, preferences: JSON.stringify({ sound: { mode: "all" } }) }];
  db.rows = [
    row(1, 1, "proposal_viewed", "info", true),
    row(2, 1, "proposal_viewed", "info", false),
    row(3, 1, "task_assigned", "warning", true),
    row(4, 1, "budget", "urgent", false),
    row(5, 2, "proposal_viewed", "info", true)
  ];
});

describe("Limpar", () => {
  it("esconde só os lidos da própria pessoa e não apaga nada", async () => {
    expect(await call(clear, 1)).toEqual({ cleared: 2 });
    expect(db.rows).toHaveLength(5);
    expect(db.rows.filter(r => r.clearedAt).map(r => r.id)).toEqual([1, 3]);
    // the unread ones and the other person's stay
    expect(db.rows.find(r => r.id === 2).clearedAt).toBeNull();
    expect(db.rows.find(r => r.id === 5).clearedAt).toBeNull();
    const list = await call(index, 1);
    expect(list.notifications.map((n: any) => n.id)).toEqual([4, 2]);
    expect(list.unread).toBe(2);
    expect((await call(index, 2)).notifications.map((n: any) => n.id)).toEqual([5]);
    // a second clear finds nothing new
    expect(await call(clear, 1)).toEqual({ cleared: 0 });
  });
});

describe("tipos silenciados", () => {
  it("somem da lista e da contagem; o urgente aparece sempre", async () => {
    const saved = await call(setPreferences, 1, { body: { muted: ["proposal_viewed", "budget", "Não vale", "budget"] } });
    expect(saved.kinds).toEqual([
      { kind: "budget", label: "Limites de gasto", muted: true },
      { kind: "proposal_viewed", label: "Propostas abertas", muted: true },
      { kind: "task_assigned", label: "Tarefas novas", muted: false }
    ]);
    expect(JSON.parse(db.users[0].preferences).noticesMuted).toEqual(["proposal_viewed", "budget"]);
    const list = await call(index, 1);
    expect(list.notifications.map((n: any) => n.id)).toEqual([4, 3]);
    expect(list.unread).toBe(1);
    expect(await call(count, 1)).toEqual({ unread: 1 });
    // only the person's own preferences: the other person keeps seeing the kind (and their sound settings stay)
    expect((await call(index, 2)).notifications.map((n: any) => n.id)).toEqual([5]);
    expect(JSON.parse(db.users[1].preferences)).toEqual({ sound: { mode: "all" } });
    // turned back on: everything shows again
    await call(setPreferences, 1, { body: { muted: [] } });
    expect((await call(count, 1)).unread).toBe(2);
    expect((await call(preferences, 1)).kinds.every((k: any) => !k.muted)).toBe(true);
  });

  it("um aviso de tipo silenciado é guardado, mas não vai ao sino ao vivo; o urgente vai", async () => {
    await call(setPreferences, 1, { body: { muted: ["proposal_viewed"] } });
    expect(await notify([1, 2], { kind: "proposal_viewed", title: "Proposta aberta" })).toBe(2);
    expect(emit.mock.calls.map(c => c[1].userId)).toEqual([2]);
    emit.mockClear();
    await notify([1, 2], { kind: "proposal_viewed", level: "urgent", title: "Proposta aberta" });
    expect(emit.mock.calls.map(c => c[1].userId)).toEqual([1, 2]);
    // stored for both
    expect(db.rows.filter(r => r.id >= 100).map(r => r.userId)).toEqual([1, 2, 1, 2]);
  });
});
