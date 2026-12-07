import { Op } from "sequelize";
import fs from "fs";
import os from "os";
import path from "path";
import { QueryTypes } from "sequelize";

import sequelize from "../../database";
import { getAppTz } from "../../helpers/AppTime";
import Billet from "../../models/Billet";
import { logger } from "../../utils/logger";
import { localDay } from "./QrRules";
import { pdfRetentionDays } from "./Settings";
import { BILLETS_DIR, fullPathOf } from "./Storage";
import BilletAccessLog from "../../models/BilletAccessLog";

// ESP-021 Parte 4, item 4 (criteria 18 and 26; Segurança G-02): the PDF of a slip carries the data of the payer, so it does not stay. The
// file leaves the private folder (and so the next backups), the Billet keeps the mark purgedAt and loses its path, and every route that
// served it answers 404. The amounts, dates and history stay.
//  - the day: max(due date, last send, last file saved) + N (N = billet_pdf_retention_days, 7 by default; days in the company timezone).
//    The due date is the one read from the PDF; without it, the last day of the month of the cycle. A charge (a slip already past due)
//    therefore lives N days after it was sent, never N days after its old due date (criterion 26: "enviada dia 20 ... some no dia 27").
//  - never while the slip waits to be sent: a send "na_fila"/"enviando" or a batch "aguardando"/"aprovado"/"enviando"/"pausado" holds it.
//  - the ceiling (Segurança B-2): whatever the due date typed or read (2030, a wrong year), the PDF never lives past the day its file was
//    saved + CAP_DAYS + N (pdfSavedAt, always the server's clock; the creation of the slip for the ones saved before it existed). A new PDF
//    on an old charge has the normal term. Only a send in flight ("enviando", seconds) holds it past the ceiling; the next round erases it.
//  - the RGM read from the PDF goes with it (E-2: on a blocked slip it may be somebody else's; the student's RGM stays in Students).
//  - the files of the folder that no live slip points to (a crash between the write of the file and the save of its path, Segurança B-3)
//    go too, once older than ORPHAN_MIN_AGE_MS (a file being written right now is never touched), and only the names of the slips,
//    <polo>/<AAAA-MM>/<id>.pdf (E-3: a folder set wider by mistake loses nothing else).
//  - the temporary copies of the QR send (os.tmpdir()/boleto-qr-*, erased at the end of each send) left by a process that died in the
//    middle of one go once older than an hour (E-1).
const BATCH = 500;
export const CAP_DAYS = 60;
export const ORPHAN_MIN_AGE_MS = 24 * 3600 * 1000;
export const QR_COPY_MIN_AGE_MS = 3600 * 1000;
const SLIP_FILE = /^\d+\/\d{4}-\d{2}\/\d+\.pdf$/;

// the slips whose PDF goes now, filtered in the database (never the first N rows by id, due or not), the oldest first
export const DUE_SQL = `
  SELECT b.id, b."filePath" FROM "Billets" b JOIN "BilletCycles" c ON c.id = b."cycleId"
  WHERE b."purgedAt" IS NULL AND b."filePath" IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM "BilletSends" s WHERE s."billetId" = b.id AND s.status = 'enviando')
    AND (
      (COALESCE(b."pdfSavedAt", b."createdAt") AT TIME ZONE :tz)::date + :cap + :days <= CAST(:today AS date)
      OR (
        GREATEST(
          COALESCE(b."pdfDueDate", (to_date(c.month, 'YYYY-MM') + interval '1 month - 1 day')::date),
          (b."pdfSavedAt" AT TIME ZONE :tz)::date,
          (SELECT MAX(s."sentAt" AT TIME ZONE :tz)::date FROM "BilletSends" s WHERE s."billetId" = b.id)
        ) + :days <= CAST(:today AS date)
        AND NOT EXISTS (SELECT 1 FROM "BilletSends" s WHERE s."billetId" = b.id AND s.status IN ('na_fila', 'enviando'))
        AND NOT EXISTS (
          SELECT 1 FROM "BilletBatchItems" i JOIN "BilletBatches" t ON t.id = i."batchId"
          WHERE i."billetId" = b.id AND t.status IN ('aguardando', 'aprovado', 'enviando', 'pausado')
        )
      )
    )
  ORDER BY b.id LIMIT ${BATCH}`;

