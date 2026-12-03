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
