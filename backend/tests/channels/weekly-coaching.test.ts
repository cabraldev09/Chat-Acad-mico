import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres" } }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: vi.fn(async (_k: string, fallback: string) => fallback), setSetting: vi.fn() }));

import { BODY_MAX, averageNote, consultantNotice, isoWeekOf, managerNotice, periodsBefore, TeamRow } from "../../src/workers/WeeklyCoaching";
import { coachingOf, ReadRow } from "../../src/services/ReadingServices/Coaching";
import { IMPROVE } from "../../src/services/ReadingServices/Kinds";

const evaluation = (notes: Record<string, number>, improve: string[]) => ({ notes, improve, whyNot: "" });
const row = (leadId: number, ev: any, situation = "sem_resposta", objection: string | null = null): ReadRow =>
  ({ userId: 7, leadId, enrolled: false, toConfirm: false, situation, objection, evaluation: ev });
const period = { from: "2026-11-23", to: "2026-11-29" };

describe("treino semanal: aviso do consultor", () => {
  it("traz a nota média, os 3 pontos a melhorar com o como fazer e os motivos de perda", () => {
    const c = coachingOf(7, "Ana Souza", [
      row(1, evaluation({ tecnica: 8, persuasao: 6, negociacao: 7, ortografia: 9, agilidade: 4 }, ["followup", "enviar_proposta", "responder_rapido"])),
      row(2, evaluation({ tecnica: 6, persuasao: 6, negociacao: 5, ortografia: 9, agilidade: 6 }, ["followup", "enviar_proposta", "tratar_objecao"])),
      row(3, evaluation({ tecnica: 7, persuasao: 7, negociacao: 6, ortografia: 8, agilidade: 5 }, ["followup", "criar_urgencia"]))
    ]);
    const notice = consultantNotice(c, period)!;
    expect(notice.title).toBe("Seu treino da semana");
    expect(notice.body).toContain("3 conversas avaliadas de 23/11 a 29/11");
    expect(notice.body).toContain(`Nota média ${String(averageNote(c)).replace(".", ",")}`);
    expect(notice.body).toContain("mais baixa: agilidade, 5,0");
    expect(notice.body).toContain(`1) ${IMPROVE.followup.label} (3): ${IMPROVE.followup.how}`);
    expect(notice.body).toContain(`2) ${IMPROVE.enviar_proposta.label} (2): ${IMPROVE.enviar_proposta.how}`);
    expect(notice.body).toContain("3) ");
    expect(notice.body).not.toContain("4) ");
    expect(notice.body).toContain("Principais motivos de perda:");
    expect(notice.body.length).toBeLessThanOrEqual(BODY_MAX);
    expect(notice.body).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
  });

  it("ninguém recebe aviso sem conversa avaliada", () => {
    expect(consultantNotice(coachingOf(7, "Ana", []), period)).toBeNull();
    expect(consultantNotice(coachingOf(7, "Ana", [row(1, null)]), period)).toBeNull();
  });

  it("o texto mais longo possível cabe no aviso", () => {
    const all = Object.keys(IMPROVE);
    const rows = Array.from({ length: 30 }, (_, i) => row(i + 1, evaluation({ tecnica: 5 }, all.slice(i % 5, (i % 5) + 3)), "desistiu", "preco"));
    const notice = consultantNotice(coachingOf(7, "Ana", rows), period)!;
    expect(notice.body.length).toBeLessThanOrEqual(BODY_MAX);
  });
});

describe("treino semanal: aviso da gestão", () => {
  const r = (userId: number, name: string, avg: number | null, prevAvg: number | null, followup = 0, evaluated = 4): TeamRow => ({ userId, name, avg, prevAvg, followup, evaluated });

  it("ranking, quem melhorou e quem precisa de ajuda", () => {
    const notice = managerNotice([r(1, "Ana Souza", 8.2, 7.1), r(2, "Bruno Lima", 5.4, 5.6), r(3, "Carla Dias", 7.0, 7.0, 4), r(4, "Davi Reis", null, null, 0, 0)], period)!;
    expect(notice.title).toBe("Treino da equipe na semana");
    expect(notice.body).toContain("3 consultores com conversas avaliadas");
    expect(notice.body).toContain("Ranking: 1. Ana S. 8,2; 2. Carla D. 7,0; 3. Bruno L. 5,4.");
    expect(notice.body).toContain("Melhoraram: Ana S. (7,1 para 8,2).");
    expect(notice.body).toContain("Precisam de ajuda: Bruno L. (nota 5,4), Carla D. (nota 7,0, sem retorno em 4 conversas).");
    expect(notice.body).not.toContain("Davi");
  });

  it("sem ninguém abaixo da linha, a menor média ainda aparece; sozinho, não", () => {
    expect(managerNotice([r(1, "Ana", 8, null), r(2, "Bia", 7, null)], period)!.body).toContain("Precisam de ajuda: Bia (nota 7,0).");
    expect(managerNotice([r(1, "Ana", 8, null)], period)!.body).not.toContain("Precisam de ajuda");
  });

  it("sem ninguém avaliado, sem aviso", () => {
    expect(managerNotice([r(1, "Ana", null, null, 0, 0)], period)).toBeNull();
    expect(managerNotice([], period)).toBeNull();
  });
});

describe("treino semanal: semana e período", () => {
  it("semana ISO", () => {
    expect(isoWeekOf("2026-11-30")).toBe("2026-W49");
    expect(isoWeekOf("2027-01-04")).toBe("2027-W01");
    expect(isoWeekOf("2026-12-28")).toBe("2026-W53");
  });

  it("os 7 dias antes da segunda e os 7 anteriores", () => {
    expect(periodsBefore("2026-11-30")).toEqual({ week: { from: "2026-11-23", to: "2026-11-29" }, previous: { from: "2026-11-16", to: "2026-11-22" } });
  });
});
