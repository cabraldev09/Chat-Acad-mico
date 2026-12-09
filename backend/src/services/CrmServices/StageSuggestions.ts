import { Op } from "sequelize";

import Lead from "../../models/Lead";
import LeadStage from "../../models/LeadStage";
import StageSuggestion from "../../models/StageSuggestion";
import { logger } from "../../utils/logger";
import { Certainty, judge } from "./StageJudge";

// Every AI that wants to move a lead calls `applyJudgement`: the one rule (StageJudge) decides what moves now (forward and proven by the
// facts) and what becomes a suggestion a person confirms. One pending suggestion per lead; the newest replaces the older one. A suggestion
// a person ignored does not come back for the same column for 7 days. When a person moves the lead to the suggested column it counts as
// accepted; any other move closes it (it no longer applies).

export type SuggestionSource = "leitura" | "acompanhamento" | "agente" | "repasse" | "parado" | "ferramenta";
const DISMISS_DAYS = 7;

export const SOURCE_LABEL: Record<string, string> = {
  leitura: "a leitura das conversas",
  acompanhamento: "o acompanhamento do atendimento",
  agente: "o agente comercial",
  repasse: "o repasse da IA",
  parado: "a conversa parada da IA",
  ferramenta: "o agente comercial"
};

const clip = (v: unknown, max: number): string | null => {
  const s = String(v ?? "").replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
};

export interface SuggestInput {
  kind?: "move" | "not_lead";
  toStageId?: number | null;
  toKey?: string | null;
  source: SuggestionSource;
  reason?: string | null;
  evidence?: string | null;
  certainty?: Certainty | null;
  lostReason?: string | null;
}

// records the suggestion (or refreshes the same one), and tells the owner of the lead once a day
export const suggest = async (lead: Lead, s: SuggestInput): Promise<StageSuggestion | null> => {
  const kind = s.kind || "move";
  if (kind === "move") {
    if (!s.toStageId || Number(s.toStageId) === Number(lead.stageId)) return null;
    const to = await LeadStage.findByPk(s.toStageId, { attributes: ["id", "type"] });
    if (!to || to.type === "won") return null;
  }
  // ignored by a person for this same column in the last days: not again
  const ignored = await StageSuggestion.count({
    where: { leadId: lead.id, kind, status: "dismissed", toStageId: kind === "move" ? s.toStageId : null, decidedAt: { [Op.gt]: new Date(Date.now() - DISMISS_DAYS * 864e5) } } as any
  });
  if (ignored) return null;
  const fields = {
    kind,
    fromStageId: lead.stageId || null,
    toStageId: kind === "move" ? s.toStageId : null,
    toKey: clip(s.toKey, 40),
    lostReason: clip(s.lostReason, 120),
    source: s.source,
    reason: clip(s.reason, 300),
    evidence: clip(s.evidence, 300),
    certainty: s.certainty || null
  };
  const pending = await StageSuggestion.findOne({ where: { leadId: lead.id, status: "pending" } });
  let row: StageSuggestion;
  if (pending && pending.kind === kind && Number(pending.toStageId || 0) === Number(fields.toStageId || 0)) {
    pending.set(fields as any);
    row = await pending.save();
  } else {
    if (pending) {
      pending.set({ status: "obsolete", decidedAt: new Date() } as any);
      await pending.save();
    }
    try {
      row = await StageSuggestion.create({ leadId: lead.id, status: "pending", ...fields } as any);
    } catch (err) {
      // another reader made one at the same moment (the unique index of the pending one): it stands
      return StageSuggestion.findOne({ where: { leadId: lead.id, status: "pending" } });
    }
  }
  if (lead.ownerId) {
    try {
      const to = row.toStageId ? await LeadStage.findByPk(row.toStageId, { attributes: ["name"] }) : null;
      const { notify } = await import("../NotificationServices/Notify");
      const day = new Date().toISOString().slice(0, 10);
      await notify([lead.ownerId], {
        kind: "stage_suggestion",
        level: "info",
        title: kind === "not_lead" ? `${lead.name}: a IA sugere tirar do funil` : `${lead.name}: a IA sugere mover para ${to ? to.name : "outra etapa"}`,
        body: row.reason || "Confira na ficha do lead e confirme ou ignore.",
        link: `/crm?lead=${lead.id}`,
        dedupeKey: `stage-sugg:${lead.id}:${row.toStageId || kind}:${day}`
      });
    } catch (err) {
      logger.warn(`Sugestão de etapa: aviso do lead ${lead.id}: ${(err as Error).message}`);
    }
  }
  return row;
};

