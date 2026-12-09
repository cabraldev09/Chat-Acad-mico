import { Op } from "sequelize";
import Lead from "../../models/Lead";
import LeadTask from "../../models/LeadTask";
import Ticket from "../../models/Ticket";
import TicketEvent from "../../models/TicketEvent";
import AiAgent from "../../models/AiAgent";
import User from "../../models/User";
import Queue from "../../models/Queue";
import AgentMetricEvent from "../../models/AgentMetricEvent";
import { HandoffTarget, handoffTargetOf } from "./AgentOptions";
import { eligibleForAssignment } from "../AutomationServices/AssignmentPolicy";
import { addActivity } from "../CrmServices/LeadCore";
import { isWonOrEnrolled } from "../CrmServices/WonOrEnrolled";
import { logger } from "../../utils/logger";
import dispatchWebhook from "../WebhookServices/DispatchWebhook";
import { slotsOf, missingSlots } from "./Tools";
import { briefIfCommercial } from "../CommercialServices/Brief";
import { HandoffWhy, Routed, WHY_TEXT, routeToCommercial } from "../CommercialServices/Router";

export type HandoffReason = "pedido" | "limite_turnos" | "limite_tokens" | "qualificado" | "sem_resposta" | "desconhecido" | "sem_roteiro" | "faq" | "ofensas" | "ia_indisponivel";

const REASON: Record<HandoffReason, string> = {
  pedido: "o aluno pediu para falar com uma pessoa ou o assunto exige um humano",
  limite_turnos: "a conversa passou do limite de respostas automáticas",
  limite_tokens: "o limite diário de uso da IA foi atingido",
  qualificado: "todos os dados necessários foram coletados",
  sem_resposta: "a IA não conseguiu responder",
  desconhecido: "a pergunta não está na base de conhecimento",
  sem_roteiro: "o roteiro do agente não está publicado: a IA não atende sem ele",
  faq: "a resposta pronta da pergunta frequente pede uma pessoa da equipe",
  ofensas: "a pessoa ofendeu o atendimento mais vezes que o limite do agente",
  ia_indisponivel: "a IA está fora do ar (chave, saldo ou provedor): volta para a IA quando ela responder de novo, se ninguém assumir"
};

const summaryOf = (agent: AiAgent, ticket: Ticket): string => {
  const c = (ticket.aiSlots || {}) as Record<string, string>;
  const known = new Set(slotsOf(agent).map(s => s.key));
  const lines = [
    ...slotsOf(agent).filter(s => c[s.key]).map(s => `• ${s.label}: ${c[s.key]}`),
    // the fields of an AI stage of a flow are the ones of that flow, not of the agent
    ...Object.entries(c).filter(([k, v]) => !known.has(k) && v).map(([k, v]) => `• ${k}: ${v}`)
  ];
  return [ticket.aiSummary, lines.length ? lines.join("\n") : null].filter(Boolean).join("\n");
};

// Passes the conversation to the team with everything the AI learned, so nobody asks again.
const WHY_OF_REASON: Record<HandoffReason, HandoffWhy> = {
  pedido: "human_request", limite_turnos: "limit_turns", limite_tokens: "limit_tokens", qualificado: "proposal", sem_resposta: "error", desconhecido: "unknown", sem_roteiro: "error",
  faq: "faq", ofensas: "offense", ia_indisponivel: "ia_indisponivel"
};

