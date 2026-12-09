import { Op } from "sequelize";

import { getSetting } from "../../helpers/AppSettings";
import AiAgent from "../../models/AiAgent";
import Campaign from "../../models/Campaign";
import CampaignShipping from "../../models/CampaignShipping";
import Contact from "../../models/Contact";
import Lead from "../../models/Lead";
import LeadStage from "../../models/LeadStage";
import LeadTask from "../../models/LeadTask";
import Pipeline from "../../models/Pipeline";
import Whatsapp from "../../models/Whatsapp";
import { defaultProvider } from "../AiServices/Keys";
import { INGRESSA_AGENT_NAME, INGRESSA_PIPELINE } from "../SystemServices/IngressaVendas";

// The area "Prospecção" of the installation Ingressa Vendas (INSTALL_KIND=ingressa_vendas, docs/INGRESSA-VENDAS.md): one screen that joins
// what already exists for the keepers of polos (the funnel Mantenedores, the agent Prospecção B2B, the campaign answered by the agent) and
// says what is missing. Only counts and the leads of that funnel; nothing here sends a message, turns on a switch or talks to the Meta.
export const isSalesInstall = (env = process.env): boolean => String(env.INSTALL_KIND || "").trim().toLowerCase() === "ingressa_vendas";

export const DEMO_TITLE = "Demonstração marcada pelo agente de IA";
const FIELD_CODES = ["instituicao", "cargo", "cidade", "quantidade_polos"];

const pipelineOf = async () => Pipeline.findOne({ where: { name: INGRESSA_PIPELINE } as any, attributes: ["id", "name"] });

export interface Check { key: string; ok: boolean; text: string; to: string }

export const overview = async () => {
  const pipeline = await pipelineOf();
  const agent = await AiAgent.findOne({ where: { name: INGRESSA_AGENT_NAME } as any, attributes: ["id", "name", "active"] });
  const provider = await defaultProvider();
  const hasKey = await (async () => {
    const { getSecretSetting } = await import("../../helpers/SecretSettings");
    return !!((await getSecretSetting(`ai_${provider.provider}_key`)) || (await AiAgent.findOne({ where: { apiKey: { [Op.ne]: null } } as any, attributes: ["id"] })));
  })();
  const official = await Whatsapp.count({ where: { channel: "whatsapp_cloud", status: "CONNECTED" } as any });
  const [templates, marketing] = await Promise.all([getSetting("outbound_allow_templates", "false"), getSetting("outbound_allow_marketing", "false")]);

  let stages: Array<{ id: number; name: string; type: string; total: number }> = [];
  let leadIds: number[] = [];
  if (pipeline) {
    const cols = await LeadStage.findAll({ where: { pipelineId: pipeline.id } as any, order: [["position", "ASC"]], attributes: ["id", "name", "type"] });
    const leads = await Lead.findAll({ where: { pipelineId: pipeline.id } as any, attributes: ["id", "stageId"] });
    leadIds = leads.map(l => l.id);
    stages = cols.map(c => ({ id: c.id, name: c.name, type: c.type, total: leads.filter(l => Number(l.stageId) === c.id).length }));
  }
  const withConsent = leadIds.length
    ? await Lead.count({ where: { id: { [Op.in]: leadIds } } as any, include: [{ model: Contact, as: "contact", required: true, attributes: [], where: { consentAt: { [Op.ne]: null }, optOut: { [Op.not]: true } } as any }] })
    : 0;
  const replied = leadIds.length ? await Lead.count({ where: { id: { [Op.in]: leadIds }, lastInboundAt: { [Op.ne]: null } } as any }) : 0;
  const demos = leadIds.length ? await LeadTask.count({ where: { leadId: { [Op.in]: leadIds }, title: DEMO_TITLE } as any }) : 0;
  const campaigns = agent ? await Campaign.findAll({ where: { aiAgentId: agent.id } as any, attributes: ["id"] }) : [];
  const sent = campaigns.length ? await CampaignShipping.count({ where: { campaignId: { [Op.in]: campaigns.map(c => c.id) }, status: "sent" } as any }) : 0;

  const checks: Check[] = [
    { key: "funil", ok: !!pipeline, text: pipeline ? "Funil Mantenedores, campos e agente criados" : "Preparar o ambiente: funil Mantenedores, campos e o agente", to: "" },
    { key: "chave", ok: hasKey, text: hasKey ? "Chave de IA conectada" : "Conectar a chave de IA", to: "/ai-agents" },
    { key: "numero", ok: official > 0, text: official > 0 ? "Número oficial conectado" : "Conectar o número oficial (WhatsApp da Meta)", to: "/connections" },
    { key: "agente", ok: !!agent?.active, text: agent?.active ? "Agente Prospecção B2B ligado" : "Revisar e ligar o agente Prospecção B2B", to: "/ai-agents" },
    { key: "modelos", ok: templates === "true", text: templates === "true" ? "Envio de modelos liberado" : "Liberar o envio de modelos aprovados", to: "/configuracoes?secao=operacao" },
    { key: "marketing", ok: marketing === "true", text: marketing === "true" ? "Modelos de marketing liberados" : "Liberar os modelos de marketing (a apresentação é marketing)", to: "/configuracoes?secao=operacao" },
    { key: "base", ok: withConsent > 0, text: withConsent > 0 ? `${withConsent} mantenedor(es) com base legal para receber` : "Importar a planilha dos mantenedores com a base legal", to: "/crm" }
  ];

  return {
    ativo: isSalesInstall(),
    pipelineId: pipeline?.id || null,
    agent: agent ? { id: agent.id, name: agent.name, active: !!agent.active } : null,
    checks,
    resultados: { mantenedores: leadIds.length, comBaseLegal: withConsent, enviados: sent, responderam: replied, demonstracoes: demos },
    etapas: stages
  };
};

