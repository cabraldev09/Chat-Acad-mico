import { appTz } from "../../utils/appTime";

// Publicações: the pure parts of the screen (the week, the days, the situations), tested in src/__tests__/posts-calendar.test.js

export const STATUS = {
  draft: { label: "Rascunho", color: "var(--c-muted)" },
  scheduled: { label: "Agendado", color: "var(--c-leads)" },
  publishing: { label: "Publicando", color: "var(--c-warn)" },
  published: { label: "Publicado", color: "var(--c-won)" },
  failed: { label: "Falhou", color: "var(--c-lost)" },
};
export const statusOf = (s) => STATUS[s] || { label: String(s || ""), color: "var(--c-muted)" };

export const KINDS = [
  { value: "image", label: "Imagem", hint: "Uma imagem JPG, PNG ou WEBP. O Instagram só aceita JPG: as outras são convertidas na hora de publicar.", accept: "image/jpeg,image/png,image/webp", multiple: false },
  { value: "carousel", label: "Carrossel", hint: "De 2 a 10 imagens ou vídeos, na ordem em que aparecem.", accept: "image/jpeg,image/png,image/webp,video/mp4,video/quicktime", multiple: true },
  { value: "reel", label: "Reels", hint: "Um vídeo MP4 ou MOV, de até 30 MB.", accept: "video/mp4,video/quicktime", multiple: false },
  { value: "story", label: "Story", hint: "Uma imagem ou um vídeo. Story não leva legenda nem comentário.", accept: "image/jpeg,image/png,image/webp,video/mp4,video/quicktime", multiple: false },
];
// the Facebook Page: a text (with or without a link), 1 to 10 photos in one post, or a video
export const PAGE_KINDS = [
  { value: "text", label: "Texto", hint: "Só o texto, com ou sem link. O link vira uma prévia no post.", accept: "", multiple: false, max: 0 },
  { value: "image", label: "Fotos", hint: "De 1 a 10 imagens JPG, PNG ou WEBP, num post só.", accept: "image/jpeg,image/png,image/webp", multiple: true },
  { value: "video", label: "Vídeo", hint: "Um vídeo MP4 ou MOV, de até 30 MB. O Facebook processa o vídeo antes de mostrar.", accept: "video/mp4,video/quicktime", multiple: false },
];
// TikTok: one video, published by the account connected in Publicações > Contas
export const TIKTOK_KINDS = [
  { value: "video", label: "Vídeo", hint: "Um vídeo MP4 ou MOV. A duração máxima depende da conta (aparece abaixo). Depois de enviado, o TikTok pode levar alguns minutos para mostrar o vídeo.", accept: "video/mp4,video/quicktime", multiple: false },
];
export const NETWORKS = [
  { value: "instagram", label: "Instagram", short: "Instagram", account: "Conta do Instagram", none: "Nenhuma conta do Instagram disponível. A administração conecta em Conexões.", open: "Abrir no Instagram", comments: true },
  { value: "facebook", label: "Página do Facebook", short: "Facebook", account: "Página do Facebook", none: "Nenhuma Página do Facebook disponível. A administração conecta em Conexões > Conectar Página do Facebook.", open: "Abrir no Facebook", comments: true },
  { value: "tiktok", label: "TikTok", short: "TikTok", account: "Conta do TikTok", none: "Nenhuma conta do TikTok disponível. Conecte em Contas, no alto desta tela.", open: "Abrir no TikTok", comments: false, firstComment: false, ownAccounts: true },
];
export const networkOf = (n) => NETWORKS.find((x) => x.value === n) || NETWORKS[0];
const KINDS_OF = { instagram: KINDS, facebook: PAGE_KINDS, tiktok: TIKTOK_KINDS };
export const kindsOf = (network) => KINDS_OF[network] || KINDS;
export const kindOf = (k, network = "instagram") => kindsOf(network).find((x) => x.value === k) || KINDS.concat(PAGE_KINDS).find((x) => x.value === k) || kindsOf(network)[0];
// how many files a kind takes
export const maxFiles = (kind) => (kind.max !== undefined ? kind.max : kind.multiple ? 10 : 1);

const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

// Monday 00:00 of the week of the date (local time)
export const weekStartOf = (date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const back = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - back);
  return d;
};
export const addDays = (date, n) => {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
};
export const weekDays = (start) => Array.from({ length: 7 }, (_, i) => addDays(start, i));
const pad = (n) => String(n).padStart(2, "0");
export const dayKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const weekdayLabel = (date) => WEEKDAYS[(date.getDay() + 6) % 7];

