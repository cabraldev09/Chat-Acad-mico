import { Request, Response } from "express";
import Whatsapp from "../models/Whatsapp";
import AppError from "../errors/AppError";
import { getConfig } from "../channels/types";
import { whatsappProvider } from "../providers/WhatsApp";
import { getPublicUrl } from "../helpers/PublicUrl";
import { getSafetyStatus, SEND_PACE } from "../services/SafetyServices/SendGuard";
import { maxQr } from "../services/SystemServices/ServerMemory";
import { wabaOf } from "../services/CampaignServices/Templates";
import { isManagerRole, roleOf } from "../helpers/Roles";
import { lastWebhook, lastWebhookCheck } from "../channels/WebhookLog";

// Field definitions drive the connection form in the frontend
const CHANNELS = [
  {
    type: "whatsapp",
    label: "WhatsApp (QR Code)",
    fields: []
  },
  {
    type: "whatsapp_cloud",
    label: "WhatsApp Cloud API (oficial)",
    fields: [
      { key: "phoneNumberId", label: "Phone Number ID" },
      { key: "accessToken", label: "Access Token", secret: true, help: "O permanente (usuário do sistema) ou o de 24 horas da tela Configuração da API: com o App ID preenchido, o de 24 horas vira um de 60 dias." },
      { key: "appId", label: "App ID (opcional)", help: "ID do app na Meta (Configurações do app → Básico). Com ele, o token de 24 horas é trocado por um de 60 dias." },
      { key: "appSecret", label: "App Secret (valida assinatura)", secret: true }
    ],
    webhook: true
  },
  {
    type: "messenger",
    label: "Facebook Messenger",
    fields: [
      { key: "accessToken", label: "Page Access Token", secret: true },
      { key: "appSecret", label: "App Secret (valida assinatura)", secret: true },
      { key: "verifyToken", label: "Verify Token (você define)", secret: true }
    ],
    webhook: true
  },
  {
    type: "instagram",
    label: "Instagram Direct",
    fields: [
      { key: "accessToken", label: "Access Token", secret: true },
      { key: "appSecret", label: "App Secret (valida assinatura)", secret: true },
      { key: "verifyToken", label: "Verify Token (você define)", secret: true }
    ],
    webhook: true
  },
  {
    type: "telegram",
    label: "Telegram (bot)",
    fields: [{ key: "botToken", label: "Bot Token (@BotFather)", secret: true }]
  },
  {
    type: "webchat",
    label: "Chat web (widget para site)",
    fields: [
      { key: "title", label: "Título do chat" },
      { key: "color", label: "Cor principal (ex: #128c7e)" },
      { key: "welcome", label: "Mensagem de boas-vindas" }
    ],
    widget: true
  }
];

// the management also sees, on the QR Code channel, how many numbers still fit and the fixed pace of its sends
export const index = async (req: Request, res: Response): Promise<Response> => {
  if (!isManagerRole(roleOf(req.user || {}))) return res.json(CHANNELS);
  const limits = { max: maxQr(), used: await Whatsapp.count({ where: { channel: "whatsapp" } }) };
  return res.json(CHANNELS.map(c => (c.type === "whatsapp" ? { ...c, limits, pace: SEND_PACE } : c)));
};

// "Verificar" (T02): tests the credentials the person pasted, without saving anything (the answer carries only the name of the number, page or bot)
export const verify = async (req: Request, res: Response): Promise<Response> => {
  const { verifyChannel } = await import("../services/ChannelServices/VerifyCredentials");
  const type = String(req.body?.type || "");
  const config = req.body?.config && typeof req.body.config === "object" ? req.body.config : {};
  return res.json(await verifyChannel(type, config));
};

// the WhatsApp Business account of an official number: the one saved on the connection, else the one its token reaches (asked on the Meta
// and kept while the server runs). Without an answer in a few seconds the screen shows the rest.
const accounts = new Map<string, string>();
const accountOf = async (whatsapp: Whatsapp): Promise<string | null> => {
  const { accessToken, wabaId, phoneNumberId } = getConfig(whatsapp);
  if (wabaId) return String(wabaId);
  const key = `${whatsapp.id}:${phoneNumberId}`;
  if (accounts.has(key)) return accounts.get(key) as string;
  if (!accessToken) return null;
  let timer: NodeJS.Timeout | undefined;
  try {
    const found = await Promise.race([
      wabaOf(accessToken),
      new Promise<string[]>(resolve => { timer = setTimeout(() => resolve([]), 4000); })
    ]);
    if (!found.length) return null;
    accounts.set(key, found.join(", "));
    return found.join(", ");
  } catch (err) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
};

