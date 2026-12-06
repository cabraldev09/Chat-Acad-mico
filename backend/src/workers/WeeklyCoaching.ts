import User from "../models/User";
import { getSetting, setSetting } from "../helpers/AppSettings";
import { dayBounds, getAppTz, shiftDays } from "../helpers/AppTime";
import { roleOf } from "../helpers/Roles";
import { NOTE_KEYS } from "../services/ReadingServices/Kinds";
import { NO_STAGE } from "../services/ReadingServices/Coaching";
import type { ReadingCoaching } from "../services/ReadingServices/Coaching";
import { logger } from "../utils/logger";

// WEEKLY TRAINING IN THE BELL. Every Monday from 8h (company time zone) each consultant gets ONE notice with the evaluation the reading of their
// conversations of the last 7 days wrote (ReadingServices/Coaching.ts, the same numbers of "Como você atende"): the average note, the 3 points to
// improve with how to do it, and the main reasons of the losses. The management gets one notice with the ranking of the consultants it may see,
// who improved on the week before and who needs help. Nobody with no evaluated conversation gets anything. Only names of the team and counts go
// in the notice, never data of leads. Turn it off with the setting weekly_coaching_enabled = "false".

export const SEND_HOUR = 8;
export const BODY_MAX = 1000;
const IMPROVED_BY = 0.5;
const HELP_BELOW = 6;
const HELP_FOLLOWUP = 3;

const NOTE_LABEL: Record<string, string> = { tecnica: "técnica", persuasao: "persuasão", negociacao: "negociação", ortografia: "escrita", agilidade: "agilidade" };

const dec = (n: number): string => n.toFixed(1).replace(".", ",");
const clip = (s: string, n = BODY_MAX): string => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);
const br = (day: string): string => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

// the average of the notes of the person (the mean of the five notes that have a value), null with no note
export const averageNote = (c: Pick<ReadingCoaching, "notes">): number | null => {
  const values = NOTE_KEYS.map(k => c.notes[k]?.avg).filter(v => typeof v === "number") as number[];
  return values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null;
};

// how many conversations of the person had "fazer o retorno" as a point to improve
export const followupCount = (c: Pick<ReadingCoaching, "improve">): number => (c.improve.find(i => i.code === "followup") || { n: 0 }).n;

// the ISO week (2026-W49) of a civil day YYYY-MM-DD: the same week never sends twice
export const isoWeekOf = (day: string): string => {
  const [y, m, d] = day.slice(0, 10).split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const weekday = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - weekday);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((date.getTime() - yearStart) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
};

export interface Period { from: string; to: string }

// pure: the notice of one consultant (null when nothing of theirs was evaluated in the week)
export const consultantNotice = (c: ReadingCoaching, period: Period): { title: string; body: string } | null => {
  if (!c.evaluated) return null;
  const avg = averageNote(c);
  const notes = NOTE_KEYS.map(k => ({ k, avg: c.notes[k]?.avg })).filter(n => typeof n.avg === "number") as Array<{ k: string; avg: number }>;
  const lowest = notes.length > 1 ? [...notes].sort((a, b) => a.avg - b.avg)[0] : null;
  const parts: string[] = [];
  parts.push(
    `${c.evaluated} conversa${c.evaluated > 1 ? "s" : ""} avaliada${c.evaluated > 1 ? "s" : ""} de ${br(period.from)} a ${br(period.to)}.` +
      (avg !== null ? ` Nota média ${dec(avg)}${lowest ? ` (mais baixa: ${NOTE_LABEL[lowest.k] || lowest.k}, ${dec(lowest.avg)})` : ""}.` : "")
  );
  const improve = c.improve.slice(0, 3);
  if (improve.length) parts.push(`A melhorar: ${improve.map((i, idx) => `${idx + 1}) ${i.label} (${i.n}): ${i.how}`).join(" ")}`);
  const why = c.whyNot.slice(0, 3);
  if (why.length) parts.push(`Principais motivos de perda: ${why.map(w => `${w.reason} (${w.n})`).join(", ")}.`);
  // one thing to study and one column of the funnel to train (where the person lost the most leads, from the CRM)
  const focus: string[] = [];
  if (improve.length) focus.push(`Estudar: ${improve[0].label}.`);
  const where = (c.byStage?.lost || []).find(s => s.stage !== NO_STAGE);
  if (where) focus.push(`Treinar na etapa: ${where.stage}.`);
  // the focus goes first, so it never falls off when the text is cut
  if (focus.length) parts.splice(1, 0, focus.join(" "));
  return { title: "Seu treino da semana", body: clip(parts.join(" ")) };
};

