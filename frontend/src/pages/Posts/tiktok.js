// TikTok: the pure rules of the post form (tested in src/__tests__/tiktok-form.test.js). TikTok audits this screen before it lets the
// app publish in public: the person sees which account posts, chooses the privacy from the options of the account (nothing chosen
// beforehand), turns on the interactions the account allows (all off at first), declares commercial content and reads the consent text.
// The server checks the same rules again (backend/src/services/PostServices/TiktokRules.ts).

export const PRIVACY_LABELS = {
  PUBLIC_TO_EVERYONE: "Todo mundo",
  MUTUAL_FOLLOW_FRIENDS: "Amigos (quem você segue e te segue)",
  FOLLOWER_OF_CREATOR: "Seguidores",
  SELF_ONLY: "Só eu (privado)",
};
export const privacyLabel = (v) => PRIVACY_LABELS[v] || v;

export const emptyTiktokOptions = () => ({
  privacyLevel: "", allowComment: false, allowDuet: false, allowStitch: false, commercial: { on: false, yourBrand: false, branded: false }, durationSec: null,
});

// the privacy options of the account, each one with whether it can be chosen now and why not
export const privacyChoices = (creator, { audited = false, branded = false } = {}) => ((creator && creator.privacyOptions) || []).map((value) => {
  let reason = null;
  if (!audited && value !== "SELF_ONLY") reason = "Liberado depois da auditoria do app no TikTok";
  else if (branded && value === "SELF_ONLY") reason = "Conteúdo de marca não pode ser privado";
  return { value, label: privacyLabel(value), disabled: !!reason, reason };
});

// what stops the post from being scheduled, in words, or null
export const tiktokProblem = (options, creator) => {
  if (!creator) return "Aguarde os dados da conta do TikTok (ou tente de novo).";
  const o = options || emptyTiktokOptions();
  const c = o.commercial || {};
  if (!o.privacyLevel) return "Escolha quem pode ver o vídeo no TikTok.";
  if (!(creator.privacyOptions || []).includes(o.privacyLevel)) return "Esta conta do TikTok não oferece essa privacidade. Escolha outra.";
  if (c.on && !c.yourBrand && !c.branded) return "Com o conteúdo comercial ligado, marque Sua marca, Conteúdo de marca ou os dois.";
  if (c.on && c.branded && o.privacyLevel === "SELF_ONLY") return "Conteúdo de marca não pode ser privado no TikTok. Escolha outra privacidade.";
  if (!creator.audited && o.privacyLevel !== "SELF_ONLY") return "Até a auditoria do app no TikTok, os vídeos só podem sair como privados (Só eu).";
  if (o.durationSec && creator.maxDurationSec && o.durationSec > creator.maxDurationSec) {
    return `O vídeo tem ${Math.round(o.durationSec)} segundos e esta conta do TikTok aceita até ${creator.maxDurationSec} segundos.`;
  }
  return null;
};

// how TikTok will label the video
export const commercialLabel = (c) => {
  if (!c || !c.on) return null;
  if (c.branded) return "O vídeo vai aparecer com o rótulo \"Parceria paga\".";
  if (c.yourBrand) return "O vídeo vai aparecer com o rótulo \"Conteúdo promocional\".";
  return null;
};

export const MUSIC_URL = "https://www.tiktok.com/legal/page/global/music-usage-confirmation/en";
export const BRANDED_URL = "https://www.tiktok.com/legal/page/global/bc-policy/en";
// the policies the person agrees to by publishing (the branded content one only with "Conteúdo de marca")
export const consentLinks = (c) => [
  ...(c && c.on && c.branded ? [{ label: "Política de Conteúdo de Marca", href: BRANDED_URL }] : []),
  { label: "Declaração de Uso de Música", href: MUSIC_URL },
];

// the return of the TikTok login (?tiktok=ok&conta=...&faltou=... or ?tiktok=erro&motivo=...)
export const tiktokResult = (search) => {
  const q = new URLSearchParams(search || "");
  const r = q.get("tiktok");
  if (r === "ok") {
    const missing = q.get("faltou");
    const text = `Conta do TikTok conectada: ${q.get("conta") || "conta"}.`;
    return { ok: true, text: missing ? `${text} A conta não deu as permissões ${missing.split(",").join(", ")}: sem elas o sistema não publica. Use Entrar de novo e marque tudo.` : text };
  }
  if (r === "erro") return { ok: false, text: `Não foi possível conectar o TikTok: ${q.get("motivo") || "tente de novo."}` };
  return null;
};
