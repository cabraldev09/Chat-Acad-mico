import { Op } from "sequelize";

import Contact from "../../models/Contact";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import { checkCampaignSend } from "../SafetyServices/SendGuard";

// The block "Modelo aprovado": an approved template of the official number of the conversation, the only message the Meta lets a
// company send to someone who has not written in the last 24 hours. It goes through the same rules as a campaign (who was blocked by the
// team, who asked to leave, who has no consent recorded) and the same sender (the switch "modelos liberados", the budget and the monthly cap of the Meta).

export interface FlowTemplate {
  name: string;
  language: string;
  params: string[];
  body?: string;
}
export type TemplateResult = { ok: true } | { ok: false; reason: string };

// why this person cannot get a template on this number (null: it may go)
export const templateRefusal = async (whatsapp: Pick<Whatsapp, "channel"> | null, contact: { id: number; optOut?: boolean; consentAt?: Date | null; blockedAt?: Date | null } | null): Promise<string | null> => {
  if (!whatsapp || whatsapp.channel !== "whatsapp_cloud") return "A conexão da conversa não é da API oficial do WhatsApp: modelos só saem por ela.";
  if (!contact) return "Contato não encontrado.";
  const block = await checkCampaignSend(whatsapp as Whatsapp, contact);
  return block ? block.reason : null;
};

// the reason a send was refused, in words (never the message of the provider, which may carry data of the person)
const REASONS: Record<string, string> = {
  ERR_TEMPLATES_NOT_AUTHORIZED: "O envio de modelos está desligado em Configurações.",
  ERR_TEMPLATE_INVALID: "O modelo não é válido para esta conexão.",
  ERR_CONTACT_OPTED_OUT: "Contato pediu para não receber mensagens (SAIR).",
  ERR_OUTBOUND_BUDGET: "O orçamento de envios da API oficial acabou.",
  ERR_OUTBOUND_MONTH_BUDGET: "O teto do mês da API oficial foi atingido.",
  ERR_OUTSIDE_BUSINESS_HOURS: "Fora do horário de atendimento da conexão.",
  ERR_RATE_LIMITED: "Muitos envios seguidos: tente mais tarde."
};
export const reasonOf = (err: any): string => {
  const code = String(err?.message || "");
  if (REASONS[code]) return REASONS[code];
  const status = Number(err?.response?.status || err?.statusCode || 0);
  return status ? `A Meta recusou o modelo (HTTP ${status}).` : "O modelo não saiu.";
};

// the Meta refuses an empty parameter, line breaks, tabs and long runs of spaces (the same cleaning as the campaigns)
export const fillParams = (params: string[]): string[] => params.map(p => String(p || "").replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim().slice(0, 200) || "-");

export const sendFlowTemplate = async (ticket: Ticket, tpl: FlowTemplate): Promise<TemplateResult> => {
  if (!tpl.name) return { ok: false, reason: "Nenhum modelo escolhido no bloco." };
  const [contact, whatsapp] = await Promise.all([Contact.findByPk(ticket.contactId), Whatsapp.findByPk(ticket.whatsappId)]);
  const refused = await templateRefusal(whatsapp, contact);
  if (refused) return { ok: false, reason: refused };
  // a person attends the conversation inside the 24 hours: they can write themselves, the robot does not talk over them (outside the 24
  // hours nobody can write free text, so the template is the only way to reach the person)
  if ((await Ticket.count({ where: { id: ticket.id, userId: { [Op.ne]: null } } as any }))) {
    const { inMessagingWindow } = await import("../OutboundServices/Policy");
    const { lastInboundAt } = await import("../OutboundServices/LastInbound");
    if (inMessagingWindow("whatsapp_cloud", await lastInboundAt(contact!.id, whatsapp!.id))) return { ok: false, reason: "Uma pessoa atende a conversa dentro das 24 horas: o modelo não foi enviado." };
  }
  const params = fillParams(tpl.params);
  // the conversation keeps what the person really received
  const text = tpl.body ? tpl.body.replace(/\{\{(\d+)\}\}/g, (_m, n) => params[Number(n) - 1] ?? "") : "";
  try {
    // loaded here: the sender reaches the runner of the flows, which reaches this block
    const { default: SendToContact } = await import("../ChannelServices/SendToContact");
    await SendToContact({ contact: contact!, whatsapp: whatsapp!, body: text, template: { name: tpl.name, language: tpl.language || "pt_BR", params }, ticketId: ticket.id, keepStatus: true });
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: reasonOf(err) };
  }
};
