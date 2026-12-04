import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import BilletBatch from "../../models/BilletBatch";
import BilletCycle from "../../models/BilletCycle";
import BilletImport from "../../models/BilletImport";
import Polo from "../../models/Polo";
import { logger } from "../../utils/logger";
import { isMonth, termOfCycle, termOfMonth } from "./Cycle";

// ESP-021 2B (owner, 03/12: "deve ler quantos polos tem e selecionar quais irao enviar"): the client has 1 polo or many; the administrator
// selects, month by month, which polos enter the sending. Kept in the cycle of each polo (selected, by whom, when). Nothing is selected at
// first; a polo without the code of the SIAA cannot be selected; a polo with a batch on its way cannot be unselected.
export const BUSY_BATCH = ["aguardando", "aprovado", "enviando", "pausado"];

// the polos of the month as the caller reads them (null = all): code of the SIAA, selected or not, and the last relation imported
export const monthPolos = async (month: string, readable: number[] | null) => {
  if (!isMonth(month)) throw new AppError("ERR_BILLET_MONTH", 400);
  const polos = await Polo.findAll({
    where: { active: true, ...(readable === null ? {} : { id: { [Op.in]: readable.length ? readable : [0] } }) } as any,
    attributes: ["id", "name", "siaaCode"], order: [["name", "ASC"]]
  });
  const cycles = polos.length ? await BilletCycle.findAll({ where: { month, poloId: polos.map(p => p.id) } as any }) : [];
  const byPolo = new Map(cycles.map(c => [c.poloId, c]));
  const imports = cycles.length ? await BilletImport.findAll({ where: { cycleId: cycles.map(c => c.id) } as any, attributes: ["cycleId", "term", "fileSha256", "createdAt", "id"], order: [["id", "DESC"]] }) : [];
  const lastImport = new Map<number, BilletImport>();
  imports.forEach(i => { if (!lastImport.has(i.cycleId)) lastImport.set(i.cycleId, i); });
  // the drafts of each cycle: a polo taken out of the sending keeps them, stopped (the screen warns when the polo leaves)
  const drafts = cycles.length ? await BilletBatch.findAll({ where: { cycleId: cycles.map(c => c.id), status: "rascunho" } as any, attributes: ["cycleId"] }) : [];
  const draftsOf = new Map<number, number>();
  drafts.forEach(b => draftsOf.set(b.cycleId, (draftsOf.get(b.cycleId) || 0) + 1));
  // 2C: the channel of each cycle and whether the polo has its official number connected (only then "oficial" may be chosen)
  const { officialConnected } = await import("./QrPanel");
  const official = new Map(await Promise.all(polos.map(async p => [p.id, await officialConnected(p.id)] as [number, boolean])));
  return {
    month,
    term: termOfMonth(month),
    polos: polos.map(p => {
      const c = byPolo.get(p.id);
      const imp = c ? lastImport.get(c.id) : undefined;
      return {
        id: p.id, name: p.name, siaaCode: p.siaaCode || "",
        selected: !!c?.selected, selectedBy: c?.selectedBy ?? null, selectedAt: c?.selectedAt ?? null, cycleId: c?.id ?? null,
        term: c ? termOfCycle(c) : termOfMonth(month), termLocked: !!imp,
        channel: c?.channel || "qr_tutor", officialAvailable: !!official.get(p.id),
        imported: imp ? { term: imp.term, fileSha256: imp.fileSha256, at: imp.createdAt } : null,
        draftBatches: c ? draftsOf.get(c.id) || 0 : 0
      };
    })
  };
};

// the full list of the polos selected in the month (the others are unselected). All checked before anything is written.
export const saveSelection = async (month: string, poloIdsIn: unknown, userId: number): Promise<void> => {
  if (!isMonth(month)) throw new AppError("ERR_BILLET_MONTH", 400);
  if (!Array.isArray(poloIdsIn) || poloIdsIn.some(v => !Number.isInteger(Number(v)) || Number(v) <= 0)) throw new AppError("ERR_BILLET_SELECT_POLO", 400);
  const wanted = [...new Set(poloIdsIn.map(Number))];
  const polos = wanted.length ? await Polo.findAll({ where: { id: wanted, active: true } as any, attributes: ["id", "siaaCode"] }) : [];
  const found = new Map(polos.map(p => [p.id, p]));
  const unknown = wanted.filter(id => !found.has(id));
  if (unknown.length) throw new AppError("ERR_BILLET_SELECT_POLO", 400, { poloIds: unknown });
  const noCode = wanted.filter(id => !found.get(id)?.siaaCode);
  if (noCode.length) throw new AppError("ERR_BILLET_SELECT_NO_SIAA_CODE", 400, { poloIds: noCode });
  // the cycles of the month that leave the selection: none may have a batch waiting, approved or being sent
  const leaving = await BilletCycle.findAll({ where: { month, selected: true, ...(wanted.length ? { poloId: { [Op.notIn]: wanted } } : {}) } as any });
  if (leaving.length) {
    const busy = await BilletBatch.findAll({ where: { cycleId: leaving.map(c => c.id), status: { [Op.in]: BUSY_BATCH } } as any, attributes: ["poloId"] });
    if (busy.length) throw new AppError("ERR_BILLET_SELECT_LIVE_BATCH", 409, { poloIds: [...new Set(busy.map(b => b.poloId))] });
  }
  const now = new Date();
  for (const c of leaving) {
    // eslint-disable-next-line no-await-in-loop
    await c.update({ selected: false, selectedBy: userId, selectedAt: now } as any);
  }
  for (const poloId of wanted) {
    // eslint-disable-next-line no-await-in-loop
    const [c] = await BilletCycle.findOrCreate({ where: { month, poloId }, defaults: { month, poloId, status: "aberto", createdBy: userId, term: termOfMonth(month), selected: false } as any });
    // eslint-disable-next-line no-await-in-loop
    if (!c.selected) await c.update({ selected: true, selectedBy: userId, selectedAt: now } as any);
  }
};

// the semester of the cycle, adjusted by the administrator only while no relation was imported in it (then the relation fixed it); the
// semester of the month or the one before (e.g. January still in the second semester of the year before)
export const saveTerm = async (cycle: BilletCycle, termIn: unknown, userId: number): Promise<BilletCycle> => {
  const term = String(termIn ?? "").trim();
  if (!/^20[0-9]{2}\/[12]$/.test(term)) throw new AppError("ERR_BILLET_IMPORT_TERM", 400);
  const own = termOfMonth(cycle.month);
  const [y, sem] = own.split("/").map(Number);
  const before = sem === 1 ? `${y - 1}/2` : `${y}/1`;
  if (term !== own && term !== before) throw new AppError("ERR_BILLET_TERM_RANGE", 400, { allowed: [own, before] });
  if (await BilletImport.count({ where: { cycleId: cycle.id } as any })) throw new AppError("ERR_BILLET_TERM_LOCKED", 409);
  if (cycle.status !== "aberto") throw new AppError("ERR_BILLET_CYCLE_CLOSED", 409);
  await cycle.update({ term, termSetBy: userId || null, termSetAt: new Date() } as any);
  logger.info(`billet cycle ${cycle.id}: semester set to ${term} by user ${userId}`);
  return cycle;
};
