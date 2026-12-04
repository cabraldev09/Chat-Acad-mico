import { dayBounds } from "../../helpers/AppTime";
import type { QrPace } from "./QrSettings";

// ESP-021 2C, item 4: the rules of the spaced queue of each tutor's QR number, as pure functions of the clock, the settings and the counts
// (the tests run them with a simulated clock; QrQueue reads the database and calls them).

// the day (AAAA-MM-DD), the weekday (0 = Sunday) and the time (HH:MM) of a moment in the company's time zone
export const localDay = (d: Date, tz: string): string => d.toLocaleDateString("en-CA", { timeZone: tz });
export const localHm = (d: Date, tz: string): string =>
  d.toLocaleTimeString("en-GB", { timeZone: tz, hour12: false, hour: "2-digit", minute: "2-digit" }).replace(/^24/, "00");
export const weekdayOf = (day: string): number => new Date(`${day}T12:00:00Z`).getUTCDay();
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const at = (day: string, hm: string, tz: string): Date => {
  const [h, m] = hm.split(":").map(Number);
  return new Date(dayBounds(day, tz).start.getTime() + (h * 60 + m) * 60000);
};

// inside the window of the slips (the days and the hours of billets_qr_hours)
export const inWindow = (now: Date, pace: Pick<QrPace, "days" | "start" | "end">, tz: string): boolean => {
  const hm = localHm(now, tz);
  return pace.days.includes(weekdayOf(localDay(now, tz))) && hm >= pace.start && hm < pace.end;
};

// now, when inside the window; otherwise the next opening (a slip in the queue at 18:01 of a Friday goes on Monday at 9:00)
export const nextWindowStart = (now: Date, pace: Pick<QrPace, "days" | "start" | "end">, tz: string): Date => {
  const today = localDay(now, tz);
  for (let i = 0; i <= 8; i += 1) {
    const day = addDays(today, i);
    if (pace.days.includes(weekdayOf(day))) {
      const s = at(day, pace.start, tz);
      const e = at(day, pace.end, tz);
      if (now < s) return s;
      if (now < e) return now;
    }
  }
  return at(addDays(today, 1), pace.start, tz);
};
// the opening of the next valid day after today (the daily limit was reached)
export const nextDayStart = (now: Date, pace: Pick<QrPace, "days" | "start" | "end">, tz: string): Date =>
  nextWindowStart(dayBounds(addDays(localDay(now, tz), 1), tz).start, pace, tz);

// the random gap between two slips of the same number, never below the minimum (seconds; secondMs = 1000 outside the tests)
export const gapMs = (pace: Pick<QrPace, "gapMinS" | "gapMaxS">, secondMs = 1000, random: () => number = Math.random): number => {
  const r = Math.min(1, Math.max(0, random()));
  return Math.round((pace.gapMinS + r * (pace.gapMaxS - pace.gapMinS)) * secondMs);
};

// the daily limit of a number: the smaller of the setting and the warm-up of the SendGuard (20/40/80/150 by the age of the connection)
export const dailyCap = (setting: number, coldLimit: number): number => Math.max(0, Math.min(setting, coldLimit));

export type Gate = { ok: true } | { ok: false; why: "fora_do_horario" | "limite_diario" | "limite_hora"; until: Date };
// may this number send one more slip now? sentToday and sentLastHour count the slips AND the campaigns of the number (C-06c, C-06d)
export const gateOf = (
  now: Date, pace: QrPace, tz: string, counts: { sentToday: number; sentLastHour: number; oldestInHour: Date | null; coldLimit: number }, hourMs = 3600000
): Gate => {
  if (!inWindow(now, pace, tz)) return { ok: false, why: "fora_do_horario", until: nextWindowStart(now, pace, tz) };
  if (counts.sentToday >= dailyCap(pace.dailyLimit, counts.coldLimit)) return { ok: false, why: "limite_diario", until: nextDayStart(now, pace, tz) };
  if (counts.sentLastHour >= pace.hourlyLimit) {
    const until = counts.oldestInHour ? new Date(counts.oldestInHour.getTime() + hourMs) : new Date(now.getTime() + hourMs);
    return { ok: false, why: "limite_hora", until: until > now ? until : new Date(now.getTime() + 1000) };
  }
  return { ok: true };
};

// a monthly slip still in the queue after the end of its due day is not sent any more (no late message)
export const pastDeadline = (dueDate: string | null | undefined, now: Date, tz: string): boolean => !!dueDate && localDay(now, tz) > String(dueDate).slice(0, 10);

// the automatic pause by the answers SAIR/PARAR to the slips of the number in the day: 2 or more, or more than 5% of what was sent
export const optOutPause = (optOutsToday: number, sentToday: number): boolean => optOutsToday >= 2 || (sentToday > 0 && optOutsToday / sentToday > 0.05);
// 5 sends in a row without delivery, 2 hours after them (C-06b): the last 5 sends of the number older than 2 h, none delivered
export const noAckPause = (lastSends: Array<{ sentAt: Date; deliveredAt: Date | null }>, now: Date, hourMs = 3600000): boolean =>
  lastSends.length >= 5 && lastSends.slice(0, 5).every(s => !s.deliveredAt && now.getTime() - new Date(s.sentAt).getTime() >= 2 * hourMs);

// the estimate of the end of the queue of one tutor before the approval: the students ÷ the daily limit, in valid days from the first day
// of sending; late = after V−1 (the queue never speeds up to fit)
export const estimateOf = (students: number, perDay: number, firstDay: string, dueDate: string | null, pace: Pick<QrPace, "days">) => {
  const days = perDay > 0 ? Math.ceil(students / perDay) : 0;
  let day = firstDay;
  let counted = 0;
  for (let i = 0; i < 400 && counted < days; i += 1) {
    if (pace.days.includes(weekdayOf(day))) counted += 1;
    if (counted < days) day = addDays(day, 1);
  }
  // the first valid day itself when nothing remains
  while (days && !pace.days.includes(weekdayOf(day))) day = addDays(day, 1);
  const finish = days ? day : null;
  return { days, finish, late: !!(finish && dueDate && finish > addDays(String(dueDate).slice(0, 10), -1)) };
};
