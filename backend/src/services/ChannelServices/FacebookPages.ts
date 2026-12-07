import axios from "axios";

import AppError from "../../errors/AppError";
import Whatsapp from "../../models/Whatsapp";
import User from "../../models/User";
import { getConfig } from "../../channels/types";
import { roleOf } from "../../helpers/Roles";
import { coordinationReachesConnection } from "../../helpers/PoloAccess";
import { sealConfig } from "../../helpers/Secrets";
import { OAuthState, signState } from "../../helpers/MetaApp";
import {
  FB_DIALOG_URL,
  FB_GRAPH,
  FB_LOGIN_MODE,
  FB_LOGIN_SCOPES,
  facebookLoginEnabled,
  facebookRedirectUri,
  facebookScopes,
  facebookWebhookFields,
  getFacebookApp,
  isFacebookAppReady
} from "../../helpers/FacebookApp";
import { setChannelStatus } from "./ChannelStatus";
import CreateWhatsAppService from "../WhatsappService/CreateWhatsAppService";
import { logger } from "../../utils/logger";

// "Entrar com o Facebook" (docs/PUBLICACOES.md): the person logs in, chooses the Pages on the screen of the Meta and each Page becomes
// (or updates) a Messenger connection with its own Page token, sealed. The token of a Page taken from a long-lived user token does not
// expire (it stops only when the person changes the password or removes the app). The Messenger by pasted token keeps working as before.

// the reason the Meta gave, short and without any token
export const fbReason = (err: any): string =>
  String(err?.response?.data?.error?.message || err?.message || err || "falha desconhecida").replace(/access_token=[^&\s]+/g, "access_token=…").slice(0, 300);

// the coordination reaches only the connections of its polos (A-1): the administration reaches all. `user` is the person of the state (the callback has no request).
const reaches = (user: any, w: Whatsapp): Promise<boolean> => coordinationReachesConnection({ user } as any, w.ownerId);

export const facebookAuthorizeUrl = async (userId: number, whatsappId: number | null): Promise<string> => {
  if (!(await facebookLoginEnabled())) throw new AppError("ERR_FACEBOOK_LOGIN_OFF", 400);
  const app = await getFacebookApp();
  if (!isFacebookAppReady(app)) throw new AppError("ERR_FACEBOOK_APP_NOT_CONFIGURED", 400);
  if (whatsappId) {
    const w = await Whatsapp.findByPk(whatsappId, { attributes: ["id", "channel", "ownerId"] });
    if (!w || w.channel !== "messenger") throw new AppError("ERR_NO_WAPP_FOUND", 404);
    if (!(await reaches(await User.findByPk(userId), w))) throw new AppError("ERR_NO_PERMISSION", 403);
  }
  const params = new URLSearchParams({
    client_id: app.appId,
    redirect_uri: facebookRedirectUri(),
    response_type: "code",
    scope: (await facebookScopes()).join(","),
    state: signState(userId, whatsappId, undefined, "facebook"),
    // the person sees the screen to choose the Pages again (a Page added later is offered too)
    auth_type: "rerequest"
  });
  return `${FB_DIALOG_URL}?${params.toString()}`;
};

export interface ConnectedPage { id: string; name: string; whatsappId: number; created: boolean }
export interface ConnectResult { pages: ConnectedPage[]; missing: string[]; notSubscribed: string[] }

const get = async (path: string, params: Record<string, any>) => (await axios.get(`${FB_GRAPH}/${path}`, { params, timeout: 20000 })).data;

