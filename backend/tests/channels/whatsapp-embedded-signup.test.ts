import { beforeEach, describe, expect, it, vi } from "vitest";

// WhatsApp oficial em um clique (Cadastro Incorporado da Meta): a troca do código, a leitura do número, a assinatura do webhook, o registro
// com PIN e a conexão criada, com a Graph API simulada (nenhuma chamada sai do teste; tokens e ids fictícios).
const settings: Record<string, string> = {};
const calls: Array<{ method: string; path: string; params: any; body: any; headers: any }> = [];
let graph: (method: string, path: string, params: any, body: any) => any = () => ({});
const logs: string[] = [];

vi.mock("axios", () => {
  const handle = async (method: string, url: string, cfg: any, body?: any) => {
    const path = url.replace(/^https:\/\/[^/]+\/(v\d+\.\d+\/)?/, "");
    calls.push({ method, path, params: cfg?.params || {}, body, headers: cfg?.headers || {} });
    return { data: await graph(method, path, cfg?.params || {}, body) };
  };
  return { default: { get: vi.fn((url: string, cfg: any) => handle("GET", url, cfg)), post: vi.fn((url: string, body: any, cfg: any) => handle("POST", url, cfg, body)) } };
});
vi.mock("../../src/helpers/AppSettings", () => ({
  getSetting: vi.fn(async (k: string, fallback: string) => (k in settings ? settings[k] : fallback)),
  setSetting: vi.fn(async (k: string, v: string) => { settings[k] = v; })
}));
vi.mock("../../src/utils/logger", () => ({ logger: { warn: (m: string) => logs.push(m), error: (m: string) => logs.push(m), info: (m: string) => logs.push(m) } }));
vi.mock("../../src/libs/socket", () => ({ getIO: () => ({ emit: () => undefined }) }));
const started: any[] = [];
vi.mock("../../src/services/WbotServices/StartWhatsAppSession", () => ({ StartWhatsAppSession: vi.fn(async (w: any) => { started.push(w.id); }) }));
const conns: any[] = [];
const make = (v: any) => {
  const w: any = { id: 70 + conns.length, status: "OPENING", ...v };
  w.update = vi.fn(async (p: any) => Object.assign(w, p));
  conns.push(w);
  return w;
};
vi.mock("../../src/models/Whatsapp", () => ({
  default: {
    findAll: vi.fn(async ({ where }: any) => conns.filter(w => w.channel === where.channel)),
    findOne: vi.fn(async ({ where }: any) => conns.find(w => w.name === where.name) || null)
  }
}));
vi.mock("../../src/models/User", () => ({ default: { count: vi.fn(async ({ where }: any) => ([1, 7, 8, 9].includes(where.id) ? 1 : 0)) } }));
// 7 e 9 = coordenação do polo 10; 8 = coordenação do polo 20
const members: Record<number, number[]> = { 7: [10], 9: [10], 8: [20] };
vi.mock("../../src/models/PoloMember", () => ({
  default: {
    findAll: vi.fn(async ({ where }: any) => (members[where.userId] || []).map(poloId => ({ poloId }))),
    count: vi.fn(async ({ where }: any) => (members[where.userId] || []).filter(p => (where.poloId[Object.getOwnPropertySymbols(where.poloId)[0]] as number[]).includes(p)).length)
  }
}));
// a criação real lacra o config (CreateWhatsAppService chama sealConfig): aqui também
vi.mock("../../src/services/WhatsappService/CreateWhatsAppService", async () => {
  const { sealConfig } = await import("../../src/helpers/Secrets");
  return { default: vi.fn(async (v: any) => ({ whatsapp: make({ ...v, config: sealConfig(v.config) }) })) };
});

import { connectEmbeddedSignup, embeddedSignupStatus, saveEmbeddedConfigId, EMBEDDED_CONFIG_KEY } from "../../src/services/ChannelServices/WhatsAppEmbeddedSignup";
import { getConfig } from "../../src/channels/types";
import { sealConfig } from "../../src/helpers/Secrets";
import { connectionForEntry } from "../../src/services/ChannelServices/MetaWebhookQueue";

