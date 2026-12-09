import { QueryTypes } from "sequelize";

import { BusinessConfig, standardWeek } from "../../helpers/BusinessTime";
import { getAppTz } from "../../helpers/AppTime";

// Onda 4, item 4: when the leads answer. A grid weekday x hour (company timezone) of the messages the leads wrote in the last 90 days
// (only people of the CRM, never a group, the team or a personal contact). For one lead: its own grid when it wrote 5 or more times;
// else the grid of the course; else the one of every lead. The window is the two consecutive hours with the most answers; the days are
// the ones clearly above the others (or "any day").

export type Grid = number[][];
export interface Window { days: number[]; from: number; to: number; total: number }
export interface BestTime { source: "lead" | "course" | "general" | "none"; window: Window | null; text: string | null }

export const MIN_LEAD = 5;
export const MIN_GROUP = 30;
const DAY_NAMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

export const emptyGrid = (): Grid => Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
export const totalOf = (grid: Grid): number => grid.reduce((s, row) => s + row.reduce((a, b) => a + b, 0), 0);

// the best two consecutive hours, starting at an hour with answers (only among `allowed` when given; an hour with none closes the window), and the days clearly above the others
export const bestWindow = (grid: Grid, allowed?: Set<number> | null): Window | null => {
  const total = totalOf(grid);
  if (!total) return null;
  const hours = Array.from({ length: 24 }, (_, h) => grid.reduce((s, row) => s + (row[h] || 0), 0));
  const ok = (h: number) => !allowed || allowed.has(h);
  let best = -1;
  let from = -1;
  for (let h = 0; h < 24; h += 1) {
    if (!ok(h) || !hours[h]) continue;
    const sum = hours[h] + (h + 1 < 24 && ok(h + 1) ? hours[h + 1] : 0);
    if (sum > best) { best = sum; from = h; }
  }
  if (from < 0) return null;
  const to = from + 1 < 24 && ok(from + 1) && hours[from + 1] > 0 ? from + 2 : from + 1;
  const perDay = grid.map(row => row.reduce((a, b) => a + b, 0));
  const top = Math.max(...perDay);
  // the days with at least 60% of the busiest one, up to three; five or more such days read as "any day"
  const strong = perDay.map((n, d) => ({ n, d })).filter(x => x.n > 0 && x.n >= top * 0.6).sort((a, b) => b.n - a.n);
  const days = strong.length >= 5 ? [] : strong.slice(0, 3).map(x => x.d).sort((a, b) => a - b);
  return { days, from, to, total };
};

const joinPt = (list: string[]): string => (list.length <= 1 ? list.join("") : `${list.slice(0, -1).join(", ")} e ${list[list.length - 1]}`);

// "terça e quinta, das 19h às 21h" / "qualquer dia, das 9h às 11h"
export const windowText = (w: Window): string =>
  `${w.days.length ? joinPt(w.days.map(d => DAY_NAMES[d])) : "qualquer dia"}, das ${w.from}h às ${w.to}h`;

// the hours that are business hours on some day (the pilot only writes inside them); the standard week when the company set none
export const businessOf = (config: BusinessConfig | null): BusinessConfig =>
  config && config.enabled ? config : { enabled: true, days: standardWeek() };

export const businessHours = (config: BusinessConfig): Set<number> => {
  const out = new Set<number>();
  Object.values(config.days).forEach(list => list.forEach(({ start, end }) => {
    const a = Number(start.slice(0, 2));
    const b = Number(end.slice(0, 2)) + (Number(end.slice(3)) > 0 ? 1 : 0);
    for (let h = a; h < b; h += 1) out.add(h);
  }));
  return out;
};

const localParts = (date: Date, tz: string): { ymd: string; dow: number; hour: number } => {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(date);
  const v = (t: string) => p.find(x => x.type === t)?.value || "";
  return { ymd: `${v("year")}-${v("month")}-${v("day")}`, dow: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(v("weekday")), hour: Number(v("hour")) };
};

