import { mecRulesOn } from "../helpers/Company";
import { operationTopics } from "../services/CommercialServices/Template";
import { docForThisInstallation } from "../services/CommercialServices/OperationText";
import { Request, Response } from "express";
import { asksCourseList, FOLDER_CAPTION } from "../services/CommercialServices/CourseFolder";
import AiAgent from "../models/AiAgent";
import Institution from "../models/Institution";
import { defaultInstitution, legacyInstitutionId } from "../helpers/Institution";
import { lastProcessEval, runProcessEval } from "../services/AiServices/ProcessEval";
import { getSetting, setSetting } from "../helpers/AppSettings";
import { getSecretSetting, setSecretSetting } from "../helpers/SecretSettings";
import { isMasked, maskSecret } from "../helpers/Secrets";
import makeCrud from "./crudFactory";
import axios from "axios";
import { Op, fn, col, QueryTypes } from "sequelize";
import sequelize from "../database";
import { aiError } from "../services/AiServices/Provider";
import AppError from "../errors/AppError";
import { roleOf } from "../helpers/Roles";
import KbDocument from "../models/KbDocument";
import KbChunk from "../models/KbChunk";
import AiUsage from "../models/AiUsage";
import Ticket from "../models/Ticket";
import Course from "../models/Course";

import { addDocument, indexDocument, ensureLegacy, searchChunks } from "../services/AiServices/Kb";
import { readScannedPdf } from "../services/AiServices/ScannedPdf";
import AiLearning from "../models/AiLearning";
import AiRule from "../models/AiRule";
import AiEvalCase from "../models/AiEvalCase";
import User from "../models/User";
import { logger } from "../utils/logger";
import AiAgentRevision from "../models/AiAgentRevision";
import { changedLabels, recordRevision, restoreRevision, snapshotOf } from "../services/AiServices/Revisions";
import { cleanExpect, cleanMessages, runCase } from "../services/AiServices/Eval";
import { KINDS, RuleKind, askModel, coachTurn, fromConversation, invalidateTraining } from "../services/AiServices/Training";
import { exampleText, normalizeResult, stageOfStep } from "../services/AiServices/TrainingText";
import { ExportedChat, looksLikeWhatsAppExport, maskPii, parseWhatsAppExport, toTranscript } from "../services/AiServices/ChatExport";
import { analyze as analyzeFile, planOf } from "../services/AiServices/TrainAnalyze";
import { cleanStage } from "../services/FlowServices/StageSpec";
import { build as buildGraph } from "../services/FlowServices/Templates";
import crypto from "crypto";
import { approve, discard } from "../services/AiServices/Learning";
import { respond } from "../services/AiServices/RunAiAgent";
import { priceOf, tokensToday } from "../services/AiServices/Usage";
import { cacheFactorsOf } from "../services/AiServices/Prices";
import { boundedInt, policyOf } from "../services/AiServices/Policy";
import { INSTRUCTIONS_MAX, normalizeOptions, toolStagesOf, toolTagsOf } from "../services/AiServices/AgentOptions";
import { applyDraft, draftPatchOf } from "../services/AiServices/Draft";
import { hoursText } from "../services/AiServices/Booking";
import { getBusinessConfig } from "../helpers/BusinessTime";
import { activityOf } from "../services/AiServices/AgentMetrics";
import Tag from "../models/Tag";
import LeadStage from "../models/LeadStage";
import { DEFAULT_SLOTS } from "../services/AiServices/Tools";

import { isUrlSafe, safeRequest } from "../helpers/SafeUrl";
import { dayBounds, shiftDays, getAppTz } from "../helpers/AppTime";
import ChatFlow from "../models/ChatFlow";
import { parseGraph, stripGraphSecrets } from "../services/FlowServices/Graph";
import ChatFlowRun from "../models/ChatFlowRun";
import ChatFlowStat from "../models/ChatFlowStat";
import { AGENT_TEMPLATES, convertAgent, templateSummary } from "../services/FlowServices/AgentTemplates";
import { COMMERCIAL_TEMPLATE_KEY, LEGACY_COMMERCIAL_TEMPLATE_KEY } from "../services/CommercialServices/Template";
import { generateAgent } from "../services/FlowServices/GenerateAgent";
import { defaultProvider } from "../services/AiServices/Keys";
import { ensurePipeline } from "../services/CommercialServices/Pipeline";
import { cleanCommercial } from "../services/CommercialServices/Config";
import { cleanConnectionIds } from "../helpers/AgentConnections";
import { kbDocumentBelongsToAgent } from "../services/AiServices/KnowledgeBaseScope";
import { textOfZip } from "../services/AiServices/TrainZip";
import { resolveAgentInstitutionId } from "../services/AiServices/AgentInstitution";

// The agent's own AI key is the administrator's: while the agent has it, only the administrator changes its provider, or another provider would
// receive that key (Anthropic's key sent to OpenAI). The same provider (another model of it) stays with the coordination; an agent without its
// own key uses the global keys. The ONE place of this rule: the save (beforeSave) and the restore of an earlier version both call it.
const assertProviderChange = (agent: any, provider: any, user: any): void => {
  if (provider === undefined || provider === null || provider === agent.provider) return;
  if (roleOf(user || {}) === "admin") return;
  if (String(agent.getDataValue("apiKey") || "").trim()) throw new AppError("ERR_NO_PERMISSION", 403);
};

