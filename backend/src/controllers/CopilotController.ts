import { withInstitutionOf } from "../helpers/Institution";
import { NEXT_STEP_RULE, splitNextStep } from "../services/CopilotServices/NextStep";
import { getIO } from "../libs/socket";
import { createHash } from "crypto";
import { Request, Response } from "express";
import sequelize from "../database";
import Ticket from "../models/Ticket";
import Contact from "../models/Contact";
import Message from "../models/Message";
import Lead from "../models/Lead";
import LeadStage from "../models/LeadStage";
import LeadCommercial from "../models/LeadCommercial";
import CopilotProgress from "../models/CopilotProgress";
import AppError from "../errors/AppError";
import { isManagerRole, roleOf } from "../helpers/Roles";
import { styleExamplesOf, styleGuide } from "../services/CopilotServices/StyleExamples";
import { policyFor } from "../services/CopilotServices/Policy";
import { configOf, saveConfig, quotaOf, quotaExceeded, quotaNote, suggestionAgent, reserveSuggestion } from "../services/CopilotServices/Settings";
import { copilotOf } from "../services/CommercialServices/Process";
import { hydrate, loadState } from "../services/CommercialServices/Slots";
import { briefOf, NEXT_LABEL } from "../services/CommercialServices/Rules";
import { respond, loadHistory, askOnce, resolveKey } from "../services/AiServices/RunAiAgent";
import { maskNamedPerson, maskPii } from "../services/AiServices/ChatExport";
import CopilotRequest from "../models/CopilotRequest";
import TicketEvent from "../models/TicketEvent";
import User from "../models/User";
import { Op } from "sequelize";
import { dayBounds } from "../helpers/AppTime";
import { briefSystem, contactTranscript, parseBrief, sameSideWhere } from "../services/CopilotServices/Brief";
import { sideOfSegment } from "../services/ChannelServices/ConnectionTeam";
import { midConversation, polishReply } from "../helpers/ReplyPolish";

