import AppError from "../../errors/AppError";
import { getSetting, setSetting } from "../../helpers/AppSettings";
import type { MailBody } from "../MailServices/Templates";

// ESP-018, decision of the owner: an invoice 15 days late is told to the owner AND to the client, by e-mail. The e-mail to the client is OFF
// unless RESELLER_LATE_MAIL_CLIENT=on, and its text is a template the owner edits in Clientes da revenda > Cobrança (the final text is
// approved by the owner before turning it on). The owner's e-mail goes to RESELLER_OWNER_EMAILS whenever the billing is on.
export const clientLateMailOn = (): boolean => process.env.RESELLER_LATE_MAIL_CLIENT === "on";
export const ownerEmails = (): string[] =>
  String(process.env.RESELLER_OWNER_EMAILS || "").split(",").map(e => e.trim().toLowerCase()).filter(Boolean);

// the draft approved by the coordination (the owner approves the final text before turning it on)
export const LATE_MAIL_DEFAULT = {
  assunto: "Mensalidade em aberto - {{empresa}}",
  corpo:
    "Olá, {{responsavel}}. A mensalidade de {{mes}} do sistema da {{empresa}}, no valor de {{valor}}, venceu em {{vencimento}} e ainda consta em aberto. " +
    "Para evitar a suspensão do acesso após 30 dias de atraso, pague pelo link: {{link}}. Se já pagou, desconsidere esta mensagem. Dúvidas: {{suporte}}.",
  suporte: ""
};
export const LATE_MAIL_FIELDS = ["empresa", "responsavel", "mes", "valor", "vencimento", "link", "suporte"];
const KEYS = { assunto: "reseller_late_mail_subject", corpo: "reseller_late_mail_body", suporte: "reseller_late_mail_support" };

export interface LateTemplate { assunto: string; corpo: string; suporte: string }
export const readLateTemplate = async (): Promise<LateTemplate> => ({
  assunto: await getSetting(KEYS.assunto, LATE_MAIL_DEFAULT.assunto),
  corpo: await getSetting(KEYS.corpo, LATE_MAIL_DEFAULT.corpo),
  suporte: await getSetting(KEYS.suporte, LATE_MAIL_DEFAULT.suporte)
});

// only the known {{fields}}; a typo would reach the client as "{{vencimneto}}"
export const saveLateTemplate = async (b: any): Promise<LateTemplate> => {
  const t = { assunto: String(b?.assunto ?? "").trim(), corpo: String(b?.corpo ?? "").trim(), suporte: String(b?.suporte ?? "").trim() };
  if (!t.assunto || t.assunto.length > 150 || /[\r\n]/.test(t.assunto) || !t.corpo || t.corpo.length > 3000 || t.suporte.length > 160) {
    throw new AppError("ERR_RESELLER_LATE_TEMPLATE", 400);
  }
  const unknown = [...`${t.assunto} ${t.corpo}`.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)].map(m => m[1]).filter(f => !LATE_MAIL_FIELDS.includes(f));
  if (unknown.length) throw new AppError("ERR_RESELLER_LATE_TEMPLATE", 400, { campos: unknown });
  await setSetting(KEYS.assunto, t.assunto);
  await setSetting(KEYS.corpo, t.corpo);
  await setSetting(KEYS.suporte, t.suporte);
  return t;
};

export const fill = (tpl: string, vars: Record<string, string>): string =>
  tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => (k in vars ? vars[k] : m));

const brl = (n: number): string => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const ddmmyyyy = (d: string | null): string => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.split("-").reverse().join("/") : "");

export interface LateFacts { slug: string; mes: string; total: number; dueDate: string | null; billetLink: string | null }
export interface LatePayer { pagadorNome?: string | null; responsavelNome?: string | null }
export const lateVars = (inv: LateFacts, payer: LatePayer | null, suporte: string): Record<string, string> => {
  const empresa = String(payer?.pagadorNome || "").trim() || inv.slug;
  return {
    empresa,
    responsavel: String(payer?.responsavelNome || "").trim() || empresa,
    mes: /^\d{4}-\d{2}$/.test(inv.mes) ? `${inv.mes.slice(5)}/${inv.mes.slice(0, 4)}` : inv.mes,
    valor: brl(Number(inv.total)),
    vencimento: ddmmyyyy(inv.dueDate),
    link: String(inv.billetLink || "").trim(),
    suporte: suporte || ""
  };
};

const esc = (s: string): string => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
// the client's e-mail is the reseller's text only, no brand of the operation (each paragraph of the template is a paragraph; links clickable)
export const clientLateMail = (t: LateTemplate, vars: Record<string, string>): MailBody => {
  const subject = fill(t.assunto, vars).replace(/[\r\n]+/g, " ").trim();
  const text = fill(t.corpo, vars);
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(subject)}</title></head><body style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#17202b">${text
    .split(/\n{2,}/)
    .map(p => `<p>${esc(p).replace(/\n/g, "<br>").replace(/(https?:\/\/[^\s<]*[^\s<.,;:!?)])/g, '<a href="$1">$1</a>')}</p>`)
    .join("")}</body></html>`;
  return { subject, text, html };
};

// the owner's e-mail: which client, how late, how much, and whether the client was told
export const ownerLateMail = (inv: LateFacts, late: number, client: "enviado" | "desligado" | "sem e-mail"): MailBody => {
  const subject = `Fatura de ${inv.slug} (${inv.mes}) atrasada ${late} dias`;
  const told = client === "enviado" ? "O cliente recebeu o aviso por e-mail." : client === "desligado"
    ? "O aviso ao cliente está desligado (RESELLER_LATE_MAIL_CLIENT)." : "O cliente não tem e-mail de cobrança cadastrado: o aviso a ele não saiu.";
  const lines = [
    `A fatura de ${inv.slug} referente a ${inv.mes}, de ${brl(Number(inv.total))}, venceu em ${ddmmyyyy(inv.dueDate)} e está em aberto há ${late} dias.`,
    told,
    "Com 30 dias de atraso, o painel pede a sua confirmação para suspender o ambiente. Nada é suspenso sem ela.",
    "Confira em Configurações > Clientes da revenda > Cobrança."
  ];
  return { subject, text: lines.join("\n\n"), html: `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"></head><body style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#17202b">${lines.map(l => `<p>${esc(l)}</p>`).join("")}</body></html>` };
};