const crud = makeCrud(AiAgent, {
  fields: [
    "name",
    "institutionId",
    "provider",
    "model",
    "apiKey",
    "systemPrompt",
    "knowledgeBase",
    "handoffMessage",
    "maxHistory",
    "active",
    "queueId",
    "whatsappId",
    "whatsappIds",
    "persona",
    "maxTokens",
    "dailyTokenCap",
    "handoffAfterTurns",
    "waitSeconds",
    "slots",
    "functions",
    "reviewNumber",
    "reviewWhatsappId",
    "learnFromTeam"
  ],
  required: ["name", "model"],
  beforeSave: async (data, req, existing) => {
    // how the agent stands before this save: the history keeps what the save changed (written in afterSave, before the answer goes out)
    if (existing) (req as any).agentBefore = snapshotOf(existing);
    if (data.institutionId !== undefined) {
      const institutionId = Number(data.institutionId);
      const institution = Number.isInteger(institutionId) && institutionId > 0
        ? await Institution.findOne({ where: { id: institutionId, active: true } as any, attributes: ["id"] })
        : null;
      if (!institution) throw new AppError("ERR_INSTITUTION_NOT_FOUND", 404);
      data.institutionId = institution.id;
    } else if (!existing) {
      data.institutionId = (await defaultInstitution())?.id || undefined;
    }
    if (data.provider !== undefined && !["openai", "anthropic", "gemini"].includes(data.provider)) throw new AppError("ERR_AI_PROVIDER_INVALID");
    const limits: Record<string, [number, number, number]> = {
      maxTokens: [350, 100, 1200], maxHistory: [12, 6, 24], waitSeconds: [4, 0, 15],
      handoffAfterTurns: [14, 1, 100], dailyTokenCap: [300000, 0, 100000000]
    };
    for (const [key, [fallback, min, max]] of Object.entries(limits)) {
      if (data[key] !== undefined) data[key] = boundedInt(data[key], fallback, min, max);
    }
    if (data.persona !== undefined) {
      if (!data.persona || typeof data.persona !== "object" || Array.isArray(data.persona)) throw new AppError("ERR_AI_PERSONA_INVALID");
      data.persona = { ...data.persona, ...policyOf(data.persona), ...normalizeOptions(data.persona) };
      // the tags the agent may put: only tags that exist, with their current name (the model chooses among these names)
      const wanted = toolTagsOf(data.persona).map(t => t.id);
      const tags = wanted.length ? await Tag.findAll({ where: { id: wanted }, attributes: ["id", "name"] }) : [];
      data.persona.toolTags = tags.map(t => ({ id: t.id, name: String(t.name).trim().slice(0, 60) })).filter(t => t.name);
      // the columns mover_etapa may use: open columns that exist, with their current name; never a won ("Matriculado") nor a lost one
      const stageIds = toolStagesOf(data.persona).map(t => t.id);
      const stages = stageIds.length ? await LeadStage.findAll({ where: { id: stageIds }, attributes: ["id", "name", "type"] }) : [];
      data.persona.toolStages = stages.filter(st => st.type === "open" && !/matr[ií]cul/i.test(String(st.name))).map(st => ({ id: st.id, name: String(st.name).trim().slice(0, 60) })).filter(st => st.name);
    }
    if (data.systemPrompt !== undefined && data.systemPrompt !== null && String(data.systemPrompt).length > INSTRUCTIONS_MAX) throw new AppError("ERR_AI_INSTRUCTIONS_TOO_LONG");
    if (data.slots !== undefined && data.slots !== null) {
      if (!Array.isArray(data.slots) || data.slots.length > 10) throw new AppError("ERR_AI_SLOTS_INVALID");
      const seen = new Set<string>();
      data.slots = data.slots.map((slot: any) => {
        const key = String(slot?.key || "");
        const label = String(slot?.label || "").trim();
        if (!/^[a-z][a-z0-9_]{0,39}$/.test(key) || !label || label.length > 150 || seen.has(key) || ["constructor", "prototype", "__proto__"].includes(key)) throw new AppError("ERR_AI_SLOTS_INVALID");
        seen.add(key);
        return { key, label, required: slot.required === true };
      });
    }

    if (isMasked(data.apiKey)) delete data.apiKey;
    // The agent's own key beats the global one: whoever sets it receives the conversations and the cost in their account. Like the global
    // AI keys, it is the administrator's alone; the coordination edits the rest of the agent (an empty key from the form changes nothing).
    if (data.apiKey !== undefined && roleOf((req as any).user || {}) !== "admin") {
      if (String(data.apiKey || "").trim()) throw new AppError("ERR_NO_PERMISSION", 403);
      delete data.apiKey;
    }
    // ...and while the agent has that key, its provider stays (assertProviderChange, also on a restore of an earlier version)
    if (existing) assertProviderChange(existing, data.provider, (req as any).user);
    // what the administrator adjusted for the commercial attendance: only known keys, each cleaned
    if (data.persona && typeof data.persona === "object" && data.persona.commercial !== undefined) data.persona = { ...data.persona, commercial: cleanCommercial(data.persona.commercial) };
    if (data.reviewNumber !== undefined) {
      const digits = String(data.reviewNumber || "").replace(/\D/g, "");
      if (digits && (digits.length < 10 || digits.length > 15)) throw new AppError("ERR_REVIEW_NUMBER_INVALID");
      // Brazilian numbers typed with area code only get the country code
      data.reviewNumber = digits ? (digits.length <= 11 ? `55${digits}` : digits) : null;
    }
    if (data.functions !== undefined) {
      // only what the tools can use: a short name, when to use it and a flow
      const seen = new Set<string>();
      data.functions = (Array.isArray(data.functions) ? data.functions : [])
        .map((f: any) => ({ name: String(f?.name || "").toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 30), description: String(f?.description || "").trim().slice(0, 200), flowId: Number(f?.flowId) || 0 }))
        .filter((f: any) => f.name && f.description && f.flowId && !seen.has(f.name) && seen.add(f.name))
        .slice(0, 10);
    }
    ["queueId", "whatsappId", "reviewWhatsappId"].forEach(k => {
      if (data[k] === "" || data[k] === 0) data[k] = null;
    });
    // the connections come as a list; the single one it had before moves into it, so the list is the only place to look
    if (data.whatsappIds !== undefined) {
      data.whatsappIds = cleanConnectionIds(data.whatsappIds);
      data.whatsappId = null;
    }
    return data;
  },
  afterSave: async (row, req, created) => {
    const before = (req as any).agentBefore;
    if (!created && before) await recordRevision(row.id, before, snapshotOf(row), Number(req.user?.id) || null).catch(err => logger.warn(`agent history not saved: ${err}`));
  }
});

const crudIndex = crud.index;
export const index = async (req: Request, res: Response): Promise<Response> => {
  const legacyId = await legacyInstitutionId();
  const proxy: any = { ...res, json: (rows: any[]) => res.json(rows.map(row => {
    const value = row?.toJSON ? row.toJSON() : row;
    return { ...value, institutionId: value.institutionId || legacyId };
  })) };
  return crudIndex(req, proxy);
};
export const { show, store, update } = crud;

// the agent goes with its blocks (the flows of kind agent that talk as it)
export const remove = async (req: Request, res: Response): Promise<Response> => {
  const flows = await ChatFlow.findAll({ where: { agentId: Number(req.params.id) } });
  for (const f of flows) {
    // eslint-disable-next-line no-await-in-loop
    await ChatFlowRun.destroy({ where: { flowId: f.id } });
    // eslint-disable-next-line no-await-in-loop
    await ChatFlowStat.destroy({ where: { flowId: f.id } });
    // eslint-disable-next-line no-await-in-loop
    await f.destroy();
  }
  return crud.remove(req, res);
};

// G1 (ui_v2_agentes): a copy of the agent, TURNED OFF and with no number, queue of review or phone of its own (it answers nobody until the
// team sets it and turns it on). It takes the settings, the persona (without a pending draft), its own knowledge (the documents and their
// pieces, copied in the database: nothing is read again by the AI) and its blocks as a draft. The documents shared by every agent stay shared.
// What the team taught this agent (learnings, rules, test cases) and its history are not copied. The key of the provider stays sealed.
export const duplicate = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  // an agent with its own key of the provider: only the administrator copies it (the coordination never creates an agent with a key,
  // and a copy would be a new agent with the administrator's key)
  if (String(agent.getDataValue("apiKey") || "").trim() && roleOf((req as any).user || {}) !== "admin") throw new AppError("ERR_NO_PERMISSION", 403);
  const v: any = agent.get({ plain: true });
  const persona = v.persona && typeof v.persona === "object" && !Array.isArray(v.persona) ? { ...v.persona } : v.persona;
  if (persona && typeof persona === "object") delete persona.draft;
  const copy = await AiAgent.create({
    name: `${agent.name} (cópia)`.slice(0, 80),
    institutionId: v.institutionId,
    provider: v.provider,
    model: v.model,
    apiKey: agent.getDataValue("apiKey"),
    systemPrompt: v.systemPrompt,
    knowledgeBase: v.knowledgeBase,
    handoffMessage: v.handoffMessage,
    maxHistory: v.maxHistory,
    persona,
    maxTokens: v.maxTokens,
    dailyTokenCap: v.dailyTokenCap,
    handoffAfterTurns: v.handoffAfterTurns,
    waitSeconds: v.waitSeconds,
    functions: v.functions,
    slots: v.slots,
    learnFromTeam: v.learnFromTeam,
    queueId: v.queueId,
    active: false,
    whatsappId: null,
    whatsappIds: null,
    reviewNumber: null,
    reviewWhatsappId: null
  } as any);
  const docs = await KbDocument.findAll({ where: { agentId: agent.id } as any });
  for (const d of docs) {
    // eslint-disable-next-line no-await-in-loop
    const doc = await KbDocument.create({ title: d.title, kind: d.kind, source: d.source, keywords: d.keywords, topic: d.topic, courseId: d.courseId, content: d.content, agentId: copy.id } as any);
    // eslint-disable-next-line no-await-in-loop
    const chunks = await KbChunk.findAll({ where: { documentId: d.id }, order: [["position", "ASC"]] });
    // eslint-disable-next-line no-await-in-loop
    if (chunks.length) await KbChunk.bulkCreate(chunks.map(c => ({ documentId: doc.id, position: c.position, content: c.content, contentNorm: c.contentNorm, embedding: c.embedding })) as any);
  }
  const flows = await ChatFlow.findAll({ where: { agentId: agent.id, kind: "agent" } as any });
  for (const f of flows) {
    // eslint-disable-next-line no-await-in-loop
    await ChatFlow.create({ name: `${f.name} (cópia)`.slice(0, 80), kind: "agent", agentId: copy.id, description: f.description, entry: f.entry, draft: JSON.stringify(stripGraphSecrets(parseGraph(f.draft))), createdBy: uid(req) } as any);
  }
  return res.status(201).json({ id: copy.id, name: copy.name, active: false, documents: docs.length, flows: flows.length });
};

