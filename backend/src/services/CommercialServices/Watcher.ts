import Lead from "../../models/Lead";
import AiAgent from "../../models/AiAgent";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import { getSetting, setSetting } from "../../helpers/AppSettings";
import { getAppTz } from "../../helpers/AppTime";
import { logger } from "../../utils/logger";
import { addActivity } from "../CrmServices/LeadCore";
import { StageKey, STAGE_SPECS } from "./Pipeline";
import { readConversation } from "./Process";
import { nextActionOf, targetStageKey, temperatureOf } from "./Rules";
import { hydrate, loadState, saveState } from "./Slots";
import { Certainty, certaintyOf } from "../CrmServices/StageJudge";

// While a person (not the AI agent) talks to a lead, the conversation is followed for them:
//  1) for free, by rules: what the conversation already shows (entry type, course, city, transcript, analysis...);
//  2) with a cheap AI call, now and then (every few new messages, or when the talk goes quiet), within a daily limit: the situation of the
//     lead in one line, the next step and the temperature are written on the lead.
// Both go through the one rule of the funnel (CrmServices/StageJudge): the lead moves by itself only forward and as far as the facts prove;
// anything else (a step further, "sem interesse", a pause) is a suggestion its owner confirms. Never "Matriculado", never a lost lead.
// It runs a moment after the conversation stops (one run per conversation), so a burst of messages costs one look.

export interface WatchConfig { enabled: boolean; useAi: boolean; dailyLimit: number; everyMessages: number }
const DEFAULTS: WatchConfig = { enabled: true, useAi: true, dailyLimit: 300, everyMessages: 8 };
// how long the conversation must stay quiet before a look (CRM_WATCH=off turns the automatic look off, as the end-to-end suite does:
// it counts every call to the AI, and the look would add calls of its own at random moments)
const QUIET_MS = Number(process.env.CRM_WATCH_QUIET_MS || 90 * 1000);

export const watchConfigOf = async (): Promise<WatchConfig> => {
  try { return { ...DEFAULTS, ...JSON.parse(await getSetting("crm_watch", "{}")) }; } catch (e) { return { ...DEFAULTS }; }
};
export const saveWatchConfig = async (patch: Partial<WatchConfig>): Promise<WatchConfig> => {
  const next = { ...(await watchConfigOf()), ...patch };
  next.dailyLimit = Math.max(0, Math.min(5000, Math.round(Number(next.dailyLimit) || 0)));
  next.everyMessages = Math.max(3, Math.min(50, Math.round(Number(next.everyMessages) || DEFAULTS.everyMessages)));
  await setSetting("crm_watch", JSON.stringify({ enabled: !!next.enabled, useAi: !!next.useAi, dailyLimit: next.dailyLimit, everyMessages: next.everyMessages }));
  return next;
};

const today = (): string => new Date().toLocaleDateString("en-CA", { timeZone: getAppTz() });
export const aiUsedToday = async (): Promise<number> => {
  const [day, n] = String(await getSetting("crm_watch_used", "")).split(":");
  return day === today() ? Number(n) || 0 : 0;
};
const countAiUse = async (): Promise<void> => setSetting("crm_watch_used", `${today()}:${(await aiUsedToday()) + 1}`);

// per conversation: the timer of the quiet moment and the messages since the last AI look (in memory: a restart only delays a look)
const timers = new Map<number, NodeJS.Timeout>();
const sinceAi = new Map<number, number>();