export const settings = async (_req: Request, res: Response) => {
  const { watchConfigOf, aiUsedToday } = await import("../services/CommercialServices/Watcher");
  return res.json({ ...(await configOf()), watch: { ...(await watchConfigOf()), usedToday: await aiUsedToday() } });
};
export const updateSettings = async (req: Request, res: Response) => {
  const { watch, ...body } = req.body || {};
  if (watch && typeof watch === "object") {
    const { saveWatchConfig } = await import("../services/CommercialServices/Watcher");
    await saveWatchConfig(watch);
  }
  const config = await saveConfig(body);
  getIO().emit("copilot", { action: "config", version: config.version });
  return res.json(config);
};
const ticketOf = async (req: Request): Promise<Ticket> => {
  // with the contact: the client's name is swapped for [cliente] in the history that goes to the AI (loadHistory reads ticket.contact)
  const ticket = await Ticket.findByPk(req.params.ticketId, { include: [{ model: Contact, as: "contact", attributes: ["id", "name"], required: false }] });
  if (!ticket) throw new AppError("ERR_NO_TICKET_FOUND", 404);
  return ticket;
};
const NO_KEY_NOTE = "Falta a chave de API da IA. O administrador cadastra em Agentes de IA.";
// the copilot is the sales process (matrícula): it shows only in the conversations of the commercial side, never in the tutoring
// (onboarding, support) or in the relationship with the student
const eligible = (ticket: Ticket): boolean => !ticket.isGroup && !ticket.isHistorical && ticket.status !== "closed" && sideOfSegment(ticket.segment) === "atendimento";
export const show = (req: Request, res: Response) => withInstitutionOf({ ticketId: Number(req.params.ticketId) || null }, () => showNow(req, res));
const showNow = async (req: Request, res: Response) => {
  const ticket = await ticketOf(req);
  const config = await configOf();
  if (!eligible(ticket) || !config.enabled || !policyFor(config, ticket.whatsappId).enabled) return res.json({ enabled: false });
  // a friend, family or someone of the team ("Não é lead", or "Quem é esta pessoa" in the contact): no sales process in their conversation
  const contact = ticket.contactId ? await Contact.findByPk(ticket.contactId, { attributes: ["id", "isPersonal", "isStaff"] }) : null;
  if (contact && (contact.isPersonal || contact.isStaff)) return res.json({ enabled: false, personal: true });
  const [process, quota, agent] = await Promise.all([copilotOf(ticket, config), quotaOf(config, Number(req.user.id), ticket.whatsappId), config.aiEnabled ? suggestionAgent(config, ticket) : null]);
  // what stops the AI here, said under the button (before the click, not only after it). A conversation not taken or with the AI agent is
  // not a reason: the button takes it (or takes it from the agent) and then suggests.
  const noKey = !!agent && !(await resolveKey(agent).catch(() => ""));
  const note = !config.aiEnabled ? "Sugestões de IA desativadas pelo administrador." : !agent ? "O administrador precisa escolher um agente para as sugestões." : noKey ? NO_KEY_NOTE : quotaNote(quota);
  // a client who comes back with a story (earlier attendances) or arrives by a transfer: the summary of the AI is made as the consultant opens it
  // the summary does not need the conversation taken (the consultant reads it before answering); it is made by itself only for the attendant
  const briefAvailable = config.aiEnabled && !!agent && !noKey && !quotaExceeded(quota);
  let autoBrief = false;
  if (briefAvailable && ticket.userId === Number(req.user.id) && !ticket.aiActive) {
    const since = new Date(ticket.createdAt);
    const [made, older, handed] = await Promise.all([
      CopilotRequest.count({ where: { ticketId: ticket.id, kind: "brief", createdAt: { [Op.gte]: since } } as any }),
      Message.count({ where: { ticketId: { [Op.in]: (await Ticket.findAll({ where: await sameSideWhere(ticket), attributes: ["id"] })).map(t => t.id) }, createdAt: { [Op.lt]: new Date(since.getTime() - 60000) } } as any }),
      TicketEvent.count({ where: { ticketId: ticket.id, type: ["transfer", "returned_to_owner"], createdAt: { [Op.gte]: since } } as any })
    ]);
    autoBrief = !made && (older > 0 || handed > 0);
  }
  // the picture of the process is kept for the management's report (where each conversation is)
  if (ticket.userId) import("../services/AnalyticsServices/ProcessMetrics").then(m => m.saveSnapshot(ticket, process as any)).catch(() => undefined);
  // what the automatic follow-up wrote on the lead (stage, situation, next step, temperature): shown on top, no new AI call
  let situation: any = null;
  if (process.leadId) {
    const [lead, commercial] = await Promise.all([
      Lead.findByPk(process.leadId, { attributes: ["id", "stageId"], include: [{ model: LeadStage, as: "stage", attributes: ["name", "color"] }] }).catch(() => null),
      LeadCommercial.findOne({ where: { leadId: process.leadId }, attributes: ["summary", "nextAction", "temperature", "updatedAt"] })
    ]);
    situation = { stage: (lead as any)?.stage?.name || null, stageColor: (lead as any)?.stage?.color || null, summary: commercial?.summary || null, nextAction: commercial?.nextAction ? (NEXT_LABEL[commercial.nextAction] || commercial.nextAction) : null, temperature: commercial?.temperature || null, updatedAt: commercial?.updatedAt || null };
  }
  return res.json({ ...process, enabled: true, aiAvailable: !note, aiNote: note, briefAvailable, autoBrief, quota, situation, canManage: isManagerRole(roleOf(req.user)) });
};
export const progress = async (req: Request, res: Response) => {
  const ticket = await ticketOf(req);
  const config = await configOf();
  if (!eligible(ticket) || !config.enabled || !policyFor(config, ticket.whatsappId).enabled) throw new AppError("ERR_COPILOT_DISABLED", 403);
  const { key, done } = req.body || {};
  if (!config.steps.some(s => s.key === key) || key === "enroll" || !(typeof done === "boolean" || done === null)) throw new AppError("ERR_COPILOT_PROGRESS", 400);
  await sequelize.transaction(async transaction => {
    await sequelize.query("SELECT pg_advisory_xact_lock(918276, :id)", { replacements: { id: ticket.id }, transaction });
    const previous = await CopilotProgress.findByPk(ticket.id, { transaction });
    const overrides = { ...(previous?.overrides || {}) };
    if (done === null) delete overrides[key]; else overrides[key] = done;
    await CopilotProgress.upsert({ ticketId: ticket.id, overrides, updatedBy: Number(req.user.id) }, { transaction });
  });
  getIO().to(String(ticket.id)).emit("copilot", { action: "progress", ticketId: ticket.id });
  return show(req, res);
};
// the variations a consultant can ask of a suggestion
const MODES: Record<string, string> = {
  regenerar: "Escreva uma alternativa diferente da anterior, com outra abordagem.",
  mais_curta: "Escreva uma versão bem mais curta: no máximo 2 frases.",
  mais_formal: "Use um tom mais formal e institucional.",
  mais_calorosa: "Use um tom mais próximo e acolhedor, ainda profissional."
};
const splitStored = (raw: string | null) => splitNextStep(String(raw || ""));
const lastBriefOf = async (ticketId: number): Promise<CopilotRequest | null> =>
  CopilotRequest.findOne({ where: { ticketId, kind: "brief", status: "ready" } as any, order: [["createdAt", "DESC"]] });
