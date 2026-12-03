import { afterEach, describe, expect, it, vi } from "vitest";

// ESP-017 (Auditor, item 1): the reseller panel and its buttons are only for the owner of the resale, named in RESELLER_OWNER_EMAILS,
// not for any administrator of the operation (the buttons become requests that the server runs as root).
const users: Record<number, { email: string }> = { 1: { email: "Dono@Operacao.test" }, 2: { email: "outro-admin@operacao.test" } };
vi.mock("../../src/models/User", () => ({ default: { findByPk: async (id: number) => users[id] || null } }));

import isResellerOwner from "../../src/middleware/isResellerOwner";

const run = async (user: any): Promise<{ status?: number; code?: string; passed: boolean }> => {
  let passed = false;
  try {
    await isResellerOwner({ user } as any, {} as any, () => { passed = true; });
    return { passed };
  } catch (err: any) {
    return { status: err.statusCode, code: err.message, passed };
  }
};

describe("isResellerOwner", () => {
  afterEach(() => { delete process.env.RESELLER_OWNER_EMAILS; });

  it("lets the owner in (e-mail from the list, in any case and with spaces)", async () => {
    process.env.RESELLER_OWNER_EMAILS = " socio@operacao.test , dono@operacao.TEST ";
    expect(await run({ id: "1", role: "admin" })).toEqual({ passed: true });
  });

  it("refuses another administrator of the operation with 403", async () => {
    process.env.RESELLER_OWNER_EMAILS = "dono@operacao.test";
    expect(await run({ id: "2", role: "admin" })).toEqual({ status: 403, code: "ERR_RESELLER_OWNER_ONLY", passed: false });
  });

  it("refuses everybody while the list is empty (the panel starts closed)", async () => {
    expect(await run({ id: "1", role: "admin" })).toEqual({ status: 403, code: "ERR_RESELLER_OWNER_ONLY", passed: false });
  });

  it("refuses the owner's e-mail on a profile that is not admin", async () => {
    process.env.RESELLER_OWNER_EMAILS = "dono@operacao.test";
    expect(await run({ id: "1", role: "coordenacao" })).toEqual({ status: 403, code: "ERR_RESELLER_OWNER_ONLY", passed: false });
  });
});

// Segurança S-R3: the list names e-mails, and an administrator can change another one's password and e-mail. So the owner's account is changed
// only by the owner (or another owner of the list), and no account gets an e-mail of the list unless an owner gives it.
import { assertMayChangeAccount } from "../../src/middleware/isResellerOwner";

const change = async (editorId: number, target: any, newEmail?: unknown): Promise<string> => {
  try { await assertMayChangeAccount(editorId, target, newEmail); return "ok"; } catch (err: any) { return `${err.statusCode} ${err.message}`; }
};

describe("the owner's account (S-R3)", () => {
  afterEach(() => { delete process.env.RESELLER_OWNER_EMAILS; delete users[3]; });
  const owner = { id: 1, email: "Dono@Operacao.test" };
  const other = { id: 2, email: "outro-admin@operacao.test" };

  it("another administrator cannot change the owner's account (password, e-mail, role) nor remove it", async () => {
    process.env.RESELLER_OWNER_EMAILS = "dono@operacao.test";
    expect(await change(2, owner)).toBe("403 ERR_RESELLER_OWNER_ACCOUNT");
    expect(await change(2, owner, "novo@operacao.test")).toBe("403 ERR_RESELLER_OWNER_ACCOUNT");
  });

  it("nobody but an owner puts an e-mail of the list on an account (their own, someone else's or a new one)", async () => {
    process.env.RESELLER_OWNER_EMAILS = "dono@operacao.test, socio@operacao.test";
    expect(await change(2, other, " SOCIO@operacao.test ")).toBe("403 ERR_RESELLER_OWNER_ACCOUNT");
    expect(await change(2, null, "socio@operacao.test")).toBe("403 ERR_RESELLER_OWNER_ACCOUNT");
    expect(await change(1, null, "socio@operacao.test")).toBe("ok");
  });

  it("the owner changes their own account and the others'; others change the rest as before", async () => {
    process.env.RESELLER_OWNER_EMAILS = "dono@operacao.test";
    expect(await change(1, owner, "dono@operacao.test")).toBe("ok");
    expect(await change(1, owner)).toBe("ok");
    expect(await change(1, other, "outro-admin@operacao.test")).toBe("ok");
    expect(await change(2, other, "outro-admin2@operacao.test")).toBe("ok");
    expect(await change(2, null, "novo@operacao.test")).toBe("ok");
  });

  it("another owner of the list may change the owner's account", async () => {
    users[3] = { email: "socio@operacao.test" };
    process.env.RESELLER_OWNER_EMAILS = "dono@operacao.test,socio@operacao.test";
    expect(await change(3, owner, "dono@operacao.test")).toBe("ok");
  });

  it("with the list empty (panel closed) nothing changes", async () => {
    expect(await change(2, owner, "x@y.z")).toBe("ok");
  });
});
