import { QueryTypes, Transaction } from "sequelize";
import sequelize from "../../database";
import Lead from "../../models/Lead";
import AppError from "../../errors/AppError";
import { getIO } from "../../libs/socket";
import { legacyInstitutionId } from "../../helpers/Institution";
import { addActivity, emitLead, leadPayload, loadLead, rescore } from "./LeadCore";
import { syncNextFollowUp } from "./FollowUp";
import dispatchWebhook from "../WebhookServices/DispatchWebhook";

// Joining duplicated leads (the same person that came in twice: by the phone with and without the ninth digit, the e-mail or the CPF).
// One lead stays; for each field the person chose which lead gives the value; everything that hangs on the others (conversations,
// tasks, activities, proposals, payments, documents, readings, tags...) moves to the one that stays, and the others are removed.
// The history of the lead that stays says what was joined (names, phones and e-mails, never the CPF).

export const MAX_MERGE = 5;
// the fields a person chooses, one lead per field; the rest of the lead that stays is kept, and the dates take the earliest/latest
export const MERGE_FIELDS = ["name", "phone", "email", "cpf", "city", "state", "courseId", "ownerId", "stageId", "poloId", "source", "modality", "shift", "entryTerm"] as const;
export type MergeField = typeof MERGE_FIELDS[number];
// a field brings its companions: the sealed CPF with its hash, the stage with what says won or lost
const COMPANIONS: Partial<Record<MergeField, string[]>> = {
  cpf: ["cpf", "cpfHash"],
  stageId: ["stageId", "wonAt", "lostAt", "lostReason", "lostNote"],
  poloId: ["poloId", "poloSource"],
  courseId: ["courseId", "courseLevel"],
  city: ["city", "state"]
};
// tables where a lead has at most one row (or one per name/event): the row of the lead that stays wins, the others are dropped with their lead
const ONE_PER_LEAD = new Set(["LeadCommercials", "AffiliateBonuses"]);

const q = (sql: string, replacements: any, transaction?: Transaction) => sequelize.query(sql, { replacements, transaction, type: QueryTypes.SELECT }) as Promise<any[]>;
const run = (sql: string, replacements: any, transaction: Transaction) => sequelize.query(sql, { replacements, transaction });

// the same key as the index leads_phone_key_idx: DDD + the last 8 digits (with or without the ninth digit and the 55)
const PHONE_KEY = `CASE WHEN l.phone LIKE '55%' AND length(l.phone) IN (12, 13) THEN substr(l.phone, 3, 2) || right(l.phone, 8) ELSE l.phone END`;

// groups of leads that look like the same person, inside what the person may see (scopeSql: an extra condition on the alias l)
export const duplicateGroups = async (scopeSql: string, replacements: any = {}, onlyLeadId?: number): Promise<number[][]> => {
  const legacy = await legacyInstitutionId();
  const rows = await q(
    `WITH keys AS (
       SELECT l.id, COALESCE(l."institutionId", :legacy) AS inst, 'p:' || ${PHONE_KEY} AS k FROM "Leads" l WHERE l.phone IS NOT NULL AND length(l.phone) >= 10 ${scopeSql}
       UNION ALL SELECT l.id, COALESCE(l."institutionId", :legacy), 'e:' || lower(l.email) FROM "Leads" l WHERE l.email IS NOT NULL AND l.email <> '' ${scopeSql}
       UNION ALL SELECT l.id, COALESCE(l."institutionId", :legacy), 'c:' || l."cpfHash" FROM "Leads" l WHERE l."cpfHash" IS NOT NULL ${scopeSql}
     )
     SELECT array_agg(DISTINCT id) AS ids FROM keys
     ${onlyLeadId ? `WHERE (k, inst) IN (SELECT k, inst FROM keys WHERE id = :onlyLeadId)` : ""}
     GROUP BY k, inst HAVING COUNT(DISTINCT id) > 1 LIMIT 500`,
    { ...replacements, legacy: legacy ?? 0, onlyLeadId: onlyLeadId ?? null }
  );
  // a lead that shares the phone with one lead and the e-mail with another: the three are one group
  const parent = new Map<number, number>();
  const find = (x: number): number => { const p = parent.get(x) ?? x; if (p === x) return x; const r = find(p); parent.set(x, r); return r; };
  rows.forEach(r => {
    const ids: number[] = (Array.isArray(r.ids) ? r.ids : String(r.ids).replace(/[{}]/g, "").split(",")).map(Number);
    ids.forEach(id => { if (!parent.has(id)) parent.set(id, id); });
    ids.slice(1).forEach(id => parent.set(find(id), find(ids[0])));
  });
  const groups = new Map<number, number[]>();
  [...parent.keys()].forEach(id => { const r = find(id); groups.set(r, [...(groups.get(r) || []), id]); });
  return [...groups.values()].map(g => g.sort((a, b) => a - b)).sort((a, b) => b[0] - a[0]);
};

export interface MergeInput {
  keepId: number;
  ids: number[];
  // field -> the id of the lead whose value stays (missing = the lead that stays)
  choices?: Partial<Record<MergeField, number>>;
  actorId: number;
}

