import { Request } from "express";

import AppError from "../../errors/AppError";
import { roleOf } from "../../helpers/Roles";
import AiAgent from "../../models/AiAgent";
import KbDocument from "../../models/KbDocument";
import { OPTIONAL_TOOLS, agentModeOf, handoffTargetOf, toolEnabled } from "../AiServices/AgentOptions";
import { callRoute } from "./RouteCall";

// The MCP tools of the AI agents (Agentes de IA): only with a person's account and only the management (the same isManager of the routes
// /ai-agents). Each one runs THROUGH THE ROUTE OF THE SCREEN (isManager + AiAgentController), so every rule of the
// app holds: the 15.000 characters of the instructions, the tools the server allows (none enrolls or deletes), the key of the provider that
// only the administrator touches. On top of that, narrower than the screen: the coordination changes or turns off only an agent whose
// numbers are all of its polos (helpers/PoloAccess) and hands its conversations only to people of its polos. Nothing here makes new
// content reach a lead: an agent is never turned on or published here (only on its screen), and a change to an agent that is on goes to
// its draft (the published version keeps answering until a person publishes it on the screen).
// The keys of the providers are never read nor written here: what leaves is built from closed lists (never apiKey).

const loadRoutes = async () => ({
  isManager: (await import("../../middleware/isManager")).default,
  Ai: await import("../../controllers/AiAgentController")
});

const numbersOf = (a: any): number[] => [...new Set([...(Array.isArray(a.whatsappIds) ? a.whatsappIds : []), a.whatsappId].map(Number).filter(n => Number.isInteger(n) && n > 0))];

const agentOf = async (id: any): Promise<AiAgent> => {
  const agent = await AiAgent.findByPk(Number(id) || 0);
  if (!agent) throw new AppError("ERR_MCP_AGENT_NOT_FOUND", 404);
  return agent;
};

// the coordination reaches a number only when its owner is a person of its polos (the administration: every number)
const assertNumbers = async (req: Request, ids: number[]): Promise<void> => {
  if (roleOf(req.user as any) !== "coordenacao") return;
  const { coordinationReachesConnection, ownerOfConnection } = await import("../../helpers/PoloAccess");
  for (const id of ids) {
    // eslint-disable-next-line no-await-in-loop
    if (!(await coordinationReachesConnection(req, await ownerOfConnection(id)))) throw new AppError("ERR_MCP_AGENT_OTHER_POLO", 403);
  }
};
const agentToChange = async (req: Request, id: any): Promise<AiAgent> => {
  const agent = await agentOf(id);
  await assertNumbers(req, numbersOf(agent));
  return agent;
};

// what an agent shows: never the key (not even masked), never the pending draft as a whole
const summaryOf = (a: any) => {
  const p = a.persona && typeof a.persona === "object" ? a.persona : {};
  return {
    id: a.id,
    nome: a.name,
    ativo: !!a.active,
    numeros: numbersOf(a),
    provedor: a.provider || null,
    modeloIa: a.model || null,
    modo: agentModeOf(p),
    rascunhoPendente: !!p.draft
  };
};

const listarAgentes = async (_args: any, req: Request) => {
  const { isManager, Ai } = await loadRoutes();
  const r = await callRoute(req, [isManager, Ai.index], { query: {} });
  const t = await callRoute(req, [isManager, Ai.agentTemplates], {});
  return {
    agentes: ((r.body || []) as any[]).map(summaryOf),
    modelosDeAgente: ((t.body || []) as any[]).map(x => ({ chave: x.key, nome: x.name, descricao: x.description }))
  };
};

const verAgente = async (args: any, req: Request) => {
  const agent = await agentOf(args.agenteId);
  const { isManager, Ai } = await loadRoutes();
  const kb = await callRoute(req, [isManager, Ai.kbList], { params: { id: String(agent.id) } });
  const a: any = agent.get({ plain: true });
  const p = a.persona && typeof a.persona === "object" ? a.persona : {};
  const target = handoffTargetOf(p);
  return {
    agente: {
      ...summaryOf(a),
      instrucoes: a.systemPrompt || "",
      tom: p.tone || null,
      nomeDoAssistente: p.assistantName || null,
      regras: p.rules || null,
      proibido: p.forbidden || null,
      mensagemTransferencia: a.handoffMessage || null,
      transferirPara: { tipo: target.kind, filaId: target.queueId, atendentes: target.userIds },
      esperaSegundos: a.waitSeconds ?? null,
      limiteRespostas: a.handoffAfterTurns ?? null,
      maxTokens: a.maxTokens ?? null,
      tetoDiarioTokens: a.dailyTokenCap ?? null,
      ferramentas: Object.fromEntries(OPTIONAL_TOOLS.map(name => [name, toolEnabled(p, name)])),
      baseDeConhecimento: ((kb.body || []) as any[]).map(d => ({ id: d.id, titulo: d.title, tipo: d.kind, compartilhado: !!d.shared }))
    }
  };
};

