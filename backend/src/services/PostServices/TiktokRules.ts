// The rules of a TikTok post that the screen shows and the server checks again (docs/PUBLICACOES.md). TikTok audits the screen of the
// app: the privacy is chosen by the person from the options of the creator, with NO default; the commercial content disclosure, when on,
// needs "Sua marca" and/or "Conteúdo de marca"; branded content cannot be private; before the audit, everything goes out SELF_ONLY.

export const PRIVACY_LEVELS = ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "FOLLOWER_OF_CREATOR", "SELF_ONLY"];

export interface TiktokOptions {
  privacyLevel: string;
  allowComment: boolean;
  allowDuet: boolean;
  allowStitch: boolean;
  commercial: { on: boolean; yourBrand: boolean; branded: boolean };
  durationSec: number | null;
}

// what the screen sends, in the shape the publisher reads (no default for the privacy: empty stays empty)
export const tiktokOptionsOf = (raw: any): TiktokOptions => {
  const o = raw && typeof raw === "object" ? raw : {};
  const c = o.commercial && typeof o.commercial === "object" ? o.commercial : {};
  const d = Number(o.durationSec);
  return {
    privacyLevel: typeof o.privacyLevel === "string" ? o.privacyLevel.slice(0, 40) : "",
    allowComment: o.allowComment === true,
    allowDuet: o.allowDuet === true,
    allowStitch: o.allowStitch === true,
    commercial: { on: c.on === true, yourBrand: c.on === true && c.yourBrand === true, branded: c.on === true && c.branded === true },
    durationSec: Number.isFinite(d) && d > 0 && d < 36000 ? Math.round(d * 10) / 10 : null
  };
};

// what is wrong (an error code with a text in pt.js), or null. `audited` false: only SELF_ONLY (undefined: not checked here)
export const tiktokOptionsProblem = (raw: any, { audited }: { audited?: boolean } = {}): string | null => {
  const o = tiktokOptionsOf(raw);
  if (!PRIVACY_LEVELS.includes(o.privacyLevel)) return "ERR_TIKTOK_PRIVACY";
  if (o.commercial.on && !o.commercial.yourBrand && !o.commercial.branded) return "ERR_TIKTOK_COMMERCIAL";
  if (o.commercial.branded && o.privacyLevel === "SELF_ONLY") return "ERR_TIKTOK_BRANDED_PRIVATE";
  if (audited === false && o.privacyLevel !== "SELF_ONLY") return "ERR_TIKTOK_PRIVATE_ONLY";
  return null;
};

// the same problems in words, for the failure of a post (the screen shows the pt.js text of the code)
export const TIKTOK_PROBLEM_TEXT: Record<string, string> = {
  ERR_TIKTOK_PRIVACY: "Escolha quem pode ver o vídeo no TikTok.",
  ERR_TIKTOK_COMMERCIAL: "Com o conteúdo comercial ligado, marque Sua marca, Conteúdo de marca ou os dois.",
  ERR_TIKTOK_BRANDED_PRIVATE: "Conteúdo de marca não pode ser privado no TikTok. Escolha outra privacidade.",
  ERR_TIKTOK_PRIVATE_ONLY: "Até a auditoria do app no TikTok, os vídeos só podem sair como privados (Só eu)."
};
