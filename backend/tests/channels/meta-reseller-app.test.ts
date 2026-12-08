import express from "express";
import request from "supertest";
import { createHmac } from "crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// O app da Meta da revenda (WhatsApp oficial em um clique para todos os clientes, docs/WHATSAPP-NUMEROS.md): META_APP_ID, META_APP_SECRET e
// META_ES_CONFIG_ID valem quando a instalação não tem app próprio; o próprio vence. A conta do WhatsApp Business de cada número manda os avisos
// ao endereço DESTA instalação (override_callback_uri da Graph API), que confere o token de verificação e a assinatura com a chave do app
// (a da revenda, sem app próprio). Graph API simulada: nada sai do teste; ids, tokens e chaves fictícios.
const settings: Record<string, string> = {};
const calls: Array<{ method: string; path: string; params: any; body: any }> = [];
const stored: any[] = [];

vi.mock("axios", () => {
  const handle = async (method: string, url: string, cfg: any, body?: any) => {
    const path = url.replace(/^https:\/\/[^/]+\/(v\d+\.\d+\/)?/, "");
    calls.push({ method, path, params: cfg?.params || {}, body });
    if (path === "oauth/access_token") return { data: { access_token: "EAAGtokenFICTICIO" } };
    if (/^\d+$/.test(path)) return { data: { display_phone_number: "+55 11 90000-0000" } };
    return { data: { success: true } };
  };
  return { default: { get: vi.fn((url: string, cfg: any) => handle("GET", url, cfg)), post: vi.fn((url: string, body: any, cfg: any) => handle("POST", url, cfg, body)) } };
});
vi.mock("../../src/helpers/AppSettings", () => ({
  getSetting: vi.fn(async (k: string, fallback: string) => (k in settings ? settings[k] : fallback)),
  setSetting: vi.fn(async (k: string, v: string) => { settings[k] = v; })
}));
vi.mock("../../src/utils/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../../src/libs/socket", () => ({ getIO: () => ({ emit: () => undefined }) }));
vi.mock("../../src/services/WbotServices/StartWhatsAppSession", () => ({ StartWhatsAppSession: vi.fn(async () => undefined) }));
vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/models/Whatsapp", () => ({ default: { findAll: vi.fn(async () => []), findOne: vi.fn(async () => null), findByPk: vi.fn(async () => null) } }));
vi.mock("../../src/models/User", () => ({ default: { count: vi.fn(async () => 1) } }));
vi.mock("../../src/models/PoloMember", () => ({ default: { findAll: vi.fn(async () => []), count: vi.fn(async () => 0) } }));
vi.mock("../../src/services/WhatsappService/CreateWhatsAppService", () => ({
  default: vi.fn(async (v: any) => ({ whatsapp: { id: 90, name: v.name, config: v.config, update: vi.fn(async () => undefined) } }))
}));
vi.mock("../../src/channels/WebhookLog", () => ({ describeCloudBody: vi.fn(() => ({ text: "", messages: 0 })), noteWebhook: vi.fn() }));
vi.mock("../../src/services/ChannelServices/MetaWebhookQueue", () => ({
  kickWebhook: vi.fn(),
  storeWebhook: vi.fn(async (id: any, _raw: any, body: any) => { stored.push({ id, body }); return { id: stored.length, status: "done" }; })
}));

import { getFacebookApp, resellerMetaApp } from "../../src/helpers/FacebookApp";
import { getMetaApp } from "../../src/helpers/MetaApp";
import { connectEmbeddedSignup, embeddedSignupStatus, EMBEDDED_CONFIG_KEY } from "../../src/services/ChannelServices/WhatsAppEmbeddedSignup";
import metaWebhookRoutes from "../../src/routes/metaWebhookRoutes";