const briefJson = (r: CopilotRequest | null) => {
  if (!r?.text) return null;
  try { return JSON.parse(r.text); } catch { return null; }
};

export const suggest = (req: Request, res: Response) => withInstitutionOf({ ticketId: Number(req.params.ticketId) || null }, () => suggestNow(req, res));
const suggestNow = async (req: Request, res: Response) => {
  const ticket = await ticketOf(req);
  const mode = typeof req.body?.mode === "string" && MODES[req.body.mode] ? String(req.body.mode) : null;
  const config = await configOf();
  if (!eligible(ticket) || !config.enabled || !config.aiEnabled || !policyFor(config, ticket.whatsappId).enabled) throw new AppError("ERR_COPILOT_DISABLED", 403);
  if (!ticket.userId || ticket.aiActive) throw new AppError("ERR_COPILOT_CLAIM", 409);
  const agent = await suggestionAgent(config, ticket);
  if (!agent) return res.json({ text: "", note: "Peça ao administrador para escolher um agente nas configurações do copiloto." });
  const last = await Message.findOne({ where: { ticketId: ticket.id, isDeleted: false } as any, order: [["createdAt", "DESC"], ["id", "DESC"]] });
  if (!last) return res.json({ text: "", note: "Ainda não há mensagens nesta conversa." });
  const history = await loadHistory(ticket, 40);
  if (!history.length) return res.json({ text: "", note: "Ainda não há mensagens com texto nesta conversa." });
  // the last word was the team's (the contact did not answer yet): instead of refusing, a short follow-up that leads to the next step.
  // It only fills the message box, like any suggestion: nothing is sent by itself.
  const followUp = !!last.fromMe || history[history.length - 1].role !== "user";
  const [step, lead] = await Promise.all([copilotOf(ticket, config), Lead.findOne({ where: { contactId: ticket.contactId } })]);
  const state = lead ? await hydrate(await loadState(lead.id), lead) : null;
  // what is already known goes to the model as known (it never asks the name or the city again, and the next-question helper skips them)
  const known: Record<string, string> = { ...((ticket.aiSlots || {}) as Record<string, string>) };
  const s = (state?.slots || {}) as Record<string, any>;
  if (!known.nome && (s.leadName || lead?.name)) known.nome = "já informado";
  if (!known.cidade && (s.city || lead?.city)) known.cidade = String(s.city || lead?.city);
  if (!known.curso && s.courseName) known.curso = String(s.courseName);
  const current = step.steps.find(x => x.key === step.current);
  const guide = [
    "A conversa já está em andamento: NÃO cumprimente (sem Oi, Olá, Bom dia, Que bom) e não se apresente. Se a pessoa mandou só um cumprimento ou \"ok\", retome a etapa atual com uma frase curta.",
    Object.keys(known).length ? `Já sabemos (não pergunte de novo): ${Object.entries(known).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("; ")}.` : "",
    NEXT_STEP_RULE,
    current ? `Pista do sistema (detectada por regras, pode estar atrasada em relação à conversa): etapa ${current.label}. ${current.instruction || ""} Se a conversa já passou desta etapa, siga para o passo que a conversa pede.` : "",
    "A mensagem tem no máximo 2 parágrafos curtos e uma única pergunta no fim.",
    "Escreva a próxima mensagem do CONSULTOR que assumiu a conversa. Use a voz dele, sem se apresentar como assistente virtual. Seja profissional, breve e sem emoji.",
    followUp
      ? "A ÚLTIMA mensagem da conversa foi do consultor e o contato ainda não respondeu. Escreva uma retomada curta (no máximo 2 frases) que leve ao próximo passo, sem repetir o que o consultor acabou de enviar e sem cobrar resposta. Nunca invente valores, bolsas, prazos ou confirmação de matrícula."
      : "Responda primeiro o que a pessoa perguntou e conduza com uma pergunta para a próxima etapa. Nunca invente valores, bolsas, prazos ou confirmação de matrícula.",
    "Leia a conversa inteira antes de escrever: não pergunte de novo o que a pessoa já disse (nome, cidade, polo, curso, se já tem graduação). Quando o polo ou a cidade já estão definidos, avance para qualificar: objetivo com o curso, primeira graduação ou não, formato e horários, e o que falta para a simulação da bolsa.",
    "Sobre valores: diga que trabalhamos com bolsas de estudo, que dependem da disponibilidade, e que o consultor faz a simulação. Nunca fale em valor de tabela.",
    `Processo aprovado pelo gestor (marcação automática, confira com a conversa):\n${step.steps.map(s => `${s.done ? "Concluído" : s.key === step.current ? "Detectado agora" : "Pendente"}: ${s.label}. ${s.instruction}`).join("\n")}`,
    step.suggestion ? `Texto de referência da próxima etapa:\n${step.suggestion.text}` : ""
  ].filter(Boolean).join("\n\n");
  // the summary of the whole story of the client (when the consultant already asked for it) helps the reply not to repeat questions
  const brief = briefJson(await lastBriefOf(ticket.id));
  const anonymize = (value: string) => {
    const name = String(lead?.name || s.leadName || "").trim();
    const withoutName = maskNamedPerson(value, name);
    return maskPii(withoutName).replace(/Nome:\s*[^\n]*/gi, "Nome: já informado");
  };
  const story = brief ? `Resumo do histórico do cliente: ${anonymize(brief.resumo)}${brief.pendencias?.length ? `\nPendências: ${brief.pendencias.map(anonymize).join("; ")}` : ""}` : "";
  // the way this consultant writes (his own earlier messages, masked), only when the manager keeps it on
  const style = config.learnStyle ? styleGuide(await styleExamplesOf(Number(req.user.id)).catch(() => [])) : "";
  const summary = [state ? anonymize(briefOf(state)) : "", story, style, guide, mode ? `Variação pedida pelo consultor: ${MODES[mode]}` : ""].filter(Boolean).join("\n\n");
  const contextKey = createHash("sha256").update(JSON.stringify({ messageId: last.id, body: last.body, summary, mode, progress: step.steps.map(s => [s.key, s.done]) })).digest("hex");
  const { request, cached } = await reserveSuggestion(config, ticket, Number(req.user.id), contextKey, { kind: "suggestion", mode });
  const sourcesOf = (r: CopilotRequest) => { try { return JSON.parse(r.sources || "[]"); } catch { return []; } };
  const stored = request.status === "ready" ? splitStored(request.text) : { step: null, text: "" };
  if (cached) return res.json({ id: request.id, text: stored.text, step: stored.step, sources: sourcesOf(request), cached: true, note: request.status === "pending" && Date.now() - +new Date(request.createdAt) < 180000 ? "A sugestão desta mensagem já está sendo preparada. Aguarde." : "Esta mensagem já foi processada. Peça uma variação ou aguarde uma nova mensagem." });
  // the free text of the step (the reminder while the lead does not answer, or the message of the step): used when the AI gives nothing
  const fallback = followUp && step.suggestion?.text ? String(step.suggestion.text) : "";
  try {
    let raw = "";
    let found: string[] = [];
    let empty = false;
    if (followUp) {
      // the conversation ends with the consultant: one plain call over the transcript (the model is never asked to continue its own turn)
      const apiKey = await resolveKey(agent);
      if (!apiKey) throw new Error("ERR_AI_NO_API_KEY");
      const transcript = history.map(t => `${t.role === "user" ? "Contato" : "Consultor"}: ${t.content}`).join("\n\n");
      const system = `Você escreve a próxima mensagem de um consultor de matrículas para o WhatsApp dele. O consultor revisa antes de enviar.\n\n${summary}`;
      raw = (await askOnce(agent, apiKey, system, `Conversa até agora:\n${transcript}\n\nEscreva a retomada do consultor.`, 350, { ticketId: ticket.id, kind: "copilot" })).text;
    } else {
      const result = await respond(agent, { ticket: null, accountingTicketId: ticket.id, usageKind: "copilot", history, summary, collected: known, sandbox: true });
      raw = String(result.text || "");
      found = result.sources || [];
      empty = !!(result.handoff || result.unknown);
    }
    const parts = splitNextStep(raw.replace(/\[(HANDOFF|DESCONHECIDO)\]/g, "").trim());
    const written = empty ? "" : midConversation(polishReply(parts.text), known);
    const text = written || fallback;
    const nextStep = written ? parts.step : null;
    const sources = [...new Set(found)].slice(0, 5);
    // stored with the step on its first line, so a repeated request (cached) shows the same step
    await request.update({ status: "ready", text: nextStep ? `PASSO: ${nextStep}\n${text}` : text, sources: JSON.stringify(sources) });
    return res.json({ id: request.id, text, step: nextStep, sources, mode, followUp, note: text ? "" : "Não há informação suficiente na base. Confira com a equipe e use o roteiro para continuar." });
  } catch (err) {
    // A failed attempt does not count in the daily limits (the token limits of the agent still account what the provider charged)
    await request.update({ status: "failed" });
    const code = String((err as Error).message || "");
    // a follow-up still has the free text of the step when the AI did not answer (never when the key is missing: the manager must know)
    if (fallback && !/ERR_AI_NO_API_KEY/.test(code)) return res.json({ id: null, text: fallback, step: null, sources: [], mode, followUp, note: "A IA não respondeu agora. Este é o texto pronto da etapa." });
    if (/ERR_AI_TOKEN_CAP|ERR_AI_RATE_REQUIRED/.test(code)) throw new AppError("ERR_COPILOT_TOKEN_LIMIT", 429);
    if (/ERR_AI_NO_API_KEY/.test(code)) throw new AppError("ERR_AI_NO_API_KEY", 400);
    throw new AppError("ERR_AI_SUGGEST_FAILED", 502);
  }
};

