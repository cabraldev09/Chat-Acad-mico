import { describe, expect, it } from "vitest";
import { needsTimeFix } from "../../src/helpers/ChatMirror";

const MIN = 60000;
const readAt = Date.UTC(2026, 11, 4, 1, 0);
const chatTime = Date.UTC(2026, 7, 5, 21, 5); // a última atividade da conversa no WhatsApp: 05/08 17:05 em Porto Velho

describe("a lista espelha a hora do WhatsApp", () => {
  it("hora posta por uma reação antiga (20:04 de hoje) volta para a do WhatsApp", () => {
    expect(needsTimeFix({ lastMessageAt: readAt - 56 * MIN, lastMessageType: "reaction", chatTime, readAt })).toBe(true);
  });
  it("qualquer hora nossa mais nova que a do WhatsApp, lida antes da leitura do celular, é corrigida", () => {
    expect(needsTimeFix({ lastMessageAt: chatTime + 10 * MIN, lastMessageType: "chat", chatTime, readAt })).toBe(true);
  });
  it("igual à do WhatsApp (até 1 minuto de diferença): nada muda", () => {
    expect(needsTimeFix({ lastMessageAt: chatTime + 30000, lastMessageType: "chat", chatTime, readAt })).toBe(false);
    expect(needsTimeFix({ lastMessageAt: chatTime - 5 * MIN, lastMessageType: "chat", chatTime, readAt })).toBe(false);
  });
  it("mensagem enviada depois da leitura do celular não é desfeita", () => {
    expect(needsTimeFix({ lastMessageAt: readAt + 5000, lastMessageType: "chat", chatTime, readAt })).toBe(false);
  });
  it("reação de agora (menos de 10 minutos) fica na lista", () => {
    expect(needsTimeFix({ lastMessageAt: readAt - 3 * MIN, lastMessageType: "reaction", chatTime, readAt })).toBe(false);
  });
  it("sem hora nossa ou sem hora do WhatsApp: nada muda", () => {
    expect(needsTimeFix({ lastMessageAt: null, lastMessageType: "chat", chatTime, readAt })).toBe(false);
    expect(needsTimeFix({ lastMessageAt: readAt - 56 * MIN, lastMessageType: "chat", chatTime: 0, readAt })).toBe(false);
  });
});