const SITUATION_SYSTEM = [
  "Você acompanha o atendimento comercial de uma faculdade EAD (matrícula de alunos). Cada linha traz a data, quem falou (Consultor, Robô ou Lead) e o texto.",
  "Leia a conversa e responda SÓ um JSON, sem texto fora dele:",
  '{"situacao": "uma linha com o ponto em que o lead está", "proximo_passo": "o que o consultor deve fazer agora", "temperatura": "frio|morno|quente",',
  ' "etapa": "em_atendimento|qualificado|aguardando_historico|analise_curricular|analise_concluida|pronto_para_proposta|retomar_contato|sem_interesse|nenhuma",',
  ' "certeza": "alta|media|baixa", "evidencia": "o trecho ou o fato da conversa que prova a etapa, até 160 caracteres, sem nomes nem números"}',
  "Use só fatos da conversa: a etapa é a última que a conversa MOSTRA que aconteceu, nunca a que você imagina a seguir.",
  "Em atendimento = o lead responde e conversam. Qualificado = já se sabe curso e forma de ingresso. Aguardando histórico = pediram o histórico e ele não chegou.",
  "Pronto para proposta = pediu valores ou quer se matricular. Retomar contato = combinaram falar depois. Sem interesse = o lead disse que não vai fazer.",
  "certeza: alta só quando a conversa mostra claramente; na dúvida, baixa (uma resposta errada move o lead)."
].join("\n");
const ETAPA_TO_KEY: Record<string, StageKey | null> = {
  em_atendimento: "in_service", qualificado: "qualified", aguardando_historico: "waiting_transcript", analise_curricular: "curricular_analysis",
  analise_concluida: "analysis_done", pronto_para_proposta: "ready_for_proposal", retomar_contato: "follow_up", sem_interesse: "no_interest", nenhuma: null
};
const TEMP: Record<string, "cold" | "warm" | "hot"> = { frio: "cold", morno: "warm", quente: "hot" };

export const parseSituation = (text: string): { situacao: string; proximo_passo: string; temperatura: "cold" | "warm" | "hot" | null; etapa: StageKey | null; certeza: Certainty; evidencia: string } | null => {
  const raw = String(text || "").match(/\{[\s\S]*\}/);
  if (!raw) return null;
  try {
    const j = JSON.parse(raw[0]);
    return {
      situacao: String(j.situacao || "").trim().slice(0, 300),
      proximo_passo: String(j.proximo_passo || "").trim().slice(0, 200),
      temperatura: TEMP[String(j.temperatura || "").toLowerCase()] || null,
      etapa: ETAPA_TO_KEY[String(j.etapa || "").toLowerCase()] ?? null,
      certeza: certaintyOf(j.certeza),
      evidencia: String(j.evidencia || "").replace(/\s+/g, " ").trim().slice(0, 160)
    };
  } catch (e) {
    return null;
  }
};

// the one rule of the funnel (StageJudge): moves what the facts prove, suggests the rest to the owner
const decideStage = async (lead: Lead, target: StageKey | null, why: string, ticketId: number, slots: Record<string, any>, certainty: Certainty | null, evidence?: string): Promise<StageKey | null> => {
  if (!target) return null;
  const { applyJudgement, provenFloorOf } = await import("../CrmServices/StageSuggestions");
  const floor = await provenFloorOf({ leadId: lead.id, ticketId, slots });
  const res = await applyJudgement(lead.id, {
    target, floor, certainty, source: "acompanhamento", reason: why, evidence: evidence || null,
    lostReason: target === "no_interest" ? "Outro" : null
  });
  if (!res.moved) return null;
  const moved = res.moved as StageKey;
  await addActivity(lead.id, null, "system", `Acompanhamento automático moveu o lead para “${STAGE_SPECS[moved]?.name || moved}”: ${why}`);
  return moved;
};

const agentForWatch = async (): Promise<AiAgent | null> => {
  const { configOf } = await import("../CopilotServices/Settings");
  const copilot = await configOf().catch(() => null);
  if (copilot?.agentId) return AiAgent.findByPk(copilot.agentId);
  return AiAgent.findOne({ where: { active: true }, order: [["id", "ASC"]] });
};