export const getKeys = async (_req: Request, res: Response): Promise<Response> =>
  res.json({
    anthropic: maskSecret(await getSecretSetting("ai_anthropic_key")) || "",
    openai: maskSecret(await getSecretSetting("ai_openai_key")) || "",
    gemini: maskSecret(await getSecretSetting("ai_gemini_key")) || "",
    // the administrator key of the OpenAI organization: only to read the real costs (Configurações → Custos), never to answer
    openaiAdmin: maskSecret(await getSecretSetting("ai_openai_admin_key")) || ""
  });

// Interações: the working hours the agent offers when it books a call or a visit (Configurações → Horário e atendimento; without them, the
// standard week), in the words it uses with the lead
export const bookingHours = async (_req: Request, res: Response): Promise<Response> => {
  const config = await getBusinessConfig().catch(() => null);
  return res.json({ hours: hoursText(config), custom: !!(config && config.enabled) });
};

// which providers have a general key saved (only yes or no, never the key): the agent settings list the Gemini models only when it has one
export const providers = async (_req: Request, res: Response): Promise<Response> =>
  res.json({
    anthropic: !!(await getSecretSetting("ai_anthropic_key")),
    openai: !!(await getSecretSetting("ai_openai_key")),
    gemini: !!(await getSecretSetting("ai_gemini_key"))
  });

export const setKeys = async (req: Request, res: Response): Promise<Response> => {
  const { anthropic, openai, gemini, openaiAdmin } = req.body;
  if (openaiAdmin !== undefined && !isMasked(openaiAdmin)) {
    await setSecretSetting("ai_openai_admin_key", String(openaiAdmin || "").trim());
  }
  if (anthropic !== undefined && !isMasked(anthropic)) {
    await setSecretSetting("ai_anthropic_key", anthropic);
  }
  if (openai !== undefined && !isMasked(openai)) {
    await setSecretSetting("ai_openai_key", openai);
  }
  if (gemini !== undefined && !isMasked(gemini)) {
    await setSecretSetting("ai_gemini_key", String(gemini || "").trim());
  }
  return res.json({ ok: true });
};

// ------------------------------------------------------------------ agents in blocks

const DEFAULT_MODEL = "claude-haiku-5-5";
const uid = (req: Request): number => Number(req.user.id);

export const agentTemplates = async (_req: Request, res: Response): Promise<Response> => res.json(AGENT_TEMPLATES.map(templateSummary));

// An agent made from a ready example: the persona, a few answers in the knowledge base and the blocks. It starts turned off (and as
// a draft): nobody is answered until the team reviews it, publishes it and turns it on.
interface NewAgent {
  institutionId: number;
  name: string;
  persona: { systemPrompt: string; tone: string; rules: string; forbidden: string; handoffMessage: string; unknownMessage: string; assistantName?: string };
  faq: Array<{ title: string; content: string; keywords?: string }>;
  graph: any;
  description: string;
  kb?: Array<{ title: string; content: string; topic: string; keywords?: string }>;
  // map (and create when missing) the columns of the commercial funnel
  funnel?: boolean;
}

// the agent (turned off), its answers in the knowledge base and its blocks (a draft)
const createAgentWithFlow = async (a: NewAgent, userId: number): Promise<{ agentId: number; flowId: number; funnel?: { created: string[]; missing: string[] } }> => {
  const access = await defaultProvider();
  const agent = await AiAgent.create({
    name: a.name,
    institutionId: a.institutionId,
    provider: access.provider,
    model: access.model || DEFAULT_MODEL,
    systemPrompt: a.persona.systemPrompt,
    handoffMessage: a.persona.handoffMessage,
    persona: { tone: a.persona.tone, rules: a.persona.rules, forbidden: a.persona.forbidden, unknownMessage: a.persona.unknownMessage, ...(a.persona.assistantName ? { assistantName: a.persona.assistantName } : {}) },
    active: false,
    maxTokens: 350,
    handoffAfterTurns: 14,
    waitSeconds: 4,
    learnFromTeam: true
  } as any);
  for (const f of a.faq) {
    // eslint-disable-next-line no-await-in-loop
    await addDocument({ title: f.title, content: f.content, kind: "faq", source: "texto", keywords: f.keywords, agentId: agent.id } as any);
  }
  for (const k of a.kb || []) {
    // eslint-disable-next-line no-await-in-loop
    await addDocument({ title: k.title, content: k.content, kind: "doc", source: "texto", keywords: k.keywords, topic: k.topic, agentId: agent.id } as any);
  }
  const flow = await ChatFlow.create({ name: a.name, kind: "agent", agentId: agent.id, entry: JSON.stringify({ type: "agent", keywords: [] }), draft: JSON.stringify(a.graph), description: a.description, createdBy: userId } as any);
  const funnel = a.funnel ? await ensurePipeline({ create: true }) : undefined;
  // the commercial agent also learns the national norms of the register (their status included)
  if ((a.kb || []).some(k => k.topic === "institutional/mec")) await (await import("../services/CommercialServices/MecDefaults")).syncMecKnowledge().catch(err => logger.warn(`norms not taught to the new agent: ${err}`));
  return { agentId: agent.id, flowId: flow.id, ...(funnel ? { funnel: { created: funnel.created, missing: funnel.missing } } : {}) };
};

export const introPreview = async (req: Request, res: Response): Promise<Response> => {
  const { introText } = await import("../services/CommercialServices/Rules");
  const assistantName = String(req.query.assistantName || "").trim().slice(0, 40);
  const greeting = String(req.query.greeting || "").trim().slice(0, 500);
  return res.json({ text: introText({ assistantName, ...(greeting ? { commercial: { greeting } } : {}) } as any, String(req.query.first || "") .slice(0, 40)) });
};

export const fromTemplate = async (req: Request, res: Response): Promise<Response> => {
  const institutionId = await resolveAgentInstitutionId(req.body?.institutionId, (await defaultInstitution())?.id || null, async id =>
    Institution.findOne({ where: { id, active: true } as any, attributes: ["id"] })
  );
  const asked = req.body?.template === LEGACY_COMMERCIAL_TEMPLATE_KEY ? COMMERCIAL_TEMPLATE_KEY : req.body?.template;
  const found = AGENT_TEMPLATES.find(x => x.key === asked);
  if (!found) throw new AppError("ERR_NOT_FOUND", 404);
  // the passages of the current operation (rules of the MEC as it applies them, its polos, fees and calendar) only where they are on
  const kept = mecRulesOn() || !found.kb ? found : { ...found, kb: found.kb.filter(k => !operationTopics().has(k.topic)) };
  // with the rules on in another installation, their texts carry no polo, state or brand of the current operation (QA-R07)
  const t = kept.kb ? { ...kept, kb: kept.kb.map(docForThisInstallation) } : kept;
  // one name on the screen: the commercial agent is known inside the system by the name it introduces itself with
  const presented = String(req.body?.assistantName || "").trim().slice(0, 40);
  const name = String(req.body?.name || (presented ? `${t.name} – ${presented}` : t.name)).trim().slice(0, 80) || t.name;
  // the funnel of the commercial agent is mapped and completed unless the person unchecked it
  const funnel = !!t.commercial && req.body?.createFunnel !== false;
  // the name the assistant presents itself with (optional) and the tone chosen on the screen of creation
  const assistantName = String(req.body?.assistantName || "").trim().slice(0, 40);
  const tone = String(req.body?.tone || "").trim().slice(0, 200);
  const persona = { ...(t.persona as any), ...(assistantName ? { assistantName } : {}), ...(tone ? { tone } : {}) };
  return res.status(201).json(await createAgentWithFlow({ institutionId, name, persona, faq: t.faq, kb: t.kb, graph: t.graph, description: `Modelo: ${t.name}`, funnel }, uid(req)));
};

