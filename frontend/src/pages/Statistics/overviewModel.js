// The lean overview of Estatísticas: only arranges what /analytics/team and /analytics/reading-coaching answered (no business number is
// computed here: sums of the days and the choice of a polo only pick and group what the server sent).

export const PRESETS = [
  { key: "month", label: "Este mês" },
  { key: "lastMonth", label: "Mês passado" },
  { key: "d90", label: "90 dias" },
];

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

// the two dates of a preset, from today (YYYY-MM-DD in the company time zone)
export const presetDates = (preset, today) => {
  const [y, m, d] = today.split("-").map(Number);
  if (preset === "lastMonth") {
    const first = new Date(Date.UTC(y, m - 2, 1));
    const last = new Date(Date.UTC(y, m - 1, 0));
    return { from: ymd(first), to: ymd(last) };
  }
  if (preset === "d90") return { from: ymd(new Date(Date.UTC(y, m - 1, d - 89))), to: today };
  return { from: `${today.slice(0, 8)}01`, to: today };
};

// the numbers of the team, or of one polo (the server already sums each polo with what two people share counted once)
export const totalsOf = (data, poloId) => {
  if (!data) return {};
  if (!poloId) return data.totals || {};
  return ((data.polos || []).find((p) => p.poloId === poloId) || {}).totals || {};
};
export const previousOf = (data, poloId) => {
  const prev = data && data.previous;
  if (!prev) return null;
  if (!poloId) return prev.totals || null;
  return ((prev.polos || []).find((p) => p.poloId === poloId) || {}).totals || null;
};

export const consultantsOf = (data, poloId) => ((data && data.consultants) || []).filter((b) => !poloId || (b.user.poloIds || []).includes(poloId));

// change against the period before: in percent for counts and money, in points for a rate; null when there is nothing to compare
export const deltaOf = (now, before, points) => {
  if (now === null || now === undefined || before === null || before === undefined) return null;
  const a = Number(now);
  const b = Number(before);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (points) return Math.round((a - b) * 10) / 10;
  if (b === 0) return null;
  return Math.round(((a - b) / Math.abs(b)) * 100);
};

// the Monday (YYYY-MM-DD) of the week of a day
export const mondayOf = (day) => {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return ymd(date);
};

// enrollments and fee paid per week, the days of the consultants on screen added up (money cent by cent)
export const weeklySeries = (consultants) => {
  const weeks = new Map();
  (consultants || []).forEach((b) => (b.series || []).forEach((d) => {
    const k = mondayOf(d.day);
    const w = weeks.get(k) || { week: k, enrollments: 0, feeCents: 0 };
    w.enrollments += Number(d.enrollments) || 0;
    w.feeCents += Math.round((Number(d.feePaid) || 0) * 100);
    weeks.set(k, w);
  }));
  return [...weeks.values()].sort((a, b) => (a.week < b.week ? -1 : 1))
    .map((w) => ({ week: w.week, label: `${w.week.slice(8, 10)}/${w.week.slice(5, 7)}`, enrollments: w.enrollments, feePaid: w.feeCents / 100 }));
};

// the note of the AI: the mean of the five notes the reading of the conversations gave (null when nothing was evaluated)
const NOTE_KEYS = ["tecnica", "persuasao", "negociacao", "ortografia", "agilidade"];
export const aiNoteOf = (reading) => {
  if (!reading || !reading.evaluated || !reading.notes) return null;
  const values = NOTE_KEYS.map((k) => reading.notes[k] && reading.notes[k].avg).filter((v) => typeof v === "number");
  return values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null;
};

// the ranking of the consultants: who enrolled the most first, then who brought the most fee
export const rankingOf = (consultants, readings) => {
  const notes = new Map(((readings && readings.consultants) || []).map((r) => [r.userId, aiNoteOf(r)]));
  return (consultants || []).map((b) => ({
    id: b.user.id,
    name: b.user.name,
    enrollments: Number(b.metrics.enrollments) || 0,
    conversion: b.metrics.conversion,
    feePaid: Number(b.metrics.feePaid) || 0,
    monthly: Number(b.metrics.monthlyContracted) || 0,
    estimated: Number(b.metrics.monthlyEstimated) || 0,
    firstContact: b.metrics.firstContactMinutes,
    note: notes.has(b.user.id) ? notes.get(b.user.id) : null,
  })).sort((a, b) => b.enrollments - a.enrollments || b.feePaid - a.feePaid || a.name.localeCompare(b.name, "pt-BR"));
};

// the polos side by side, the best first
export const polosOf = (data) => ((data && data.polos) || []).map((p) => ({
  id: p.poloId, name: p.name, enrollments: Number(p.totals.enrollments) || 0, feePaid: Number(p.totals.feePaid) || 0, conversion: p.totals.conversion,
})).sort((a, b) => b.enrollments - a.enrollments || b.feePaid - a.feePaid || a.name.localeCompare(b.name, "pt-BR"));
