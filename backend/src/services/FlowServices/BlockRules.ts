// Rules of some blocks shared by the engine (runs them) and the graph (validates them), with no other dependency.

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