// "Criar com IA": a description of the business becomes the agent, its answers and its blocks (checked and fixed by the system before
// it is shown); it opens as a draft for the team to review
export const generate = async (req: Request, res: Response): Promise<Response> => {
  const institutionId = await resolveAgentInstitutionId(req.body?.institutionId, (await defaultInstitution())?.id || null, async id =>
    Institution.findOne({ where: { id, active: true } as any, attributes: ["id"] })
  );
  const description = String(req.body?.description || "").trim().slice(0, 3000);
  if (description.length < 20) throw new AppError("ERR_FIELD_REQUIRED_description", 400);
  const out = await generateAgent(description, req.body?.segment);
  const name = String(req.body?.name || out.agent.name).trim().slice(0, 80) || out.agent.name;
  const made = await createAgentWithFlow({ institutionId, name, persona: out.agent.persona, faq: out.agent.faq, graph: out.agent.graph, description: "Criado com IA a partir da sua descrição" }, uid(req));
  return res.status(201).json({ ...made, attempts: out.attempts, issues: out.issues });
};

// The agent of today as blocks, in a draft (nothing changes for the people talking until it is published)
export const convert = async (req: Request, res: Response): Promise<Response> => {
  const agent = await AiAgent.findByPk(req.params.id);
  if (!agent) throw new AppError("ERR_NOT_FOUND", 404);
  const graph = await convertAgent(agent);
  const flow = await ChatFlow.create({ name: `${agent.name} (em blocos)`.slice(0, 80), kind: "agent", agentId: agent.id, entry: JSON.stringify({ type: "agent", keywords: [] }), draft: JSON.stringify(graph), description: "Convertido do agente de prompt único", createdBy: uid(req) } as any);
  return res.status(201).json({ flowId: flow.id });
};

// ------------------------------------------------------------------ knowledge base

const loadAgent = async (id: string) => {
  const agent = await AiAgent.findByPk(id);
  if (!agent) throw new AppError("ERR_NOT_FOUND", 404);
  return agent;
};

const loadKbDocumentForAgent = async (req: Request) => {
  const agent = await loadAgent(req.params.id);
  const doc = await KbDocument.findByPk(req.params.docId);
  if (!doc || !kbDocumentBelongsToAgent(doc.agentId, agent.id)) throw new AppError("ERR_NOT_FOUND", 404);
  return doc;
};

export const kbList = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  await ensureLegacy(agent);
  const docs = await KbDocument.findAll({
    where: { agentId: { [Op.or]: [agent.id, null] } } as any,
    attributes: { exclude: ["content"] },
    order: [["id", "DESC"]]
  });
  const counts: any[] = await KbChunk.findAll({
    attributes: ["documentId", [fn("COUNT", col("id")), "n"]],
    where: { documentId: docs.map(d => d.id) },
    group: ["documentId"],
    raw: true
  });
  return res.json(
    docs.map(d => ({ ...d.toJSON(), chunks: Number(counts.find(c => c.documentId === d.id)?.n || 0), shared: d.agentId === null }))
  );
};

export const kbShow = async (req: Request, res: Response): Promise<Response> => {
  const doc = await loadKbDocumentForAgent(req);
  return res.json(doc);
};

// the subject of a document: "institutional/tutoring", "courses/12/overview" (the passages are read only when the question is about it)
const topicOf = (v: any): string | null => {
  const t = String(v ?? "").trim().toLowerCase();
  if (!t) return null;
  if (!/^[a-z0-9_-]+(\/[a-z0-9_-]+){0,2}$/.test(t)) throw new AppError("ERR_KB_TOPIC_INVALID", 400);
  return t;
};
const courseOf = async (v: any): Promise<number | null> => {
  const id = Number(v);
  if (!id) return null;
  if (!(await Course.findByPk(id, { attributes: ["id"] }))) throw new AppError("ERR_NOT_FOUND", 404);
  return id;
};

export const kbAdd = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const { title, content, kind, keywords, shared, topic, courseId } = req.body || {};
  const text = String(content || "").trim();
  if (!String(title || "").trim()) throw new AppError("ERR_FIELD_REQUIRED_title");
  if (!text) throw new AppError("ERR_KB_EMPTY");
  const doc = await addDocument({
    title,
    content: text.slice(0, 200000),
    kind: kind === "faq" ? "faq" : "doc",
    keywords,
    topic: topicOf(topic),
    courseId: await courseOf(courseId),
    agentId: shared ? null : agent.id
  });
  return res.status(201).json(doc);
};

export const kbUpdate = async (req: Request, res: Response): Promise<Response> => {
  const doc = await loadKbDocumentForAgent(req);
  const { title, content, keywords, topic, courseId } = req.body || {};
  await doc.update({
    ...(topic !== undefined ? { topic: topicOf(topic) } : {}),
    ...(courseId !== undefined ? { courseId: await courseOf(courseId) } : {}),
    ...(title !== undefined ? { title: String(title).trim().slice(0, 250) } : {}),
    ...(content !== undefined ? { content: String(content).slice(0, 200000) } : {}),
    ...(keywords !== undefined ? { keywords } : {})
  });
  await indexDocument(doc);
  return res.json(doc);
};

export const kbRemove = async (req: Request, res: Response): Promise<Response> => {
  const doc = await loadKbDocumentForAgent(req);
  await KbChunk.destroy({ where: { documentId: doc.id } });
  await doc.destroy();
  return res.json({ message: "deleted" });
};

// text of an uploaded file: txt/md/csv/json as they are, PDF and DOCX through their readers
const textOfFile = async (file: Express.Multer.File): Promise<string> => {
  const name = file.originalname.toLowerCase();
  if (name.endsWith(".pdf")) {
    // the same PDF reader of the analyses (pdfjs, kept up to date), never the old pdf-parse with its old pdf.js
    const { pdfText, countPdfPages } = await import("../analysis/services/pdf/parser");
    const text = await pdfText(file.buffer);
    // scanned (no text at all): the AI reads the pages as pictures, inside the page and spending caps (AiServices/ScannedPdf.ts)
    if (!String(text || "").trim()) return readScannedPdf(file.buffer, (await countPdfPages(file.buffer).catch(() => 1)) || 1);
    return text;
  }
  if (name.endsWith(".docx")) {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mammoth = require("mammoth");
    return (await mammoth.extractRawText({ buffer: file.buffer })).value;
  }
  if (/\.(txt|md|csv|json|html?)$/.test(name)) {
    const raw = file.buffer.toString("utf8");
    return /\.html?$/.test(name) ? stripHtml(raw) : raw;
  }
  throw new AppError("ERR_KB_FILE_TYPE");
};

const stripHtml = (html: string): string =>
  html
    .replace(/<(script|style|nav|footer|header)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|div|h[1-6]|li|tr|br)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*/g, "\n\n")
    .trim();

export const kbUpload = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const file = (req as any).file as Express.Multer.File | undefined;
  if (!file) throw new AppError("ERR_KB_EMPTY");
  let text = "";
  try {
    text = (await textOfFile(file)).trim();
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError("ERR_KB_FILE_READ");
  }
  if (!text) throw new AppError("ERR_KB_FILE_READ");
  const doc = await addDocument({
    title: String(req.body?.title || "").trim() || file.originalname,
    content: text.slice(0, 200000),
    source: "arquivo",
    topic: topicOf(req.body?.topic),
    courseId: await courseOf(req.body?.courseId),
    agentId: req.body?.shared === "true" ? null : agent.id
  });
  return res.status(201).json(doc);
};

