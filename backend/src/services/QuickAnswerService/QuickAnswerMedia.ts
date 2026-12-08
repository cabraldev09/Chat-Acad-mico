import fs from "fs";

import AppError from "../../errors/AppError";
import QuickAnswer from "../../models/QuickAnswer";
import { PUBLIC_DIR } from "../../config/paths";
import { extensionFromMime, insideFolder, safeStoredName } from "../../helpers/SafeFile";

// The optional file of a quick answer: an image, an audio, a video or a PDF, up to 16 MB (the limit of a file on WhatsApp). Its kind is read
// from the first bytes (the name and the type the browser gives are never trusted); its stored name takes the extension of that real kind.
export const QUICK_ANSWER_MEDIA_MAX_BYTES = 16 * 1024 * 1024;

const VIDEO_BRANDS = /^(isom|iso2|iso4|iso5|iso6|mp41|mp42|avc1|dash|mmp4|MSNV)/;
const at = (b: Buffer, from: number, to: number): string => b.subarray(from, to).toString("latin1");

const sniff = (b: Buffer): string | null => {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (at(b, 0, 4) === "GIF8") return "image/gif";
  if (at(b, 0, 4) === "RIFF" && at(b, 8, 12) === "WEBP") return "image/webp";
  if (at(b, 0, 4) === "RIFF" && at(b, 8, 12) === "WAVE") return "audio/wav";
  if (at(b, 0, 5) === "%PDF-") return "application/pdf";
  if (at(b, 0, 4) === "OggS") return "audio/ogg";
  if (at(b, 0, 3) === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return "audio/mpeg";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "video/webm";
  if (at(b, 4, 8) === "ftyp") {
    const brand = at(b, 8, 12);
    if (/^M4A/.test(brand)) return "audio/mp4";
    if (/^qt/.test(brand)) return "video/quicktime";
    if (/^3gp/.test(brand)) return "video/3gpp";
    if (VIDEO_BRANDS.test(brand)) return "video/mp4";
  }
  return null;
};

const kindOf = (mime: string): string => (mime === "application/pdf" ? "document" : mime.split("/")[0]);

export interface CheckedMedia {
  mime: string;
  kind: string;
  // the stored name (unique, extension of the real kind)
  name: string;
  // the name shown to the team
  label: string;
}

export const checkQuickAnswerMedia = (bytes: Buffer, originalName: string): CheckedMedia => {
  if (!bytes || !bytes.length) throw new AppError("ERR_QUICK_ANSWER_MEDIA_EMPTY", 400);
  if (bytes.length > QUICK_ANSWER_MEDIA_MAX_BYTES) throw new AppError("ERR_QUICK_ANSWER_MEDIA_TOO_BIG", 413);
  const mime = sniff(bytes);
  if (!mime) throw new AppError("ERR_QUICK_ANSWER_MEDIA_TYPE", 415);
  const ext = extensionFromMime(mime);
  const raw = String(originalName || "").replace(/\\/g, "/").split("/").pop() || "";
  const base = (raw.includes(".") ? raw.slice(0, raw.lastIndexOf(".")) : raw).replace(/[^\p{L}\p{N} ._()-]/gu, "_").replace(/^\.+/, "").trim().slice(0, 80) || "arquivo";
  return { mime, kind: kindOf(mime), name: safeStoredName(`${base}.${ext}`, mime), label: `${base}.${ext}` };
};

// writes the file and returns the columns of the quick answer
export const saveQuickAnswerMedia = (bytes: Buffer, originalName: string): { mediaPath: string; mediaType: string; mediaName: string } => {
  const checked = checkQuickAnswerMedia(bytes, originalName);
  fs.writeFileSync(insideFolder(PUBLIC_DIR, checked.name), bytes);
  return { mediaPath: checked.name, mediaType: checked.mime, mediaName: checked.label };
};

export const removeQuickAnswerMedia = (mediaPath?: string | null): void => {
  if (!mediaPath) return;
  try {
    fs.rmSync(insideFolder(PUBLIC_DIR, mediaPath), { force: true });
  } catch (err) {
    // a file already gone (or a name outside the folder) is nothing to remove
  }
};

// the file of a quick answer, for the team to attach in a conversation
export const readQuickAnswerMedia = (answer: QuickAnswer): { full: string; mime: string; name: string } => {
  if (!answer.mediaPath) throw new AppError("ERR_QUICK_ANSWER_MEDIA_GONE", 404);
  let full: string;
  try {
    full = insideFolder(PUBLIC_DIR, answer.mediaPath);
  } catch (err) {
    throw new AppError("ERR_QUICK_ANSWER_MEDIA_GONE", 404);
  }
  if (!fs.existsSync(full)) throw new AppError("ERR_QUICK_ANSWER_MEDIA_GONE", 404);
  return { full, mime: answer.mediaType || "application/octet-stream", name: answer.mediaName || answer.mediaPath };
};
