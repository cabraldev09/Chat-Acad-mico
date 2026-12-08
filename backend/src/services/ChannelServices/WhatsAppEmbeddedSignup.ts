import axios from "axios";
import { randomBytes } from "crypto";
import { Request } from "express";

import AppError from "../../errors/AppError";
import Whatsapp from "../../models/Whatsapp";
import User from "../../models/User";
import { getConfig } from "../../channels/types";
import { getSetting, setSetting } from "../../helpers/AppSettings";
import { sealConfig } from "../../helpers/Secrets";
import { connectionOwnerInPolos, coordinationReachesConnection, polosOfCoordination } from "../../helpers/PoloAccess";
import { FB_GRAPH, FacebookAppSource, getFacebookApp, resellerMetaApp } from "../../helpers/FacebookApp";
import { appWebhookUrl, getMetaApp, saveMetaApp } from "../../helpers/MetaApp";
import CreateWhatsAppService from "../WhatsappService/CreateWhatsAppService";
import { getIO } from "../../libs/socket";
import { logger } from "../../utils/logger";

// "Entrar com o Facebook" no WhatsApp oficial (Cadastro Incorporado da Meta, docs/WHATSAPP-NUMEROS.md). A pessoa entra com o Facebook numa
// janelinha da Meta, escolhe (ou cria) a conta do WhatsApp Business e o número; a janelinha devolve um código e os ids do número e da conta.
// Aqui o código vira o token da empresa, a conta passa a mandar os avisos ao webhook do app, o número é registrado (com o PIN, se veio) e a
// conexão oficial é criada como a do formulário manual, com o token lacrado. O token e o código nunca vão para o log nem para a resposta.

export const EMBEDDED_CONFIG_KEY = "whatsapp_embedded_config_id";
export const EMBEDDED_MODE = "embedded_signup";
// a versão do SDK do Facebook no navegador (o servidor segue a regra de channels/meta.ts: sem versão, a padrão do app)
export const EMBEDDED_SDK_VERSION = process.env.META_GRAPH_VERSION || "v22.0";