export interface TeamRow { userId: number; name: string; evaluated: number; avg: number | null; prevAvg: number | null; followup: number }

export const teamRowOf = (c: ReadingCoaching, prev: ReadingCoaching | null): TeamRow => ({
  userId: c.userId,
  name: c.name,
  evaluated: c.evaluated,
  avg: averageNote(c),
  prevAvg: prev && prev.evaluated ? averageNote(prev) : null,
  followup: followupCount(c)
});

const firstName = (name: string): string => {
  const words = String(name || "").trim().split(/\s+/);
  return words.length > 1 ? `${words[0]} ${words[words.length - 1].charAt(0)}.` : words[0] || "Sem nome";
};

// pure: the notice of the management (null when nobody it sees was evaluated)
export const managerNotice = (rows: TeamRow[], period: Period): { title: string; body: string } | null => {
  const evaluated = rows.filter(r => r.evaluated > 0);
  if (!evaluated.length) return null;
  const ranked = [...evaluated].sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1) || b.evaluated - a.evaluated || a.name.localeCompare(b.name));
  const improved = evaluated
    .filter(r => r.avg !== null && r.prevAvg !== null && r.avg - r.prevAvg >= IMPROVED_BY)
    .sort((a, b) => (b.avg! - b.prevAvg!) - (a.avg! - a.prevAvg!));
  let help = evaluated.filter(r => (r.avg !== null && r.avg < HELP_BELOW) || r.followup >= HELP_FOLLOWUP);
  // nobody below the line: the lowest average of the team still gets a look (only when there is someone to compare with)
  if (!help.length && ranked.length > 1 && ranked[ranked.length - 1].avg !== null) help = [ranked[ranked.length - 1]];
  help = help.sort((a, b) => (a.avg ?? 99) - (b.avg ?? 99)).slice(0, 3);
  const why = (r: TeamRow): string => {
    const bits: string[] = [];
    if (r.avg !== null) bits.push(`nota ${dec(r.avg)}`);
    if (r.followup >= HELP_FOLLOWUP) bits.push(`sem retorno em ${r.followup} conversas`);
    return bits.join(", ");
  };
  const parts: string[] = [
    `${evaluated.length} consultor${evaluated.length > 1 ? "es" : ""} com conversas avaliadas de ${br(period.from)} a ${br(period.to)}.`,
    `Ranking: ${ranked.slice(0, 5).map((r, i) => `${i + 1}. ${firstName(r.name)} ${r.avg !== null ? dec(r.avg) : "sem nota"}`).join("; ")}${ranked.length > 5 ? ` e mais ${ranked.length - 5}` : ""}.`
  ];
  if (improved.length) parts.push(`Melhoraram: ${improved.slice(0, 3).map(r => `${firstName(r.name)} (${dec(r.prevAvg!)} para ${dec(r.avg!)})`).join(", ")}.`);
  if (help.length) parts.push(`Precisam de ajuda: ${help.map(r => `${firstName(r.name)} (${why(r)})`).join(", ")}.`);
  return { title: "Treino da equipe na semana", body: clip(parts.join(" ")) };
};

const dayOf = (date: Date): string => date.toLocaleDateString("en-CA", { timeZone: getAppTz() });