// "Transferir para humano" set to a queue or to chosen attendants (Comportamentos): the conversation goes there instead of the polo's team.
// Attendants: one of those who take new conversations now (on, and below their limit of open ones), at random. Null when the choice
// cannot be served (the queue is gone, nobody of the list is available): the polo's team takes it, as always.
const routeToChosen = async (ticket: Ticket, agent: AiAgent, target: HandoffTarget, lead: Lead | null, because: HandoffWhy): Promise<Routed | null> => {
  let queue: Queue | null = null;
  let user: User | null = null;
  if (target.kind === "fila") {
    queue = await Queue.findByPk(target.queueId as number, { include: [{ model: User, as: "users", attributes: ["id", "name"] }] } as any);
    if (!queue) return null;
    // the queue's own distribution decides (a queue without it keeps the conversation waiting for someone of the queue)
    const { pickUserForQueue } = await import("../AutomationServices/AutoAssignTicket");
    user = (queue as any).users && (queue as any).users.length ? await pickUserForQueue(queue, false).catch(() => null) : null;
  } else {
    const users = await User.findAll({ where: { id: target.userIds }, attributes: ["id", "name", "acceptsNewTickets", "maxOpenTickets"] } as any);
    const loads = await Promise.all(users.map(u => Ticket.count({ where: { userId: u.id, status: { [Op.ne]: "closed" } } as any })));
    const active = users.filter((u, i) => eligibleForAssignment(u, loads[i]));
    if (!active.length) return null;
    user = active[Math.min(active.length - 1, Math.floor(Math.random() * active.length))];
  }
  const { default: UpdateTicketService } = await import("../TicketServices/UpdateTicketService");
  await UpdateTicketService({ ticketData: { ...(queue ? { queueId: queue.id } : {}), ...(user ? { userId: user.id, status: "open" } : { status: "pending" }) }, ticketId: ticket.id } as any);
  await Ticket.update({ aiActive: false, aiReturnUserId: null as any, chatbotNodeId: -1, handoffAt: new Date(), handoffReason: because, handoffAlerts: 0, handoffAlertedAt: null as any } as any, { where: { id: ticket.id } });
  const label = queue ? `fila ${queue.name}` : "atendentes escolhidos no agente";
  await TicketEvent.create({
    ticketId: ticket.id, type: "transfer", actorId: null, fromQueueId: ticket.queueId || null, toQueueId: queue ? queue.id : null, toUserId: user ? user.id : null,
    note: `Agente de IA → ${label}${user ? ` (${user.name})` : " (aguardando alguém da fila)"}. Motivo: ${WHY_TEXT[because]}.`.slice(0, 480)
  } as any).catch(err => logger.warn(`handoff transfer note not saved: ${err}`));
  if (lead) await addActivity(lead.id, null, "system", `Encaminhado pelo agente de IA à ${label}${user ? ` (${user.name})` : ""}. Motivo: ${WHY_TEXT[because]}.`).catch(() => undefined);
  await AgentMetricEvent.create({ leadId: lead ? lead.id : null, agentId: agent.id, flowId: null, event: `handoff_${because}`, once: false, meta: JSON.stringify({ queue: queue ? queue.id : null, user: user ? user.id : null, target: target.kind }) } as any).catch(() => undefined);
  return { queueId: queue ? queue.id : null, queueName: queue ? queue.name : null, userId: user ? user.id : null, userName: user ? user.name : null, poloId: null, poloName: null, fallback: false, within: true, whenText: null };
};