// does what this agent says reach leads now? On, or used by a published flow (the agent of a flow or of an AI stage talks even with the
// agent off: FlowServices/Runner, agentForTicketInstitution). Then a change goes only to its draft.
const answersLeads = async (agent: AiAgent): Promise<boolean> => {
  if (agent.active) return true;
  const { default: ChatFlow } = await import("../../models/ChatFlow");
  const { parseGraph } = await import("../FlowServices/Graph");
  const flows = await ChatFlow.findAll({ where: { status: "published" }, attributes: ["id", "agentId", "published"] });
  return flows.some(f => Number(f.agentId) === agent.id || parseGraph(f.published).nodes.some(n => Number((n.data as any)?.agentId) === agent.id));
};

const CREATED_NOTICE = "Criado desligado e sem número. Teste com testar_agente; para ligar, ative na tela do agente.";
const DRAFT_NOTICE = "O agente está atendendo (ligado ou num roteiro publicado): a mudança ficou no rascunho e ele continua respondendo como antes. Para valer, revise e publique na tela do agente.";

// the coordination hands the conversations of an agent only to people of its polos (the administration: anyone)
const assertHandoffPeople = async (req: Request, ids: number[]): Promise<void> => {
  if (roleOf(req.user as any) !== "coordenacao" || !ids.length) return;
  const { polosOfCoordination, inTeamOfPolos } = await import("../../helpers/PoloAccess");
  const polos = (await polosOfCoordination(req)) || [];
  for (const id of ids) {
    // eslint-disable-next-line no-await-in-loop
    if (!(await inTeamOfPolos(polos, id))) throw new AppError("ERR_MCP_HANDOFF_OTHER_POLO", 403);
  }
};

const criarAgente = async (args: any, req: Request) => {
  const { isManager, Ai } = await loadRoutes();
  if (args.modeloDeAgente) {
    const r = await callRoute(req, [isManager, Ai.fromTemplate], {
      body: { template: args.modeloDeAgente, name: args.nome, ...(args.nomeDoAssistente ? { assistantName: args.nomeDoAssistente } : {}), ...(args.tom ? { tone: args.tom } : {}) }
    });
    const id = Number(r.body?.agentId) || null;
    if (id && args.instrucoes) await callRoute(req, [isManager, Ai.update], { params: { id: String(id) }, body: { systemPrompt: args.instrucoes } });
    return { agenteId: id, ativo: false, numeros: [], aviso: CREATED_NOTICE };
  }
  // blank: the provider that has a key, turned off, no number (as the ready pack does)
  const { defaultProvider } = await import("../AiServices/Keys");
  const chosen = await defaultProvider();
  const r = await callRoute(req, [isManager, Ai.store], {
    body: {
      name: args.nome, provider: chosen.provider, model: chosen.model, active: false, systemPrompt: args.instrucoes || "",
      persona: { ...(args.nomeDoAssistente ? { assistantName: args.nomeDoAssistente } : {}), ...(args.tom ? { tone: args.tom } : {}) }
    }
  });
  return { agenteId: r.body?.id ?? null, ativo: false, numeros: [], aviso: CREATED_NOTICE };
};

