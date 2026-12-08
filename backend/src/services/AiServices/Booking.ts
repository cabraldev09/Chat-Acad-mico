import { BusinessConfig, standardWeek } from "../../helpers/BusinessTime";

// A call, a visit or a demonstration (B2B prospecting) the agent books for the lead: the day and the hour the person said, read in the company timezone and inside the working
// hours of the settings (Configurações → Horário e atendimento; without them turned on, the standard week). Nothing here writes: the tool
// (Tools.ts, agendar_horario) stores the task and only then the agent may confirm.

export const BOOKING_KINDS: Record<string, { label: string; title: string; type: string }> = {
  ligacao: { label: "ligação", title: "Ligação marcada pelo agente de IA", type: "ligar" },
  visita: { label: "visita ao polo", title: "Visita ao polo marcada pelo agente de IA", type: "visita" },
  // the presentation of the product to a company (Prospecção B2B): a task of the kind "outro" for the seller who owns the lead
  demonstracao: { label: "demonstração", title: "Demonstração marcada pelo agente de IA", type: "outro" }
};

const MIN_AHEAD_MS = 30 * 60000;
const MAX_AHEAD_DAYS = 30;
const DAY_NAMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

const toMin = (hhmm: string): number => {
  const [h, m] = String(hhmm).split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};
const hhmmOf = (minutes: number): string => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

// the offset of the timezone at that instant, in minutes (Intl gives the wall clock; the difference to UTC is the offset)
const offsetMin = (at: Date, tz: string): number => {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(at);
  const get = (t: string) => Number(parts.find(p => p.type === t)?.value || 0);
  return (Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute")) - Math.floor(at.getTime() / 60000) * 60000) / 60000;
};
// the wall clock "AAAA-MM-DD HH:MM" in the timezone, as an instant
const zoned = (ymd: string, minutes: number, tz: string): Date => {
  const [y, m, d] = ymd.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, Math.floor(minutes / 60), minutes % 60);
  const first = guess - offsetMin(new Date(guess), tz) * 60000;
  // a second pass settles a change of offset between the guess and the result (summer time in other timezones)
  return new Date(guess - offsetMin(new Date(first), tz) * 60000);
};
const weekdayOf = (at: Date, tz: string): number =>
  ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(at));

const weekOf = (config: BusinessConfig | null) => (config && config.enabled ? config.days : standardWeek());

// "segunda a quinta, 08:00 às 18:00; sexta, 08:00 às 17:00": what the agent offers when the hour asked is outside
export const hoursText = (config: BusinessConfig | null): string => {
  const days = weekOf(config);
  const groups: Array<{ from: number; to: number; text: string }> = [];
  for (let d = 1; d <= 7; d += 1) {
    const day = d % 7;
    const text = (days[String(day)] || []).map(i => `${i.start} às ${i.end}`).join(" e ");
    if (!text) continue;
    const last = groups[groups.length - 1];
    if (last && last.text === text && last.to === d - 1) last.to = d;
    else groups.push({ from: d, to: d, text });
  }
  if (!groups.length) return "sem horário de atendimento cadastrado";
  const name = (d: number) => DAY_NAMES[d % 7];
  return groups.map(g => `${g.from === g.to ? name(g.from) : g.to === g.from + 1 ? `${name(g.from)} e ${name(g.to)}` : `${name(g.from)} a ${name(g.to)}`}, ${g.text}`).join("; ");
};

export type BookingPlan =
  | { ok: true; at: Date; ymd: string; hhmm: string; quando: string }
  | { ok: false; erro: string; horario_atendimento?: string };

export const planBooking = (input: { dia?: any; hora?: any }, config: BusinessConfig | null, now: Date, tz: string): BookingPlan => {
  const ymd = String(input?.dia || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!ymd) return { ok: false, erro: "Informe o dia no formato AAAA-MM-DD (use a data de hoje do contexto para converter \"amanhã\" ou \"terça\")." };
  const day = `${ymd[1]}-${ymd[2]}-${ymd[3]}`;
  if (new Date(`${day}T12:00:00Z`).toISOString().slice(0, 10) !== day) return { ok: false, erro: "Esse dia não existe no calendário: confirme o dia com a pessoa." };
  const hour = String(input?.hora || "").trim().toLowerCase().match(/^(\d{1,2})(?:[:h](\d{2})?)?$/);
  if (!hour || Number(hour[1]) > 23 || Number(hour[2] || 0) > 59) {
    return { ok: false, erro: "Preciso de um horário exato (por exemplo 14:00). Pergunte à pessoa qual horário fica melhor, uma pergunta só.", horario_atendimento: hoursText(config) };
  }
  const minutes = Number(hour[1]) * 60 + Number(hour[2] || 0);
  const at = zoned(day, minutes, tz);
  if (at.getTime() < now.getTime() + MIN_AHEAD_MS) return { ok: false, erro: "Esse horário já passou ou está muito perto: peça outro dia ou horário." };
  if (at.getTime() > now.getTime() + MAX_AHEAD_DAYS * 86400000) return { ok: false, erro: `Só marco horários nos próximos ${MAX_AHEAD_DAYS} dias: peça um dia mais perto.` };
  const intervals = weekOf(config)[String(weekdayOf(at, tz))] || [];
  if (!intervals.some(i => minutes >= toMin(i.start) && minutes < toMin(i.end))) {
    return { ok: false, erro: "Esse dia e horário estão fora do horário de atendimento da equipe. Ofereça um horário dentro dele.", horario_atendimento: hoursText(config) };
  }
  const weekday = new Intl.DateTimeFormat("pt-BR", { timeZone: tz, weekday: "long" }).format(at);
  return { ok: true, at, ymd: day, hhmm: hhmmOf(minutes), quando: `${weekday}, ${ymd[3]}/${ymd[2]}, às ${hhmmOf(minutes)}` };
};
