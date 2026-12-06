import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres" } }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: vi.fn(async (_k: string, fallback: string) => fallback), setSetting: vi.fn() }));

import { coachingOf, readRowOf } from "../../src/services/ReadingServices/Coaching";
import { IMPROVE } from "../../src/services/ReadingServices/Kinds";
import { BODY_MAX, consultantNotice } from "../../src/workers/WeeklyCoaching";

const kept = (situation: string, evaluation: any, extra: any = {}) => JSON.stringify({ isLead: true, situation, objection: null, ...extra, evaluation, action: "andamento" });
const ev = (over: any = {}) => ({ notes: { tecnica: 7, persuasao: 6, negociacao: 6, ortografia: 8, agilidade: 5 }, improve: ["followup"], whyNot: "", sentGrade: null, sentProposal: null, followUp: null, ...over });

describe("leitura das conversas por etapa do funil", () => {
  const rows = [
    readRowOf(1, 1, kept("desistiu", ev(), { objection: "preco" }), false, "Proposta enviada"),
    readRowOf(1, 2, kept("desistiu", ev(), { objection: "preco" }), false, "Proposta enviada"),
    readRowOf(1, 3, kept("sem_resposta", ev()), false, "Proposta enviada"),
    readRowOf(1, 4, kept("sem_resposta", ev()), false, "Primeiro contato"),
    readRowOf(1, 5, kept("desistiu", ev(), { objection: "tempo" }), false, null),
    readRowOf(1, 6, kept("em_andamento", ev()), false, "Qualificado"),
    readRowOf(1, 7, kept("matriculado", ev({ sentGrade: true, sentProposal: true, followUp: true })), true, "Documentação"),
    readRowOf(1, 8, kept("matriculado", ev({ sentGrade: true, sentProposal: true, followUp: false })), true, "Documentação"),
    readRowOf(1, 9, kept("matriculado", ev({ sentGrade: false, sentProposal: true, followUp: null })), true, "Proposta enviada")
  ].filter(Boolean) as any[];

  it("a etapa vem do CRM (onde o lead estava ao ser perdido ou matriculado), nunca da IA", () => {
    expect(rows[0].stage).toBe("Proposta enviada");
    expect(readRowOf(1, 1, kept("desistiu", ev(), { stage: "Inventada" }), false).stage).toBe(null);
  });

  it("onde ele perde: até 3 etapas, da que mais perde, com os motivos; ainda em negociação não é perda", () => {
    const c = coachingOf(1, "Ana", rows);
    expect(c.byStage.lost).toEqual([
      { stage: "Proposta enviada", n: 3, reasons: [{ reason: "Preço / mensalidade", n: 2 }, { reason: "Sem resposta", n: 1 }] },
      { stage: "Primeiro contato", n: 1, reasons: [{ reason: "Sem resposta", n: 1 }] },
      { stage: "Sem etapa", n: 1, reasons: [{ reason: "Horário incompatível", n: 1 }] }
    ].map(x => expect.objectContaining({ stage: x.stage, n: x.n, reasons: x.reasons.map(r => expect.objectContaining(r)) })));
    expect(c.byStage.lost.length).toBeLessThanOrEqual(3);
  });

  it("onde ele matricula e o que fez nas conversas que viraram matrícula", () => {
    const c = coachingOf(1, "Ana", rows);
    expect(c.byStage.won).toEqual([{ stage: "Documentação", n: 2 }, { stage: "Proposta enviada", n: 1 }]);
    expect(c.byStage.wonPattern).toEqual([
      { key: "sentProposal", label: "Enviou a proposta", pct: 100, n: 3 },
      { key: "sentGrade", label: "Enviou a grade", pct: 66.7, n: 3 },
      { key: "followUp", label: "Fez o retorno", pct: 50, n: 2 }
    ]);
  });

  it("sem leituras: listas vazias", () => {
    expect(coachingOf(2, "Bia", []).byStage).toEqual({ lost: [], won: [], wonPattern: [] });
  });
});

describe("treino semanal: o que estudar e onde treinar", () => {
  const period = { from: "2026-11-23", to: "2026-11-29" };
  const lost = (id: number, stage: string, improve: string[]) => readRowOf(7, id, kept("desistiu", ev({ improve }), { objection: "preco" }), false, stage);

  it("traz Estudar (o ponto a melhorar mais frequente) e Treinar na etapa (onde mais perde)", () => {
    const c = coachingOf(7, "Ana", [lost(1, "Proposta enviada", ["tratar_objecao"]), lost(2, "Proposta enviada", ["tratar_objecao", "followup"]), lost(3, "Qualificado", ["followup"]), lost(4, "Proposta enviada", ["tratar_objecao"])] as any[]);
    const notice = consultantNotice(c, period)!;
    expect(notice.body).toContain(`Estudar: ${IMPROVE.tratar_objecao.label}.`);
    expect(notice.body).toContain("Treinar na etapa: Proposta enviada.");
    expect(notice.body.length).toBeLessThanOrEqual(BODY_MAX);
  });

  it("sem perda com etapa, não inventa etapa", () => {
    const c = coachingOf(7, "Ana", [readRowOf(7, 1, kept("em_andamento", ev()), false, "Qualificado")] as any[]);
    expect(consultantNotice(c, period)!.body).not.toContain("Treinar na etapa");
  });
});