// `route.queueId`: the queue of the sector chosen in a FAQ answer ("Passar para a equipe" + setor, see FaqAction): it goes there first
export const handoffToHuman = async (ticketId: number, agent: AiAgent, reason: HandoffReason, question?: string, why?: HandoffWhy, route?: { queueId?: number | null }): Promise<Routed | null> => {
  const ticket = await Ticket.findByPk(ticketId);
  if (!ticket) return null;
  await ticket.update({ aiActive: false });
  const because: HandoffWhy = why || WHY_OF_REASON[reason];
  // the integrations are told that the agent handed over (and why), so a CRM or a dashboard outside can follow
  await dispatchWebhook("ai.handoff", { ticketId, contactId: ticket.contactId, agentId: agent.id, agent: agent.name, reason, why: because, question: question || null }).catch(err => logger.warn(`ai.handoff webhook not queued: ${err}`));

  const complete = missingSlots(agent, ticket.aiSlots).length === 0;
  const summary = summaryOf(agent, ticket);

  // visible to the team in the conversation history
  await TicketEvent.create({
    ticketId,
    type: "handoff",
    actorId: null,
    note: `Atendimento com IA encerrado (${why ? WHY_TEXT[because] : REASON[reason]}).${question ? `\nPergunta que ficou sem resposta: “${question}”` : ""}${summary ? `\n${summary}` : ""}`.slice(0, 1000)
  } as any).catch(err => logger.warn(`handoff note not saved: ${err}`));

  if (reason === "qualificado") await TicketEvent.create({ ticketId, type: "ai_qualified", note: "Lead qualificado pela IA e encaminhado para proposta." });

  const lead = await Lead.findOne({ where: { contactId: ticket.contactId } });
  if (lead) {
    await addActivity(lead.id, null, "system", `Atendimento com IA passou para a equipe (${REASON[reason]}).${summary ? `\n${summary}` : ""}`);
    // the commercial agent keeps the column and the tasks by its own rules (never back to "Qualificado"): here only the brief goes
    const commercial = await briefIfCommercial(ticketId, lead).catch(() => false);
    // never a student nor a won lead back to "Qualificado" (an imported student has the enrollment and no wonAt)
    if (complete && !commercial && !lead.wonAt && !lead.lostAt && !(await isWonOrEnrolled(lead.id))) {
      // every data the agent asks was given: "Qualificado", through the one rule of the funnel (CrmServices/StageJudge): only forward
      // (never back from "Proposta"), the filled data being the proof
      const { applyJudgement } = await import("../CrmServices/StageSuggestions");
      await applyJudgement(lead.id, { target: "qualified", floor: "qualified", certainty: null, source: "repasse", reason: "A IA coletou todos os dados do atendimento." }).catch(() => undefined);
    }
  }

  // the queue or the attendants chosen in the agent (only the handoffs of the agent itself: a reason of the commercial process, such as the
  // tutoring or the secretary, keeps the routing of the polo)
  const target: HandoffTarget = route?.queueId ? { kind: "fila", queueId: route.queueId, userIds: [] } : handoffTargetOf(agent.persona);
  if (!why && target.kind !== "polo") {
    const chosen = await routeToChosen(ticket, agent, target, lead, because).catch(err => { logger.warn(`Handoff to the chosen team failed: ${err}`); return null; });
    if (chosen) return chosen;
  }

  // The shared router already creates the task and assigns it to the polo's team.
  return routeToCommercial(ticket, { why: because, lead, city: (ticket.aiSlots as any)?.cidade || null, agentId: agent.id });
};

// The agent ended the attendance by itself because the subject was solved (tool encerrar_atendimento, turned on by the administrator): the AI
// stops, the conversation history and the lead say why, and the conversation closes the same way as the "Encerrar" block of the flows. A
// person who took the conversation in the meantime keeps it open. The next message of the person opens a new attendance as usual.
// `kind` "limite": the agent reached its limit of answers and the administrator chose to end the attendance there (Configurações);
// "sem_resposta": the person did not answer the last retake and the administrator chose to end it. Both start the count of answers again,
// so the next message of the person is answered (a closed conversation reopened within 2 hours keeps its count otherwise).
// "inativo": the person went quiet and did not answer "Posso ajudar em mais alguma coisa?" (Configurações, workers/AiIdleClose).
const END_TEXT = { resolvido: "assunto resolvido", limite: "limite de respostas automáticas atingido", sem_resposta: "a pessoa não respondeu às retomadas", inativo: "a pessoa não respondeu à pergunta final" };
export const endByAgent = async (ticketId: number, agent: AiAgent, why?: string | null, kind: "resolvido" | "limite" | "sem_resposta" | "inativo" = "resolvido"): Promise<void> => {
  const ticket = await Ticket.findByPk(ticketId);
  if (!ticket) return;
  await ticket.update({ aiActive: false, ...(kind === "resolvido" ? {} : { aiTurns: 0 }) } as any);
  const reason = String(why || "").replace(/\s+/g, " ").trim().slice(0, 200);
  const text = `Atendimento com IA encerrado pelo agente "${agent.name}": ${END_TEXT[kind]}.${reason && kind === "resolvido" ? ` Motivo: ${reason}` : ""}`;
  await TicketEvent.create({ ticketId, type: "note", actorId: null, note: text } as any).catch(err => logger.warn(`AI end note not saved: ${err}`));
  const lead = await Lead.findOne({ where: { contactId: ticket.contactId } });
  if (lead) await addActivity(lead.id, null, "system", text).catch(() => undefined);
  const fresh = await Ticket.findByPk(ticketId, { attributes: ["id", "userId", "status"] });
  if (!fresh || fresh.userId || fresh.status === "closed") return;
  const { default: UpdateTicketService } = await import("../TicketServices/UpdateTicketService");
  await UpdateTicketService({ ticketData: { status: "closed" }, ticketId });
};
