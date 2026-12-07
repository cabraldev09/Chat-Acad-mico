// Os filtros novos da caixa (ESP-025, T04, atrás da chave ui_v2_caixa): canal, janela de 24 h, data da última mensagem e ordem. O servidor só
// ESTREITA a lista com eles (nunca mostra mais do que a pessoa já via); aqui ficam os nomes, o que vai no pedido e o que aparece como filtro ligado.
export const EMPTY_FILTERS = { channel: "", window24: "", period: "", lastFrom: "", lastTo: "", order: "" };

export const CHANNEL_NAMES = { whatsapp: "WhatsApp (QR)", whatsapp_cloud: "WhatsApp oficial", instagram: "Instagram", messenger: "Messenger", telegram: "Telegram", webchat: "Chat do site" };
// os canais em que existe a janela de 24 h (fora dela só vai modelo aprovado)
export const WINDOW_CHANNELS = ["whatsapp_cloud", "instagram", "messenger"];
export const WINDOW_NAMES = { open: "Aberta", closed: "Fechada" };
export const PERIODS = { today: "Hoje", "7d": "Últimos 7 dias", "30d": "Últimos 30 dias", custom: "Período" };
export const ORDER_NAMES = { oldest: "Mais antigas", waiting: "Esperando há mais tempo" };

// os canais que a empresa tem, na ordem de CHANNEL_NAMES
export const channelsOf = (whatsApps) => {
  const have = new Set((whatsApps || []).map((w) => w.channel || "whatsapp"));
  return Object.keys(CHANNEL_NAMES).filter((c) => have.has(c));
};

const shift = (day, n) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};
// as datas do período escolhido (`today` = AAAA-MM-DD no fuso da empresa); "7 dias" conta hoje e os 6 anteriores
export const datesOf = (f, today) => {
  if (f.period === "today") return { lastFrom: today };
  if (f.period === "7d") return { lastFrom: shift(today, 6) };
  if (f.period === "30d") return { lastFrom: shift(today, 29) };
  if (f.period === "custom") return { ...(f.lastFrom ? { lastFrom: f.lastFrom } : {}), ...(f.lastTo ? { lastTo: f.lastTo } : {}) };
  return {};
};

// o que vai no pedido ao servidor (só o que foi escolhido)
export const paramsOf = (f, today) => {
  const out = {};
  if (f.channel) out.channel = f.channel;
  if (f.window24) out.window24 = f.window24;
  Object.assign(out, datesOf(f, today));
  if (f.order) out.order = f.order;
  return out;
};

const br = (d) => d.split("-").reverse().join("/");
// as etiquetas dos filtros ligados, embaixo da busca (cada uma se remove sozinha)
export const summaryOf = (f) => {
  const items = [];
  if (f.channel) items.push({ key: "channel", label: `Canal: ${CHANNEL_NAMES[f.channel] || f.channel}` });
  if (f.window24) items.push({ key: "window24", label: `Janela de 24 h: ${WINDOW_NAMES[f.window24].toLowerCase()}` });
  if (f.period && (f.period !== "custom" || f.lastFrom || f.lastTo)) {
    const label = f.period === "custom" ? [f.lastFrom && `de ${br(f.lastFrom)}`, f.lastTo && `até ${br(f.lastTo)}`].filter(Boolean).join(" ") : PERIODS[f.period].toLowerCase();
    items.push({ key: "period", label: `Última mensagem: ${label}` });
  }
  if (f.order) items.push({ key: "order", label: `Ordem: ${ORDER_NAMES[f.order].toLowerCase()}` });
  return items;
};

export const clearKey = (f, key) => (key === "period" ? { ...f, period: "", lastFrom: "", lastTo: "" } : { ...f, [key]: "" });

// a mesma ordem do servidor, para a lista que já está na tela: os fixados continuam na frente
const when = (t) => new Date(t.lastMessageAt || t.updatedAt || 0).getTime();
export const orderTickets = (list, order) => {
  if (!order) return list;
  const pinned = (a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
  const waiting = (a, b) => (a.lastMessageFromMe ? 1 : 0) - (b.lastMessageFromMe ? 1 : 0);
  return [...list].sort((a, b) => pinned(a, b) || (order === "waiting" ? waiting(a, b) : 0) || when(a) - when(b) || a.id - b.id);
};

// os atalhos por situação (C2): sempre sobre "Todas"; só aparecem quando há alguém (ou quando o atalho está escolhido)
export const QUICK_NAMES = { ia: "Com IA", erro: "Com erro", agendadas: "Agendadas" };
export const quickChips = (totals, chosen) => Object.entries(QUICK_NAMES)
  .map(([key, label]) => ({ key, label, count: Number((totals || {})[key]) || 0 }))
  .filter((c) => c.count > 0 || c.key === chosen);
// quantas conversas da lista em tela há em cada canal; só os canais com conversa (ou o escolhido)
export const channelCounters = (totals, channels, chosen) => channels
  .map((key) => ({ key, label: CHANNEL_NAMES[key], count: Number((totals || {})[key]) || 0 }))
  .filter((c) => c.count > 0 || c.key === chosen);