// "9 a 15 de março de 2027", "28 de fevereiro a 6 de março de 2027"
export const weekLabel = (start) => {
  const end = addDays(start, 6);
  const sameMonth = start.getMonth() === end.getMonth();
  const left = sameMonth ? `${start.getDate()}` : `${start.getDate()} de ${MONTHS[start.getMonth()]}${start.getFullYear() !== end.getFullYear() ? ` de ${start.getFullYear()}` : ""}`;
  return `${left} a ${end.getDate()} de ${MONTHS[end.getMonth()]} de ${end.getFullYear()}`;
};

// the month of a date: the grid starts on the Monday on or before the 1st and ends on the Sunday on or after the last day (whole weeks)
export const monthStartOf = (date) => new Date(date.getFullYear(), date.getMonth(), 1);
export const addMonths = (date, n) => new Date(date.getFullYear(), date.getMonth() + n, 1);
export const monthGrid = (date) => {
  const first = monthStartOf(date);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  const start = weekStartOf(first);
  const days = [];
  for (let d = start; d <= last || days.length % 7; d = addDays(d, 1)) days.push(d);
  return { start, end: addDays(days[days.length - 1], 1), days };
};
// "março de 2027"
export const monthLabel = (date) => `${MONTHS[date.getMonth()]} de ${date.getFullYear()}`;

// the moment a post sits on: when it went out, or when it is scheduled for (a draft may have none)
export const postDate = (p) => {
  const raw = p.publishedAt || p.scheduledAt;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
};

// the posts of each day of the week, in time order, and the ones without a date
export const groupByDay = (posts, days) => {
  const byDay = Object.fromEntries(days.map((d) => [dayKey(d), []]));
  const undated = [];
  (posts || []).forEach((p) => {
    const d = postDate(p);
    if (!d) { undated.push(p); return; }
    const k = zoneDayKey(d);
    if (byDay[k]) byDay[k].push(p);
  });
  Object.values(byDay).forEach((list) => list.sort((a, b) => postDate(a) - postDate(b)));
  return { byDay, undated };
};

// The days of the grid are calendar dates; the time of a post is in the time zone of the company (Configurações › Empresa), not the one of the
// browser, so a person in another state schedules and reads the same hour the company sees.
const zoneFields = (date, tz = appTz()) => {
  const f = {};
  new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .formatToParts(date).forEach((x) => { if (x.type !== "literal") f[x.type] = Number(x.value); });
  return f;
};
export const zoneDayKey = (date) => { const f = zoneFields(date); return `${f.year}-${pad(f.month)}-${pad(f.day)}`; };
export const timeOf = (date) => { const f = zoneFields(date); return `${pad(f.hour)}:${pad(f.minute)}`; };
// today in the zone of the company, as a calendar date at local midnight (what weekStartOf and dayKey read)
export const zoneToday = (now = new Date()) => { const f = zoneFields(now); return new Date(f.year, f.month - 1, f.day); };
// the instant of a wall-clock time of the company's zone (two passes settle the daylight-saving offset)
export const zoneInstant = (day, time) => {
  const [y, m, d] = String(day).split("-").map(Number);
  const [h, mi] = String(time).split(":").map(Number);
  if ([y, m, d, h, mi].some((n) => !Number.isFinite(n))) return null;
  const wall = Date.UTC(y, m - 1, d, h, mi);
  let guess = wall;
  for (let i = 0; i < 2; i += 1) {
    const f = zoneFields(new Date(guess));
    guess += wall - Date.UTC(f.year, f.month - 1, f.day, f.hour, f.minute);
  }
  return new Date(guess);
};

// the state of the screen: loading, the load failed, nothing in the week, or the posts
export const pageState = ({ loading, error, posts }) => {
  if (error) return "error";
  if (loading || !posts) return "loading";
  return posts.length ? "ready" : "empty";
};

// the date and the time fields of the editor, in local time, and back
export const toLocalParts = (iso) => {
  if (!iso) return { day: "", time: "" };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { day: "", time: "" };
  return { day: zoneDayKey(d), time: timeOf(d) };
};
export const fromLocalParts = (day, time) => {
  if (!day || !time) return null;
  const d = zoneInstant(day, time);
  return !d || Number.isNaN(d.getTime()) ? null : d.toISOString();
};

// the first words of the caption, for a chip of the calendar
export const shortCaption = (p, n = 60) => {
  const t = String(p.caption || "").replace(/\s+/g, " ").trim();
  if (!t) return kindOf(p.kind, p.network).label;
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
