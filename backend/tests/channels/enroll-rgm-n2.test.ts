import { beforeEach, describe, expect, it, vi } from "vitest";

// N-2 (LGPD): the coordination enrolls only in its polos; a RGM taken by a person it does not see is refused with generic words (never the
// name of that person nor where the RGM is); the administration and the consultants (limit null) keep the precise words
const leadFind = vi.hoisted(() => vi.fn(async (_q?: any): Promise<any> => null));
const studentFind = vi.hoisted(() => vi.fn(async (_q?: any): Promise<any> => null));
const enrollmentFind = vi.hoisted(() => vi.fn(async (_q?: any): Promise<any> => null));
vi.mock("../../src/models/Lead", () => ({ default: { findOne: leadFind } }));
vi.mock("../../src/models/Student", () => ({ default: { findOne: studentFind } }));
vi.mock("../../src/models/LeadEnrollment", () => ({ default: { findOne: enrollmentFind } }));
vi.mock("../../src/models/LeadCommercial", () => ({ default: {} }));
vi.mock("../../src/analysis/Store", () => ({ createStudent: vi.fn(), normalizeRgm: (v: any) => String(v || "").trim() }));

import { RGM_UNAVAILABLE, assertRgmFree, assertRgmNew } from "../../src/services/CrmServices/EnrollStudent";

const coord = { polos: [1, 2], coordination: true };
const ME = 50;
const refusal = async (p: Promise<void>) => p.then(() => null, (e: any) => ({ status: e.statusCode, message: e.message }));

beforeEach(() => {
  leadFind.mockReset().mockResolvedValue(null);
  studentFind.mockReset().mockResolvedValue(null);
  enrollmentFind.mockReset().mockResolvedValue(null);
});

describe("N-2: RGM já usado, na matrícula pela coordenação", () => {
  it("primeira matrícula: lead de outro polo → texto genérico, sem o nome; do polo dela → o texto preciso", async () => {
    leadFind.mockResolvedValue({ id: 9, name: "Fulana de Outro Polo", poloId: 3, ownerId: 7 });
    const out = await refusal(assertRgmFree("R1", 1, coord, ME));
    expect(out).toEqual({ status: 409, message: RGM_UNAVAILABLE });
    expect(JSON.stringify(out)).not.toMatch(/Fulana/);
    leadFind.mockResolvedValue({ id: 9, name: "Ciclana do Polo", poloId: 2, ownerId: 7 });
    expect(await refusal(assertRgmFree("R1", 1, coord, ME))).toEqual({ status: 409, message: "Este RGM já está na matrícula de Ciclana do Polo. Confira o número." });
  });
  it("primeira matrícula: aluno do portal sem polo e de outro responsável → genérico; administração e consultores → preciso", async () => {
    studentFind.mockResolvedValue({ id: 4, name: "Aluno Sem Polo", leadId: 88, poloId: null, responsibleUserId: 7 });
    expect(await refusal(assertRgmFree("R2", 1, coord, ME))).toEqual({ status: 409, message: RGM_UNAVAILABLE });
    expect(await refusal(assertRgmFree("R2", 1, null, ME))).toEqual({ status: 409, message: "Este RGM já é do aluno Aluno Sem Polo no portal. Confira o número." });
    expect(await refusal(assertRgmFree("R2", 1))).toEqual({ status: 409, message: "Este RGM já é do aluno Aluno Sem Polo no portal. Confira o número." });
    // the one it is responsible for, it sees
    studentFind.mockResolvedValue({ id: 4, name: "Aluno Dela", leadId: 88, poloId: null, responsibleUserId: ME });
    expect((await refusal(assertRgmFree("R2", 1, coord, ME)))!.message).toMatch(/Aluno Dela/);
  });
  it("primeira matrícula: aluno cadastrado à mão (sem lead) de outro polo ou sem polo → genérico para a coordenação; admin e consultor seguem vinculando", async () => {
    for (const st of [{ id: 6, name: "Aluno à Mão", leadId: null, poloId: 3, responsibleUserId: 7 }, { id: 7, name: "Aluno Sem Polo", leadId: null, poloId: null, responsibleUserId: null }]) {
      studentFind.mockResolvedValue(st);
      const out = await refusal(assertRgmFree("R7", 1, coord, ME));
      expect(out).toEqual({ status: 409, message: RGM_UNAVAILABLE });
      expect(JSON.stringify(out)).not.toMatch(/Aluno/);
      // the administration and the consultants (limit null) and the tutor's limit: no refusal (the student is linked as before)
      expect(await refusal(assertRgmFree("R7", 1, null, ME))).toBeNull();
      expect(await refusal(assertRgmFree("R7", 1, { polos: [1], coordination: false }, ME))).toBeNull();
    }
    // a student by hand of its polo, or of which it is responsible: linked as before
    studentFind.mockResolvedValue({ id: 8, name: "Aluno do Polo", leadId: null, poloId: 2, responsibleUserId: 7 });
    expect(await refusal(assertRgmFree("R8", 1, coord, ME))).toBeNull();
    studentFind.mockResolvedValue({ id: 9, name: "Aluno Dela", leadId: null, poloId: 3, responsibleUserId: ME });
    expect(await refusal(assertRgmFree("R9", 1, coord, ME))).toBeNull();
    // the student already of this lead, in another polo: also generic for the coordination ("com ou sem leadId")
    studentFind.mockResolvedValue({ id: 10, name: "Aluno do Lead", leadId: 1, poloId: 3, responsibleUserId: 7 });
    expect(await refusal(assertRgmFree("R10", 1, coord, ME))).toEqual({ status: 409, message: RGM_UNAVAILABLE });
  });
  it("matrícula adicional: aluno ou matrícula de outro polo → genérico; do polo dela → preciso; sem limite → preciso", async () => {
    studentFind.mockResolvedValue({ id: 4, poloId: 3, responsibleUserId: 7 });
    expect(await refusal(assertRgmNew("R3", coord, ME))).toEqual({ status: 409, message: RGM_UNAVAILABLE });
    expect(await refusal(assertRgmNew("R3", null, ME))).toEqual({ status: 409, message: "Já existe um aluno com este RGM." });
    studentFind.mockResolvedValue({ id: 4, poloId: 1, responsibleUserId: 7 });
    expect(await refusal(assertRgmNew("R3", coord, ME))).toEqual({ status: 409, message: "Já existe um aluno com este RGM." });
    studentFind.mockResolvedValue(null);
    enrollmentFind.mockResolvedValue({ id: 5, poloId: 3 });
    expect(await refusal(assertRgmNew("R4", coord, ME))).toEqual({ status: 409, message: RGM_UNAVAILABLE });
    expect(await refusal(assertRgmNew("R4", null, ME))).toEqual({ status: 409, message: "Este RGM já está em outra matrícula." });
    enrollmentFind.mockResolvedValue({ id: 5, poloId: 2 });
    expect(await refusal(assertRgmNew("R4", coord, ME))).toEqual({ status: 409, message: "Este RGM já está em outra matrícula." });
    enrollmentFind.mockResolvedValue(null);
    expect(await refusal(assertRgmNew("R5", coord, ME))).toBeNull();
  });
  it("um limite que não é de coordenação (tutor na ambientação) não muda o texto", async () => {
    studentFind.mockResolvedValue({ id: 4, poloId: 3, responsibleUserId: 7 });
    expect(await refusal(assertRgmNew("R6", { polos: [1], coordination: false }, ME))).toEqual({ status: 409, message: "Já existe um aluno com este RGM." });
  });
});
