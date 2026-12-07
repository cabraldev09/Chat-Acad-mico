import { describe, expect, it } from "vitest";
import { minutesLabel, reportText } from "../../src/services/AnalyticsServices/WeeklyReportText";

const week = { newLeads: 20, enrollments: 3, conversion: 12.5, replyMinutes: 18, answeredRate: 90, feePaid: 450 };
const before = { newLeads: 15, enrollments: 3, conversion: 10, replyMinutes: 30, answeredRate: 85.5, feePaid: 300 };
const health = { total: 40, emDia: 25, esfriando: 10, parados: 5 };

describe("the weekly report of the results", () => {
  it("each number next to the week before, in plain words", () => {
    const t = reportText(week, before, health, { from: "2026-11-30", to: "2026-12-06" });
    expect(t.title).toBe("Resultado da semana 30/11 a 06/12: 3 matrículas");
    expect(t.body).toContain("Leads novos: 20 (+5)");
    expect(t.body).toContain("Matrículas: 3 (igual à semana anterior)");
    expect(t.body).toContain("Conversão: 12,5% (+2,5 p.p.)");
    expect(t.body).toContain("Tempo de resposta: 18 min (12 min mais rápido)");
    expect(t.body).toContain("Carteira aberta: 40 leads, 25 em dia, 10 esfriando e 5 parados");
  });
  it("no data is said as such, never as zero", () => {
    const t = reportText({ ...week, conversion: null, replyMinutes: null, answeredRate: null }, before, { total: 0, emDia: 0, esfriando: 0, parados: 0 }, { from: "2026-11-30", to: "2026-12-06" });
    expect(t.body).toContain("Conversão: sem dados");
    expect(t.body).toContain("Tempo de resposta: sem dados");
    expect(t.body).toContain("nenhum lead em andamento");
  });
  it("minutes, hours and days", () => {
    expect(minutesLabel(45)).toBe("45 min");
    expect(minutesLabel(90)).toBe("1,5 h");
    expect(minutesLabel(3 * 1440)).toBe("3 dias");
  });
});