export const kbFromUrl = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const url = String(req.body?.url || "").trim();
  if (!(await isUrlSafe(url))) throw new AppError("ERR_KB_URL");
  let html = "";
  try {
    const r = await safeRequest({ url, method: "GET", timeout: 10000, maxContentLength: 2 * 1024 * 1024, responseType: "text" });
    html = String(r.data);
  } catch (err) {
    throw new AppError("ERR_KB_URL_FETCH");
  }
  const text = stripHtml(html);
  if (text.length < 40) throw new AppError("ERR_KB_URL_FETCH");
  const doc = await addDocument({
    title: String(req.body?.title || "").trim() || url.replace(/^https?:\/\//, "").slice(0, 120),
    content: text.slice(0, 200000),
    source: "url",
    topic: topicOf(req.body?.topic),
    courseId: await courseOf(req.body?.courseId),
    agentId: req.body?.shared ? null : agent.id
  });
  return res.status(201).json(doc);
};

// ------------------------------------------------------------------ tester and usage

// "Testar agente": the same brain without WhatsApp. Nothing is written except the usage (not counted against the daily limit).
// The draft of the agent: changes kept apart (in persona.draft) while the published version keeps answering the leads. "Testar" can use
// it; publishing is the normal save, which replaces the persona and so clears the draft (and records the history).
export const saveDraft = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const draft = draftPatchOf(req.body);
  const persona = { ...((agent.persona as any) || {}), draft: { ...draft, savedAt: new Date().toISOString(), savedBy: Number(req.user.id) || null } };
  await agent.update({ persona } as any);
  return res.json({ draft: persona.draft });
};
export const discardDraft = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const persona = { ...((agent.persona as any) || {}) };
  delete persona.draft;
  await agent.update({ persona } as any);
  return res.json({ ok: true });
};
// the agent as the draft would make it, only in memory (never saved); also used by the flow simulator
export const withDraft = (agent: AiAgent): AiAgent => {
  const draft = (agent.persona as any)?.draft;
  return draft ? applyDraft(agent, draft) : agent;
};

export const test = async (req: Request, res: Response): Promise<Response> => {
  const loaded = await loadAgent(req.params.id);
  // "Testar" in the editor sends what is on the screen (not saved yet): it is applied only in memory, like a draft
  const onScreen = req.body?.draft && typeof req.body.draft === "object" && !Array.isArray(req.body.draft) ? req.body.draft : null;
  const agent = onScreen ? applyDraft(loaded, onScreen) : req.body?.useDraft ? withDraft(loaded) : loaded;
  const history = (Array.isArray(req.body?.messages) ? req.body.messages : [])
    .filter((m: any) => m && ["user", "assistant"].includes(m.role) && String(m.content || "").trim())
    .map((m: any) => ({ role: m.role, content: String(m.content).slice(0, 2000) }));
  if (!history.length || history[history.length - 1].role !== "user") throw new AppError("ERR_AI_NO_HISTORY");
  // a question for the list of courses ("quais voces ten?") is answered in production with the folder and the question of the area,
  // without the model (RunInboundAutomation folderFirst); the tester shows the same, so what is seen here is what the lead receives
  const lastUserText = String(history[history.length - 1].content || "");
  if (asksCourseList(lastUserText) && !history.some((m: any) => m.role === "assistant" && String(m.content).includes(FOLDER_CAPTION))) {
    return res.json({ text: `[folder com todos os cursos enviado]\n\n${FOLDER_CAPTION}`, folder: true, handoff: false, unknown: false, sources: [], tools: [], collected: req.body?.collected || {}, tokens: 0 });
  }
  try {
    const result = await respond(agent, {
      ticket: null,
      history,
      collected: req.body?.collected || {},
      summary: null,
      sandbox: true
    });
    return res.json({
      text: result.handoff
        ? "(o agente passaria a conversa para uma pessoa)"
        : result.unknown
        ? "(o agente não sabe responder: avisaria a equipe e guardaria a pergunta para você ensinar)"
        : [result.text, result.handoffText].filter(Boolean).join("\n\n"),
      handoff: result.handoff || !!result.qualified,
      unknown: result.unknown,
      sources: result.sources,
      tools: result.tools,
      collected: result.collected,
      tokens: result.tokens
    });
  } catch (err) {
    throw aiError(err, "teste", agent.model);
  }
};

export const usage = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const days = Math.min(30, Math.max(1, Number(req.query.days) || 7));
  const since = shiftDays(dayBounds().start, -(days - 1));
  const rows: any[] = await AiUsage.findAll({
    attributes: ["model", "kind", [fn("SUM", col("inputTokens")), "input"], [fn("SUM", col("outputTokens")), "output"], [fn("SUM", col("cacheReadTokens")), "cacheRead"], [fn("SUM", col("cacheWriteTokens")), "cacheWrite"], [fn("COUNT", col("id")), "calls"]],
    where: { agentId: agent.id, createdAt: { [Op.gte]: since } },
    group: ["model", "kind"],
    raw: true
  });
  const perDay: any[] = await sequelize.query(
    `SELECT TO_CHAR("createdAt" AT TIME ZONE :tz, 'YYYY-MM-DD') AS day, SUM("inputTokens") AS input, SUM("outputTokens") AS output, COUNT(*) AS calls
       FROM "AiUsage" WHERE "agentId" = :id AND kind <> 'test' AND "createdAt" >= :since GROUP BY 1 ORDER BY 1`,
    { replacements: { tz: getAppTz(), id: agent.id, since }, type: QueryTypes.SELECT }
  ).catch(() => []);
  // the conversations THIS agent answered (a ticket counts once, for the agent whose model calls and turns are in it); the copilot's
  // suggestions to a consultant are not conversations the agent answered
  const answeredRows: any[] = await sequelize.query(
    `SELECT COUNT(*) AS n FROM (
       SELECT "ticketId" FROM "AiUsage" WHERE "agentId" = :id AND "kind" NOT IN ('test', 'copilot') AND "ticketId" IS NOT NULL AND "createdAt" >= :since
       UNION SELECT "ticketId" FROM "AgentTurnLogs" WHERE "agentId" = :id AND "ticketId" IS NOT NULL AND "createdAt" >= :since
     ) t`,
    { replacements: { id: agent.id, since }, type: QueryTypes.SELECT }
  ).catch(() => []);
  const answered = Number(answeredRows[0]?.n || 0);
  const prices = new Map(await Promise.all([...new Set(rows.map(r => String(r.model)))].map(async model => [model, await priceOf(model)] as const)));
  const costUsd = rows.length && rows.some(r => !prices.get(r.model)) ? null : rows.reduce((sum, row) => {
    const price = prices.get(row.model);
    return sum + (price ? ((Number(row.input || 0) + Number(row.cacheRead || 0) * cacheFactorsOf(row.model)[0] + Number(row.cacheWrite || 0) * cacheFactorsOf(row.model)[1]) * price.in + Number(row.output || 0) * price.out) / 1e6 : 0);
  }, 0);

  const live = rows.filter(r => r.kind !== "test");
  const input = live.reduce((a, r) => a + Number(r.input || 0), 0);
  const output = live.reduce((a, r) => a + Number(r.output || 0), 0);
  const cacheRead = live.reduce((a, r) => a + Number(r.cacheRead || 0), 0);
  const cacheWrite = live.reduce((a, r) => a + Number(r.cacheWrite || 0), 0);
  // what the provider charges for the cached part of the prompt, as a share of the normal input price (Claude: reading 10%, writing 125%; GPT: reading 50%; Gemini: reading 25%)
  const [readX, writeX] = cacheFactorsOf(agent.model);
  const promptTotal = input + cacheRead + cacheWrite;
  return res.json({
    days,
    today: await tokensToday(agent.id),
    cap: agent.dailyTokenCap,
    total: { input, output, cacheRead, cacheWrite, cacheShare: promptTotal > 0 ? Math.round((cacheRead / promptTotal) * 100) : 0, calls: live.reduce((a, r) => a + Number(r.calls || 0), 0) },
    test: {
      input: rows.filter(r => r.kind === "test").reduce((sum, r) => sum + Number(r.input || 0), 0),
      output: rows.filter(r => r.kind === "test").reduce((sum, r) => sum + Number(r.output || 0), 0),
      calls: rows.filter(r => r.kind === "test").reduce((sum, r) => sum + Number(r.calls || 0), 0)
    },
    conversations: answered,
    perDay: perDay.map(d => ({ day: d.day, input: Number(d.input), output: Number(d.output), calls: Number(d.calls) })),
    // what the agent did in the period: messages sent, tools used (by name), activities in the CRM and hand-overs to the team
    activity: await activityOf(agent.id, since).catch(() => ({ messages: 0, tools: [], crmActions: 0, handoffs: 0 })),
    // only when the administrator typed the price of this model in Settings
    costUsd: costUsd === null ? null : Math.round(costUsd * 10000) / 10000

  });
};