const editarAgente = async (args: any, req: Request) => {
  const agent = await agentToChange(req, args.agenteId);
  // an agent that answers leads: the change goes to its draft. Provider, model and daily cap are not part of a draft: only on the screen.
  const live = await answersLeads(agent);
  if (live && (args.provedor !== undefined || args.modeloIa !== undefined || args.tetoDiarioTokens !== undefined)) throw new AppError("ERR_MCP_AGENT_ACTIVE_SCREEN", 422);
  if (args.transferirPara !== undefined && args.transferirPara.tipo === "atendentes") {
    await assertHandoffPeople(req, Array.isArray(args.transferirPara.atendentes) ? args.transferirPara.atendentes : []);
  }
  const { isManager, Ai } = await loadRoutes();
  const published: Record<string, any> = { ...((agent.persona as any) || {}) };
  const previousDraft: Record<string, any> = live && published.draft && typeof published.draft === "object" ? published.draft : {};
  if (live) delete published.draft;
  // the persona the change starts from: the draft's when there is one (an agent that is on), else the current one
  const basePersona: Record<string, any> = previousDraft.persona && typeof previousDraft.persona === "object" ? previousDraft.persona : published;
  const body: Record<string, any> = {};
  if (args.nome !== undefined) body.name = args.nome;
  if (args.instrucoes !== undefined) body.systemPrompt = args.instrucoes;
  if (args.mensagemTransferencia !== undefined) body.handoffMessage = args.mensagemTransferencia;
  if (args.esperaSegundos !== undefined) body.waitSeconds = args.esperaSegundos;
  if (args.limiteRespostas !== undefined) body.handoffAfterTurns = args.limiteRespostas;
  if (args.maxTokens !== undefined) body.maxTokens = args.maxTokens;
  if (args.tetoDiarioTokens !== undefined) body.dailyTokenCap = args.tetoDiarioTokens;
  if (args.provedor !== undefined || args.modeloIa !== undefined) {
    const provider = args.provedor || agent.provider;
    // only a provider with a key configured (the same yes/no of GET /ai-agents/providers; the key itself never leaves)
    if (provider !== agent.provider) {
      const p = await callRoute(req, [isManager, Ai.providers], {});
      if (!p.body?.[provider]) throw new AppError("ERR_MCP_PROVIDER_NOT_CONFIGURED", 422);
    }
    if (args.provedor !== undefined) body.provider = provider;
    if (args.modeloIa !== undefined) body.model = args.modeloIa;
  }
  const personaChanges: Record<string, any> = {};
  if (args.tom !== undefined) personaChanges.tone = args.tom;
  if (args.regras !== undefined) personaChanges.rules = args.regras;
  if (args.proibido !== undefined) personaChanges.forbidden = args.proibido;
  if (args.nomeDoAssistente !== undefined) personaChanges.assistantName = args.nomeDoAssistente;
  if (args.transferirPara !== undefined) {
    const t = args.transferirPara;
    personaChanges.handoffTarget = { kind: t.tipo, queueId: t.filaId ?? null, userIds: Array.isArray(t.atendentes) ? t.atendentes : [] };
  }
  if (args.ferramentas !== undefined) {
    const current = basePersona;
    // only the tools the server lets the administrator switch (OPTIONAL_TOOLS: none enrolls, none deletes); the others are refused by the schema
    personaChanges.tools = { ...Object.fromEntries(OPTIONAL_TOOLS.map(n => [n, toolEnabled(current, n)])), ...args.ferramentas };
  }
  if (Object.keys(personaChanges).length) body.persona = { ...basePersona, ...personaChanges };
  if (!Object.keys(body).length) throw new AppError("ERR_API_NOTHING_TO_CHANGE", 400);
  const alterado = Object.keys(args).filter(k => k !== "agenteId");
  if (live) {
    // the "Rascunho" of the screen (PUT /ai-agents/:id/draft): what was already in the draft stays, the new fields on top
    await callRoute(req, [isManager, Ai.saveDraft], { params: { id: String(agent.id) }, body: { ...previousDraft, ...body } });
    return { agenteId: agent.id, alterado, rascunho: true, aviso: DRAFT_NOTICE };
  }
  await callRoute(req, [isManager, Ai.update], { params: { id: String(agent.id) }, body });
  return { agenteId: agent.id, alterado };
};