// The whole story of the client summed up by the AI, with the next step: what a consultant needs when the client comes back or arrives
// by a transfer. Paused when the daily limits of the suggestions are reached (it does not count in them), and made once per new message.
export const brief = (req: Request, res: Response) => withInstitutionOf({ ticketId: Number(req.params.ticketId) || null }, () => briefNow(req, res));
const briefNow = async (req: Request, res: Response) => {
  const ticket = await ticketOf(req);
  const config = await configOf();
  if (!eligible(ticket) || !config.enabled || !config.aiEnabled || !policyFor(config, ticket.whatsappId).enabled) throw new AppError("ERR_COPILOT_DISABLED", 403);
  const agent = await suggestionAgent(config, ticket);
  if (!agent) return res.json({ brief: null, note: "Peça ao administrador para escolher um agente nas configurações do copiloto." });
  const story = await contactTranscript(ticket, 60);
  if (!story.lastMessageId || !story.text) return res.json({ brief: null, note: "Ainda não há mensagens para resumir." });
  const contextKey = createHash("sha256").update(`brief:${story.lastMessageId}`).digest("hex");
  const { request, cached } = await reserveSuggestion(config, ticket, Number(req.user.id), contextKey, { kind: "brief" });
  if (cached) {
    const ready = request.status === "ready" ? briefJson(request) : null;
    return res.json({ id: request.id, brief: ready, cached: true, conversations: story.conversations, note: ready ? "" : request.status === "pending" ? "O resumo já está sendo preparado. Aguarde." : "Não foi possível resumir agora." });
  }
  try {
    const apiKey = await resolveKey(agent);
    if (!apiKey) throw new Error("ERR_AI_NO_API_KEY");
    const lead = await Lead.findOne({ where: { contactId: ticket.contactId } });
    const state = lead ? await hydrate(await loadState(lead.id), lead) : null;
    const side = sideOfSegment(ticket.segment) === "tutoria" ? "a TUTORIA (tutor do aluno matriculado)" : "o COMERCIAL (consultor de matrículas)";
    const privateName = String(lead?.name || state?.slots?.leadName || "").trim();
    const safeBrief = (value: string) => maskPii(maskNamedPerson(value, privateName)).replace(/Nome:\s*[^\n]*/gi, "Nome: já informado");
    const user = [`Quem atende esta conversa é ${side}.`, state ? `Ficha do CRM:\n${safeBrief(briefOf(state))}` : "", `Atendimentos anteriores: ${story.conversations}.`, `Histórico:\n${maskPii(maskNamedPerson(story.text, privateName))}`].filter(Boolean).join("\n\n");
    const out = await askOnce(agent, apiKey, briefSystem(), user, 700, { ticketId: ticket.id, kind: "copilot" });
    const parsed = parseBrief(out.text);
    await request.update({ status: parsed ? "ready" : "failed", text: parsed ? JSON.stringify(parsed) : null });
    return res.json({ id: request.id, brief: parsed, conversations: story.conversations, note: parsed ? "" : "A IA não conseguiu resumir esta conversa. Tente de novo depois de uma nova mensagem." });
  } catch (err) {
    await request.update({ status: "failed" });
    const code = String((err as Error).message || "");
    if (/ERR_AI_TOKEN_CAP|ERR_AI_RATE_REQUIRED/.test(code)) throw new AppError("ERR_COPILOT_TOKEN_LIMIT", 429);
    if (/ERR_AI_NO_API_KEY/.test(code)) throw new AppError("ERR_AI_NO_API_KEY", 400);
    throw new AppError("ERR_AI_SUGGEST_FAILED", 502);
  }
};

