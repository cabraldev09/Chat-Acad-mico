import { describe, expect, it, vi, beforeEach } from "vitest";
import { decode, sign } from "jsonwebtoken";

const showUser = vi.fn();
vi.mock("../../src/services/UserServices/ShowUserService", () => ({ default: (...a: any[]) => showUser(...a) }));
vi.mock("../../src/utils/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
// the links of the chains of the logins, in memory
const rows = new Map<string, any>();
vi.mock("../../src/models/RefreshSession", () => {
  const row = (r: any) => Object.assign(r, { reload: async () => r });
  return {
    default: {
      create: async (v: any) => { rows.set(v.id, row({ ...v, usedAt: null, revokedAt: null })); return rows.get(v.id); },
      findByPk: async (id: string) => rows.get(id) || null,
      update: async (patch: any, { where }: any) => {
        let n = 0;
        rows.forEach(r => {
          const fits = Object.entries(where).every(([k, v]) => (v === null ? r[k] == null : r[k] === v));
          if (fits) { Object.assign(r, patch); n += 1; }
        });
        return [n];
      },
      destroy: async () => 0
    }
  };
});

import AppError from "../../src/errors/AppError";
import authConfig from "../../src/config/auth";
import { RefreshTokenService } from "../../src/services/AuthServices/RefreshTokenService";

const res = () => ({ clearCookie: vi.fn() }) as any;
const refresh = (payload: object, secret = authConfig.refreshSecret, opts: object = { expiresIn: "7d" }) => sign(payload, secret, opts as any);
const user = { id: 3, name: "Pessoa", tokenVersion: 2, profile: "user", role: "consultor" };

beforeEach(() => { showUser.mockReset(); rows.clear(); delete process.env.REFRESH_REUSE_GRACE_MS; });

describe("renovação da sessão: só login perdido de verdade vira 401", () => {
  it("renova e gira os tokens quando tudo confere (duas renovações com o mesmo cookie dão certo)", async () => {
    showUser.mockResolvedValue(user);
    const token = refresh({ id: 3, tokenVersion: 2 });
    const [a, b] = await Promise.all([RefreshTokenService(res(), token), RefreshTokenService(res(), token)]);
    expect(a.newToken).toBeTruthy();
    expect(b.newToken).toBeTruthy();
  });

  it("cada cookie de renovação vale uma vez: usado de novo depois da margem, encerra a cadeia inteira daquele login", async () => {
    showUser.mockResolvedValue(user);
    process.env.REFRESH_REUSE_GRACE_MS = "50";
    const first = await RefreshTokenService(res(), refresh({ id: 3, tokenVersion: 2 }));
    const second = await RefreshTokenService(res(), first.refreshToken);
    expect((decode(second.refreshToken) as any).fam).toBe((decode(first.refreshToken) as any).fam);
    // the same cookie at the same moment (two tabs): still fine
    expect((await RefreshTokenService(res(), first.refreshToken)).newToken).toBeTruthy();
    await new Promise(r => setTimeout(r, 80));
    // the old cookie again, later: a copy. Refused, and the newest link of that login stops too
    const r1 = res();
    await expect(RefreshTokenService(r1, first.refreshToken)).rejects.toMatchObject({ statusCode: 401 });
    expect(r1.clearCookie).toHaveBeenCalled();
    await expect(RefreshTokenService(res(), second.refreshToken)).rejects.toMatchObject({ statusCode: 401 });
    // another login of the same person (another family) goes on
    const other = await RefreshTokenService(res(), refresh({ id: 3, tokenVersion: 2 }));
    expect((await RefreshTokenService(res(), other.refreshToken)).newToken).toBeTruthy();
  });

  it("um cookie de cadeia que não existe (ou de outra pessoa) é recusado", async () => {
    showUser.mockResolvedValue(user);
    await expect(RefreshTokenService(res(), refresh({ id: 3, tokenVersion: 2, jti: "nao-existe", fam: "x" }))).rejects.toMatchObject({ statusCode: 401 });
  });

  it("token inválido, de outra chave ou vencido: 401 e o cookie é apagado", async () => {
    for (const token of ["lixo", refresh({ id: 3, tokenVersion: 2 }, "outra-chave"), refresh({ id: 3, tokenVersion: 2 }, authConfig.refreshSecret, { expiresIn: -10 })]) {
      const r = res();
      await expect(RefreshTokenService(r, token)).rejects.toMatchObject({ message: "ERR_SESSION_EXPIRED", statusCode: 401 });
      expect(r.clearCookie).toHaveBeenCalledWith("jrt", expect.anything());
    }
  });

  it("versão diferente (saída em outro lugar) ou pessoa removida: 401 e o cookie é apagado", async () => {
    showUser.mockResolvedValueOnce({ ...user, tokenVersion: 3 });
    const r1 = res();
    await expect(RefreshTokenService(r1, refresh({ id: 3, tokenVersion: 2 }))).rejects.toMatchObject({ statusCode: 401 });
    expect(r1.clearCookie).toHaveBeenCalled();
    showUser.mockRejectedValueOnce(new AppError("ERR_NO_USER_FOUND", 404));
    const r2 = res();
    await expect(RefreshTokenService(r2, refresh({ id: 3, tokenVersion: 2 }))).rejects.toMatchObject({ statusCode: 401 });
    expect(r2.clearCookie).toHaveBeenCalled();
  });

  it("falha do momento (banco fora do ar) NÃO derruba a sessão: o erro sobe como está e o cookie fica", async () => {
    showUser.mockRejectedValueOnce(new Error("connection terminated unexpectedly"));
    const r = res();
    const error: any = await RefreshTokenService(r, refresh({ id: 3, tokenVersion: 2 })).catch(e => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(AppError);
    expect(error.message).toMatch(/connection terminated/);
    expect(r.clearCookie).not.toHaveBeenCalled();
  });
});
