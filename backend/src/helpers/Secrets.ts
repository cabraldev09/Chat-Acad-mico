const MASK = "••••";

export const isMasked = (value: unknown): boolean =>
  typeof value === "string" && value.startsWith(MASK);

// A new key pasted into a field that still shows the mask ("••••abcd" + the new key) used to look masked, and the old value was silently
// kept. The mask and the 4 characters after it are dropped, and what was pasted is the new value.
export const unmaskPasted = (value: unknown): unknown =>
  typeof value === "string" && value.startsWith(MASK) && value.length > MASK.length + 4 ? value.slice(MASK.length + 4) : value;

export const maskSecret = (value?: string | null): string | null | undefined => {
  if (!value) return value;
  return `${MASK}${value.slice(-4)}`;
};

export const SECRET_CONFIG_KEYS = [
  "accessToken",
  "appSecret",
  "botToken",
  "verifyToken",
  "refreshToken"
];

// Config JSON of a channel connection, with credentials masked for display (the sealed value is opened first, so the last 4 characters shown are the real ones)
export const maskConfig = (config?: string | null): string | null | undefined => {
  if (!config) return config;
  try {
    const parsed = JSON.parse(config);
    SECRET_CONFIG_KEYS.forEach(key => {
      if (parsed[key]) parsed[key] = maskSecret(openSecret(String(parsed[key])));
    });
    return JSON.stringify(parsed);
  } catch (e) {
    return config;
  }
};

// Merge an edited config over the stored one, keeping stored secrets when the
// client sent the masked placeholder back unchanged.
export const mergeConfig = (oldConfig: string | null | undefined, newConfig: string): string => {
  let previous: Record<string, any> = {};
  try {
    previous = oldConfig ? JSON.parse(oldConfig) : {};
  } catch (e) {
    previous = {};
  }
  const next = JSON.parse(newConfig);
  Object.keys(next).forEach(key => {
    next[key] = unmaskPasted(next[key]);
    if (isMasked(next[key]) && previous[key]) next[key] = previous[key];
  });
  // fields the client does not manage (e.g. generated webchat token)
  Object.keys(previous).forEach(key => {
    if (next[key] === undefined) next[key] = previous[key];
  });
  return sealConfig(JSON.stringify(next)) as string;
};

// ------------------------------------------------------------------ secrets kept in the database
// A password the system must read back later (the e-mail account) is stored sealed with AES-256-GCM, keyed from the
// server secret, so a copy of the database alone does not reveal it. Values written before sealing existed (plain)
// are read as they are.
import crypto from "crypto";
import authConfig from "../config/auth";

export const SEAL_PREFIX = "enc:v1:";

// THE KEYS THAT SEAL AND OPEN. SEAL_KEY (own key, in the .env) seals everything that is written from now on. The key derived from the session
// secret (JWT_SECRET, what sealed everything before SEAL_KEY existed) stays as the second key to OPEN: a value written with either opens, so
// nothing breaks while the stored values are moved to the new key (scripts/rotate-seal-key.js). Without SEAL_KEY nothing changes.
const sealKeyOf = (secret: string): Buffer => crypto.createHash("sha256").update(`seal:${secret}`).digest();
const lookupKeyOf = (secret: string): Buffer => crypto.createHash("sha256").update(`lookup:${secret}`).digest();

// the secrets in use, the one that seals first: [SEAL_KEY (when set), JWT_SECRET]. Read at each call (a short digest) so a test or a restart sees the .env.
export const sealSecrets = (): string[] => {
  const own = (process.env.SEAL_KEY || "").trim();
  return own && own !== authConfig.secret ? [own, authConfig.secret] : [authConfig.secret];
};
export const hasOwnSealKey = (): boolean => sealSecrets().length > 1;

// the same operations with a secret given by the caller (the rotation script opens with the old one and seals with the new one)
export const sealWith = (secret: string, plain: string): string => {
  if (!plain) return "";
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", sealKeyOf(secret), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${SEAL_PREFIX}${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${data.toString("base64")}`;
};

// null when the value is not a seal of this secret (another key, damaged, or not sealed)
export const openWith = (secret: string, stored: string): string | null => {
  if (!stored || !stored.startsWith(SEAL_PREFIX)) return null;
  try {
    const [iv, tag, data] = stored.slice(SEAL_PREFIX.length).split(":").map(p => Buffer.from(p, "base64"));
    const decipher = crypto.createDecipheriv("aes-256-gcm", sealKeyOf(secret), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch (e) {
    return null;
  }
};

export const sealBytesWith = (secret: string, plain: Buffer): Buffer => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", sealKeyOf(secret), iv);
  const data = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]);
};
export const openBytesWith = (secret: string, sealed: Buffer): Buffer | null => {
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", sealKeyOf(secret), sealed.subarray(0, 12));
    decipher.setAuthTag(sealed.subarray(12, 28));
    return Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]);
  } catch (e) {
    return null;
  }
};

