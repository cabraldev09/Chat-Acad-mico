import { QueryTypes } from "sequelize";

import sequelize from "../../database";
import { portable } from "../../helpers/sqlDialect";
import { isQueueMode } from "../../helpers/LeadQueue";
import { logger } from "../../utils/logger";
import { Change, FIELD, MAX_LEADS_PER_CALL, RULE_LABEL, Rule } from "./ReorganizeRules";

export { RULES, RULE_LABEL, MAX_LEADS_PER_CALL, summaryOf, tokenOf, tokenOfRule } from "./ReorganizeRules";
export type { Change, Rule } from "./ReorganizeRules";

// Reorganizing the portfolio that exists (CRM-D): the leads made before the real dates (CRM-B) and the author of each message (CRM-A)
// get what the conversations already prove. Always in two steps: a preview that changes nothing, then the same list applied with the
// owner's ok (one token per rule: if the data of a rule changed meanwhile, that rule is not applied). Nothing is ever deleted; every change
// goes to the activity of the lead, with the value before, which is the way back.
const LIMIT = 5000;

const rows = async (sql: string): Promise<any[]> => (await sequelize.query(portable(sql), { type: QueryTypes.SELECT })) as any[];

// a message written by a person of the team (on the system or on the phone of a number by QR Code), never the system nor the bot
const PERSON_MSG = `m.fromMe = true AND m.authorUserId > 0 AND left(COALESCE(m.body, ''), 1) <> chr(8206)`;
// a real contact: what the person wrote, or what someone of the team wrote (not an automatic message)
const REAL_MSG = `(m.fromMe = false OR (COALESCE(m.authorUserId, -1) <> 0 AND left(COALESCE(m.body, ''), 1) <> chr(8206)))`;
const OF_CONTACT = `FROM Messages m JOIN Tickets t ON t.id = m.ticketId WHERE t.contactId = l.contactId AND t.isGroup = false`;
const DIGITS_ONLY = `'^[+0-9 ().-]*$'`;
// who may receive a lead by this rule: a person of the commercial side (consultant or coordination, never the administrator nor the
// tutoring), active and receiving leads, who belongs to the polo of the lead (a lead with no polo yet may go to anyone of them)
const COMMERCIAL_OWNER = `u.profile <> 'admin' AND (u.role IN ('consultor', 'coordenacao') OR u.role IS NULL OR u.role = '') AND COALESCE(u.acceptsNewTickets, true) = true
  AND (x.poloId IS NULL OR EXISTS (SELECT 1 FROM PoloMembers pm WHERE pm.userId = u.id AND pm.poloId = x.poloId))`;

