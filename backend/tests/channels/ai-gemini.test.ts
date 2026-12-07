import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: async (_k: string, d = "") => d }));

import { fromGeminiResponse, geminiChat, toGeminiRequest } from "../../src/services/AiServices/Gemini";
import { explainProviderError } from "../../src/services/AiServices/Provider";
import { cacheFactorsOf, defaultPriceOf } from "../../src/services/AiServices/Prices";
import { usageCounts } from "../../src/services/AiServices/Policy";

const tools = [{ type: "function", function: { name: "salvar_lead", description: "Salvar", parameters: { type: "object", properties: { curso: { type: "string", description: "Curso" } }, required: ["curso"], additionalProperties: false } } }];

describe("Gemini: o pedido no formato da API generateContent", () => {
  it("instrução do sistema, falas, ferramentas, limite de resposta e temperatura", () => {
    const req = toGeminiRequest({
      model: "gemini-2.5-flash",
      max_completion_tokens: 350,
      temperature: 0.3,
      messages: [{ role: "system", content: "Você atende matrículas." }, { role: "user", content: "Oi" }, { role: "assistant", content: "Olá!" }, { role: "user", content: "Quero Direito" }],
      tools,
      parallel_tool_calls: false
    });
    expect(req.systemInstruction).toEqual({ parts: [{ text: "Você atende matrículas." }] });
    expect(req.contents.map((c: any) => c.role)).toEqual(["user", "model", "user"]);
    expect(req.contents[2].parts).toEqual([{ text: "Quero Direito" }]);
    const decl = req.tools[0].functionDeclarations[0];
    expect(decl.name).toBe("salvar_lead");
    // the API refuses keys out of its schema subset (additionalProperties)
    expect(decl.parameters).toEqual({ type: "object", properties: { curso: { type: "string", description: "Curso" } }, required: ["curso"] });
    expect(req.generationConfig).toMatchObject({ maxOutputTokens: 350, temperature: 0.3, thinkingConfig: { thinkingBudget: 0 } });
  });

  it("ferramenta sem parâmetros vai sem schema (o Gemini recusa objeto vazio)", () => {
    const req = toGeminiRequest({ model: "gemini-2.5-flash", messages: [{ role: "user", content: "oi" }], tools: [{ type: "function", function: { name: "listar_polos", description: "Polos", parameters: { type: "object", properties: {} } } }] });
    expect(req.tools[0].functionDeclarations[0]).toEqual({ name: "listar_polos", description: "Polos" });
  });

  it("o Pro sempre pensa um pouco: orçamento mínimo de raciocínio e espaço a mais na resposta", () => {
    const req = toGeminiRequest({ model: "gemini-2.5-pro", max_tokens: 300, messages: [{ role: "user", content: "oi" }] });
    expect(req.generationConfig.thinkingConfig).toEqual({ thinkingBudget: 128 });
    expect(req.generationConfig.maxOutputTokens).toBeGreaterThan(300);
  });

  it("resposta em JSON quando pedida", () => {
    const req = toGeminiRequest({ model: "gemini-2.5-flash", messages: [{ role: "user", content: "oi" }], response_format: { type: "json_object" } });
    expect(req.generationConfig.responseMimeType).toBe("application/json");
  });

  it("ida e volta da ferramenta: a chamada do modelo e o resultado com o nome da função", () => {
    const answer = fromGeminiResponse({
      candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "salvar_lead", args: { curso: "Direito" } }, thoughtSignature: "sig" }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 8 }
    });
    const message = answer.choices[0].message;
    expect(message.tool_calls).toHaveLength(1);
    expect(message.tool_calls[0].function).toEqual({ name: "salvar_lead", arguments: JSON.stringify({ curso: "Direito" }) });
    const req = toGeminiRequest({
      model: "gemini-2.5-flash",
      messages: [{ role: "user", content: "Quero Direito" }, message, { role: "tool", tool_call_id: message.tool_calls[0].id, content: JSON.stringify({ completo: true }) }]
    });
    // the model's turn goes back exactly as it came (with the thought signature the API requires)
    expect(req.contents[1]).toEqual({ role: "model", parts: [{ functionCall: { name: "salvar_lead", args: { curso: "Direito" } }, thoughtSignature: "sig" }] });
    expect(req.contents[2]).toEqual({ role: "user", parts: [{ functionResponse: { name: "salvar_lead", response: { completo: true } } }] });
  });

  it("vários resultados de ferramenta seguidos vão numa única fala", () => {
    const message = { role: "assistant", content: "", tool_calls: [{ id: "a", type: "function", function: { name: "x", arguments: "{}" } }, { id: "b", type: "function", function: { name: "y", arguments: "{}" } }] };
    const req = toGeminiRequest({ model: "gemini-2.5-flash", messages: [{ role: "user", content: "oi" }, message, { role: "tool", tool_call_id: "a", content: "texto solto" }, { role: "tool", tool_call_id: "b", content: "{\"ok\":1}" }] });
    expect(req.contents).toHaveLength(3);
    expect(req.contents[1].parts.map((p: any) => p.functionCall.name)).toEqual(["x", "y"]);
    expect(req.contents[2].parts).toEqual([{ functionResponse: { name: "x", response: { resultado: "texto solto" } } }, { functionResponse: { name: "y", response: { ok: 1 } } }]);
  });
});

