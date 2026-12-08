import { Op } from "sequelize";

import Lead from "../../models/Lead";
import Queue from "../../models/Queue";
import Ticket from "../../models/Ticket";
import TicketEvent from "../../models/TicketEvent";
import { logger } from "../../utils/logger";
import { adminIds, coordinationIdsOfPolos, notify } from "../NotificationServices/Notify";
import UpdateTicketService from "../TicketServices/UpdateTicketService";

// NPS BAIXO VIRA AÇÃO: besides the task of the tutor and the label (Nps.ts), a score from 0 to 6 warns the coordination of the polo in the bell
// (with no coordination there, the administration) and, while the conversation is still open with nobody attending, it goes to the team: the
// robot stops, the secretary queue of the polo receives it (when there is one) and the reason "nps_baixo" stays on the conversation.
export const NPS_HANDOFF = "nps_baixo";

export interface DetractorInput { contactId: number; whatsappId?: number | null; score: number; surveyId?: number | null }

export const detractorAction = async (lead: Pick<Lead, "id" | "name" | "poloId">, input: DetractorInput): Promise<void> => {
  const ticket = await Ticket.findOne({
    where: { contactId: input.contactId, status: { [Op.in]: ["open", "pending"] }, isGroup: false, ...(input.whatsappId ? { whatsappId: input.whatsappId } : {}) } as any,
    order: [["updatedAt", "DESC"]]
  });
  const poloId = lead.poloId || (ticket?.queueId ? (await Queue.findByPk(ticket.queueId, { attributes: ["id", "poloId"] }))?.poloId : null) || null;

  const coordination = await coordinationIdsOfPolos([poloId]);
  await notify(coordination.length ? coordination : await adminIds(), {
    kind: "nps_detractor",
    level: "warning",
    title: `Nota ${input.score} na pesquisa de satisfação: ${lead.name || "aluno"}`,
    body: ticket && !ticket.userId ? "A conversa passou para a equipe. Fale com a pessoa ainda hoje." : "Fale com a pessoa ainda hoje.",
    link: ticket ? `/tickets/${ticket.id}` : `/crm?lead=${lead.id}`,
    dedupeKey: `nps-detractor:${lead.id}:${input.surveyId || new Date().toISOString().slice(0, 10)}`
  });

  if (!ticket || ticket.userId) return;
  // someone may have taken it a moment ago: only a conversation still without an attendant changes
  const [changed] = await Ticket.update(
    { aiActive: false, chatbotNodeId: -1, handoffAt: new Date(), handoffReason: NPS_HANDOFF, handoffAlerts: 0, handoffAlertedAt: null as any } as any,
    { where: { id: ticket.id, userId: { [Op.is]: null } } as any }
  );
  if (!changed) return;
  // a conversation already in a queue (e.g. Relacionamento) stays with that team; only one without a queue goes to the polo
  const queue = poloId && !ticket.queueId ? await Queue.findOne({ where: { poloId, role: "coordenacao" } as any }) : null;
  if (queue) {
    await UpdateTicketService({ ticketData: { queueId: queue.id, status: "pending" }, ticketId: ticket.id } as any).catch(err => logger.warn(`NPS: ticket ${ticket.id} not moved: ${err}`));
  }
  await TicketEvent.create({
    ticketId: ticket.id,
    type: "handoff",
    actorId: null,
    note: `Nota ${input.score} na pesquisa de satisfação: a conversa passou para a equipe${queue ? ` (fila ${(queue as any).name || "da secretaria do polo"})` : ""}.`.slice(0, 480)
  } as any).catch(err => logger.warn(`NPS handoff note not saved: ${err}`));
};
