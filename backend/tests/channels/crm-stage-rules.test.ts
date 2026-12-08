import { beforeEach, describe, expect, it, vi } from "vitest";

// the models are read through these fakes (no database): the reasons of loss and the tasks of the lead
const listItems: Array<{ list: string; value: string; requireNote: boolean }> = [];
const tasks: Array<{ leadId: number; type: string; doneAt: Date | null; closedReason: string | null }> = [];
vi.mock("../../src/models/CrmListItem", () => ({
  default: {
    findOne: vi.fn(async ({ where }: any) => listItems.find(i => i.list === where.list && i.value === where.value && (where.requireNote === undefined || i.requireNote === where.requireNote)) || null)
  }
}));
vi.mock("../../src/models/LeadTask", () => ({
  default: {
    findAll: vi.fn(async ({ where }: any) => tasks.filter(t => t.leadId === where.leadId && t.doneAt))
  }
}));
vi.mock("../../src/models/LeadFieldDef", () => ({ default: {} }));

import { cleanValue } from "../../src/services/CrmServices/CustomFields";
import { FIELD_TYPES } from "../../src/services/CrmServices/CustomFields";
import { assertManualStageEntry, cleanTaskTypes, missingTaskTypes } from "../../src/services/CrmServices/StageRules";

const codeOf = async (p: Promise<unknown>): Promise<any> => p.then(() => null, e => e);

beforeEach(() => {
  listItems.length = 0;
  tasks.length = 0;
});

describe("campo personalizado tipo moeda", () => {
  const def = { code: "mensalidade", name: "Mensalidade", type: "currency" };
  it("o tipo existe", () => {
    expect(FIELD_TYPES).toContain("currency");
  });
  it("guarda número com duas casas, no formato brasileiro ou com ponto", () => {
    expect(cleanValue(def, "R$ 1.234,56")).toBe(1234.56);
    expect(cleanValue(def, "1234,5")).toBe(1234.5);
    expect(cleanValue(def, "99.9")).toBe(99.9);
    expect(cleanValue(def, "1.500")).toBe(1500);
    expect(cleanValue(def, 10.005)).toBe(10.01);
    expect(cleanValue(def, 0)).toBe(0);
    expect(cleanValue(def, "")).toBeNull();
  });
  it("recusa o que não é valor em reais", () => {
    for (const bad of ["abc", "-10", "12,34,5", "1e9999", "R$"]) {
      expect(() => cleanValue(def, bad)).toThrow();
    }
  });
});

describe("motivo de perda com justificativa obrigatória", () => {
  it("o motivo marcado pede a justificativa; os outros não", async () => {
    listItems.push({ list: "lostReasons", value: "Preço", requireNote: true }, { list: "lostReasons", value: "Sem resposta", requireNote: false });
    const lost = { id: 9, type: "lost", requiredTaskTypes: [] };
    const err = await codeOf(assertManualStageEntry(1, lost, { lostReason: "Preço", lostNote: "   " }));
    expect(err?.message).toBe("ERR_LOST_NOTE_REQUIRED");
    expect(err?.data).toMatchObject({ reason: "Preço" });
    expect(await codeOf(assertManualStageEntry(1, lost, { lostReason: "Preço", lostNote: "Achou caro na concorrente" }))).toBeNull();
    expect(await codeOf(assertManualStageEntry(1, lost, { lostReason: "Sem resposta" }))).toBeNull();
  });
});

describe("etapa que exige tarefa concluída", () => {
  it("limpa a lista: tipos conhecidos sem repetição; qualquer tarefa vence os tipos", () => {
    expect(cleanTaskTypes(["ligar", "ligar", "xyz", "visita"])).toEqual(["ligar", "visita"]);
    expect(cleanTaskTypes(["ligar", "any"])).toEqual(["any"]);
    expect(cleanTaskTypes("nada")).toEqual([]);
  });
  it("diz o que falta", () => {
    expect(missingTaskTypes(["ligar", "visita"], ["ligar"])).toEqual(["visita"]);
    expect(missingTaskTypes(["any"], [])).toEqual(["any"]);
    expect(missingTaskTypes(["any"], ["outro"])).toEqual([]);
    expect(missingTaskTypes([], [])).toEqual([]);
  });
  it("recusa a entrada sem a tarefa concluída, nomeando o que falta; tarefa fechada pelo sistema não conta", async () => {
    const stage = { id: 4, type: "open", requiredTaskTypes: ["ligar"] };
    tasks.push({ leadId: 1, type: "ligar", doneAt: new Date(), closedReason: "won" });
    const err = await codeOf(assertManualStageEntry(1, stage, {}));
    expect(err?.message).toBe("ERR_STAGE_TASK_REQUIRED");
    expect(err?.data).toMatchObject({ stageId: 4, types: ["ligar"], labels: ["Ligação"] });
    tasks.push({ leadId: 1, type: "ligar", doneAt: new Date(), closedReason: "done" });
    expect(await codeOf(assertManualStageEntry(1, stage, {}))).toBeNull();
  });
});
