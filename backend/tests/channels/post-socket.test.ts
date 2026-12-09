import { describe, expect, it, vi } from "vitest";

// Publicações: o aviso de tempo real "socialPost" (a tela lê a semana de novo) chega só a quem pode ver aquele post: a administração,
// quem o criou e a coordenação dos polos dele. Consultor, tutor e a coordenação de outro polo não recebem.
vi.mock("../../src/models/PoloMember", () => ({
  default: { findAll: vi.fn(async ({ where }: any) => (Number(where.userId) === 2 ? [{ poloId: 4 }] : [])), count: vi.fn(async () => 0) }
}));

import { eventAllowed } from "../../src/libs/socket";

const u = (id: number, role: string) => ({ id, role, profile: role === "admin" ? "admin" : "user" } as any);
const ev = (data: any) => ({ id: 9, status: "published", ...data });

describe("publicações: quem recebe o aviso de tempo real", () => {
  it("a administração recebe todos", async () => {
    expect(await eventAllowed(u(1, "admin"), "socialPost", ev({ poloId: 7, createdBy: 30 }))).toBe(true);
  });
  it("a coordenação recebe os do seu polo e os que criou, não os de outro polo", async () => {
    expect(await eventAllowed(u(2, "coordenacao"), "socialPost", ev({ poloId: 4, createdBy: 30 }))).toBe(true);
    expect(await eventAllowed(u(2, "coordenacao"), "socialPost", ev({ poloId: 7, createdBy: 2 }))).toBe(true);
    expect(await eventAllowed(u(2, "coordenacao"), "socialPost", ev({ poloId: 7, createdBy: 30 }))).toBe(false);
    expect(await eventAllowed(u(2, "coordenacao"), "socialPost", ev({ poloId: null, createdBy: 30 }))).toBe(false);
  });
  it("consultor e tutor não recebem", async () => {
    expect(await eventAllowed(u(3, "consultor"), "socialPost", ev({ poloId: 4, createdBy: 3 }))).toBe(false);
    expect(await eventAllowed(u(4, "tutor"), "socialPost", ev({ poloId: 4, createdBy: 4 }))).toBe(false);
  });
});