export interface Judgement {
  target: string | null;
  floor: string | null;
  certainty?: Certainty | null;
  source: SuggestionSource;
  reason?: string | null;
  evidence?: string | null;
  lostReason?: string | null;
}

// the decision for one lead: moves what is proven, suggests the rest. Answers what happened (for the history and the tests).
export const applyJudgement = async (leadOrId: Lead | number, j: Judgement): Promise<{ moved: string | null; suggested: string | null; why: string }> => {
  const lead = typeof leadOrId === "number" ? await Lead.findByPk(leadOrId) : await Lead.findByPk(leadOrId.id);
  if (!lead) return { moved: null, suggested: null, why: "lead não encontrado" };
  const { effectiveMap, keyOfStage } = await import("../CommercialServices/Pipeline");
  const map = await effectiveMap(lead.pipelineId);
  const current = lead.stageId ? await LeadStage.findByPk(lead.stageId, { attributes: ["id", "type"] }) : null;
  const locked = !!(lead.enrolledAt || lead.wonAt) || current?.type === "won";
  const verdict = judge({
    currentKey: keyOfStage(map, lead.stageId),
    currentType: (current?.type as any) || null,
    locked,
    target: j.target,
    floor: j.floor,
    certainty: j.certainty ?? null
  });
  let moved: string | null = null;
  let suggested: string | null = null;
  if (verdict.move) {
    const stageId = map[verdict.move as keyof typeof map];
    if (stageId) {
      const { changeStage } = await import("./LeadCore");
      try {
        await changeStage(lead.id, stageId, null);
        moved = verdict.move;
      } catch (err) {
        logger.warn(`Juiz de etapa: o lead ${lead.id} não foi para ${verdict.move}: ${(err as Error).message}`);
      }
    }
  }
  if (verdict.suggest) {
    const stageId = map[verdict.suggest as keyof typeof map];
    if (stageId) {
      const fresh = (await Lead.findByPk(lead.id)) as Lead;
      const why = [j.reason, verdict.why].filter(Boolean).join(" · ");
      const row = await suggest(fresh, {
        toStageId: stageId,
        toKey: verdict.suggest,
        source: j.source,
        reason: why,
        evidence: j.evidence,
        certainty: j.certainty ?? null,
        lostReason: verdict.suggest === "no_interest" ? j.lostReason || "Outro" : null
      });
      if (row) suggested = verdict.suggest;
    }
  }
  return { moved, suggested, why: verdict.why };
};

// a person moved the lead: the pending suggestion is accepted (it went where the AI said) or no longer applies
export const closeOnMove = async (leadId: number, toStageId: number, actorId?: number | null): Promise<void> => {
  const pending = await StageSuggestion.findOne({ where: { leadId, status: "pending", kind: "move" } });
  if (!pending) return;
  const accepted = !!actorId && Number(pending.toStageId) === Number(toStageId);
  pending.set({ status: accepted ? "accepted" : "obsolete", decidedBy: accepted ? actorId : null, decidedAt: new Date() } as any);
  await pending.save();
};

export const pendingOf = async (leadId: number) => {
  const row = await StageSuggestion.findOne({ where: { leadId, status: "pending" } });
  if (!row) return null;
  const to = row.toStageId ? await LeadStage.findByPk(row.toStageId, { attributes: ["id", "name", "type", "color"] }) : null;
  return {
    id: row.id,
    kind: row.kind,
    to: to ? { id: to.id, name: to.name, type: to.type, color: (to as any).color } : null,
    toKey: row.toKey,
    lostReason: row.lostReason,
    source: row.source,
    sourceLabel: SOURCE_LABEL[row.source] || "a IA",
    reason: row.reason,
    evidence: row.evidence,
    certainty: row.certainty,
    createdAt: row.createdAt
  };
};

