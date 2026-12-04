import { Op } from "sequelize";
import sequelize from "../../database";
import AiAgent from "../../models/AiAgent";
import AiUsage from "../../models/AiUsage";
import Reservation from "../../models/AiBudgetReservation";
import { dayBounds } from "../../helpers/AppTime";
import { getSetting } from "../../helpers/AppSettings";
import { cappedDailyUsd } from "../../helpers/Plan";
import { logUsage, priceOf } from "./Usage";

// Reserve before calling; persist usage and release in one short transaction after the call.
// The input bound uses UTF-8 bytes + framing (more conservative than a token estimate).
export const callWithBudget = async (agent: AiAgent, kind: "reply" | "summary" | "test" | "copilot", ticketId: number | undefined, body: any, call: (body: any) => Promise<any>, metadata: Record<string, any> = {}): Promise<any> => {
  const inputBound = Buffer.byteLength(JSON.stringify(body), "utf8") + 2048;
  const outputBound = Number(body.max_completion_tokens || body.max_tokens || 350);
  const tokens = inputBound + outputBound;
  const price = await priceOf(agent.model);
  // Reserve extra headroom for cache writes; UI prices remain an estimate, not an invoice.
  const estimatedUsd = price ? (inputBound * price.in * 2 + outputBound * price.out) / 1e6 : 0;
  // the daily budget of the administrator, never above the one of the reseller (helpers/Plan, IA_TETO_DIARIO_USD)
  const [globalTokens, globalUsd] = await Promise.all([getSetting("ai_daily_token_cap", "0"), getSetting("ai_daily_usd_cap", "0").then(v => cappedDailyUsd(Number(v) || 0))]);
  const reservation = await sequelize.transaction(async transaction => {
    if (sequelize.getDialect() === "postgres") await sequelize.query("SELECT pg_advisory_xact_lock(918273)", { transaction });
    const since = dayBounds().start;
    const active = { expiresAt: { [Op.gt]: new Date() } };
    const globalUsed = Number(await AiUsage.sum("inputTokens", { where: { createdAt: { [Op.gte]: since } }, transaction }) || 0) + Number(await AiUsage.sum("outputTokens", { where: { createdAt: { [Op.gte]: since } }, transaction }) || 0) + Number(await AiUsage.sum("cacheReadTokens", { where: { createdAt: { [Op.gte]: since } }, transaction }) || 0) + Number(await AiUsage.sum("cacheWriteTokens", { where: { createdAt: { [Op.gte]: since } }, transaction }) || 0);
    const reserved = Number(await Reservation.sum("tokens", { where: active, transaction }) || 0);
    if (Number(globalTokens) > 0 && globalUsed + reserved + tokens > Number(globalTokens)) throw new Error("ERR_AI_TOKEN_CAP");
    // the readings of conversations have their own daily cap (readings_daily_tokens, 10 million: a phone just connected is read whole, about
    // 10 thousand tokens a conversation with the cheapest model): they never use up the budget of the agent that talks
    // to the leads, and the agent's cap does not count them
    const reading = (kind as string) === "reading";
    const cap = reading ? Number(await getSetting("readings_daily_tokens", "10000000")) || 0 : agent.dailyTokenCap;
    if (kind !== "test" && cap > 0) {
      const where = { agentId: agent.id, kind: reading ? "reading" : { [Op.notIn]: ["test", "reading"] }, createdAt: { [Op.gte]: since } };
      const used = Number(await AiUsage.sum("inputTokens", { where, transaction }) || 0) + Number(await AiUsage.sum("outputTokens", { where, transaction }) || 0) + Number(await AiUsage.sum("cacheReadTokens", { where, transaction }) || 0) + Number(await AiUsage.sum("cacheWriteTokens", { where, transaction }) || 0);
      const held = Number(await Reservation.sum("tokens", { where: { ...active, agentId: agent.id }, transaction }) || 0);
      if (used + (reading ? 0 : held) + tokens > cap) throw new Error("ERR_AI_TOKEN_CAP");
    }
    if (Number(globalUsd) > 0) {
      // a document reading of a model without a price does not block the agents (its tokens still count)
      const unknown = await AiUsage.count({ where: { createdAt: { [Op.gte]: since }, estimatedUsd: { [Op.is]: null }, kind: { [Op.ne]: "reading" } }, transaction });
      if (!price || unknown) throw new Error("ERR_AI_RATE_REQUIRED");
      const spent = Number(await AiUsage.sum("estimatedUsd", { where: { createdAt: { [Op.gte]: since } }, transaction }) || 0);
      const held = Number(await Reservation.sum("estimatedUsd", { where: active, transaction }) || 0);
      if (spent + held + estimatedUsd > Number(globalUsd)) throw new Error("ERR_AI_TOKEN_CAP");
    }
    return Reservation.create({ agentId: agent.id, tokens, estimatedUsd, expiresAt: dayBounds().end }, { transaction });
  });
  let response: any;
  try {
    response = await call(body);
  } catch (err) {
    // The provider may have processed a timeout; keep the reservation until the end of the budget day.
    throw err;
  }
  await sequelize.transaction(async transaction => {
    await logUsage({ ...metadata, agentId: agent.id, ticketId, model: agent.model, kind, usage: response.usage });
    await reservation.destroy({ transaction });
  });
  return response;
};

