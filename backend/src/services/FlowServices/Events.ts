import { Op } from "sequelize";

import AutomationTrigger from "../../models/AutomationTrigger";
import ChatFlow from "../../models/ChatFlow";
import Lead from "../../models/Lead";
import LeadReminderLog from "../../models/LeadReminderLog";
import Ticket from "../../models/Ticket";
import { logger } from "../../utils/logger";
import { startFlowForTicket } from "./Runner";
import { ticketForLead } from "./LeadTicket";
import { chainAllows, debounced, withTrigger } from "./TriggerSchedule";

// What the system can tell the triggers about. A trigger picks one event, optionally narrows it with a filter and runs a
// published flow on the conversation of the person.
export interface EventDef {
  key: string;
  label: string;
  group: string;
  available: boolean;
  // filters the trigger may set (stored in its config)
  filters?: FilterDef[];
  note?: string;
  // the trigger acts by itself (answers the comment) and the flow is only for later: it may be left empty
  flowOptional?: boolean;
  // label of the flow field when it is optional
  flowLabel?: string;
  // shown on the screen only with the key ui_v2_automacoes (A2): with the key off, the list of triggers is the one of always
  v2?: boolean;
  // the trigger only tells the team (no flow runs): "Conexão caiu" (Segurança, C-1)
  noFlow?: boolean;
}

export interface FilterDef {
  key: string;
  label: string;
  kind: "stage" | "tag" | "user" | "text" | "course" | "polo" | "date" | "time" | "weekdays" | "choice" | "connection" | "page" | "post" | "pagepost" | "keywords" | "textarea" | "links" | "queue";
  // a help line under the field
  help?: string;
  // a "choice" lists its values
  options?: Array<{ value: string; label: string }>;
  // shown (and kept) only when another filter has one of these values
  showWhen?: { key: string; values: string[] };
  // filled by default when the person leaves it empty
  defaultValue?: string;
}

