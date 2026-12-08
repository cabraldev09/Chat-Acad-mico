import { describe, expect, it } from "vitest";

import { ANY_MESSAGE_COOLDOWN_MS, parseEntry, pickEntryFlow } from "../../src/services/FlowServices/Entry";

// Automações (PR 1): como um fluxo começa pela mensagem da pessoa. Dados fictícios.
const flow = (id: number, entry: any) => ({ id, entry: JSON.stringify(entry) });
const now = Date.parse("2026-12-08T12:00:00Z");

describe("entrada do fluxo", () => {
  it("conhece a entrada nova \"qualquer mensagem\"", () => {
    expect(parseEntry({ type: "any_message" }).type).toBe("any_message");
    expect(parseEntry({ type: "nada" }).type).toBe("first_message");
  });

  it("palavra-chave vence a primeira mensagem, que vence qualquer mensagem", () => {
    const flows = [flow(1, { type: "any_message" }), flow(2, { type: "first_message" }), flow(3, { type: "keyword", keywords: ["bolsa"] })];
    expect(pickEntryFlow(flows, "quero bolsa", { ticketHadRuns: false, now })?.id).toBe(3);
    expect(pickEntryFlow(flows, "oi", { ticketHadRuns: false, now })?.id).toBe(2);
    expect(pickEntryFlow(flows, "oi", { ticketHadRuns: true, now })?.id).toBe(1);
  });

  it("qualquer mensagem começa de novo depois do intervalo, nunca antes", () => {
    const flows = [flow(1, { type: "any_message" })];
    const lastRunAt = { 1: new Date(now - 60000) };
    expect(pickEntryFlow(flows, "oi", { ticketHadRuns: true, lastRunAt, now })).toBeUndefined();
    expect(pickEntryFlow(flows, "oi", { ticketHadRuns: true, lastRunAt: { 1: new Date(now - ANY_MESSAGE_COOLDOWN_MS - 1) }, now })?.id).toBe(1);
    expect(ANY_MESSAGE_COOLDOWN_MS).toBe(10 * 60 * 1000);
  });

  it("com o agente da conexão, só palavra-chave vale", () => {
    const flows = [flow(1, { type: "any_message" }), flow(2, { type: "first_message" })];
    expect(pickEntryFlow(flows, "oi", { ticketHadRuns: false, keywordOnly: true, now })).toBeUndefined();
  });

  it("a entrada antiga \"any\" segue como primeira mensagem", () => {
    const flows = [flow(1, { type: "any" })];
    expect(pickEntryFlow(flows, "oi", { ticketHadRuns: false, now })?.id).toBe(1);
    expect(pickEntryFlow(flows, "oi", { ticketHadRuns: true, now })).toBeUndefined();
  });

  it("só por gatilho nunca começa pela mensagem", () => {
    expect(pickEntryFlow([flow(1, { type: "manual" })], "oi", { ticketHadRuns: false, now })).toBeUndefined();
  });
});
