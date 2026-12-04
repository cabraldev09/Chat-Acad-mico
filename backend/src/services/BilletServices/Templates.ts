import { createHash } from "crypto";

import AppError from "../../errors/AppError";
import { getSetting, setSetting } from "../../helpers/AppSettings";
import TemplateSubmission from "../../models/TemplateSubmission";

// ESP-021, 3A: the templates of the Meta the slips use, one per kind of message, each checked when saved (approved, Utility, the number of
// variables, the header of a document) and tied to a submission the administrator made through the CRM with the text the owner approved
// (3C). Names and variables of MODELOS.md v2 (Comercial): nome, mes, valor, vencimento, polo = {{1}}…{{5}}; the confirmation only polo.
export const BILLET_TEMPLATE_KINDS = {
  mensal: { suggested: "boleto_mensalidade_v1", header: "DOCUMENT", params: 5 },
  lembrete: { suggested: "boleto_vence_hoje_v1", header: "DOCUMENT", params: 5 },
  cobranca: { suggested: "mensalidade_em_aberto_v1", header: "DOCUMENT", params: 5 },
  confirmacao: { suggested: "confirmacao_contato_financeiro_v1", header: null, params: 1 }
} as const;
export type BilletTemplateKind = keyof typeof BILLET_TEMPLATE_KINDS;
export const isBilletKind = (k: string): k is BilletTemplateKind => Object.prototype.hasOwnProperty.call(BILLET_TEMPLATE_KINDS, k);

export const bodyHashOf = (body: string): string => createHash("sha256").update(String(body || "").trim()).digest("hex");

