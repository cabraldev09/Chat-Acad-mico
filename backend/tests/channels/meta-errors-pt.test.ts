import { describe, expect, it } from "vitest";

import { META_ERROR_CODES, explainMetaError, metaFailureNote } from "../../src/helpers/MetaErrors";

// the codes the Cloud API sends most often in a "failed" status: each one gets a short explanation and what to do, in Portuguese
describe("erros da Meta em português", () => {
  it("cada código conhecido tem explicação e o que fazer, sem emoji e curtos", () => {
    const codes = [131047, 131026, 131049, 131051, 132000, 132001, 132012, 132018, 135000, 130472, 131056, 133010, 131042, 130497];
    expect([...META_ERROR_CODES].sort()).toEqual([...codes].sort());
    for (const code of codes) {
      const e = explainMetaError(code);
      expect(e, String(code)).not.toBeNull();
      expect(e!.text.length).toBeGreaterThan(10);
      expect(e!.action.length).toBeGreaterThan(10);
      expect(e!.text.length + e!.action.length).toBeLessThan(220);
      expect(/\p{Extended_Pictographic}/u.test(e!.text + e!.action)).toBe(false);
    }
  });

  it("a janela de 24 horas manda usar um modelo", () => {
    expect(explainMetaError(131047)!.action).toMatch(/modelo/i);
    expect(explainMetaError("131047")!.text).toMatch(/24 horas/);
  });

  it("código desconhecido ou vazio não inventa explicação", () => {
    expect(explainMetaError(999999)).toBeNull();
    expect(explainMetaError(0)).toBeNull();
    expect(explainMetaError(undefined)).toBeNull();
  });

  it("a nota da conversa usa o texto em português e cai no texto da Meta quando o código é desconhecido", () => {
    expect(metaFailureNote(131026, "Message undeliverable")).toMatch(/^a Meta não entregou a mensagem: .*WhatsApp.*\(código 131026\)$/);
    expect(metaFailureNote(999, "Some error")).toBe("a Meta não entregou a mensagem: Some error (código 999)");
    expect(metaFailureNote(0, "")).toBe("a Meta não entregou a mensagem: erro (código ?)");
  });
});
