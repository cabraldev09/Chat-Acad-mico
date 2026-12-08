import { describe, expect, it } from "vitest";

import { certaintyOf, judge, provenFloor } from "../../src/services/CrmServices/StageJudge";

const open = (currentKey: string | null, target: string | null, floor: string | null, certainty: any = "alta") =>
  judge({ currentKey, currentType: "open", locked: false, target, floor, certainty });

describe("juiz de etapa: a IA só avança sozinha até onde os fatos provam", () => {
  it("avança quando a conversa prova a etapa", () => {
    expect(open("contact_started", "qualified", "qualified")).toMatchObject({ move: "qualified", suggest: null });
    expect(open("qualified", "proposal", "enrollment_in_progress")).toMatchObject({ move: "proposal" });
    // a rule of the code (no model) counts as sure
    expect(open("in_service", "qualified", "qualified", null)).toMatchObject({ move: "qualified" });
  });

  it("além do que os fatos provam: move até o provado e sugere o resto", () => {
    expect(open("contact_started", "ready_for_proposal", "qualified")).toMatchObject({ move: "qualified", suggest: "ready_for_proposal" });
    expect(open("qualified", "ready_for_proposal", "qualified")).toMatchObject({ move: null, suggest: "ready_for_proposal" });
    expect(open("in_service", "proposal", null)).toMatchObject({ move: null, suggest: "proposal" });
  });

  it("perder, sem resposta, follow-up e atendimento humano são sempre sugestão", () => {
    for (const t of ["no_interest", "no_response", "follow_up", "human_service"]) {
      expect(open("in_service", t, "proposal")).toMatchObject({ move: null, suggest: t });
    }
  });

  it("nunca volta etapa: o que a equipe fez não é desfeito, e não vira sugestão a cada mensagem", () => {
    expect(open("proposal", "qualified", "qualified")).toMatchObject({ move: null, suggest: null });
    expect(open("qualified", "in_service", "in_service", null)).toMatchObject({ move: null, suggest: null });
    expect(open("proposal", "no_response", "proposal")).toMatchObject({ move: null, suggest: "no_response" });
    // forward out of a column a person owns only with proof
    expect(open("proposal", "enrollment_in_progress", "enrollment_in_progress")).toMatchObject({ move: "enrollment_in_progress" });
    expect(open("proposal", "enrollment_in_progress", "proposal")).toMatchObject({ move: null, suggest: "enrollment_in_progress" });
  });

  it("lead ganho ou matriculado nunca é mexido; perdido só volta com confirmação", () => {
    expect(judge({ currentKey: "proposal", currentType: "open", locked: true, target: "enrollment_in_progress", floor: "enrollment_in_progress", certainty: "alta" })).toMatchObject({ move: null, suggest: null });
    expect(judge({ currentKey: "enrolled", currentType: "won", locked: false, target: "in_service", floor: "in_service", certainty: "alta" })).toMatchObject({ move: null, suggest: null });
    expect(judge({ currentKey: "no_interest", currentType: "lost", locked: false, target: "in_service", floor: "in_service", certainty: "alta" })).toMatchObject({ move: null, suggest: "in_service" });
  });

  it("certeza baixa, etapa desconhecida, a mesma etapa e Matriculado: nada", () => {
    expect(open("contact_started", "qualified", "qualified", "baixa")).toMatchObject({ move: null, suggest: null });
    expect(open("contact_started", "etapa_inventada", "qualified")).toMatchObject({ move: null, suggest: null });
    expect(open("qualified", "qualified", "qualified")).toMatchObject({ move: null, suggest: null });
    expect(open("enrollment_in_progress", "enrolled", "enrollment_in_progress")).toMatchObject({ move: null, suggest: null });
  });

  it("um lead em Sem resposta ou Follow-up volta à jornada quando os fatos provam", () => {
    expect(open("no_response", "in_service", "in_service")).toMatchObject({ move: "in_service" });
    expect(open("follow_up", "proposal", "qualified")).toMatchObject({ move: "qualified", suggest: "proposal" });
    expect(open("no_response", "in_service", null)).toMatchObject({ move: null, suggest: "in_service" });
  });

  it("certeza média nunca move: só sugere", () => {
    expect(open("contact_started", "qualified", "qualified", "media")).toMatchObject({ move: null, suggest: "qualified" });
  });

  it("coluna escolhida por uma pessoa (fora do mapa): sugestão", () => {
    expect(open(null, "qualified", "qualified")).toMatchObject({ move: null, suggest: "qualified" });
  });

  it("o piso provado vem dos fatos de cada fonte", () => {
    expect(provenFloor({})).toBeNull();
    expect(provenFloor({ teamWrote: true })).toBe("contact_started");
    expect(provenFloor({ teamWrote: true, leadReplied: true })).toBe("in_service");
    expect(provenFloor({ teamWrote: true, gradeSent: true })).toBe("qualified");
    expect(provenFloor({ analysis: "in_progress" })).toBe("curricular_analysis");
    expect(provenFloor({ analysis: "completed", gradeSent: true })).toBe("analysis_done");
    expect(provenFloor({ proposalSent: true })).toBe("proposal");
    expect(provenFloor({ proposalSent: true, proofSent: true })).toBe("enrollment_in_progress");
  });

  it("a certeza da IA é lida com rigor: sem ela, é baixa", () => {
    expect(certaintyOf("Alta")).toBe("alta");
    expect(certaintyOf("média")).toBe("media");
    expect(certaintyOf(undefined)).toBe("baixa");
    expect(certaintyOf("talvez")).toBe("baixa");
  });
});
