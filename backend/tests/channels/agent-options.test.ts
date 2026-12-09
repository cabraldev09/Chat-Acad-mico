import { describe, expect, it } from "vitest";

import {
  currentOnly, greetingOf, handoffTargetOf, hearsAudio, leadFieldsOf, normalizeOptions, observeWritesOf, samplingOf, temperatureOf, toolEnabled, toolStagesOf, toolTagsOf, turnLimitActionOf
} from "../../src/services/AiServices/AgentOptions";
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
      tools: {
        buscar_curso: false, listar_polos: true, colocar_etiqueta: false, tirar_etiqueta: false, agendar_horario: false, encerrar_atendimento: false,
        criar_lead: false, atualizar_lead: false, mover_etapa: false, criar_tarefa: false, adicionar_nota: false
      },
      toolStages: [], leadFields: [], currentOnly: false, greeting: { enabled: false, text: "" }, turnLimitAction: "equipe",
      handoffTarget: { kind: "polo", queueId: null, userIds: [] }, observeWrites: false,
      offenseLimit: 2, idleClose: { enabled: false, askMinutes: 10, closeMinutes: 30 }
    });
  });
});

describe("ferramentas internas que mexem no CRM", () => {
  it("vêm todas desligadas e só ligam com true", () => {
    for (const name of ["criar_lead", "atualizar_lead", "mover_etapa", "criar_tarefa", "adicionar_nota", "tirar_etiqueta"] as const) {
      expect(toolEnabled({}, name)).toBe(false);
      expect(toolEnabled({ tools: { [name]: true } }, name)).toBe(true);
    }
  });
  it("atualizar_lead só sobrescreve campos conhecidos escolhidos pelo administrador", () => {
    expect(leadFieldsOf({})).toEqual([]);
    expect(leadFieldsOf({ leadFields: ["email", "cidade", "senha", "email", "__proto__"] })).toEqual(["email", "cidade"]);
  });
  it("mover_etapa guarda as etapas com id e nome, no máximo 30", () => {
    const stages = toolStagesOf({ toolStages: [{ id: 4, name: " Qualificado " }, { id: "x", name: "a" }, ...Array.from({ length: 40 }, (_, i) => ({ id: 10 + i, name: `E${i}` }))] });
    expect(stages[0]).toEqual({ id: 4, name: "Qualificado" });
    expect(stages).toHaveLength(30);
  });
});

describe("configurações do atendimento", () => {
  it("apenas atendimento atual vem desligado", () => {
    expect(currentOnly({})).toBe(false);
    expect(currentOnly({ currentOnly: true })).toBe(true);
    expect(currentOnly({ currentOnly: "sim" })).toBe(false);
  });
  it("a saudação automática precisa de texto e tem no máximo 300 caracteres", () => {
    expect(greetingOf({})).toEqual({ enabled: false, text: "" });
    expect(greetingOf({ greeting: { enabled: true, text: "   " } })).toEqual({ enabled: false, text: "" });
    expect(greetingOf({ greeting: { enabled: true, text: " Olá! Sou a Bia. " } })).toEqual({ enabled: true, text: "Olá! Sou a Bia." });
    expect(greetingOf({ greeting: { enabled: true, text: "a".repeat(400) } }).text).toHaveLength(300);
  });
  it("no limite de respostas: passa para a equipe, a não ser que escolham encerrar", () => {
    expect(turnLimitActionOf({})).toBe("equipe");
    expect(turnLimitActionOf({ turnLimitAction: "encerrar" })).toBe("encerrar");
    expect(turnLimitActionOf({ turnLimitAction: "outra" })).toBe("equipe");
  });
  it("quem assume: equipe do polo por padrão; fila ou atendentes só com a escolha completa", () => {
    expect(handoffTargetOf({})).toEqual({ kind: "polo", queueId: null, userIds: [] });
    expect(handoffTargetOf({ handoffTarget: { kind: "fila", queueId: "3" } })).toEqual({ kind: "fila", queueId: 3, userIds: [] });
    expect(handoffTargetOf({ handoffTarget: { kind: "fila" } })).toEqual({ kind: "polo", queueId: null, userIds: [] });
    expect(handoffTargetOf({ handoffTarget: { kind: "atendentes", userIds: [5, "6", "x", 5] } })).toEqual({ kind: "atendentes", queueId: null, userIds: [5, 6] });
    expect(handoffTargetOf({ handoffTarget: { kind: "atendentes", userIds: [] } }).kind).toBe("polo");
  });
  it("só acompanha: gravar no CRM vem desligado", () => {
    expect(observeWritesOf({})).toBe(false);
    expect(observeWritesOf({ observeWrites: true })).toBe(true);
  });
});

describe("histórico do agente", () => {
  it("as opções novas aparecem pelo nome no que mudou", async () => {
    const { changedLabels } = await import("../../src/services/AiServices/Revisions");
    const labels = changedLabels(
      { persona: { tone: "a" } },
      { persona: { tone: "a", greeting: { enabled: true, text: "Oi" }, handoffTarget: { kind: "fila", queueId: 2 }, tools: { criar_lead: true }, currentOnly: true, turnLimitAction: "encerrar", observeWrites: true, leadFields: ["email"], toolStages: [{ id: 1, name: "X" }] } }
    );
    for (const l of ["Saudação automática", "Quem assume ao transferir", "Ferramentas internas", "Apenas atendimento atual", "Ao atingir o limite de respostas", "Gravar no CRM o que perceber", "Campos que o agente pode corrigir", "Etapas para onde o agente pode mover"]) expect(labels).toContain(l);
    expect(labels).not.toContain("Como fala (tom, regras, estilo)");
    expect(changedLabels({ persona: { tone: "a" } }, { persona: { tone: "b" } })).toEqual(["Como fala (tom, regras, estilo)"]);
  });
});
