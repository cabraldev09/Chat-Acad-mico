import { getSetting } from "../../helpers/AppSettings";

// What each feature of the Facebook Pages adds to the login: its permissions and the fields the Page sends to the webhook. Each one has
// its own switch (off by default) and asks for its permissions only when on (docs/PUBLICACOES.md).
interface Feature { setting: string; scopes: string[]; fields: string[] }

// Publicações: posts on the Page (services/PostServices/Facebook.ts)
export const POSTS_FB_ENABLED = "posts_facebook_enabled";
export const FB_PUBLISH_PERMISSION = "pages_manage_posts";

// comments on the Page become a Messenger conversation (services/ChannelServices/FacebookComments.ts)
export const FB_COMMENTS_ENABLED = "facebook_comments_enabled";
export const FB_COMMENTS_PERMISSION = "pages_manage_engagement";

export const FACEBOOK_FEATURES: Feature[] = [
  { setting: POSTS_FB_ENABLED, scopes: [FB_PUBLISH_PERMISSION, "pages_read_engagement"], fields: [] },
  { setting: FB_COMMENTS_ENABLED, scopes: ["pages_read_engagement", FB_COMMENTS_PERMISSION], fields: ["feed"] }
];

const isOn = async (key: string): Promise<boolean> => String(await getSetting(key, "false")) === "true";

export const facebookExtraScopes = async (): Promise<string[]> => {
  const out: string[] = [];
  for (const f of FACEBOOK_FEATURES) if (await isOn(f.setting)) out.push(...f.scopes); // eslint-disable-line no-await-in-loop
  return out;
};

export const facebookExtraFields = async (): Promise<string[]> => {
  const out: string[] = [];
  for (const f of FACEBOOK_FEATURES) if (await isOn(f.setting)) out.push(...f.fields); // eslint-disable-line no-await-in-loop
  return out;
};
