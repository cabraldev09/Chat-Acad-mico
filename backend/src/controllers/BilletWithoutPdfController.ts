import { Request, Response } from "express";

import AppError from "../errors/AppError";
import { csvAsText, csvBody } from "../helpers/Csv";
import BilletCycle from "../models/BilletCycle";
import { assertPolo } from "../services/BilletServices/Access";
import { isMonth } from "../services/BilletServices/Cycle";
import * as WithoutPdf from "../services/BilletServices/WithoutPdf";

// ESP-024 PR 10: "RGMs ativos sem PDF" by polo and month. Reading: the administrator, the approver and the coordination of the polo (the same who
// already read the students of the cycle). The spreadsheet: the administrator only (S-10), and it is recorded.

// the cycle of a polo SELECTED for the month (a polo not selected is refused, nothing is made)
const cycleFrom = async (req: Request): Promise<BilletCycle> => {
  const month = String(req.params.month || "");
  const poloId = Number(req.params.poloId);
  if (!isMonth(month) || !Number.isInteger(poloId)) throw new AppError("ERR_BILLET_MONTH", 400);
  await assertPolo(req, poloId);
  const found = await BilletCycle.findOne({ where: { month, poloId } });
  if (!found || !found.selected) throw new AppError("ERR_BILLET_POLO_NOT_SELECTED", 400);
  return found;
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const cycle = await cycleFrom(req);
  const rows = await WithoutPdf.withoutPdf(cycle);
  return res.json({ month: cycle.month, poloId: cycle.poloId, count: rows.length, withoutRgm: rows.filter(r => !r.rgm).length, students: rows });
};

export const exportCsv = async (req: Request, res: Response): Promise<Response> => {
  const cycle = await cycleFrom(req);
  const rows = await WithoutPdf.withoutPdf(cycle);
  // the RGM only; a student without an RGM has nothing to look for in the SIAA
  const rgms = rows.map(r => r.rgm).filter((r): r is string => !!r);
  await WithoutPdf.recordExport(Number(req.user.id), cycle, rgms.length);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="rgms-sem-pdf-${cycle.month}-polo-${cycle.poloId}.csv"`);
  res.setHeader("Cache-Control", "no-store");
  return res.send(csvBody(["RGM"], rgms.map(r => [csvAsText(r)])));
};