export const planReorganize = async (): Promise<Change[]> => {
  const firstContact = await rows(`SELECT x.id, x.name, x.depois FROM (
      SELECT l.id, l.name, (SELECT MIN(m.createdAt) ${OF_CONTACT} AND ${PERSON_MSG}
          AND m.createdAt >= COALESCE(l.firstMessageAt, l.createdAt - INTERVAL '3650 days')) AS depois
      FROM Leads l WHERE l.firstContactAt IS NULL AND l.isHistorical = false) x
    WHERE x.depois IS NOT NULL ORDER BY x.id LIMIT ${LIMIT}`);
  const lastContact = await rows(`SELECT x.id, x.name, x.antes, x.depois FROM (
      SELECT l.id, l.name, l.lastContactAt AS antes, (SELECT MAX(m.createdAt) ${OF_CONTACT} AND ${REAL_MSG}) AS depois
      FROM Leads l JOIN LeadStages s ON s.id = l.stageId WHERE l.isHistorical = false AND s.type = 'open') x
    WHERE x.depois IS NOT NULL AND (x.antes IS NULL OR x.depois > x.antes + INTERVAL '1 minute') ORDER BY x.id LIMIT ${LIMIT}`);
  // the owner of the number by QR Code the person wrote to (not an attendance number with the AI first), when the lead has no owner or its
  // owner never wrote to this person: the round robin gave it to someone who did not work it. With the common queue on, nobody "owns" a
  // lead by the round robin: the rule does nothing there.
  const owner = (await isQueueMode()) ? [] : await rows(`SELECT x.id, x.name, x.antes, x.depois, u.name AS toName FROM (
      SELECT l.id, l.name, l.poloId, l.ownerId AS antes,
        (SELECT w.ownerId FROM Tickets t JOIN Whatsapps w ON w.id = t.whatsappId WHERE t.contactId = l.contactId AND t.isGroup = false
           AND w.channel = 'whatsapp' AND w.ownerId IS NOT NULL AND COALESCE(w.aiFirst, false) = false ORDER BY t.updatedAt DESC LIMIT 1) AS depois,
        EXISTS (SELECT 1 ${OF_CONTACT} AND m.fromMe = true AND m.authorUserId = l.ownerId) AS ownerWrote
      FROM Leads l JOIN LeadStages s ON s.id = l.stageId WHERE l.isHistorical = false AND l.enrolledAt IS NULL AND s.type = 'open') x
    JOIN Users u ON u.id = x.depois
    WHERE x.depois IS NOT NULL AND x.depois <> COALESCE(x.antes, 0) AND (x.antes IS NULL OR x.ownerWrote = false) AND ${COMMERCIAL_OWNER}
    ORDER BY x.id LIMIT ${LIMIT}`);
  const name = await rows(`SELECT l.id, l.name AS antes, c.name AS depois FROM Leads l JOIN Contacts c ON c.id = l.contactId
    WHERE l.isHistorical = false AND l.enrolledAt IS NULL AND (l.name IS NULL OR btrim(l.name) = '' OR l.name ~ ${DIGITS_ONLY})
      AND c.name IS NOT NULL AND btrim(c.name) <> '' AND c.name !~ ${DIGITS_ONLY}
    ORDER BY l.id LIMIT ${LIMIT}`);
  const date = (v: any) => (v ? new Date(v).toISOString() : null);
  return [
    ...firstContact.map(r => ({ rule: "primeiro_contato" as Rule, leadId: Number(r.id), name: r.name, from: null, to: date(r.depois) })),
    ...lastContact.map(r => ({ rule: "ultimo_contato" as Rule, leadId: Number(r.id), name: r.name, from: date(r.antes), to: date(r.depois) })),
    ...owner.map(r => ({ rule: "dono" as Rule, leadId: Number(r.id), name: r.name, from: r.antes ? Number(r.antes) : null, to: Number(r.depois), toLabel: r.toName })),
    ...name.map(r => ({ rule: "nome" as Rule, leadId: Number(r.id), name: r.antes || "", from: r.antes || null, to: r.depois }))
  ];
};

// the value of the lead as it is now, in the shape of the plan (so "is it still the one that was read?" is a plain comparison)
const currentOf = (rule: Rule, lead: any): any => {
  const v = lead.get(FIELD[rule]);
  if (rule === "primeiro_contato" || rule === "ultimo_contato") return v ? new Date(v).toISOString() : null;
  if (rule === "dono") return v ? Number(v) : null;
  return v || null;
};

export interface ApplyResult { leads: number; changes: number; skipped: Array<{ leadId: number; rule: Rule; reason: string }>; remaining: number }