// THE DAILY CAPS FOR THE CALLS THAT DO NOT GO THROUGH AN AGENT (the reading of a PDF by its images, the voice notes written down): before
// the call, is there still room in the daily caps of the whole AI (ai_daily_token_cap, ai_daily_usd_cap, set by the administrator in
// Limites e orçamento)? A lead who sends files or voice notes again and again stops at the cap like the agents do.
export const globalRoom = async (tokens: number, estimatedUsd: number): Promise<boolean> => {
  const [capTokens, adminUsd] = (await Promise.all([getSetting("ai_daily_token_cap", "0"), getSetting("ai_daily_usd_cap", "0")])).map(v => Number(v) || 0);
  const capUsd = cappedDailyUsd(adminUsd);
  if (!(capTokens > 0) && !(capUsd > 0)) return true;
  const since = { createdAt: { [Op.gte]: dayBounds().start } };
  const active = { expiresAt: { [Op.gt]: new Date() } };
  if (capTokens > 0) {
    const used = (await Promise.all(["inputTokens", "outputTokens", "cacheReadTokens", "cacheWriteTokens"].map(f => AiUsage.sum(f as any, { where: since })))).reduce((a: number, v) => a + (Number(v) || 0), 0);
    const held = Number(await Reservation.sum("tokens", { where: active }) || 0);
    if (used + held + tokens > capTokens) return false;
  }
  if (capUsd > 0) {
    const spent = Number(await AiUsage.sum("estimatedUsd", { where: since }) || 0);
    const held = Number(await Reservation.sum("estimatedUsd", { where: active }) || 0);
    if (spent + held + estimatedUsd > capUsd) return false;
  }
  return true;
};

// The same caps with a reservation, for the calls of the system that do not go through an agent and may run many at a time (the embeddings
// of the knowledge base): the room is checked and held under the same lock as the agents, so two calls at once never pass the cap
// together. The reservation has no agent (agentId 0: the per-agent caps never count it) and is released when the call ends.
export const withGlobalReservation = async <T>(tokens: number, estimatedUsd: number, call: () => Promise<T>): Promise<T> => {
  const reservation = await sequelize.transaction(async transaction => {
    if (sequelize.getDialect() === "postgres") await sequelize.query("SELECT pg_advisory_xact_lock(918273)", { transaction });
    if (!(await globalRoom(tokens, estimatedUsd))) throw new Error("ERR_AI_TOKEN_CAP");
    return Reservation.create({ agentId: 0, tokens, estimatedUsd, expiresAt: dayBounds().end } as any, { transaction });
  });
  try {
    return await call();
  } finally {
    await reservation.destroy().catch(() => undefined);
  }
};
