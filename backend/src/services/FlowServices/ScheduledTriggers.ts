import { Op, QueryTypes } from "sequelize";

import sequelize from "../../database";
import { getAppTz } from "../../helpers/AppTime";
import { getSetting } from "../../helpers/AppSettings";
import AutomationTrigger from "../../models/AutomationTrigger";
import ChatFlow from "../../models/ChatFlow";
import Contact from "../../models/Contact";
import Whatsapp from "../../models/Whatsapp";
import { logger } from "../../utils/logger";
import { assertCanSend } from "../CrmServices/RetentionLog";
import { startFlowForTicket } from "./Runner";
import { DatetimeConfig, dueSlot } from "./TriggerSchedule";
import { firstActionIsTemplate, parseGraph } from "./Graph";

// The trigger "Data e hora": at the chosen time (once, or every chosen weekday) the flow starts on the open conversation of each lead of
// the stage and/or tag (and polo). The time slot is claimed in the database before anything is sent, so the same slot never runs twice,
// even with two servers or after a restart. Every lead goes through the same checks as the automatic messages of the retention area
// (assertCanSend): who asked to stop, the safe mode and the daily ceiling of the QR Code numbers, and the 24 h of the official API (a flow
// that sends free text skips a lead outside the window; a flow whose first block is an approved template reaches them).

const parse = (raw: string): DatetimeConfig => {
  try {
    return JSON.parse(raw || "{}");
  } catch (e) {
    return {};
  }
};

// the leads of the trigger with an open (or waiting) conversation that is not in the middle of another flow
const audience = async (c: DatetimeConfig, cap: number): Promise<Array<{ leadId: number; ticketId: number; contactId: number; whatsappId: number }>> =>
  (sequelize.query(
    `SELECT DISTINCT ON (l.id) l.id AS "leadId", t.id AS "ticketId", t."contactId", t."whatsappId"
       FROM "Leads" l
       JOIN "Contacts" ct ON ct.id = l."contactId" AND ct."optOut" IS NOT TRUE
       JOIN "Tickets" t ON t."contactId" = l."contactId" AND t.status IN ('open', 'pending') AND t."isGroup" = false AND t."isHistorical" = false
      WHERE l."isHistorical" = false
        AND (:stageId = 0 OR l."stageId" = :stageId)
        AND (:tagId = 0 OR EXISTS (SELECT 1 FROM "LeadTags" lt WHERE lt."leadId" = l.id AND lt."tagId" = :tagId))
        AND (:poloId = 0 OR l."poloId" = :poloId)
        AND NOT EXISTS (SELECT 1 FROM "ChatFlowRuns" r WHERE r."ticketId" = t.id AND r.status IN ('waiting', 'delayed'))
      ORDER BY l.id, t."updatedAt" DESC
      LIMIT :cap`,
    { replacements: { stageId: Number(c.stageId) || 0, tagId: Number(c.tagId) || 0, poloId: Number(c.poloId) || 0, cap }, type: QueryTypes.SELECT }
  ) as any);

const runOne = async (trigger: AutomationTrigger, now: Date): Promise<number> => {
  const config = parse(trigger.config);
  const since = trigger.lastRunAt && trigger.lastRunAt > trigger.createdAt ? trigger.lastRunAt : trigger.createdAt;
  const slot = dueSlot(config, now, getAppTz(), since);
  if (!slot) return 0;
  // the slot is taken before anything else: whoever updates the row runs it, nobody else
  const [claimed] = await AutomationTrigger.update({ lastRunAt: now } as any, {
    where: { id: trigger.id, active: true, [Op.or]: [{ lastRunAt: { [Op.is]: null } }, { lastRunAt: { [Op.lt]: slot } }] } as any
  });
  if (!claimed) return 0;
  const flow = trigger.flowId ? await ChatFlow.findByPk(trigger.flowId) : null;
  if (!flow || flow.status !== "published") {
    logger.info(`Gatilho ${trigger.id} (data e hora): o fluxo não está publicado; o horário passou sem envio`);
    return 0;
  }
  const cap = Math.max(1, Math.min(2000, Number(await getSetting("flow_datetime_max_leads", "200")) || 200));
  const leads = await audience(config, cap);
  const allowTemplate = firstActionIsTemplate(parseGraph(flow.published));
  let started = 0;
  for (const l of leads) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const [contact, whatsapp] = await Promise.all([Contact.findByPk(l.contactId), Whatsapp.findByPk(l.whatsappId)]);
      if (!contact || !whatsapp) continue;
      try {
        // eslint-disable-next-line no-await-in-loop
        await assertCanSend(contact, whatsapp, { allowTemplate });
      } catch (_) {
        // opted out, window closed, daily ceiling or a number in safe mode that never talked to this person: skipped
        continue;
      }
      // eslint-disable-next-line no-await-in-loop
      if (await startFlowForTicket(flow.id, l.ticketId)) started += 1;
    } catch (err) {
      logger.warn(`Gatilho ${trigger.id} (data e hora): o fluxo não começou no lead ${l.leadId}: ${(err as Error).message}`);
    }
  }
  await AutomationTrigger.update({ runCount: sequelize.literal(`"runCount" + ${started}`) } as any, { where: { id: trigger.id } });
  logger.info(`Gatilho ${trigger.id} (data e hora): ${started} de ${leads.length} lead(s) receberam o fluxo`);
  return started;
};

export const runDatetimeTriggers = async (now: Date = new Date()): Promise<number> => {
  const triggers = await AutomationTrigger.findAll({ where: { event: "datetime", active: true, flowId: { [Op.ne]: null } } as any });
  let total = 0;
  for (const t of triggers) {
    try {
      // eslint-disable-next-line no-await-in-loop
      total += await runOne(t, now);
    } catch (err) {
      logger.warn(`Gatilho ${t.id} (data e hora) falhou: ${(err as Error).message}`);
    }
  }
  return total;
};
