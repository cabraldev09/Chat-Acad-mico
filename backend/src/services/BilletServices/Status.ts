import { Request } from "express";

import { getSetting } from "../../helpers/AppSettings";
import { todayInAppTz } from "../../helpers/AppTime";
import { roleOf } from "../../helpers/Roles";
import Billet from "../../models/Billet";
import BilletAccessLog from "../../models/BilletAccessLog";
import BilletEvent from "../../models/BilletEvent";
import BilletSend from "../../models/BilletSend";
import { logger } from "../../utils/logger";
import { Counted, PayStatus, Situation, effectivePayStatus, effectiveDueDate, situationOf } from "./StatusRules";

// ESP-024 (1a): the state of a slip for the screens, the trail of its changes and the log of who opened its PDF. The rules are in StatusRules.
// Nothing here changes a slip.

// the holidays of a polo (B.5): the setting billets_holidays, a JSON { "<poloId>": ["AAAA-MM-DD", ...], "*": [...] }; empty by default (only weekends)
export const holidaysOf = async (poloId: number | null | undefined): Promise<string[]> => {
  try {
    const raw = JSON.parse(await getSetting("billets_holidays", "{}"));
    const all = Array.isArray(raw?.["*"]) ? raw["*"] : [];
    const mine = poloId && Array.isArray(raw?.[String(poloId)]) ? raw[String(poloId)] : [];
    return [...all, ...mine].map((d: unknown) => String(d).slice(0, 10)).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d));
  } catch (e) { return []; }
};

const SENT = ["enviado", "entregue", "lido"];
// the last send of each slip (null = it never entered a queue)
export const latestSends = async (billetIds: number[]): Promise<Map<number, BilletSend>> => {
  const out = new Map<number, BilletSend>();
  if (!billetIds.length) return out;
  const rows = await BilletSend.findAll({ where: { billetId: billetIds } as any, order: [["id", "DESC"]] });
  rows.forEach(r => { if (!out.has(r.billetId)) out.set(r.billetId, r); });
  return out;
};
// a slip counts as sent when ANY of its sends left (a later failed retry does not undo the first)
export const sentBillets = async (billetIds: number[]): Promise<Set<number>> => {
  if (!billetIds.length) return new Set();
  const rows = await BilletSend.findAll({ where: { billetId: billetIds, status: SENT } as any, attributes: ["billetId"] });
  return new Set(rows.map(r => r.billetId));
};

export interface BilletStateView {
  id: number;
  situation: Situation;
  payStatus: PayStatus;
  paidAt: string | null;
  paidSource: string | null;
  paidInformedUntil: Date | null;
  onHold: boolean;
  canceledAt: Date | null;
  dueDate: string | null;
  effectiveDueDate: string | null;
  amountCents: number | null;
  hasPdf: boolean;
  send: { status: string; at: Date | null; channel: string } | null;
}

export interface StateContext { today: string; now: Date; holidays: (poloId: number | null) => string[]; sent: Set<number>; last: Map<number, BilletSend> }
export const stateContext = async (billets: Billet[], now = new Date()): Promise<StateContext> => {
  const ids = billets.map(b => b.id);
  const [sent, last] = await Promise.all([sentBillets(ids), latestSends(ids)]);
  const polos = [...new Set(billets.map(b => b.poloId).filter(Boolean))];
  const table = new Map<number, string[]>();
  for (const p of polos) table.set(p, await holidaysOf(p)); // eslint-disable-line no-await-in-loop
  return { today: todayInAppTz(), now, holidays: poloId => (poloId ? table.get(poloId) || [] : []), sent, last };
};

export const situationOfBillet = (b: Billet, ctx: StateContext): Situation =>
  situationOf({ checkStatus: b.checkStatus, payStatus: b.payStatus, paidInformedUntil: b.paidInformedUntil, holdAt: b.holdAt, canceledAt: b.canceledAt, dueDate: b.pdfDueDate, sent: ctx.sent.has(b.id) }, ctx.today, ctx.now, ctx.holidays(b.poloId));

