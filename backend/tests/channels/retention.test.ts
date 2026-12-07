import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/database", () => ({
  default: { query: vi.fn(async (sql: string) => { if (sql.includes('"AiUsage"')) throw new Error("lock timeout"); return [[], { rowCount: 0 }]; }) }
}));
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: vi.fn(), setSetting: vi.fn() }));

import { runRetention, RULES } from "../../src/workers/DataRetention";

describe("limpeza noturna", () => {
  it("informa a tabela que falhou (o dia só conta como feito quando nenhuma falha) e limpa os webhooks já processados", async () => {
    const { trimmed, failed } = await runRetention();
    expect(failed).toEqual(["AiUsage"]);
    expect(trimmed.AgentTurnLogs).toBe(0);
    // A-5: the comments of the Instagram and of the Pages keep the id, the name and the text of whoever commented: they do not stay forever
    expect(RULES.some(r => r.table === "InstagramCommentActions" && r.days <= 180 && /createdAt/.test(r.where))).toBe(true);
    expect(RULES.some(r => r.table === "MetaWebhookEvents" && /status IN \('done', 'failed'\)/.test(r.where))).toBe(true);
  });
});
