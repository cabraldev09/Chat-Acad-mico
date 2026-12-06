import { Request, Response } from "express";
import { Op } from "sequelize";

import AppError from "../errors/AppError";
import Ticket from "../models/Ticket";
import TicketNote from "../models/TicketNote";
import User from "../models/User";
import Lead from "../models/Lead";
import { getIO } from "../libs/socket";
import { assertTicketAccess } from "../middleware/canAccessTicket";
import { roleOf, isManagerRole } from "../helpers/Roles";

// Internal notes of the team inside a conversation. They are never sent to the client: no channel is called here, only the database
// and the screens of the team. A teammate called with @ gets a notice, and only teammates who can read the conversation can be called.

const uid = (req: Request) => Number(req.user.id);
const MAX = 2000;

// who can read this conversation (the people offered after @ and the only ones a note can call): the same rule as opening it
const readersOf = async (ticketId: number, ids?: number[]): Promise<User[]> => {
  const users = await User.findAll({
    where: ids ? { id: { [Op.in]: ids } } : {},
    attributes: ["id", "name", "profile", "role"],
    order: [["name", "ASC"]],
    limit: ids ? undefined : 300
  });
  const ok: User[] = [];
  for (const u of users) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await assertTicketAccess({ user: { id: String(u.id), profile: u.profile, role: roleOf(u) } } as any, ticketId, "read");
      ok.push(u);
    } catch (err) { /* this person does not see the conversation */ }
  }
  return ok;
};

const view = (n: TicketNote) => ({
  id: n.id, ticketId: n.ticketId, leadId: n.leadId, body: n.body, pinnedAt: n.pinnedAt, createdAt: n.createdAt, updatedAt: n.updatedAt,
  userId: n.userId, user: n.user ? { id: n.user.id, name: n.user.name } : null,
  mentions: (() => { try { return JSON.parse(n.mentions || "[]"); } catch (e) { return []; } })()
});
// only the people who can read the conversation hear it (libs/socket eventAllowed: "ticketNote" follows the conversation)
const emit = (ticketId: number, action: string, note: any) => getIO().to(String(ticketId)).emit("ticketNote", { action, ticketId, note });
const load = async (req: Request) => {
  const note = await TicketNote.findOne({ where: { id: req.params.noteId, ticketId: req.params.ticketId }, include: [{ model: User, attributes: ["id", "name"] }] });
  if (!note) throw new AppError("ERR_NOT_FOUND", 404);
  return note;
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const notes = await TicketNote.findAll({
    where: { ticketId: req.params.ticketId },
    include: [{ model: User, attributes: ["id", "name"] }],
    order: [["createdAt", "ASC"]],
    limit: 500
  });
  return res.json(notes.map(view));
};

// the lead of this conversation (for the quick task); null when the contact is not a lead
export const context = async (req: Request, res: Response): Promise<Response> => {
  const ticket = await Ticket.findByPk(req.params.ticketId, { attributes: ["id", "contactId"] });
  if (!ticket) throw new AppError("ERR_NO_TICKET_FOUND", 404);
  const lead = ticket.contactId ? await Lead.findOne({ where: { contactId: ticket.contactId }, attributes: ["id"], order: [["id", "DESC"]] }) : null;
  // the open tasks of this lead ("Próxima tarefa" over the conversation): only when the person may act on the lead, and only the tasks
  // the person may touch (TaskRules.canTouchTask), at most 3
  let tasks: any[] = [];
  if (lead) {
    const { assertLead } = await import("../middleware/scope");
    const { touchableOpenTasks } = await import("../services/CrmServices/TaskRules");
    if (await assertLead(req, lead.id).then(() => true, () => false)) tasks = await touchableOpenTasks(req, lead.id);
  }
  return res.json({ leadId: lead ? lead.id : null, tasks });
};

export const mentionable = async (req: Request, res: Response): Promise<Response> =>
  res.json((await readersOf(Number(req.params.ticketId))).filter(u => u.id !== uid(req)).map(u => ({ id: u.id, name: u.name })));

export const store = async (req: Request, res: Response): Promise<Response> => {
  const body = String(req.body?.body || "").trim();
  if (!body) throw new AppError("ERR_NOTE_EMPTY");
  if (body.length > MAX) throw new AppError("ERR_NOTE_TOO_LONG");
  const ticket = await Ticket.findByPk(req.params.ticketId, { attributes: ["id", "contactId"] });
  if (!ticket) throw new AppError("ERR_NO_TICKET_FOUND", 404);
  const asked = [...new Set((Array.isArray(req.body?.mentions) ? req.body.mentions : []).map(Number).filter((n: number) => Number.isInteger(n) && n > 0 && n !== uid(req)))].slice(0, 10) as number[];
  // somebody who cannot read the conversation is never called (the notice would carry what the note says)
  const called = asked.length ? await readersOf(ticket.id, asked) : [];
  const lead = ticket.contactId ? await Lead.findOne({ where: { contactId: ticket.contactId }, attributes: ["id"], order: [["id", "DESC"]] }) : null;
  const note = await TicketNote.create({ ticketId: ticket.id, leadId: lead ? lead.id : null, userId: uid(req), body, mentions: JSON.stringify(called.map(u => u.id)) } as any);
  const full = await TicketNote.findByPk(note.id, { include: [{ model: User, attributes: ["id", "name"] }] });
  const out = view(full as TicketNote);
  emit(ticket.id, "create", out);
  if (called.length) {
    const { notify } = await import("../services/NotificationServices/Notify");
    const author = full?.user?.name || "Alguém da equipe";
    await notify(called.map(u => u.id), {
      kind: "note_mention",
      title: `${author} chamou você numa conversa`,
      body: body.length > 300 ? `${body.slice(0, 297)}...` : body,
      link: `/tickets/${ticket.id}`,
      dedupeKey: `note:${note.id}`
    });
  }
  if (lead) {
    const { addActivity } = await import("../services/CrmServices/LeadCore");
    await addActivity(lead.id, uid(req), "note", `Nota interna: ${body.length > 500 ? `${body.slice(0, 497)}...` : body}`).catch(() => undefined);
  }
  return res.status(201).json(out);
};

// pin or unpin (anyone who can change the conversation); change the text (only who wrote it)
export const update = async (req: Request, res: Response): Promise<Response> => {
  const note = await load(req);
  const patch: any = {};
  if (req.body?.pinned !== undefined) patch.pinnedAt = req.body.pinned ? new Date() : null;
  if (req.body?.body !== undefined) {
    if (note.userId !== uid(req)) throw new AppError("ERR_NO_PERMISSION", 403);
    const body = String(req.body.body || "").trim();
    if (!body) throw new AppError("ERR_NOTE_EMPTY");
    if (body.length > MAX) throw new AppError("ERR_NOTE_TOO_LONG");
    patch.body = body;
  }
  await note.update(patch);
  const out = view(note);
  emit(note.ticketId, "update", out);
  return res.json(out);
};

// who wrote it, or the management
export const remove = async (req: Request, res: Response): Promise<Response> => {
  const note = await load(req);
  if (note.userId !== uid(req) && !isManagerRole(roleOf(req.user as any))) throw new AppError("ERR_NO_PERMISSION", 403);
  await note.destroy();
  emit(note.ticketId, "delete", { id: note.id });
  return res.json({ ok: true });
};
