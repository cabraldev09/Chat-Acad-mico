import { describe, expect, it } from "vitest";

import { hearsAudio, normalizeOptions, samplingOf, temperatureOf, toolEnabled, toolTagsOf } from "../../src/services/AiServices/AgentOptions";
import { refusesSampling } from "../../src/services/AiServices/Provider";

describe("opções do modelo do agente", () => {
  it("sem temperatura escolhida, nada vai para o provedor", () => {
    expect(samplingOf({})).toEqual({});
    expect(samplingOf({ temperature: "" })).toEqual({});
    expect(samplingOf({ temperature: 0.3 })).toEqual({ temperature: 0.3 });
  });
  it("a temperatura fica entre 0 e 1", () => {
    expect(temperatureOf({ temperature: 7 })).toBe(1);
    expect(temperatureOf({ temperature: -1 })).toBe(0);
    expect(temperatureOf({ temperature: "abc" })).toBeNull();
  });
  it("ouvir áudios vem ligado e só desliga quando escolhido", () => {
    expect(hearsAudio({})).toBe(true);
    expect(hearsAudio({ understandAudio: false })).toBe(false);
  });
  it("reconhece quando o modelo recusa a temperatura", () => {
    expect(refusesSampling({ response: { status: 400, data: { error: { message: "Unsupported value: 'temperature' does not support 0.2" } } } })).toBe(true);
    expect(refusesSampling({ response: { status: 400, data: { error: { message: "max_tokens is too large" } } } })).toBe(false);
    expect(refusesSampling({ response: { status: 500, data: { error: { message: "temperature" } } } })).toBe(false);
  });
});

describe("ferramentas do agente", () => {
  it("as consultas vêm ligadas; colocar etiqueta vem desligada", () => {
    expect(toolEnabled({}, "buscar_curso")).toBe(true);
    expect(toolEnabled({}, "colocar_etiqueta")).toBe(false);
    expect(toolEnabled({ tools: { buscar_curso: false, colocar_etiqueta: true } }, "buscar_curso")).toBe(false);
    expect(toolEnabled({ tools: { colocar_etiqueta: true } }, "colocar_etiqueta")).toBe(true);
    // um valor que não é true não liga a ferramenta
    expect(toolEnabled({ tools: { listar_polos: "sim" } }, "listar_polos")).toBe(false);
  });
  it("só aceita etiquetas com id e nome, no máximo 20", () => {
    const tags = toolTagsOf({ toolTags: [{ id: 3, name: " Quer bolsa " }, { id: "x", name: "a" }, { id: 4, name: "" }, ...Array.from({ length: 30 }, (_, i) => ({ id: 10 + i, name: `T${i}` }))] });
    expect(tags[0]).toEqual({ id: 3, name: "Quer bolsa" });
    expect(tags).toHaveLength(20);
  });
  it("ao salvar, guarda todas as opções normalizadas", () => {
    expect(normalizeOptions({ temperature: 2, tools: { buscar_curso: false } })).toEqual({
      temperature: 1, understandAudio: true, toolTags: [], mode: "responde",
      tools: { buscar_curso: false, listar_polos: true, colocar_etiqueta: false, agendar_horario: false, encerrar_atendimento: false }
    });
  });
});