const RESELLER = { META_APP_ID: "111222333444555", META_APP_SECRET: "segredoDaRevenda0123456789abcdef", META_ES_CONFIG_ID: "666777888999000" };
const admin = { user: { id: "1", profile: "admin", role: "admin" } } as any;
const input = { code: "AQcodigoFICTICIOdologin456", phoneNumberId: "1110001110001", wabaId: "2220002220002", name: "Oficial" };
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  Object.keys(settings).forEach(k => delete settings[k]);
  calls.length = 0;
  stored.length = 0;
  for (const k of [...Object.keys(RESELLER), "PUBLIC_URL"]) saved[k] = process.env[k];
  Object.assign(process.env, RESELLER, { PUBLIC_URL: "https://escola-norte.ingressa.site" });
});
afterEach(() => {
  for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
});

describe("app da Meta da revenda", () => {
  it("sem app próprio, vale o da revenda (id, chave e ID da configuração)", async () => {
    expect(await getFacebookApp()).toEqual({ appId: RESELLER.META_APP_ID, appSecret: RESELLER.META_APP_SECRET, source: "reseller" });
    expect(await embeddedSignupStatus()).toMatchObject({ configured: true, appId: RESELLER.META_APP_ID, configId: RESELLER.META_ES_CONFIG_ID, source: "reseller" });
    expect(JSON.stringify(await embeddedSignupStatus())).not.toContain(RESELLER.META_APP_SECRET);
  });

  it("o app próprio da instalação vence; a chave e o ID da configuração da revenda nunca se misturam com ele", async () => {
    settings.facebook_app_id = "1234567890";
    settings.facebook_app_secret = "segredo-proprio";
    expect(await getFacebookApp()).toEqual({ appId: "1234567890", appSecret: "segredo-proprio", source: "own" });
    // sem o ID da configuração próprio, o da revenda (de outro app) não serve
    expect(await embeddedSignupStatus()).toMatchObject({ configured: false, missing: ["ID da configuração do Cadastro Incorporado"] });
    settings[EMBEDDED_CONFIG_KEY] = "123123123123";
    expect(await embeddedSignupStatus()).toMatchObject({ configured: true, appId: "1234567890", configId: "123123123123", source: "own" });
    // um id próprio sem chave: não usa a chave da revenda
    delete settings.facebook_app_secret;
    expect(await getFacebookApp()).toEqual({ appId: "1234567890", appSecret: "", source: "own" });
  });

  it("valores inválidos no ambiente são ignorados; sem nada, não há app", async () => {
    process.env.META_APP_ID = "12ab";
    process.env.META_ES_CONFIG_ID = "x";
    expect(resellerMetaApp()).toEqual({ appId: "", appSecret: RESELLER.META_APP_SECRET, configId: "" });
    delete process.env.META_APP_ID; delete process.env.META_APP_SECRET; delete process.env.META_ES_CONFIG_ID;
    expect(await getFacebookApp()).toEqual({ appId: "", appSecret: "", source: "none" });
  });
});

