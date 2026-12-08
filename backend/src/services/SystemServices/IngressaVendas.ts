import { defaultInstitution, loadInstitution } from "../../helpers/Institution";
import AiAgent from "../../models/AiAgent";
import LeadFieldDef from "../../models/LeadFieldDef";
import LeadStage from "../../models/LeadStage";
import Pipeline from "../../models/Pipeline";
import { createAgentFromTemplate } from "../AiServices/AgentFromTemplate";
import { forgetPipelines } from "../CrmServices/Pipelines";
import { AGENT_TEMPLATES, B2B_TEMPLATE_KEY } from "../FlowServices/AgentTemplates";

// The environment "Ingressa Vendas": the installation of the system the Ingressa uses to sell the system itself to the keepers of teaching
// polos (B2B). Run ONLY there, by hand (scripts/seed-ingressa-vendas.js, docs/INGRESSA-VENDAS.md); never at the start of a container.
// Idempotent: each item is found by its name or code and made only when missing; what the team changed afterwards stays as it is.
// Nothing here sends a message, talks to the Meta or holds a secret.

export const INGRESSA_PIPELINE = "Mantenedores";
export const INGRESSA_STAGES: Array<{ name: string; type: "open" | "won" | "lost"; color: string }> = [
  { name: "Novo", type: "open", color: "#64748b" },
  { name: "Contato feito", type: "open", color: "#0ea5e9" },
  { name: "Falou com o decisor", type: "open", color: "#6366f1" },
  { name: "Demonstração marcada", type: "open", color: "#a855f7" },
  { name: "Proposta", type: "open", color: "#f59e0b" },
  { name: "Fechado", type: "won", color: "#16a34a" },
  { name: "Perdido", type: "lost", color: "#dc2626" }
];
export const INGRESSA_FIELDS: Array<{ code: string; name: string; type: string }> = [
  { code: "instituicao", name: "Instituição", type: "text" },
  { code: "cargo", name: "Cargo", type: "text" },
  { code: "cidade", name: "Cidade", type: "text" },
  { code: "quantidade_polos", name: "Quantidade de polos", type: "number" }
];
export const INGRESSA_AGENT_NAME = "Prospecção B2B – Ingressa";

// The text suggested for the first contact (template of the official WhatsApp, sent for approval by hand on the Meta; see the doc).
// {{1}} = primeiro_nome, {{2}} = instituicao (Campanhas → variáveis). The refusal button is also an opt-out word (SendGuard).
export const INGRESSA_META_TEMPLATE = {
  name: "ingressa_apresentacao_mantenedor",
  category: "MARKETING",
  language: "pt_BR",
  body: "Olá, {{1}}. Aqui é da Ingressa, sistema de atendimento e captação para polos de ensino. Ajudamos quem mantém polos, como {{2}}, a responder todos os interessados no WhatsApp e acompanhar cada matrícula em um só lugar. Posso te mostrar em poucos minutos como funciona?",
  examples: ["Ana", "Rede Saber"],
  buttons: ["Quero conhecer", "Não tenho interesse"]
};

const T = "ingressa";
// The knowledge of the agent: texts of our own. The plans and values are exactly the ones of docs/PLANOS.md (a test compares them).
export const INGRESSA_KB: Array<{ title: string; content: string; topic: string; keywords?: string }> = [
  {
    title: "O que é a Ingressa",
    topic: `${T}/produto`,
    keywords: "o que é, sistema, plataforma, para que serve, como funciona",
    content: [
      "A Ingressa é um sistema de atendimento e captação para polos de ensino. Reúne num só lugar as conversas de todos os canais, o funil de matrículas e os agentes de IA que atendem os interessados.",
      "- Atendimento multicanal: WhatsApp oficial da Meta, WhatsApp por QR Code, Instagram, Telegram e chat do site, com filas por equipe e por polo.",
      "- CRM de matrículas: funil com etapas, tarefas, lembretes, propostas, ficha de matrícula por link e o histórico de cada interessado.",
      "- Agentes de IA: respondem os interessados a qualquer hora, tiram as dúvidas com o que a equipe ensinou, qualificam e passam para o consultor do polo certo.",
      "- Campanhas pelo WhatsApp oficial com modelos aprovados, respeitando quem pediu para não receber.",
      "- Tutoria e relacionamento com o aluno, boletos e avisos de cobrança.",
      "- Relatórios e estatísticas: de onde vêm os interessados, quanto custa cada matrícula, desempenho de cada consultor e de cada polo."
    ].join("\n")
  },
  {
    title: "Para quem é a Ingressa",
    topic: `${T}/publico`,
    keywords: "para quem, mantenedor, polo, rede, unidades, tamanho",
    content: "A Ingressa é feita para mantenedores de polos de ensino: de quem tem um polo e uma equipe pequena até redes com vários polos e equipes comerciais. Ajuda quem perde interessados por demora na resposta, quem não sabe de onde vêm as matrículas e quem precisa acompanhar vários polos e consultores ao mesmo tempo."
  },
  {
    title: "Dores que a Ingressa resolve",
    topic: `${T}/dores`,
    keywords: "demora, perder lead, responder, organizar, controle, equipe, relatório",
    content: [
      "- Demora para responder: o agente de IA responde na hora, inclusive fora do horário, e passa o interessado qualificado para o consultor.",
      "- Interessados espalhados em celulares diferentes: todas as conversas ficam no mesmo sistema, com histórico, mesmo quando um consultor sai da equipe.",
      "- Falta de acompanhamento: tarefas e lembretes avisam quem precisa retomar cada interessado.",
      "- Não saber o que funciona: os relatórios mostram a origem, o custo e a conversão de cada canal e de cada polo."
    ].join("\n")
  },
  {
    title: "Planos e valores",
    topic: `${T}/planos`,
    keywords: "preço, valor, quanto custa, plano, mensalidade, implantação, usuário extra",
    content: [
      "Valores de referência (dezembro de 2026). A taxa da Meta por conversa da API oficial é repassada ao cliente à parte. A proposta final é feita por um especialista da equipe.",
      "| Plano | Mensal | Usuários | Usuário extra | Números | Respostas de IA por mês (aprox.) | Implantação |",
      "| Captação | R$ 497 | 3 | R$ 59 | 1 por QR | 1.500 | R$ 997 |",
      "| Polo | R$ 997 | 6 | R$ 49 | 1 por QR + 1 oficial | 5.000 | R$ 1.997 |",
      "| Rede | R$ 1.897 | 12 | R$ 39 | 2 por QR + 2 oficiais | 15.000 | R$ 3.497 |",
      "| Gestão Completa | R$ 3.900 a 5.900 + R$ 80 a 150 por matrícula paga | sob medida | incluído | sob medida | sob medida | R$ 3.997 |",
      "No Gestão Completa a nossa equipe também opera o comercial do cliente (atendimento, CRM e envio dos boletos)."
    ].join("\n")
  },
  {
    title: "Como é a implantação",
    topic: `${T}/implantacao`,
    keywords: "implantação, começar, instalar, treinamento, quanto tempo",
    content: "Cada cliente tem um ambiente próprio do sistema, com os seus dados separados dos de qualquer outro cliente. Na implantação a nossa equipe ajuda a conectar os números de WhatsApp, cadastrar os polos e a equipe, montar o funil e ensinar o agente de IA. O prazo de cada implantação é combinado na proposta."
  },
  {
    title: "Dados e LGPD",
    topic: `${T}/lgpd`,
    keywords: "LGPD, dados, segurança, privacidade, quem vê",
    content: "Os dados de cada cliente ficam num banco próprio, que nenhum outro cliente acessa. Cada pessoa da equipe vê só o que o perfil dela permite. Quem pede para não receber mensagens deixa de receber campanhas."
  }
];

