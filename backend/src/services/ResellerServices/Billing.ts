import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import ResellerBilling from "../../models/ResellerBilling";
import ResellerInvoice from "../../models/ResellerInvoice";
import User from "../../models/User";
import * as Efi from "../PaymentServices/EfiClient";
import * as Billet from "../PaymentServices/EfiBilletClient";
import { logger } from "../../utils/logger";
import { PanelEntry, probe, readEntries, tenantBase, writeRequest } from "./Panel";
import { Statement, monthBounds } from "./Statement";
import { clientLateMail, clientLateMailOn, lateVars, ownerEmails, ownerLateMail, readLateTemplate } from "./LateMail";

// ESP-018 — THE MONTHLY INVOICE OF EACH CLIENT OF THE RESELLER (installation of the reseller only).
// total = monthly fee (price per polo × max(polos, minimum)) + platform fees "a faturar" of the month − credits (refunds) of the month, charged as a
// boleto with Pix in the reseller's OWN Efí account (the operation's settings), with the client (a company) as the payer.
// OFF unless RESELLER_BILLING=on: nothing is charged by default. Late: 15 days → notice to the reseller (bell and e-mail) and, only with
// RESELLER_LATE_MAIL_CLIENT=on, an e-mail to the client with the owner's template (LateMail.ts); 30 days → the panel asks the reseller
// to confirm the suspension (never automatic); paid → a client suspended for it is reactivated.
export const billingOn = (): boolean => process.env.RESELLER_BILLING === "on" && !!process.env.RESELLER_PANEL_DIR;
const money = (n: unknown): number => Math.round(Number(n || 0) * 100) / 100;
const digits = (v: unknown): string => String(v ?? "").replace(/\D/g, "");

export const monthlyFee = (billing: { valorPorPolo: number; minimoPolos: number } | null, polos: number): number =>
  billing ? money(Number(billing.valorPorPolo) * Math.max(Number(polos) || 0, Number(billing.minimoPolos) || 0)) : 0;

export const invoiceTotal = (mensalidade: number, aFaturar: number, creditos: number): number => Math.max(0, money(mensalidade + aFaturar - creditos));

