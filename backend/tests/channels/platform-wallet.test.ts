import { afterEach, describe, expect, it, vi } from "vitest";

// Segurança S-C3: the Wallet ID of the reseller (PLATFORM_PAYEE_CODE) is checked at Efí when the payments are configured or tested, and the panel
// of the reseller sees only its last 4 characters and whether Efí accepted it (a wrong one would send the 5% to someone else, or always fail).
const store: Record<string, string> = {};
vi.mock("../../src/helpers/AppSettings", () => ({
  getSetting: async (k: string, d = "") => (k in store ? store[k] : d),
  setSetting: async (k: string, v: string) => { store[k] = v; }
}));
vi.mock("../../src/services/PaymentServices/EfiClient", () => ({ loadConfig: async () => ({ clientId: "id", clientSecret: "secret", env: "sandbox" }) }));
vi.mock("../../src/services/PaymentServices/EfiBilletClient", () => ({ checkPayeeCode: async () => undefined }));

import AppError from "../../src/errors/AppError";
import { verifyPlatformWallet, walletView } from "../../src/services/ResellerServices/PlatformWallet";

const refused = async () => { throw new AppError("Efí: payee_code inválido", 400, { efiStatus: 400 }); };
const offline = async () => { throw new AppError("Efí: timeout", 400, { efiStatus: 0 }); };

describe("Wallet ID da plataforma (S-C3)", () => {
  afterEach(() => { delete process.env.PLATFORM_FEE_PCT; delete process.env.PLATFORM_PAYEE_CODE; Object.keys(store).forEach(k => delete store[k]); });
  const on = (code = "ABCDEF123456XY12") => { process.env.PLATFORM_FEE_PCT = "5"; process.env.PLATFORM_PAYEE_CODE = code; };

  it("the fee off (the operation of the owner): nothing is checked nor shown", async () => {
    expect(await verifyPlatformWallet(async () => { throw new Error("called"); })).toBeNull();
    expect(await walletView()).toBeNull();
  });

  it("accepted by Efí: conferido, with only the last 4 characters", async () => {
    on();
    const v = await verifyPlatformWallet(async () => undefined, new Date("2026-12-03T10:00:00Z"));
    expect(v).toEqual({ final: "XY12", situacao: "conferido", em: "2026-12-03T10:00:00.000Z" });
    expect(await walletView()).toEqual(v);
    expect(JSON.stringify(await walletView())).not.toContain("ABCDEF");
  });

  it("refused by Efí (4xx): recusado, with Efí's reason; a network failure is not a refusal", async () => {
    on();
    expect((await verifyPlatformWallet(refused))!.situacao).toBe("recusado");
    expect((await walletView())!.erro).toMatch(/payee_code inválido/);
    expect((await verifyPlatformWallet(offline))!.situacao).toBe("nao_conferido");
  });

  it("a Wallet ID changed after the check, or never checked, shows nao_conferido", async () => {
    on();
    expect((await walletView())!.situacao).toBe("nao_conferido");
    await verifyPlatformWallet(async () => undefined);
    on("ZZZZZZ999999QQ34");
    expect(await walletView()).toMatchObject({ final: "QQ34", situacao: "nao_conferido" });
  });

  it("a fee with no valid Wallet ID: sem_wallet (everything goes to the monthly invoice)", async () => {
    on("x");
    expect(await walletView()).toMatchObject({ final: "", situacao: "sem_wallet" });
    expect(await verifyPlatformWallet(async () => { throw new Error("called"); })).toMatchObject({ situacao: "sem_wallet" });
  });
});