export const info = async (req: Request, res: Response): Promise<Response> => {
  const whatsapp = await Whatsapp.findByPk(req.params.whatsappId);
  if (!whatsapp) throw new AppError("ERR_NO_WAPP_FOUND", 404);
  const publicUrl = getPublicUrl();
  const out: Record<string, any> = { publicUrl, channel: whatsapp.channel };
  if (whatsapp.channel === "whatsapp_cloud") {
    const cfg = getConfig(whatsapp);
    out.tokenExpiresAt = cfg.tokenExpiresAt || null;
    // read only, to compare with the panel of the Meta (identifiers, never a key)
    out.number = whatsapp.session || null;
    out.phoneNumberId = cfg.phoneNumberId || null;
    out.accountId = await accountOf(whatsapp);
  }
  // shown here to be pasted on the Meta next to the webhook URL (the route is only for the management, inside its scope)
  if (["whatsapp_cloud", "messenger"].includes(whatsapp.channel)) out.verifyToken = getConfig(whatsapp).verifyToken || null;
  if (["whatsapp_cloud", "messenger", "instagram"].includes(whatsapp.channel)) {
    out.webhookUrl = `${publicUrl}/webhooks/meta/${whatsapp.id}`;
    // the last time the Meta called this connection and what became of it (empty until it calls after the server started)
    out.webhook = lastWebhook(whatsapp.id);
    out.webhookCheck = lastWebhookCheck(whatsapp.id);
    // a Page connected by "Entrar com o Facebook" delivers to the webhook of the app, not to the URL of the connection
    // the same for an official number connected by "Entrar com o Facebook" (Cadastro Incorporado)
    if ((whatsapp.channel === "messenger" && getConfig(whatsapp).mode === "fb_login") || (whatsapp.channel === "whatsapp_cloud" && getConfig(whatsapp).mode === "embedded_signup")) {
      out.webhookUrl = `${publicUrl}/webhooks/meta`;
      out.viaLogin = true;
    }
  }
  if (whatsapp.channel === "webchat") {
    const { token } = getConfig(whatsapp);
    out.token = token;
    out.demoUrl = `${publicUrl}/webchat/${token}/demo`;
    out.snippet = `<script src="${publicUrl}/webchat/widget.js?token=${token}" async></script>`;
  }
  return res.json(out);
};

export const groups = async (req: Request, res: Response): Promise<Response> => {
  const whatsapp = await Whatsapp.findByPk(req.params.whatsappId);
  if (!whatsapp) throw new AppError("ERR_NO_WAPP_FOUND", 404);
  if ((whatsapp.channel || "whatsapp") !== "whatsapp" || !whatsappProvider.listGroups) {
    return res.json({ supported: false, groups: [] });
  }
  if (whatsapp.status !== "CONNECTED") throw new AppError("ERR_WAPP_NOT_INITIALIZED", 400);
  return res.json({ supported: true, groups: await whatsappProvider.listGroups(whatsapp.id) });
};

export const safety = async (req: Request, res: Response): Promise<Response> => {
  const whatsapp = await Whatsapp.findByPk(req.params.whatsappId);
  if (!whatsapp) throw new AppError("ERR_NO_WAPP_FOUND", 404);
  return res.json(await getSafetyStatus(whatsapp));
};

// Instagram: the health card of the connection and the latest posts (to choose the post of a comment trigger)
const instagramOf = async (id: string) => {
  const whatsapp = await Whatsapp.findByPk(id);
  if (!whatsapp || whatsapp.channel !== "instagram") throw new AppError("ERR_NO_WAPP_FOUND", 404);
  return whatsapp;
};
export const instagramHealth = async (req: Request, res: Response): Promise<Response> => {
  const { instagramHealth: health } = await import("../services/ChannelServices/InstagramComments");
  return res.json(await health(await instagramOf(req.params.whatsappId)));
};
export const instagramMedia = async (req: Request, res: Response): Promise<Response> => {
  const { recentMedia } = await import("../services/ChannelServices/InstagramComments");
  try {
    return res.json(await recentMedia(await instagramOf(req.params.whatsappId)));
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError("ERR_INSTAGRAM_MEDIA_UNAVAILABLE", 502);
  }
};

