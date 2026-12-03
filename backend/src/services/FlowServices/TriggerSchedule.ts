import { AsyncLocalStorage } from "async_hooks";

// The rules of the triggers "Data e hora" and "Campo do lead mudou" that do not touch the database (tested on their own).

// ------------------------------------------------------------------ "Data e hora"

export interface DatetimeConfig {
  mode?: "once" | "weekly";
  // once: the day (YYYY-MM-DD); weekly: the days of the week (0 = Sunday … 6 = Saturday)
  date?: string;
  weekdays?: number[];
  // the time of the day in the company's timezone (HH:MM)
  time?: string;
  stageId?: number;
  tagId?: number;
  poloId?: number;
}

// a run that the server missed (it was restarted, or busy) still happens within this time; older ones are skipped
export const DATETIME_GRACE_MS = 6 * 3600000;

const two = (n: number): string => String(n).padStart(2, "0");

// the wall clock of `date` in `tz`
const wall = (date: Date, tz: string): { y: number; mo: number; d: number; h: number; mi: number; s: number } => {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(date);
  const g = (t: string): number => Number(f.find(p => p.type === t)?.value);
  return { y: g("year"), mo: g("month"), d: g("day"), h: g("hour") % 24, mi: g("minute"), s: g("second") };
};

// "2026-12-07" at "08:30" in the timezone of the company, as an instant
export const wallToUtc = (ymd: string, hm: string, tz: string): Date => {
  const [y, mo, d] = ymd.split("-").map(Number);
  const [h, mi] = hm.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  // the offset of the zone at that moment (Brazil has no summer time now, but the arithmetic does not assume it)
  const p = wall(new Date(guess), tz);
  const offset = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - guess;
  return new Date(guess - offset);
};

export const isTime = (v: any): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ""));
export const isDate = (v: any): boolean => /^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));

// is the trigger well set? (the screen and the API say what is missing)
export const datetimeProblem = (c: DatetimeConfig): string | null => {
  if (!isTime(c.time)) return "time";
  if ((c.mode || "once") === "once" ? !isDate(c.date) : !(Array.isArray(c.weekdays) && c.weekdays.length)) return c.mode === "weekly" ? "weekdays" : "date";
  if (!c.stageId && !c.tagId) return "audience";
  return null;
};

// The latest moment the trigger should have run, up to `now`, that it did not run yet: after `since` (its last run, or its creation)
// and not older than the grace time. Null when there is nothing to run now.
export const dueSlot = (c: DatetimeConfig, now: Date, tz: string, since: Date | null, graceMs = DATETIME_GRACE_MS): Date | null => {
  if (datetimeProblem(c)) return null;
  const candidates: Date[] = [];
  if ((c.mode || "once") === "once") {
    candidates.push(wallToUtc(String(c.date), String(c.time), tz));
  } else {
    const days = new Set((c.weekdays || []).map(Number));
    const today = wall(now, tz);
    // today and the week before, in the company's calendar
    for (let back = 0; back <= 7; back += 1) {
      const day = new Date(Date.UTC(today.y, today.mo - 1, today.d - back, 12));
      if (!days.has(day.getUTCDay())) continue;
      candidates.push(wallToUtc(`${day.getUTCFullYear()}-${two(day.getUTCMonth() + 1)}-${two(day.getUTCDate())}`, String(c.time), tz));
    }
  }
  const due = candidates
    .filter(s => s.getTime() <= now.getTime() && now.getTime() - s.getTime() <= graceMs && (!since || s.getTime() > since.getTime()))
    .sort((a, b) => b.getTime() - a.getTime());
  return due[0] || null;
};

// ------------------------------------------------------------------ "Campo do lead mudou"

// the same lead is reached by the same trigger at most once in this time
export const FIELD_DEBOUNCE_MS = 24 * 3600000;
// how many "campo mudou" flows may start one another (a flow that moves the stage starts a flow that tags the lead …)
export const MAX_TRIGGER_DEPTH = 2;

const chain = new AsyncLocalStorage<number[]>();

// runs `fn` as part of the trigger `triggerId`: whatever it changes and fires inside knows it came from this trigger
export const withTrigger = <T>(triggerId: number, fn: () => Promise<T>): Promise<T> => chain.run([...(chain.getStore() || []), triggerId], fn);

// may this trigger start now? Not when the change came from a flow it started itself (a loop), nor deeper than MAX_TRIGGER_DEPTH
export const chainAllows = (triggerId: number): boolean => {
  const current = chain.getStore() || [];
  return !current.includes(triggerId) && current.length < MAX_TRIGGER_DEPTH;
};

export const debounced = (lastAt: Date | null | undefined, now: Date, windowMs = FIELD_DEBOUNCE_MS): boolean =>
  !!lastAt && now.getTime() - new Date(lastAt).getTime() < windowMs;
