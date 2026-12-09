import { Op } from "sequelize";

import Contact from "../../models/Contact";
import Course from "../../models/Course";
import Lead from "../../models/Lead";
import LeadStage from "../../models/LeadStage";
import LeadTag from "../../models/LeadTag";
import LeadTask from "../../models/LeadTask";
import Tag from "../../models/Tag";
import AiAgent from "../../models/AiAgent";
import Ticket from "../../models/Ticket";
import { isPg } from "../../helpers/sqlDialect";
import { courseInstitutionWhere, institutionFor } from "../../helpers/Institution";
import { fire } from "../../helpers/Fire";
import { addActivity, numberOwnerOf, stampArrival, upsertLead } from "../CrmServices/LeadCore";
import { channelSource } from "../CrmServices/crmOptions";
import { isWonOrEnrolled } from "../CrmServices/WonOrEnrolled";
import { pipelineOfStage } from "../CrmServices/Pipelines";
import { LEAD_FIELDS, leadFieldsOf, toolEnabled, toolStagesOf, toolTagsOf } from "./AgentOptions";

// The internal tools of the agent that change the CRM (Ferramentas internas), each turned on by the administrator (AgentOptions). The rules
// that matter are checked HERE, on the server, whatever the model asks: a lead only for a conversation without one, the fields chosen by the
// administrator, only forward and never to the won column ("Matriculado"), the tags of the list. The tester writes nothing. No tool deletes.

export interface CrmCtx {
  agent: Pick<AiAgent, "id" | "name" | "persona">;
  ticket: (Pick<Ticket, "id" | "contactId"> & { whatsapp?: { channel?: string } | null }) | null;
  dryRun: boolean;
}

const SIMULATED = "Simulação: no teste nada é gravado no CRM.";
const NO_LEAD = "Esta conversa ainda não tem lead no CRM.";
const clean = (v: any, max: number): string => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const like = (text: string) => (isPg() ? { [Op.iLike]: `%${text}%` } : { [Op.like]: `%${text}%` });

const leadOf = (ctx: CrmCtx): Promise<Lead | null> =>
  ctx.ticket ? Lead.findOne({ where: { contactId: ctx.ticket.contactId }, order: [["id", "DESC"]] }) : Promise.resolve(null);

const courseNamed = async (name: string): Promise<Course | null> =>
  name ? Course.findOne({ where: { active: true, name: like(name), ...(await courseInstitutionWhere()) } as any, order: [["name", "ASC"]] }) : null;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// criar_lead: the conversation becomes a lead in the entry column of its funnel, of the university of the conversation, with the owner of
// the QR Code number the person wrote to (else the round robin), the same way the CRM creates it when a person writes (LeadCore.ensureLead)
export const createLeadTool = async (input: any, ctx: CrmCtx): Promise<any> => {
  if (ctx.dryRun || !ctx.ticket) return { criado: false, simulado: true, aviso: SIMULATED };
  if (await leadOf(ctx)) return { criado: false, aviso: "Esta conversa já tem lead no CRM. Use os dados que já existem." };
  const contact = await Contact.findByPk(ctx.ticket.contactId);
  if (!contact || contact.isGroup || (contact as any).isStaff || (contact as any).isPersonal || (contact as any).kind === "channel") return { criado: false, aviso: "Esta conversa não vira lead." };
  if (contact.number) {
    const { findAffiliateByPhone } = await import("../AffiliateServices/AffiliateLane");
    if (await findAffiliateByPhone(contact.number)) return { criado: false, aviso: "Quem escreve é um parceiro, não um interessado: nada foi criado." };
  }
  const channel = ctx.ticket.whatsapp?.channel || "whatsapp";
  const institution = await institutionFor({ ticket: ctx.ticket as any }).catch(() => null);
  const owner = await numberOwnerOf(contact.id).catch(() => null);
  const { lead } = await upsertLead({
    ...(institution ? { institutionId: institution.id } : {}),
    name: clean(input?.nome, 120) || contact.name,
    phone: ["whatsapp", "whatsapp_cloud"].includes(channel) ? contact.number : null,
    source: channelSource(channel),
    channel,
    contactId: contact.id,
    ...(owner ? { ownerId: owner } : {})
  });
  await stampArrival(lead as Lead).catch(() => undefined);
  await addActivity(lead.id, null, "system", `Lead criado pelo agente de IA "${ctx.agent.name}" na conversa.`).catch(() => undefined);
  return { criado: true, aviso: "Lead criado no CRM." };
};