// Instagram: the moderation of the comments of the connection (off by default). Stored in the connection's config, next to its keys.
export const instagramModeration = async (req: Request, res: Response): Promise<Response> => {
  const { moderationOf } = await import("../services/ChannelServices/InstagramModeration");
  return res.json(moderationOf(getConfig(await instagramOf(req.params.whatsappId))));
};
export const saveInstagramModeration = async (req: Request, res: Response): Promise<Response> => {
  const { cleanModeration } = await import("../services/ChannelServices/InstagramModeration");
  const { saveConfig } = await import("../services/ChannelServices/CloudToken");
  const whatsapp = await instagramOf(req.params.whatsappId);
  const rule = cleanModeration(req.body);
  await saveConfig(whatsapp, { commentModeration: rule });
  return res.json(rule);
};

// "Comentários" of the Instagram connections: the ones this person can use (middleware/canManageWhatsapp.canUseInstagramConnection)
export const instagramCommentConnections = async (req: Request, res: Response): Promise<Response> => {
  const { isManagerRole, roleOf } = await import("../helpers/Roles");
  const { coordinationReachesConnection } = await import("../helpers/PoloAccess");
  const { instagramUserAllowed } = await import("../middleware/canManageWhatsapp");
  const role = roleOf(req.user || {});
  const all = await Whatsapp.findAll({ where: { channel: "instagram" } as any, attributes: ["id", "name", "ownerId", "team", "status"], order: [["name", "ASC"]] });
  const mine: Whatsapp[] = [];
  for (const w of all) {
    // eslint-disable-next-line no-await-in-loop
    if (isManagerRole(role) ? await coordinationReachesConnection(req, w.ownerId) : instagramUserAllowed(role, Number(req.user.id), w)) mine.push(w);
  }
  return res.json(mine.map(w => ({ id: w.id, name: w.name, status: w.status })));
};
export const instagramComments = async (req: Request, res: Response): Promise<Response> => {
  const { listComments } = await import("../services/ChannelServices/InstagramCommentInbox");
  return res.json(await listComments(await instagramOf(req.params.whatsappId), Number(req.query.limit) || 50));
};
export const replyInstagramComment = async (req: Request, res: Response): Promise<Response> => {
  const inbox = await import("../services/ChannelServices/InstagramCommentInbox");
  const whatsapp = await instagramOf(req.params.whatsappId);
  const mode = String(req.body.mode || "");
  if (mode !== "public" && mode !== "private") throw new AppError("ERR_IG_REPLY_TEXT", 400);
  const row = mode === "public"
    ? await inbox.replyInPublic(whatsapp, String(req.params.commentId), req.body.text, Number(req.user.id))
    : await inbox.replyInPrivate(whatsapp, String(req.params.commentId), req.body.text, Number(req.user.id));
  return res.json({ id: row.id, publicReply: row.publicReply || null, publicReplyAt: row.publicReplyAt || null, privateReplyAt: row.privateReplyAt || null });
};
export const instagramCommentVisibility = async (req: Request, res: Response): Promise<Response> => {
  const { setHidden } = await import("../services/ChannelServices/InstagramCommentInbox");
  const row = await setHidden(await instagramOf(req.params.whatsappId), String(req.params.commentId), req.body.hidden === true);
  return res.json({ id: row.id, hidden: row.hideStatus === "hidden" });
};

// WhatsApp oficial em um clique (Cadastro Incorporado da Meta): se o botão "Entrar com o Facebook" aparece, e a conexão feita com o que a
// janelinha da Meta devolveu. O token nunca volta na resposta.
export const embeddedSignupStatus = async (_req: Request, res: Response): Promise<Response> => {
  const { embeddedSignupStatus: statusOf } = await import("../services/ChannelServices/WhatsAppEmbeddedSignup");
  return res.json(await statusOf());
};
export const embeddedSignup = async (req: Request, res: Response): Promise<Response> => {
  const { connectEmbeddedSignup } = await import("../services/ChannelServices/WhatsAppEmbeddedSignup");
  return res.json(await connectEmbeddedSignup(req, req.body || {}));
};
