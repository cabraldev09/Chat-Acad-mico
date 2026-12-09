import { beforeEach, describe, expect, it, vi } from "vitest";

// "Esqueci a senha" e os assistentes conectados: pedir o link não derruba nada (qualquer um pode pedir com o e-mail de outra pessoa);
// só a troca da senha, concluída com o link, desconecta os assistentes, junto das sessões (tokenVersion).
const st = vi.hoisted(() => ({ revoked: [] as Array<[number, string]>, user: null as any }));

vi.mock("../../src/database", () => ({ default: { getDialect: () => "postgres", query: async () => [] } }));
vi.mock("../../src/services/McpServices/OAuth", () => ({ revokeAllOf: vi.fn(async (id: number, reason: string) => { st.revoked.push([id, reason]); }) }));
vi.mock("../../src/services/MailServices/SendMail", () => ({ mailConfigured: async () => true, sendMail: vi.fn(async () => undefined) }));
vi.mock("../../src/services/MailServices/Notify", () => ({ frontBase: () => "https://app.exemplo.test", notify: vi.fn() }));
vi.mock("../../src/services/MailServices/Templates", () => ({ passwordChangedMail: () => ({}), resetPasswordMail: () => ({}) }));
vi.mock("../../src/models/User", () => ({ default: { findOne: async () => st.user, findByPk: async () => st.user } }));
vi.mock("../../src/models/PasswordReset", () => ({
  default: {
    count: async () => 0,
    create: vi.fn(async (d: any) => d),
    update: vi.fn(async () => [1, [{ userId: 5, purpose: "reset" }]])
  }
}));

import { confirmReset, requestReset } from "../../src/services/AuthServices/PasswordResetService";

beforeEach(() => {
  st.revoked = [];
  st.user = { id: 5, name: "Ana", email: "ana@exemplo.test", tokenVersion: 2, update: vi.fn(async () => undefined) };
});

describe("Redefinir a senha e os assistentes conectados", () => {
  it("pedir o link não desconecta os assistentes", async () => {
    await requestReset("ana@exemplo.test", "10.0.0.1");
    expect(st.revoked).toEqual([]);
  });
  it("concluir a troca desconecta os assistentes, junto das sessões", async () => {
    await confirmReset("a".repeat(64), "senha-nova-123");
    expect(st.user.update).toHaveBeenCalledWith({ password: "senha-nova-123", tokenVersion: 3 });
    expect(st.revoked).toEqual([[5, "senha"]]);
  });
});
