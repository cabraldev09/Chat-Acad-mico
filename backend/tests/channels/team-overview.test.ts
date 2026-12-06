import { beforeEach, describe, expect, it, vi } from "vitest";

// Gestão da equipe e dos polos (services/TeamServices/TeamOverview.ts): quem cada perfil vê e os números de uma consulta só.
const state = vi.hoisted(() => ({
  // userId -> polos (2 é a coordenação do polo 3; 5 e 6 são do polo 3; 7 é do polo 9; 8 não tem polo)
  members: [
    { userId: 2, poloId: 3 },
    { userId: 5, poloId: 3 },
    { userId: 6, poloId: 3 },
    { userId: 7, poloId: 9 }
  ] as Array<{ userId: number; poloId: number }>,
  queries: [] as Array<{ sql: string; replacements: any }>,
  rows: [] as any[]
}));

vi.mock("../../src/models/PoloMember", () => ({
  default: { findAll: async (q: any) => state.members.filter(m => q?.where?.userId === undefined || m.userId === q.where.userId) }
}));
vi.mock("../../src/models/UserQueue", () => ({ default: { findAll: async () => [] } }));
vi.mock("../../src/models/Queue", () => ({ default: { findAll: async () => [] } }));
vi.mock("../../src/database", () => ({
  default: {
    query: vi.fn(async (sql: string, opts: any) => {
      state.queries.push({ sql, replacements: opts?.replacements });
      return state.rows;
    }),
    getDialect: () => "postgres"
  }
}));

import { foldStats, monthPeriod, poloStatsSql, teamScopeOf, teamStats, teamStatsSql, visibleUserIds, assertPoloInScope } from "../../src/services/TeamServices/TeamOverview";

beforeEach(() => {
  state.queries = [];
  state.rows = [];
});

describe("quem pode ver a gestão da equipe", () => {
  it("consultor, tutor e relacionamento não entram", async () => {
    for (const role of ["consultor", "tutor", "academico", "relacionamento"]) {
      await expect(teamScopeOf({ id: 7, profile: "user", role })).rejects.toMatchObject({ message: "ERR_NO_PERMISSION", statusCode: 403 });
    }
  });
  it("a administração vê todos os polos; a coordenação, só os seus", async () => {
    expect(await teamScopeOf({ id: 1, profile: "admin", role: "admin" })).toEqual({ me: 1, polos: null });
    expect(await teamScopeOf({ id: 2, profile: "user", role: "coordenacao" })).toEqual({ me: 2, polos: [3] });
  });
  it("a coordenação vê a equipe dos seus polos e quem ainda não tem polo, nunca a de outro polo", () => {
    const all = [1, 2, 5, 6, 7, 8];
    // 1 (sem polo) e 8 (sem polo) aparecem; 7 (polo 9) não
    expect(visibleUserIds({ me: 2, polos: [3] }, state.members, all)).toEqual([1, 2, 5, 6, 8]);
    // a administração vê todo mundo
    expect(visibleUserIds({ me: 1, polos: null }, state.members, all)).toEqual(all);
    // a coordenação sem polo vê só a si mesma e quem não tem polo
    expect(visibleUserIds({ me: 4, polos: [] }, state.members, all)).toEqual([1, 8]);
  });
  it("o detalhe de um polo de fora é recusado para a coordenação", () => {
    expect(() => assertPoloInScope({ me: 2, polos: [3] }, 9)).toThrow("ERR_NO_PERMISSION");
    expect(() => assertPoloInScope({ me: 2, polos: [3] }, 3)).not.toThrow();
    expect(() => assertPoloInScope({ me: 1, polos: null }, 9)).not.toThrow();
  });
});

describe("os números da equipe vêm de uma consulta só", () => {
  it("a coordenação conta só os leads dos seus polos; a administração, todos", () => {
    expect(teamStatsSql([3])).toContain("l.poloId IN (3)");
    expect(teamStatsSql(null)).not.toContain("poloId IN");
    expect(poloStatsSql([3])).toContain("IN (3)");
    expect(poloStatsSql([])).toContain("IN (0)");
  });
  it("a taxa paga é a da matrícula, paga, no mês, pelo valor pago (senão o cobrado)", () => {
    const sql = teamStatsSql(null);
    expect(sql).toContain("p.kind = 'matricula'");
    expect(sql).toContain("p.status = 'paid'");
    expect(sql).toContain("p.paidAt BETWEEN :from AND :to");
    expect(sql).toContain("COALESCE(NULLIF(p.paidAmount, 0), p.amount, 0)");
  });
  it("uma consulta para a página inteira, com os números de cada pessoa", async () => {
    state.rows = [
      { userId: 5, metric: "enrollments", n: "3", v: "0" },
      { userId: 5, metric: "fee", n: "2", v: "198.50" },
      { userId: 6, metric: "portfolio", n: "12", v: "0" }
    ];
    const stats = await teamStats([5, 6], monthPeriod("2026-11"), [3]);
    expect(state.queries).toHaveLength(1);
    expect(state.queries[0].sql).toContain('"poloId" IN (3)');
    expect(state.queries[0].replacements.ids).toEqual([5, 6]);
    expect(stats.get(5)).toEqual({ enrollments: 3, feePaid: 198.5, feeCount: 2, portfolio: 0 });
    expect(stats.get(6)).toEqual({ enrollments: 0, feePaid: 0, feeCount: 0, portfolio: 12 });
  });
  it("sem ninguém, nenhuma consulta", async () => {
    const stats = await teamStats([], monthPeriod(), null);
    expect(state.queries).toHaveLength(0);
    expect(stats.size).toBe(0);
  });
  it("soma os centavos sem erro de arredondamento", () => {
    const out = foldStats([{ userId: 1, metric: "fee", n: 3, v: "0.30" }, { userId: 1, metric: "fee", n: 0, v: "0.10" }], "userId");
    expect(out.get(1)?.feePaid).toBe(0.4);
  });
  it("o mês pedido vira o primeiro e o último dia; mês inválido vira o atual", () => {
    const p = monthPeriod("2026-02");
    expect(p.key).toBe("2026-02");
    expect(p.from.getTime()).toBeLessThan(p.to.getTime());
    // fevereiro de 2026 tem 28 dias (fuso de Porto Velho, UTC-4)
    expect(p.to.toISOString().slice(0, 10)).toBe("2026-03-01");
    expect(monthPeriod("2026-13").key).toMatch(/^\d{4}-\d{2}$/);
    expect(monthPeriod("x; DROP").key).not.toContain("DROP");
  });
});
