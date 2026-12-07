import { Request, Response } from "express";
import { QueryTypes } from "sequelize";

import sequelize from "../database";
import AppError from "../errors/AppError";
import { portable } from "../helpers/sqlDialect";
import { poloSql } from "../helpers/PoloScope";
import { crmPolosOf, reqRole } from "../middleware/scope";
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
  LEFT JOIN Leads l ON l.id = COALESCE(r.leadId, (SELECT l2.id FROM Leads l2 WHERE l2.contactId = t.contactId LIMIT 1))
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

// Corrections in batch: change the stage, "Não é lead" (a friend or family: out of the funnel, the same as the button of the conversation),
// or back to the funnel (undoes a "Não é lead"). Every reading must be in the scope of the person, or nothing changes.
export const batch = async (req: Request, res: Response): Promise<Response> => {
  const ids = [...new Set((Array.isArray(req.body?.readingIds) ? req.body.readingIds : []).map((n: any) => Math.trunc(Number(n))).filter((n: number) => n > 0))] as number[];
  const action = String(req.body?.acao || "") as DiagnosisAction;
  if (!DIAGNOSIS_ACTIONS.includes(action) || !ids.length) throw new AppError("ERR_DIAGNOSIS_ACTION", 400);
  if (ids.length > MAX_BATCH) throw new AppError("ERR_DIAGNOSIS_TOO_MANY", 400);
  const stageId = action === "etapa" ? Math.trunc(Number(req.body?.stageId)) || 0 : 0;
  const stage = stageId ? await LeadStage.findByPk(stageId) : null;
  if (action === "etapa" && !stage) throw new AppError("ERR_DIAGNOSIS_ACTION", 400);

  const scope = await scopeOf(req);
  const found = await rows(`SELECT r.id, t.contactId, l.id AS leadId ${BASE} AND r.id IN (${ids.join(", ")}) ${scope}`, {});
  if (found.length !== ids.length) throw new AppError("ERR_DIAGNOSIS_SCOPE", 403);

  const me = Number(req.user.id);
  const { addActivity, changeStage } = await import("../services/CrmServices/LeadCore");
  const { applyRelation } = await import("../services/CrmServices/Relation");
  const { undoReadingTraces } = await import("../services/ReadingServices/ImportedLeads");
  const { openStagesOf } = await import("../services/CrmServices/Pipelines");
  let changed = 0;
  const skipped: Array<{ id: number; reason: string }> = [];
  for (const f of found) {
    const id = Number(f.id);
    try {
      /* eslint-disable no-await-in-loop */
      const lead = f.leadId ? await Lead.findByPk(Number(f.leadId)) : null;
      if (action === "etapa") {
        if (!lead) { skipped.push({ id, reason: "sem_lead" }); continue; }
        if (lead.stageId !== stage!.id) await changeStage(lead.id, stage!.id, me);
        await addActivity(lead.id, me, "system", `Corrigido no Diagnóstico da carteira: etapa ${stage!.name}.`);
      } else if (action === "nao_lead") {
        const contact = await Contact.findByPk(Number(f.contactId));
        if (!contact) { skipped.push({ id, reason: "sem_contato" }); continue; }
        if (lead && lead.enrolledAt) { skipped.push({ id, reason: "matriculado" }); continue; }
        await applyRelation(contact, "friend");
        if (lead) {
          await undoReadingTraces(lead);
          await addActivity(lead.id, me, "system", "Marcado como \"Não é lead\" no Diagnóstico da carteira: saiu do funil.");
        }
      } else {
        const contact = await Contact.findByPk(Number(f.contactId));
        if (!contact || !lead) { skipped.push({ id, reason: "sem_lead" }); continue; }
        await applyRelation(contact, "customer", true);
        await lead.reload();
        if (lead.isHistorical) await lead.update({ isHistorical: false } as any);
        const current = await LeadStage.findByPk(lead.stageId);
        if (!current || current.type !== "open") {
          const first = (await openStagesOf(lead.pipelineId))[0];
          if (first) await changeStage(lead.id, first.id, me);
        }
        await addActivity(lead.id, me, "system", "Voltou ao funil pelo Diagnóstico da carteira.");
      }
      await note(id, action, me);
      changed += 1;
      /* eslint-enable no-await-in-loop */
    } catch (err) {
      skipped.push({ id, reason: String((err as Error)?.message || "erro").slice(0, 60) });
    }
  }
  return res.json({ changed, skipped });
};

// Reorganizar a carteira (CRM-D), only the administrator of the system: GET is the preview (nothing changes), POST applies the chosen rules
// of that same preview (the token of the preview; if the data changed meanwhile, 409 and nothing is applied)
export const reorganizePreview = async (_req: Request, res: Response): Promise<Response> => {
  const { planReorganize, summaryOf, tokenOf } = await import("../services/CrmServices/Reorganize");
  const { duplicateGroups } = await import("../services/CrmServices/Merge");
  const changes = await planReorganize();
  const duplicates = (await duplicateGroups("")).filter(g => g.length > 1).length;
  return res.json({ token: tokenOf(changes), rules: summaryOf(changes), duplicates, leads: new Set(changes.map(c => c.leadId)).size });
};

export const reorganizeApply = async (req: Request, res: Response): Promise<Response> => {
  const { RULES, applyReorganize, planReorganize, tokenOf } = await import("../services/CrmServices/Reorganize");
  const rules = (Array.isArray(req.body?.regras) ? req.body.regras : []).filter((r: any) => RULES.includes(r));
  if (!rules.length || typeof req.body?.token !== "string") throw new AppError("ERR_REORG_RULES", 400);
  const changes = await planReorganize();
  if (tokenOf(changes) !== req.body.token) throw new AppError("ERR_REORG_CHANGED", 409);
  return res.json(await applyReorganize(changes, rules, Number(req.user.id)));
};