// atualizar_lead: corrects the fields the administrator chose, even when they are filled (salvar_lead only fills the empty ones)
export const updateLeadTool = async (input: any, ctx: CrmCtx): Promise<any> => {
  const allowed = leadFieldsOf(ctx.agent.persona);
  if (ctx.dryRun || !ctx.ticket) return { atualizado: [], simulado: true, aviso: SIMULATED };
  const lead = await leadOf(ctx);
  if (!lead) return { atualizado: [], aviso: NO_LEAD };
  const patch: Record<string, any> = {};
  const changed: string[] = [];
  const invalid: string[] = [];
  for (const key of allowed) {
    const raw = clean(input?.[key], 200);
    if (!raw) continue;
    const { column, label } = LEAD_FIELDS[key];
    let value: any = raw;
    if (key === "email") { value = raw.toLowerCase(); if (!EMAIL.test(value)) { invalid.push(label); continue; } }
    if (key === "estado") value = raw.slice(0, 40);
    if (key === "curso") {
      // a lead already enrolled keeps its course
      if (lead.wonAt || (await isWonOrEnrolled(lead.id))) continue;
      // eslint-disable-next-line no-await-in-loop
      const course = await courseNamed(raw);
      if (!course) { invalid.push(label); continue; }
      value = course.id;
    }
    if (String((lead as any)[column] ?? "") === String(value)) continue;
    patch[column] = value;
    changed.push(label);
  }
  if (changed.length) {
    const before = Object.keys(patch).map(c => `${c}: ${(lead as any)[c] ?? "—"}`).join("; ");
    await lead.update(patch);
    await addActivity(lead.id, null, "system", `Agente de IA corrigiu: ${changed.join(", ")} (antes: ${before}).`.slice(0, 1000)).catch(() => undefined);
    if (patch.city && (!lead.poloId || ["city", "wallet"].includes(String((lead as any).poloSource || "")))) {
      const { settleLeadPolo } = await import("../PoloServices/LeadPolo");
      await settleLeadPolo(lead, { cityHint: patch.city }).catch(() => undefined);
    }
  }
  return { atualizado: changed, ...(invalid.length ? { valor_invalido: invalid, aviso: "Peça o dado de novo, no formato certo." } : {}) };
};

const WON_NAME = /matr[ií]cul/i;