// the keepers of the funnel (a page of 50), with the fields the import and the agent fill; the next demonstrations first
export const keepers = async (q: { stageId?: unknown; page?: unknown }) => {
  const pipeline = await pipelineOf();
  if (!pipeline) return { mantenedores: [], total: 0, demonstracoes: [] };
  const where: any = { pipelineId: pipeline.id };
  if (Number(q.stageId)) where.stageId = Number(q.stageId);
  const page = Math.max(1, Math.min(200, Number(q.page) || 1));
  const { rows, count } = await Lead.findAndCountAll({
    where,
    attributes: ["id", "name", "stageId", "customFields", "lastContactAt", "lastInboundAt", "createdAt"],
    include: [{ model: LeadStage, as: "stage", attributes: ["id", "name", "type"] }],
    order: [["updatedAt", "DESC"], ["id", "DESC"]],
    limit: 50,
    offset: (page - 1) * 50
  } as any);
  const ids = rows.map(r => r.id);
  const tasks = ids.length ? await LeadTask.findAll({ where: { leadId: { [Op.in]: ids }, title: DEMO_TITLE, doneAt: null } as any, attributes: ["leadId", "dueAt"] }) : [];
  const demos = await LeadTask.findAll({
    where: { title: DEMO_TITLE, doneAt: null, dueAt: { [Op.gte]: new Date(Date.now() - 3600000) } } as any,
    include: [{ model: Lead, as: "lead", required: true, where: { pipelineId: pipeline.id } as any, attributes: ["id", "name", "customFields"] }],
    order: [["dueAt", "ASC"]],
    limit: 10
  } as any);
  const field = (cf: any, k: string) => (cf && cf[k] !== undefined && cf[k] !== null ? cf[k] : null);
  return {
    total: count,
    mantenedores: rows.map((r: any) => ({
      id: r.id,
      nome: r.name,
      etapa: r.stage ? r.stage.name : null,
      ...Object.fromEntries(FIELD_CODES.map(k => [k, field(r.customFields, k)])),
      ultimoContato: r.lastContactAt,
      respondeu: !!r.lastInboundAt,
      demonstracao: (tasks.find(t => t.leadId === r.id) || null)?.dueAt || null
    })),
    demonstracoes: demos.map((t: any) => ({ leadId: t.lead.id, nome: t.lead.name, instituicao: field(t.lead.customFields, "instituicao"), quando: t.dueAt }))
  };
};