const baseDeConhecimento = async (args: any, req: Request) => {
  const acao = args.acao;
  const { isManager, Ai } = await loadRoutes();
  const agent = acao === "listar" ? await agentOf(args.agenteId) : await agentToChange(req, args.agenteId);
  const params = { id: String(agent.id) };
  if (acao === "listar") {
    const r = await callRoute(req, [isManager, Ai.kbList], { params });
    return { agenteId: agent.id, itens: ((r.body || []) as any[]).map(d => ({ id: d.id, titulo: d.title, tipo: d.kind, compartilhado: !!d.shared, trechos: d.chunks ?? 0 })) };
  }
  if (acao === "adicionar") {
    if (!args.titulo || !args.conteudo) throw new AppError("ERR_MCP_KB_FIELDS", 422);
    // the knowledge base has no draft: what is added is read by the agent at once. On an agent that is on, only on the screen.
    if (await answersLeads(agent)) throw new AppError("ERR_MCP_AGENT_ACTIVE_KB", 422);
    // always the agent's own item (never "shared" with every agent)
    const r = await callRoute(req, [isManager, Ai.kbAdd], { params, body: { title: args.titulo, content: args.conteudo, kind: args.tipo === "faq" ? "faq" : "doc" } });
    return { agenteId: agent.id, itemId: r.body?.id ?? null };
  }
  // remover: only an item of this agent (a shared item belongs to every agent and stays), and only confirmed
  if (args.confirmar !== true) throw new AppError("ERR_MCP_CONFIRM_REQUIRED", 400);
  const doc = args.documentoId ? await KbDocument.findByPk(args.documentoId, { attributes: ["id", "agentId"] }) : null;
  if (!doc || Number(doc.agentId) !== agent.id) throw new AppError("ERR_MCP_KB_NOT_OWN", 404);
  await callRoute(req, [isManager, Ai.kbRemove], { params: { ...params, docId: String(doc.id) } });
  return { agenteId: agent.id, removido: doc.id };
};

const testarAgente = async (args: any, req: Request) => {
  const agent = await agentOf(args.agenteId);
  const { isManager, Ai } = await loadRoutes();
  // the "Testar" of the editor: a sandbox answer, nothing is sent to anybody and no tool changes the CRM
  const r = await callRoute(req, [isManager, Ai.test], { params: { id: String(agent.id) }, body: { messages: [{ role: "user", content: args.mensagem }], useDraft: args.usarRascunho === true } });
  const b = r.body || {};
  return {
    agenteId: agent.id,
    resposta: String(b.text || ""),
    passariaParaPessoa: !!b.handoff,
    naoSabe: !!b.unknown,
    ferramentas: (Array.isArray(b.tools) ? b.tools : []).map((t: any) => String(t?.name || t || "")).filter(Boolean),
    tokens: Number(b.tokens || 0)
  };
};

const desligarAgente = async (args: any, req: Request) => {
  if (args.confirmar !== true) throw new AppError("ERR_MCP_CONFIRM_REQUIRED", 400);
  const agent = await agentToChange(req, args.agenteId);
  const { isManager, Ai } = await loadRoutes();
  await callRoute(req, [isManager, Ai.update], { params: { id: String(agent.id) }, body: { active: false } });
  return { agenteId: agent.id, ativo: false };
};

const verAnalisesAgente = async (args: any, req: Request) => {
  const agent = await agentOf(args.agenteId);
  const { isManager, Ai } = await loadRoutes();
  const r = await callRoute(req, [isManager, Ai.usage], { params: { id: String(agent.id) }, query: { days: String(args.dias || 7) } });
  const b = r.body || {};
  const act = b.activity || {};
  return {
    agenteId: agent.id,
    dias: b.days ?? null,
    conversas: b.conversations ?? 0,
    mensagens: act.messages ?? 0,
    transferenciasParaPessoa: act.handoffs ?? 0,
    acoesNoCrm: act.crmActions ?? 0,
    ferramentasUsadas: Array.isArray(act.tools) ? act.tools : [],
    tokens: b.total ? { entrada: b.total.input, saida: b.total.output, chamadas: b.total.calls } : null,
    tokensHoje: b.today ?? null,
    tetoDiario: b.cap ?? null,
    custoUsd: b.costUsd ?? null,
    porDia: Array.isArray(b.perDay) ? b.perDay : []
  };
};

export const AGENT_RUNNERS: Record<string, (args: any, req: Request) => Promise<any>> = {
  listar_agentes: listarAgentes,
  ver_agente: verAgente,
  criar_agente: criarAgente,
  editar_agente: editarAgente,
  base_de_conhecimento: baseDeConhecimento,
  testar_agente: testarAgente,
  desligar_agente: desligarAgente,
  ver_analises_agente: verAnalisesAgente
};
