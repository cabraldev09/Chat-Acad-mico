import { beforeEach, describe, expect, it, vi } from "vitest";

// "Conectar Instagram": the coordination reaches only the connections of its own polos (A-1) and stays the owner of what it connects (A-2).
// The Meta is simulated: no real call leaves the test.
process.env.PUBLIC_URL = "https://api.escola.test";

const settings: Record<string, string> = {};
vi.mock("axios", () => ({
  default: {
    post: vi.fn(async (url: string) => ({ data: /subscribed_apps/.test(url) ? { success: true } : { access_token: "curto", permissions: "instagram_business_basic" } })),
    get: vi.fn(async (url: string) => ({ data: /\/me$/.test(url) ? { user_id: "777", username: "escola", account_type: "BUSINESS" } : { access_token: "longo", expires_in: 5184000 } }))
  }
}));
vi.mock("../../src/helpers/AppSettings", () => ({
  getSetting: vi.fn(async (k: string, fallback: string) => (k in settings ? settings[k] : fallback)),
  setSetting: vi.fn(async (k: string, v: string) => { settings[k] = v; })
}));
vi.mock("../../src/utils/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../../src/libs/socket", () => ({ getIO: () => ({ emit: vi.fn() }) }));
vi.mock("../../src/services/MailServices/Notify", () => ({ frontBase: () => "https://app.escola.test" }));
vi.mock("../../src/services/PostServices/Instagram", () => ({ PUBLISH_PERMISSION: "instagram_business_content_publish", instagramEnabled: vi.fn(async () => false) }));
vi.mock("../../src/services/ChannelServices/ChannelStatus", () => ({ setChannelStatus: vi.fn(async (w: any, s: string) => { w.status = s; }) }));
const conns: any[] = [];
const make = (v: any) => {
  const w: any = { id: 50 + conns.length, status: "CONNECTED", channel: "instagram", ...v };
  w.update = vi.fn(async (p: any) => Object.assign(w, p));
  conns.push(w);
  return w;
};
vi.mock("../../src/models/Whatsapp", () => ({
  default: {
    findAll: vi.fn(async ({ where }: any) => conns.filter(w => w.channel === where.channel)),
    findByPk: vi.fn(async (id: number) => conns.find(w => w.id === id) || null),
    findOne: vi.fn(async ({ where }: any) => conns.find(w => w.name === where.name) || null)
  }
}));
// 1 = administrator; 7 and 9 = coordination of polo 10; 8 = coordination of polo 20 (with the real `role`, as in the database)
vi.mock("../../src/models/User", () => ({ default: { findByPk: vi.fn(async (id: number) => ({ id, profile: id === 1 ? "admin" : "user", role: id === 1 ? "admin" : "coordenacao" })) } }));
const members: Record<number, number[]> = { 7: [10], 9: [10], 8: [20] };
vi.mock("../../src/models/PoloMember", () => ({
  default: {
    findAll: vi.fn(async ({ where }: any) => (members[where.userId] || []).map(poloId => ({ poloId }))),
    count: vi.fn(async ({ where }: any) => (members[where.userId] || []).filter(p => (where.poloId[Object.getOwnPropertySymbols(where.poloId)[0]] as number[]).includes(p)).length)
  }
}));
vi.mock("../../src/services/WhatsappService/CreateWhatsAppService", () => ({ default: vi.fn(async (v: any) => ({ whatsapp: make(v) })) }));

import { authorize, callback } from "../../src/controllers/ChannelOAuthController";
import { signState } from "../../src/helpers/MetaApp";

const user = (id: number) => ({ id, profile: id === 1 ? "admin" : "user", role: id === 1 ? "admin" : "coordenacao" });
const login = async (userId: number, whatsappId: number | null) => {
  const res: any = { redirect: vi.fn(), json: vi.fn((b: any) => b) };
  await callback({ query: { state: signState(userId, whatsappId, undefined, "instagram"), code: "c" } } as any, res);
  return String(res.redirect.mock.calls[0][0]);
};
const owned = (ownerId: number | null, igUserId = "777") => make({ name: `Instagram de ${ownerId}`, ownerId, config: JSON.stringify({ mode: "oauth", igUserId, accessToken: "antigo" }) });

beforeEach(() => {
  conns.length = 0;
  Object.keys(settings).forEach(k => delete settings[k]);
  settings.meta_app_id = "1234567890";
  settings.meta_app_secret = "segredo-do-app";
});

describe("login do Instagram: alcance da conexão e dono", () => {
  it("A-2: a coordenação que conecta fica como dona; o administrador deixa sem dono", async () => {
    expect(await login(9, null)).toContain("instagram=ok");
    expect(conns[0].ownerId).toBe(9);
    conns.length = 0;
    expect(await login(1, null)).toContain("instagram=ok");
    expect(conns[0].ownerId).toBeNull();
  });

  it("A-1: a coordenação de outro polo não reconecta a conexão do polo 10 nem a da instituição", async () => {
    const theirs = owned(9);
    expect(await login(8, theirs.id)).toContain("instagram=erro");
    const institution = owned(null, "888");
    expect(await login(8, institution.id)).toContain("instagram=erro");
    expect(theirs.update).not.toHaveBeenCalled();
    expect(institution.update).not.toHaveBeenCalled();
  });

  it("A-1: a mesma conta do Instagram já conectada por outro polo não é sobrescrita", async () => {
    const theirs = owned(9, "777");
    expect(await login(8, null)).toContain("instagram=erro");
    expect(theirs.update).not.toHaveBeenCalled();
    expect(conns).toHaveLength(1);
  });

  it("A-1: o administrador e a coordenação do mesmo polo reconectam", async () => {
    const theirs = owned(9);
    expect(await login(7, theirs.id)).toContain("instagram=ok");
    expect(JSON.parse(theirs.config)).toBeTruthy();
    expect(theirs.update).toHaveBeenCalled();
    const institution = owned(null, "888");
    expect(await login(1, institution.id)).toContain("instagram=ok");
  });

  it("A-1: o endereço do login recusa a conexão de outro polo (403) e libera a do próprio polo", async () => {
    const theirs = owned(9);
    const res: any = { json: vi.fn((b: any) => b) };
    await expect(authorize({ user: user(8), query: { whatsappId: String(theirs.id) } } as any, res)).rejects.toMatchObject({ statusCode: 403 });
    await authorize({ user: user(7), query: { whatsappId: String(theirs.id) } } as any, res);
    expect(res.json.mock.calls[0][0].url).toMatch(/oauth\/authorize/);
  });

  it("A-6: um state de outro login (Facebook, TikTok) não vale aqui", async () => {
    const res: any = { redirect: vi.fn() };
    await callback({ query: { state: signState(1, null, undefined, "facebook"), code: "c" } } as any, res);
    expect(String(res.redirect.mock.calls[0][0])).toContain("instagram=erro");
    expect(conns).toHaveLength(0);
  });
});
