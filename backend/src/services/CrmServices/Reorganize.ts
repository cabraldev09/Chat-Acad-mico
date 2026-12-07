import { QueryTypes } from "sequelize";

import sequelize from "../../database";
import { portable } from "../../helpers/sqlDialect";
import Lead from "../../models/Lead";
import { Change, FIELD, RULE_LABEL, Rule } from "./ReorganizeRules";

export { RULES, RULE_LABEL, summaryOf, tokenOf } from "./ReorganizeRules";
export type { Change, Rule } from "./ReorganizeRules";

// Reorganizing the portfolio that exists (CRM-D): the leads made before the real dates (CRM-B) and the author of each message (CRM-A)
// get what the conversations already prove. Always in two steps: a preview that changes nothing, then the same list applied with the
// owner's ok (the token of the preview: if the data changed meanwhile, nothing is applied). Nothing is ever deleted; every change goes
// to the activity of the lead.
const LIMIT = 5000;

const rows = async (sql: string): Promise<any[]> => (await sequelize.query(portable(sql), { type: QueryTypes.SELECT })) as any[];

// a message written by a person of the team (on the system or on the phone of a number by QR Code), never the system nor the bot
const PERSON_MSG = `m.fromMe = true AND m.authorUserId > 0 AND left(COALESCE(m.body, ''), 1) <> chr(8206)`;
// a real contact: what the person wrote, or what someone of the team wrote (not an automatic message)
const REAL_MSG = `(m.fromMe = false OR (COALESCE(m.authorUserId, -1) <> 0 AND left(COALESCE(m.body, ''), 1) <> chr(8206)))`;
const OF_CONTACT = `FROM Messages m JOIN Tickets t ON t.id = m.ticketId WHERE t.contactId = l.contactId AND t.isGroup = false`;
const DIGITS_ONLY = `'^[+0-9 ().-]*$'`;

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
  // owner never wrote to this person: the round robin gave it to someone who did not work it
  const owner = await rows(`SELECT x.id, x.name, x.antes, x.depois, u.name AS toName FROM (
      SELECT l.id, l.name, l.ownerId AS antes,
        (SELECT w.ownerId FROM Tickets t JOIN Whatsapps w ON w.id = t.whatsappId WHERE t.contactId = l.contactId AND t.isGroup = false
           AND w.channel = 'whatsapp' AND w.ownerId IS NOT NULL AND COALESCE(w.aiFirst, false) = false ORDER BY t.updatedAt DESC LIMIT 1) AS depois,
        EXISTS (SELECT 1 ${OF_CONTACT} AND m.fromMe = true AND m.authorUserId = l.ownerId) AS ownerWrote
      FROM Leads l JOIN LeadStages s ON s.id = l.stageId WHERE l.isHistorical = false AND l.enrolledAt IS NULL AND s.type = 'open') x
    JOIN Users u ON u.id = x.depois
    WHERE x.depois IS NOT NULL AND x.depois <> COALESCE(x.antes, 0) AND (x.antes IS NULL OR x.ownerWrote = false) ORDER BY x.id LIMIT ${LIMIT}`);
  const name = await rows(`SELECT l.id, l.name AS antes, c.name AS depois FROM Leads l JOIN Contacts c ON c.id = l.contactId
    WHERE (l.name IS NULL OR btrim(l.name) = '' OR l.name ~ ${DIGITS_ONLY}) AND c.name IS NOT NULL AND btrim(c.name) <> '' AND c.name !~ ${DIGITS_ONLY}
    ORDER BY l.id LIMIT ${LIMIT}`);
  const date = (v: any) => (v ? new Date(v).toISOString() : null);
  return [
    ...firstContact.map(r => ({ rule: "primeiro_contato" as Rule, leadId: Number(r.id), name: r.name, from: null, to: date(r.depois) })),
    ...lastContact.map(r => ({ rule: "ultimo_contato" as Rule, leadId: Number(r.id), name: r.name, from: date(r.antes), to: date(r.depois) })),
    ...owner.map(r => ({ rule: "dono" as Rule, leadId: Number(r.id), name: r.name, from: r.antes ? Number(r.antes) : null, to: Number(r.depois), toLabel: r.toName })),
    ...name.map(r => ({ rule: "nome" as Rule, leadId: Number(r.id), name: r.antes || "", from: r.antes || null, to: r.depois }))
  ];
};

// applies the chosen rules of a preview; one activity per lead with what changed
export const applyReorganize = async (changes: Change[], rules: Rule[], actorId: number): Promise<{ leads: number; changes: number }> => {
  const chosen = changes.filter(c => rules.includes(c.rule));
  const byLead = new Map<number, Change[]>();
  chosen.forEach(c => byLead.set(c.leadId, [...(byLead.get(c.leadId) || []), c]));
  const { addActivity } = await import("./LeadCore");
  let applied = 0;
  for (const [leadId, list] of byLead) {
    /* eslint-disable no-await-in-loop */
    const lead = await Lead.findByPk(leadId);
    if (!lead) continue;
    const patch: Record<string, any> = {};
    list.forEach(c => { patch[FIELD[c.rule]] = c.rule === "primeiro_contato" || c.rule === "ultimo_contato" ? new Date(c.to) : c.to; });
    lead.set(patch);
    await lead.update(patch);
    applied += list.length;
    await addActivity(lead.id, actorId, "system", `Reorganização da carteira: ${list.map(c => RULE_LABEL[c.rule].toLowerCase()).join("; ")}.`, { reorganizacao: list.map(c => ({ regra: c.rule, antes: c.from, depois: c.to })) });
    /* eslint-enable no-await-in-loop */
  }
  return { leads: byLead.size, changes: applied };
};
