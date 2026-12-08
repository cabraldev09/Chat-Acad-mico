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
