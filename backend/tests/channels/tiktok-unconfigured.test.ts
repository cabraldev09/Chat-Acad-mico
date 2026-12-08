import { describe, expect, it, vi } from "vitest";

// TikTok ainda não cadastrado (sem client key nem secret, nenhuma configuração gravada): as duas rotas que a tela de contas chama
// respondem 200 com o estado vazio, nunca um erro. A tela mostra o formulário para a administração e o aviso para os outros.
vi.mock("../../src/helpers/AppSettings", () => ({ getSetting: vi.fn(async (_k: string, d: string) => d), setSetting: vi.fn() }));
vi.mock("../../src/models/Setting", () => ({ default: { findOne: vi.fn(async () => null) } }));
vi.mock("../../src/models/SocialAccount", () => ({ default: { findAll: vi.fn(async () => []), findByPk: vi.fn(async () => null) } }));
vi.mock("../../src/models/SocialPost", () => ({ default: { update: vi.fn() } }));
vi.mock("../../src/models/PoloMember", () => ({ default: { findAll: vi.fn(async () => []), count: vi.fn(async () => 0) } }));

import { accounts, getApp } from "../../src/controllers/TiktokController";

const res = () => { const r: any = { json: vi.fn(() => r), status: vi.fn(() => r) }; return r; };

describe("TikTok sem o app cadastrado", () => {
  it("contas: 200, sem conta, sem app, e diz se a pessoa pode cadastrar", async () => {
    const r = res();
    await accounts({ user: { id: 1, profile: "admin" } } as any, r);
    expect(r.status).not.toHaveBeenCalled();
    expect(r.json).toHaveBeenCalledWith({ configured: false, enabled: false, audited: false, canConfigure: true, accounts: [] });
    const c = res();
    await accounts({ user: { id: 2, profile: "coordenacao" } } as any, c);
    expect(c.json.mock.calls[0][0]).toMatchObject({ configured: false, canConfigure: false, accounts: [] });
  });
  it("app: 200 com os campos vazios e o endereço de retorno para o formulário", async () => {
    const r = res();
    await getApp({ user: { id: 1, profile: "admin" } } as any, r);
    const body = r.json.mock.calls[0][0];
    expect(body).toMatchObject({ clientKey: "", clientSecret: "", configured: false, enabled: false, uploadMode: "file" });
    expect(body.redirectUri).toMatch(/\/oauth\/tiktok\/callback$/);
  });
});