const TOKEN = "EAAGtokenFICTICIOdaempresa123";
const CODE = "AQcodigoFICTICIOdologin456";
const ok = (over: Record<string, any> = {}) => (method: string, path: string, params: any, body: any) => {
  const key = `${method} ${path}`;
  if (key in over) { const v = over[key]; return typeof v === "function" ? v(params, body) : v; }
  if (key === "GET oauth/access_token") return { access_token: TOKEN };
  if (/^GET \d+$/.test(key)) return { display_phone_number: "+55 11 90000-0000", verified_name: "Escola Exemplo" };
  if (/^POST \d+\/(subscribed_apps|register)$/.test(key)) return { success: true };
  throw new Error(`rota não simulada: ${key}`);
};
const fail = (status: number, error: Record<string, any>) => () => { throw Object.assign(new Error("Request failed"), { response: { status, data: { error } } }); };
const req = (id: number) => ({ user: { id: String(id), profile: id === 1 ? "admin" : "user", role: id === 1 ? "admin" : id === 5 ? "consultor" : "coordenacao" } }) as any;
const input = (over: Record<string, any> = {}) => ({ code: CODE, phoneNumberId: "1110001110001", wabaId: "2220002220002", name: "WhatsApp oficial Centro", pin: "123456", ...over });

beforeEach(() => {
  conns.length = 0;
  calls.length = 0;
  logs.length = 0;
  started.length = 0;
  Object.keys(settings).forEach(k => delete settings[k]);
  settings.facebook_app_id = "1234567890";
  settings.facebook_app_secret = "segredo-do-app-fb";
  settings[EMBEDDED_CONFIG_KEY] = "987654321098";
  graph = ok();
});

describe("Cadastro Incorporado: configuração", () => {
  it("sem o ID da configuração (ou sem o app), fica desligado e diz o que falta, sem chamar a Meta", async () => {
    delete settings[EMBEDDED_CONFIG_KEY];
    expect(await embeddedSignupStatus()).toEqual({ configured: false, source: "own", missing: ["ID da configuração do Cadastro Incorporado"] });
    await expect(connectEmbeddedSignup(req(1), input())).rejects.toMatchObject({ message: "ERR_EMBEDDED_SIGNUP_NOT_CONFIGURED", statusCode: 400 });
    delete settings.facebook_app_secret;
    settings[EMBEDDED_CONFIG_KEY] = "987654321098";
    expect((await embeddedSignupStatus()).configured).toBe(false);
    await expect(connectEmbeddedSignup(req(1), input())).rejects.toMatchObject({ message: "ERR_EMBEDDED_SIGNUP_NOT_CONFIGURED" });
    expect(calls).toHaveLength(0);
  });

  it("configurado: entrega só identificadores públicos (nunca a chave do app)", async () => {
    const s = await embeddedSignupStatus();
    expect(s).toMatchObject({ configured: true, appId: "1234567890", configId: "987654321098", missing: [] });
    expect((s as any).version).toMatch(/^v\d+\.0$/);
    expect(JSON.stringify(s)).not.toContain("segredo");
  });

  it("o ID da configuração só tem números; vazio desliga", async () => {
    await expect(saveEmbeddedConfigId("abc123")).rejects.toMatchObject({ message: "ERR_EMBEDDED_CONFIG_ID" });
    expect(settings[EMBEDDED_CONFIG_KEY]).toBe("987654321098");
    await saveEmbeddedConfigId(" 112233445566 ");
    expect(settings[EMBEDDED_CONFIG_KEY]).toBe("112233445566");
    await saveEmbeddedConfigId("");
    expect((await embeddedSignupStatus()).configured).toBe(false);
  });
});

