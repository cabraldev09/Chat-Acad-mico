import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));

import { cleanExample, styleGuide, MAX_LEN } from "../../src/services/CopilotServices/StyleExamples";
import { defaultConfig, validateConfig } from "../../src/services/CopilotServices/Policy";

describe("jeito de escrever do consultor (aprendizado do copiloto)", () => {
  it("troca o nome do cliente e dados pessoais, e descarta mensagem com valor, link ou número", () => {
    expect(cleanExample("Combinado, Maria Souza! Vou te mandar a grade do curso ainda hoje.", "Maria Souza")).toBe("Combinado, [cliente]! Vou te mandar a grade do curso ainda hoje.");
    expect(cleanExample("Pode me chamar neste número 11 98888-7777 quando quiser, tudo bem?", null)).toBeNull();
    expect(cleanExample("A mensalidade fica em R$ 199,00 com a bolsa que conversamos.", null)).toBeNull();
    expect(cleanExample("Segue o link para a inscrição: https://exemplo.com/inscricao ok?", null)).toBeNull();
    expect(cleanExample("Fechado, te espero no dia 12/03 no polo para a prova de ingresso.", null)).toBeNull();
  });

  it("descarta mensagem curta ou longa demais", () => {
    expect(cleanExample("Ok, combinado!", null)).toBeNull();
    expect(cleanExample("a".repeat(MAX_LEN + 1), null)).toBeNull();
  });

  it("o guia diz que é só estilo e fica vazio sem exemplos", () => {
    expect(styleGuide([])).toBe("");
    const g = styleGuide(["Que bom saber disso! Qual curso você tem em mente?"]);
    expect(g).toMatch(/só o estilo/);
    expect(g).toContain("- Que bom saber disso!");
  });

  it("a opção vem ligada por padrão e uma configuração antiga, sem o campo, continua válida e ligada", () => {
    expect(defaultConfig().learnStyle).toBe(true);
    const { learnStyle, ...old } = defaultConfig() as any;
    expect(validateConfig(old).learnStyle).toBe(true);
    expect(validateConfig({ ...old, learnStyle: false }).learnStyle).toBe(false);
    expect(() => validateConfig({ ...old, learnStyle: "sim" })).toThrow();
  });
});
