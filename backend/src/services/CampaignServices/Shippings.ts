import AppError from "../../errors/AppError";
import Campaign from "../../models/Campaign";
import CampaignShipping from "../../models/CampaignShipping";
import ContactListItem from "../../models/ContactListItem";
import PoloMember from "../../models/PoloMember";
import User from "../../models/User";
import { roleOf } from "../../helpers/Roles";
import { numbersInPolos } from "../../helpers/ListScope";

// The recipients of a campaign are copied from its list the first time it starts (or is scheduled to start), so editing the
// list later does not change a campaign that already began.
export const ensureShippings = async (campaign: Campaign): Promise<number> => {
  // a lock per campaign, held until the copy is saved: a second request (double click, the scheduler) waits and finds the recipients already there
  return (CampaignShipping.sequelize as any).transaction(async (transaction: any) => {
    await (CampaignShipping.sequelize as any).query("SELECT pg_advisory_xact_lock(:key)", { replacements: { key: 7400000000 + Number(campaign.id) }, transaction });
    const existing = await CampaignShipping.count({ where: { campaignId: campaign.id }, transaction });
    if (existing) return existing;
    let items = await ContactListItem.findAll({ where: { contactListId: campaign.contactListId }, transaction });
    // a campaign of the coordination goes only to people of its creator's polos AT THE MOMENT OF THE SEND (the list may have changed since it was made)
    const creator = campaign.createdById ? await User.findByPk(campaign.createdById, { attributes: ["id", "role", "profile"], transaction }) : null;
    if (creator && roleOf(creator as any) === "coordenacao") {
      const polos = (await PoloMember.findAll({ where: { userId: creator.id }, attributes: ["poloId"], transaction })).map(m => m.poloId);
      const inside = await numbersInPolos(polos, items.map(i => i.number));
      items = items.filter(i => inside.has(i.number));
    }
    if (!items.length) throw new AppError("ERR_CAMPAIGN_EMPTY_LIST");
    await CampaignShipping.bulkCreate(
      items.map(i => ({ campaignId: campaign.id, name: i.name, number: i.number, status: "pending" })),
      { transaction }
    );
    return items.length;
  });
};

// What a person reads in the report instead of an internal code.
const ERROR_TEXT: Array<[RegExp, string]> = [
  [/ERR_WAPP_INVALID_CONTACT/, "Este número não tem WhatsApp."],
  [/ERR_WAPP_CHECK_CONTACT/, "Não foi possível conferir se o número tem WhatsApp."],
  [/ERR_RATE_LIMITED/, "Envio em ritmo alto demais para proteger o número."],
  [/ERR_PROVIDER_REFUSED/, "O provedor recusou o envio. Confira o destinatário ou a mensagem antes de corrigir e reenviar."],
  [/ERR_WAPP_NOT_INITIALIZED|ERR_NO_DEF_WAPP_FOUND|ERR_NO_WAPP_FOUND|ERR_WHATSAPP_UNAVAILABLE/, "A conexão não estava disponível no momento do envio."],
  [/ERR_SENDING_WAPP_MSG|ERR_SENDING_WAPP_MEDIA_MSG|ERR_WHATSAPP_TIMEOUT/, "Não foi possível confirmar o envio. Confira a conversa antes de tentar novamente."],
  [/ERR_MEDIA_NOT_FOUND/, "O arquivo anexado não foi encontrado."],
  [/ERR_TEMPLATES_UNSUPPORTED/, "Esta conexão não envia modelos aprovados."],
  [/ERR_[A-Z0-9_]+/, "Não foi possível enviar."]
];

export const describeShippingError = (raw: string | null | undefined): string => {
  const text = String(raw || "");
  if (!text) return "";
  const hit = ERROR_TEXT.find(([re]) => re.test(text));
  if (!hit) return text;
  // "Mensagem 2 de 3: ERR_X" keeps the prefix
  const prefix = text.match(/^(Mensagem \d+ de \d+): /);
  return `${prefix ? `${prefix[1]}: ` : ""}${hit[1]}`;
};