export const EVENTS: EventDef[] = [
  { key: "contact.created", label: "Novo contato", group: "Contatos", available: true },
  { key: "lead.created", label: "Novo lead no CRM", group: "CRM", available: true },
  { key: "stage.changed", label: "Lead mudou de etapa", group: "CRM", available: true, filters: [{ key: "stageId", label: "Para a etapa", kind: "stage" }] },
  { key: "enrollment.confirmed", label: "Matrícula confirmada", group: "CRM", available: true },
  { key: "fee.paid", label: "Taxa de matrícula paga", group: "CRM", available: true },
  { key: "affiliate.referral", label: "Indicação de afiliado", group: "CRM", available: true },
  { key: "tag.added", label: "Etiqueta colocada", group: "Etiquetas", available: true, filters: [{ key: "tagId", label: "Etiqueta", kind: "tag" }] },
  { key: "tag.removed", label: "Etiqueta retirada", group: "Etiquetas", available: true, filters: [{ key: "tagId", label: "Etiqueta", kind: "tag" }] },
  { key: "ticket.opened", label: "Conversa em atendimento", group: "Conversas", available: true },
  { key: "ticket.pending", label: "Conversa aguardando", group: "Conversas", available: true },
  { key: "ticket.closed", label: "Conversa finalizada", group: "Conversas", available: true },
  { key: "ticket.assigned", label: "Conversa atribuída a um atendente", group: "Conversas", available: true, filters: [{ key: "userId", label: "Atendente", kind: "user" }] },
  // A2 (ui_v2_automacoes): the conversation went to another queue; a flow that changes the queue never starts this trigger again (chain)
  { key: "ticket.queue_changed", label: "Conversa mudou de fila", group: "Conversas", available: true, v2: true, filters: [{ key: "queueId", label: "Para a fila", kind: "queue" }], note: "Vazio: qualquer fila. Um fluxo que muda a fila não dispara este gatilho de novo." },
  { key: "message.agent_sent", label: "Atendente enviou uma mensagem", group: "Mensagens", available: true },
  { key: "message.reaction", label: "Contato reagiu a uma mensagem", group: "Mensagens", available: true, filters: [{ key: "emoji", label: "Reação (ex.: 👍)", kind: "text" }] },
  { key: "nps.answered", label: "Aluno respondeu a pesquisa de satisfação", group: "CRM", available: true, filters: [{ key: "category", label: "Resposta (promoter, neutral ou detractor)", kind: "text" }] },
  { key: "documents.complete", label: "Documentos do aluno completos", group: "CRM", available: true },
  // A2: only when a PERSON concludes the task (Segurança T-1: the tasks the system closes by itself never fire it); runs on the open conversation of the lead
  {
    key: "task.done", label: "Tarefa concluída por uma pessoa", group: "CRM", available: true, v2: true,
    filters: [{ key: "type", label: "Tipo de tarefa", kind: "choice", options: [{ value: "", label: "Qualquer tipo" }, { value: "ligar", label: "Ligação" }, { value: "whatsapp", label: "WhatsApp" }, { value: "email", label: "E-mail" }, { value: "visita", label: "Visita" }, { value: "proposta", label: "Proposta" }, { value: "documentos", label: "Documentos" }, { value: "matricula", label: "Matrícula" }, { value: "outro", label: "Outro" }] }],
    note: "Roda na conversa aberta do lead. Tarefas que o sistema fecha sozinho (matrícula, mudança de etapa, leitura da IA) não disparam."
  },
  // A2: a connection that stays down for some minutes tells its owner and the management of its polos, once per fall (Segurança C-1: no flow
  // runs, no phone number in the notice; the mark of each fall is kept in the database)
  {
    key: "connection.down", label: "Conexão caiu", group: "Conexões", available: true, v2: true, noFlow: true, flowOptional: true,
    filters: [{ key: "whatsappId", label: "Conexão", kind: "connection", help: "Vazio: qualquer conexão." }, { key: "minutes", label: "Avisar depois de quantos minutos fora", kind: "text", defaultValue: "5", help: "De 2 a 120 minutos." }],
    note: "Avisa no sino o dono da conexão e a gestão dos polos dela, uma vez por queda. Nenhum fluxo roda e o número não vai no aviso."
  },
  { key: "lead.idle", label: "Lead parado: não responde há alguns dias", group: "CRM", available: true, filters: [{ key: "days", label: "Dias sem resposta do lead", kind: "text" }], note: "Abre (ou reabre) a conversa do lead e roda o fluxo, uma vez por silêncio. O lead precisa estar em uma etapa aberta e já ter sido contatado. Fora das 24 horas da API oficial, só roda se o primeiro bloco do fluxo for um Modelo aprovado." },
  // reactivation (Cadences.runReactivationCadences): at most flow_reactivation_daily_max leads a day, each once per loss or per silence
  { key: "lead.lost_days", label: "Lead perdido há alguns dias", group: "CRM", available: true, filters: [{ key: "days", label: "Dias desde a perda", kind: "text" }], note: "Abre (ou reabre) a conversa do lead perdido e roda o fluxo, uma vez por perda, até 7 dias depois do dia marcado. Fora das 24 horas da API oficial, só roda se o primeiro bloco do fluxo for um Modelo aprovado. No máximo 100 leads por dia (muda em Configurações, Limites e orçamento)." },
  { key: "lead.stage_silent", label: "Sem resposta há alguns dias na etapa", group: "CRM", available: true, filters: [{ key: "stageId", label: "Etapa", kind: "stage" }, { key: "days", label: "Dias sem resposta na etapa", kind: "text" }], note: "Abre (ou reabre) a conversa do lead que está na etapa e não responde há esses dias, contados da entrada na etapa ou da última mensagem dele, uma vez por silêncio. Fora das 24 horas da API oficial, só roda se o primeiro bloco do fluxo for um Modelo aprovado. No máximo 100 leads por dia." },
  { key: "deadline.near", label: "Prazo de matrícula se aproximando", group: "CRM", available: true, filters: [{ key: "daysBefore", label: "Dias antes do prazo", kind: "text" }], note: "Cadastre o prazo de cada período em Configurações → Atendimento e CRM. Vale para leads do período que ainda não se matricularam." },
  {
    key: "datetime", label: "Data e hora", group: "Tempo", available: true,
    filters: [
      { key: "mode", label: "Repetição", kind: "choice", defaultValue: "once", options: [{ value: "once", label: "Uma vez" }, { value: "weekly", label: "Toda semana" }] },
      { key: "date", label: "Dia", kind: "date", showWhen: { key: "mode", values: ["once"] } },
      { key: "weekdays", label: "Dias da semana", kind: "weekdays", showWhen: { key: "mode", values: ["weekly"] } },
      { key: "time", label: "Horário", kind: "time" },
      { key: "stageId", label: "Leads da etapa", kind: "stage" },
      { key: "tagId", label: "Leads com a etiqueta", kind: "tag" },
      { key: "poloId", label: "Só do polo", kind: "polo" }
    ],
    note: "Roda na conversa aberta ou aguardando de cada lead da etapa ou da etiqueta, no fuso da empresa. Escolha uma etapa, uma etiqueta ou as duas. Fica de fora quem pediu para não receber mensagens, quem está fora das 24 horas da API oficial (a não ser que o primeiro bloco do fluxo seja um Modelo aprovado) e quem já está no meio de um fluxo. No máximo 200 leads por vez (muda em Configurações, Limites e orçamento)."
  },
  {
    key: "field.changed", label: "Campo do lead mudou", group: "CRM", available: true,
    filters: [
      { key: "field", label: "Campo", kind: "choice", defaultValue: "stage", options: [{ value: "stage", label: "Etapa" }, { value: "tag", label: "Etiqueta colocada" }, { value: "course", label: "Curso" }] },
      { key: "fromStageId", label: "Da etapa", kind: "stage", showWhen: { key: "field", values: ["stage"] } },
      { key: "toStageId", label: "Para a etapa", kind: "stage", showWhen: { key: "field", values: ["stage"] } },
      { key: "tagId", label: "Etiqueta", kind: "tag", showWhen: { key: "field", values: ["tag"] } },
      { key: "courseId", label: "Novo curso", kind: "course", showWhen: { key: "field", values: ["course"] } }
    ],
    note: "Roda uma vez por lead a cada 24 horas. Um fluxo que muda a etapa ou a etiqueta não dispara a si mesmo de novo."
  },
  {
    key: "instagram.comment", label: "Comentário em post", group: "Instagram", available: true, flowOptional: true, flowLabel: "Fluxo quando a pessoa responder a mensagem",
    filters: [
      { key: "whatsappId", label: "Conta do Instagram", kind: "connection" },
      { key: "mediaId", label: "Post", kind: "post", help: "Vazio: vale para todos os posts." },
      { key: "keywords", label: "Palavras no comentário", kind: "keywords", help: "Uma por linha ou separadas por vírgula. Vazio: qualquer comentário. Maiúsculas e acentos não importam." },
      { key: "matchMode", label: "Como a palavra aparece", kind: "choice", defaultValue: "word", options: [{ value: "word", label: "Palavra inteira, em qualquer parte" }, { value: "contains", label: "Contém (também dentro de outra palavra)" }, { value: "starts", label: "Começa com" }, { value: "exact", label: "Frase exata (o comentário inteiro)" }] },
      { key: "publicReplies", label: "Resposta pública no comentário", kind: "textarea", help: "Uma variação por linha; uma delas é sorteada a cada comentário." },
      { key: "dmText", label: "Mensagem privada (direct)", kind: "textarea", help: "Enviada uma vez por comentário, como resposta privada. A conversa segue quando a pessoa responder." },
      { key: "dmLinks", label: "Botões de link", kind: "links", help: "Até 3 botões que abrem uma página. A resposta privada do Instagram aceita só texto: os botões vão na mensagem seguinte, assim que a pessoa responder." },
      { key: "requireFollow", label: "Exigir seguir o perfil", kind: "choice", defaultValue: "no", options: [{ value: "no", label: "Não" }, { value: "yes", label: "Sim: só entrega os botões e o fluxo para quem segue" }] },
      { key: "followText", label: "Pedido para seguir", kind: "textarea", showWhen: { key: "requireFollow", values: ["yes"] }, help: "Vai com os botões “Abrir o perfil” e “Já sigo” quando a pessoa responde e ainda não segue. O Instagram só informa se a pessoa segue depois que ela escreve. Vazio: “Para receber o link, siga o nosso perfil e depois toque em Já sigo.”" }
    ],
    note: "Responde o comentário em público, manda uma mensagem privada e, quando a pessoa responde, o fluxo escolhido começa na conversa. O Instagram permite uma mensagem privada por comentário, em até 7 dias. Precisa da permissão de comentários: reconecte a conta se ela foi conectada antes desta opção."
  },
  {
    key: "instagram.story_mention", label: "Menção em story", group: "Instagram", available: true,
    filters: [{ key: "whatsappId", label: "Conta do Instagram", kind: "connection" }],
    note: "Roda quando alguém marca a conta num story. O story aparece na conversa e o fluxo responde no direct, no lugar do agente."
  },
  {
    key: "facebook.comment", label: "Comentário na Página", group: "Facebook", available: true, flowOptional: true, flowLabel: "Fluxo quando a pessoa responder no Messenger",
    filters: [
      { key: "whatsappId", label: "Página do Facebook", kind: "page" },
      { key: "mediaId", label: "Id do post", kind: "pagepost", help: "Vazio: vale para todos os posts da Página. O id fica no endereço do post ou na publicação agendada." },
      { key: "keywords", label: "Palavras no comentário", kind: "keywords", help: "Uma por linha ou separadas por vírgula. Vazio: qualquer comentário. Maiúsculas e acentos não importam." },
      { key: "publicReplies", label: "Resposta pública no comentário", kind: "textarea", help: "Uma variação por linha; uma delas é sorteada a cada comentário." },
      { key: "dmText", label: "Mensagem privada (Messenger)", kind: "textarea", help: "Enviada uma vez por comentário, como resposta privada. A conversa segue quando a pessoa responder." }
    ],
    note: "Responde o comentário em público, manda uma mensagem privada pelo Messenger e, quando a pessoa responde, o fluxo escolhido começa na conversa. O Facebook permite uma mensagem privada por comentário, em até 7 dias. Só funciona com os comentários da Página ligados pela administração (Conexões > Conectar Página do Facebook) e com a Página conectada pelo login depois disso."
  },
  // a system outside posts a person to the secret address of the trigger (FlowServices/FlowHook); never fired by emitEvent
  {
    key: "webhook.received", label: "Webhook recebido", group: "Integrações", available: true,
    note: "Outro sistema (formulário, página, planilha) envia a pessoa para o endereço secreto deste gatilho. O corpo é JSON com o telefone (phone) e, se quiser, nome, email, baseLegal (consentimento ou legitimo_interesse) e outros campos, que a automação usa como {{webhook.campo}}. Sem base legal e sem consentimento anterior, o lead é criado e nenhuma mensagem é enviada."
  },
  { key: "shopify", label: "Pedido na Shopify", group: "Lojas e pagamentos", available: false, note: "Não se aplica: o sistema não tem loja." },
  { key: "woocommerce", label: "Pedido no WooCommerce", group: "Lojas e pagamentos", available: false, note: "Não se aplica: o sistema não tem loja." },
  { key: "stripe", label: "Pagamento no Stripe", group: "Lojas e pagamentos", available: false, note: "Não se aplica: os pagamentos são pela Efí." },
  { key: "calendly", label: "Agendamento no Calendly", group: "Integrações", available: false, note: "Não se aplica." },
  { key: "tiktok", label: "Evento do TikTok", group: "Canais", available: false, note: "Não se aplica: o canal não está conectado." },
  { key: "email.optin", label: "Inscrição ou saída de e-mail e SMS", group: "Canais", available: false, note: "Não se aplica: o sistema não envia e-mail ou SMS em massa." }
];