// the code the Meta sent back becomes one Messenger connection per Page the person allowed
export const connectFacebookPages = async (code: string, state: OAuthState): Promise<ConnectResult> => {
  const app = await getFacebookApp();
  if (!isFacebookAppReady(app)) throw new Error("O app do Facebook não está configurado.");

  // 1. the token of the person (short), then the long-lived one (60 days): the Page tokens taken from it do not expire
  const short = await get("oauth/access_token", { client_id: app.appId, client_secret: app.appSecret, redirect_uri: facebookRedirectUri(), code });
  if (!short?.access_token) throw new Error("O Facebook não devolveu o acesso.");
  const long = await get("oauth/access_token", { grant_type: "fb_exchange_token", client_id: app.appId, client_secret: app.appSecret, fb_exchange_token: short.access_token });
  const userToken = String(long?.access_token || short.access_token);

  // 2. what the person allowed on the screen of the Meta (a permission may have been left out)
  const perms = await get("me/permissions", { access_token: userToken });
  const permissions: string[] = (Array.isArray(perms?.data) ? perms.data : []).filter((p: any) => p?.status === "granted").map((p: any) => String(p.permission));
  const wanted = await facebookScopes();
  const missing = wanted.filter(s => !permissions.includes(s));

  // 3. the Pages the person chose, each with its own token
  const accounts = await get("me/accounts", { access_token: userToken, fields: "id,name,access_token,tasks", limit: 100 });
  const pages: any[] = (Array.isArray(accounts?.data) ? accounts.data : []).filter((p: any) => p?.id && p?.access_token);
  if (!pages.length) throw new Error("Nenhuma Página foi escolhida. Entre de novo e marque as Páginas que o sistema pode usar.");

  const fields = await facebookWebhookFields();
  const owner = await User.findByPk(state.userId);
  // the administration leaves the connection with no owner (it is everyone's); the coordination stays the owner of what it connects (A-2), or it would lose it
  const isAdmin = !!owner && roleOf(owner as any) === "admin";
  const existing = await Whatsapp.findAll({ where: { channel: "messenger" } as any });
  const reconnecting = state.whatsappId ? existing.find(w => w.id === state.whatsappId) || null : null;

  // A-1: before changing anything, no connection of another polo (or of the institution) is overwritten by the coordination, by id or by Page
  if (reconnecting && !(await reaches(owner, reconnecting))) throw new Error("Você não tem permissão para reconectar esta conexão: ela é de outro polo.");
  for (const page of pages) {
    const same = existing.find(w => getConfig(w).pageId === String(page.id));
    // eslint-disable-next-line no-await-in-loop
    if (same && !(await reaches(owner, same))) throw new Error(`A Página ${String(page.name || page.id).slice(0, 80)} já está conectada em outro polo. Peça à coordenação desse polo ou à administração.`);
  }

  const out: ConnectResult = { pages: [], missing, notSubscribed: [] };
  for (const page of pages) {
    const pageId = String(page.id);
    const name = String(page.name || pageId).slice(0, 80);
    const token = String(page.access_token);

    // 4. the messages (and, with their switches on, the comments) of the Page come to the webhook of the app
    let subscribed = true;
    try {
      // eslint-disable-next-line no-await-in-loop
      await axios.post(`${FB_GRAPH}/${pageId}/subscribed_apps`, null, { params: { subscribed_fields: fields.join(","), access_token: token }, timeout: 20000 });
    } catch (err) {
      subscribed = false;
      out.notSubscribed.push(name);
      logger.warn(`Facebook subscribed_apps failed for page ${pageId}: ${fbReason(err)}`);
    }

    const config = sealConfig(JSON.stringify({
      mode: FB_LOGIN_MODE, accessToken: token, pageId, pageName: name, permissions, tasks: Array.isArray(page.tasks) ? page.tasks : [],
      subscribed, subscribedFields: subscribed ? fields.join(",") : null, connectedAt: new Date().toISOString()
    })) as string;

    // the same Page connected before (by the login) is updated; the connection being reconnected takes its Page (or the only one chosen,
    // when it was a connection by pasted token, which does not know its Page)
    let whatsapp = existing.find(w => getConfig(w).pageId === pageId) || null;
    if (!whatsapp && reconnecting && (getConfig(reconnecting).pageId === pageId || (!getConfig(reconnecting).pageId && pages.length === 1))) whatsapp = reconnecting;
    let created = false;
    if (whatsapp) {
      // eslint-disable-next-line no-await-in-loop
      await whatsapp.update({ config, session: name });
    } else {
      let label = `Facebook ${name}`;
      // eslint-disable-next-line no-await-in-loop
      for (let n = 2; await Whatsapp.findOne({ where: { name: label } as any }); n += 1) label = `Facebook ${name} ${n}`;
      // eslint-disable-next-line no-await-in-loop
      const made = await CreateWhatsAppService({ name: label, status: "CONNECTED", channel: "messenger", config, ownerId: isAdmin ? null : state.userId });
      whatsapp = made.whatsapp;
      // eslint-disable-next-line no-await-in-loop
      await whatsapp.update({ session: name });
      existing.push(whatsapp);
      created = true;
    }
    // eslint-disable-next-line no-await-in-loop
    await setChannelStatus(whatsapp, "CONNECTED");
    out.pages.push({ id: pageId, name, whatsappId: whatsapp.id, created });
  }
  return out;
};

// the permission the Page connection did not give (a connection by pasted token does not know: "unknown")
export const pagePermission = (whatsapp: Whatsapp, permission: string): "ok" | "missing" | "unknown" => {
  const c = getConfig(whatsapp);
  if (c.mode !== FB_LOGIN_MODE) return "unknown";
  const list: string[] = Array.isArray(c.permissions) ? c.permissions : [];
  if (!list.length) return "unknown";
  return list.includes(permission) ? "ok" : "missing";
};

export { FB_LOGIN_SCOPES };