// applies the chosen rules of a preview: one transaction per lead (the change and its activity together), written only if the lead still
// has the value that was read (nobody changed it meanwhile), a failure of one lead never stops the others, at most MAX_LEADS_PER_CALL leads
// per call. The owner changes through the same path as the screen (the history for /eventos, the tasks of the previous owner, the polo, the
// score, the screens and the webhook).
export const applyReorganize = async (changes: Change[], rules: Rule[], actorId: number): Promise<ApplyResult> => {
  const Lead = (await import("../../models/Lead")).default;
  const LeadActivity = (await import("../../models/LeadActivity")).default;
  const chosen = changes.filter(c => rules.includes(c.rule));
  const byLead = new Map<number, Change[]>();
  chosen.forEach(c => byLead.set(c.leadId, [...(byLead.get(c.leadId) || []), c]));
  const ids = [...byLead.keys()];
  const batch = ids.slice(0, MAX_LEADS_PER_CALL);
  const skipped: ApplyResult["skipped"] = [];
  let applied = 0;
  let leads = 0;
  for (const leadId of batch) {
    const list = byLead.get(leadId) || [];
    try {
      /* eslint-disable no-await-in-loop */
      const done: Change[] = await sequelize.transaction(async transaction => {
        const lead = await Lead.findByPk(leadId, { transaction, lock: transaction.LOCK.UPDATE });
        if (!lead) { list.forEach(c => skipped.push({ leadId, rule: c.rule, reason: "sem_lead" })); return []; }
        const ok: Change[] = [];
        for (const c of list) {
          // only if it is still what the preview read (a date compared as the instant it is)
          const now = currentOf(c.rule, lead);
          const same = c.rule === "primeiro_contato" || c.rule === "ultimo_contato"
            ? (now === null ? c.from === null : c.from !== null && +new Date(now) === +new Date(c.from))
            : now === (c.from === undefined ? null : c.from);
          if (!same) { skipped.push({ leadId, rule: c.rule, reason: "mudou" }); continue; }
          lead.set(FIELD[c.rule], c.rule === "primeiro_contato" || c.rule === "ultimo_contato" ? new Date(c.to) : c.to);
          ok.push(c);
        }
        if (!ok.length) return [];
        await lead.save({ transaction });
        await LeadActivity.create({
          leadId, userId: actorId, type: "system",
          body: `Reorganização da carteira: ${ok.map(c => RULE_LABEL[c.rule].toLowerCase()).join("; ")}.`,
          meta: JSON.stringify({ reorganizacao: ok.map(c => ({ regra: c.rule, antes: c.from, depois: c.to })) })
        } as any, { transaction });
        return ok;
      });
      if (!done.length) continue;
      leads += 1;
      applied += done.length;
      // what the normal path does after a change of owner or name (outside the transaction: they read the lead and tell the screens)
      const lead = await Lead.findByPk(leadId);
      if (lead) {
        const { logChanges } = await import("./ChangeLog");
        const ownerChange = done.find(c => c.rule === "dono");
        const nameChange = done.find(c => c.rule === "nome");
        if (ownerChange) {
          const { settleLeadPolo } = await import("../PoloServices/LeadPolo");
          const { syncHandoffTasks } = await import("./HandoffTasks");
          await settleLeadPolo(lead, { placeChanged: false }).catch(err => logger.warn(`Reorganizar: polo do lead ${leadId}: ${err}`));
          await syncHandoffTasks(lead.contactId, ownerChange.from).catch(() => undefined);
          await logChanges(leadId, actorId, { ownerId: { from: ownerChange.from, to: ownerChange.to } }, "sistema", `Responsável: ${ownerChange.toLabel || ownerChange.to} (reorganização da carteira)`);
        }
        if (nameChange) await logChanges(leadId, actorId, { name: { from: nameChange.from, to: nameChange.to } }, "sistema", "Nome da agenda no lugar do número (reorganização da carteira)");
        const { rescore, loadLead } = await import("./LeadCore");
        await rescore(lead).catch(() => undefined);
        const fresh = await loadLead(leadId);
        const { getIO } = await import("../../libs/socket");
        getIO().emit("lead", { action: "update", lead: fresh });
        const dispatchWebhook = (await import("../WebhookServices/DispatchWebhook")).default;
        await dispatchWebhook("lead.updated", { id: leadId, name: (fresh as any)?.name, stage: (fresh as any)?.stage?.name }).catch(() => undefined);
      }
      /* eslint-enable no-await-in-loop */
    } catch (err) {
      list.forEach(c => skipped.push({ leadId, rule: c.rule, reason: "erro" }));
      logger.warn(`Reorganizar: lead ${leadId}: ${(err as Error).message}`);
    }
  }
  return { leads, changes: applied, skipped, remaining: Math.max(0, ids.length - batch.length) };
};