// a trigger must not start the same flow on the same conversation again and again (a flow that tags the lead could
// otherwise call itself through "tag added")
const recent = new Map<string, number>();
const COOLDOWN_MS = 10 * 60 * 1000;

const parseConfig = (raw: string): Record<string, any> => {
  try {
    return JSON.parse(raw || "{}");
  } catch (e) {
    return {};
  }
};

const matches = (config: Record<string, any>, ctx: Record<string, any>): boolean =>
  Object.entries(config).every(([k, v]) => {
    if (v === undefined || v === null || v === "") return true;
    if (k === "emoji") return String(ctx.emoji || "").includes(String(v));
    return String(ctx[k]) === String(v);
  });

// the conversation where the flow talks: the one of the event, else the latest open one of the person
// a conversation copied from a phone (history) never runs a flow: the person did not write now
const ticketFor = async (ctx: Record<string, any>): Promise<number | null> => {
  if (ctx.ticketId) {
    const own = await Ticket.findByPk(Number(ctx.ticketId), { attributes: ["id", "isHistorical"] });
    return own && !own.isHistorical ? own.id : null;
  }
  let contactId = ctx.contactId ? Number(ctx.contactId) : null;
  if (!contactId && ctx.leadId) contactId = (await Lead.findByPk(Number(ctx.leadId), { attributes: ["contactId"] }))?.contactId || null;
  if (!contactId) return null;
  const t = await Ticket.findOne({ where: { contactId, status: { [Op.in]: ["open", "pending"] }, isGroup: false, isHistorical: false } as any, order: [["updatedAt", "DESC"]], attributes: ["id"] });
  return t ? t.id : null;
};