const DIGITS = /^\d{6,25}$/;
// o código do login: letras, números e poucos sinais (nada que mude a consulta)
const CODE = /^[A-Za-z0-9._#-]{10,2048}$/;
const CALL = { timeout: 20000, maxRedirects: 0 };

export interface EmbeddedSignupSetup { appId: string; appSecret: string; configId: string; ready: boolean; source?: FacebookAppSource }

// the configuration belongs to the app: the reseller's app goes with the reseller's configuration, the own app with the one saved here
export const getEmbeddedSignup = async (): Promise<EmbeddedSignupSetup> => {
  const app = await getFacebookApp();
  const configId = app.source === "reseller" ? resellerMetaApp().configId : String(await getSetting(EMBEDDED_CONFIG_KEY, "")).trim();
  return { ...app, configId, ready: !!(app.appId && app.appSecret && configId) };
};

// The account of the number sends its notices to THIS installation (each client of the resale has its own address, but the reseller's app has
// only one webhook): the Graph API takes, per WhatsApp Business account, an address of its own (override_callback_uri) and its verify token.
// It is the app webhook of this installation (/webhooks/meta), checked by its verify token (generated once, kept sealed) and by the secret
// of the app. The Meta takes only https: without it (a test machine), the account goes to the webhook of the app, as before.
const webhookOverride = async (): Promise<{ override_callback_uri: string; verify_token: string } | null> => {
  const url = appWebhookUrl();
  if (!url.startsWith("https://")) return null;
  let { verifyToken } = await getMetaApp();
  if (!verifyToken) {
    await saveMetaApp({});
    ({ verifyToken } = await getMetaApp());
  }
  return verifyToken ? { override_callback_uri: url, verify_token: verifyToken } : null;
};

export const saveEmbeddedConfigId = async (value: unknown): Promise<void> => {
  const v = String(value ?? "").trim();
  if (v && !DIGITS.test(v)) throw new AppError("ERR_EMBEDDED_CONFIG_ID", 400);
  await setSetting(EMBEDDED_CONFIG_KEY, v);
};

// o que a tela de Conexões precisa para mostrar o botão (só identificadores públicos: o id do app e o da configuração vão para o navegador de qualquer jeito)
export const embeddedSignupStatus = async () => {
  const s = await getEmbeddedSignup();
  const missing: string[] = [];
  if (!s.appId) missing.push("ID do app do Facebook");
  if (!s.appSecret) missing.push("chave secreta do app do Facebook");
  if (!s.configId) missing.push("ID da configuração do Cadastro Incorporado");
  return s.ready
    ? { configured: true, appId: s.appId, configId: s.configId, version: EMBEDDED_SDK_VERSION, source: s.source, missing }
    : { configured: false, source: s.source, missing };
};

// a razão da Meta para o log: curta e sem nenhum segredo (o token e o código são tirados do texto, se aparecerem)
const reasonOf = (err: any, secrets: string[]): string => {
  let text = String(err?.response?.data?.error?.message || err?.message || "falha desconhecida").replace(/access_token=[^&\s]+/g, "access_token=…");
  secrets.filter(Boolean).forEach(s => { text = text.split(s).join("…"); });
  return text.slice(0, 200);
};
const metaCode = (err: any): number => Number(err?.response?.data?.error?.code || 0);
const metaSubcode = (err: any): number => Number(err?.response?.data?.error?.error_subcode || 0);
const offline = (err: any): boolean => !err?.response;

export interface EmbeddedSignupInput {
  code?: unknown;
  phoneNumberId?: unknown;
  wabaId?: unknown;
  name?: unknown;
  pin?: unknown;
  ownerId?: unknown;
}

export interface EmbeddedSignupResult {
  id: number;
  name: string;
  number: string | null;
  verifiedName: string | null;
  created: boolean;
  registered: boolean;
}

const uniqueName = async (base: string, except?: number): Promise<string> => {
  let name = base;
  for (let n = 2; ; n += 1) {
    // eslint-disable-next-line no-await-in-loop
    const same = await Whatsapp.findOne({ where: { name } as any });
    if (!same || same.id === except) return name;
    name = `${base} ${n}`;
  }
};

// the accounts the login reached (the "whatsapp_business_management" permission lists them), and the numbers of each; exactly one number is
// needed, otherwise the person picks the number in the Meta window
const discoverNumber = async (
  http: typeof axios, setup: EmbeddedSignupSetup, token: string, wabaId: string, auth: any, secrets: string[]
): Promise<{ phoneNumberId: string; wabaId: string }> => {
  try {
    let accounts = wabaId ? [wabaId] : [];
    if (!accounts.length) {
      const { data } = await http.get(`${FB_GRAPH}/debug_token`, { params: { input_token: token, access_token: `${setup.appId}|${setup.appSecret}` }, ...CALL });
      const scopes: any[] = Array.isArray(data?.data?.granular_scopes) ? data.data.granular_scopes : [];
      accounts = scopes.filter(g => g && g.scope === "whatsapp_business_management").flatMap(g => (Array.isArray(g.target_ids) ? g.target_ids : [])).map(String).filter(id => DIGITS.test(id));
      accounts = Array.from(new Set(accounts)).slice(0, 10);
    }
    const numbers: Array<{ phoneNumberId: string; wabaId: string }> = [];
    for (const account of accounts) {
      // eslint-disable-next-line no-await-in-loop
      const { data } = await http.get(`${FB_GRAPH}/${account}/phone_numbers`, { params: { fields: "id,display_phone_number,verified_name" }, ...auth });
      (Array.isArray(data?.data) ? data.data : []).forEach((n: any) => { if (n && DIGITS.test(String(n.id))) numbers.push({ phoneNumberId: String(n.id), wabaId: account }); });
    }
    if (numbers.length === 0) throw new AppError("ERR_EMBEDDED_SIGNUP_NO_NUMBER", 400);
    if (numbers.length > 1) throw new AppError("ERR_EMBEDDED_SIGNUP_MANY_NUMBERS", 400);
    return numbers[0];
  } catch (err) {
    if (err instanceof AppError) throw err;
    logger.warn(`Cadastro Incorporado: número não descoberto (${reasonOf(err, secrets)})`);
    if (offline(err)) throw new AppError("ERR_EMBEDDED_SIGNUP_OFFLINE", 502);
    throw new AppError("ERR_EMBEDDED_SIGNUP_NO_NUMBER", 400);
  }
};

export const connectEmbeddedSignup = async (req: Request, input: EmbeddedSignupInput, http = axios): Promise<EmbeddedSignupResult> => {
  const setup = await getEmbeddedSignup();
  if (!setup.ready) throw new AppError("ERR_EMBEDDED_SIGNUP_NOT_CONFIGURED", 400);

  const code = String(input.code ?? "").trim();
  // a janela da Meta às vezes termina sem dizer o número (a pessoa escolheu só a conta, ou o aviso da janela não chegou): vazio é aceito e o
  // número é descoberto com o token logo depois; preenchido, tem de ser só números
  let phoneNumberId = String(input.phoneNumberId ?? "").trim();
  let wabaId = String(input.wabaId ?? "").trim();
  const pin = String(input.pin ?? "").trim();
  const name = String(input.name ?? "").trim().slice(0, 80) || "WhatsApp oficial";
  if (!CODE.test(code)) throw new AppError("ERR_EMBEDDED_SIGNUP_CODE", 400);
  if ((phoneNumberId && !DIGITS.test(phoneNumberId)) || (wabaId && !DIGITS.test(wabaId))) throw new AppError("ERR_EMBEDDED_SIGNUP_IDS", 400);
  if (pin && !/^\d{6}$/.test(pin)) throw new AppError("ERR_EMBEDDED_SIGNUP_PIN", 400);
  if (name.length < 2) throw new AppError("ERR_EMBEDDED_SIGNUP_NAME", 400);

  // quem é o dono: a administração deixa sem dono (número da empresa) ou escolhe alguém; a coordenação, como ao criar uma conexão, só
  // alguém dos seus polos (sem escolher, ela mesma). Tudo isso antes de falar com a Meta.
  const me = Number(req.user.id);
  const polos = await polosOfCoordination(req);
  let ownerId: number | null = Number(input.ownerId) > 0 ? Number(input.ownerId) : null;
  if (polos && !ownerId) ownerId = me;
  if (polos && !(await connectionOwnerInPolos(polos, me, ownerId))) throw new AppError("ERR_NO_PERMISSION", 403);
  if (ownerId && ownerId !== me && !(await User.count({ where: { id: ownerId } as any }))) throw new AppError("ERR_NO_USER_FOUND", 404);

  // o mesmo número já conectado é atualizado (nunca duplicado); se está fora do alcance de quem pede, nada muda (antes de falar com a Meta
  // quando a janela informou o número; depois da descoberta, quando não informou)
  const connectedAs = async (id: string) => (await Whatsapp.findAll({ where: { channel: "whatsapp_cloud" } as any })).find(w => String(getConfig(w).phoneNumberId || "") === id) || null;
  let existing = phoneNumberId ? await connectedAs(phoneNumberId) : null;
  if (existing && !(await coordinationReachesConnection(req, existing.ownerId))) throw new AppError("ERR_NO_PERMISSION", 403);

  // 1. o código vira o token da empresa (o login pelo SDK do navegador não tem endereço de retorno)
  let token = "";
  try {
    const { data } = await http.get(`${FB_GRAPH}/oauth/access_token`, { params: { client_id: setup.appId, client_secret: setup.appSecret, code }, ...CALL });
    token = String(data?.access_token || "");
  } catch (err) {
    logger.warn(`Cadastro Incorporado: a Meta recusou o código (${reasonOf(err, [code, setup.appSecret])})`);
    if (offline(err)) throw new AppError("ERR_EMBEDDED_SIGNUP_OFFLINE", 502);
    throw new AppError("ERR_EMBEDDED_SIGNUP_CODE_REFUSED", 400);
  }
  if (!token) throw new AppError("ERR_EMBEDDED_SIGNUP_CODE_REFUSED", 400);
  const secrets = [code, token, setup.appSecret];
  const auth = { headers: { Authorization: `Bearer ${token}` }, ...CALL };

  // 1b. sem o número (ou sem a conta), descobre com o token: a conta vem das permissões do login e o número tem de ser o único da conta
  if (!phoneNumberId) {
    const found = await discoverNumber(http, setup, token, wabaId, auth, secrets);
    phoneNumberId = found.phoneNumberId;
    wabaId = found.wabaId;
    existing = await connectedAs(phoneNumberId);
    if (existing && !(await coordinationReachesConnection(req, existing.ownerId))) throw new AppError("ERR_NO_PERMISSION", 403);
  }

  // 2. o número que a pessoa escolheu, lido com esse token (confirma que o login alcança o número)
  let number: string | null = null;
  let verifiedName: string | null = null;
  try {
    const { data } = await http.get(`${FB_GRAPH}/${phoneNumberId}`, { params: { fields: "display_phone_number,verified_name" }, ...auth });
    number = data?.display_phone_number ? String(data.display_phone_number).slice(0, 40) : null;
    verifiedName = data?.verified_name ? String(data.verified_name).slice(0, 80) : null;
  } catch (err) {
    logger.warn(`Cadastro Incorporado: número ${phoneNumberId} não lido (${reasonOf(err, secrets)})`);
    if (offline(err)) throw new AppError("ERR_EMBEDDED_SIGNUP_OFFLINE", 502);
    if (metaCode(err) === 190) throw new AppError("ERR_EMBEDDED_SIGNUP_CODE_REFUSED", 400);
    throw new AppError("ERR_EMBEDDED_SIGNUP_NUMBER", 400);
  }

  // 3. a conta do WhatsApp Business manda as mensagens ao webhook desta instalação (o verify token nunca vai para o log)
  try {
    const override = await webhookOverride();
    if (override) secrets.push(override.verify_token);
    await http.post(`${FB_GRAPH}/${wabaId}/subscribed_apps`, override, auth);
  } catch (err) {
    logger.warn(`Cadastro Incorporado: conta ${wabaId} não assinou o webhook (${reasonOf(err, secrets)})`);
    if (offline(err)) throw new AppError("ERR_EMBEDDED_SIGNUP_OFFLINE", 502);
    throw new AppError("ERR_EMBEDDED_SIGNUP_SUBSCRIBE", 400);
  }

  // 4. o número é registrado na API oficial com o PIN da confirmação em duas etapas (sem PIN, fica como está na Meta)
  let registered = false;
  if (pin) {
    try {
      await http.post(`${FB_GRAPH}/${phoneNumberId}/register`, { messaging_product: "whatsapp", pin }, auth);
      registered = true;
    } catch (err) {
      const reason = reasonOf(err, [...secrets, pin]);
      const c = metaCode(err);
      if (/already registered|já está registrado/i.test(reason) || metaSubcode(err) === 2388001) {
        registered = true;
      } else {
        logger.warn(`Cadastro Incorporado: número ${phoneNumberId} não registrado (${reason})`);
        if (offline(err)) throw new AppError("ERR_EMBEDDED_SIGNUP_OFFLINE", 502);
        if (c === 133005) throw new AppError("ERR_EMBEDDED_SIGNUP_PIN_MISMATCH", 400);
        if (c === 133006) throw new AppError("ERR_EMBEDDED_SIGNUP_NOT_VERIFIED", 400);
        if ([4, 80007, 133015, 133016].includes(c)) throw new AppError("ERR_EMBEDDED_SIGNUP_WAIT", 429);
        throw new AppError("ERR_EMBEDDED_SIGNUP_REGISTER", 400);
      }
    }
  }

  // 5. a conexão oficial, como a do formulário manual: o token lacrado e o app que assina os avisos
  const fresh = {
    mode: EMBEDDED_MODE,
    phoneNumberId,
    wabaId,
    accessToken: token,
    appId: setup.appId,
    appSecret: setup.appSecret,
    tokenExpiresAt: null,
    tokenExtendError: null,
    connectedAt: new Date().toISOString()
  };
  let whatsapp: Whatsapp;
  let created = false;
  if (existing) {
    const stored = JSON.parse((existing.config as string) || "{}");
    const config = sealConfig(JSON.stringify({ ...stored, ...fresh, verifyToken: stored.verifyToken || `chat-${randomBytes(12).toString("hex")}` })) as string;
    await existing.update({ config, ...(number ? { session: number } : {}) } as any);
    whatsapp = existing;
  } else {
    const made = await CreateWhatsAppService({
      name: await uniqueName(name),
      status: "OPENING",
      isDefault: false,
      channel: "whatsapp_cloud",
      config: JSON.stringify({ ...fresh, verifyToken: `chat-${randomBytes(12).toString("hex")}` }),
      // a administração deixa o número da empresa sem dono; a coordenação fica dona do que conecta (ou da pessoa do polo que escolheu)
      ownerId
    });
    whatsapp = made.whatsapp;
    if (number) await whatsapp.update({ session: number } as any);
    created = true;
  }
  logger.info(`Cadastro Incorporado: conexão ${whatsapp.id} ${created ? "criada" : "atualizada"} (número ${phoneNumberId})`);

  // the channel starts as in the manual form (reads the number, keeps the verify token, renews the token when it expires)
  const { StartWhatsAppSession } = await import("../WbotServices/StartWhatsAppSession");
  StartWhatsAppSession(whatsapp).catch(() => undefined);
  try {
    getIO().emit("whatsapp", { action: "update", whatsapp });
  } catch (e) {
    // sem socket neste processo
  }
  return { id: whatsapp.id, name: whatsapp.name, number, verifiedName, created, registered };
};