describe("Gemini: a resposta no formato que o agente já entende", () => {
  it("texto e uso de tokens (o raciocínio conta como saída, o cache dentro da entrada)", () => {
    const out = fromGeminiResponse({
      candidates: [{ content: { role: "model", parts: [{ text: "Olá! " }, { text: "Qual curso?" }, { text: "pensando", thought: true }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 120, cachedContentTokenCount: 100, candidatesTokenCount: 10, thoughtsTokenCount: 5 }
    });
    expect(out.choices[0].message.content).toBe("Olá! Qual curso?");
    expect(out.choices[0].message.tool_calls).toBeUndefined();
    expect(usageCounts(out.usage)).toEqual({ input: 120, output: 15, cacheRead: 100, cacheWrite: 0 });
  });

  it("bloqueio pelos filtros de segurança vira erro explicado", () => {
    let err: any;
    try { fromGeminiResponse({ promptFeedback: { blockReason: "SAFETY" }, usageMetadata: { promptTokenCount: 10 } }); } catch (e) { err = e; }
    expect(err).toBeTruthy();
    expect(explainProviderError(err).code).toBe("safety_block");
    err = null;
    try { fromGeminiResponse({ candidates: [{ finishReason: "PROHIBITED_CONTENT" }] }); } catch (e) { err = e; }
    expect(explainProviderError(err).code).toBe("safety_block");
  });

  it("a chave vai no cabeçalho, nunca no endereço", async () => {
    const post = vi.fn().mockResolvedValue({ data: { candidates: [{ content: { parts: [{ text: "ok" }] } }], usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 1 } } });
    const out = await geminiChat(post, "AIzaChaveDeTesteSimulada000000000000000", { model: "gemini-2.5-flash", messages: [{ role: "user", content: "oi" }], max_completion_tokens: 20 });
    expect(out.choices[0].message.content).toBe("ok");
    const [url, , cfg] = post.mock.calls[0];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent");
    expect(url).not.toMatch(/key=/);
    expect(cfg.headers["x-goog-api-key"]).toBe("AIzaChaveDeTesteSimulada000000000000000");
    expect(cfg.timeout).toBeGreaterThan(0);
  });
});

describe("Gemini: erros em palavras que o dono entende", () => {
  it("chave inválida (o Gemini responde 400, não 401)", () => {
    const err = { response: { status: 400, data: { error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } } } };
    const f = explainProviderError(err, "gemini-2.5-flash");
    expect(f.code).toBe("key_refused");
    expect(f.detail).toMatch(/Gemini/);
  });
  it("cota esgotada", () => {
    const err = { response: { status: 429, data: { error: { code: 429, message: "You exceeded your current quota, please check your plan and billing details.", status: "RESOURCE_EXHAUSTED" } } } };
    expect(explainProviderError(err).code).toBe("no_balance");
  });
  it("a chave nunca aparece no texto do erro", () => {
    const err = { response: { status: 400, data: { error: { message: "bad request for AIzaSyA1234567890abcdefghijklmnopqrstu", status: "INVALID_ARGUMENT" } } } };
    expect(explainProviderError(err).detail).not.toMatch(/AIzaSy/);
  });
});

describe("Gemini: preço e cache para o teto diário", () => {
  it("preço de referência dos modelos Gemini", () => {
    expect(defaultPriceOf("gemini-2.5-flash")).toEqual({ in: 0.3, out: 2.5 });
    expect(defaultPriceOf("gemini-2.5-flash-lite")).toEqual({ in: 0.1, out: 0.4 });
    expect(defaultPriceOf("gemini-2.5-pro")).toEqual({ in: 1.25, out: 10 });
  });
  it("fator do cache por provedor", () => {
    expect(cacheFactorsOf("claude-haiku-5-5")).toEqual([0.1, 1.25]);
    expect(cacheFactorsOf("gpt-4o-mini")).toEqual([0.5, 1]);
    expect(cacheFactorsOf("gemini-2.5-flash")).toEqual([0.25, 1]);
  });
});