const eraseDue = async (now: Date, days: number): Promise<number> => {
  const tz = getAppTz();
  const rows = await sequelize.query<{ id: number; filePath: string }>(DUE_SQL, {
    replacements: { tz, cap: CAP_DAYS, days, today: localDay(now, tz) },
    type: QueryTypes.SELECT
  });
  let purged = 0;
  for (const b of rows) {
    const full = fullPathOf(b.filePath);
    try {
      if (full) fs.rmSync(full, { force: true });
    } catch (err) {
      logger.warn(`billet ${b.id}: the PDF could not be erased (${(err as NodeJS.ErrnoException)?.code || "erro"}); tried again later`);
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    const [n] = await Billet.update({ purgedAt: now, filePath: null, pdfRgm: null } as any, { where: { id: b.id, purgedAt: null } as any });
    purged += n;
  }
  return purged;
};

// every regular file under the folder of the slips (never following a link)
const filesUnder = (dir: string, out: string[] = []): string[] => {
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) filesUnder(full, out);
    else if (e.isFile()) out.push(full);
  }
  return out;
};

export const eraseOrphans = async (now: Date): Promise<number> => {
  const root = path.resolve(BILLETS_DIR);
  if (!fs.existsSync(root)) return 0;
  const old = filesUnder(root).filter(f => {
    if (!SLIP_FILE.test(path.relative(root, f).split(path.sep).join("/"))) return false;
    try {
      return now.getTime() - fs.lstatSync(f).mtimeMs >= ORPHAN_MIN_AGE_MS;
    } catch {
      return false;
    }
  });
  if (!old.length) return 0;
  // read after the list of files: a slip saved meanwhile is in the set
  const live = new Set(
    (await Billet.findAll({ where: { purgedAt: null }, attributes: ["filePath"], raw: true }))
      .map(b => fullPathOf((b as any).filePath))
      .filter(Boolean)
  );
  let erased = 0;
  for (const f of old) {
    if (erased >= BATCH) break;
    if (live.has(f)) continue;
    try {
      fs.rmSync(f, { force: true });
      erased += 1;
    } catch (err) {
      logger.warn(`billets folder: a file without a slip could not be erased (${(err as NodeJS.ErrnoException)?.code || "erro"})`);
    }
  }
  return erased;
};

// the copies of the QR send left by a process that died in the middle of one (each send makes its own folder and erases it at the end)
export const eraseStaleQrCopies = (now: Date, tmp = os.tmpdir()): number => {
  let erased = 0;
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(tmp, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const e of entries) {
    if (!e.isDirectory() || !e.name.startsWith("boleto-qr-")) continue;
    const full = path.join(tmp, e.name);
    try {
      if (now.getTime() - fs.lstatSync(full).mtimeMs < QR_COPY_MIN_AGE_MS) continue;
      fs.rmSync(full, { recursive: true, force: true });
      erased += 1;
    } catch (err) {
      logger.warn(`billets: a temporary copy of a QR send could not be erased (${(err as NodeJS.ErrnoException)?.code || "erro"})`);
    }
  }
  return erased;
};

export const purgeExpiredBilletPdfs = async (now = new Date()): Promise<number> => {
  const days = await pdfRetentionDays();
  const purged = await eraseDue(now, days);
  if (purged) logger.info(`Boletos: ${purged} PDF(s) apagado(s) depois do prazo de ${days} dia(s)`);
  const orphans = await eraseOrphans(now);
  if (orphans) logger.info(`Boletos: ${orphans} arquivo(s) sem boleto apagado(s) da pasta`);
  const copies = eraseStaleQrCopies(now);
  if (copies) logger.info(`Boletos: ${copies} cópia(s) temporária(s) de envio QR apagada(s)`);
  const lines = await purgeAccessLog(now);
  if (lines) logger.info(`Boletos: ${lines} linha(s) do registro de acesso ao PDF apagada(s) (mais de ${ACCESS_LOG_MONTHS} meses)`);
  return purged;
};

// ESP-024 S-3: the log of who opened the PDF of a slip is kept 12 months (LGPD art. 37, ESP-012): a line older than that is erased
export const ACCESS_LOG_MONTHS = 12;
export const purgeAccessLog = async (now = new Date()): Promise<number> => {
  const limit = new Date(now.getTime());
  limit.setUTCMonth(limit.getUTCMonth() - ACCESS_LOG_MONTHS);
  return BilletAccessLog.destroy({ where: { at: { [Op.lt]: limit } } as any });
};
