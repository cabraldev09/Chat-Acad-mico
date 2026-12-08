import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import { roleOf } from "../../helpers/Roles";
import AgentNotice from "../../models/AgentNotice";
import Lead from "../../models/Lead";
import PoloMember from "../../models/PoloMember";
import Queue from "../../models/Queue";
import Whatsapp from "../../models/Whatsapp";

// AVISOS GERAIS (Agentes de IA > Avisos gerais): a fact of the moment the team wants the AI to know ("o sistema de provas está fora do ar
// até as 18h"), for some polos or all of them, for at most 72 hours. The agent reads the notices valid now for the polo of the conversation
// (the polo of its queue or of its lead; else the polos of the owner of the number) and uses them when the person asks about the subject.
// The inbox shows them in a slim bar to the people of those polos. The administration writes for any polo or all; the coordination only
// for its own polos (`scope` = its polos; null = no limit).
export const NOTICE_MAX_CHARS = 500;
export const NOTICE_MAX_HOURS = 72;
const HOUR = 3600000;

export interface NoticeInput { text?: unknown; poloIds?: unknown; startsAt?: unknown; endsAt?: unknown; institutionId?: unknown }
export interface CleanNotice { text: string; poloIds: number[] | null; startsAt: Date; endsAt: Date; institutionId: number | null }

const dateOf = (v: unknown): Date | null => {
  if (v === undefined || v === null || v === "") return null;
  const d = new Date(v as any);
  return Number.isNaN(d.getTime()) ? null : d;
};

export const cleanNotice = (input: NoticeInput, now = new Date()): CleanNotice => {
  const text = String(input.text ?? "").replace(/\s+/g, " ").trim();
  if (!text || text.length > NOTICE_MAX_CHARS) throw new AppError("ERR_NOTICE_TEXT", 400);
  const list = Array.isArray(input.poloIds) ? [...new Set(input.poloIds.map(Number).filter(n => Number.isInteger(n) && n > 0))] : [];
  const startsAt = input.startsAt ? dateOf(input.startsAt) : now;
  const endsAt = dateOf(input.endsAt);
  if (!startsAt || !endsAt || endsAt.getTime() <= startsAt.getTime() || endsAt.getTime() <= now.getTime() || endsAt.getTime() - Math.max(startsAt.getTime(), now.getTime()) > NOTICE_MAX_HOURS * HOUR + 60000) {
    throw new AppError("ERR_NOTICE_PERIOD", 400);
  }
  const institutionId = Number(input.institutionId) > 0 ? Number(input.institutionId) : null;
  return { text, poloIds: list.length ? list : null, startsAt, endsAt, institutionId };
};

const polosOf = (n: Pick<AgentNotice, "poloIds">): number[] => (Array.isArray(n.poloIds) ? n.poloIds.map(Number) : []);
// the coordination sees the notices of its polos and the ones for all; it changes only the ones of its own polos
const visibleTo = (n: AgentNotice, scope: number[] | null): boolean => scope === null || !polosOf(n).length || polosOf(n).some(p => scope.includes(p));
export const canChange = (n: Pick<AgentNotice, "poloIds">, scope: number[] | null): boolean => scope === null || (polosOf(n).length > 0 && polosOf(n).every(p => scope.includes(p)));

export const createNotice = async (input: NoticeInput, userId: number, scope: number[] | null): Promise<AgentNotice> => {
  const clean = cleanNotice(input);
  if (!canChange(clean as any, scope)) throw new AppError("ERR_NOTICE_POLO", 403);
  return AgentNotice.create({ ...clean, createdBy: userId } as any);
};

export const endNotice = async (id: number | string, userId: number, scope: number[] | null): Promise<AgentNotice> => {
  const notice = await AgentNotice.findByPk(Number(id));
  if (!notice || !visibleTo(notice, scope)) throw new AppError("ERR_NOTICE_NOT_FOUND", 404);
  if (!canChange(notice, scope)) throw new AppError("ERR_NOTICE_POLO", 403);
  const now = new Date();
  if (notice.endedAt || new Date(notice.endsAt).getTime() <= now.getTime()) return notice;
  // a notice that had not started yet also ends now (it never starts)
  await notice.update({ endsAt: now, endedAt: now, endedBy: userId, ...(new Date(notice.startsAt).getTime() > now.getTime() ? { startsAt: now } : {}) } as any);
  return notice;
};