// ------------------------------------------------------------------ learning (review what the agent should learn)

// "Which passages would the agent read for this question?" Helps the owner see what is missing from the base.
export const kbSearch = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const question = String(req.body?.question || "").trim();
  if (!question) throw new AppError("ERR_KB_EMPTY");
  await ensureLegacy(agent);
  const hits = await searchChunks(agent.id, question, 4);
  return res.json(hits.map(h => ({ title: h.title, content: h.content, score: Math.round(h.score * 1000) / 1000 })));
};

export const learningList = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const all = await AiLearning.findAll({ where: { agentId: agent.id }, order: [["id", "DESC"]], limit: 300 });
  const counts: Record<string, number> = { aguardando_equipe: 0, para_revisar: 0, aprovada: 0, descartada: 0 };
  all.forEach(r => { counts[r.status] = (counts[r.status] || 0) + 1; });
  const status = String(req.query.status || "");
  return res.json({ counts, rows: status ? all.filter(r => r.status === status) : all });
};

export const learningPending = async (_req: Request, res: Response): Promise<Response> =>
  res.json({ count: await AiLearning.count({ where: { status: "para_revisar" } }) });

const loadLearning = async (id: string) => {
  const row = await AiLearning.findByPk(id);
  if (!row) throw new AppError("ERR_NOT_FOUND", 404);
  return row;
};

export const learningUpdate = async (req: Request, res: Response): Promise<Response> => {
  const row = await loadLearning(req.params.id);
  const { question, suggestedAnswer } = req.body || {};
  await row.update({
    ...(question !== undefined ? { question: String(question).slice(0, 1000) } : {}),
    ...(suggestedAnswer !== undefined ? { suggestedAnswer: String(suggestedAnswer).slice(0, 4000), status: row.status === "aguardando_equipe" && String(suggestedAnswer).trim() ? "para_revisar" : row.status, answerSource: row.answerSource || "dono" } : {})
  });
  return res.json(row);
};

export const learningApprove = async (req: Request, res: Response): Promise<Response> => {
  const row = await loadLearning(req.params.id);
  if (row.status === "aprovada") throw new AppError("ERR_LEARNING_DONE");
  try {
    return res.json(await approve(row, req.body || {}));
  } catch (err) {
    if (err.message === "ERR_LEARNING_EMPTY") throw new AppError("ERR_LEARNING_EMPTY");
    throw err;
  }
};

export const learningDiscard = async (req: Request, res: Response): Promise<Response> =>
  res.json(await discard(await loadLearning(req.params.id)));

// The owner teaches directly (for example after seeing a wrong answer in the tester)
export const learningTeach = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const question = String(req.body?.question || "").trim();
  const answer = String(req.body?.answer || "").trim();
  if (!question || !answer) throw new AppError("ERR_LEARNING_EMPTY");
  const row = await AiLearning.create({ agentId: agent.id, question: question.slice(0, 1000), suggestedAnswer: answer, status: "para_revisar", answerSource: "dono" } as any);
  return res.status(201).json(await approve(row, { asFaq: !!req.body?.asFaq, shared: !!req.body?.shared }));
};

// ------------------------------------------------------------------ the trainer: what the owner taught the agent

const asTurns = (raw: any): Array<{ role: "user" | "assistant"; content: string }> =>
  (Array.isArray(raw) ? raw : [])
    .filter((m: any) => m && ["user", "assistant"].includes(m.role) && String(m.content || "").trim())
    .map((m: any) => ({ role: m.role, content: String(m.content).slice(0, 2000) }));

const aiFailure = (err: any, where = "treino", model?: string): AppError => aiError(err, where, model);

export const ruleList = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const rows = await AiRule.findAll({ where: { agentId: agent.id }, order: [["position", "ASC"], ["id", "ASC"]] });
  return res.json(rows);
};

const cleanKind = (k: any): RuleKind => (KINDS.includes(k) ? k : "regra");

export const ruleCreate = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const text = String(req.body?.text || "").trim();
  if (text.length < 3) throw new AppError("ERR_RULE_EMPTY");
  const last = await AiRule.max("position", { where: { agentId: agent.id } });
  const row = await AiRule.create({ agentId: agent.id, kind: cleanKind(req.body?.kind), text: text.slice(0, 1200), position: Number(last || 0) + 1, source: String(req.body?.source || "treino").slice(0, 20), createdBy: Number(req.user.id) } as any);
  invalidateTraining(agent.id);
  return res.status(201).json(row);
};

export const ruleBulk = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const items = (Array.isArray(req.body?.items) ? req.body.items : []).slice(0, 60);
  let position = Number((await AiRule.max("position", { where: { agentId: agent.id } })) || 0);
  const made: AiRule[] = [];
  for (const it of items) {
    const text = String(it?.text || "").trim();
    if (text.length < 3) continue;
    position += 1;
    // eslint-disable-next-line no-await-in-loop
    made.push(await AiRule.create({ agentId: agent.id, kind: cleanKind(it.kind), text: text.slice(0, 1200), position, source: String(req.body?.source || "treino").slice(0, 20), createdBy: Number(req.user.id) } as any));
  }
  invalidateTraining(agent.id);
  return res.status(201).json(made);
};

export const ruleUpdate = async (req: Request, res: Response): Promise<Response> => {
  const row = await AiRule.findByPk(req.params.id);
  if (!row) throw new AppError("ERR_NOT_FOUND", 404);
  const patch: any = {};
  if (req.body?.text !== undefined) {
    const text = String(req.body.text).trim();
    if (text.length < 3) throw new AppError("ERR_RULE_EMPTY");
    patch.text = text.slice(0, 1200);
  }
  if (req.body?.kind !== undefined) patch.kind = cleanKind(req.body.kind);
  if (req.body?.active !== undefined) patch.active = !!req.body.active;
  if (req.body?.position !== undefined) patch.position = Number(req.body.position) || 0;
  await row.update(patch);
  invalidateTraining(row.agentId);
  return res.json(row);
};

export const ruleRemove = async (req: Request, res: Response): Promise<Response> => {
  const row = await AiRule.findByPk(req.params.id);
  if (!row) throw new AppError("ERR_NOT_FOUND", 404);
  await row.destroy();
  invalidateTraining(row.agentId);
  return res.json({ message: "deleted" });
};

// The owner talks to the agent to teach it: the agent answers and proposes what it understood; nothing is saved until the owner accepts.
export const coach = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const messages = asTurns(req.body?.messages);
  if (!messages.length || messages[messages.length - 1].role !== "user") throw new AppError("ERR_AI_NO_HISTORY");
  try {
    return res.json(await coachTurn(agent, messages));
  } catch (err) {
    throw aiFailure(err);
  }
};

// "Testar conexão": one tiny call with the saved provider, model and key; the answer says what is wrong when something is
export const ping = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  try {
    const started = Date.now();
    await askModel(agent, "Responda apenas: ok", [{ role: "user", content: "ok?" }], 20);
    return res.json({ ok: true, provider: agent.provider, model: agent.model, ms: Date.now() - started });
  } catch (err) {
    throw aiFailure(err, "conexão", agent.model);
  }
};