const INGRESSA_FAQ: Array<{ title: string; content: string; keywords?: string }> = [
  { title: "Tem teste grátis?", content: "As condições de teste são combinadas com um especialista da equipe na demonstração.", keywords: "teste, grátis, gratuito, experimentar" },
  { title: "Tem fidelidade ou multa?", content: "Prazo de contrato e condições de cancelamento são tratados na proposta, com um especialista da equipe.", keywords: "fidelidade, multa, contrato, cancelar" }
];

export interface SeedResult { created: string[] }

const ensurePipeline = async (created: string[]): Promise<Pipeline> => {
  const found = await Pipeline.findOne({ where: { name: INGRESSA_PIPELINE } as any });
  if (found) return found;
  const made = await Pipeline.create({ name: INGRESSA_PIPELINE, position: await Pipeline.count(), active: true, isDefault: false, courseLevels: [] } as any);
  created.push(`funil:${INGRESSA_PIPELINE}`);
  return made;
};

export const seedIngressaVendas = async (): Promise<SeedResult> => {
  await loadInstitution();
  const institution = await defaultInstitution();
  // the agent speaks for the company: without it configured (Configurações → Empresa e marca) nothing is made
  if (!institution) throw new Error("Configure a empresa (Configurações → Empresa e marca) antes de rodar o seed: o agente precisa de uma instituição.");
  const created: string[] = [];
  const pipeline = await ensurePipeline(created);
  for (const [i, s] of INGRESSA_STAGES.entries()) {
    // eslint-disable-next-line no-await-in-loop
    if (await LeadStage.findOne({ where: { pipelineId: pipeline.id, name: s.name } as any })) continue;
    // eslint-disable-next-line no-await-in-loop
    await LeadStage.create({ name: s.name, type: s.type, color: s.color, position: i + 1, pipelineId: pipeline.id } as any);
    created.push(`etapa:${s.name}`);
  }
  forgetPipelines();
  for (const [i, f] of INGRESSA_FIELDS.entries()) {
    // eslint-disable-next-line no-await-in-loop
    if (await LeadFieldDef.findOne({ where: { code: f.code } as any })) continue;
    // eslint-disable-next-line no-await-in-loop
    await LeadFieldDef.create({ code: f.code, name: f.name, type: f.type, options: [], group: "Mantenedor", position: 100 + i, requiredStageIds: [], active: true } as any);
    created.push(`campo:${f.code}`);
  }
  if (!(await AiAgent.findOne({ where: { name: INGRESSA_AGENT_NAME } as any }))) {
    const t = AGENT_TEMPLATES.find(x => x.key === B2B_TEMPLATE_KEY);
    if (!t) throw new Error("Modelo de Prospecção B2B não encontrado.");
    // born off and with no number: the team reviews it, tests it (Testar) and turns it on (Ativar)
    await createAgentFromTemplate({
      institutionId: institution.id, name: INGRESSA_AGENT_NAME, persona: t.persona, faq: [...t.faq, ...INGRESSA_FAQ], kb: INGRESSA_KB,
      tools: t.tools, slots: t.slots, description: "Prospecção de mantenedores de polos (Ingressa Vendas)"
    }, null);
    created.push("agente");
  }
  return { created };
};
