import { describe, expect, it, vi } from "vitest";

vi.mock("../services/api", () => ({ default: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() } }));

import { copyReportOf } from "../pages/Connections";

const report = (r) => ({ historyReport: JSON.stringify(r) });

describe("relatório da cópia do celular em Conexões", () => {
  it("diz quantas ficaram de fora por serem mais antigas que o período, sem parecer erro", () => {
    const r = copyReportOf(report({ chats: 48, considered: 329, empty: 109, failed: 0, old: 172, days: 7 }));
    expect(r.text).toBe("Trazidas 48 de 329 conversas do celular: 109 sem mensagem, 172 mais antigas que 7 dias");
    expect(r.alert).toBe(false);
  });
  it("só alerta quando alguma conversa falhou ou a conta não fecha", () => {
    expect(copyReportOf(report({ chats: 300, considered: 312, empty: 10, failed: 2, old: 0, days: 0 })).alert).toBe(true);
    expect(copyReportOf(report({ chats: 40, considered: 100, empty: 10, failed: 0, old: 0, days: 0 })).alert).toBe(true);
    expect(copyReportOf(report({ chats: 312, considered: 312, empty: 0, failed: 0 })).alert).toBe(false);
  });
});