// mover_etapa: to a column of the list, of the same funnel, ahead of the current one; never the won column nor a lost one
export const moveStageTool = async (input: any, ctx: CrmCtx): Promise<any> => {
  const chosen = toolStagesOf(ctx.agent.persona).find(s => s.name === clean(input?.etapa, 60));
  if (!chosen) return { movido: false, erro: "Etapa não permitida." };
  if (ctx.dryRun || !ctx.ticket) return { movido: false, simulado: true, aviso: SIMULATED };
  const lead = await leadOf(ctx);
  if (!lead) return { movido: false, aviso: NO_LEAD };
  const [to, from] = await Promise.all([LeadStage.findByPk(chosen.id), lead.stageId ? LeadStage.findByPk(lead.stageId) : Promise.resolve(null)]);
  if (!to || to.type !== "open" || WON_NAME.test(to.name)) return { movido: false, aviso: "Essa etapa não pode ser usada pelo agente." };
  if (lead.wonAt || lead.lostAt || (await isWonOrEnrolled(lead.id))) return { movido: false, aviso: "Este lead já está fechado: a etapa fica com a equipe." };
  if (from) {
    if (Number(await pipelineOfStage(from)) !== Number(await pipelineOfStage(to))) return { movido: false, aviso: "O agente só move o lead dentro do mesmo funil." };
    if (Number(to.position) <= Number(from.position)) return { movido: false, aviso: "O agente só avança o lead no funil, nunca volta." };
  }
  // the one rule of the funnel (CrmServices/StageJudge): the agent's word moves the lead only when the facts prove the column; otherwise
  // its owner gets a suggestion to confirm (a column outside the commercial map is always a suggestion)
  const { applyJudgement, provenFloorOf, suggest } = await import("../CrmServices/StageSuggestions");
  const { effectiveMap, keyOfStage } = await import("../CommercialServices/Pipeline");
  const key = keyOfStage(await effectiveMap(lead.pipelineId), to.id);
  if (!key) {
    await suggest(lead, { toStageId: to.id, source: "ferramenta", reason: `O agente "${ctx.agent.name}" indica mover para "${to.name}".` });
    return { movido: false, sugerido: true, aviso: "A mudança de etapa foi sugerida ao consultor, que confirma." };
  }
  const floor = await provenFloorOf({ leadId: lead.id, ticketId: ctx.ticket.id, agentWrote: true });
  const res = await applyJudgement(lead.id, { target: key, floor, certainty: null, source: "ferramenta", reason: `O agente "${ctx.agent.name}" indica mover para "${to.name}".` });
  if (res.moved) {
    await addActivity(lead.id, null, "system", `Agente de IA "${ctx.agent.name}" moveu o lead para "${to.name}".`).catch(() => undefined);
    return { movido: true, etapa: to.name };
  }
  return { movido: false, sugerido: !!res.suggested, aviso: res.suggested ? "A mudança de etapa foi sugerida ao consultor, que confirma." : "O lead fica onde está." };
};

// criar_tarefa: a task for the owner of the lead (the same title open for this conversation is not created twice)
export const createTaskTool = async (input: any, ctx: CrmCtx): Promise<any> => {
  const title = clean(input?.titulo, 160);
  if (title.length < 3) return { criada: false, erro: "Escreva o que a equipe precisa fazer." };
  if (ctx.dryRun || !ctx.ticket) return { criada: false, simulado: true, aviso: SIMULATED };
  const lead = await leadOf(ctx);
  if (!lead) return { criada: false, aviso: NO_LEAD };
  const hours = Math.min(168, Math.max(1, Math.round(Number(input?.prazo_horas) || 24)));
  const automationKey = `agente-tarefa:${ctx.ticket.id}:${title.toLowerCase()}`.slice(0, 250);
  if (await LeadTask.findOne({ where: { leadId: lead.id, automationKey, doneAt: null } as any })) return { criada: true, aviso: "Essa tarefa já existe." };
  await LeadTask.create({
    leadId: lead.id, userId: lead.ownerId || null, ticketId: ctx.ticket.id, type: "outro", kind: "manual", automationKey,
    title: `${title} (agente de IA)`.slice(0, 250), note: clean(input?.observacao, 500) || null, dueAt: new Date(Date.now() + hours * 3600000)
  } as any);
  await addActivity(lead.id, null, "system", `Agente de IA criou a tarefa: ${title}.`).catch(() => undefined);
  return { criada: true, aviso: "Tarefa criada para o responsável pelo lead. Não prometa prazo à pessoa." };
};

// adicionar_nota: an internal note of the lead (never sent to the person nor to the integrations)
export const addNoteTool = async (input: any, ctx: CrmCtx): Promise<any> => {
  const text = clean(input?.texto, 500);
  if (text.length < 3) return { ok: false, erro: "Escreva a nota." };
  if (ctx.dryRun || !ctx.ticket) return { ok: false, simulado: true, aviso: SIMULATED };
  const lead = await leadOf(ctx);
  if (!lead) return { ok: false, aviso: NO_LEAD };
  await addActivity(lead.id, null, "note", `Agente de IA: ${text}`, { via: "ai", agentId: ctx.agent.id });
  return { ok: true };
};

