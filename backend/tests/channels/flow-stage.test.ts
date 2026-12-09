import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";

const find = vi.fn();
const findStage = vi.fn();
const changeStage = vi.fn(async () => undefined);
const addActivity = vi.fn(async () => undefined);
const noteAutomation = vi.fn();

vi.mock("../../src/models/Lead", () => ({ default: { findByPk: (...a: any[]) => find(...a) } }));
vi.mock("../../src/models/LeadStage", () => ({ default: { findByPk: (...a: any[]) => findStage(...a), findAll: async ({ where }: any) => where.id.filter((id: number) => id === 8 && where.type === "won").map(() => ({ id: 8, name: "Matriculado" })) } }));
vi.mock("../../src/services/CrmServices/LeadCore", () => ({ changeStage: (...a: any[]) => (changeStage as any)(...a), addActivity: (...a: any[]) => (addActivity as any)(...a) }));
vi.mock("../../src/services/AutomationServices/AutomationTrace", () => ({ noteAutomation: (...a: any[]) => noteAutomation(...a) }));

import { moveStageByFlow, wonStageIssues } from "../../src/services/FlowServices/FlowStage";

// X-1: the stage block of a flow (which the contact's own message can start) never takes a student out of "Matriculado" nor a lead out of a win column
describe("bloco de etapa do fluxo", () => {
  const types: Record<number, string> = { 1: "open", 2: "open", 8: "won", 9: "lost" };
  beforeEach(() => {
    [find, findStage, changeStage, addActivity, noteAutomation].forEach(m => m.mockClear());
    findStage.mockImplementation(async (id: number) => ({ id, type: types[id] }));
  });
  const lead = (stageId: number, enrolledAt: Date | null = null) => find.mockResolvedValue({ id: 7, stageId, enrolledAt });

  it.each([
    ["matriculado na etapa de ganho", 8, new Date()],
    ["com matrícula numa etapa aberta", 1, new Date()],
    ["ganho sem matrícula", 8, null]
  ])("%s: não move e registra que pulou", async (_name, stageId, enrolledAt) => {
    lead(stageId as number, enrolledAt as Date | null);
    for (const target of [2, 9]) await moveStageByFlow(7, target, "Fluxo X", 33);
    expect(changeStage).not.toHaveBeenCalled();
    expect(noteAutomation).toHaveBeenCalledWith(33, expect.stringMatching(/pulado por “matriculado”/));
    expect(addActivity).toHaveBeenCalledWith(7, null, "system", expect.stringMatching(/pulado por “matriculado”/));
  });

  it("lead aberto segue movendo", async () => {
    lead(1);
    await moveStageByFlow(7, 2, "Fluxo X", 33);
    expect(changeStage).toHaveBeenCalledWith(7, 2, null);
    expect(addActivity).not.toHaveBeenCalled();
  });

  it("lead aberto, destino de ganho: não move (ganho só pela matrícula) e registra", async () => {
    lead(1);
    await moveStageByFlow(7, 8, "Fluxo X", 33);
    expect(changeStage).not.toHaveBeenCalled();
    expect(noteAutomation).toHaveBeenCalledWith(33, expect.stringMatching(/só pela matrícula/));
    expect(addActivity).toHaveBeenCalledWith(7, null, "system", expect.stringMatching(/só pela matrícula/));
  });

  it("publicar: um bloco apontando para a coluna de ganho é erro, dito no bloco", async () => {
    const node = (id: string, data: any) => ({ id, type: "crm", data });
    const issues = await wonStageIssues({ nodes: [node("a", { action: "move_stage", stageId: 8 }), node("b", { action: "send_to_crm", stageId: 2 }), node("c", { action: "add_tag", stageId: 8 })], edges: [] } as any);
    expect(issues).toEqual([{ level: "error", nodeId: "a", text: expect.stringMatching(/Matriculado.*só pela matrícula/) }]);
  });

  it("já está na etapa pedida: nada a fazer, nada a registrar", async () => {
    lead(8, new Date());
    await moveStageByFlow(7, 8, "Fluxo X", 33);
    expect(changeStage).not.toHaveBeenCalled();
    expect(noteAutomation).not.toHaveBeenCalled();
  });

  it("o agente comercial, o acompanhamento automático e a automação de etapa perguntam antes de mover", () => {
    for (const file of ["src/services/CommercialServices/Ports.ts", "src/services/CrmServices/StageAutomations.ts"]) {
      const src = fs.readFileSync(file, "utf8");
      // every real move of a lead is preceded by the question
      expect(src.indexOf("isWonOrEnrolled(lead.id)"), file).toBeGreaterThan(0);
      expect(src.indexOf("isWonOrEnrolled(lead.id)"), file).toBeLessThan(src.indexOf("await changeStage("));
      expect(src.match(/await changeStage\(/g), file).toHaveLength(1);
    }
    // the follow-up of the attendances moves only through the one rule of the funnel, which asks first (won, enrolled or a won column)
    expect(fs.readFileSync("src/services/CommercialServices/Watcher.ts", "utf8")).not.toMatch(/changeStage\(/);
    const judge = fs.readFileSync("src/services/CrmServices/StageSuggestions.ts", "utf8");
    expect(judge.indexOf("const locked = ")).toBeGreaterThan(0);
    expect(judge.indexOf("const locked = ")).toBeLessThan(judge.indexOf("await changeStage("));
    expect(judge.match(/await changeStage\(/g)).toHaveLength(1);
  });

  it("os blocos de etapa do fluxo e do chatbot antigo passam todos por aqui", () => {
    for (const file of ["src/services/FlowServices/Effects.ts", "src/services/AutomationServices/RunInboundAutomation.ts"]) {
      const src = fs.readFileSync(file, "utf8");
      expect(src).toContain("moveStageByFlow(");
      expect(src).not.toMatch(/\bchangeStage\(/);
    }
  });
});
