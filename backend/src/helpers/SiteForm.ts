// The demonstration form and the counting of the public sales page (/site), pure so they are tested alone (tests/channels/site-demo.test.ts).
// A request is NOT a lead: it is an institution that wants to know the system, kept in its own list (DemoRequests) that no routine of the
// enrollment CRM touches (cadences, SLA alerts, campaigns, the consultants' rotation). The counting keeps only numbers per day, event and
// origin: no IP, no cookie, nothing that identifies the person.
import AppError from "../errors/AppError";
import { isEmail } from "./Email";

export const DEMO_STATUSES = ["new", "contacted", "done"] as const;
export const SITE_EVENTS = ["visit", "demo_click", "demo_sent"] as const;
export type SiteEvent = typeof SITE_EVENTS[number];

const text = (v: unknown, max: number): string => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// the field hidden from people: only a robot fills it
export const isBot = (body: any): boolean => !!text(body?.website, 200);

export const cleanDemo = (b: any) => {
  const name = text(b?.name, 120);
  if (name.length < 2) throw new AppError("ERR_SITE_DEMO_NAME", 400);
  const institution = text(b?.institution, 160);
  if (institution.length < 2) throw new AppError("ERR_SITE_DEMO_INSTITUTION", 400);
  let phone = String(b?.phone ?? "").replace(/\D/g, "");
  if (phone.length === 10 || phone.length === 11) phone = `55${phone}`;
  if (phone.length < 12 || phone.length > 13) throw new AppError("ERR_SITE_DEMO_PHONE", 400);
  const email = text(b?.email, 160) || null;
  if (email && !isEmail(email)) throw new AppError("ERR_SITE_DEMO_EMAIL", 400);
  // LGPD: the person agrees with the privacy policy before sending
  if (b?.consent !== true) throw new AppError("ERR_SITE_DEMO_CONSENT", 400);
  const message = String(b?.message ?? "").trim().slice(0, 600) || null;
  return { name, institution, phone, email, message };
};

// the origin of the visit (utm_source): letters, numbers, - and _, lower case, up to 40; none = "direto"
export const cleanSource = (raw: unknown): string => String(raw ?? "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40) || "direto";

export const statsOf = (rows: Array<{ event: string; source: string; count: number | string }>) => {
  const totals = { visit: 0, demo_click: 0, demo_sent: 0, rate: 0 };
  const bySource = new Map<string, { source: string; visit: number; demo_click: number; demo_sent: number }>();
  rows.forEach(r => {
    if (!(SITE_EVENTS as readonly string[]).includes(r.event)) return;
    const ev = r.event as SiteEvent;
    const n = Number(r.count) || 0;
    totals[ev] += n;
    const s = bySource.get(r.source) || { source: r.source, visit: 0, demo_click: 0, demo_sent: 0 };
    s[ev] += n;
    bySource.set(r.source, s);
  });
  // requests over visits, in percent with one decimal
  totals.rate = totals.visit ? Math.round((totals.demo_sent / totals.visit) * 1000) / 10 : 0;
  const sources = [...bySource.values()].sort((a, b) => b.visit - a.visit || b.demo_sent - a.demo_sent || a.source.localeCompare(b.source));
  return { totals, sources };
};
