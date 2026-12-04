import fs from "fs";
import path from "path";
import { QueryTypes } from "sequelize";

import sequelize from "../../database";
import { getAppTz } from "../../helpers/AppTime";
import Billet from "../../models/Billet";
import { logger } from "../../utils/logger";
import { localDay } from "./QrRules";
import { pdfRetentionDays } from "./Settings";
import { BILLETS_DIR, fullPathOf } from "./Storage";

// ESP-021 Parte 4, item 4 (criteria 18 and 26; Segurança G-02): the PDF of a slip carries the data of the payer, so it does not stay. The
// file leaves the private folder (and so the next backups), the Billet keeps the mark purgedAt and loses its path, and every route that
// served it answers 404. The amounts, dates and history stay.
//  - the day: max(due date, last send, last file saved) + N (N = billet_pdf_retention_days, 7 by default; days in the company timezone).
//    The due date is the one read from the PDF; without it, the last day of the month of the cycle. A charge (a slip already past due)
//    therefore lives N days after it was sent, never N days after its old due date (criterion 26: "enviada dia 20 ... some no dia 27").
//  - never while the slip waits to be sent: a send "na_fila"/"enviando" or a batch "aguardando"/"aprovado"/"enviando"/"pausado" holds it.
//  - the ceiling (Segurança B-2): whatever the due date typed or read (2030, a wrong year), the PDF never lives past the creation of the
//    slip + CAP_DAYS + N. Only a send in flight ("enviando", seconds) holds it past the ceiling; the next round erases it.
//  - the files of the folder that no live slip points to (a crash between the write of the file and the save of its path, Segurança B-3)
//    go too, once older than ORPHAN_MIN_AGE_MS (a file being written right now is never touched).
const BATCH = 500;
export const CAP_DAYS = 60;
export const ORPHAN_MIN_AGE_MS = 24 * 3600 * 1000;

// the slips whose PDF goes now, filtered in the database (never the first N rows by id, due or not), the oldest first
export const DUE_SQL = `
  SELECT b.id, b."filePath" FROM "Billets" b JOIN "BilletCycles" c ON c.id = b."cycleId"
  WHERE b."purgedAt" IS NULL AND b."filePath" IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM "BilletSends" s WHERE s."billetId" = b.id AND s.status = 'enviando')
    AND (
      (b."createdAt" AT TIME ZONE :tz)::date + :cap + :days <= CAST(:today AS date)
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
    const [n] = await Billet.update({ purgedAt: now, filePath: null } as any, { where: { id: b.id, purgedAt: null } as any });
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

export const purgeExpiredBilletPdfs = async (now = new Date()): Promise<number> => {
  const days = await pdfRetentionDays();
  const purged = await eraseDue(now, days);
  if (purged) logger.info(`Boletos: ${purged} PDF(s) apagado(s) depois do prazo de ${days} dia(s)`);
  const orphans = await eraseOrphans(now);
  if (orphans) logger.info(`Boletos: ${orphans} arquivo(s) sem boleto apagado(s) da pasta`);
  return purged;
};
