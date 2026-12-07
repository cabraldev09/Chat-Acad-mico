import { Request, Response } from "express";
import { Op, QueryTypes } from "sequelize";

import sequelize from "../database";
import AppError from "../errors/AppError";
import { portable } from "../helpers/sqlDialect";
import { poloSql } from "../helpers/PoloScope";
import { assertEnrollRole, crmPolosOf, leadScopeWhere, reqRole } from "../middleware/scope";
import Contact from "../models/Contact";
import ConversationReading from "../models/ConversationReading";
import Lead from "../models/Lead";
import LeadStage from "../models/LeadStage";
import {
  DIAGNOSIS_ACTIONS, DiagnosisAction, MAX_BATCH, SITUATIONS, Situation, countSituations, parseResult, situationOf
} from "../services/ReadingServices/Diagnosis";

// Diagnóstico da carteira (CRM-C): what the reading of the copied conversations found on each WhatsApp, and corrections in batch.
// Who sees what: the administration everything; the coordination the leads of its polos; everyone else the conversations they were the
// consultant of, or that came through their own number.

const rows = async (sql: string, replacements: Record<string, any>): Promise<any[]> =>
  (await sequelize.query(portable(sql), { replacements, type: QueryTypes.SELECT })) as any[];

const scopeOf = async (req: Request): Promise<string> => {
  const role = reqRole(req);
  if (role === "admin") return "";
  if (role === "coordenacao") return poloSql(await crmPolosOf(req));
  const me = Math.trunc(Number(req.user.id)) || 0;
  return `AND (r.userId = ${me} OR w.ownerId = ${me})`;
};

const BASE = `FROM ConversationReadings r
  JOIN Tickets t ON t.id = r.ticketId
  JOIN Whatsapps w ON w.id = t.whatsappId
  LEFT JOIN Contacts c ON c.id = t.contactId
  LEFT JOIN Leads l ON l.id = COALESCE(r.leadId, (SELECT l2.id FROM Leads l2 WHERE l2.contactId = t.contactId ORDER BY l2.isHistorical ASC, l2.id DESC LIMIT 1))
  LEFT JOIN LeadStages s ON s.id = l.stageId
  /*JOIN*/ WHERE r.kind = 'importacao'`;

export const index = async (req: Request, res: Response): Promise<Response> => {
  const scope = await scopeOf(req);
  const whatsappId = req.query.whatsappId ? Math.trunc(Number(req.query.whatsappId)) || null : null;
  const situation = SITUATIONS.includes(String(req.query.situacao) as Situation) ? (String(req.query.situacao) as Situation) : null;
  const page = Math.max(1, Math.trunc(Number(req.query.page)) || 1);
  const PER = 50;
  const byNumber = whatsappId ? `AND w.id = ${whatsappId}` : "";

  const numbers = await rows(`SELECT w.id, w.name, w.historyImportedAt, u.name AS ownerName,
      COUNT(*) AS total,
      SUM(CASE WHEN r.status = 'feita' THEN 1 ELSE 0 END) AS done,
      SUM(CASE WHEN r.status IN ('pendente', 'reservada') THEN 1 ELSE 0 END) AS pending,
      SUM(CASE WHEN r.status = 'falhou' THEN 1 ELSE 0 END) AS failed
    ${BASE.replace("/*JOIN*/", "LEFT JOIN Users u ON u.id = w.ownerId")} ${scope}
    GROUP BY w.id, w.name, w.historyImportedAt, u.name ORDER BY w.name`, {});

  // every reading done in the scope (and the chosen number), with its situation worked out here: the result is JSON text
  const done = await rows(`SELECT r.id, r.ticketId, r.result, r.doneAt, t.lastMessageAt, t.whatsappId, c.name AS contactName,
      l.id AS leadId, l.name AS leadName, l.isHistorical, s.id AS stageId, s.name AS stageName, s.type AS stageType
    ${BASE} AND r.status = 'feita' ${byNumber} ${scope}
    ORDER BY t.lastMessageAt DESC NULLS LAST, r.id DESC LIMIT 5000`, {});
  const totals = countSituations(done.map(d => d.result));
  const items = done
    .map(d => {
      const result = parseResult(d.result) || {};
      return {
        id: Number(d.id),
        ticketId: Number(d.ticketId),
        whatsappId: Number(d.whatsappId),
        situacao: situationOf(result),
        resumo: result.summary || null,
        proximo: result.next || null,
        corrigido: result.corrigido || null,
        ultimaMensagem: d.lastMessageAt,
        contato: d.contactName,
        lead: d.leadId ? { id: Number(d.leadId), name: d.leadName, historico: d.isHistorical === true || d.isHistorical === 1 || d.isHistorical === "t" } : null,
        etapa: d.stageId ? { id: Number(d.stageId), name: d.stageName, type: d.stageType } : null
      };
    })
    .filter(i => i.situacao && (!situation || i.situacao === situation));
  return res.json({
    numbers: numbers.map(n => ({ id: Number(n.id), name: n.name, ownerName: n.ownerName, copiedAt: n.historyImportedAt, total: Number(n.total) || 0, done: Number(n.done) || 0, pending: Number(n.pending) || 0, failed: Number(n.failed) || 0 })),
    totals,
    total: items.length,
    page,
    perPage: PER,
    items: items.slice((page - 1) * PER, page * PER)
  });
};

