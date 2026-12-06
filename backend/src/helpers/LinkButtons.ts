// LINK BUTTONS: a message with up to 3 buttons that open a page (the "web_url" buttons of the Send API of the Meta).
// Instagram and Messenger show them as a card (the generic template); every other channel gets the same text with the links written
// under it ("Inscrição: https://..."), so nothing is lost where buttons do not exist.

export interface LinkButton {
  label: string;
  url: string;
}
// a button of the system itself that answers back instead of opening a page (the "Já sigo" of a trigger that asks to follow): a postback
export interface CardButton {
  label: string;
  url?: string;
  payload?: string;
}

// the limits of the Meta: up to 3 buttons per card, the button title up to 20 characters, the card title up to 80
export const MAX_LINK_BUTTONS = 3;
export const LINK_LABEL_MAX = 20;
export const CARD_TITLE_MAX = 80;
// the card title when the text is too long to fit in it (the text goes first, as a message of its own)
export const DEFAULT_CARD_TITLE = "Toque no botão para abrir";

// only http and https addresses with a host; no spaces
export const isLinkUrl = (raw: unknown): boolean => {
  const url = String(raw || "").trim();
  if (!/^https?:\/\/[^\s/?#]+\.[^\s/?#]+([/?#]\S*)?$/i.test(url) || url.length > 2000) return false;
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch (e) {
    return false;
  }
};

// the buttons as they are kept: empty rows dropped, the label cut to the limit, at most 3; null when one is invalid
export const cleanLinkButtons = (raw: unknown): LinkButton[] | null => {
  const list = (Array.isArray(raw) ? raw : [])
    .map((b: any) => ({ label: String(b?.label || "").replace(/\s+/g, " ").trim(), url: String(b?.url || "").trim() }))
    .filter(b => b.label || b.url);
  if (list.length > MAX_LINK_BUTTONS) return null;
  if (list.some(b => !b.label || b.label.length > LINK_LABEL_MAX || !isLinkUrl(b.url))) return null;
  return list;
};

// the text a channel without buttons sends (and the one the conversation keeps): the message, then one line per link
export const linksFallbackText = (text: string, buttons: CardButton[]): string => {
  const body = String(text || "").trim();
  const lines = buttons.map(b => (b.url ? `${b.label}: ${b.url}` : `[${b.label}]`));
  return [body, lines.join("\n")].filter(Boolean).join("\n\n");
};

// The Send API messages for Instagram and Messenger: the generic template has a title of up to 80 characters. A short text is the
// card title itself; a longer one goes first as a text message and the card follows with a neutral title.
export const linkMessages = (text: string, buttons: CardButton[], cardTitle?: string): Array<Record<string, any>> => {
  const body = String(text || "").trim();
  const fits = body.length > 0 && body.length <= CARD_TITLE_MAX;
  const title = fits ? body : String(cardTitle || "").trim().slice(0, CARD_TITLE_MAX) || DEFAULT_CARD_TITLE;
  const card = {
    attachment: {
      type: "template",
      payload: {
        template_type: "generic",
        elements: [{ title, buttons: buttons.slice(0, MAX_LINK_BUTTONS).map(b => (b.url ? { type: "web_url", url: b.url, title: b.label.slice(0, LINK_LABEL_MAX) } : { type: "postback", title: b.label.slice(0, LINK_LABEL_MAX), payload: String(b.payload || b.label).slice(0, 1000) })) }]
      }
    }
  };
  return fits || !body ? [card] : [{ text: body.slice(0, 1000) }, card];
};
