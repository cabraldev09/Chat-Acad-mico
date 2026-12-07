import { Request, Response } from "express";

import AppError from "../errors/AppError";
import { todayInAppTz } from "../helpers/AppTime";
import MarketingSpend from "../models/MarketingSpend";
import Polo from "../models/Polo";
import { crmPolosOf } from "../middleware/scope";
import { MARKETING_CHANNELS, costPerEnrollment as computeCost, periodOf, spendInInstitution } from "../services/MarketingServices/CostPerEnrollment";
import { analyticsInstitutionScope } from "../services/AnalyticsServices/InstitutionScope";
import { allInstitutions } from "../helpers/Institution";

// Ad spend entered by hand, month by month, and the cost per enrollment (Estatísticas > Captação). Administration and coordination only
// (routes with isManager); the coordination sees and changes only the spend of its polos (a spend for every polo is the administration's).

const uid = (req: Request): number => Number(req.user.id);
const clip = (v: any, n: number): string => String(v ?? "").trim().slice(0, n);
const money = (v: any): number => Math.round(Number(String(v ?? "").replace(/\s/g, "").replace(",", ".")) * 100) / 100;
const present = (m: MarketingSpend) => ({
  id: m.id, month: m.month, source: m.source, campaign: m.campaign, poloId: m.poloId || null, institutionId: m.institutionId || null, amount: Number(m.amount), note: m.note
});

const period = (q: any) => {
  const p = periodOf(q, todayInAppTz());
  if (!p) throw new AppError(q.from && q.to && String(q.from) > String(q.to) ? "ERR_INVALID_PERIOD" : "ERR_MARKETING_PERIOD", 400);
  return p;
};

// the coordination works only on the spend of its polos
const assertSpendPolo = (polos: number[] | null, poloId: number | null): void => {
  if (polos === null) return;
  if (!poloId || !polos.includes(poloId)) throw new AppError("ERR_NO_PERMISSION", 403);
};

export const listSpend = async (req: Request, res: Response): Promise<Response> => {
  const { fromMonth, toMonth } = period(req.query);
  const polos = await crmPolosOf(req);
  const inst = analyticsInstitutionScope();
  const rows = await MarketingSpend.findAll({ order: [["month", "DESC"], ["id", "DESC"]], limit: 1000 });
  return res.json(
    rows
      .filter(r => r.month >= fromMonth && r.month <= toMonth)
      .filter(r => polos === null || (r.poloId && polos.includes(r.poloId)))
      // "Universidade" (?institutionId=): only the spend of that university (no university: of the university of the history)
      .filter(r => spendInInstitution(r.institutionId, inst))
      .map(present)
  );
};

const fields = async (b: any) => {
  const month = String(b.month || "");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new AppError("ERR_MARKETING_MONTH", 400);
  const source = clip(b.source, 80);
  if (!source) throw new AppError("ERR_MARKETING_CHANNEL", 400);
  const amount = money(b.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) throw new AppError("ERR_MARKETING_AMOUNT", 400);
  const poloId = b.poloId === null || b.poloId === undefined || b.poloId === "" ? null : Number(b.poloId);
  if (poloId !== null && (!Number.isInteger(poloId) || poloId <= 0 || !(await Polo.findByPk(poloId, { attributes: ["id"] })))) throw new AppError("ERR_MARKETING_POLO", 400);
  const institutionId = b.institutionId ? Number(b.institutionId) || null : null;
  if (institutionId !== null && !(await allInstitutions()).some(i => i.id === institutionId)) throw new AppError("ERR_MARKETING_INSTITUTION", 400);
  return { month, source, campaign: clip(b.campaign, 120) || null, amount, note: clip(b.note, 300) || null, poloId, institutionId };
};

// `repeat` (1 to 12) records the same amount in that many consecutive months (a monthly contract)
export const createSpend = async (req: Request, res: Response): Promise<Response> => {
  const data = await fields(req.body || {});
  assertSpendPolo(await crmPolosOf(req), data.poloId);
  const repeat = Math.min(12, Math.max(1, Math.round(Number(req.body?.repeat) || 1)));
  let first: MarketingSpend | null = null;
  for (let i = 0; i < repeat; i += 1) {
    const [y, m] = data.month.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    const month = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    // eslint-disable-next-line no-await-in-loop
    const row = await MarketingSpend.create({ ...data, month, createdBy: uid(req) } as any);
    if (!first) first = row;
  }
  return res.status(201).json({ ...present(first as MarketingSpend), created: repeat });
};

export const updateSpend = async (req: Request, res: Response): Promise<Response> => {
  const row = await MarketingSpend.findByPk(req.params.id);
  if (!row) throw new AppError("ERR_NOT_FOUND", 404);
  const polos = await crmPolosOf(req);
  assertSpendPolo(polos, row.poloId || null);
  const data = await fields({ ...present(row), ...(req.body || {}) });
  assertSpendPolo(polos, data.poloId);
  row.set(data as any);
  await row.update(data as any);
  return res.json(present(row));
};

export const removeSpend = async (req: Request, res: Response): Promise<Response> => {
  const row = await MarketingSpend.findByPk(req.params.id);
  if (!row) throw new AppError("ERR_NOT_FOUND", 404);
  assertSpendPolo(await crmPolosOf(req), row.poloId || null);
  await row.destroy();
  return res.json({ ok: true });
};

// cost per lead and per enrollment of the period, by polo, channel and campaign
export const costPerEnrollment = async (req: Request, res: Response): Promise<Response> => {
  const p = period(req.query);
  const result = await computeCost(p, await crmPolosOf(req));
  const channels = MARKETING_CHANNELS.map(c => ({ name: c.name, hint: c.hint }));
  return res.json({ from: p.from, to: p.to, fromMonth: p.fromMonth, toMonth: p.toMonth, channels, ...result });
};