// one look at a conversation (exported for the tests and for a manual run)
export const watchTicket = async (ticketId: number, opts: { forceAi?: boolean } = {}): Promise<{ moved: StageKey | null; ai: boolean }> => {
  const config = await watchConfigOf();
  if (!config.enabled) return { moved: null, ai: false };
  const ticket = await Ticket.findByPk(ticketId);
  if (!ticket || ticket.isGroup || !ticket.userId || ticket.aiActive) return { moved: null, ai: false };
  if (["onboarding", "support", "relationship"].includes(ticket.segment)) return { moved: null, ai: false };
  const lead = await Lead.findOne({ where: { contactId: ticket.contactId }, order: [["updatedAt", "DESC"]] });
  if (!lead || lead.enrolledAt || lead.lostAt) return { moved: null, ai: false };

  // 1) the rules
  const state = await hydrate(await loadState(lead.id), lead);
  const read = await readConversation(ticket, state.slots, lead.cpf || null);
  state.slots = read.slots;
  const replied = !!(await Message.count({ where: { ticketId: ticket.id, fromMe: false } as any }));
  state.temperature = temperatureOf(state.slots, state.readyForProposal);
  let moved = await decideStage(lead, targetStageKey(state, { replied } as any) as StageKey | null, "o que a conversa já mostra", ticket.id, state.slots as any, null);
  if (moved) state.stageKey = moved;
  state.nextAction = nextActionOf(state, {});

  // 2) the cheap AI look
  let ai = false;
  const count = (sinceAi.get(ticket.id) || 0);
  if (config.useAi && (opts.forceAi || count >= config.everyMessages) && (config.dailyLimit === 0 || (await aiUsedToday()) < config.dailyLimit)) {
    const agent = await agentForWatch();
    const { askOnce, resolveKey } = await import("../AiServices/RunAiAgent");
    const apiKey = agent ? await resolveKey(agent).catch(() => "") : "";
    if (agent && apiKey) {
      const msgs = await Message.findAll({
        where: { ticketId: ticket.id, isDeleted: false } as any, order: [["createdAt", "DESC"]], limit: 30,
        attributes: ["body", "fromMe", "transcript", "mediaType", "authorUserId", "createdAt"]
      });
      // the provider never receives the person's CPF, e-mail, phone or name; a voice note goes as its transcript; the system's own messages
      // (author 0) are the robot, not the consultant; each line has its day and hour
      const { maskPii, maskNamedPerson } = await import("../AiServices/ChatExport");
      const who = String(lead.name || "");
      const when = (d: Date) => new Date(d).toLocaleString("pt-BR", { timeZone: getAppTz(), day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
      const transcript = msgs.reverse().map(m => {
        const text = (m as any).transcript ? `[áudio] ${(m as any).transcript}` : String(m.body || "");
        const by = !m.fromMe ? "Lead" : (m as any).authorUserId === 0 ? "Robô" : "Consultor";
        return `${when((m as any).createdAt)} ${by}: ${maskPii(maskNamedPerson(text.slice(0, 400), who))}`;
      }).filter(l => !/:\s*$/.test(l)).join("\n");
      try {
        await countAiUse();
        const out = await askOnce(agent, apiKey, SITUATION_SYSTEM, transcript, 250, { ticketId: ticket.id, kind: "summary" });
        const s = parseSituation(out.text);
        if (s) {
          ai = true;
          sinceAi.set(ticket.id, 0);
          if (s.temperatura) state.temperature = s.temperatura;
          if (s.proximo_passo) state.nextAction = s.proximo_passo;
          if (s.situacao && s.situacao !== state.summary) {
            state.summary = s.situacao;
            await ticket.update({ aiSummary: s.situacao } as any);
            await addActivity(lead.id, null, "system", `Situação: ${s.situacao}${s.proximo_passo ? ` · Próximo passo: ${s.proximo_passo}` : ""}`);
          }
          const byAi = await decideStage(lead, s.etapa, s.situacao || "andamento da conversa", ticket.id, state.slots as any, s.certeza, s.evidencia);
          if (byAi) { moved = byAi; state.stageKey = byAi; }
        }
      } catch (err) {
        logger.warn(`Acompanhamento do ticket ${ticket.id}: IA não respondeu (${(err as Error).message})`);
      }
    }
  }
  await saveState(state);
  // the picture of the process for the management's report (free: the same rules the copilot shows)
  try {
    const { copilotOf } = await import("./Process");
    const { saveSnapshot } = await import("../AnalyticsServices/ProcessMetrics");
    await saveSnapshot(ticket, await copilotOf(ticket));
  } catch (err) {
    logger.warn(`Retrato do processo do ticket ${ticket.id}: ${(err as Error).message}`);
  }
  return { moved, ai };
};

// called for every message of a conversation: one look a moment after it goes quiet
export const noteConversationMessage = (ticketId: number): void => {
  if (process.env.CRM_WATCH === "off") return;
  sinceAi.set(ticketId, (sinceAi.get(ticketId) || 0) + 1);
  const previous = timers.get(ticketId);
  if (previous) clearTimeout(previous);
  timers.set(ticketId, setTimeout(() => {
    timers.delete(ticketId);
    watchTicket(ticketId).catch(err => logger.warn(`Acompanhamento do ticket ${ticketId} falhou: ${(err as Error).message}`));
  }, QUIET_MS));
};