// the due date of the invoice of month M: the due day of the client in the month after (clamped to the month's last day)
export const dueDateOf = (mes: string, day: number): string => {
  const { to } = monthBounds(mes);
  const last = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth() + 1, 0)).getUTCDate();
  const d = Math.min(Math.max(1, Math.round(day) || 10), last);
  return `${to.getUTCFullYear()}-${String(to.getUTCMonth() + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};
export const previousMonth = (now = new Date()): string => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
export const daysLate = (dueDate: string | null, now = new Date()): number =>
  dueDate ? Math.floor((now.getTime() - new Date(`${dueDate}T23:59:59Z`).getTime()) / 86400000) : 0;

// ---- the billing settings of a client
export const PLANS = ["basico", "completo"];
export const saveBilling = async (slug: string, b: any): Promise<ResellerBilling> => {
  const valorPorPolo = money(b.valorPorPolo);
  const minimoPolos = Math.round(Number(b.minimoPolos));
  const diaVencimento = Math.round(Number(b.diaVencimento));
  const doc = digits(b.pagadorDocumento);
  if (!(valorPorPolo >= 0 && valorPorPolo <= 100000)) throw new AppError("ERR_RESELLER_PRICE", 400);
  if (!(minimoPolos >= 0 && minimoPolos <= 1000)) throw new AppError("ERR_RESELLER_PRICE", 400);
  if (!(diaVencimento >= 1 && diaVencimento <= 28)) throw new AppError("ERR_RESELLER_DUE_DAY", 400);
  if (doc && ![11, 14].includes(doc.length)) throw new AppError("ERR_RESELLER_PAYER", 400);
  if (b.plano !== undefined && b.plano !== null && b.plano !== "" && !PLANS.includes(String(b.plano))) throw new AppError("ERR_RESELLER_PLAN", 400);
  const values = {
    slug, plano: b.plano || null, valorPorPolo, minimoPolos, diaVencimento,
    pagadorNome: String(b.pagadorNome || "").trim().slice(0, 160) || null,
    pagadorDocumento: doc || null,
    pagadorEmail: String(b.pagadorEmail || "").trim().slice(0, 160) || null,
    responsavelNome: String(b.responsavelNome || "").trim().slice(0, 160) || null
  };
  const found = await ResellerBilling.findOne({ where: { slug } });
  return found ? found.update(values as any) : ResellerBilling.create(values as any);
};

// what an environment answers is used only with finite numbers, 0 or more, under a ceiling no client reaches in a month
const LIMIT = 1_000_000;
const okNumber = (v: unknown): boolean => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= LIMIT;
export const saneStatement = (st: Statement | null | undefined): boolean =>
  !!st && okNumber(st.aFaturar) && okNumber(st.viaSplit) && !!st.estornos && okNumber(st.estornos.credito) && okNumber(st.estornos.quantidade) &&
  !!st.taxasPagas && okNumber(st.taxasPagas.quantidade) && okNumber(st.taxasPagas.valor);

// ---- what an environment says it owes (GET /revenda/cobranca of the client, with its read-only token)
export const fetchStatement = async (entry: PanelEntry, mes: string, fetcher: typeof fetch = fetch, timeoutMs = 6000): Promise<Statement | null> => {
  const base = tenantBase(entry);
  if (!base || !entry.tokenMetricas) return null;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetcher(`${base}/revenda/cobranca?mes=${mes}`, { signal: ctl.signal, headers: { Authorization: `Bearer ${entry.tokenMetricas}` } });
    if (!r.ok) return null;
    const st = (await r.json()) as Statement;
    // Segurança S-C2: the environment (or whoever has its token) could answer a negative "a faturar" or a huge credit and zero the invoice
    if (!saneStatement(st)) { logger.warn(`Revenda: apuração de ${entry.slug} recusada (valores fora do esperado)`); return null; }
    return st;
  } catch { return null; } finally { clearTimeout(timer); }
};

export interface StatementRow {
  cliente: string; plano: string | null; estado: string; polos: number | null;
  taxasCobradas: number; taxasPagas: number; valorTaxasPagas: number; viaSplit: number; aFaturar: number; estornos: number;
  estornosAConferir: { quantidade: number; taxa: number }; wallet: { final: string; situacao: string; em: string | null } | null;
  mensalidade: number; total: number; situacao: string; fatura: ResellerInvoice | null; configurado: boolean; ambienteRespondeu: boolean;
}
const situationOf = (inv: ResellerInvoice | null, now = new Date()): string => {
  if (!inv) return "sem fatura";
  if (inv.status !== "pendente") return inv.status;
  const late = daysLate(inv.dueDate, now);
  return late > 0 ? `atrasada ${late} dia${late === 1 ? "" : "s"}` : "em aberto";
};

// the statement of the month, by client (the panel and the CSV)
export const statementRows = async (mes: string, fetcher: typeof fetch = fetch, now = new Date()): Promise<StatementRow[]> => {
  const entries = await readEntries();
  const billings = new Map((await ResellerBilling.findAll()).map(b => [b.slug, b]));
  const invoices = new Map((await ResellerInvoice.findAll({ where: { mes } })).map(i => [i.slug, i]));
  return Promise.all(entries.map(async e => {
    const [st, live] = await Promise.all([fetchStatement(e, mes, fetcher), probe(e, fetcher)]);
    const billing = billings.get(e.slug) || null;
    const inv = invoices.get(e.slug) || null;
    const polos = inv ? inv.polos : live.metricas ? live.metricas.polos : null;
    const mensalidade = inv ? Number(inv.mensalidade) : monthlyFee(billing, polos || 0);
    const aFaturar = inv ? Number(inv.aFaturar) : st ? st.aFaturar : 0;
    const creditos = inv ? Number(inv.creditos) : st ? st.estornos.credito : 0;
    return {
      cliente: e.slug, plano: billing?.plano || e.plano || null, estado: e.estado, polos,
      taxasCobradas: st ? st.taxasCobradas.quantidade : 0, taxasPagas: st ? st.taxasPagas.quantidade : 0, valorTaxasPagas: st ? st.taxasPagas.valor : 0,
      viaSplit: st ? st.viaSplit : 0, aFaturar, estornos: creditos,
      estornosAConferir: st && st.estornosAConferir ? { quantidade: Number(st.estornosAConferir.quantidade) || 0, taxa: Number(st.estornosAConferir.taxa) || 0 } : { quantidade: 0, taxa: 0 },
      wallet: st && st.walletPlataforma ? { final: String(st.walletPlataforma.final || "").slice(-4), situacao: String(st.walletPlataforma.situacao || ""), em: st.walletPlataforma.em || null } : null,
      mensalidade, total: inv ? Number(inv.total) : invoiceTotal(mensalidade, aFaturar, creditos),
      situacao: situationOf(inv, now), fatura: inv, configurado: !!billing, ambienteRespondeu: !!st
    };
  }));
};

// ---- the invoices: one per client and month, created once (running again only completes what is missing)
export const generateInvoices = async (mes: string, fetcher: typeof fetch = fetch, now = new Date()): Promise<{ criadas: number; semValor: number; puladas: string[] }> => {
  if (!billingOn()) throw new AppError("ERR_RESELLER_BILLING_OFF", 409);
  monthBounds(mes);
  const cfg = await Efi.loadConfig();
  if (!cfg.clientId || !cfg.clientSecret) throw new AppError("ERR_EFI_NOT_CONFIGURED");
  const out = { criadas: 0, semValor: 0, puladas: [] as string[] };
  for (const row of await statementRows(mes, fetcher, now)) {
    // eslint-disable-next-line no-await-in-loop
    const billing = await ResellerBilling.findOne({ where: { slug: row.cliente } });
    if (row.fatura) continue;
    if (!billing || !row.ambienteRespondeu) { out.puladas.push(row.cliente); continue; }
    const dueDate = dueDateOf(mes, billing.diaVencimento);
    // eslint-disable-next-line no-await-in-loop
    const [inv, created] = await ResellerInvoice.findOrCreate({
      where: { slug: row.cliente, mes },
      defaults: { slug: row.cliente, mes, polos: row.polos || 0, mensalidade: row.mensalidade, aFaturar: row.aFaturar, creditos: row.estornos, total: row.total, status: row.total > 0 ? "pendente" : "sem_valor", dueDate } as any
    });
    if (!created) continue;
    if (row.total <= 0) { out.semValor += 1; continue; }
    const doc = digits(billing.pagadorDocumento);
    if (![11, 14].includes(doc.length) || !billing.pagadorNome) {
      // eslint-disable-next-line no-await-in-loop
      await inv.update({ lastError: "Informe o pagador (nome e CPF/CNPJ) na cobrança do cliente." });
      out.puladas.push(row.cliente);
      continue;
    }
    try {
      // eslint-disable-next-line no-await-in-loop
      const charge = await Billet.createBolix(cfg, {
        customId: `REV-${row.cliente}-${mes}`.slice(0, 80),
        name: billing.pagadorNome,
        cpf: doc.length === 11 ? doc : "",
        cnpj: doc.length === 14 ? doc : null,
        amountCents: Math.round(row.total * 100),
        dueDate,
        description: `Plataforma - ${row.cliente} - ${mes}`
      });
      // eslint-disable-next-line no-await-in-loop
      await inv.update({ chargeId: String(charge.charge_id), billetLink: charge.billet_link || charge.link || null, barcode: charge.barcode || null, pixCopiaECola: charge.pix?.qrcode || null, lastError: null });
      out.criadas += 1;
    } catch (err) {
      // the row stays, without a charge: the next run does not create it again; the panel shows the error and "gerar de novo" retries it
      // eslint-disable-next-line no-await-in-loop
      await inv.update({ lastError: String((err as Error).message).slice(0, 300) });
      out.puladas.push(row.cliente);
    }
  }
  return out;
};

// Segurança S-C4: the notices of the bell go to the owner of the resale (RESELLER_OWNER_EMAILS), like the e-mail; the other administrators of
// the operation (the polos' team) do not see which clients owe, nor get a link to a screen that refuses them
export const ownersAmong = (users: Array<{ id: number; email?: string | null }>): number[] => {
  const owners = ownerEmails();
  return users.filter(u => owners.includes(String(u.email || "").trim().toLowerCase())).map(u => u.id);
};
const adminIds = async (): Promise<number[]> =>
  ownersAmong((await User.findAll({ where: { [Op.or]: [{ profile: "admin" }, { role: "admin" }] } as any, attributes: ["id", "email"] })) as any);

// the e-mails of an invoice 15 days late: the owner always (RESELLER_OWNER_EMAILS); the client only with RESELLER_LATE_MAIL_CLIENT=on and an
// e-mail of billing (a courtesy: a mail problem only reaches the log, the notice in the bell and the panel stay)
export const sendLateMails = async (inv: ResellerInvoice, late: number): Promise<"enviado" | "desligado" | "sem e-mail"> => {
  const { notify: mail } = await import("../MailServices/Notify");
  const { isEmail } = await import("../../helpers/Email");
  const billing = await ResellerBilling.findOne({ where: { slug: inv.slug } });
  let client: "enviado" | "desligado" | "sem e-mail" = "desligado";
  if (clientLateMailOn()) {
    if (billing && isEmail(billing.pagadorEmail)) {
      const t = await readLateTemplate();
      mail(billing.pagadorEmail, clientLateMail(t, lateVars(inv as any, billing as any, t.suporte)), "reseller late (client)");
      client = "enviado";
    } else client = "sem e-mail";
  }
  for (const to of ownerEmails()) mail(to, ownerLateMail(inv as any, late, client), "reseller late (owner)");
  return client;
};

// ---- every day: paid? late 15 days (notice)? late 30 days (ask the reseller to confirm the suspension)? paid after a suspension: reactivate
export const checkInvoices = async (now = new Date()): Promise<{ pagas: number; avisos: number; avisosAoCliente: number; suspensoesSugeridas: number; reativacoes: number }> => {
  const out = { pagas: 0, avisos: 0, avisosAoCliente: 0, suspensoesSugeridas: 0, reativacoes: 0 };
  if (!billingOn()) return out;
  const cfg = await Efi.loadConfig();
  const { notify } = await import("../NotificationServices/Notify");
  const admins = await adminIds();
  for (const inv of await ResellerInvoice.findAll({ where: { status: "pendente" } })) {
    if (inv.chargeId && cfg.clientId && cfg.clientSecret) {
      try {
        // eslint-disable-next-line no-await-in-loop
        const c = await Billet.getBilletCharge(cfg, inv.chargeId);
        if (["paid", "settled"].includes(c.status)) {
          // eslint-disable-next-line no-await-in-loop
          await inv.update({ status: "paga", paidAt: now });
          out.pagas += 1;
          if (inv.suspendedAt) {
            // eslint-disable-next-line no-await-in-loop
            await writeRequest({ acao: "reativar", cliente: inv.slug, por: "cobrança paga" }).catch(err => logger.warn(`Revenda: reativação de ${inv.slug} não pedida: ${err}`));
            out.reativacoes += 1;
          }
          continue;
        }
      } catch (err) {
        logger.warn(`Revenda: fatura ${inv.id} não consultada na Efí: ${(err as Error).message}`);
      }
    }
    const late = daysLate(inv.dueDate, now);
    if (late >= 15 && !inv.warnedAt) {
      // eslint-disable-next-line no-await-in-loop
      await inv.update({ warnedAt: now });
      // eslint-disable-next-line no-await-in-loop
      await notify(admins, { kind: "reseller_late", level: "warning", title: `Fatura de ${inv.slug} (${inv.mes}) atrasada ${late} dias`, body: "Confira a cobrança em Configurações > Clientes da revenda.", link: "/configuracoes?secao=revenda", dedupeKey: `reseller-late:${inv.id}` });
      // eslint-disable-next-line no-await-in-loop
      if ((await sendLateMails(inv, late)) === "enviado") out.avisosAoCliente += 1;
      out.avisos += 1;
    }
    if (late >= 30 && !inv.suspendSuggestedAt) {
      // eslint-disable-next-line no-await-in-loop
      await inv.update({ suspendSuggestedAt: now });
      // eslint-disable-next-line no-await-in-loop
      await notify(admins, { kind: "reseller_suspend", level: "urgent", title: `Fatura de ${inv.slug} atrasada ${late} dias: suspender?`, body: "A suspensão só acontece depois que você confirmar no painel.", link: "/configuracoes?secao=revenda", dedupeKey: `reseller-suspend:${inv.id}` });
      out.suspensoesSugeridas += 1;
    }
  }
  return out;
};

// the reseller confirms the suspension of a client with a late invoice (asked at 30 days): the server suspends it (deploy/tenants)
export const confirmSuspension = async (invoiceId: number, userId: number): Promise<ResellerInvoice> => {
  const inv = await ResellerInvoice.findByPk(invoiceId);
  if (!inv) throw new AppError("ERR_NOT_FOUND", 404);
  if (inv.status !== "pendente" || !inv.suspendSuggestedAt) throw new AppError("ERR_RESELLER_NOT_LATE", 409);
  await writeRequest({ acao: "suspender", cliente: inv.slug, por: String(userId) });
  await inv.update({ suspendedAt: new Date() });
  return inv;
};

// every 6 hours: the invoices of the month that ended (from the 1st) and the check of the open ones
export const billingRound = async (): Promise<void> => {
  if (!billingOn()) return;
  try {
    const mes = previousMonth();
    await generateInvoices(mes).catch(err => logger.warn(`Revenda: faturas de ${mes} não geradas: ${(err as Error).message}`));
    await checkInvoices();
  } catch (err) {
    logger.warn(`Revenda: rodada de cobrança falhou: ${(err as Error).message}`);
  }
};
export const startResellerBilling = (): void => {
  if (process.env.NODE_ENV === "test") return;
  setInterval(billingRound, 6 * 3600000).unref?.();
  setTimeout(billingRound, 120000).unref?.();
};
