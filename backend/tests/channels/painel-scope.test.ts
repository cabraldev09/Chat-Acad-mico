import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres" } }));
// the polos of a coordination come from PoloMembers: here, fictitious polos 3 and 5
vi.mock("../../src/helpers/TicketPoloScope", async () => {
  const real: any = await vi.importActual("../../src/helpers/TicketPoloScope");
  return { ...real, ticketPolosOf: vi.fn(async (role: string) => (role === "coordenacao" ? [3, 5] : null)) };
});

import { daysOf, scopeOf, taskScopeSql, ticketScopeSql, TASK_TYPE_LABEL } from "../../src/services/PainelServices/Painel";

const code = async (fn: () => Promise<unknown>): Promise<string> => { try { await fn(); return "ok"; } catch (e: any) { return e.message; } };

// T03 (painel): quem vê o quê. Dados fictícios.
describe("painel: escopo de cada perfil", () => {
  it("administrador vê tudo e pode filtrar por qualquer polo", async () => {
    const all = await scopeOf({ id: 1, role: "admin" }, undefined);
    expect(all).toEqual({ kind: "all", me: 1, polos: null, poloId: null });
    expect(ticketScopeSql(all)).toBe("1=1");
    expect(taskScopeSql(all)).toBe("1=1");
    const one = await scopeOf({ id: 1, role: "admin" }, "9");
    expect(one.poloId).toBe(9);
    expect(ticketScopeSql(one)).toContain("IN (9)");
    expect(ticketScopeSql(one)).not.toContain("userId");
    expect(taskScopeSql(one)).toContain("kl.poloId IN (9)");
  });

  it("coordenação: os seus polos e o que é seu; outro polo dá 403", async () => {
    const mine = await scopeOf({ id: 7, role: "coordenacao" }, "");
    expect(mine.kind).toBe("polos");
    expect(ticketScopeSql(mine)).toContain("IN (3,5)");
    expect(ticketScopeSql(mine)).toContain("t.userId = 7");
    expect(taskScopeSql(mine)).toContain("kl.poloId IN (3,5)");
    expect(taskScopeSql(mine)).toContain("k.userId = 7");
    const five = await scopeOf({ id: 7, role: "coordenacao" }, 5);
    expect(ticketScopeSql(five)).toContain("IN (5)");
    expect(ticketScopeSql(five)).not.toContain("IN (3");
    expect(await code(() => scopeOf({ id: 7, role: "coordenacao" }, "4"))).toBe("ERR_NO_PERMISSION");
  });

  it("consultor, tutor, acadêmico e relacionamento: só o que é seu, e o polo pedido não amplia nada", async () => {
    for (const role of ["consultor", "tutor", "academico", "relacionamento"]) {
      const s = await scopeOf({ id: 12, role }, "3");
      expect(s).toEqual({ kind: "own", me: 12, polos: [], poloId: null });
      expect(ticketScopeSql(s)).toBe("t.userId = 12");
      expect(taskScopeSql(s)).toBe("k.userId = 12");
    }
  });

  it("um polo que não é número inteiro positivo é recusado (nada entra no SQL)", async () => {
    for (const bad of ["1 OR 1=1", "-2", "0", "2.5", "abc"]) expect(await code(() => scopeOf({ id: 1, role: "admin" }, bad))).toBe("ERR_NO_PERMISSION");
  });
});

describe("painel: dias e tipos", () => {
  it("todos os dias do período, um a um, mesmo atravessando o mês", () => {
    expect(daysOf("2026-11-29", "2026-12-02")).toEqual(["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]);
    expect(daysOf("2026-12-06", "2026-12-06")).toEqual(["2026-12-06"]);
  });

  it("os tipos de tarefa têm nome em português", () => {
    expect(Object.keys(TASK_TYPE_LABEL)).toEqual(["ligar", "whatsapp", "email", "visita", "proposta", "documentos", "matricula", "outro"]);
    expect(Object.values(TASK_TYPE_LABEL).every(v => /^[A-ZÀ-Ú]/.test(v))).toBe(true);
  });
});
