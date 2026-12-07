import { getSetting, setSetting } from "./AppSettings";
import { getSecretSetting, setSecretSetting } from "./SecretSettings";
import { getPublicUrl } from "./PublicUrl";

// The TikTok app (TikTok for Developers: Login Kit + Content Posting API with Direct Post), registered once per installation by the
// administrator: the client key and the client secret (sealed). docs/PUBLICACOES.md.
//
// SWITCHED OFF by default (posts_tiktok_enabled). Until TikTok audits the app, every post goes out PRIVATE (SELF_ONLY), only a few
// accounts can publish per day and they must be private accounts: the switch tiktok_audited (off) keeps the screen on SELF_ONLY.

export const TIKTOK_AUTH_URL = process.env.TIKTOK_AUTH_URL || "https://www.tiktok.com/v2/auth/authorize/";
export const TIKTOK_API = process.env.TIKTOK_API_URL || "https://open.tiktokapis.com";
// the system publishes by Direct Post (/v2/post/publish/video/init/), which asks video.publish only: no permission it does not use (A-3)
export const TIKTOK_SCOPES = ["user.info.basic", "video.publish"];
export const TIKTOK_PUBLISH_SCOPE = "video.publish";

export const POSTS_TIKTOK_ENABLED = "posts_tiktok_enabled";
export const TIKTOK_AUDITED = "tiktok_audited";
// how the video gets to TikTok: "file" (the system sends the file, no domain to verify) or "url" (TikTok downloads it from the public
// address, which needs the domain verified in the TikTok panel)
export const TIKTOK_UPLOAD_MODE = "tiktok_upload_mode";

export interface TiktokApp { clientKey: string; clientSecret: string }

export const getTiktokApp = async (): Promise<TiktokApp> => ({
  clientKey: (await getSetting("tiktok_client_key", "")).trim(),
  clientSecret: (await getSecretSetting("tiktok_client_secret", "")).trim()
});

export const isTiktokAppReady = (app: TiktokApp): boolean => !!(app.clientKey && app.clientSecret);

export const saveTiktokApp = async (input: { clientKey?: string; clientSecret?: string }): Promise<void> => {
  if (typeof input.clientKey === "string") await setSetting("tiktok_client_key", input.clientKey.trim());
  if (typeof input.clientSecret === "string" && input.clientSecret.trim()) await setSecretSetting("tiktok_client_secret", input.clientSecret.trim());
};

const on = async (key: string): Promise<boolean> => String(await getSetting(key, "false")) === "true";
export const tiktokEnabled = (): Promise<boolean> => on(POSTS_TIKTOK_ENABLED);
export const tiktokAudited = (): Promise<boolean> => on(TIKTOK_AUDITED);
export const tiktokUploadMode = async (): Promise<"file" | "url"> => (String(await getSetting(TIKTOK_UPLOAD_MODE, "file")) === "url" ? "url" : "file");

export const tiktokRedirectUri = (): string => `${getPublicUrl()}/oauth/tiktok/callback`;