// tirar_etiqueta: only the tags of the list the administrator chose (the same list of colocar_etiqueta)
export const removeTagTool = async (input: any, ctx: CrmCtx): Promise<any> => {
  const tag = toolTagsOf(ctx.agent.persona).find(t => t.name === String(input?.etiqueta || ""));
  if (!tag) return { erro: "Etiqueta não permitida." };
  if (ctx.dryRun || !ctx.ticket) return { retirada: false, simulado: true, aviso: SIMULATED };
  const lead = await leadOf(ctx);
  if (!lead) return { retirada: false, aviso: NO_LEAD };
  const removed = await LeadTag.destroy({ where: { leadId: lead.id, tagId: tag.id } });
  if (removed) fire("field.changed", { leadId: lead.id, contactId: lead.contactId, field: "tag", tagId: tag.id });
  return { retirada: true, etiqueta: tag.name };
};

// "Só acompanha" + "Gravar no CRM o que perceber": the data perceived fills only EMPTY fields of the lead, and the tags the model would put
// (only those of the list, with colocar_etiqueta on) are put. Nothing is sent, nothing moves, no conversation changes hands.
export const recordObserved = async (
  ticket: Pick<Ticket, "id" | "contactId">,
  agent: Pick<AiAgent, "persona">,
  collected: Record<string, string>,
  toolLog: Array<{ name: string; args: any }>
): Promise<string[]> => {
  const persona: any = agent.persona || {};
  if (persona.mode !== "acompanha" || persona.observeWrites !== true) return [];
  const lead = await Lead.findOne({ where: { contactId: ticket.contactId }, order: [["id", "DESC"]] });
  if (!lead) return [];
  const c = collected || {};
  const patch: Record<string, any> = {};
  if (c.nome && !lead.name) patch.name = clean(c.nome, 120);
  if (c.email && !lead.email && EMAIL.test(clean(c.email, 200).toLowerCase())) patch.email = clean(c.email, 200).toLowerCase();
  if (c.cidade && !lead.city) patch.city = clean(c.cidade, 120);
  if (c.estado && !(lead as any).state) patch.state = clean(c.estado, 40);
  if (c.modalidade && !(lead as any).modality) patch.modality = clean(c.modalidade, 60);
  if (c.forma_ingresso && !(lead as any).admissionType) patch.admissionType = clean(c.forma_ingresso, 80);
  if (c.curso && !lead.courseId) {
    const course = await courseNamed(clean(c.curso, 120));
    if (course) patch.courseId = course.id;
  }
  const written: string[] = [];
  if (Object.keys(patch).length) {
    await lead.update(patch);
    written.push(...Object.keys(patch));
  }
  if (toolEnabled(persona, "colocar_etiqueta")) {
    const allowed = toolTagsOf(persona);
    const wanted = [...new Set((toolLog || []).filter(t => t && t.name === "colocar_etiqueta").map(t => String(t.args?.etiqueta || "")))];
    for (const name of wanted) {
      const tag = allowed.find(t => t.name === name);
      // eslint-disable-next-line no-await-in-loop
      if (!tag || !(await Tag.findByPk(tag.id, { attributes: ["id"] }))) continue;
      // eslint-disable-next-line no-await-in-loop
      const [, added] = await LeadTag.findOrCreate({ where: { leadId: lead.id, tagId: tag.id }, defaults: { leadId: lead.id, tagId: tag.id } as any });
      if (added) fire("field.changed", { leadId: lead.id, contactId: lead.contactId, field: "tag", tagId: tag.id });
      written.push(`etiqueta ${tag.name}`);
    }
  }
  if (written.length) await addActivity(lead.id, null, "system", `Agente de IA (só acompanha) gravou o que percebeu na conversa: ${written.join(", ")}.`).catch(() => undefined);
  return written;
};