export const mergeLeads = async ({ keepId, ids, choices = {}, actorId }: MergeInput): Promise<Lead> => {
  const all = [...new Set([keepId, ...ids].map(Number))].filter(n => Number.isInteger(n) && n > 0);
  if (all.length < 2) throw new AppError("ERR_MERGE_NEEDS_TWO");
  if (all.length > MAX_MERGE) throw new AppError("ERR_MERGE_TOO_MANY");
  const drops = all.filter(id => id !== Number(keepId));
  const leads = await Lead.findAll({ where: { id: all } });
  if (leads.length !== all.length) throw new AppError("ERR_LEAD_NOT_FOUND", 404);
  // two enrollments are two records of the institution: joining them would lose one
  const enrolled = leads.filter(l => (l as any).enrolledAt);
  if (enrolled.length > 1) throw new AppError("ERR_MERGE_TWO_ENROLLED");
  if (enrolled.length === 1 && enrolled[0].id !== Number(keepId)) throw new AppError("ERR_MERGE_KEEP_ENROLLED");
  const snapshot = leads.filter(l => drops.includes(l.id)).map(l => ({ id: l.id, name: l.name, phone: (l as any).phone || null, email: (l as any).email || null }));

  await sequelize.transaction(async t => {
    // the fields chosen from another lead
    for (const field of MERGE_FIELDS) {
      const from = Number((choices as any)[field]);
      if (!from || from === Number(keepId) || !all.includes(from)) continue;
      const cols = COMPANIONS[field] || [field];
      const set = cols.map(c => `"${c}" = s."${c}"`).join(", ");
      // eslint-disable-next-line no-await-in-loop
      await run(`UPDATE "Leads" k SET ${set} FROM "Leads" s WHERE k.id = :keep AND s.id = :from`, { keep: keepId, from }, t);
    }
    // the dates: when the person first came and was first answered (earliest), the last contact (latest); the contact if the one that stays has none
    await run(
      `UPDATE "Leads" k SET
         "createdAt" = LEAST(k."createdAt", o."createdAt"),
         "firstMessageAt" = LEAST(k."firstMessageAt", o."firstMessageAt"),
         "firstContactAt" = LEAST(k."firstContactAt", o."firstContactAt"),
         "consentAt" = LEAST(k."consentAt", o."consentAt"),
         "lastContactAt" = GREATEST(k."lastContactAt", o."lastContactAt"),
         "lastInboundAt" = GREATEST(k."lastInboundAt", o."lastInboundAt"),
         "contactId" = COALESCE(k."contactId", o."contactId")
       FROM (SELECT MIN("createdAt") AS "createdAt", MIN("firstMessageAt") AS "firstMessageAt", MIN("firstContactAt") AS "firstContactAt", MIN("consentAt") AS "consentAt",
                    MAX("lastContactAt") AS "lastContactAt", MAX("lastInboundAt") AS "lastInboundAt", MIN("contactId") AS "contactId"
             FROM "Leads" WHERE id IN (:drops)) o
       WHERE k.id = :keep`,
      { keep: keepId, drops },
      t
    );
    // everything that hangs on the others moves to the one that stays
    const tables = (await q(
      `SELECT table_name AS t FROM information_schema.columns WHERE table_schema = current_schema() AND column_name = 'leadId' AND table_name <> 'Leads'`,
      {},
      t
    )).map(r => String(r.t));
    for (const table of tables) {
      const T = `"${table.replace(/"/g, "")}"`;
      const r = { keep: keepId, drops };
      /* eslint-disable no-await-in-loop */
      if (table === "LeadTags") {
        await run(`INSERT INTO ${T} ("leadId", "tagId", "createdAt", "updatedAt") SELECT DISTINCT :keep, "tagId", NOW(), NOW() FROM ${T} WHERE "leadId" IN (:drops) ON CONFLICT DO NOTHING`, r, t);
        await run(`DELETE FROM ${T} WHERE "leadId" IN (:drops)`, r, t);
      } else if (ONE_PER_LEAD.has(table)) {
        await run(`UPDATE ${T} SET "leadId" = :keep WHERE id = (SELECT id FROM ${T} WHERE "leadId" IN (:drops) ORDER BY id LIMIT 1) AND NOT EXISTS (SELECT 1 FROM ${T} WHERE "leadId" = :keep)`, r, t);
      } else if (table === "LeadDocuments") {
        await run(`UPDATE ${T} d SET "leadId" = :keep WHERE d."leadId" IN (:drops) AND NOT EXISTS (SELECT 1 FROM ${T} x WHERE x."leadId" = :keep AND x.name = d.name)`, r, t);
      } else if (table === "AgentMetricEvents") {
        await run(`UPDATE ${T} e SET "leadId" = :keep WHERE e."leadId" IN (:drops) AND NOT (e.once = true AND EXISTS (SELECT 1 FROM ${T} x WHERE x."leadId" = :keep AND x.event = e.event AND x.once = true))`, r, t);
      } else {
        await run(`UPDATE ${T} SET "leadId" = :keep WHERE "leadId" IN (:drops)`, r, t);
      }
      /* eslint-enable no-await-in-loop */
    }
    await run(`DELETE FROM "Leads" WHERE id IN (:drops)`, { drops }, t);
  });

  const names = snapshot.map(s => `${s.name} (#${s.id})`).join(", ");
  await addActivity(Number(keepId), actorId, "system", `Leads juntados neste: ${names}.`, { merged: snapshot });
  const kept = (await loadLead(keepId)) as Lead;
  await rescore(kept);
  await syncNextFollowUp(kept.id);
  const fresh = (await loadLead(keepId)) as Lead;
  emitLead("update", fresh);
  drops.forEach(id => getIO().emit("lead", { action: "delete", leadId: id }));
  await dispatchWebhook("lead.merged", { ...leadPayload(fresh), mergedIds: drops });
  return fresh;
};