export const hourOf = (date: Date, tz = getAppTz()): { dow: number; hour: number } => {
  const { dow, hour } = localParts(date, tz);
  return { dow, hour };
};

// the same moment `n` business days later (a business day = a day with business hours); weekends and days off do not count
export const addBusinessDays = (date: Date, n: number, config: BusinessConfig, tz = getAppTz()): Date => {
  const open = (d: Date) => (config.days[String(localParts(d, tz).dow)] || []).length > 0;
  let out = new Date(date.getTime());
  let left = Math.max(0, Math.floor(n));
  let guard = 0;
  while (left > 0 && guard < 400) {
    out = new Date(out.getTime() + 86400000);
    if (open(out)) left -= 1;
    guard += 1;
  }
  return out;
};

// ------------------------------------------------------------------------------------------------ database

const gridSql = (filter: string): string => `
  SELECT CAST(EXTRACT(DOW FROM (m."createdAt" AT TIME ZONE :tz)) AS INTEGER) AS dow,
         CAST(EXTRACT(HOUR FROM (m."createdAt" AT TIME ZONE :tz)) AS INTEGER) AS hour, COUNT(*) AS n
    FROM "Messages" m
    JOIN "Tickets" t ON t.id = m."ticketId" AND t."isGroup" = false
    JOIN "Contacts" c ON c.id = t."contactId" AND c."isStaff" IS NOT TRUE AND c."isPersonal" IS NOT TRUE
   WHERE m."fromMe" = false AND m."isDeleted" = false AND m."createdAt" > now() - interval '90 days'
     AND ${filter}
   GROUP BY 1, 2`;

const runGrid = async (filter: string, replacements: Record<string, any>): Promise<Grid> => {
  const sequelize = (await import("../../database")).default;
  const rows = (await sequelize.query(gridSql(filter), { replacements: { ...replacements, tz: getAppTz() }, type: QueryTypes.SELECT })) as Array<{ dow: any; hour: any; n: any }>;
  const grid = emptyGrid();
  rows.forEach(r => { const d = Number(r.dow); const h = Number(r.hour); if (grid[d] && h >= 0 && h < 24) grid[d][h] = Number(r.n) || 0; });
  return grid;
};

export const leadGrid = (contactId: number): Promise<Grid> => runGrid(`t."contactId" = :contactId`, { contactId });

export const courseGrid = async (courseId: number): Promise<Grid> => {
  const { remember } = await import("../../helpers/TtlCache");
  return remember(`reply-hours:course:${courseId}`, 3600000, () =>
    runGrid(`EXISTS (SELECT 1 FROM "Leads" l WHERE l."contactId" = t."contactId" AND l."courseId" = :courseId)`, { courseId }));
};

export const generalGrid = async (): Promise<Grid> => {
  const { remember } = await import("../../helpers/TtlCache");
  return remember("reply-hours:general", 3600000, () => runGrid(`EXISTS (SELECT 1 FROM "Leads" l WHERE l."contactId" = t."contactId")`, {}));
};

// the grid that speaks for this lead, and from where it came
export const gridForLead = async (lead: { contactId: number | null; courseId: number | null }): Promise<{ source: BestTime["source"]; grid: Grid | null }> => {
  if (lead.contactId) {
    const own = await leadGrid(lead.contactId);
    if (totalOf(own) >= MIN_LEAD) return { source: "lead", grid: own };
  }
  if (lead.courseId) {
    const course = await courseGrid(lead.courseId);
    if (totalOf(course) >= MIN_GROUP) return { source: "course", grid: course };
  }
  const general = await generalGrid();
  if (totalOf(general) >= MIN_GROUP) return { source: "general", grid: general };
  return { source: "none", grid: null };
};

export const bestTimeOf = async (lead: { contactId: number | null; courseId: number | null }): Promise<BestTime> => {
  const { source, grid } = await gridForLead(lead);
  const window = grid ? bestWindow(grid) : null;
  return { source: window ? source : "none", window, text: window ? windowText(window) : null };
};
