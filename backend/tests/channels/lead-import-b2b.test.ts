import { beforeEach, describe, expect, it, vi } from "vitest";

// The import of leads of companies: the custom fields by code, the legal basis written on the contact (what the campaign reads) and the
// opt-out that always wins. The contacts and the activities are plain lists here.
const db = vi.hoisted(() => ({ contacts: [] as any[], activities: [] as any[], next: 100 }));
vi.mock("../../src/models/Contact", () => ({
  default: {
    findByPk: async (id: number) => db.contacts.find(c => c.id === id) || null,
    findOne: async ({ where }: any) => {
      const numbers: string[] = Object.values(where.number)[0] as any;
      return db.contacts.find(c => numbers.includes(c.number)) || null;
    },
    create: async (row: any) => {
      const c = { id: (db.next += 1), ...row };
      c.update = async (patch: any) => Object.assign(c, patch);
      db.contacts.push(c);
      return c;
    }
  }
}));
vi.mock("../../src/services/CrmServices/LeadCore", () => ({
  addActivity: async (leadId: number, actorId: number | null, type: string, body: string) => { db.activities.push({ leadId, actorId, type, body }); }
}));

import { assertImportAllowed, legalBasisOf, recordImportLegalBasis, LEGAL_BASES } from "../../src/services/CrmServices/LeadImport";
import { fillEmptyFields } from "../../src/services/CrmServices/CustomFields";

const contact = (row: any) => {
  const c = { id: (db.next += 1), optOut: false, consentAt: null, consentSource: null, ...row };
  c.update = async (patch: any) => Object.assign(c, patch);
  db.contacts.push(c);
  return c;
};
const lead = (row: any) => {
  const l: any = { id: (db.next += 1), contactId: null, consentAt: null, name: "Ana", phone: "5511999990001", ...row };
  l.set = (patch: any) => Object.assign(l, patch);
  l.save = async () => l;
  l.update = async (patch: any) => Object.assign(l, patch);
  return l;
};
const defs: any[] = [
  { code: "instituicao", name: "Instituição", type: "text", options: [] },
  { code: "cargo", name: "Cargo", type: "text", options: [] },
  { code: "quantidade_polos", name: "Quantidade de polos", type: "number", options: [] }
];

beforeEach(() => { db.contacts.length = 0; db.activities.length = 0; });

describe("quem pode importar", () => {
  it("gestão importa com base legal; quem não é gestão recebe 403 ao marcar a base legal ou importar em nome de outro", () => {
    expect(() => assertImportAllowed("admin", 1, { legalBasis: "legitimo_interesse", ownerId: 9 })).not.toThrow();
    expect(() => assertImportAllowed("coordenacao", 1, { legalBasis: "consentimento" })).not.toThrow();
    for (const role of ["consultor", "tutor", "academico", "relacionamento"]) {
      expect(() => assertImportAllowed(role, 7, { legalBasis: "legitimo_interesse" }), role).toThrow(expect.objectContaining({ message: "ERR_NO_PERMISSION", statusCode: 403 }));
    }
    expect(() => assertImportAllowed("consultor", 7, { ownerId: 9 })).toThrow(expect.objectContaining({ statusCode: 403 }));
    // as today: a consultant imports in their own name, without a legal basis
    expect(() => assertImportAllowed("consultor", 7, { ownerId: 7 })).not.toThrow();
    expect(() => assertImportAllowed("consultor", 7, {})).not.toThrow();
  });

  it("só as duas bases legais conhecidas; vazio é nenhuma", () => {
    expect(legalBasisOf("")).toBeNull();
    expect(legalBasisOf(undefined)).toBeNull();
    expect(legalBasisOf("legitimo_interesse")).toBe("legitimo_interesse");
    expect(legalBasisOf("consentimento")).toBe("consentimento");
    expect(() => legalBasisOf("qualquer")).toThrow(expect.objectContaining({ message: "ERR_IMPORT_LEGAL_BASIS", statusCode: 400 }));
    expect(LEGAL_BASES.legitimo_interesse.source.length).toBeLessThanOrEqual(20);
    expect(LEGAL_BASES.consentimento.source.length).toBeLessThanOrEqual(20);
  });
});

