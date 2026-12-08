import { describe, expect, it } from "vitest";

import { bestTimeText, nextBestSlot } from "../pages/CRM/bestTime";

describe("onda 4: melhor horário na ficha do lead", () => {
  it("mostra de onde veio o horário", () => {
    expect(bestTimeText({ source: "lead", text: "terça e quinta, das 19h às 21h" })).toBe("Costuma responder: terça e quinta, das 19h às 21h");
    expect(bestTimeText({ source: "course", text: "qualquer dia, das 9h às 11h" })).toBe("Costuma responder: qualquer dia, das 9h às 11h (pelo curso)");
    expect(bestTimeText({ source: "none", text: null })).toBeNull();
    expect(bestTimeText(null)).toBeNull();
  });

  it("o atalho marca o próximo início da janela, num dos dias do lead", () => {
    // segunda, 7 de dezembro de 2026, 20h30 (hora local do navegador)
    const now = new Date(2026, 11, 7, 20, 30);
    expect(nextBestSlot({ days: [2, 4], from: 19, to: 21 }, now)).toBe("2026-12-08T19:00");
    expect(nextBestSlot({ days: [], from: 21, to: 22 }, now)).toBe("2026-12-07T21:00");
    // menos de 30 minutos: vai para o dia seguinte
    expect(nextBestSlot({ days: [], from: 21, to: 22 }, new Date(2026, 11, 7, 20, 45))).toBe("2026-12-08T21:00");
    expect(nextBestSlot(null, now)).toBe("");
  });
});