// A tester conversation turned into proposed lessons, for the owner to review.
export const trainFromConversation = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const messages = asTurns(req.body?.messages);
  if (messages.length < 2) throw new AppError("ERR_AI_NO_HISTORY");
  try {
    return res.json({ proposed: await fromConversation(agent, messages) });
  } catch (err) {
    throw aiFailure(err);
  }
};

// ------------------------------------------------------------------ learning from a file (PDF, document, conversation exported from WhatsApp)

interface Upload {
  agentId: number;
  kind: "whatsapp" | "document";
  text: string;
  chat?: ExportedChat;
  at: number;
}
const uploads = new Map<string, Upload>();
const UPLOAD_TTL = 20 * 60000;
const sweepUploads = (): void => {
  const now = Date.now();
  uploads.forEach((u, k) => {
    if (now - u.at > UPLOAD_TTL) uploads.delete(k);
  });
  // never more than a handful in memory
  [...uploads.keys()].slice(0, Math.max(0, uploads.size - 20)).forEach(k => uploads.delete(k));
};

export const trainUpload = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const file = (req as any).file as Express.Multer.File | undefined;
  if (!file) throw new AppError("ERR_KB_EMPTY");
  let text = "";
  try {
    text = /\.zip$/i.test(file.originalname) ? await textOfZip(file.buffer) : await textOfFile(file);
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError("ERR_KB_FILE_READ");
  }
  text = text.trim().slice(0, 1500000);
  if (!text) throw new AppError("ERR_KB_FILE_READ");
  sweepUploads();
  const token = crypto.randomBytes(12).toString("hex");
  const chat = looksLikeWhatsAppExport(text) ? parseWhatsAppExport(text) : undefined;
  const kind = chat ? "whatsapp" : "document";
  uploads.set(token, { agentId: agent.id, kind, text, chat, at: Date.now() });
  const body = chat ? toTranscript(chat, chat.participants[0]?.name || "") : text;
  return res.json({
    token,
    kind,
    name: file.originalname,
    chars: text.length,
    messages: chat ? chat.messages.length : 0,
    participants: chat ? chat.participants.slice(0, 12) : [],
    suggested: chat && chat.participants[0] ? chat.participants[0].name : null,
    plan: planOf(body)
  });
};

export const trainAnalyze = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const up = uploads.get(String(req.body?.token || ""));
  if (!up || up.agentId !== agent.id) throw new AppError("ERR_TRAIN_EXPIRED", 410);
  let body = up.text;
  if (up.kind === "whatsapp" && up.chat) {
    const attendant = String(req.body?.attendant || "");
    if (!up.chat.participants.some(p => p.name === attendant)) throw new AppError("ERR_TRAIN_ATTENDANT");
    body = toTranscript(up.chat, attendant);
  } else {
    body = maskPii(body);
  }
  try {
    return res.json({ kind: up.kind, ...(await analyzeFile(agent, up.kind, body)) });
  } catch (err) {
    throw aiFailure(err);
  }
};

// what the owner approved: style and examples become lessons, facts go to the knowledge base, the steps become a draft of the Roteiro (nothing is published)
export const trainApply = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const clean = normalizeResult(req.body);
  const rules: Array<{ kind: RuleKind; text: string }> = [
    ...clean.style.map(text => ({ kind: "estilo" as RuleKind, text })),
    ...clean.examples.map(e => ({ kind: "exemplo" as RuleKind, text: exampleText(e) })),
    ...(Array.isArray(req.body?.rules) ? req.body.rules : []).map((t: any) => ({ kind: "regra" as RuleKind, text: String(t || "").trim().slice(0, 1200) })).filter((r: { text: string }) => r.text.length >= 3)
  ];
  let position = Number((await AiRule.max("position", { where: { agentId: agent.id } })) || 0);
  for (const r of rules) {
    position += 1;
    // eslint-disable-next-line no-await-in-loop
    await AiRule.create({ agentId: agent.id, kind: r.kind, text: r.text, position, source: "arquivo", createdBy: Number(req.user.id) } as any);
  }
  invalidateTraining(agent.id);
  for (const k of clean.knowledge) {
    // eslint-disable-next-line no-await-in-loop
    await addDocument({ agentId: agent.id, title: k.title, content: k.content, kind: "doc", source: "aprendido" } as any);
  }
  let flowId: number | null = null;
  if (clean.steps.length) {
    const nodes: Array<[string, string, any]> = [["start", "start", {}]];
    const links: Array<[string, string, string?]> = [["start", "e1"]];
    clean.steps.forEach((s, i) => {
      nodes.push([`e${i + 1}`, "stage", cleanStage(stageOfStep(s, i))]);
      links.push([`e${i + 1}`, i + 1 < clean.steps.length ? `e${i + 2}` : "consultor", "done"]);
    });
    nodes.push(["consultor", "transfer", { to: "polo_sales" }]);
    const flow = await ChatFlow.create({ name: `${agent.name} (roteiro aprendido)`.slice(0, 80), kind: "agent", agentId: agent.id, entry: JSON.stringify({ type: "agent", keywords: [] }), draft: JSON.stringify(buildGraph({ nodes, links })), description: "Etapas aprendidas de um arquivo: revise e publique", createdBy: Number(req.user.id) } as any);
    flowId = flow.id;
  }
  return res.status(201).json({ rules: rules.length, knowledge: clean.knowledge.length, steps: clean.steps.length, flowId });
};

// ------------------------------------------------------------------ test cases (conversations the agent must handle well)
const caseView = (c: AiEvalCase) => {
  const parse = (v: string | null, fallback: any) => {
    try { return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  };
  return {
    id: c.id, name: c.name, messages: parse(c.messages, []), expect: parse(c.expect, {}),
    lastStatus: c.lastStatus || null, lastText: c.lastText || null, lastReasons: parse(c.lastReasons, []), lastRunAt: c.lastRunAt || null
  };
};

export const evalList = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const rows = await AiEvalCase.findAll({ where: { agentId: agent.id }, order: [["id", "ASC"]] });
  return res.json(rows.map(caseView));
};

export const evalCreate = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const messages = cleanMessages(req.body?.messages);
  if (!messages.length) throw new AppError("ERR_AI_NO_HISTORY");
  if ((await AiEvalCase.count({ where: { agentId: agent.id } })) >= 40) throw new AppError("ERR_AI_CASE_LIMIT");
  const expect = cleanExpect(req.body?.expect);
  if (!expect.mustContain.length && !expect.mustNotContain.length && !expect.outcome) throw new AppError("ERR_AI_CASE_EMPTY");
  const name = String(req.body?.name || "").trim().slice(0, 160) || messages[messages.length - 1].content.slice(0, 60);
  const row = await AiEvalCase.create({ agentId: agent.id, name, messages: JSON.stringify(messages), expect: JSON.stringify(expect), createdBy: Number(req.user.id) } as any);
  return res.status(201).json(caseView(row));
};

// the standard scenarios of the commercial process, added to the cases of the agent (the ones already there by name are kept)
export const evalDefaults = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const { DEFAULT_CASES } = await import("../services/AiServices/Eval");
  const have = new Set((await AiEvalCase.findAll({ where: { agentId: agent.id }, attributes: ["name"] })).map(c => c.name));
  let added = 0;
  for (const c of DEFAULT_CASES) {
    if (have.has(c.name)) continue;
    // eslint-disable-next-line no-await-in-loop
    await AiEvalCase.create({ agentId: agent.id, name: c.name, messages: JSON.stringify(c.messages), expect: JSON.stringify(c.expect), createdBy: Number(req.user.id) } as any);
    added += 1;
  }
  return res.json({ added, total: DEFAULT_CASES.length });
};

export const evalRemove = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  await AiEvalCase.destroy({ where: { id: req.params.caseId, agentId: agent.id } });
  return res.json({ ok: true });
};