describe("campos próprios pelo código", () => {
  it("grava os campos conhecidos, ignora código desconhecido e não troca o que o lead já tem", () => {
    const out = fillEmptyFields({ cargo: "Diretora" }, { instituicao: "Rede Saber", cargo: "Sócia", quantidade_polos: "12", outro: "x" }, defs);
    expect(out.values).toEqual({ cargo: "Diretora", instituicao: "Rede Saber", quantidade_polos: 12 });
    expect(out.changed.sort()).toEqual(["instituicao", "quantidade_polos"]);
    expect(out.invalid).toEqual([]);
  });

  it("valor que não cabe no campo é apontado pelo nome", () => {
    const out = fillEmptyFields({}, { quantidade_polos: "muitos", instituicao: "Rede" }, defs);
    expect(out.invalid).toEqual(["Quantidade de polos"]);
    expect(out.values).toEqual({ instituicao: "Rede" });
  });
});

describe("base legal no contato", () => {
  it("legítimo interesse: cria o contato com consentAt e a origem, liga o lead e registra no histórico", async () => {
    const l = lead({});
    const r = await recordImportLegalBasis(l, "legitimo_interesse", 1);
    expect(r).toBe("recorded");
    expect(db.contacts).toHaveLength(1);
    expect(db.contacts[0]).toMatchObject({ number: "5511999990001", consentSource: "import_interesse", optOut: false });
    expect(db.contacts[0].consentAt).toBeInstanceOf(Date);
    expect(l.contactId).toBe(db.contacts[0].id);
    // legitimate interest is not the consent of the person: the lead keeps no consent (the ads of the Meta read it)
    expect(l.consentAt).toBeNull();
    expect(db.activities[0].body).toMatch(/contato profissional com legítimo interesse/);
  });

  it("consentimento: o contato que já existe recebe a base legal e o lead também", async () => {
    const c = contact({ number: "5511999990002" });
    const l = lead({ phone: "5511999990002", contactId: c.id });
    expect(await recordImportLegalBasis(l, "consentimento", 1)).toBe("recorded");
    expect(c.consentSource).toBe("import_consentimento");
    expect(c.consentAt).toBeInstanceOf(Date);
    expect(l.consentAt).toBeInstanceOf(Date);
  });

  it("quem pediu para sair nunca volta a receber: nada é sobrescrito", async () => {
    const c = contact({ number: "5511999990003", optOut: true, optOutAt: new Date("2026-11-01") });
    const l = lead({ phone: "5511999990003", contactId: c.id });
    expect(await recordImportLegalBasis(l, "consentimento", 1)).toBe("optout");
    expect(c.optOut).toBe(true);
    expect(c.consentAt).toBeNull();
    expect(l.consentAt).toBeNull();
    expect(db.activities[0].body).toMatch(/pediu para não receber/);
  });

  it("o consentimento que já existia fica como estava (a primeira origem vale)", async () => {
    const first = new Date("2026-10-01");
    const c = contact({ number: "5511999990004", consentAt: first, consentSource: "inbound" });
    const l = lead({ phone: "5511999990004", contactId: c.id });
    expect(await recordImportLegalBasis(l, "legitimo_interesse", 1)).toBe("kept");
    expect(c.consentAt).toBe(first);
    expect(c.consentSource).toBe("inbound");
  });

  it("sem telefone não há contato de WhatsApp para marcar", async () => {
    expect(await recordImportLegalBasis(lead({ phone: null }), "consentimento", 1)).toBe("none");
    expect(db.contacts).toHaveLength(0);
  });
});