describe("Cadastro Incorporado: conectar o número", () => {
  it("troca o código, lê o número, assina o webhook, registra com o PIN e cria a conexão oficial com o token lacrado", async () => {
    const r = await connectEmbeddedSignup(req(1), input());
    expect(r).toEqual({ id: 70, name: "WhatsApp oficial Centro", number: "+55 11 90000-0000", verifiedName: "Escola Exemplo", created: true, registered: true });
    expect(calls.map(c => `${c.method} ${c.path}`)).toEqual(["GET oauth/access_token", "GET 1110001110001", "POST 2220002220002/subscribed_apps", "POST 1110001110001/register"]);
    // o login pelo SDK do navegador não tem endereço de retorno
    expect(calls[0].params).toEqual({ client_id: "1234567890", client_secret: "segredo-do-app-fb", code: CODE });
    // o token vai no cabeçalho, nunca no endereço
    for (const c of calls.slice(1)) {
      expect(c.headers.Authorization).toBe(`Bearer ${TOKEN}`);
      expect(JSON.stringify(c.params)).not.toContain(TOKEN);
    }
    expect(calls[3].body).toEqual({ messaging_product: "whatsapp", pin: "123456" });
    const [w] = conns;
    expect(w).toMatchObject({ channel: "whatsapp_cloud", ownerId: null, session: "+55 11 90000-0000" });
    expect(w.config).not.toContain(TOKEN);
    expect(w.config).not.toContain("segredo-do-app-fb");
    expect(getConfig(w)).toMatchObject({ mode: "embedded_signup", phoneNumberId: "1110001110001", wabaId: "2220002220002", accessToken: TOKEN, appId: "1234567890", appSecret: "segredo-do-app-fb" });
    expect(getConfig(w).verifyToken).toMatch(/^chat-[0-9a-f]{24}$/);
    expect(started).toEqual([70]);
  });

  it("sem PIN: conecta sem registrar o número", async () => {
    const r = await connectEmbeddedSignup(req(1), input({ pin: "" }));
    expect(r.registered).toBe(false);
    expect(calls.some(c => c.path.endsWith("/register"))).toBe(false);
  });

  it("o token e o código nunca aparecem na resposta nem no log, nem quando a Meta os repete no erro", async () => {
    const r = await connectEmbeddedSignup(req(1), input());
    expect(JSON.stringify(r)).not.toContain(TOKEN);
    graph = ok({ "POST 2220002220002/subscribed_apps": fail(400, { code: 100, message: `invalid token ${TOKEN} for code ${CODE}` }) });
    await expect(connectEmbeddedSignup(req(1), input({ phoneNumberId: "1110001110001" }))).rejects.toMatchObject({ message: "ERR_EMBEDDED_SIGNUP_SUBSCRIBE" });
    graph = ok({ "GET oauth/access_token": fail(400, { code: 100, message: `code ${CODE} expired` }) });
    await expect(connectEmbeddedSignup(req(1), input())).rejects.toMatchObject({ message: "ERR_EMBEDDED_SIGNUP_CODE_REFUSED" });
    const all = logs.join("\n");
    expect(all).not.toContain(TOKEN);
    expect(all).not.toContain(CODE);
    expect(all).not.toContain("segredo-do-app-fb");
  });

  it("código recusado pela Meta, formato errado e ids que não são números: nada é criado", async () => {
    graph = ok({ "GET oauth/access_token": fail(400, { code: 100, message: "This authorization code has expired." }) });
    await expect(connectEmbeddedSignup(req(1), input())).rejects.toMatchObject({ message: "ERR_EMBEDDED_SIGNUP_CODE_REFUSED", statusCode: 400 });
    await expect(connectEmbeddedSignup(req(1), input({ code: "x y" }))).rejects.toMatchObject({ message: "ERR_EMBEDDED_SIGNUP_CODE" });
    await expect(connectEmbeddedSignup(req(1), input({ phoneNumberId: "12ab" }))).rejects.toMatchObject({ message: "ERR_EMBEDDED_SIGNUP_IDS" });
    await expect(connectEmbeddedSignup(req(1), input({ wabaId: "../me" }))).rejects.toMatchObject({ message: "ERR_EMBEDDED_SIGNUP_IDS" });
    await expect(connectEmbeddedSignup(req(1), input({ pin: "12345" }))).rejects.toMatchObject({ message: "ERR_EMBEDDED_SIGNUP_PIN" });
    expect(conns).toHaveLength(0);
  });

  it("a janela da Meta não informou o número (só a conta): o número único da conta é descoberto com o token e a conexão é criada", async () => {
    graph = ok({ "GET 2220002220002/phone_numbers": { data: [{ id: "1110001110001", display_phone_number: "+55 69 90000-0000", verified_name: "Ingressa" }] } });
    const out = await connectEmbeddedSignup(req(1), input({ phoneNumberId: "" }));
    expect(out).toMatchObject({ created: true, number: "+55 11 90000-0000" });
    expect(getConfig(conns[0]).phoneNumberId).toBe("1110001110001");
    expect(getConfig(conns[0]).wabaId).toBe("2220002220002");
  });

  it("a janela não informou nem a conta: a conta vem das permissões do login (debug_token) e o número único dela é usado", async () => {
    graph = ok({
      "GET debug_token": (params: any) => {
        expect(params.input_token).toBe(TOKEN);
        expect(params.access_token).toBe("1234567890|segredo-do-app-fb");
        return { data: { granular_scopes: [{ scope: "business_management", target_ids: ["999"] }, { scope: "whatsapp_business_management", target_ids: ["2220002220002"] }] } };
      },
      "GET 2220002220002/phone_numbers": { data: [{ id: "1110001110001" }] }
    });
    const out = await connectEmbeddedSignup(req(1), input({ phoneNumberId: "", wabaId: "" }));
    expect(out.created).toBe(true);
    expect(getConfig(conns[0]).phoneNumberId).toBe("1110001110001");
    expect(getConfig(conns[0]).wabaId).toBe("2220002220002");
    // o segredo do app não vai para o log
    expect(logs.join(" ")).not.toContain("segredo-do-app-fb");
  });

  it("conta sem número ou com vários números: pede para escolher o número na janela, sem criar nada", async () => {
    graph = ok({ "GET 2220002220002/phone_numbers": { data: [] } });
    await expect(connectEmbeddedSignup(req(1), input({ phoneNumberId: "" }))).rejects.toMatchObject({ message: "ERR_EMBEDDED_SIGNUP_NO_NUMBER", statusCode: 400 });
    graph = ok({ "GET 2220002220002/phone_numbers": { data: [{ id: "1110001110001" }, { id: "3330003330003" }] } });
    await expect(connectEmbeddedSignup(req(1), input({ phoneNumberId: "" }))).rejects.toMatchObject({ message: "ERR_EMBEDDED_SIGNUP_MANY_NUMBERS", statusCode: 400 });
    graph = ok({ "GET debug_token": { data: { granular_scopes: [] } } });
    await expect(connectEmbeddedSignup(req(1), input({ phoneNumberId: "", wabaId: "" }))).rejects.toMatchObject({ message: "ERR_EMBEDDED_SIGNUP_NO_NUMBER", statusCode: 400 });
    expect(conns).toHaveLength(0);
  });

  it("erros do registro viram códigos próprios; número já registrado segue", async () => {
    const reg = (error: Record<string, any>) => ok({ "POST 1110001110001/register": fail(400, error) });
    graph = reg({ code: 133005, message: "Two step verification PIN Mismatch" });
    await expect(connectEmbeddedSignup(req(1), input())).rejects.toMatchObject({ message: "ERR_EMBEDDED_SIGNUP_PIN_MISMATCH" });
    graph = reg({ code: 133016, message: "Account register deregister rate limit exceeded" });
    await expect(connectEmbeddedSignup(req(1), input())).rejects.toMatchObject({ message: "ERR_EMBEDDED_SIGNUP_WAIT", statusCode: 429 });
    graph = reg({ code: 1, message: "Unknown" });
    await expect(connectEmbeddedSignup(req(1), input())).rejects.toMatchObject({ message: "ERR_EMBEDDED_SIGNUP_REGISTER" });
    expect(conns).toHaveLength(0);
    graph = reg({ code: 100, message: "Phone number is already registered" });
    expect((await connectEmbeddedSignup(req(1), input())).registered).toBe(true);
    graph = ok({ "GET oauth/access_token": () => { throw new Error("rede"); } });
    await expect(connectEmbeddedSignup(req(1), input())).rejects.toMatchObject({ message: "ERR_EMBEDDED_SIGNUP_OFFLINE", statusCode: 502 });
  });

  it("o mesmo número conectado de novo atualiza o token, sem duplicar a conexão", async () => {
    const old = make({ channel: "whatsapp_cloud", name: "Oficial antigo", ownerId: null, config: sealConfig(JSON.stringify({ phoneNumberId: "1110001110001", accessToken: "token-velho", verifyToken: "chat-mantido" })) });
    const r = await connectEmbeddedSignup(req(1), input());
    expect(r).toMatchObject({ id: old.id, name: "Oficial antigo", created: false });
    expect(conns).toHaveLength(1);
    expect(getConfig(old)).toMatchObject({ accessToken: TOKEN, verifyToken: "chat-mantido", wabaId: "2220002220002", mode: "embedded_signup" });
    expect(old.config).not.toContain(TOKEN);
  });

  it("um nome já usado ganha um número no fim", async () => {
    make({ channel: "telegram", name: "WhatsApp oficial Centro" });
    expect((await connectEmbeddedSignup(req(1), input())).name).toBe("WhatsApp oficial Centro 2");
  });
});