export const statusOf = (n: Pick<AgentNotice, "startsAt" | "endsAt">, now = Date.now()): "ativo" | "agendado" | "encerrado" =>
  new Date(n.endsAt).getTime() <= now ? "encerrado" : new Date(n.startsAt).getTime() > now ? "agendado" : "ativo";

// the screen: the notices of the last 30 days the person may see, the newest first
export const listNotices = async (scope: number[] | null) => {
  const rows = await AgentNotice.findAll({ where: { endsAt: { [Op.gte]: new Date(Date.now() - 30 * 24 * HOUR) } } as any, order: [["startsAt", "DESC"]], limit: 300 });
  return rows.filter(n => visibleTo(n, scope)).map(n => ({
    id: n.id, text: n.text, poloIds: n.poloIds || null, institutionId: n.institutionId || null, startsAt: n.startsAt, endsAt: n.endsAt, endedAt: n.endedAt || null,
    status: statusOf(n), canEnd: canChange(n, scope)
  }));
};

const activeNow = (now = new Date()): Promise<AgentNotice[]> =>
  AgentNotice.findAll({ where: { startsAt: { [Op.lte]: now }, endsAt: { [Op.gt]: now } } as any, order: [["startsAt", "ASC"], ["id", "ASC"]], limit: 50 });

const appliesTo = (n: AgentNotice, polos: number[], institutionId?: number | null): boolean =>
  (!polosOf(n).length || polosOf(n).some(p => polos.includes(p))) && (!n.institutionId || !institutionId || Number(n.institutionId) === Number(institutionId));

// the polos of a conversation: the polo of its queue and of its lead; with neither, the polos of the owner of the number
export const polosOfTicket = async (ticket: { contactId?: number | null; queueId?: number | null; whatsappId?: number | null }): Promise<number[]> => {
  const polos = new Set<number>();
  if (ticket.queueId) { const q = await Queue.findByPk(ticket.queueId, { attributes: ["id", "poloId"] }); if (q?.poloId) polos.add(Number(q.poloId)); }
  if (ticket.contactId) { const l = await Lead.findOne({ where: { contactId: ticket.contactId }, attributes: ["id", "poloId"] }); if (l?.poloId) polos.add(Number(l.poloId)); }
  if (!polos.size && ticket.whatsappId) {
    const w = await Whatsapp.findByPk(ticket.whatsappId, { attributes: ["id", "ownerId"] });
    if (w?.ownerId) (await PoloMember.findAll({ where: { userId: w.ownerId }, attributes: ["poloId"] })).forEach(m => polos.add(Number(m.poloId)));
  }
  return [...polos];
};

export const activeNoticesForTicket = async (ticket: { contactId?: number | null; queueId?: number | null; whatsappId?: number | null; institutionId?: number | null }): Promise<string[]> => {
  const notices = await activeNow();
  if (!notices.length) return [];
  const polos = await polosOfTicket(ticket);
  return notices.filter(n => appliesTo(n, polos, ticket.institutionId)).map(n => n.text);
};

// the part of the prompt that changes: only what is valid now, and the AI brings it up only when it matters
export const noticesBlock = (texts: string[]): string | null =>
  texts.length
    ? `Avisos da equipe válidos agora:\n${texts.map(t => `- ${t}`).join("\n")}\nUse quando a pessoa perguntar sobre o assunto; não mande o aviso sem motivo.`
    : null;

// the bar of the inbox: the administration sees every notice valid now; the others, the ones of their polos and the ones for all
export const noticesForUser = async (user: { id: number | string; profile?: string; role?: string }) => {
  const notices = await activeNow();
  if (!notices.length) return [];
  const all = roleOf(user as any) === "admin";
  const polos = all ? [] : (await PoloMember.findAll({ where: { userId: Number(user.id) }, attributes: ["poloId"] })).map(m => Number(m.poloId));
  return notices.filter(n => all || appliesTo(n, polos)).map(n => ({ id: n.id, text: n.text, endsAt: n.endsAt }));
};
