// Rules of some blocks shared by the engine (runs them) and the graph (validates them), with no other dependency.
import { wallToUtc } from "./TriggerSchedule";

// a file of the block "Mensagem": the name of the file kept by the upload (public folder), its name for the person and its kind
export interface FlowMedia {
  url: string;
  name?: string;
  kind: "image" | "audio" | "video" | "file";
}
export const MEDIA_KINDS = ["image", "audio", "video", "file"];

// the block "Espera": stored in seconds (the old blocks have `minutes`); from 5 seconds to 30 days
export const DELAY_MIN_SECONDS = 5;
export const DELAY_MAX_SECONDS = 30 * 24 * 3600;
export const rawDelaySeconds = (d: any): number => {
  const seconds = Number(d?.seconds);
  if (Number.isFinite(seconds) && seconds > 0) return seconds;
  const minutes = Number(d?.minutes);
  return Number.isFinite(minutes) && minutes > 0 ? minutes * 60 : 0;
};
export const delaySeconds = (d: any): number => Math.min(DELAY_MAX_SECONDS, Math.max(DELAY_MIN_SECONDS, Math.round(rawDelaySeconds(d)) || DELAY_MIN_SECONDS));

// a file of the block "Mensagem" only when it is a plain name of the public folder and a known kind
export const mediaOf = (raw: any): FlowMedia | null => {
  if (!raw || typeof raw !== "object") return null;
  const url = String(raw.url || "");
  if (!url || url !== url.replace(/[\\/\x00]/g, "") || url.startsWith(".") || url.length > 200 || !MEDIA_KINDS.includes(raw.kind)) return null;
  return { url, name: String(raw.name || "").slice(0, 120), kind: raw.kind };
};

// the block "Mensagem" may also take its file from an address (with variables): https only, of the kind chosen
export const REMOTE_MEDIA_MAX: Record<string, number> = { image: 5 * 1024 * 1024, audio: 16 * 1024 * 1024, video: 16 * 1024 * 1024, file: 30 * 1024 * 1024 };
// what is wrong with the address as typed in the block (the variables are filled only when it is sent)
export const mediaUrlProblem = (raw: string, kind: string): string | null => {
  if (!MEDIA_KINDS.includes(kind)) return "escolha o tipo do anexo.";
  const url = String(raw || "").trim();
  if (!/^https:\/\/[^/{}\s?#@]+([/?#]|$)/i.test(url)) return "o endereço do anexo precisa começar com https://, com as variáveis só depois do domínio.";
  return null;
};


// the block "Espera" may resume only inside a time window of the company's day ("09:00" to "11:00"): a resume outside it goes to the next
// window, at a random point inside it, so many people that waited the same time are not all written to in the same minute
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const validWindow = (w: any): { from: string; to: string } | null =>
  w && HM.test(String(w.from || "")) && HM.test(String(w.to || "")) && String(w.from) < String(w.to) ? { from: String(w.from), to: String(w.to) } : null;
const ymdIn = (date: Date, tz: string): string => date.toLocaleDateString("en-CA", { timeZone: tz });
export const windowResumeAt = (at: Date, raw: any, tz: string, rand: () => number = Math.random): Date => {
  const w = validWindow(raw);
  if (!w) return at;
  const day = ymdIn(at, tz);
  const start: Date = wallToUtc(day, w.from, tz);
  const end: Date = wallToUtc(day, w.to, tz);
  if (at >= start && at < end) return at;
  const spread = (s: Date, e: Date) => new Date(s.getTime() + Math.floor(rand() * Math.max(0, e.getTime() - s.getTime())));
  if (at < start) return spread(start, end);
  const next = new Date(`${day}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const nextDay = next.toISOString().slice(0, 10);
  return spread(wallToUtc(nextDay, w.from, tz), wallToUtc(nextDay, w.to, tz));
};

// the block "Repetir para cada item": a list kept in a variable (a JSON list, or text separated by commas, semicolons or lines), 50 items at most
export const LOOP_MAX = 50;
export const listItems = (raw: any): string[] => {
  let list: any[] = [];
  if (Array.isArray(raw)) list = raw;
  else {
    const text = String(raw ?? "").trim();
    if (text.startsWith("[")) {
      try {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) list = parsed;
      } catch (e) {
        list = [];
      }
    }
    if (!list.length) list = text.split(/[\n;,]/);
  }
  return list
    .map(v => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v)).trim().slice(0, 200))
    .filter(Boolean)
    .slice(0, LOOP_MAX);
};

// the task of the block "Ação no CRM": a known type and priority, for the responsible person of the lead, one chosen person, or nobody
export const TASK_TYPES = ["ligar", "whatsapp", "email", "visita", "proposta", "documentos", "matricula", "outro"];
export const TASK_PRIORITIES = ["high", "normal", "low"];
export const TASK_ASSIGNEES = ["owner", "user", "none"];
export const taskOptions = (d: any): { type: string; priority: string; assignee: string; userId: number | null } => {
  const assignee = TASK_ASSIGNEES.includes(d?.assignee) ? String(d.assignee) : "owner";
  return {
    type: TASK_TYPES.includes(d?.taskType) ? String(d.taskType) : "outro",
    priority: TASK_PRIORITIES.includes(d?.priority) ? String(d.priority) : "normal",
    assignee,
    userId: assignee === "user" && Number(d?.userId) > 0 ? Number(d.userId) : null
  };
};

// a custom field of the lead inside a flow: the variable "cf_<code>" (the code of the field in Configurações do CRM)
export const CUSTOM_PREFIX = "cf_";
export const customCode = (key: string): string | null => (String(key || "").startsWith(CUSTOM_PREFIX) ? String(key).slice(CUSTOM_PREFIX.length) || null : null);

// the block "Espera" also waits "until a date and time" (mode "until": date YYYY-MM-DD and time HH:MM, in the company's timezone)
export const isUntilDelay = (d: any): boolean => d?.mode === "until";
export const untilProblem = (d: any): "date" | "time" | null => {
  const date = String(d?.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(`${date}T12:00:00Z`).getTime())) return "date";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(d?.time || ""))) return "time";
  return null;
};
// when the flow goes on; null = at once (a date that already passed, or a date that is not valid)
export const delayResumeAt = (d: any, now: Date, tz: string): Date | null => {
  if (!isUntilDelay(d)) return new Date(now.getTime() + delaySeconds(d) * 1000);
  if (untilProblem(d)) return null;
  const at = wallToUtc(String(d.date), String(d.time), tz);
  return at.getTime() > now.getTime() ? at : null;
};