export const stateView = (b: Billet, ctx: StateContext): BilletStateView => {
  const last = ctx.last.get(b.id) || null;
  const pay = effectivePayStatus({ payStatus: b.payStatus, paidInformedUntil: b.paidInformedUntil }, ctx.now);
  return {
    id: b.id,
    situation: situationOfBillet(b, ctx),
    payStatus: pay,
    paidAt: pay === "pago" ? b.paidAt || null : null,
    paidSource: pay === "pago" ? b.paidSource || null : null,
    paidInformedUntil: pay === "pago_informado" ? b.paidInformedUntil || null : null,
    onHold: !!b.holdAt,
    canceledAt: b.canceledAt || null,
    dueDate: b.pdfDueDate || null,
    effectiveDueDate: effectiveDueDate(b.pdfDueDate, ctx.holidays(b.poloId)),
    amountCents: b.pdfAmountCents ?? null,
    hasPdf: !!b.filePath && !b.purgedAt,
    send: last ? { status: last.status, at: last.sentAt || last.updatedAt || null, channel: last.channel } : null
  };
};

export const countedOf = (b: Billet, ctx: StateContext): Counted => ({ situation: situationOfBillet(b, ctx), amountCents: b.pdfAmountCents ?? null, sent: ctx.sent.has(b.id) });

// the slips that count in the numbers of a polo and month: the monthly slip of a student that exists (not a "sem boleto" mark, not a loose PDF,
// not a charge, not a slip replaced by another)
export const countable = (b: Billet): boolean => b.kind === "mensal" && !!b.studentId && b.checkStatus !== "sem_boleto" && !b.supersededById;

// ---- the trail: one line for each change of a field of state (used by the actions of the next PR; here the service and its tests)
export const recordEvent = async (billetId: number, field: string, from: unknown, to: unknown, actorId: number | null, origin: "manual" | "planilha" | "tela" | "sistema", reason: string | null, at = new Date(), transaction?: any): Promise<BilletEvent> =>
  BilletEvent.create({ billetId, field, fromValue: from === null || from === undefined ? null : String(from).slice(0, 60), toValue: to === null || to === undefined ? null : String(to).slice(0, 60), actorId, origin, reason: reason ? String(reason).slice(0, 300) : null, at } as any, { transaction });

// ---- S-3: the log of who opened the PDF of a slip. Ids only. FAIL CLOSED for the "viewed" line (a PDF that cannot be logged is not served).
export type AccessAction = "viewed" | "sent" | "refresh_requested" | "denied";
export const logAccess = async (req: Request, billetId: number | null, route: string, action: AccessAction, channel: string | null = null): Promise<void> => {
  await BilletAccessLog.create({ billetId, userId: Number(req.user?.id) || null, role: req.user ? roleOf(req.user as any) : null, route, action, channel, at: new Date() } as any);
  (req as any).billetAccessLogged = true;
};

// a middleware for the routes that serve a PDF: when the answer is a refusal (any status 400 or more) and the handler did not log a "viewed",
// the refusal is logged as "denied" (best effort: a failure to write a refusal never changes the answer)
export const accessLogger = (route: string) => (req: Request, res: any, next: () => void): void => {
  // the id is read now: Express clears req.params when the answer is an error
  const id = Number(req.params.id);
  const billetId = route === "items/pdf" && Number.isInteger(id) && id > 0 ? id : null;
  res.on("finish", () => {
    if (res.statusCode < 400 || (req as any).billetAccessLogged || !req.user) return;
    // an id that is no slip breaks the key: the refusal is logged with no slip
    logAccess(req, billetId, route, "denied")
      .catch(() => logAccess(req, null, route, "denied"))
      .catch(err => logger.warn(`billet access log: ${(err as Error).message}`));
  });
  next();
};