const note = async (readingId: number, action: DiagnosisAction, userId: number): Promise<void> => {
  const reading = await ConversationReading.findByPk(readingId);
  if (!reading) return;
  const result = parseResult(reading.result) || {};
  result.corrigido = { acao: action, por: userId, em: new Date().toISOString() };
  await reading.update({ result: JSON.stringify(result) } as any);
};

// Corrections in batch: change the stage (only to an open one), "Não é lead" (a friend or family: out of the funnel) or back to the funnel
// (undoes a "Não é lead" on the lead read). Only the roles that work the funnel (assertEnrollRole: administration, coordination, consultant);
// every reading must be in the scope of the person AND its lead in the scope of the lead (leadScopeWhere), or nothing changes (403). An
// enrolled lead, or one in a won stage, is never touched: undoing an enrollment has its own way, with its rules (N-1).
const SKIP = { semLead: "sem_lead", semContato: "sem_contato", matriculado: "matriculado", foraDoEscopo: "fora_do_escopo", erro: "erro" } as const;
const isEnrolled = async (lead: Lead): Promise<boolean> => {
  if (lead.enrolledAt || lead.wonAt) return true;
  const stage = await LeadStage.findByPk(lead.stageId, { attributes: ["type"] });
  return !!stage && stage.type === "won";
};

