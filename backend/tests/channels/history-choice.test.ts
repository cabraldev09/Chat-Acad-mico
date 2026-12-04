import { describe, expect, it, vi } from "vitest";
import { Op } from "sequelize";

// user 7 (the owner) and user 2 (a coordination) are in polo 3; user 5 (another coordination) in polo 9
vi.mock("../../src/models/PoloMember", () => ({
  default: {
    findAll: async (q: any) => (q?.where?.userId === 5 ? [{ poloId: 9 }] : [{ poloId: 3 }]),
    count: async (q: any) => (q?.where?.userId === 7 && q?.where?.poloId?.[Op.in]?.includes(3) ? 1 : 0)
  }
}));
vi.mock("../../src/models/Whatsapp", () => ({ default: {} }));
vi.mock("../../src/models/WhatsappHistoryChoice", () => ({ default: { create: async () => ({}) } }));

import { choiceText, copyWindowOf, mayChooseHistory, parseChoice } from "../../src/services/WbotServices/HistoryChoice";

const conn = (extra: any = {}) => ({ id: 1, ownerId: 7, historyMode: null, ...extra } as any);

describe("WhatsApp por QR: escolha do histórico por número (ESP-016)", () => {
  it("só aceita 'só mensagens novas' ou 7, 30 e 90 dias", () => {
    expect(parseChoice({ mode: "none", days: 90, aiReading: true })).toEqual({ mode: "none", days: null, aiReading: false });
    expect(parseChoice({ mode: "days", days: 30, aiReading: true })).toEqual({ mode: "days", days: 30, aiReading: true });
    expect(parseChoice({ mode: "days", days: "7" })).toEqual({ mode: "days", days: 7, aiReading: false });
    // "Todo o histórico": 0 dias = sem limite (o número fica idêntico ao celular)
    expect(parseChoice({ mode: "days", days: 0 })).toEqual({ mode: "days", days: 0, aiReading: false });
    expect(parseChoice({ mode: "days", days: "0", aiReading: true })).toEqual({ mode: "days", days: 0, aiReading: true });
    for (const bad of [{}, { mode: "days" }, { mode: "days", days: 15 }, { mode: "tudo" }]) expect(() => parseChoice(bad)).toThrow("ERR_HISTORY_CHOICE_INVALID");
  });
  it("sem escolha ou com 'só mensagens novas' nada antigo é copiado; com dias, a janela é a escolhida", () => {
    expect(copyWindowOf({ historyMode: null, historyDays: 90 })).toBeNull();
    expect(copyWindowOf({ historyMode: "none", historyDays: 90 })).toBeNull();
    expect(copyWindowOf({ historyMode: "days", historyDays: 30 })).toBe(30);
    // os números de antes podiam ter 0 (= tudo o que o celular der): continua igual
    expect(copyWindowOf({ historyMode: "days", historyDays: 0 })).toBe(0);
  });
  it("diz a escolha em uma frase", () => {
    expect(choiceText({ historyMode: null })).toBe("Ainda não escolhido");
    expect(choiceText({ historyMode: "none" })).toBe("Só mensagens novas");
    expect(choiceText({ historyMode: "days", historyDays: 30, historyAiReading: false })).toBe("Últimos 30 dias, sem leitura da IA");
    expect(choiceText({ historyMode: "days", historyDays: 90, historyAiReading: true })).toBe("Últimos 90 dias, a IA lê");
    expect(choiceText({ historyMode: "days", historyDays: 0, historyAiReading: false })).toBe("Todo o histórico, sem leitura da IA");
  });
  it("a primeira escolha é do dono ou da gestão do polo; mudar é só da administração e da coordenação do polo do dono", async () => {
    const owner = { id: 7, role: "consultor", profile: "user" };
    const admin = { id: 1, role: "admin", profile: "admin" };
    const coordSame = { id: 2, role: "coordenacao", profile: "user" };
    const coordOther = { id: 5, role: "coordenacao", profile: "user" };
    const colleague = { id: 8, role: "consultor", profile: "user" };
    expect(await mayChooseHistory(owner, conn())).toBe(true);
    expect(await mayChooseHistory(owner, conn({ historyMode: "days" }))).toBe(false);
    expect(await mayChooseHistory(colleague, conn())).toBe(false);
    expect(await mayChooseHistory(admin, conn({ historyMode: "days" }))).toBe(true);
    expect(await mayChooseHistory(coordSame, conn({ historyMode: "days" }))).toBe(true);
    expect(await mayChooseHistory(coordOther, conn({ historyMode: "days" }))).toBe(false);
    // número sem dono (da instituição): só a administração
    expect(await mayChooseHistory(coordSame, conn({ ownerId: null }))).toBe(false);
    expect(await mayChooseHistory(admin, conn({ ownerId: null }))).toBe(true);
  });
});