// runs the saved cases one after the other (one case when `caseId` is given); each verdict is kept for the list

// THE SCRIPT OF THE COMMERCIAL AGENT in one list: each step of the process of the team with what the agent says there (the same texts the agent uses, so what the
// manager reads here is what the lead receives). The place to see the process; to change how a step is answered, teach it in "Testar e ensinar".
export const script = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const { QUESTIONS, PRESENT_BRIDGE, DOUBTS_QUESTION, eadTextOf, durationLine, introText, getQuestionOrder } = await import("../services/CommercialServices/Rules");
  const { TUTORING_PITCH } = await import("../services/CommercialServices/GradeChoice");
  const { bolsaRequestFor } = await import("../services/CommercialServices/BolsaData");
  const { FIXED } = await import("../services/CommercialServices/Turn");
  const { configOf } = await import("../services/CommercialServices/Config");
  const mine = configOf(agent).texts;
  // the steps whose words the team may change keep the standard in "standard" and what the team wrote in "text"
  const step = (key: string, label: string, standard: string, note: string, editable: boolean) => ({ key, label, standard, text: editable && (mine as any)[key] ? (mine as any)[key] : standard, custom: editable && !!(mine as any)[key], editable, note });
  const steps = [
    step("intro", "Chegada e apresentação", introText(agent.persona as any, "Maria"), "Na primeira resposta de toda conversa o agente diz quem é e de qual instituição (o nome vem de Configurações → Geral). A saudação é editada em Ajustes do comercial.", false),
    // the three questions, in the order of the process (the same the copilot shows to the consultant)
    ...getQuestionOrder().map((k, i) => ({
      entry: () => step("entry", `${i + 1}. Primeira graduação`, QUESTIONS.entry, "Saber se é primeira graduação, transferência ou segunda graduação (transferência e segunda graduação seguem para a análise curricular).", true),
      course: () => step("course", `${i + 1}. Curso de interesse`, QUESTIONS.course, "Reconhece o curso pelo nome do catálogo (com ou sem “CST em”).", true),
      city: () => step("city", `${i + 1}. Cidade e polo`, QUESTIONS.city, "Acha o polo pela cidade e leva o lead ao consultor desse polo.", true)
    } as Record<string, () => ReturnType<typeof step>>)[k]()),
    step("format", "4. Duração e formato", [PRESENT_BRIDGE, durationLine("Nome do curso", 4), eadTextOf("Nome do curso")].filter(Boolean).join("\n\n"), "Curso EAD: informa duração e formato, sem aulas práticas. Curso semipresencial: explica a mudança do MEC e o percentual de prática do curso (veja Cursos e regras).", false),
    step("grade", "5. Grade, tutoria e estágio", `Vou te enviar a grade do curso.\n\n${TUTORING_PITCH}`, "Envia o resumo e o PDF da grade, fala da tutoria e do estágio do curso.", false),
    step("doubts", "6. Dúvidas", DOUBTS_QUESTION, "Responde as dúvidas com a base de conhecimento (concurso, reajuste, taxa, início das aulas, cancelamento) e retoma com “Tá por aí?” se a pessoa parar de responder.", true),
    step("bolsa", "7. Nome completo e CPF", bolsaRequestFor({ name: true, cpf: true }), "Pede os dados para o consultor simular a bolsa. O CPF fica só no cadastro do lead.", true),
    step("handoff", "8. Passagem ao consultor", FIXED.toProposal, "O consultor do polo monta a proposta. O agente nunca informa preço nem matricula.", true)
  ];
  // the detours: what makes the agent leave the main path, at any step, and where the conversation goes
  const branches = [
    { key: "human", when: "Pede para falar com uma pessoa, reclama ou a conversa trava", goes: "Consultor do polo (ou a fila), com o resumo da conversa" },
    { key: "student", when: "Já é aluno (plataforma, provas, documentos)", goes: "Tutoria ou secretaria do polo, sem conversa de vendas" },
    { key: "catalog", when: "Pede um curso que não está no catálogo", goes: "Avisa que não oferece e sugere os cursos mais próximos" },
    { key: "price", when: "Pergunta preço, desconto ou bolsa antes da hora", goes: "Explica que o consultor simula a bolsa e segue o processo" },
    { key: "unknown", when: "Pergunta algo que não está na base", goes: "Diz que vai confirmar e pergunta à equipe (Respostas para revisar)" },
    { key: "transfer", when: "Vem de outra faculdade (transferência)", goes: "Pede o histórico para a análise curricular" },
    { key: "hours", when: "Fora do horário de atendimento", goes: "Continua atendendo e deixa a passagem para o próximo expediente" }
  ];
  // the ready answers the agent gives without the model, in the words of the team (empty = the standard)
  const answers = [
    step("proposal", "Quando pergunta preço, bolsa ou proposta", FIXED.proposal, "Sai na hora, sem a IA. O consultor do polo apresenta a condição.", true),
    step("tutoring", "Quando é aluno e precisa da tutoria", FIXED.tutoring, "Chama a tutoria do polo, sem conversa de vendas.", true),
    step("secretary", "Quando é aluno e precisa da secretaria", FIXED.secretary, "Documentos, declarações, trancamento.", true),
    step("unknown", "Quando não sabe responder", (agent.persona as any)?.unknownMessage || FIXED.unknown, "A pergunta vai para a equipe (Respostas para revisar) e o agente não inventa.", true),
    step("unknownHeld", "Quando anota a pergunta para o consultor", FIXED.unknownHeld, "A conversa continua e a pergunta aparece no resumo do consultor.", true)
  ];
  return res.json({ steps, branches, answers });
};

// the weekly check of the commercial process with the real model: the last report, and "Rodar agora"
export const processEval = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  return res.json({ report: await lastProcessEval(agent.id) });
};

export const processEvalRun = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  return res.json({ report: await runProcessEval(agent) });
};

export const evalRun = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const where: any = { agentId: agent.id };
  if (req.body?.caseId) where.id = Number(req.body.caseId);
  const rows = await AiEvalCase.findAll({ where, order: [["id", "ASC"]], limit: 20 });
  const out: any[] = [];
  try {
    for (const row of rows) {
      // eslint-disable-next-line no-await-in-loop
      const r = await runCase(agent, row);
      // eslint-disable-next-line no-await-in-loop
      await row.update({ lastStatus: r.status, lastText: r.text.slice(0, 2000), lastReasons: JSON.stringify(r.reasons), lastRunAt: new Date() });
      out.push(caseView(row));
    }
  } catch (err) {
    throw aiError(err, "casos de teste", agent.model);
  }
  return res.json({ passed: out.filter(c => c.lastStatus === "pass").length, failed: out.filter(c => c.lastStatus === "fail").length, cases: out });
};

// ------------------------------------------------------------------ history of changes (see what changed and put an earlier version back)
export const historyList = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  const rows = await AiAgentRevision.findAll({ where: { agentId: agent.id }, order: [["id", "DESC"]], limit: 40 });
  const users = await User.findAll({ where: { id: rows.map(r => r.userId).filter(Boolean) as number[] }, attributes: ["id", "name"] });
  const nameOf = new Map(users.map(u => [u.id, u.name]));
  const current = snapshotOf(agent);
  return res.json(rows.map(r => {
    const snap = JSON.parse(r.snapshot);
    return { id: r.id, at: r.createdAt, by: r.userId ? nameOf.get(r.userId) || "Usuário removido" : null, note: r.note, changed: JSON.parse(r.fields || "[]"), isCurrent: changedLabels(current, snap).length === 0 };
  }));
};

export const historyRestore = async (req: Request, res: Response): Promise<Response> => {
  const agent = await loadAgent(req.params.id);
  // a version with another provider is refused (nothing written) to whoever may not change it
  await restoreRevision(agent, Number(req.params.revisionId), Number(req.user.id), snap => assertProviderChange(agent, snap.provider, req.user));
  return res.json({ ok: true });
};
