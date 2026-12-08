import { beforeEach, describe, expect, it, vi } from "vitest";

// As universidades que cada polo atende (PoloInstitutions): quem pode ver e mudar, o que é aceito e a marca do portal do afiliado.
// Dados de exemplo, sem banco: os modelos guardam em memória.
const db = vi.hoisted(() => ({
  polos: [{ id: 1 }, { id: 2 }],
  institutions: [
    { id: 10, name: "Universidade Padrão", shortName: null, logoFile: "padrao.png", isDefault: true, active: true },
    { id: 20, name: "Universidade Dois", shortName: "UD", logoFile: "ud.png", isDefault: false, active: true },
    { id: 30, name: "Universidade Desligada", shortName: null, logoFile: "off.png", isDefault: false, active: false }
  ],
  links: [] as Array<{ poloId: number; institutionId: number }>,
  myPolos: [] as number[]
}));

vi.mock("../../src/database", () => ({ default: { transaction: async (fn: any) => fn({}), getDialect: () => "postgres" } }));
vi.mock("../../src/models/Polo", () => ({ default: { findByPk: vi.fn(async (id: any) => db.polos.find(p => p.id === Number(id)) || null) } }));
vi.mock("../../src/models/Institution", () => ({
  default: { count: vi.fn(async (q: any) => db.institutions.filter(i => q.where.id.includes(i.id) && i.active === q.where.active).length) }
}));
vi.mock("../../src/models/PoloInstitution", () => ({
  default: {
    findAll: vi.fn(async (q: any) => db.links.filter(l => l.poloId === q.where.poloId).map(l => ({ ...l }))),
    destroy: vi.fn(async (q: any) => { db.links = db.links.filter(l => l.poloId !== q.where.poloId); }),
    bulkCreate: vi.fn(async (rows: any[]) => { db.links.push(...rows); })
  }
}));
vi.mock("../../src/middleware/scope", () => ({
  poloIdsOf: vi.fn(async () => db.myPolos),
  seesEveryPolo: (req: any) => req.user.role === "admin"
}));
vi.mock("../../src/helpers/Institution", () => ({
  allInstitutions: async () => db.institutions,
  defaultInstitution: async () => db.institutions.find(i => i.isDefault) || null
}));
vi.mock("../../src/helpers/LogoFile", () => ({ logoDataUri: (file?: string | null) => (file ? `data:image/png;base64,${file}` : null) }));

import { institutions, setInstitutions } from "../../src/controllers/PoloController";
import { portalBrandForPolo } from "../../src/helpers/PortalBrand";

const ADMIN = { id: 1, role: "admin", profile: "admin" };
const COORD = { id: 2, role: "coordenacao", profile: "user" };
const call = async (fn: any, user: any, id: number, body?: any) => {
  const res: any = { json: vi.fn((v: any) => v) };
  return fn({ user, params: { id: String(id) }, body }, res);
};

beforeEach(() => {
  db.links = [{ poloId: 1, institutionId: 10 }];
  db.myPolos = [1];
});

describe("universidades que o polo atende", () => {
  it("a administração lê e troca a lista de qualquer polo", async () => {
    expect(await call(institutions, ADMIN, 1)).toEqual({ poloId: 1, institutionIds: [10] });
    expect(await call(setInstitutions, ADMIN, 2, { institutionIds: [20, 10, 20] })).toEqual({ poloId: 2, institutionIds: [10, 20] });
    expect(db.links.filter(l => l.poloId === 2).map(l => l.institutionId).sort()).toEqual([10, 20]);
    // the other polo is untouched
    expect(db.links.filter(l => l.poloId === 1)).toEqual([{ poloId: 1, institutionId: 10 }]);
  });

  it("a coordenação só mexe nos polos dela", async () => {
    expect(await call(setInstitutions, COORD, 1, { institutionIds: [20] })).toEqual({ poloId: 1, institutionIds: [20] });
    await expect(call(institutions, COORD, 2)).rejects.toMatchObject({ message: "ERR_NO_PERMISSION", statusCode: 403 });
    await expect(call(setInstitutions, COORD, 2, { institutionIds: [20] })).rejects.toMatchObject({ message: "ERR_NO_PERMISSION", statusCode: 403 });
    expect(db.links.filter(l => l.poloId === 2)).toEqual([]);
  });

  it("polo inexistente responde 404", async () => {
    await expect(call(institutions, ADMIN, 99)).rejects.toMatchObject({ message: "ERR_NO_POLO_FOUND", statusCode: 404 });
  });

  it("polo sem nada salvo atende a universidade padrão", async () => {
    expect(await call(institutions, ADMIN, 2)).toEqual({ poloId: 2, institutionIds: [10] });
  });

  it("pelo menos uma, existente e ativa; a lista antiga fica quando a nova é recusada", async () => {
    await expect(call(setInstitutions, ADMIN, 1, { institutionIds: [] })).rejects.toMatchObject({ message: "ERR_POLO_INSTITUTION_REQUIRED", statusCode: 400 });
    await expect(call(setInstitutions, ADMIN, 1, { institutionIds: [30] })).rejects.toMatchObject({ message: "ERR_POLO_INSTITUTION_INVALID" });
    await expect(call(setInstitutions, ADMIN, 1, { institutionIds: [20, 999] })).rejects.toMatchObject({ message: "ERR_POLO_INSTITUTION_INVALID" });
    await expect(call(setInstitutions, ADMIN, 1, { institutionIds: ["x"] })).rejects.toMatchObject({ message: "ERR_INVALID_PARAMETER" });
    await expect(call(setInstitutions, ADMIN, 1, {})).rejects.toMatchObject({ message: "ERR_INVALID_PARAMETER" });
    expect(db.links).toEqual([{ poloId: 1, institutionId: 10 }]);
  });

  it("o portal do afiliado mostra a universidade quando o polo atende só ela (dados salvos por esta tela)", async () => {
    // the default university keeps the company brand
    expect(await portalBrandForPolo(1)).toBeNull();
    await call(setInstitutions, ADMIN, 1, { institutionIds: [20] });
    expect(await portalBrandForPolo(1)).toEqual({ name: "UD", logo: "data:image/png;base64,ud.png" });
    // two universities: the company brand
    await call(setInstitutions, ADMIN, 1, { institutionIds: [10, 20] });
    expect(await portalBrandForPolo(1)).toBeNull();
  });
});