export const sealSecret = (plain: string): string => sealWith(sealSecrets()[0], plain);

// "new": opens with the first key; "old": only with the fallback (JWT_SECRET); "none": no key opens it; "plain": not sealed
export type SealState = "new" | "old" | "none" | "plain";
export const sealStateOf = (stored: string): SealState => {
  if (!stored || !stored.startsWith(SEAL_PREFIX)) return "plain";
  const keys = sealSecrets();
  for (let i = 0; i < keys.length; i += 1) if (openWith(keys[i], stored) !== null) return i === 0 ? "new" : "old";
  return "none";
};

export const openSecret = (stored: string): string => {
  if (!stored || !stored.startsWith(SEAL_PREFIX)) return stored || "";
  for (const secret of sealSecrets()) {
    const plain = openWith(secret, stored);
    if (plain !== null) return plain;
  }
  // sealed with a key this server does not have: unreadable, the administrator types it again
  return "";
};

// A file the system keeps for the team only (a picture of an ID): the same seal, in bytes (12 bytes of iv, 16 of tag, then the data)
export const sealBytes = (plain: Buffer): Buffer => sealBytesWith(sealSecrets()[0], plain);
export const openBytes = (sealed: Buffer): Buffer => {
  for (const secret of sealSecrets()) {
    const plain = openBytesWith(secret, sealed);
    if (plain) return plain;
  }
  throw new Error("Unsupported state or unable to authenticate data");
};

// A token or secret pasted from a panel often carries spaces, line breaks, quotes or a "Bearer " in front; none of them is ever part of the
// credential, and the provider refuses it ("Cannot parse access token"). A masked or already sealed value is left alone.
// 32 letters and digits (hex) is the shape of the App Secret of a Meta app. A Meta access token starts with "EAA" and has more than 100 characters,
// so a value of this shape in the token field is the secret pasted (or filled by the browser) in the wrong place: saving it would replace a working token
export const looksLikeAppSecret = (value: unknown): boolean => typeof value === "string" && /^[0-9a-f]{32}$/i.test(value.trim());

export const cleanCredential = (value: string): string => {
  if (!value || isMasked(value) || value.startsWith(SEAL_PREFIX)) return value;
  return value.replace(/\s+/g, "").replace(/^bearer(?=[A-Za-z0-9])/i, "").replace(/^["'`]+|["'`]+$/g, "");
};

// The credentials of a channel connection are stored sealed (AES-256-GCM): a copy of the database alone does not reveal them. Values written
// before sealing existed are read as they are and sealed the next time the connection is saved.
export const sealConfig = (config?: string | null): string | undefined => {
  if (!config) return config === null ? undefined : config;
  try {
    const parsed = JSON.parse(config);
    SECRET_CONFIG_KEYS.forEach(key => {
      const value = typeof parsed[key] === "string" ? cleanCredential(parsed[key]) : parsed[key];
      if (typeof value === "string" && value && !isMasked(value) && !value.startsWith(SEAL_PREFIX)) parsed[key] = sealSecret(value);
    });
    return JSON.stringify(parsed);
  } catch (e) {
    return config;
  }
};

// the same config with every credential opened (what the channel code uses to talk to the provider)
export const openConfig = (config: Record<string, any>): Record<string, any> => {
  const out = { ...config };
  SECRET_CONFIG_KEYS.forEach(key => {
    if (typeof out[key] === "string" && out[key]) out[key] = openSecret(out[key]);
  });
  return out;
};

// A FIELD SEALED AT REST THAT IS STILL LOOKED UP (the CPF): the stored value is sealed (sealSecret), and a keyed hash of the digits, kept in a
// column of its own, finds the same CPF again (duplicates, the search by CPF) without opening anything. The hash is keyed like the seal:
// lookupHash (what is written) uses the first secret; lookupHashes (what is searched) uses every secret in use, so a row hashed before
// SEAL_KEY (the key of JWT_SECRET) is still found while the rotation script recalculates the hashes.
export const lookupHashWith = (secret: string, value?: string | null): string | null => {
  const v = String(value || "").trim();
  return v ? crypto.createHmac("sha256", lookupKeyOf(secret)).update(v).digest("hex") : null;
};
export const lookupHash = (value?: string | null): string | null => lookupHashWith(sealSecrets()[0], value);
export const lookupHashes = (value?: string | null): string[] => (String(value || "").trim() ? sealSecrets().map(s => lookupHashWith(s, value) as string) : []);
