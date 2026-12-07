import { createHmac } from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

// "Entrar com o Facebook" (Páginas): the login, the Pages and their tokens, with the Graph API simulated (no real call leaves the test).
process.env.PUBLIC_URL = "https://api.escola.test";

const settings: Record<string, string> = {};
const calls: Array<{ method: string; url: string; params: any }> = [];
let graph: (method: string, url: string, params: any) => any = () => ({});
const logs: string[] = [];

vi.mock("axios", () => {
  const handle = async (method: string, url: string, params: any) => {
    calls.push({ method, url, params: params || {} });
    return { data: await graph(method, url.replace(/^https:\/\/[^/]+\/(v\d+\.\d+\/)?/, ""), params || {}) };
  };
  return { default: { get: vi.fn((url: string, cfg: any) => handle("GET", url, cfg?.params)), post: vi.fn((url: string, _b: any, cfg: any) => handle("POST", url, cfg?.params)) } };
});
vi.mock("../../src/helpers/AppSettings", () => ({
  getSetting: vi.fn(async (k: string, fallback: string) => (k in settings ? settings[k] : fallback)),
  setSetting: vi.fn(async (k: string, v: string) => { settings[k] = v; })
}));
vi.mock("../../src/utils/logger", () => ({ logger: { warn: (m: string) => logs.push(m), error: (m: string) => logs.push(m), info: (m: string) => logs.push(m) } }));
vi.mock("../../src/services/ChannelServices/ChannelStatus", () => ({ setChannelStatus: vi.fn(async (w: any, s: string) => { w.status = s; }) }));
const conns: any[] = [];
const make = (v: any) => {
  const w: any = { id: 50 + conns.length, status: "CONNECTED", ...v };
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
// the people of the tests: 1 = administrator; 7 and 9 = coordination of polo 10; 8 = coordination of polo 20 (with the real `role`, as in the database)
vi.mock("../../src/models/User", () => ({ default: { findByPk: vi.fn(async (id: number) => ({ id, profile: id === 1 ? "admin" : "user", role: id === 1 ? "admin" : "coordenacao" })) } }));
const members: Record<number, number[]> = { 7: [10], 9: [10], 8: [20] };
vi.mock("../../src/models/PoloMember", () => ({
  default: {
    findAll: vi.fn(async ({ where }: any) => (members[where.userId] || []).map(poloId => ({ poloId }))),
    count: vi.fn(async ({ where }: any) => (members[where.userId] || []).filter(p => (where.poloId[Object.getOwnPropertySymbols(where.poloId)[0]] as number[]).includes(p)).length)
  }
}));
vi.mock("../../src/services/WhatsappService/CreateWhatsAppService", () => ({ default: vi.fn(async (v: any) => ({ whatsapp: make(v) })) }));

import { connectFacebookPages, facebookAuthorizeUrl, pagePermission } from "../../src/services/ChannelServices/FacebookPages";
import { FB_LOGIN_ENABLED } from "../../src/helpers/FacebookApp";
import { readState } from "../../src/helpers/MetaApp";
import { getConfig } from "../../src/channels/types";
import { connectionForEntry } from "../../src/services/ChannelServices/MetaWebhookQueue";
import { signatureMatches } from "../../src/helpers/MetaSignature";

const PAGES = [
  { id: "901", name: "Escola Centro", access_token: "page-token-901", tasks: ["MANAGE", "CREATE_CONTENT", "MESSAGING"] },
  { id: "902", name: "Escola Norte", access_token: "page-token-902", tasks: ["MESSAGING"] }
];
const happy = (over: Record<string, any> = {}) => (method: string, path: string, params: any) => {
  const key = `${method} ${path}`;
  if (key in over) { const v = over[key]; return typeof v === "function" ? v(params) : v; }
  if (key === "GET oauth/access_token") return params.grant_type === "fb_exchange_token" ? { access_token: "user-long" } : { access_token: "user-short" };
  if (key === "GET me/permissions") return { data: ["pages_show_list", "pages_messaging", "pages_manage_metadata"].map(permission => ({ permission, status: "granted" })) };
  if (key === "GET me/accounts") return { data: PAGES };
  if (/^POST \d+\/subscribed_apps$/.test(key)) return { success: true };
  throw new Error(`rota não simulada: ${key}`);
};
const state = (over: any = {}) => ({ userId: 1, whatsappId: null, exp: Date.now() + 60000, ...over });

beforeEach(() => {
  conns.length = 0;
  calls.length = 0;
  logs.length = 0;
  Object.keys(settings).forEach(k => delete settings[k]);
  settings.facebook_app_id = "1234567890";
  settings.facebook_app_secret = "segredo-do-app-fb";
  settings[FB_LOGIN_ENABLED] = "true";
  graph = happy();
});

describe("login do Facebook: o endereço do login", () => {
  it("desligado: não abre o login (o Messenger segue pelo token colado)", async () => {
    settings[FB_LOGIN_ENABLED] = "false";
    await expect(facebookAuthorizeUrl(1, null)).rejects.toMatchObject({ message: "ERR_FACEBOOK_LOGIN_OFF" });
  });
  it("sem o app cadastrado: avisa", async () => {
    delete settings.facebook_app_secret;
    await expect(facebookAuthorizeUrl(1, null)).rejects.toMatchObject({ message: "ERR_FACEBOOK_APP_NOT_CONFIGURED" });
  });
  it("ligado: pede só as permissões de Páginas do login, com o retorno assinado", async () => {
    const url = new URL(await facebookAuthorizeUrl(7, null));
    expect(url.origin + url.pathname).toBe("https://www.facebook.com/dialog/oauth");
    expect(url.searchParams.get("client_id")).toBe("1234567890");
    expect(url.searchParams.get("redirect_uri")).toBe("https://api.escola.test/oauth/facebook/callback");
    expect(url.searchParams.get("scope")!.split(",")).toEqual(["pages_show_list", "pages_messaging", "pages_manage_metadata"]);
    expect(readState(url.searchParams.get("state")!)).toMatchObject({ userId: 7, whatsappId: null });
  });
});

describe("login do Facebook: as Páginas viram conexões do Messenger", () => {
  it("troca o código pelo acesso longo, lista as Páginas e guarda o token de cada uma lacrado", async () => {
    const r = await connectFacebookPages("codigo", state());
    expect(r.pages.map(p => p.name)).toEqual(["Escola Centro", "Escola Norte"]);
    expect(r.missing).toEqual([]);
    expect(calls.find(c => c.url.endsWith("me/accounts"))!.params.access_token).toBe("user-long");
    const sub = calls.filter(c => c.url.endsWith("/subscribed_apps"));
    expect(sub.map(c => c.params.access_token)).toEqual(["page-token-901", "page-token-902"]);
    expect(sub[0].params.subscribed_fields).toBe("messages,messaging_postbacks,message_reactions,message_reads");
    expect(conns).toHaveLength(2);
    const [a] = conns;
    expect(a).toMatchObject({ channel: "messenger", name: "Facebook Escola Centro", ownerId: null, status: "CONNECTED" });
    // the token never stays in plain text in the database
    expect(a.config).not.toContain("page-token-901");
    expect(getConfig(a)).toMatchObject({ mode: "fb_login", accessToken: "page-token-901", pageId: "901", pageName: "Escola Centro", subscribed: true });
  });

  it("entrar de novo atualiza a mesma Página, sem criar outra conexão", async () => {
    await connectFacebookPages("codigo", state());
    graph = happy({ "GET me/accounts": { data: [{ ...PAGES[0], access_token: "page-token-novo" }] } });
    await connectFacebookPages("codigo2", state());
    expect(conns).toHaveLength(2);
    expect(getConfig(conns[0]).accessToken).toBe("page-token-novo");
  });

  it("a conexão por token colado continua; ao entrar de novo por ela, a Página escolhida passa a usar o login", async () => {
    const pasted = make({ channel: "messenger", name: "Messenger antigo", config: JSON.stringify({ accessToken: "colado", appSecret: "x", verifyToken: "y" }) });
    await connectFacebookPages("c", state());
    expect(JSON.parse(pasted.config).accessToken).toBe("colado");
    graph = happy({ "GET me/accounts": { data: [PAGES[1]] } });
    await connectFacebookPages("c", state({ whatsappId: pasted.id }));
    // Escola Norte already had its own connection by the login: that one is updated, the pasted one stays as it was
    expect(JSON.parse(pasted.config).accessToken).toBe("colado");
    conns.length = 0;
    const alone = make({ channel: "messenger", name: "Messenger antigo", config: JSON.stringify({ accessToken: "colado" }) });
    await connectFacebookPages("c", state({ whatsappId: alone.id }));
    expect(conns).toHaveLength(1);
    expect(getConfig(alone)).toMatchObject({ mode: "fb_login", pageId: "902", accessToken: "page-token-902" });
  });

  it("a coordenação que conecta fica como responsável pela conexão", async () => {
    await connectFacebookPages("c", state({ userId: 9 }));
    expect(conns[0].ownerId).toBe(9);
  });

  it("nenhuma Página escolhida: erro claro", async () => {
    graph = happy({ "GET me/accounts": { data: [] } });
    await expect(connectFacebookPages("c", state())).rejects.toThrow(/Nenhuma Página/);
    expect(conns).toHaveLength(0);
  });

  it("permissão deixada de fora na tela da Meta: conecta e diz qual faltou", async () => {
    graph = happy({ "GET me/permissions": { data: [{ permission: "pages_show_list", status: "granted" }, { permission: "pages_messaging", status: "declined" }, { permission: "pages_manage_metadata", status: "granted" }] } });
    const r = await connectFacebookPages("c", state());
    expect(r.missing).toEqual(["pages_messaging"]);
    expect(pagePermission(conns[0], "pages_messaging")).toBe("missing");
    expect(pagePermission(conns[0], "pages_show_list")).toBe("ok");
  });

  it("a inscrição no webhook falhou: conecta, avisa, e o token não aparece no log", async () => {
    graph = happy({ "POST 901/subscribed_apps": () => { throw Object.assign(new Error("Request failed: access_token=page-token-901"), { response: { data: { error: { message: "(#200) access_token=page-token-901 sem pages_manage_metadata" } } } }); } });
    const r = await connectFacebookPages("c", state());
    expect(r.notSubscribed).toEqual(["Escola Centro"]);
    expect(getConfig(conns[0]).subscribed).toBe(false);
    expect(logs.join("\n")).not.toContain("page-token-901");
    expect(logs.join("\n")).toMatch(/subscribed_apps/);
  });
});

describe("webhook do app: as Páginas chegam pelo id da Página", () => {
  const ig = { id: 1, channel: "instagram", cfg: { mode: "oauth", igUserId: "17" } };
  const fb = { id: 2, channel: "messenger", cfg: { mode: "fb_login", pageId: "901" } };
  const pasted = { id: 3, channel: "messenger", cfg: { pageId: "902" } };
  const cfg = (w: any) => w.cfg;
  it("objeto page vai para a conexão da Página pelo login; instagram para a conta", () => {
    expect(connectionForEntry([ig, fb, pasted] as any, "page", "901", cfg)?.id).toBe(2);
    expect(connectionForEntry([ig, fb, pasted] as any, "page", "902", cfg)).toBeNull();
    expect(connectionForEntry([ig, fb] as any, "instagram", "17", cfg)?.id).toBe(1);
    expect(connectionForEntry([ig, fb] as any, undefined, "17", cfg)?.id).toBe(1);
    expect(connectionForEntry([ig, fb] as any, "instagram", "901", cfg)).toBeNull();
  });
  it("a assinatura vale com a chave do app do Instagram ou a do app do Facebook", () => {
    const raw = Buffer.from('{"object":"page"}');
    const sig = (s: string) => `sha256=${createHmac("sha256", s).update(raw).digest("hex")}`;
    expect(signatureMatches(raw, sig("fb-secret"), ["ig-secret", "fb-secret"])).toBe(true);
    expect(signatureMatches(raw, sig("ig-secret"), ["ig-secret", ""])).toBe(true);
    expect(signatureMatches(raw, sig("outro"), ["ig-secret", "fb-secret"])).toBe(false);
    expect(signatureMatches(raw, "", ["ig-secret"])).toBe(false);
    expect(signatureMatches(raw, sig(""), ["", ""])).toBe(false);
  });
});

describe("login do Facebook: a coordenação só alcança as conexões do próprio polo (A-1) e fica dona do que conecta (A-2)", () => {
  const owned = (ownerId: number | null, extra: any = {}) => make({ channel: "messenger", name: `Conexão de ${ownerId}`, ownerId, config: JSON.stringify({ mode: "fb_login", pageId: "901", accessToken: "antigo" }), ...extra });

  it("A-2: a coordenação que conecta uma Página fica como dona dela, e o administrador deixa sem dono", async () => {
    await connectFacebookPages("c", state({ userId: 9 }));
    expect(conns.map(w => w.ownerId)).toEqual([9, 9]);
    conns.length = 0;
    await connectFacebookPages("c", state({ userId: 1 }));
    expect(conns.map(w => w.ownerId)).toEqual([null, null]);
  });

  it("A-1: a coordenação de outro polo não reconecta a conexão de um polo que não é o dela", async () => {
    const theirs = owned(9);
    await expect(connectFacebookPages("c", state({ userId: 8, whatsappId: theirs.id }))).rejects.toThrow(/permissão/);
    expect(JSON.parse(theirs.config).accessToken).toBe("antigo");
    expect(theirs.update).not.toHaveBeenCalled();
  });

  it("A-1: nem a conexão da instituição (sem dono) pode ser trocada pela coordenação", async () => {
    const institution = owned(null);
    await expect(connectFacebookPages("c", state({ userId: 8, whatsappId: institution.id }))).rejects.toThrow(/permissão/);
    expect(institution.update).not.toHaveBeenCalled();
  });

  it("A-1: uma Página que já está numa conexão de outro polo não é sobrescrita ao conectar de novo", async () => {
    const theirs = owned(9);
    await expect(connectFacebookPages("c", state({ userId: 8 }))).rejects.toThrow(/outro polo|permissão/);
    expect(theirs.update).not.toHaveBeenCalled();
    expect(conns).toHaveLength(1);
  });

  it("A-1: a coordenação do mesmo polo e o administrador reconectam normalmente", async () => {
    const theirs = owned(9);
    graph = happy({ "GET me/accounts": { data: [PAGES[0]] } });
    await connectFacebookPages("c", state({ userId: 7, whatsappId: theirs.id }));
    expect(getConfig(theirs).accessToken).toBe("page-token-901");
    const institution = owned(null, { config: JSON.stringify({ mode: "fb_login", pageId: "902", accessToken: "antigo" }) });
    graph = happy({ "GET me/accounts": { data: [PAGES[1]] } });
    await connectFacebookPages("c", state({ userId: 1, whatsappId: institution.id }));
    expect(getConfig(institution).accessToken).toBe("page-token-902");
  });

  it("A-1: o endereço do login recusa a conexão de outro polo, e libera a do próprio polo", async () => {
    const theirs = owned(9);
    await expect(facebookAuthorizeUrl(8, theirs.id)).rejects.toMatchObject({ statusCode: 403 });
    await expect(facebookAuthorizeUrl(7, theirs.id)).resolves.toMatch(/dialog\/oauth/);
    await expect(facebookAuthorizeUrl(1, theirs.id)).resolves.toMatch(/dialog\/oauth/);
  });
});
