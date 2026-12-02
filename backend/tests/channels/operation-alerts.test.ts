import { describe, expect, it } from "vitest";

import { operationNotices } from "../../src/workers/OperationAlerts";

describe("alertas de operação no sino da gestão", () => {
  it("nada pendente: nenhum aviso", () => {
    expect(operationNotices({ uncertain: 0, metaFailed: 0 })).toEqual([]);
  });
  it("envios sem confirmação: um aviso com a quantidade e o caminho para conferir", () => {
    const [n] = operationNotices({ uncertain: 1, metaFailed: 0 });
    expect(n.key).toBe("uncertain");
    expect(n.level).toBe("warning");
    expect(n.title).toMatch(/^1 envio sem confirmação/);
    expect(n.link).toBe("/configuracoes?secao=entregas");
    expect(operationNotices({ uncertain: 12, metaFailed: 0 })[0]).toMatchObject({ level: "urgent", title: expect.stringMatching(/^12 envios sem confirmação/) });
  });
  it("mensagens da Meta que falharam de vez: aviso urgente", () => {
    const list = operationNotices({ uncertain: 3, metaFailed: 2 });
    expect(list.map(n => n.key)).toEqual(["uncertain", "meta_failed"]);
    expect(list[1]).toMatchObject({ level: "urgent", title: expect.stringMatching(/^2 mensagens da Meta não puderam ser processadas/) });
  });
});
