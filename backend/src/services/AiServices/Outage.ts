import { Op } from "sequelize";

import { getSetting, setSetting } from "../../helpers/AppSettings";
import { beat } from "../../helpers/WorkerBeat";
import { getIO } from "../../libs/socket";
import AiAgent from "../../models/AiAgent";
import Ticket from "../../models/Ticket";
import { logger } from "../../utils/logger";
import { explainProviderError } from "./Provider";

// IA FORA DO AR: when the AI cannot answer because of something that stops EVERY conversation (no key, a key the provider refuses, no
// credit left, the provider down or unreachable), the system keeps that state (Setting `ai_outage`): the management sees a red banner
// and the conversations go to the team with the reason "ia_indisponivel". A failure of one conversation (an odd request, the daily cap
// of an agent) is not an outage. Every 5 minutes, while the state lasts, one minimal call checks the provider (within the AI budget);
// when it answers, the state is cleared, the management is told in the bell and the conversations handed over for this reason since
// then, still open and with nobody attending, go back to the AI, which answers the last message of the person.
export const OUTAGE_KEY = "ai_outage";
export const OUTAGE_HANDOFF = "ia_indisponivel";
const CHECK_EVERY_MS = 5 * 60000;
const RESUME_LIMIT = 200;

export interface OutageReason { code: "no_key" | "key_refused" | "no_balance" | "provider_down"; text: string }
export interface AiOutage { since: string; code: string; reason: string; provider: string; agentId: number | null; checkedAt?: string | null }

const TEXT: Record<OutageReason["code"], string> = {
  no_key: "a chave de API não está cadastrada",
  key_refused: "o provedor recusou a chave de API",
  no_balance: "o limite ou o saldo do provedor acabou",
  provider_down: "o provedor de IA está fora do ar"
};
const reason = (code: OutageReason["code"]): OutageReason => ({ code, text: TEXT[code] });

// what stops every conversation; anything else (null) belongs to one conversation
export const outageReasonOf = (err: any): OutageReason | null => {
  if (/NO_API_KEY/.test(String(err?.message || ""))) return reason("no_key");
  if (!err?.response && !err?.code) return null;
  const failure = explainProviderError(err);
  if (failure.code === "key_refused" || failure.code === "forbidden") return reason("key_refused");
  if (failure.code === "no_balance") return reason("no_balance");
  if (failure.code === "provider_down" || failure.code === "network") return reason("provider_down");
  return null;
};

export const readOutage = async (): Promise<AiOutage | null> => {
  const raw = await getSetting(OUTAGE_KEY, "");
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    return value && value.since && !Number.isNaN(new Date(value.since).getTime()) ? value : null;
  } catch (_) {
    return null;
  }
};

// what the screens may read (never the key, never a conversation)
export const outageView = (o: AiOutage | null) =>
  o ? { active: true, since: o.since, reason: o.reason, code: o.code, provider: o.provider, checkedAt: o.checkedAt || null } : { active: false };

export const recordOutage = async (agent: Pick<AiAgent, "id" | "provider">, why: OutageReason): Promise<AiOutage> => {
  const current = await readOutage();
  // the start is kept: the conversations handed over since then are the ones that go back
  const next: AiOutage = { since: current?.since || new Date().toISOString(), code: why.code, reason: why.text, provider: agent.provider || "anthropic", agentId: agent.id || null, checkedAt: current?.checkedAt || null };
  await setSetting(OUTAGE_KEY, JSON.stringify(next));
  if (!current || current.code !== next.code) getIO().emit("aiOutage", outageView(next));
  if (!current) logger.warn(`IA fora do ar: ${why.text} (agente ${agent.id})`);
  return next;
};

// called by the agent when it could not answer: keeps the state only for the failures of the whole system
export const noteAiFailure = async (agent: Pick<AiAgent, "id" | "provider">, err: any): Promise<OutageReason | null> => {
  const why = outageReasonOf(err);
  if (!why) return null;
  await recordOutage(agent, why).catch(e => logger.warn(`AI outage state not saved: ${e}`));
  return why;
};