// The last summary of the client made for this conversation (opening the conversation again does not pay for a new one)
export const lastBrief = async (req: Request, res: Response) => {
  const ticket = await ticketOf(req);
  const row = await lastBriefOf(ticket.id);
  return res.json({ id: row?.id || null, brief: briefJson(row), createdAt: row?.createdAt || null });
};

const ownRequest = async (req: Request): Promise<CopilotRequest> => {
  const row = await CopilotRequest.findOne({ where: { id: Number(req.params.requestId), ticketId: Number(req.params.ticketId) } });
  if (!row) throw new AppError("ERR_NOT_FOUND", 404);
  if (row.userId !== Number(req.user.id) && !isManagerRole(roleOf(req.user))) throw new AppError("ERR_NO_PERMISSION", 403);
  return row;
};

// 👍 / 👎 on a suggestion or a summary (with an optional reason): what the team finds useful
export const feedback = async (req: Request, res: Response) => {
  const row = await ownRequest(req);
  const value = req.body?.feedback === "util" || req.body?.feedback === "nao_util" ? req.body.feedback : null;
  if (!value && req.body?.feedback !== null) throw new AppError("ERR_COPILOT_FEEDBACK", 400);
  await row.update({ feedback: value, feedbackReason: value === "nao_util" ? String(req.body?.reason || "").trim().slice(0, 300) || null : null });
  return res.json({ id: row.id, feedback: row.feedback });
};

