import { afterEach, describe, expect, it, vi } from "vitest";

// T16: GET /revenda/acesso diz só se QUEM PERGUNTA é o dono da revenda (dados fictícios)
const find = vi.fn();
vi.mock("../../src/models/User", () => ({ default: { findByPk: (...a: any[]) => find(...a) } }));
// o controller também usa o painel (arquivos dos clientes), que não é o assunto aqui
vi.mock("../../src/services/ResellerServices/Panel", () => ({}));

import { access } from "../../src/controllers/ResellerController";

const ask = async (user: any) => {
  const headers: Record<string, string> = {};
  let body: any;
  const res: any = { set: (k: string, v: string) => { headers[k] = v; return res; }, json: (v: any) => { body = v; return res; } };
  await access({ user } as any, res);
  return { body, headers };
};
const ADMIN = { id: 1, profile: "admin", role: "admin" };

afterEach(() => { vi.unstubAllEnvs(); find.mockReset(); });

describe("quem é o dono da revenda", () => {
  it("dono: administrador com o e-mail da própria conta na lista; a resposta só diz sim ou não e não fica em cache", async () => {
    vi.stubEnv("RESELLER_OWNER_EMAILS", "Dono@Revenda.test, outro@revenda.test");
    find.mockResolvedValue({ id: 1, email: "dono@revenda.test" });
    const r = await ask(ADMIN);
    expect(r.body).toEqual({ dono: true });
    expect(r.headers["Cache-Control"]).toBe("no-store");
  });

  it("administrador que não é dono, outros perfis e lista vazia: não (sem consultar o banco quando não é administrador)", async () => {
    vi.stubEnv("RESELLER_OWNER_EMAILS", "dono@revenda.test");
    find.mockResolvedValue({ id: 2, email: "admin@cliente.test" });
    expect((await ask(ADMIN)).body).toEqual({ dono: false });
    find.mockClear();
    for (const role of ["coordenacao", "consultor", "tutor"]) expect((await ask({ id: 3, profile: "user", role })).body).toEqual({ dono: false });
    vi.stubEnv("RESELLER_OWNER_EMAILS", "");
    expect((await ask(ADMIN)).body).toEqual({ dono: false });
    expect(find).not.toHaveBeenCalled();
  });
});
