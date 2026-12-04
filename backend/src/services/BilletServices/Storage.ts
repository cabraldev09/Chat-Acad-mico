import fs from "fs";
import path from "path";
import { createHash } from "crypto";

import { PUBLIC_DIR } from "../../config/paths";

// The PDFs of the slips live OUTSIDE the public folder (nothing serves them by itself): <private>/boletos/<poloId>/<AAAA-MM>/<billetId>.pdf,
// a name with no RGM and no name. In production UPLOAD_DIR is /data/public, so they go to /data/private/boletos. Only the API of the area
// "Boletos" reads them, after the permission check (services/BilletServices/Access).
export const BILLETS_DIR = process.env.BILLETS_DIR || path.join(path.dirname(path.resolve(PUBLIC_DIR)), "private", "boletos");

export const sha256 = (b: Buffer): string => createHash("sha256").update(b).digest("hex");
export const relPathOf = (poloId: number, month: string, billetId: number): string => path.join(String(Number(poloId)), month.replace(/[^0-9-]/g, ""), `${Number(billetId)}.pdf`);
// the full path, never outside the folder of the slips
export const fullPathOf = (rel: string | null | undefined): string | null => {
  if (!rel) return null;
  const full = path.resolve(BILLETS_DIR, rel);
  return full.startsWith(path.resolve(BILLETS_DIR) + path.sep) ? full : null;
};
export const writePdf = (rel: string, bytes: Buffer): void => {
  const full = fullPathOf(rel);
  if (!full) throw new Error("bad path");
  fs.mkdirSync(path.dirname(full), { recursive: true, mode: 0o700 });
  fs.writeFileSync(full, bytes, { mode: 0o600 });
};
export const removePdf = (rel: string | null | undefined): void => {
  const full = fullPathOf(rel);
  if (full && fs.existsSync(full)) fs.unlinkSync(full);
};
