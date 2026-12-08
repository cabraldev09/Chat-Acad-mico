import axios from "axios";
import { createHash } from "crypto";

import AppError from "../../errors/AppError";
import Whatsapp from "../../models/Whatsapp";
import Lead from "../../models/Lead";
import Course from "../../models/Course";
import Polo from "../../models/Polo";
import User from "../../models/User";
import { GRAPH } from "../../channels/meta";
import { getConfig } from "../../channels/types";
import { simplePdf } from "../BilletServices/SamplePdf";

// The approved templates of an official number, read on the Meta: the campaign picks one from a list (instead of typing its name)
// and sees its real text. The WhatsApp account (WABA) of the number comes from the connection, or from the token's own scopes.
// headerFormat: TEXT | DOCUMENT | IMAGE | VIDEO (ESP-021, 3A: a template of the slips carries the PDF in a DOCUMENT header)
export interface TemplateView { name: string; language: string; category: string; body: string; params: number; header: string | null; headerFormat: string | null; footer: string | null }

export const wabaOf = async (accessToken: string, configured?: string): Promise<string[]> => {
  if (configured) return [String(configured).trim()];
  const { data } = await axios.get(`${GRAPH}/debug_token`, { params: { input_token: accessToken, access_token: accessToken }, timeout: 15000 });
  const scopes: any[] = data?.data?.granular_scopes || [];
  const ids = scopes.filter(s => s.scope === "whatsapp_business_management").flatMap(s => s.target_ids || []);
  return [...new Set(ids.map(String))];
};

export const paramsIn = (text: string): number => {
  const found = [...String(text || "").matchAll(/\{\{(\d+)\}\}/g)].map(m => Number(m[1]));
  return found.length ? Math.max(...found) : 0;
};

export const approvedTemplates = async (whatsappId: number): Promise<TemplateView[]> => {
  const whatsapp = await Whatsapp.findByPk(whatsappId);
  if (!whatsapp || whatsapp.channel !== "whatsapp_cloud") throw new AppError("ERR_TEMPLATES_UNSUPPORTED", 400);
  const { accessToken, wabaId } = getConfig(whatsapp);
  if (!accessToken) throw new AppError("ERR_TEMPLATES_UNSUPPORTED", 400);
  let wabas: string[] = [];
  try { wabas = await wabaOf(accessToken, wabaId); } catch (err) { wabas = []; }
  if (!wabas.length) throw new AppError("ERR_TEMPLATES_NO_WABA", 400);
  const out: TemplateView[] = [];
  for (const waba of wabas) {
    // eslint-disable-next-line no-await-in-loop
    const { data } = await axios.get(`${GRAPH}/${waba}/message_templates`, {
      params: { status: "APPROVED", fields: "name,language,category,components,status", limit: 200, access_token: accessToken }, timeout: 20000
    });
    (data?.data || []).forEach((t: any) => {
      const comp = (type: string) => (t.components || []).find((c: any) => c.type === type);
      const body = String(comp("BODY")?.text || "");
      out.push({ name: t.name, language: t.language, category: t.category, body, params: paramsIn(body), header: comp("HEADER")?.text || null, headerFormat: comp("HEADER")?.format ? String(comp("HEADER").format).toUpperCase() : null, footer: comp("FOOTER")?.text || null });
    });
  }
  await rememberCategories(out);
  return out.sort((a, b) => a.name.localeCompare(b.name));
};

