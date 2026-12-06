import { Request, Response } from "express";
import { Op, QueryTypes } from "sequelize";

import sequelize from "../database";
import AppError from "../errors/AppError";
import DemoRequest from "../models/DemoRequest";
import SiteStat from "../models/SiteStat";
import { todayInAppTz } from "../helpers/AppTime";
import { DEMO_STATUSES, SITE_EVENTS, SiteEvent, cleanDemo, cleanSource, isBot, statsOf } from "../helpers/SiteForm";

// The public sales page (/site): the demonstration form, the counting of visits and clicks, and the screen of the administration
// (Estatísticas → Site) with the numbers and the requests. A request is not a lead (helpers/SiteForm.ts).

// one more of an event today, for an origin (a single row per day, event and origin)
const count = async (event: SiteEvent, source: string): Promise<void> => {
  await sequelize.query(
    `INSERT INTO "SiteStats" ("day", "event", "source", "count") VALUES (:day, :event, :source, 1)
     ON CONFLICT ("day", "event", "source") DO UPDATE SET "count" = "SiteStats"."count" + 1`,
    { replacements: { day: todayInAppTz(), event, source }, type: QueryTypes.INSERT }
  );
};

// POST /site/hit { event: "visit" | "demo_click", source } — public; numbers only
export const hit = async (req: Request, res: Response): Promise<Response> => {
  const event = String(req.body?.event || "");
  // a request is counted only when it is really saved (demo below), never by the page
  if (event !== "visit" && event !== "demo_click") return res.status(204).end();
  await count(event, cleanSource(req.body?.source));
  return res.status(204).end();
};

// POST /site/demo — public; the answer is the same for a robot (the hidden field), so it learns nothing
export const demo = async (req: Request, res: Response): Promise<Response> => {
  if (isBot(req.body)) return res.status(201).json({ ok: true });
  const data = cleanDemo(req.body);
  const source = cleanSource(req.body?.source);
  await DemoRequest.create({ ...data, source, status: "new" } as any);
  await count("demo_sent", source);
  return res.status(201).json({ ok: true });
};

const DAYS = [7, 30, 90];
const sinceOf = (raw: unknown): { days: number; since: string } => {
  const days = DAYS.includes(Number(raw)) ? Number(raw) : 30;
  const since = new Date(`${todayInAppTz()}T12:00:00Z`);
  since.setUTCDate(since.getUTCDate() - (days - 1));
  return { days, since: since.toISOString().slice(0, 10) };
};

// GET /site/stats?days=7|30|90 — the administration
export const stats = async (req: Request, res: Response): Promise<Response> => {
  const { days, since } = sinceOf(req.query.days);
  const rows = await SiteStat.findAll({
    attributes: ["event", "source", [sequelize.fn("SUM", sequelize.col("count")), "count"]],
    where: { day: { [Op.gte]: since }, event: { [Op.in]: [...SITE_EVENTS] } },
    group: ["event", "source"],
    raw: true
  });
  return res.json({ days, since, ...statsOf(rows as any) });
};

// GET /site/demo-requests?status= — the administration
export const listDemo = async (req: Request, res: Response): Promise<Response> => {
  const status = String(req.query.status || "");
  const where: any = (DEMO_STATUSES as readonly string[]).includes(status) ? { status } : {};
  const rows = await DemoRequest.findAll({ where, order: [["createdAt", "DESC"]], limit: 200 });
  const open = await DemoRequest.count({ where: { status: "new" } });
  return res.json({ open, rows });
};

// PUT /site/demo-requests/:id { status, note } — the administration
export const updateDemo = async (req: Request, res: Response): Promise<Response> => {
  const row = await DemoRequest.findByPk(Number(req.params.id));
  if (!row) throw new AppError("ERR_SITE_DEMO_NOT_FOUND", 404);
  const status = req.body?.status === undefined ? row.status : String(req.body.status);
  if (!(DEMO_STATUSES as readonly string[]).includes(status)) throw new AppError("ERR_SITE_DEMO_STATUS", 400);
  const note = req.body?.note === undefined ? row.note : String(req.body.note || "").trim().slice(0, 600) || null;
  row.set({ status, note, handledBy: Number(req.user.id) } as any);
  await row.save();
  return res.json(row);
};