describe("Cadastro Incorporado: permissões", () => {
  it("a administração escolhe o dono (ou deixa sem dono); pessoa inexistente é 404", async () => {
    const r = await connectEmbeddedSignup(req(1), input({ ownerId: 8 }));
    expect(conns.find(w => w.id === r.id).ownerId).toBe(8);
    await expect(connectEmbeddedSignup(req(1), input({ phoneNumberId: "4440004440004", ownerId: 99 }))).rejects.toMatchObject({ message: "ERR_NO_USER_FOUND", statusCode: 404 });
  });

  it("a coordenação conecta para si ou para alguém dos seus polos; de outro polo, 403 antes de falar com a Meta", async () => {
    await expect(connectEmbeddedSignup(req(7), input({ ownerId: 8 }))).rejects.toMatchObject({ message: "ERR_NO_PERMISSION", statusCode: 403 });
    expect(calls).toHaveLength(0);
    const mine = await connectEmbeddedSignup(req(7), input());
    expect(conns.find(w => w.id === mine.id).ownerId).toBe(7);
    const forColleague = await connectEmbeddedSignup(req(7), input({ phoneNumberId: "3330003330003", name: "Oficial Ana", ownerId: 9 }));
    expect(conns.find(w => w.id === forColleague.id).ownerId).toBe(9);
  });

  it("a coordenação não toma um número que já está em outro polo (nem da instituição)", async () => {
    make({ channel: "whatsapp_cloud", name: "Oficial polo 20", ownerId: 8, config: sealConfig(JSON.stringify({ phoneNumberId: "1110001110001", accessToken: "token-do-polo-20" })) });
    await expect(connectEmbeddedSignup(req(7), input())).rejects.toMatchObject({ message: "ERR_NO_PERMISSION", statusCode: 403 });
    conns[0].ownerId = null;
    await expect(connectEmbeddedSignup(req(7), input())).rejects.toMatchObject({ message: "ERR_NO_PERMISSION" });
    expect(getConfig(conns[0]).accessToken).toBe("token-do-polo-20");
    expect(calls).toHaveLength(0);
    // a coordenação do mesmo polo atualiza
    conns[0].ownerId = 9;
    expect((await connectEmbeddedSignup(req(7), input())).created).toBe(false);
  });
});