// "Usar e editar": the suggestion went to the message box; the next message sent says if it went as it was or edited
export const take = async (req: Request, res: Response) => {
  const row = await ownRequest(req);
  await row.update({ outcome: "taken" });
  return res.json({ id: row.id, outcome: row.outcome });
};

// How the copilot is being used: per consultant, the suggestions and summaries asked, how many went out as they were, edited or were
// discarded, and the 👍 / 👎. From the start of the day `days` ago (default 30).
export const usage = async (req: Request, res: Response) => {
  const days = Math.min(180, Math.max(1, Number(req.query.days) || 30));
  const since = new Date(dayBounds().start.getTime() - (days - 1) * 86400000);
  const rows = await CopilotRequest.findAll({ where: { createdAt: { [Op.gte]: since } } as any, attributes: ["userId", "kind", "status", "outcome", "feedback"], raw: true }) as any[];
  const users = await User.findAll({ where: { id: [...new Set(rows.map(r => r.userId))] }, attributes: ["id", "name"] });
  const name = new Map(users.map(u => [u.id, u.name]));
  const blank = () => ({ suggestions: 0, briefs: 0, failed: 0, taken: 0, used: 0, edited: 0, discarded: 0, useful: 0, notUseful: 0 });
  const per = new Map<number, ReturnType<typeof blank>>();
  const total = blank();
  rows.forEach(r => {
    const m = per.get(r.userId) || blank();
    [m, total].forEach(x => {
      if (r.kind === "brief") x.briefs += 1; else x.suggestions += 1;
      if (r.status === "failed") x.failed += 1;
      if (r.outcome === "taken") x.taken += 1;
      if (r.outcome === "used") x.used += 1;
      if (r.outcome === "edited") x.edited += 1;
      if (r.outcome === "discarded") x.discarded += 1;
      if (r.feedback === "util") x.useful += 1;
      if (r.feedback === "nao_util") x.notUseful += 1;
    });
    per.set(r.userId, m);
  });
  return res.json({ days, total, users: [...per.entries()].map(([id, v]) => ({ userId: id, name: name.get(id) || `#${id}`, ...v })).sort((a, b) => b.suggestions + b.briefs - (a.suggestions + a.briefs)) });
};
