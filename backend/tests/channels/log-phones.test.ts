import { describe, expect, it } from "vitest";

import { maskPhones } from "../../src/utils/logger";

// LGPD: the phone numbers of leads and students never go whole to the logs
describe("telefones nos logs", () => {
  it("esconde o meio do número e do endereço da conversa do WhatsApp", () => {
    expect(maskPhones("WhatsApp Cloud: 5569993258103 fora da lista permitida, enviando para 556993258103")).toBe("WhatsApp Cloud: 5569*****03 fora da lista permitida, enviando para 5569*****03");
    expect(maskPhones("send to 5511987654321@c.us failed")).toBe("send to 5511*****21@c.us failed");
  });
  it("não mexe em ids, horários e valores", () => {
    const line = "Payment 19 refresh failed at 1764633600000; ticket 553 lead 5512 amount 55.90";
    expect(maskPhones(line)).toBe(line);
  });
});