export interface SavedBilletTemplate { name: string; language: string; body: string; version: string; header: string | null; category: string; checkedAt: string }
const KEY = "billet_templates";
export const savedBilletTemplates = async (): Promise<Partial<Record<BilletTemplateKind, SavedBilletTemplate>>> => {
  try { const v = JSON.parse(await getSetting(KEY, "{}") || "{}"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; }
};
export const billetTemplateFor = async (kind: string): Promise<SavedBilletTemplate | null> => (isBilletKind(kind) ? (await savedBilletTemplates())[kind] || null : null);
// the names the scope "billets" may send (Deliver.ts): only the templates saved here
export const billetTemplateNames = async (): Promise<Set<string>> => new Set(Object.values(await savedBilletTemplates()).filter(Boolean).map(t => (t as SavedBilletTemplate).name));

// the templates of the Meta as the CRM reads them (CampaignServices/Templates.approvedTemplates)
export interface MetaTemplate { name: string; language: string; category: string; body: string; params: number; headerFormat: string | null; status?: string }
export interface Submission { name: string; bodyHash: string | null; approvedText: string | null }

// pure: what is wrong with a template chosen for a kind (null = nothing)
export const templateProblem = (kind: BilletTemplateKind, t: MetaTemplate | undefined, submissions: Submission[]): string | null => {
  const spec = BILLET_TEMPLATE_KINDS[kind];
  if (!t) return "o modelo não está aprovado na Meta";
  if (String(t.category).toUpperCase() !== "UTILITY") return `a Meta classificou o modelo como ${String(t.category).toUpperCase() || "desconhecido"}, não Utilidade`;
  if (t.params !== spec.params) return `o modelo tem ${t.params} variável(is); o tipo pede ${spec.params}`;
  const header = t.headerFormat ? String(t.headerFormat).toUpperCase() : null;
  if (spec.header && header !== spec.header) return "o modelo não tem o cabeçalho de documento (PDF)";
  if (!spec.header && header) return "o modelo de confirmação não leva cabeçalho";
  const hash = bodyHashOf(t.body);
  const mine = submissions.filter(s => s.name === t.name && s.bodyHash === hash);
  if (!mine.length) return "o texto na Meta não é o de uma submissão feita pelo administrador no CRM";
  if (!mine.some(s => String(s.approvedText || "").trim())) return "a submissão não tem o texto aprovado pelo dono";
  return null;
};

// "Salvar modelos dos boletos": every kind chosen is checked on the Meta now; any problem refuses the whole save with the reason of each
export const saveBilletTemplates = async (choice: Record<string, unknown>, whatsappId: number | null): Promise<Partial<Record<BilletTemplateKind, SavedBilletTemplate>>> => {
  const wanted = Object.entries(choice || {}).filter(([k, v]) => isBilletKind(k) && String(v || "").trim()) as Array<[BilletTemplateKind, string]>;
  const { approvedTemplates } = await import("../CampaignServices/Templates");
  const { default: Whatsapp } = await import("../../models/Whatsapp");
  const w = whatsappId ? await Whatsapp.findByPk(whatsappId, { attributes: ["id", "channel"] }) : await Whatsapp.findOne({ where: { channel: "whatsapp_cloud" }, attributes: ["id"], order: [["id", "ASC"]] });
  if (!w && wanted.length) throw new AppError("ERR_TEMPLATES_UNSUPPORTED", 400);
  const approved = wanted.length ? ((await approvedTemplates(w!.id)) as unknown as MetaTemplate[]) : [];
  const submissions = (await TemplateSubmission.findAll({ where: { action: "create" } as any, attributes: ["name", "bodyHash", "approvedText"] })).map(s => ({ name: s.name, bodyHash: s.bodyHash, approvedText: s.approvedText }));
  const problems: string[] = [];
  const out: Partial<Record<BilletTemplateKind, SavedBilletTemplate>> = {};
  const now = new Date().toISOString();
  for (const [kind, raw] of wanted) {
    const name = String(raw).trim();
    const t = approved.find(x => x.name === name);
    const problem = templateProblem(kind, t, submissions);
    if (problem) { problems.push(`${kind} (${name}): ${problem}`); continue; }
    out[kind] = { name, language: t!.language || "pt_BR", body: t!.body, version: bodyHashOf(t!.body), header: t!.headerFormat || null, category: "UTILITY", checkedAt: now };
  }
  if (problems.length) throw new AppError("ERR_BILLET_TEMPLATES", 400, { detail: problems.join(" · ") });
  await setSetting(KEY, JSON.stringify(out));
  return out;
};

// ---- the variables (O-04): checked before every send; anything out of the pattern refuses the send ("variável inválida")
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const firstNameOf = (name: string): string => String(name || "").trim().split(/\s+/)[0] || "";
export const monthLabel = (m: string): string => {
  const [y, mm] = String(m).split("-").map(Number);
  return MONTHS[mm - 1] ? `${MONTHS[mm - 1]}/${y}` : "";
};
export const brlText = (cents: number): string => `R$ ${(Number(cents || 0) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const brDate = (iso: string): string => (/^\d{4}-\d{2}-\d{2}$/.test(String(iso)) ? String(iso).split("-").reverse().join("/") : "");

export const fillBilletVariables = (v: { name: string; month: string; amountCents: number; dueDate: string; polo: string }): { params: string[] } => ({
  params: [firstNameOf(v.name), monthLabel(v.month), brlText(v.amountCents), brDate(v.dueDate), String(v.polo || "").trim()]
});

export const variablesProblem = (params: string[], polos: string[]): string | null => {
  const [nome, mes, valor, venc, polo] = params;
  if (params.some(p => /[\r\n\t]/.test(String(p)))) return "variável com quebra de linha";
  if (params.some(p => /\d{8,}/.test(String(p).replace(/[.\-/\s]/g, "")) && !/^R\$/.test(String(p)) && !/^\d{2}\/\d{2}\/\d{4}$/.test(String(p)))) return "variável com 8 ou mais dígitos seguidos";
  if (!nome || nome.length > 40 || /\d/.test(nome)) return "nome inválido";
  if (!/^[a-zç]+\/\d{4}$/.test(mes || "")) return "mês inválido";
  if (!/^R\$ \d{1,3}(\.\d{3})*,\d{2}$/.test(valor || "")) return "valor inválido";
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(venc || "")) return "vencimento inválido";
  if (!polo || !polos.includes(polo)) return "polo fora da lista de polos";
  return null;
};

// the name of the PDF on the WhatsApp and in the e-mail: no name, no RGM, no CPF
export const billetFileName = (month: string): string => `boleto-${monthLabel(month).replace("/", "-").normalize("NFD").replace(/[̀-ͯ]/g, "") || "mes"}.pdf`;

// ---- 3C: a draft for each template of the slips (MODELOS.md v2, Comercial): only a starting point on the screen. The CRM submits a
// template of the slips only with the text the owner approved typed in the submission (approvedText).
export const BILLET_TEMPLATE_DRAFTS: Record<BilletTemplateKind, { body: string; examples: string[]; footer: string | null }> = {
  mensal: { body: "Mensalidade do curso, {{1}}: o boleto de {{2}}, no valor de {{3}}, com vencimento em {{4}}, está neste documento. Se o pagamento já foi feito, desconsidere esta mensagem. Polo {{5}}.", examples: ["Ana", "janeiro/2027", "R$ 199,00", "10/01/2027", "Centro"], footer: "Confira o beneficiário no app do banco antes de pagar." },
  lembrete: { body: "Mensalidade do curso, {{1}}: o boleto de {{2}}, no valor de {{3}}, vence hoje, {{4}}. O documento segue novamente para facilitar. Se o pagamento já foi feito, desconsidere esta mensagem, pois a compensação pode levar alguns dias úteis. Polo {{5}}.", examples: ["Ana", "janeiro/2027", "R$ 199,00", "10/01/2027", "Centro"], footer: "Confira o beneficiário no app do banco antes de pagar." },
  cobranca: { body: "Mensalidade do curso, {{1}}: consta em aberto a mensalidade de {{2}}, no valor de {{3}}, com vencimento em {{4}}. O boleto para regularização está neste documento. Se o pagamento já foi feito, desconsidere esta mensagem. Polo {{5}}.", examples: ["Ana", "dezembro/2026", "R$ 199,00", "10/12/2026", "Centro"], footer: "Confira o beneficiário no app do banco antes de pagar." },
  confirmacao: { body: "Cadastro financeiro do polo {{1}}: este número está registrado para receber os boletos de mensalidade de um aluno do polo. Se o número é seu e você é aluno(a), responda SIM. Se não for, responda NÃO e ele será retirado do cadastro.", examples: ["Centro"], footer: null }
};
