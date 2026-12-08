import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: async (_k: string, d: string) => d, setSetting: async () => undefined }));
vi.mock("../../src/helpers/AppTime", () => ({ getAppTz: () => "America/Porto_Velho", dayBounds: () => ({ start: new Date(), end: new Date() }) }));

import { standardWeek } from "../../src/helpers/BusinessTime";
import { addBusinessDays, bestWindow, businessHours, businessOf, emptyGrid, hourOf, windowText } from "../../src/services/AnalyticsServices/ReplyHours";

const week = { enabled: true, days: standardWeek() };

describe("onda 4: melhor horário", () => {
  it("acha as duas horas com mais respostas e os dias que se destacam", () => {
    const g = emptyGrid();
    g[2][20] = 6; g[2][19] = 3; g[4][20] = 5; g[4][19] = 2; g[1][10] = 1;
    const w = bestWindow(g)!;
    expect(w).toMatchObject({ from: 19, to: 21, days: [2, 4], total: 17 });
    expect(windowText(w)).toBe("terça e quinta, das 19h às 21h");
  });

  it("dias parecidos viram 'qualquer dia' e grade vazia não tem janela", () => {
    const g = emptyGrid();
    for (let d = 0; d < 7; d += 1) g[d][9] = 3;
    expect(windowText(bestWindow(g)!)).toBe("qualquer dia, das 9h às 10h");
    expect(bestWindow(emptyGrid())).toBeNull();
  });

  it("o piloto só olha as horas do horário comercial", () => {
    const g = emptyGrid();
    g[2][20] = 9; g[2][16] = 2; g[2][17] = 1;
    const hours = businessHours(week);
    expect(hours.has(20)).toBe(false);
    expect(hours.has(17)).toBe(true);
    expect(bestWindow(g, hours)).toMatchObject({ from: 16, to: 18 });
  });

  it("dias úteis pulam o fim de semana", () => {
    // sexta, 4 de dezembro de 2026, 15h em Porto Velho (19h UTC)
    const friday = new Date("2026-12-04T19:00:00Z");
    expect(hourOf(friday)).toEqual({ dow: 5, hour: 15 });
    expect(addBusinessDays(friday, 1, week).toISOString()).toBe("2026-12-07T19:00:00.000Z");
    expect(addBusinessDays(friday, 2, week).toISOString()).toBe("2026-12-08T19:00:00.000Z");
    expect(addBusinessDays(friday, 0, week).toISOString()).toBe(friday.toISOString());
  });

  it("sem horário da empresa, vale a semana padrão", () => {
    expect(businessOf({ enabled: false, days: {} } as any).enabled).toBe(true);
    expect(businessOf(null).days["6"]).toEqual([]);
  });
});
