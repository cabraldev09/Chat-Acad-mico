import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/database", () => ({ default: { query: vi.fn() } }));
vi.mock("../../src/models/Lead", () => ({ default: {} }));
vi.mock("../../src/models/LeadTask", () => ({ default: {} }));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: vi.fn(async (_k: string, d: string) => d), setSetting: vi.fn() }));
vi.mock("../../src/services/CrmServices/Tasks", () => ({ ensureTask: vi.fn() }));

import { RISK_RULES, RiskSignals, scoreRisk, signalsOf, suggestionFor } from "../../src/services/RetentionServices/Risk";

const none: RiskSignals = { portalDays: null, unansweredHours: null, overdueDays: null, npsScore: null, onboardingDays: null, tutorDays: null };
const DAY = 86400000;

describe("nota de risco de evasão: regras transparentes", () => {
  it("sem nenhum sinal a nota é zero, sem motivo", () => {
    expect(scoreRisk(none)).toEqual({ score: 0, level: "low", reasons: [], main: null });
  });

  it("cada sinal soma os seus pontos só a partir do limite", () => {
    expect(scoreRisk({ ...none, portalDays: RISK_RULES.portal.days - 1 }).score).toBe(0);
    expect(scoreRisk({ ...none, portalDays: RISK_RULES.portal.days }).score).toBe(RISK_RULES.portal.points);
    expect(scoreRisk({ ...none, unansweredHours: 23 }).score).toBe(0);
    expect(scoreRisk({ ...none, unansweredHours: 24 }).score).toBe(RISK_RULES.unanswered.points);
    expect(scoreRisk({ ...none, npsScore: 7 }).score).toBe(0);
    expect(scoreRisk({ ...none, npsScore: 6 }).score).toBe(RISK_RULES.nps.points);
    expect(scoreRisk({ ...none, npsScore: 0 }).score).toBe(RISK_RULES.nps.points);
    expect(scoreRisk({ ...none, overdueDays: 0 }).score).toBe(0);
    expect(scoreRisk({ ...none, overdueDays: 5 }).score).toBe(RISK_RULES.payment.points);
    expect(scoreRisk({ ...none, onboardingDays: 13 }).score).toBe(0);
    expect(scoreRisk({ ...none, onboardingDays: 14 }).score).toBe(RISK_RULES.onboarding.points);
    expect(scoreRisk({ ...none, tutorDays: 30 }).score).toBe(RISK_RULES.tutor.points);
  });

  it("a soma para em 100 e o motivo principal é o de mais peso", () => {
    const all = scoreRisk({ portalDays: 40, unansweredHours: 72, overdueDays: 10, npsScore: 3, onboardingDays: 30, tutorDays: 45 });
    expect(all.score).toBe(100);
    expect(all.level).toBe("high");
    expect(all.reasons).toHaveLength(6);
    expect(all.main).toBe("unanswered");
    const two = scoreRisk({ ...none, portalDays: 20, tutorDays: 31 });
    expect(two.score).toBe(35);
    expect(two.level).toBe("low");
    expect(two.main).toBe("portal");
    expect(scoreRisk({ ...none, unansweredHours: 30, overdueDays: 2 }).level).toBe("attention");
  });

  it("os motivos são frases curtas em português, sem emoji", () => {
    const r = scoreRisk({ portalDays: 16, unansweredHours: 50, overdueDays: 1, npsScore: 4, onboardingDays: 20, tutorDays: 31 });
    const texts = r.reasons.map(x => x.text);
    expect(texts).toContain("Não entra no portal do aluno há 16 dias.");
    expect(texts).toContain("Escreveu há 2 dias e ainda não teve resposta.");
    expect(texts).toContain("Tem cobrança vencida há 1 dia.");
    expect(texts).toContain("Deu nota 4 na pesquisa de satisfação.");
    expect(texts).toContain("A ambientação não foi concluída depois de 20 dias de matrícula.");
    expect(texts).toContain("Sem contato do tutor há 31 dias.");
    texts.forEach(t => expect(t).not.toMatch(/\p{Extended_Pictographic}/u));
  });

  it("a mensagem pronta segue o motivo principal, com o primeiro nome, uma pergunta e sem promessa", () => {
    const text = suggestionFor("payment", "Maria Souza");
    expect(text.startsWith("Olá, Maria!")).toBe(true);
    expect((text.match(/\?/g) || []).length).toBe(1);
    expect(text).not.toMatch(/R\$|\d+%|desconto|garant|prazo/i);
    (["portal", "unanswered", "payment", "nps", "onboarding", "tutor"] as const).forEach(k => {
      const t = suggestionFor(k, "Ana");
      expect((t.match(/\?/g) || []).length).toBe(1);
      expect(t).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(t).not.toMatch(/\{\{/);
    });
    expect(suggestionFor(null, "")).not.toMatch(/\{\{|, !/);
  });

  it("a cobrança vencida conta dias de calendário do fuso da empresa, não horas desde o meio-dia UTC (de madrugada em Porto Velho não perde um dia)", () => {
    const row = { tutorId: null, enrolledAt: null, onboardingStatus: "done", portalAt: null, lastInAt: null, lastOutAt: null, tutorAt: null, overdueSince: "2026-11-25", npsScore: null };
    // 01:00 and 15:00 in Porto Velho on 2026-12-01: both are 6 days after 2026-11-25
    expect(signalsOf(row, Date.UTC(2026, 11, 1, 5)).overdueDays).toBe(6);
    expect(signalsOf(row, Date.UTC(2026, 11, 1, 19)).overdueDays).toBe(6);
    // 23:30 on 2026-12-01 in Porto Velho is still 6 days (02:30 UTC of the next day)
    expect(signalsOf(row, Date.UTC(2026, 11, 2, 3, 30)).overdueDays).toBe(6);
  });

  it("os sinais vêm das datas: a última palavra do aluno sem resposta, a ambientação parada e o tutor sem contato", () => {
    const now = Date.UTC(2026, 11, 2, 15);
    const enrolledAt = new Date(now - 40 * DAY);
    const s = signalsOf({
      tutorId: 5, enrolledAt, onboardingStatus: "started", portalAt: new Date(now - 20 * DAY),
      lastInAt: new Date(now - 30 * 3600000), lastOutAt: new Date(now - 3 * DAY), tutorAt: null, overdueSince: "2026-11-25", npsScore: 5
    }, now);
    expect(s).toEqual({ portalDays: 20, unansweredHours: 30, overdueDays: 7, npsScore: 5, onboardingDays: 40, tutorDays: 40 });
    // the team answered after the student: nothing waits; the onboarding is done; no tutor, no portal
    const calm = signalsOf({ tutorId: null, enrolledAt, onboardingStatus: "done", portalAt: null, lastInAt: new Date(now - 2 * DAY), lastOutAt: new Date(now - DAY), tutorAt: null, overdueSince: null, npsScore: null }, now);
    expect(calm).toEqual(none);
    expect(scoreRisk(calm).score).toBe(0);
  });
});
