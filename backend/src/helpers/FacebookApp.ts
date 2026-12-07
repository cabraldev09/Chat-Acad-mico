import { getSetting, setSetting } from "./AppSettings";
import { getSecretSetting, setSecretSetting } from "./SecretSettings";
import { getPublicUrl } from "./PublicUrl";
import { facebookExtraFields, facebookExtraScopes } from "../services/ChannelServices/FacebookFeatures";

// The Facebook app behind "Entrar com o Facebook" (Páginas: Messenger, posts and comments of the Page, docs/PUBLICACOES.md). It is the
// main app of the Meta panel (App ID and App Secret in Configurações do app > Básico), not the "Instagram app" of the Instagram login:
// the Meta gives each one its own id and secret. Registered once per installation, by the administrator.
//
// SWITCHED OFF by default (facebook_login_enabled): the owner turns it on after the Meta approves the permissions of Pages. While off,
// the Messenger keeps working by the pasted Page token, as before.

export const FB_DIALOG_URL = process.env.FACEBOOK_DIALOG_URL || "https://www.facebook.com/dialog/oauth";
// the same address the Messenger and the WhatsApp Cloud API use (channels/meta.ts GRAPH)
export const FB_GRAPH = process.env.GRAPH_API_URL || `https://graph.facebook.com${process.env.META_GRAPH_VERSION ? `/${process.env.META_GRAPH_VERSION}` : ""}`;

export const FB_LOGIN_ENABLED = "facebook_login_enabled";
// the mode of a Messenger connection made by the login (a pasted one has no mode)
export const FB_LOGIN_MODE = "fb_login";

// listing the Pages, answering on Messenger and subscribing the Page to the webhook of the app
export const FB_LOGIN_SCOPES = ["pages_show_list", "pages_messaging", "pages_manage_metadata"];
// what a Page sends to the app webhook
export const FB_WEBHOOK_FIELDS = ["messages", "messaging_postbacks", "message_reactions", "message_reads"];

export interface FacebookApp { appId: string; appSecret: string }

export const getFacebookApp = async (): Promise<FacebookApp> => ({
  appId: (await getSetting("facebook_app_id", "")).trim(),
  appSecret: (await getSecretSetting("facebook_app_secret", "")).trim()
});

export const isFacebookAppReady = (app: FacebookApp): boolean => !!(app.appId && app.appSecret);

export const saveFacebookApp = async (input: { appId?: string; appSecret?: string }): Promise<void> => {
  if (typeof input.appId === "string") await setSetting("facebook_app_id", input.appId.trim());
  if (typeof input.appSecret === "string" && input.appSecret.trim()) await setSecretSetting("facebook_app_secret", input.appSecret.trim());
};

const on = async (key: string): Promise<boolean> => String(await getSetting(key, "false")) === "true";
export const facebookLoginEnabled = (): Promise<boolean> => on(FB_LOGIN_ENABLED);

// the permissions the login asks. Each feature asks its own only when its switch is on: asking a permission the Meta did not approve yet
// would make the login fail for every Page.
export const facebookScopes = async (): Promise<string[]> => {
  const scopes = [...FB_LOGIN_SCOPES];
  (await facebookExtraScopes()).forEach(s => { if (!scopes.includes(s)) scopes.push(s); });
  return scopes;
};

export const facebookWebhookFields = async (): Promise<string[]> => {
  const fields = [...FB_WEBHOOK_FIELDS];
  (await facebookExtraFields()).forEach(f => { if (!fields.includes(f)) fields.push(f); });
  return fields;
};

export const facebookRedirectUri = (): string => `${getPublicUrl()}/oauth/facebook/callback`;