// The last category the Meta gave each template (it can move a Utility one to Marketing by itself): the cost of each send and the
// monthly cap use it. Refreshed whenever the templates are read on the Meta and when the Meta says a category changed.
const CATEGORY_KEY = "meta_template_categories";
export const templateCategories = async (): Promise<Record<string, string>> => {
  const { getSetting } = await import("../../helpers/AppSettings");
  try { const v = JSON.parse(String(await getSetting(CATEGORY_KEY, "{}")) || "{}"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; }
};
export const rememberCategories = async (list: Array<{ name: string; category: string }>): Promise<void> => {
  const valid = list.filter(t => t && t.name && ["MARKETING", "UTILITY", "AUTHENTICATION"].includes(String(t.category || "").toUpperCase()));
  if (!valid.length) return;
  const { setSetting } = await import("../../helpers/AppSettings");
  const all = await templateCategories();
  let changed = false;
  valid.forEach(t => { const c = String(t.category).toUpperCase(); if (all[t.name] !== c) { all[t.name] = c; changed = true; } });
  if (changed) await setSetting(CATEGORY_KEY, JSON.stringify(all));
};
// unknown counts as Marketing (the most expensive), so an estimate never comes out lower than the real one
export const categoryOf = async (name: string): Promise<"MARKETING" | "UTILITY" | "AUTHENTICATION"> =>
  ((await templateCategories())[name] as any) || "MARKETING";

// the values the {{n}} of a template can take, for one person of the list
// instituicao and cargo (prospecting of companies): the custom fields of the lead with these codes, else the fields of the contact with
// that name; empty becomes a neutral text in fillTemplate
export const TEMPLATE_VARIABLES = ["primeiro_nome", "nome", "curso", "polo", "consultor", "numero", "vencimento", "valor", "prazo", "situacao", "tutoria", "tutor", "instituicao", "cargo"] as const;
const OWN_FIELDS = ["instituicao", "cargo"];
const fold = (s: any): string => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const ownFieldsOf = async (contactId: number, lead: any): Promise<Record<string, string>> => {
  const out: Record<string, string> = {};
  const custom = lead && lead.customFields && typeof lead.customFields === "object" ? lead.customFields : {};
  OWN_FIELDS.forEach(code => { const v = custom[code]; if (v !== undefined && v !== null && typeof v !== "object") out[code] = String(v).trim(); });
  if (OWN_FIELDS.every(code => out[code])) return out;
  const ContactCustomField = (await import("../../models/ContactCustomField")).default;
  const extra = await ContactCustomField.findAll({ where: { contactId } as any, attributes: ["name", "value"] }).catch(() => [] as any[]);
  OWN_FIELDS.forEach(code => {
    if (out[code]) return;
    const hit = (extra as any[]).find(f => fold(f.name) === code && String(f.value || "").trim());
    if (hit) out[code] = String(hit.value).trim();
  });
  return out;
};
export const templateValues = async (contactId: number | null, name: string, number: string): Promise<Record<string, string>> => {
  const { getSetting } = await import("../../helpers/AppSettings");
  const prazo = await getSetting("rematricula_prazo", "");
  const { tutoriaNumber, prettyPhone } = await import("../CrmServices/TutoriaContact");
  const tutoria = prettyPhone((await tutoriaNumber()).number);
  const base: Record<string, string> = { primeiro_nome: (name || "").split(" ")[0] || "", nome: name || "", numero: number || "", curso: "", polo: "", consultor: "", vencimento: "", valor: "", prazo, situacao: "cancelada", tutoria, tutor: "", instituicao: "", cargo: "" };
  if (!contactId) return base;
  const lead = await Lead.findOne({ where: { contactId }, attributes: ["id", "courseId", "poloId", "ownerId", "lostAt", "enrolledAt", "onboardingTutorId", "customFields"], order: [["updatedAt", "DESC"]] });
  Object.assign(base, await ownFieldsOf(contactId, lead));
  if (!lead) return base;
  // the open charge of the student (aviso de boleto): its due date and amount
  const Payment = (await import("../../models/Payment")).default;
  const due = await Payment.findOne({ where: { leadId: (lead as any).id, status: ["pending", "scheduled", "active", "waiting"] } as any, order: [["dueDate", "ASC"]], attributes: ["dueDate", "amount"] });
  if (due?.dueDate) base.vencimento = String(due.dueDate).slice(0, 10).split("-").reverse().join("/");
  if (due?.amount) base.valor = Number(due.amount).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const [course, polo, owner, tutor] = await Promise.all([
    lead.courseId ? Course.findByPk(lead.courseId, { attributes: ["name"] }) : null,
    lead.poloId ? Polo.findByPk(lead.poloId, { attributes: ["name"] }) : null,
    lead.ownerId ? User.findByPk(lead.ownerId, { attributes: ["name"] }) : null,
    (lead as any).onboardingTutorId ? User.findByPk((lead as any).onboardingTutorId, { attributes: ["name"] }) : null
  ]);
  return { ...base, curso: course?.name || "", polo: polo?.name || "", consultor: (owner?.name || "").split(" ")[0], tutor: (tutor?.name || "").split(" ")[0], situacao: (lead as any).lostAt ? "cancelada" : (lead as any).enrolledAt ? "ativa" : "em aberto" };
};

export const cleanParam = (text: string): string => String(text || "").replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim().slice(0, 200);

// what a missing value becomes: a word that still reads well in the sentence of the template
const NEUTRAL: Record<string, string> = { primeiro_nome: "aluno(a)", nome: "aluno(a)", instituicao: "sua instituição", cargo: "responsável" };

// the parameters of the template for one person (the first name when nothing was chosen, as before) and the text as received
export const fillTemplate = (keys: string[], values: Record<string, string>, body: string | null): { params: string[]; text: string } => {
  const list = keys.length ? keys : ["primeiro_nome"];
  // the Meta refuses an empty parameter: a missing value becomes a neutral word
  // a key that starts with "=" is a fixed text typed for the whole send (the date of a test, the name of a subject); the Meta refuses
  // line breaks, tabs and more than four spaces in a row inside a parameter
  const valueOf = (k: string) => (k.startsWith("=") ? cleanParam(k.slice(1)) : (values[k] || "").trim());
  const params = list.map(k => valueOf(k) || NEUTRAL[k] || "-");
  const text = body ? body.replace(/\{\{(\d+)\}\}/g, (_m, n) => params[Number(n) - 1] ?? "") : "";
  return { params, text };
};

// ---------------------------------------------------------------- creating templates on the Meta

// The recommended templates, all in the cheapest category (Utility): each one is a notice about something that already exists for the
// person (their enrollment, request, re-enrollment, charge), with no offer or promotion, which is what the Meta accepts as Utility.
// The Meta no longer honours allow_category_change: it may move a template to Marketing by itself (and it then costs more). So the texts
// are pure notices (no invitation, no offer), and the screen shows the real category of each one (the category_update webhook refreshes it).
export type TemplateDepartment = "atendimento" | "tutoria" | "relacionamento" | "financeiro";
export const DEPARTMENTS: Record<TemplateDepartment, string> = { atendimento: "Atendimento (matrículas)", tutoria: "Tutoria", relacionamento: "Relacionamento com o aluno", financeiro: "Financeiro" };
// where a template is used: the opening of a department (outside the 24 h), a notice of the system, or a campaign chosen by hand
export type TemplateUse = "abertura" | "aviso" | "campanha";
export interface TemplateDraft {
  name: string; body: string; examples: string[]; purpose: string; setting?: string;
  department?: TemplateDepartment; use?: TemplateUse; buttons?: string[];
  // ESP-021: a template of the slips (header with the PDF, a fixed footer) and the text the owner approved (3C)
  header?: "DOCUMENT" | null; footer?: string | null;
  billet?: boolean; approvedText?: string | null; approvedBy?: string | null; approvedAt?: string | null;
}
// The templates of the SESTED: notices about something that already exists (Utility), never an invitation (the Meta reclassifies those as
// Marketing). Names start with "sested_".
export const SESTED_PACK: TemplateDraft[] = [
  { name: "sested_retomada_atendimento", department: "atendimento", use: "abertura", buttons: ["Continuar na SESTED", "Agora não"],
    purpose: "SESTED: retomar o atendimento depois de 24 h sem resposta",
    body: "Atendimento da SESTED: {{1}}, aqui é {{2}}. O seu atendimento está em andamento e aguarda a sua resposta para continuar.", examples: ["Maria", "Ana"] },
  { name: "sested_consultor_contato", department: "atendimento", use: "aviso", buttons: ["Pode me chamar"],
    purpose: "SESTED: avisar que o consultor continua o atendimento pelo número dele",
    body: "Atendimento da SESTED: {{1}}, o seu atendimento foi passado para {{2}}, que continua pelo número {{3}}. Pode salvar esse contato.", examples: ["Maria", "Ana", "(69) 99999-0000"] },
  { name: "sested_proposta_pronta", department: "atendimento", use: "aviso", buttons: ["Quero ver a proposta"],
    purpose: "SESTED: a simulação de valores que a pessoa pediu foi concluída",
    body: "Simulação concluída, {{1}}: os valores que você pediu para o curso {{2}} da SESTED estão prontos. Responda esta mensagem para recebê-los.", examples: ["Maria", "Técnico em Enfermagem"] },
  { name: "sested_documentos_pendentes", department: "atendimento", use: "aviso", buttons: ["Enviar agora"],
    purpose: "SESTED: documentos que faltam para concluir a matrícula",
    body: "Matrícula na SESTED: {{1}}, para concluir a sua matrícula ainda falta enviar {{2}}. Responda esta mensagem para enviar.", examples: ["Maria", "o RG e o comprovante de residência"] },
  { name: "sested_matricula_confirmada", department: "atendimento", use: "aviso",
    purpose: "SESTED: a matrícula foi confirmada",
    body: "Matrícula confirmada, {{1}}: o seu curso {{2}} na SESTED está registrado. Em breve você recebe as orientações de acesso.", examples: ["Maria", "Técnico em Enfermagem"] }
];

// The texts never open with "Olá" when the person is already talking to us: they start with the name and say what continues.
export const TEMPLATE_PACK = (institution: string): TemplateDraft[] => [
  { name: "retomada_atendimento", department: "atendimento", use: "abertura", setting: "atendimento_template_name", buttons: ["Continuar o atendimento", "Agora não"],
    purpose: "Retomar o atendimento de matrícula depois de 24 h sem resposta",
    body: `Atendimento de matrícula da ${institution}: {{1}}, aqui é {{2}}. O seu atendimento está em andamento e aguarda a sua resposta para continuar.`, examples: ["Maria", "Ana"] },
  { name: "solicitacao_em_aberto", department: "atendimento", use: "aviso",
    purpose: "Quem pediu informações e parou de responder",
    body: "Sobre a sua solicitação, {{1}}: as informações do curso {{2}} estão registradas e seguem em aberto, aguardando a sua resposta para serem concluídas.", examples: ["Maria", "Pedagogia"] },
  { name: "proposta_pronta", department: "atendimento", use: "aviso", buttons: ["Quero ver a proposta"],
    purpose: "A simulação de valores que a pessoa pediu foi concluída",
    body: "Simulação concluída, {{1}}: a simulação de valores que você solicitou para o curso {{2}} está pronta. Responda esta mensagem para recebê-la.", examples: ["Maria", "Pedagogia"] },
  { name: "documentos_pendentes", department: "atendimento", use: "aviso",
    purpose: "Falta documento para concluir a matrícula",
    body: "Documentos da matrícula, {{1}}: para concluir a sua matrícula no curso {{2}} ainda falta {{3}}. Você pode enviar por aqui mesmo.", examples: ["Maria", "Pedagogia", "foto do RG"] },
  { name: "taxa_matricula_vencimento", department: "financeiro", use: "aviso",
    purpose: "Taxa de matrícula perto do vencimento",
    body: "Taxa de matrícula, {{1}}: a taxa do curso {{2}} vence em {{3}}. Se já pagou, desconsidere. Para receber o Pix ou o boleto de novo, responda aqui.", examples: ["Maria", "Pedagogia", "25/11/2026"] },
  // vencimento_mensalidade, retomada_tutoria and retomada_relacionamento were approved but moved to Marketing by the Meta (each send
  // costs more): rewritten as pure notices of something already open, with new names (see SUPERSEDED for the settings that used them)
  { name: "vencimento_mensalidade_aviso", department: "financeiro", use: "aviso",
    purpose: "Boleto da mensalidade perto do vencimento",
    body: "Mensalidade, {{1}}: o boleto da mensalidade do curso {{2}} vence em {{3}}. Se o pagamento já foi feito, desconsidere esta mensagem.", examples: ["Maria", "Pedagogia", "10/12/2026"] },
  // the first version (matricula_confirmada_tutoria) asked the student to write to the number: the Meta read it as an invitation and
  // refused it as Utility (INCORRECT_CATEGORY). A refused name cannot be used again, so this one has a new name and is a plain notice.
  { name: "matricula_confirmada_aviso", department: "tutoria", use: "aviso", setting: "boas_vindas_template_name",
    purpose: "Matrícula confirmada: quem é o tutor e o número da tutoria",
    body: `Matrícula confirmada, {{1}}: a sua matrícula no curso {{2}} foi registrada. O acompanhamento é feito por {{3}}, da tutoria da ${institution}, pelo número {{4}}, que também cuida da sua ambientação.`, examples: ["Maria", "Pedagogia", "Ana Paula", "+55 (69) 99325-8103"] },
  { name: "retomada_tutoria_aviso", department: "tutoria", use: "abertura", setting: "tutoria_template_name", buttons: ["Continuar", "Agora não"],
    purpose: "A tutoria retomar o contato com o aluno depois de 24 h",
    body: `Tutoria da ${institution}: {{1}}, aqui é {{2}}. O acompanhamento do seu curso está em andamento e aguarda a sua resposta para continuar.`, examples: ["Maria", "Paula"] },
  { name: "ambientacao_agendada", department: "tutoria", use: "aviso",
    purpose: "Lembrete da ambientação marcada",
    body: "Ambientação agendada, {{1}}: a sua ambientação com a tutoria está marcada para {{2}}. Se precisar trocar o horário, responda esta mensagem.", examples: ["Maria", "21/11 às 14h"] },
  { name: "retomada_relacionamento_aviso", department: "relacionamento", use: "abertura", setting: "relacionamento_template_name", buttons: ["Continuar o atendimento", "Agora não"],
    purpose: "Retenção: retomar o contato com o aluno depois de 24 h",
    body: `Relacionamento com o aluno da ${institution}: {{1}}, aqui é {{2}}. O atendimento sobre a sua matrícula está em andamento e aguarda a sua resposta para continuar.`, examples: ["Maria", "Carla"] },
  { name: "prazo_rematricula", department: "relacionamento", use: "aviso", setting: "rematricula_template_name", buttons: ["Quero ajuda"],
    purpose: "Prazo da rematrícula do aluno ativo",
    body: "Rematrícula, {{1}}: a rematrícula do seu curso {{2}} vai até {{3}}. Se precisar de ajuda para concluir, responda esta mensagem.", examples: ["Maria", "Pedagogia", "15/01/2027"] },
  { name: "regularizar_matricula", department: "relacionamento", use: "aviso",
    purpose: "Aluno cancelado ou trancado: a situação da matrícula",
    body: "Situação da matrícula, {{1}}: a sua matrícula no curso {{2}} consta como {{3}} no nosso sistema. Em caso de dúvida sobre a sua situação acadêmica, responda esta mensagem.", examples: ["Maria", "Pedagogia", "trancada"] },
  { name: "analise_historico_concluida", department: "atendimento", use: "aviso", buttons: ["Quero o resultado"],
    purpose: "A análise do histórico (aproveitamento de disciplinas) que a pessoa pediu foi concluída",
    body: "Análise do histórico, {{1}}: a análise do seu histórico escolar para o curso {{2}} foi concluída. Responda esta mensagem para receber o resultado.", examples: ["Maria", "Pedagogia"] },
  { name: "documento_recebido", department: "atendimento", use: "aviso",
    purpose: "Confirmar que um documento da matrícula chegou",
    body: "Documento recebido, {{1}}: recebemos o documento {{2}} da sua matrícula no curso {{3}}. Se faltar algo, avisaremos por aqui.", examples: ["Maria", "RG", "Pedagogia"] },
  { name: "pagamento_confirmado", department: "financeiro", use: "aviso",
    purpose: "Pagamento da taxa ou da mensalidade confirmado",
    body: "Pagamento confirmado, {{1}}: o pagamento de {{2}} referente ao curso {{3}} foi confirmado. Guarde esta mensagem como comprovante do recebimento.", examples: ["Maria", "taxa de matrícula", "Pedagogia"] },
  // the first version (acesso_portal_liberado) carried the RGM and the e-mail of access: the Meta read it as login data and refused
  // it as Utility (INCORRECT_CATEGORY). The access data goes in the conversation; the template only says it was released.
  { name: "acesso_portal_aviso", department: "tutoria", use: "aviso",
    purpose: "O acesso do aluno ao portal foi liberado",
    body: "Acesso ao portal, {{1}}: o seu acesso ao portal do aluno do curso {{2}} foi liberado. As orientações do primeiro acesso seguem nesta conversa.", examples: ["Maria", "Pedagogia"] },
  { name: "inicio_das_aulas", department: "tutoria", use: "aviso",
    purpose: "Data de início das aulas do curso do aluno",
    body: "Início das aulas, {{1}}: as aulas do curso {{2}} começam em {{3}}. O acesso às disciplinas é pelo portal do aluno.", examples: ["Maria", "Pedagogia", "02/02/2027"] },
  // the two notices of the month of the tutoring (Avisos da tutoria): one summary of the activities and one reminder in the week of
  // the test, instead of one message per activity, so each student costs two Utility messages a month
  { name: "aviso_atividades_mes", department: "tutoria", use: "aviso",
    purpose: "Resumo do mês: as atividades do curso e o prazo de entrega",
    body: "Atividades do mês, {{1}}: as atividades do curso {{2}} estão disponíveis no portal do aluno, com entrega até {{3}}. Orientação da tutoria: {{4}}. Os detalhes de cada atividade estão no portal.", examples: ["Maria", "Pedagogia", "20/12/2026", "faça primeiro o fórum da disciplina"] },
  { name: "lembrete_prova", department: "tutoria", use: "aviso",
    purpose: "Lembrete na semana da prova",
    body: "Lembrete de prova, {{1}}: a prova de {{2}} do curso {{3}} está marcada para {{4}}. As orientações estão no portal do aluno.", examples: ["Maria", "Didática", "Pedagogia", "12/12/2026"] },
];

// department and use of the templates created on the screen (the pack ones carry their own)
const INFO_KEY = "meta_templates_info";
export const templatesInfo = async (): Promise<Record<string, { department?: TemplateDepartment; use?: TemplateUse; purpose?: string }>> => {
  const { getSetting } = await import("../../helpers/AppSettings");
  try { const v = JSON.parse(String(await getSetting(INFO_KEY, "{}")) || "{}"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; }
};
const rememberInfo = async (name: string, info: { department?: TemplateDepartment; use?: TemplateUse; purpose?: string }): Promise<void> => {
  const { setSetting } = await import("../../helpers/AppSettings");
  const all = await templatesInfo();
  all[name] = info;
  await setSetting(INFO_KEY, JSON.stringify(all));
};

const cloudConnection = async (whatsappId?: number | null): Promise<Whatsapp> => {
  const w = whatsappId ? await Whatsapp.findByPk(whatsappId) : await Whatsapp.findOne({ where: { channel: "whatsapp_cloud" }, order: [["id", "ASC"]] });
  if (!w || w.channel !== "whatsapp_cloud") throw new AppError("ERR_TEMPLATES_UNSUPPORTED", 400);
  return w;
};

const accountOf = async (w: Whatsapp): Promise<{ waba: string; token: string }> => {
  const { accessToken, wabaId } = getConfig(w);
  if (!accessToken) throw new AppError("ERR_TEMPLATES_UNSUPPORTED", 400);
  const wabas = await wabaOf(accessToken, wabaId).catch(() => [] as string[]);
  if (!wabas.length) throw new AppError("ERR_TEMPLATES_NO_WABA", 400);
  return { waba: wabas[0], token: accessToken };
};

export interface TemplateStatus { name: string; language: string; category: string; status: string; reason: string | null; body: string; buttons: string[] }
export const allTemplates = async (whatsappId?: number | null): Promise<TemplateStatus[]> => {
  const { waba, token } = await accountOf(await cloudConnection(whatsappId));
  let data: any;
  try {
    ({ data } = await axios.get(`${GRAPH}/${waba}/message_templates`, { params: { fields: "name,language,category,status,rejected_reason,components", limit: 200, access_token: token }, timeout: 20000 }));
  } catch (err: any) {
    // the Meta refused (token expired or without permission, account changed): a clear message on the screen, never a blank error 500
    const status = err?.response?.status;
    throw new AppError(status === 400 || status === 401 || status === 403 ? "ERR_META_TEMPLATES_REFUSED" : "ERR_META_TEMPLATES_UNAVAILABLE", 502);
  }
  await rememberCategories(data?.data || []);
  return (data?.data || []).map((t: any) => ({
    name: t.name, language: t.language, category: t.category, status: t.status,
    reason: t.rejected_reason && t.rejected_reason !== "NONE" ? t.rejected_reason : null,
    body: String(((t.components || []).find((c: any) => c.type === "BODY") || {}).text || ""),
    buttons: (((t.components || []).find((c: any) => c.type === "BUTTONS") || {}).buttons || []).map((b: any) => String(b.text || "")).filter(Boolean)
  })).sort((a: TemplateStatus, b: TemplateStatus) => a.name.localeCompare(b.name));
};

export const variableAtEdge = (body: string): boolean => {
  const text = String(body || "").trim();
  return /^[\s\p{P}]*\{\{\d+\}\}/u.test(text) || /\{\{\d+\}\}[\s\p{P}]*$/u.test(text);
};

export const cleanDraft = (d: Partial<TemplateDraft>): TemplateDraft => {
  const name = String(d.name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9_]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "").slice(0, 60);
  const body = String(d.body || "").trim().slice(0, 1024);
  if (!name || !body) throw new AppError("ERR_TEMPLATE_NAME_BODY", 400);
  const n = paramsIn(body);
  const examples = (Array.isArray(d.examples) ? d.examples : []).map(e => String(e || "").trim()).slice(0, n);
  if (examples.length < n || examples.some(e => !e)) throw new AppError("ERR_TEMPLATE_EXAMPLES", 400);
  // the Meta refuses a text that starts or ends with a variable ({{1}}, ...), punctuation around it included: said here, before sending
  if (variableAtEdge(body)) throw new AppError("ERR_TEMPLATE_VARIABLE_EDGE", 400);
  const department = d.department && (DEPARTMENTS as any)[d.department] ? d.department : undefined;
  const use: TemplateUse | undefined = d.use && ["abertura", "aviso", "campanha"].includes(d.use) ? d.use : undefined;
  // quick-reply buttons of the template (up to 3, 25 letters each, as the Meta allows)
  const buttons = (Array.isArray(d.buttons) ? d.buttons : []).map(b => String(b || "").trim().slice(0, 25)).filter(Boolean).slice(0, 3);
  const header = d.header === "DOCUMENT" ? "DOCUMENT" : null;
  const footer = String(d.footer || "").replace(/\s+/g, " ").trim().slice(0, 60) || null;
  // a template of the slips (3C): only with the text the owner approved, typed as it is (the body must be that text)
  const billet = !!d.billet || header === "DOCUMENT";
  const approvedText = String(d.approvedText || "").trim().slice(0, 2000) || null;
  if (billet) {
    if (!approvedText) throw new AppError("ERR_TEMPLATE_APPROVED_TEXT", 400);
    if (approvedText.replace(/\s+/g, " ") !== body.replace(/\s+/g, " ")) throw new AppError("ERR_TEMPLATE_APPROVED_TEXT_DIFFERS", 400);
    if (!String(d.approvedBy || "").trim() || !/^\d{4}-\d{2}-\d{2}$/.test(String(d.approvedAt || ""))) throw new AppError("ERR_TEMPLATE_APPROVED_BY", 400);
  }
  return {
    name, body, examples, purpose: String(d.purpose || "").slice(0, 120), department, use, buttons, setting: d.setting, header, footer,
    billet, approvedText, approvedBy: billet ? String(d.approvedBy).trim().slice(0, 120) : null, approvedAt: billet ? String(d.approvedAt) : null
  };
};

// ESP-021, 3C: every template the CRM creates or removes on the Meta is recorded (who, when, the name, the category asked, the hash of the
// body and, for the slips, the text the owner approved). No data of any student goes here.
const recordSubmission = async (row: Record<string, unknown>): Promise<void> => {
  const { default: TemplateSubmission } = await import("../../models/TemplateSubmission");
  await TemplateSubmission.create(row as any).catch(() => undefined);
};
const bodyHash = (body: string): string => createHash("sha256").update(String(body || "").trim()).digest("hex");

// a DOCUMENT header needs an example file on the Meta (Resumable Upload API of the app): a FICTITIOUS slip, never one of a student
export const SAMPLE_BILLET_PDF = simplePdf(["BOLETO DE EXEMPLO - FICTICIO - NAO PAGAR"], { fontSize: 18 });
export const exampleHandle = async (w: Whatsapp, token: string): Promise<string> => {
  const { appId } = getConfig(w);
  let app = String(appId || "").trim();
  if (!app) {
    const { data } = await axios.get(`${GRAPH}/debug_token`, { params: { input_token: token, access_token: token }, timeout: 15000 });
    app = String(data?.data?.app_id || "");
  }
  if (!app) throw new AppError("ERR_TEMPLATE_NO_APP", 400);
  const session = await axios.post(`${GRAPH}/${app}/uploads`, null, { params: { file_name: "boleto-exemplo.pdf", file_length: SAMPLE_BILLET_PDF.length, file_type: "application/pdf", access_token: token }, timeout: 20000 });
  const up = await axios.post(`${GRAPH}/${session.data.id}`, SAMPLE_BILLET_PDF, { headers: { Authorization: `OAuth ${token}`, file_offset: "0", "Content-Type": "application/pdf" }, timeout: 30000, maxBodyLength: Infinity });
  if (!up.data?.h) throw new AppError("ERR_TEMPLATE_NO_APP", 400);
  return String(up.data.h);
};

// one template, always Utility and never moved to another category by the Meta
export const createTemplate = async (draft: Partial<TemplateDraft>, whatsappId?: number | null, userId: number | null = null): Promise<{ name: string; id: string | null; status: string }> => {
  const d = cleanDraft(draft);
  const w = await cloudConnection(whatsappId);
  const { waba, token } = await accountOf(w);
  const body: any = { type: "BODY", text: d.body };
  if (d.examples.length) body.example = { body_text: [d.examples] };
  const components: any[] = [];
  try {
    if (d.header === "DOCUMENT") components.push({ type: "HEADER", format: "DOCUMENT", example: { header_handle: [await exampleHandle(w, token)] } });
  } catch (err: any) {
    if (err instanceof AppError) throw err;
    const e = err?.response?.data?.error;
    throw new AppError(`A Meta recusou o PDF de exemplo do modelo ${d.name}: ${e?.error_user_msg || e?.message || err.message}`, 400);
  }
  components.push(body);
  if (d.footer) components.push({ type: "FOOTER", text: d.footer });
  if (d.buttons && d.buttons.length) components.push({ type: "BUTTONS", buttons: d.buttons.map(text => ({ type: "QUICK_REPLY", text })) });
  const record = { action: "create", name: d.name, category: "UTILITY", headerFormat: d.header || null, bodyHash: bodyHash(d.body), approvedText: d.approvedText || null, approvedBy: d.approvedBy || null, approvedAt: d.approvedAt || null, whatsappId: w.id, userId };
  try {
    const { data } = await axios.post(`${GRAPH}/${waba}/message_templates`, {
      name: d.name, language: "pt_BR", category: "UTILITY", allow_category_change: false, components
    }, { params: { access_token: token }, timeout: 20000 });
    if (d.department || d.use || d.purpose) await rememberInfo(d.name, { department: d.department, use: d.use, purpose: d.purpose }).catch(() => undefined);
    await recordSubmission({ ...record, result: String(data?.status || "PENDING") });
    notifyTemplates();
    return { name: d.name, id: data?.id || null, status: String(data?.status || "PENDING") };
  } catch (err: any) {
    const e = err?.response?.data?.error;
    const msg = `A Meta recusou o modelo ${d.name}: ${e?.error_user_msg || e?.message || err.message}`;
    await recordSubmission({ ...record, result: msg.slice(0, 200) });
    throw new AppError(msg, 400);
  }
};

// the recommended pack: creates the ones that do not exist yet and points the settings (opening of each team, welcome) to them
// the SESTED templates go with the pack only where the SESTED university exists (it sells on the official number of the commercial team);
// the button of its opening template ("Continuar na SESTED") starts the SESTED bot, by the keyword
export const hasSested = async (): Promise<boolean> => {
  const { default: Institution } = await import("../../models/Institution");
  const rows = await Institution.findAll({ where: { active: true } as any, attributes: ["name", "shortName"] });
  return rows.some(r => /sested|sistema de ensino superior tecnol/i.test(`${r.name} ${(r as any).shortName || ""}`));
};
export const fullPack = async (institution: string): Promise<TemplateDraft[]> => [...TEMPLATE_PACK(institution), ...((await hasSested()) ? SESTED_PACK : [])];

export const sendTemplatePack = async (institution: string, whatsappId?: number | null, userId: number | null = null): Promise<Array<{ name: string; result: string }>> => {
  const existing = new Set((await allTemplates(whatsappId)).map(t => t.name));
  const pack = await fullPack(institution);
  const out: Array<{ name: string; result: string }> = pack.map(t => ({ name: t.name, result: existing.has(t.name) ? "já existe" : "" }));
  // a few at a time (one by one, 17 templates of up to 20 s each kept the screen loading for minutes)
  const queue = pack.map((t, i) => ({ t, i })).filter(({ t }) => !existing.has(t.name));
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      try {
        // eslint-disable-next-line no-await-in-loop
        out[next.i].result = `enviado (${(await createTemplate(next.t, whatsappId, userId)).status})`;
      } catch (err) {
        out[next.i].result = (err as Error).message;
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return out;
};

// once the Meta approves a template of the pack, it takes its place in the setting that uses it (opening of the department, welcome),
// unless the administration already chose another one; a template under review is never used (the Meta would refuse the send)
// earlier versions of the pack that a newer one replaces: a setting still pointing to the old one moves to the new one once it is approved
export const SUPERSEDED: Record<string, string> = {
  retomada_tutoria: "retomada_tutoria_aviso",
  retomada_relacionamento: "retomada_relacionamento_aviso",
  vencimento_mensalidade: "vencimento_mensalidade_aviso",
  matricula_confirmada_tutoria: "matricula_confirmada_aviso",
};

export const linkApproved = async (institution: string, templates: TemplateStatus[]): Promise<string[]> => {
  const { getSetting, setSetting } = await import("../../helpers/AppSettings");
  const approved = new Set(templates.filter(t => t.status === "APPROVED").map(t => t.name));
  const linked: string[] = [];
  for (const t of TEMPLATE_PACK(institution)) {
    // eslint-disable-next-line no-await-in-loop
    // eslint-disable-next-line no-await-in-loop
    const current = t.setting ? String(await getSetting(t.setting, "")).trim() : "";
    if (t.setting && approved.has(t.name) && (!current || SUPERSEDED[current] === t.name)) {
      // eslint-disable-next-line no-await-in-loop
      await setSetting(t.setting, t.name);
      linked.push(t.name);
    }
  }
  return linked;
};

// the screen of the templates follows the changes live (created, removed, approved or refused by the Meta)
export const notifyTemplates = (): void => {
  import("../../libs/socket").then(({ getIO }) => getIO().emit("metaTemplates", { action: "update" })).catch(() => undefined);
};

// removes a template of the account (the ones of the old pack, or one made by mistake); a template of the pack is refused
export const deleteTemplate = async (name: string, whatsappId?: number | null, userId: number | null = null): Promise<void> => {
  const { institutionName } = await import("../../helpers/Institution");
  const clean = String(name || "").replace(/[^a-z0-9_]/g, "");
  if (!clean) throw new AppError("ERR_TEMPLATE_NAME_BODY", 400);
  if ([...TEMPLATE_PACK(institutionName()), ...SESTED_PACK].some(t => t.name === clean)) throw new AppError("ERR_TEMPLATE_IN_PACK", 400);
  const { waba, token } = await accountOf(await cloudConnection(whatsappId));
  try {
    await axios.delete(`${GRAPH}/${waba}/message_templates`, { params: { name: clean, access_token: token }, timeout: 20000 });
  } catch (err: any) {
    const e = err?.response?.data?.error;
    const msg = `A Meta não removeu o modelo ${clean}: ${e?.error_user_msg || e?.message || err.message}`;
    await recordSubmission({ action: "delete", name: clean, whatsappId: whatsappId || null, userId, result: msg.slice(0, 200) });
    throw new AppError(msg, 400);
  }
  await recordSubmission({ action: "delete", name: clean, whatsappId: whatsappId || null, userId, result: "removido" });
  // a template of the slips that is removed stops being usable by them (3A): the choice is checked again on the next save
  const { savedBilletTemplates } = await import("../BilletServices/Templates");
  const saved = await savedBilletTemplates();
  const kept = Object.fromEntries(Object.entries(saved).filter(([, t]) => t && t.name !== clean));
  if (Object.keys(kept).length !== Object.keys(saved).length) await (await import("../../helpers/AppSettings")).setSetting("billet_templates", JSON.stringify(kept));
  notifyTemplates();
};
