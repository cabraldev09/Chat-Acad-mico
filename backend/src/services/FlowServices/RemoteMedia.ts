import fs from "fs";
import path from "path";

import { PUBLIC_DIR } from "../../config/paths";
import { isUrlSafe, safeRequest } from "../../helpers/SafeUrl";
import { safeStoredName } from "../../helpers/SafeFile";
import { REMOTE_MEDIA_MAX, mediaUrlProblem } from "./BlockRules";

// The block "Mensagem" with the file at an address (a boleto, a certificate made by another system): https only, never a private or internal
// address (the same guard as the block "API", checked again when connecting), no redirects, and the size and the type of the kind chosen.

export { mediaUrlProblem };

const TYPES: Record<string, RegExp> = {
  image: /^image\/(jpeg|png|webp)$/,
  audio: /^audio\/(mpeg|ogg|opus|mp4|aac|x-m4a|wav|x-wav|amr)$/,
  video: /^video\/(mp4|3gpp|quicktime|webm)$/,
  file: /^(application\/(pdf|msword|vnd\.openxmlformats-officedocument\.[\w.]+|vnd\.ms-excel)|text\/(plain|csv))$/
};
const EXT: Record<string, string> = {
  "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "audio/mpeg": ".mp3", "audio/ogg": ".ogg", "audio/opus": ".opus", "audio/mp4": ".m4a",
  "audio/aac": ".aac", "audio/x-m4a": ".m4a", "audio/wav": ".wav", "audio/x-wav": ".wav", "audio/amr": ".amr", "video/mp4": ".mp4", "video/3gpp": ".3gp",
  "video/quicktime": ".mov", "video/webm": ".webm", "application/pdf": ".pdf", "application/msword": ".doc", "application/vnd.ms-excel": ".xls",
  "text/plain": ".txt", "text/csv": ".csv"
};

export const typeAllowed = (kind: string, contentType: string): boolean => !!TYPES[kind] && TYPES[kind].test(String(contentType || "").split(";")[0].trim().toLowerCase());

// downloads the file into the public folder; returns its stored name, its name for the person and its type, or throws a short reason
export const fetchRemoteMedia = async (url: string, kind: string): Promise<{ stored: string; name: string; mimetype: string }> => {
  const problem = mediaUrlProblem(url, kind);
  if (problem) throw new Error("endereço inválido");
  if (!(await isUrlSafe(url))) throw new Error("endereço não permitido");
  const max = REMOTE_MEDIA_MAX[kind];
  const res = await safeRequest({ url, method: "GET", responseType: "arraybuffer", timeout: 15000, maxContentLength: max, maxBodyLength: max, validateStatus: () => true });
  if (res.status < 200 || res.status >= 300) throw new Error(`o endereço respondeu ${res.status}`);
  const mimetype = String(res.headers?.["content-type"] || "").split(";")[0].trim().toLowerCase();
  if (!typeAllowed(kind, mimetype)) throw new Error("o tipo do arquivo não é o escolhido no bloco");
  const data = Buffer.from(res.data);
  if (!data.length || data.length > max) throw new Error("arquivo vazio ou grande demais");
  const base = decodeURIComponent(new URL(url).pathname.split("/").pop() || "anexo").replace(/\.[^.]*$/, "").slice(0, 80) || "anexo";
  const ext = mimetype.includes("openxmlformats") ? (mimetype.includes("sheet") ? ".xlsx" : ".docx") : EXT[mimetype] || "";
  const name = `${base}${ext}`;
  const stored = safeStoredName(name, mimetype);
  fs.writeFileSync(path.join(PUBLIC_DIR, stored), data);
  return { stored, name, mimetype };
};
