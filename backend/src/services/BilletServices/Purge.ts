import fs from "fs";
import { Op } from "sequelize";

import { getAppTz } from "../../helpers/AppTime";
import Billet from "../../models/Billet";
import BilletCycle from "../../models/BilletCycle";
import { logger } from "../../utils/logger";
import { addDays, localDay } from "./QrRules";
import { pdfRetentionDays } from "./Settings";
import { fullPathOf } from "./Storage";

// ESP-021 Parte 4, item 4 (criteria 18 and 26; Segurança G-02): the PDF of a slip carries the data of the payer, so it does not stay: from
// the day V + N (N = billet_pdf_retention_days, 7 by default) the file leaves the private folder (and so the next backups), the Billet
// keeps the mark purgedAt and loses its path, and every route that served it answers 404. The amounts, dates and history stay.
const BATCH = 500;

// the due date of a slip: the one read from the PDF; without it, the last day of the month of its cycle (never earlier than the real one)
export const dueOf = (pdfDueDate: string | null | undefined, cycleMonth: string | null | undefined): string | null => {
  if (pdfDueDate && /^\d{4}-\d{2}-\d{2}$/.test(String(pdfDueDate))) return String(pdfDueDate);
  if (!cycleMonth || !/^\d{4}-\d{2}$/.test(cycleMonth)) return null;
  const [y, m] = cycleMonth.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
// the first day the PDF no longer exists
export const purgeDayOf = (due: string, days: number): string => addDays(due, days);

export const purgeExpiredBilletPdfs = async (now = new Date()): Promise<number> => {
  const days = await pdfRetentionDays();
  const today = localDay(now, getAppTz());
  const rows = await Billet.findAll({ where: { purgedAt: null, filePath: { [Op.ne]: null } } as any, attributes: ["id", "cycleId", "filePath", "pdfDueDate"], order: [["id", "ASC"]], limit: 5000 });
  const months = new Map((await BilletCycle.findAll({ where: { id: [...new Set(rows.map(r => r.cycleId))] } as any, attributes: ["id", "month"] })).map(c => [c.id, c.month]));
  let purged = 0;
  for (const b of rows) {
    if (purged >= BATCH) break;
    const due = dueOf(b.pdfDueDate, months.get(b.cycleId));
    if (!due || today < purgeDayOf(due, days)) continue;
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
  if (purged) logger.info(`Boletos: ${purged} PDF(s) apagado(s) depois do prazo de ${days} dia(s) após o vencimento`);
  return purged;
};