export const dismiss = async (leadId: number, userId: number): Promise<boolean> => {
  const row = await StageSuggestion.findOne({ where: { leadId, status: "pending" } });
  if (!row) return false;
  row.set({ status: "dismissed", decidedBy: userId, decidedAt: new Date() } as any);
  await row.save();
  const { addActivity } = await import("./LeadCore");
  await addActivity(leadId, userId, "system", "Sugestão de etapa da IA ignorada.");
  return true;
};

// "not a lead" confirmed by a person: the lead leaves the funnel (reversible with "Voltar ao funil"), and what an earlier reading left goes away
export const acceptNotLead = async (leadId: number, userId: number): Promise<boolean> => {
  const row = await StageSuggestion.findOne({ where: { leadId, status: "pending", kind: "not_lead" } });
  const lead = await Lead.findByPk(leadId);
  if (!row || !lead) return false;
  if (lead.enrolledAt) return false;
  await lead.update({ isHistorical: true });
  row.set({ status: "accepted", decidedBy: userId, decidedAt: new Date() } as any);
  await row.save();
  const { addActivity } = await import("./LeadCore");
  await addActivity(leadId, userId, "system", "Saiu do funil: não é um interessado em estudar (sugestão da IA confirmada).");
  const { undoReadingTraces } = await import("../ReadingServices/ImportedLeads");
  await undoReadingTraces(lead).catch(() => undefined);
  return true;
};

// What is proven for a lead now, from every source the system has: the facts of the conversation (the team wrote, the lead replied, the
// grade, the proposal, the form, the proof of payment), the analysis on record, the proposal and the form on record, and the
// qualification the code checks on the recorded data. The highest stage it proves is the most an AI may move the lead by itself.
export const provenFloorOf = async (a: { leadId: number; ticketId?: number | null; slots?: Record<string, any> | null; agentWrote?: boolean }): Promise<string | null> => {
  const { provenFloor } = await import("./StageJudge");
  const { QueryTypes } = await import("sequelize");
  const sequelize = (await import("../../database")).default;
  const facts: Record<string, any> = {};
  if (a.ticketId) {
    const { factsOf } = await import("../ReadingServices/Queue");
    Object.assign(facts, await factsOf(a.ticketId));
  }
  const [recorded] = (await sequelize.query(
    `SELECT EXISTS (SELECT 1 FROM "Proposals" p WHERE p."leadId" = :leadId AND p."sentAt" IS NOT NULL) AS proposal,
            EXISTS (SELECT 1 FROM "EnrollmentForms" f WHERE f."leadId" = :leadId AND f."submittedAt" IS NOT NULL) AS form`,
    { replacements: { leadId: a.leadId }, type: QueryTypes.SELECT }
  )) as Array<{ proposal: any; form: any }>;
  const yes = (v: any) => v === true || v === 1 || v === "1" || v === "t";
  const slots = a.slots || {};
  let qualified = false;
  try {
    const { isQualified } = await import("../CommercialServices/Rules");
    qualified = isQualified(slots as any);
  } catch (e) {
    qualified = false;
  }
  return provenFloor({
    ...facts,
    // the AI agent writing to the lead is the team writing (its own conversation); the lead answering it is a conversation going on
    teamWrote: !!facts.teamWrote || !!a.agentWrote || !!slots.lastOutboundAt,
    leadReplied: !!facts.leadReplied || (!!(a.agentWrote || slots.lastOutboundAt) && !!slots.lastInboundAt),
    qualified,
    analysis: slots.analysisStatus || null,
    transcriptReceived: !!slots.hasTranscript,
    proposalSent: !!facts.proposalSent || yes(recorded?.proposal),
    formSubmitted: yes(recorded?.form)
  });
};
