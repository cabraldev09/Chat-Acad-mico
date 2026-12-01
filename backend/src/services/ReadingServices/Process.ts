import { QueryTypes } from "sequelize";

import sequelize from "../../database";
import ConversationReading from "../../models/ConversationReading";
import { logger } from "../../utils/logger";
import { skippedSteps } from "../AnalyticsServices/ProcessSummary";

// THE SALES PROCESS OF A CONVERSATION READ BY THE AI, from its facts (no AI): which steps of the team's process were done (the same check of
// the copilot: Process.readConversation, the proposal and the form of the CRM) and which were skipped (a required step not done while a later
// one was). It is kept as the picture of the conversation for Estatísticas and Meu desempenho (CopilotSnapshots, in the name of the consultant
// of the conversation and on the day of its last message), and the skipped steps are written in the history of the lead.
export const recordProcess = async (reading: ConversationReading): Promise<{ feitas: string[]; puladas: string[] } | null> => {
  const Ticket = (await import("../../models/Ticket")).default;
  const ticket = await Ticket.findByPk(reading.ticketId);
  if (!ticket) return null;
  const { configOf } = await import("../CopilotServices/Settings");
  const settings = await configOf();
  const { copilotOf } = await import("../CommercialServices/Process");
  const copilot = await copilotOf(ticket, settings);
  const feitas = copilot.steps.filter(s => s.done).map(s => s.key);
  const puladas = skippedSteps(settings.steps, feitas);
  const { saveSnapshot } = await import("../AnalyticsServices/ProcessMetrics");
  await saveSnapshot({ id: ticket.id, userId: reading.userId || ticket.userId || null } as any, copilot);
  // the period of the picture is the conversation's (its last message), not the day it was read
  await sequelize.query(`UPDATE "CopilotSnapshots" SET "updatedAt" = :at WHERE "ticketId" = :id`, { replacements: { at: ticket.lastMessageAt || new Date(), id: ticket.id }, type: QueryTypes.UPDATE });
  if (puladas.length && copilot.leadId) {
    const labelOf = new Map(settings.steps.map(s => [s.key, s.label]));
    const { addActivity } = await import("../CrmServices/LeadCore");
    await addActivity(copilot.leadId, null, "system", `Processo de vendas nesta conversa: faltou ${puladas.map(k => labelOf.get(k) || k).join(", ")}.`)
      .catch(err => logger.warn(`Leitura: processo do lead ${copilot.leadId}: ${err}`));
  }
  return { feitas, puladas };
};