export const batch = async (req: Request, res: Response): Promise<Response> => {
  assertEnrollRole(req);
  const raw = Array.isArray(req.body?.readingIds) ? req.body.readingIds : [];
  if (raw.length > MAX_BATCH) throw new AppError("ERR_DIAGNOSIS_TOO_MANY", 400);
  const ids = [...new Set(raw.map((n: any) => Number(n)).filter((n: number) => Number.isSafeInteger(n) && n > 0))] as number[];
  const action = String(req.body?.acao || "") as DiagnosisAction;
  if (!DIAGNOSIS_ACTIONS.includes(action) || !ids.length || ids.length !== raw.length) throw new AppError("ERR_DIAGNOSIS_ACTION", 400);
  const stageId = action === "etapa" ? Number(req.body?.stageId) : 0;
  const stage = action === "etapa" && Number.isSafeInteger(stageId) && stageId > 0 ? await LeadStage.findByPk(stageId) : null;
  // only an open stage: a won stage would mark an enrollment that does not exist, and a lost one needs its reason (the card asks it)
  if (action === "etapa" && (!stage || stage.type !== "open")) throw new AppError("ERR_DIAGNOSIS_STAGE", 400);

  const scope = await scopeOf(req);
  const found = await rows(`SELECT r.id, t.contactId, l.id AS leadId ${BASE} AND r.id IN (${ids.join(", ")}) ${scope}`, {});
  if (found.length !== ids.length) throw new AppError("ERR_DIAGNOSIS_SCOPE", 403);
  const leadScope = await leadScopeWhere(req);
  const inScope = async (leadId: number): Promise<boolean> =>
    !leadScope || (await Lead.count({ where: { [Op.and]: [{ id: leadId }, leadScope] } as any })) > 0;
  for (const f of found) {
    // eslint-disable-next-line no-await-in-loop
    if (f.leadId && !(await inScope(Number(f.leadId)))) throw new AppError("ERR_DIAGNOSIS_SCOPE", 403);
  }

  const me = Number(req.user.id);
  const { addActivity, changeStage } = await import("../services/CrmServices/LeadCore");
  const { applyRelation } = await import("../services/CrmServices/Relation");
  const { undoReadingTraces } = await import("../services/ReadingServices/ImportedLeads");
  let changed = 0;
  const skipped: Array<{ id: number; reason: string }> = [];
  for (const f of found) {
    const id = Number(f.id);
    try {
      /* eslint-disable no-await-in-loop */
      const lead = f.leadId ? await Lead.findByPk(Number(f.leadId)) : null;
      if (action === "etapa") {
        if (!lead) { skipped.push({ id, reason: SKIP.semLead }); continue; }
        if (await isEnrolled(lead)) { skipped.push({ id, reason: SKIP.matriculado }); continue; }
        if (lead.stageId !== stage!.id) await changeStage(lead.id, stage!.id, me);
        await addActivity(lead.id, me, "system", `Corrigido no Diagnóstico da carteira: etapa ${stage!.name}.`);
      } else if (action === "nao_lead") {
        const contact = await Contact.findByPk(Number(f.contactId));
        if (!contact) { skipped.push({ id, reason: SKIP.semContato }); continue; }
        // "Não é lead" is about the person: every lead of the contact leaves the funnel, so none may be enrolled nor out of reach
        const all = await Lead.findAll({ where: { contactId: contact.id } });
        let blocked: string | null = null;
        for (const l of all) {
          if (await isEnrolled(l)) { blocked = SKIP.matriculado; break; }
          if (!(await inScope(l.id))) { blocked = SKIP.foraDoEscopo; break; }
        }
        if (blocked) { skipped.push({ id, reason: blocked }); continue; }
        await applyRelation(contact, "friend");
        for (const l of all) {
          await undoReadingTraces(l);
          await addActivity(l.id, me, "system", "Marcado como \"Não é lead\" no Diagnóstico da carteira: saiu do funil.");
        }
      } else {
        const contact = await Contact.findByPk(Number(f.contactId));
        if (!contact || !lead) { skipped.push({ id, reason: SKIP.semLead }); continue; }
        if (await isEnrolled(lead)) { skipped.push({ id, reason: SKIP.matriculado }); continue; }
        // only the lead read comes back (the other leads of the contact stay as they are), and the contact stops being "friend or family"
        if (contact.isPersonal) await contact.update({ isPersonal: false });
        if (lead.isHistorical) await lead.update({ isHistorical: false } as any);
        await addActivity(lead.id, me, "system", "Voltou ao funil pelo Diagnóstico da carteira.");
      }
      await note(id, action, me);
      changed += 1;
      /* eslint-enable no-await-in-loop */
    } catch (err) {
      skipped.push({ id, reason: SKIP.erro });
    }
  }
  return res.json({ changed, skipped });
};

// Reorganizar a carteira (CRM-D), only the administrator of the system: GET is the preview (nothing changes), POST applies the chosen rules
// of that same preview. One token per rule: if the data of a rule changed meanwhile, that rule answers 409 and nothing is applied.
export const reorganizePreview = async (_req: Request, res: Response): Promise<Response> => {
  const { planReorganize, summaryOf } = await import("../services/CrmServices/Reorganize");
  const { duplicateGroups } = await import("../services/CrmServices/Merge");
  const { isQueueMode } = await import("../helpers/LeadQueue");
  const changes = await planReorganize();
  const duplicates = (await duplicateGroups("")).filter(g => g.length > 1).length;
  return res.json({ rules: summaryOf(changes), duplicates, leads: new Set(changes.map(c => c.leadId)).size, queueMode: await isQueueMode() });
};

export const reorganizeApply = async (req: Request, res: Response): Promise<Response> => {
  const { RULES, applyReorganize, planReorganize, tokenOfRule } = await import("../services/CrmServices/Reorganize");
  const rules = [...new Set((Array.isArray(req.body?.regras) ? req.body.regras : []).filter((r: any) => RULES.includes(r)))] as any[];
  const tokens = req.body?.tokens && typeof req.body.tokens === "object" ? req.body.tokens : {};
  if (!rules.length || rules.some(r => typeof tokens[r] !== "string")) throw new AppError("ERR_REORG_RULES", 400);
  const changes = await planReorganize();
  if (rules.some(r => tokenOfRule(changes, r) !== tokens[r])) throw new AppError("ERR_REORG_CHANGED", 409);
  return res.json(await applyReorganize(changes, rules, Number(req.user.id)));
};
