// Publicações: the pure parts of the screen (the week, the days, the situations), tested in src/__tests__/posts-calendar.test.js

export const STATUS = {
  draft: { label: "Rascunho", color: "#6b7280" },
  scheduled: { label: "Agendado", color: "#0693e3" },
  publishing: { label: "Publicando", color: "#f59e0b" },
  published: { label: "Publicado", color: "#16a34a" },
  failed: { label: "Falhou", color: "#dc2626" },
};
export const statusOf = (s) => STATUS[s] || { label: String(s || ""), color: "#6b7280" };

export const KINDS = [
  { value: "image", label: "Imagem", hint: "Uma imagem JPG, PNG ou WEBP. O Instagram só aceita JPG: as outras são convertidas na hora de publicar.", accept: "image/jpeg,image/png,image/webp", multiple: false },
  { value: "carousel", label: "Carrossel", hint: "De 2 a 10 imagens ou vídeos, na ordem em que aparecem.", accept: "image/jpeg,image/png,image/webp,video/mp4,video/quicktime", multiple: true },
  { value: "reel", label: "Reels", hint: "Um vídeo MP4 ou MOV, de até 30 MB.", accept: "video/mp4,video/quicktime", multiple: false },
  { value: "story", label: "Story", hint: "Uma imagem ou um vídeo. Story não leva legenda nem comentário.", accept: "image/jpeg,image/png,image/webp,video/mp4,video/quicktime", multiple: false },
];
export const kindOf = (k) => KINDS.find((x) => x.value === k) || KINDS[0];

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
    const k = dayKey(d);
    if (byDay[k]) byDay[k].push(p);
  });
  Object.values(byDay).forEach((list) => list.sort((a, b) => postDate(a) - postDate(b)));
  return { byDay, undated };
};

export const timeOf = (date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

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
  return { day: dayKey(d), time: timeOf(d) };
};
export const fromLocalParts = (day, time) => {
  if (!day || !time) return null;
  const d = new Date(`${day}T${time}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

// the first words of the caption, for a chip of the calendar
export const shortCaption = (p, n = 60) => {
  const t = String(p.caption || "").replace(/\s+/g, " ").trim();
  if (!t) return kindOf(p.kind).label;
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