describe("webhook do app: avisos do WhatsApp Business", () => {
  it("a entrada da conta (WABA) vai para o número conectado pelo Cadastro Incorporado", () => {
    const cfg: Record<number, any> = { 1: { wabaId: "2220002220002" }, 2: { mode: "oauth", igUserId: "2220002220002" } };
    const list = [{ id: 1, channel: "whatsapp_cloud" }, { id: 2, channel: "instagram" }];
    expect(connectionForEntry(list, "whatsapp_business_account", "2220002220002", w => cfg[(w as any).id])).toMatchObject({ id: 1 });
    expect(connectionForEntry(list, "instagram", "2220002220002", w => cfg[(w as any).id])).toMatchObject({ id: 2 });
    expect(connectionForEntry(list, "whatsapp_business_account", "999", w => cfg[(w as any).id])).toBeNull();
  });
});

describe("Cadastro Incorporado: a rota", () => {
  it("só a gestão chega (consultor recebe 403), com o teto de conferências; o app e o ID da configuração são do administrador", async () => {
    const { readFileSync } = await import("fs");
    const routes = readFileSync(new URL("../../src/routes/extraRoutes.ts", import.meta.url), "utf8");
    expect(routes).toContain(`r.post("/channels/meta/embedded-signup", isAuth, isManager, ...channelVerifyLimits(), Channel.embeddedSignup);`);
    expect(routes).toContain(`r.get("/channels/meta/embedded-signup", isAuth, isManager, Channel.embeddedSignupStatus);`);
    expect(routes).toContain(`r.put("/channels/facebook/app", isAuth, isSystemAdmin, FacebookLogin.putApp);`);
    const { default: isManager } = await import("../../src/middleware/isManager");
    const next = vi.fn();
    expect(() => isManager(req(5), {} as any, next)).toThrow("ERR_NO_PERMISSION");
    expect(next).not.toHaveBeenCalled();
    isManager(req(7), {} as any, next);
    expect(next).toHaveBeenCalled();
  });
});