// one minimal answer from the provider of the agent that failed (the same key, model and budget rules of the agent)
const probe = async (outage: AiOutage): Promise<"ok" | "no_agent"> => {
  const agent = (outage.agentId ? await AiAgent.findByPk(outage.agentId) : null) || (await AiAgent.findOne({ where: { active: true, provider: outage.provider } as any }));
  if (!agent) return "no_agent";
  const { askOnce, resolveKey } = await import("./RunAiAgent");
  const key = await resolveKey(agent);
  if (!key) throw new Error("ERR_AI_NO_API_KEY");
  await askOnce(agent, key, "Responda apenas OK.", "OK", 16, { kind: "test" });
  return "ok";
};

export const ticketsToResume = (since: Date): Promise<Ticket[]> =>
  Ticket.findAll({
    where: { handoffReason: OUTAGE_HANDOFF, handoffAt: { [Op.gte]: since }, status: { [Op.ne]: "closed" }, userId: { [Op.is]: null }, isGroup: false } as any,
    attributes: ["id", "userId"],
    order: [["handoffAt", "ASC"]],
    limit: RESUME_LIMIT
  });

const recover = async (outage: AiOutage): Promise<number> => {
  await setSetting(OUTAGE_KEY, "");
  getIO().emit("aiOutage", { active: false });
  const { resumeAfterOutage } = await import("../AutomationServices/RunInboundAutomation");
  let back = 0;
  for (const t of await ticketsToResume(new Date(outage.since))) {
    // never a conversation with an attendant: checked again in the same write, someone may have taken it a moment ago
    if (t.userId) continue;
    // eslint-disable-next-line no-await-in-loop
    const [changed] = await Ticket.update({ aiActive: true, handoffAt: null as any, handoffReason: null as any } as any, { where: { id: t.id, userId: { [Op.is]: null }, status: { [Op.ne]: "closed" }, handoffReason: OUTAGE_HANDOFF } as any });
    if (!changed) continue;
    back += 1;
    // eslint-disable-next-line no-await-in-loop
    await resumeAfterOutage(t.id).catch(err => logger.warn(`Ticket ${t.id} not resumed after the AI outage: ${err}`));
  }
  const { notifyManagers } = await import("../NotificationServices/Notify");
  await notifyManagers({
    kind: "ai_outage",
    level: "info",
    title: "A IA voltou a responder",
    body: back ? `${back} ${back === 1 ? "conversa sem atendente voltou" : "conversas sem atendente voltaram"} para a IA, que responde a última mensagem de cada pessoa.` : "Nenhuma conversa precisou voltar para a IA.",
    link: "/ai-agents",
    dedupeKey: `ai-outage-back:${outage.since}`
  });
  logger.info(`IA de volta: ${back} conversa(s) devolvida(s) à IA`);
  return back;
};

let busy = false;
export const tickOutage = async (): Promise<void> => {
  if (busy) return;
  busy = true;
  try {
    const outage = await readOutage();
    if (!outage) return;
    try {
      // the agent was removed: nothing left to check, the state goes away (nothing goes back to an AI that does not exist)
      if ((await probe(outage)) === "no_agent") { await setSetting(OUTAGE_KEY, ""); getIO().emit("aiOutage", { active: false }); return; }
    } catch (err) {
      // still down (or the budget does not allow the check now): the state stays, with the reason of now
      const why = outageReasonOf(err);
      await setSetting(OUTAGE_KEY, JSON.stringify({ ...outage, ...(why ? { code: why.code, reason: why.text } : {}), checkedAt: new Date().toISOString() }));
      return;
    }
    await recover(outage);
  } catch (err) {
    logger.warn(`AI outage check failed: ${err}`);
  } finally {
    busy = false;
    beat("ia-fora-do-ar", CHECK_EVERY_MS);
  }
};

export const startAiOutageCheck = (): void => { setInterval(tickOutage, CHECK_EVERY_MS); };
