import { Request, Response } from "express";

import AppError from "../errors/AppError";
import { roleOf } from "../helpers/Roles";
import { isMasked, maskSecret } from "../helpers/Secrets";
import { setSetting } from "../helpers/AppSettings";
import { appWebhookUrl, getMetaApp, readState, saveMetaApp } from "../helpers/MetaApp";
import {
  FB_LOGIN_ENABLED,
  facebookLoginEnabled,
  facebookRedirectUri,
  facebookScopes,
  facebookWebhookFields,
  getFacebookApp,
  clearOwnFacebookApp,
  isFacebookAppReady,
  resellerMetaApp,
  saveFacebookApp
} from "../helpers/FacebookApp";
import { connectFacebookPages, facebookAuthorizeUrl, fbReason } from "../services/ChannelServices/FacebookPages";
import { FB_COMMENTS_ENABLED, facebookCommentsEnabled } from "../services/ChannelServices/FacebookComments";
import { EMBEDDED_CONFIG_KEY, getEmbeddedSignup, saveEmbeddedConfigId } from "../services/ChannelServices/WhatsAppEmbeddedSignup";
import { frontBase } from "../services/MailServices/Notify";
import { getIO } from "../libs/socket";
import { logger } from "../utils/logger";

// "Entrar com o Facebook" (Páginas, docs/PUBLICACOES.md). The app (App ID, App Secret and the switch) is the administrator's alone; the
// management connects the Pages; the Meta sends the person back to the public callback, which checks the signed state.

const appView = async () => {
  const app = await getFacebookApp();
  // the verify token of the app webhook is shared with the Instagram login (generated once, nobody has to invent one)
  let meta = await getMetaApp();
  if (!meta.verifyToken) {
    await saveMetaApp({});
    meta = await getMetaApp();
  }
  const reseller = resellerMetaApp();
  return {
    appId: app.appId,
    // the reseller's secret is never shown, not even masked (only the reseller changes it, on the server)
    appSecret: app.source === "own" ? maskSecret(app.appSecret) || "" : "",
    // "reseller": configured by the reseller (fields read-only until the administrator chooses an app of their own)
    source: app.source || "own",
    resellerAvailable: !!(reseller.appId && reseller.appSecret),
    configured: isFacebookAppReady(app),
    loginEnabled: await facebookLoginEnabled(),
    // the comments of the Page become Messenger conversations (asks pages_read_engagement, pages_manage_engagement and the "feed" field)
    commentsEnabled: await facebookCommentsEnabled(),
    redirectUri: facebookRedirectUri(),
    webhookUrl: appWebhookUrl(),
    verifyToken: meta.verifyToken,
    scopes: await facebookScopes(),
    webhookFields: await facebookWebhookFields(),
    publicUrlIsHttps: facebookRedirectUri().startsWith("https://"),
    // WhatsApp oficial em um clique (Cadastro Incorporado): o ID da configuração de login "WhatsApp Embedded Signup" deste mesmo app
    embeddedConfigId: (await getEmbeddedSignup()).configId
  };
};

export const getApp = async (_req: Request, res: Response): Promise<Response> => res.json(await appView());

export const putApp = async (req: Request, res: Response): Promise<Response> => {
  const { appId, appSecret, loginEnabled, commentsEnabled, embeddedConfigId, useReseller } = req.body || {};
  // back to the reseller's app: the own app and its Embedded Signup configuration are cleared
  if (useReseller === true) {
    const reseller = resellerMetaApp();
    if (!reseller.appId || !reseller.appSecret) throw new AppError("ERR_FACEBOOK_RESELLER_APP_MISSING", 400);
    await clearOwnFacebookApp();
    await setSetting(EMBEDDED_CONFIG_KEY, "");
    return res.json(await appView());
  }
  if (appId !== undefined && appId !== "" && !/^\d{6,25}$/.test(String(appId).trim())) throw new AppError("ERR_FACEBOOK_APP_ID", 400);
  // checked (and saved) before the app: a wrong id changes nothing
  if (embeddedConfigId !== undefined) await saveEmbeddedConfigId(embeddedConfigId);
  await saveFacebookApp({
    appId: appId === undefined ? undefined : String(appId),
    appSecret: typeof appSecret === "string" && !isMasked(appSecret) ? appSecret : undefined
  });
  if (loginEnabled !== undefined) await setSetting(FB_LOGIN_ENABLED, loginEnabled === true || loginEnabled === "true" ? "true" : "false");
  if (commentsEnabled !== undefined) await setSetting(FB_COMMENTS_ENABLED, commentsEnabled === true || commentsEnabled === "true" ? "true" : "false");
  return res.json(await appView());
};

// what the Conexões screen needs to show (or not) the "Conectar Página do Facebook" button
export const status = async (req: Request, res: Response): Promise<Response> => {
  const app = await getFacebookApp();
  return res.json({ configured: isFacebookAppReady(app), enabled: await facebookLoginEnabled(), canConfigure: roleOf(req.user) === "admin" });
};

export const authorize = async (req: Request, res: Response): Promise<Response> => {
  const whatsappId = req.query.whatsappId ? Number(req.query.whatsappId) : null;
  return res.json({ url: await facebookAuthorizeUrl(Number(req.user.id), whatsappId) });
};

// the Meta sends the person back here (a page, not the API): the Pages are saved and the person goes back to Conexões
export const callback = async (req: Request, res: Response): Promise<void> => {
  const back = (query: Record<string, string>) => res.redirect(`${frontBase()}/connections?${new URLSearchParams(query).toString()}`);
  const state = readState(String(req.query.state || ""), "facebook");
  if (req.query.error || req.query.error_reason) return back({ facebook: "erro", motivo: String(req.query.error_description || "O acesso foi negado no Facebook.").slice(0, 200) });
  if (!state || !req.query.code) return back({ facebook: "erro", motivo: "Link de conexão expirado. Tente conectar de novo." });
  try {
    if (!(await facebookLoginEnabled())) return back({ facebook: "erro", motivo: "O login do Facebook está desligado." });
    const result = await connectFacebookPages(String(req.query.code), state);
    try {
      getIO().emit("whatsapp", { action: "update" });
    } catch (e) {
      // no socket in this process
    }
    const query: Record<string, string> = { facebook: "ok", paginas: String(result.pages.length) };
    if (result.missing.length) query.faltou = result.missing.join(",");
    if (result.notSubscribed.length) query.semwebhook = String(result.notSubscribed.length);
    return back(query);
  } catch (err) {
    logger.error(`Facebook login failed: ${fbReason(err)}`);
    return back({ facebook: "erro", motivo: fbReason(err).slice(0, 200) });
  }
};