describe("webhook de cada cliente (override da conta do WhatsApp Business)", () => {
  it("ao conectar, a conta manda os avisos ao endereço desta instalação com o token de verificação dela (gerado e guardado lacrado)", async () => {
    await connectEmbeddedSignup(admin, input);
    expect(calls[0].params).toMatchObject({ client_id: RESELLER.META_APP_ID, client_secret: RESELLER.META_APP_SECRET });
    const sub = calls.find(c => c.path === "2220002220002/subscribed_apps")!;
    const { verifyToken } = await getMetaApp();
    expect(verifyToken).toMatch(/^[0-9a-f]{36}$/);
    expect(settings.meta_verify_token).not.toContain(verifyToken);
    expect(sub.body).toEqual({ override_callback_uri: "https://escola-norte.ingressa.site/webhooks/meta", verify_token: verifyToken });
    // o mesmo token na próxima conexão (nunca trocado por baixo de uma conta já assinada)
    calls.length = 0;
    await connectEmbeddedSignup(admin, { ...input, phoneNumberId: "3330003330003" });
    expect(calls.find(c => c.path === "2220002220002/subscribed_apps")!.body.verify_token).toBe(verifyToken);
  });

  it("sem https no endereço público (a Meta recusaria), assina sem override", async () => {
    process.env.PUBLIC_URL = "http://localhost:8080";
    await connectEmbeddedSignup(admin, input);
    expect(calls.find(c => c.path === "2220002220002/subscribed_apps")!.body).toBeNull();
  });

  it("a verificação da Meta (GET) passa com o token enviado; a entrega (POST) assinada com a chave da revenda é aceita", async () => {
    await connectEmbeddedSignup(admin, input);
    const token = calls.find(c => c.path === "2220002220002/subscribed_apps")!.body.verify_token;
    const app = express();
    app.use(express.json({ verify: (req: any, _res, buf) => { req.rawBody = buf; } }));
    app.use(metaWebhookRoutes);
    const ok = await request(app).get("/meta").query({ "hub.mode": "subscribe", "hub.verify_token": token, "hub.challenge": "desafio-42" });
    expect(ok.status).toBe(200);
    expect(ok.text).toBe("desafio-42");
    expect((await request(app).get("/meta").query({ "hub.mode": "subscribe", "hub.verify_token": "outro", "hub.challenge": "x" })).status).toBe(403);
    const body = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: "2220002220002", changes: [] }] });
    const sign = (secret: string) => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
    const post = (secret: string) => request(app).post("/meta").set("Content-Type", "application/json").set("X-Hub-Signature-256", sign(secret)).send(body);
    expect((await post(RESELLER.META_APP_SECRET)).status).toBe(200);
    expect(stored).toHaveLength(1);
    expect((await post("chave-errada")).status).toBe(401);
    expect(stored).toHaveLength(1);
  });
});

describe("a tela do administrador de um cliente", () => {
  const call = async (fn: any, body?: any) => {
    let out: any;
    await fn({ body, user: admin.user } as any, { json: (v: any) => { out = v; return v; } } as any);
    return out;
  };

  it("mostra 'configurado pela revenda' com o id do app, nunca a chave; o administrador pode usar um app próprio e voltar", async () => {
    const FacebookLogin = await import("../../src/controllers/FacebookLoginController");
    const view = await call(FacebookLogin.getApp);
    expect(view).toMatchObject({ source: "reseller", resellerAvailable: true, appId: RESELLER.META_APP_ID, appSecret: "", configured: true, embeddedConfigId: RESELLER.META_ES_CONFIG_ID });
    expect(JSON.stringify(view)).not.toContain(RESELLER.META_APP_SECRET);
    expect(JSON.stringify(view)).not.toContain(RESELLER.META_APP_SECRET.slice(-4));
    const own = await call(FacebookLogin.putApp, { appId: "1234567890", appSecret: "segredo-proprio-1", embeddedConfigId: "123123123123" });
    expect(own).toMatchObject({ source: "own", appId: "1234567890", embeddedConfigId: "123123123123" });
    expect(own.appSecret).not.toContain("segredo");
    const back = await call(FacebookLogin.putApp, { useReseller: true });
    expect(back).toMatchObject({ source: "reseller", appId: RESELLER.META_APP_ID, embeddedConfigId: RESELLER.META_ES_CONFIG_ID });
    expect(settings.facebook_app_id).toBe("");
    expect(settings.facebook_app_secret).toBe("");
  });

  it("sem app da revenda, voltar a ele é recusado sem apagar o app próprio", async () => {
    delete process.env.META_APP_ID;
    settings.facebook_app_id = "1234567890";
    const FacebookLogin = await import("../../src/controllers/FacebookLoginController");
    await expect(call(FacebookLogin.putApp, { useReseller: true })).rejects.toMatchObject({ message: "ERR_FACEBOOK_RESELLER_APP_MISSING", statusCode: 400 });
    expect(settings.facebook_app_id).toBe("1234567890");
  });
});