// the last 7 civil days before `today` (Monday: from the Monday before to yesterday) and the 7 before them
export const periodsBefore = (today: string): { week: Period; previous: Period } => {
  const start = dayBounds(today).start;
  const to = dayOf(shiftDays(start, -1));
  const from = dayOf(shiftDays(start, -7));
  return { week: { from, to }, previous: { from: dayOf(shiftDays(start, -14)), to: dayOf(shiftDays(start, -8)) } };
};

// sends the notices of the week of `today` (YYYY-MM-DD in the company time zone). Exported for the tests and a manual run.
export const runWeeklyCoaching = async (today: string): Promise<{ week: string; consultants: number; managers: number }> => {
  const week = isoWeekOf(today);
  const { week: period, previous } = periodsBefore(today);
  const { visibleConsultantIds } = await import("../services/AnalyticsServices/AnalyticsService");
  const { readingCoaching } = await import("../services/ReadingServices/Coaching");
  const { notify, managerIds } = await import("../services/NotificationServices/Notify");
  const ids = await visibleConsultantIds({ id: 0, profile: "admin", role: "admin" });
  if (!ids.length) return { week, consultants: 0, managers: 0 };
  const people = (await User.findAll({ where: { id: ids } as any, attributes: ["id", "name"] })).map(u => ({ id: u.id, name: u.name }));
  const now = await readingCoaching(people, dayBounds(period.from).start, dayBounds(period.to).end);
  const before = await readingCoaching(people, dayBounds(previous.from).start, dayBounds(previous.to).end);
  const prevOf = new Map(before.consultants.map(c => [c.userId, c]));

  let consultants = 0;
  for (const c of now.consultants) {
    const notice = consultantNotice(c, period);
    if (!notice) continue;
    // eslint-disable-next-line no-await-in-loop
    consultants += await notify([c.userId], { kind: "weekly_coaching", ...notice, link: "/meu-desempenho", dedupeKey: `weekly_coaching:${week}` });
  }

  // each person of the management sees only the consultants it may see (the coordination, those of its polos)
  const rowById = new Map(now.consultants.map(c => [c.userId, teamRowOf(c, prevOf.get(c.userId) || null)]));
  let managers = 0;
  const bosses = await User.findAll({ where: { id: await managerIds() } as any, attributes: ["id", "profile", "role"] });
  for (const boss of bosses) {
    // eslint-disable-next-line no-await-in-loop
    const mine = await visibleConsultantIds({ id: boss.id, profile: boss.profile, role: roleOf(boss) });
    const notice = managerNotice(mine.map(id => rowById.get(id)).filter(Boolean) as TeamRow[], period);
    if (!notice) continue;
    // eslint-disable-next-line no-await-in-loop
    managers += await notify([boss.id], { kind: "weekly_coaching", ...notice, link: "/estatisticas?aba=treinamento", dedupeKey: `weekly_coaching_team:${week}` });
  }
  return { week, consultants, managers };
};

const tick = async (): Promise<void> => {
  try {
    if ((await getSetting("weekly_coaching_enabled", "true")) === "false") return;
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: getAppTz(), year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(new Date());
    const part = (t: string) => (parts.find(p => p.type === t) || { value: "" }).value;
    if (part("weekday") !== "Mon" || Number(part("hour")) < SEND_HOUR) return;
    const today = `${part("year")}-${part("month")}-${part("day")}`;
    const week = isoWeekOf(today);
    // the week is saved before sending, so a restart (a deploy) does not send it twice; the dedupeKey also guards each person
    if ((await getSetting("weekly_coaching_last", "")) === week) return;
    await setSetting("weekly_coaching_last", week);
    const out = await runWeeklyCoaching(today);
    logger.info(`Weekly coaching ${out.week}: ${out.consultants} consultant notice(s), ${out.managers} management notice(s)`);
  } catch (err) {
    logger.warn(`Weekly coaching failed: ${err}`);
  }
};

export const startWeeklyCoaching = (): void => {
  setInterval(tick, Number(process.env.WEEKLY_COACHING_MS) || 30 * 60000);
};
