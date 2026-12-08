import { Op } from "sequelize";

import AiAgent from "../../models/AiAgent";
import Lead from "../../models/Lead";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import TicketNote from "../../models/TicketNote";
import { robotMayTalk } from "../../helpers/AgentScope";
import { connectionsOf } from "../../helpers/AgentConnections";
import { institutionFor, legacyInstitutionId } from "../../helpers/Institution";
import { getIO } from "../../libs/socket";
import { logger } from "../../utils/logger";
import ShowTicketService from "../TicketServices/ShowTicketService";
import { observeWritesOf, observesOnly } from "./AgentOptions";
import { recordObserved } from "./CrmTools";
import { tokensToday } from "./Usage";
import { findAgentForTicket, loadHistory, respond } from "./RunAiAgent";
import { TUTORIA_SEGMENTS } from "../ChannelServices/ConnectionTeam";

// "Só acompanha": an agent that never talks to the lead. After the person stops writing, it reads the conversation (also one a person of the
// team is answering) and leaves an internal note with the answer it would give, what it perceived and whether a person should take over.
// The note is the same internal note of the team (TicketNotes, never sent to the client). The call runs as a test (no tool writes, no flow,
// no message) and is counted as a copilot suggestion, inside the daily limits of the agent.

const WAIT_MS = 20000;
const timers = new Map<number, NodeJS.Timeout>();

const prefixOf = (agent: AiAgent): string => `Agente de IA "${agent.name}" (só acompanha)`;

// the observer that serves this conversation: its queue, its connection, or every conversation (the tutoring only by queue or connection)
export const findObserverForTicket = async (ticket: Ticket): Promise<AiAgent | null> => {
  const institution = await institutionFor({ ticket });
  const legacyId = await legacyInstitutionId();
  const institutionId = institution?.id || legacyId;
  const owners: any[] = [{ institutionId }];
  if (institutionId === legacyId) owners.push({ institutionId: { [Op.is]: null } });
  const agents = (await AiAgent.findAll({ where: { active: true, [Op.or]: owners } as any, order: [["id", "ASC"]] })).filter(a => observesOnly(a.persona));
  const byQueue = agents.find(a => a.queueId && ticket.queueId && a.queueId === ticket.queueId);
  const byConn = agents.find(a => !a.queueId && connectionsOf(a).includes(ticket.whatsappId));
  if (TUTORIA_SEGMENTS.includes(String(ticket.segment || ""))) return byQueue || byConn || null;
  return byQueue || byConn || agents.find(a => !a.queueId && !connectionsOf(a).length) || null;
};

const label = (key: string): string => `${key.charAt(0).toUpperCase()}${key.slice(1).replace(/_/g, " ")}`;

// the text of the note: the suggestion (or the advice to hand over), and the data it perceived that the conversation did not have yet
export const noteOf = (agent: AiAgent, result: { text: string; handoff: boolean; unknown: boolean; collected?: Record<string, string> }, known: Record<string, string> = {}): string => {
  const text = String(result.text || "").replace("[HANDOFF]", "").replace("[DESCONHECIDO]", "").trim();
  const seen = Object.entries(result.collected || {}).filter(([k, v]) => v && String(known[k] || "") !== String(v)).map(([k, v]) => `${label(k)}: ${v}`);
  return [
    prefixOf(agent),
    result.handoff ? "O agente sugere que uma pessoa da equipe assuma a conversa." : null,
    result.unknown ? "O agente não achou a resposta na base de conhecimento: confira antes de responder." : null,
    text && !result.handoff && !result.unknown ? `Sugestão de resposta:\n${text}` : null,
    seen.length ? `Dados percebidos: ${seen.join("; ")}` : null
  ].filter(Boolean).join("\n").slice(0, 2000);
};

// one reading of the conversation; true when a note was written
export const observeTicket = async (ticketId: number): Promise<boolean> => {
  const ticket = await ShowTicketService(ticketId);
  if (ticket.status === "closed" || !robotMayTalk(ticket)) return false;
  const agent = await findObserverForTicket(ticket);
  if (!agent) return false;
  // an agent that answers is already talking here: a note on top of it would only cost
  if (ticket.aiActive && (await findAgentForTicket(ticket))) return false;
  if (agent.dailyTokenCap > 0 && (await tokensToday(agent.id)) >= agent.dailyTokenCap) return false;
  const inbound = await Message.findOne({ where: { ticketId, fromMe: false, isDeleted: false }, order: [["createdAt", "DESC"], ["id", "DESC"]] });
  if (!inbound) return false;
  // one note per new message of the person
  const last = await TicketNote.findOne({ where: { ticketId, userId: { [Op.is]: null }, body: { [Op.like]: `${prefixOf(agent)}%` } } as any, order: [["createdAt", "DESC"]], attributes: ["id", "createdAt"] });
  if (last && new Date(last.createdAt).getTime() >= new Date(inbound.createdAt).getTime()) return false;
  const history = await loadHistory(ticket, 30);
  if (!history.length || history[history.length - 1].role !== "user") return false;
  const result = await respond(agent, {
    ticket, history, summary: ticket.aiSummary, collected: ticket.aiSlots, sandbox: true, usageKind: "copilot", accountingTicketId: ticket.id
  });
  // "Gravar no CRM o que perceber": only empty fields of the lead and the allowed tags (CrmTools.recordObserved); never a message
  const written = observeWritesOf(agent.persona)
    ? await recordObserved(ticket, agent, (result.collected || {}) as Record<string, string>, (result as any).toolLog || []).catch(err => { logger.warn(`AI observer CRM write on ticket ${ticketId}: ${err}`); return [] as string[]; })
    : [];
  const body = [noteOf(agent, result, (ticket.aiSlots || {}) as Record<string, string>), written.length ? `Gravado no CRM: ${written.join(", ")}` : null].filter(Boolean).join("\n").slice(0, 2000);
  const lead = ticket.contactId ? await Lead.findOne({ where: { contactId: ticket.contactId }, attributes: ["id"], order: [["id", "DESC"]] }) : null;
  const note = await TicketNote.create({ ticketId, leadId: lead ? lead.id : null, userId: null, body, mentions: "[]" } as any);
  getIO().to(String(ticketId)).emit("ticketNote", {
    action: "create", ticketId,
    note: { id: note.id, ticketId, leadId: lead ? lead.id : null, body, pinnedAt: null, createdAt: note.createdAt, updatedAt: note.createdAt, userId: null, user: null, mentions: [] }
  });
  return true;
};

// whether any agent is in "só acompanha" (read at most once a minute: most installations have none, and then nothing is scheduled)
let known: { at: number; any: boolean } | null = null;
const anyObserver = async (): Promise<boolean> => {
  if (known && Date.now() - known.at < 60000) return known.any;
  const agents = await AiAgent.findAll({ where: { active: true }, attributes: ["id", "persona"] });
  known = { at: Date.now(), any: agents.some(a => observesOnly(a.persona)) };
  return known.any;
};

// after the person stops writing (a burst is read once); any failure stays in the log, the conversation is never touched
export const observeLater = async (ticketId: number): Promise<void> => {
  if (!(await anyObserver().catch(() => false))) return;
  const previous = timers.get(ticketId);
  if (previous) clearTimeout(previous);
  timers.set(ticketId, setTimeout(() => {
    timers.delete(ticketId);
    observeTicket(ticketId).catch(err => logger.warn(`AI observer on ticket ${ticketId}: ${(err as Error)?.message || err}`));
  }, WAIT_MS));
};