// the last time this trigger reached this lead (the 24 h of "Campo do lead mudou"), kept in the database so a restart does not repeat it
const recentlyFired = async (triggerId: number, leadId: number): Promise<boolean> => {
  const last = await LeadReminderLog.findOne({ where: { leadId, key: `trigger:${triggerId}` }, order: [["createdAt", "DESC"]], attributes: ["createdAt"] });
  return debounced(last?.createdAt, new Date());
};

// the events about a lead that may be away for days: the flow opens (or reopens) the lead's conversation (FlowServices/LeadTicket)
export const REOPEN_EVENTS = ["lead.idle", "lead.lost_days", "lead.stage_silent"];

// returns how many flows started
export const emitEvent = async (event: string, ctx: Record<string, any>): Promise<number> => {
  if (!EVENTS.some(e => e.key === event && e.available)) return 0;
  const triggers = await AutomationTrigger.findAll({ where: { event, active: true, flowId: { [Op.ne]: null } } as any });
  if (!triggers.length) return 0;
  const reopen = REOPEN_EVENTS.includes(event);
  const shared = reopen ? null : await ticketFor(ctx);
  if (!reopen && !shared) return 0;
  let startedCount = 0;
  for (const trigger of triggers) {
    if (!matches(parseConfig(trigger.config), ctx)) continue;
    if (reopen && Date.now() - (recent.get(`${trigger.id}:lead:${ctx.leadId}`) || 0) < COOLDOWN_MS) continue;
    if (shared && Date.now() - (recent.get(`${trigger.id}:${shared}`) || 0) < COOLDOWN_MS) continue;
    // "Campo do lead mudou": never from a flow this trigger started (a loop), and once a day per lead
    const fieldChange = event === "field.changed";
    if (fieldChange && (!ctx.leadId || !chainAllows(trigger.id))) continue;
    // A2 (Segurança Q-1): a flow that changes the queue never starts this trigger again
    const queueChange = event === "ticket.queue_changed";
    if (queueChange && !chainAllows(trigger.id)) continue;
    // two changes at the same moment (two tags saved together) do not both pass the check below before either is written
    const claim = `${trigger.id}:lead:${ctx.leadId}`;
    if (fieldChange) {
      if (Date.now() - (recent.get(claim) || 0) < COOLDOWN_MS) continue;
      recent.set(claim, Date.now());
    }
    try {
      // eslint-disable-next-line no-await-in-loop
      if (fieldChange && (await recentlyFired(trigger.id, Number(ctx.leadId)))) continue;
      // eslint-disable-next-line no-await-in-loop
      const flow = await ChatFlow.findByPk(trigger.flowId);
      if (!flow || flow.status !== "published") continue;
      // eslint-disable-next-line no-await-in-loop
      const ticketId = reopen ? await ticketForLead(Number(ctx.leadId), flow) : shared;
      if (!ticketId) continue;
      if (fieldChange) {
        // written before the flow runs: a change the flow makes while it runs already finds this trigger used
        // eslint-disable-next-line no-await-in-loop
        await LeadReminderLog.create({ leadId: Number(ctx.leadId), key: `trigger:${trigger.id}` } as any);
      }
      // eslint-disable-next-line no-await-in-loop
      const started = fieldChange || queueChange ? await withTrigger(trigger.id, () => startFlowForTicket(flow.id, ticketId)) : await startFlowForTicket(flow.id, ticketId);
      if (started) {
        startedCount += 1;
        recent.set(`${trigger.id}:${ticketId}`, Date.now());
        if (reopen) recent.set(`${trigger.id}:lead:${ctx.leadId}`, Date.now());
        // eslint-disable-next-line no-await-in-loop
        await trigger.update({ runCount: trigger.runCount + 1, lastRunAt: new Date() });
      }
    } catch (err) {
      logger.warn(`trigger ${trigger.id} failed: ${err}`);
    }
  }
  if (recent.size > 5000) recent.clear();
  return startedCount;
};
