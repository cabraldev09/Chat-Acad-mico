import { Request, Response } from "express";
import AppError from "../errors/AppError";
import { isOwnerRequest } from "../middleware/isResellerOwner";

import { assertMetricsToken, dbOf, environmentMetrics, probe, readEntries, readRequests, writeRequest, RequestAction } from "../services/ResellerServices/Panel";

// GET /revenda/metricas (every environment; the read-only token of the panel): counts only, no person
export const metrics = async (req: Request, res: Response): Promise<Response> => {
  assertMetricsToken(req.headers.authorization);
  return res.json(await environmentMetrics());
};

// GET /revenda/cobranca?mes=YYYY-MM (every environment; the read-only token of the panel): what the environment owes the reseller in the month
export const statement = async (req: Request, res: Response): Promise<Response> => {
  assertMetricsToken(req.headers.authorization);
  const { buildStatement, currentMonth } = await import("../services/ResellerServices/Statement");
  const mes = String(req.query.mes || currentMonth());
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return res.status(400).json({ error: "ERR_INVALID_MONTH" });
  return res.json(await buildStatement(mes));
};

// GET /revenda/acesso (T16): only whether the person asking is the owner of the resale, so the menu shows the area to them alone. Nothing
// about the list or the other owners; the routes of the panel check it again.
export const access = async (req: Request, res: Response): Promise<Response> => {
  res.set("Cache-Control", "no-store");
  return res.json({ dono: await isOwnerRequest(req) });
};

// GET /revenda/clientes (only the administrator of the operation): the clients, their health and numbers, and the latest requests
export const clients = async (_req: Request, res: Response): Promise<Response> => {
  const entries = await readEntries();
  const rows = await Promise.all(entries.map(async e => {
    const { saude, metricas } = await probe(e);
    return { cliente: e.slug, dominio: e.dominio, plano: e.plano, estado: e.estado, criadoEm: e.criadoEm, banco: dbOf(e.banco), saude, metricas };
  }));
  return res.json({ ativo: !!process.env.RESELLER_PANEL_DIR, clientes: rows, pedidos: await readRequests() });
};

// POST /revenda/clientes { cliente, email, nome, plano } · POST /revenda/clientes/:cliente/suspender | /reativar
const ask = (acao: RequestAction) => async (req: Request, res: Response): Promise<Response> => {
  const b = req.body || {};
  const id = await writeRequest({
    acao,
    cliente: String(acao === "criar" ? b.cliente || "" : req.params.cliente || ""),
    email: b.email,
    nome: b.nome,
    plano: b.plano,
    por: String((req.user as any)?.id || "")
  });
  return res.status(202).json({ pedido: id, aviso: "Pedido registrado: o servidor executa em até um minuto." });
};
// POST /revenda/clientes/:cliente/plano { plano }: the client goes to another plan, with the limits the owner saved for it (PLAN_LIMITS)
export const changePlan = async (req: Request, res: Response): Promise<Response> => {
  const plano = String(req.body?.plano || "");
  const { savedLimitsOf } = await import("../services/ResellerServices/PlanCatalog");
  const id = await writeRequest({ acao: "plano", cliente: String(req.params.cliente || ""), plano, limites: await savedLimitsOf(plano), por: String((req.user as any)?.id || "") });
  return res.status(202).json({ pedido: id, aviso: "Pedido registrado: o servidor troca o plano em até um minuto (o sistema do cliente reinicia em cerca de um minuto)." });
};

// POST /revenda/planos/:id/aplicar: the limits saved for a plan go to every client of that plan (one request each; each restarts quickly)
export const applyPlan = async (req: Request, res: Response): Promise<Response> => {
  const plano = String(req.params.id || "");
  const { savedLimitsOf, PLAN_IDS } = await import("../services/ResellerServices/PlanCatalog");
  if (!(PLAN_IDS as readonly string[]).includes(plano)) throw new AppError("ERR_RESELLER_PLAN", 400);
  const limites = await savedLimitsOf(plano);
  const por = String((req.user as any)?.id || "");
  const of = (await readEntries()).filter(e => e.plano === plano);
  for (const e of of) {
    // eslint-disable-next-line no-await-in-loop
    await writeRequest({ acao: "plano", cliente: e.slug, plano, limites, por });
  }
  return res.status(202).json({ pedidos: of.length, aviso: of.length ? `Pedidos registrados para ${of.length} cliente(s): o servidor aplica em até um minuto, um por vez.` : "Nenhum cliente neste plano." });
};

export const create = ask("criar");
export const suspend = ask("suspender");
export const reactivate = ask("reativar");

// ---- ESP-018: billing of the clients (only the administrator of the installation of the reseller)
const B = () => import("../services/ResellerServices/Billing");
const monthOf = (v: unknown): string => {
  const m = String(v || "");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) throw new AppError("ERR_INVALID_MONTH", 400);
  return m;
};
export const billingShow = async (req: Request, res: Response): Promise<Response> => {
  const ResellerBilling = (await import("../models/ResellerBilling")).default;
  const row = await ResellerBilling.findOne({ where: { slug: String(req.params.cliente) } });
  return res.json(row || null);
};
export const billingSave = async (req: Request, res: Response): Promise<Response> => {
  const { validSlug, readEntries } = await import("../services/ResellerServices/Panel");
  const slug = String(req.params.cliente);
  if (!validSlug(slug) || !(await readEntries()).some(e => e.slug === slug)) throw new AppError("ERR_RESELLER_NOT_FOUND", 404);
  return res.json(await (await B()).saveBilling(slug, req.body || {}));
};
// GET /revenda/apuracao?mes=YYYY-MM[&formato=csv]: by client, the fees charged and paid, the platform's fee (PLATFORM_FEE_PCT of each client) by split and "a faturar", refunds,
// the monthly fee, the total and the situation. Only counts and values (never a student).
export const statementReport = async (req: Request, res: Response): Promise<Response> => {
  const mes = monthOf(req.query.mes);
  const rows = await (await B()).statementRows(mes);
  if (req.query.formato === "csv") {
    const { sendCsv } = await import("../helpers/Csv");
    const brl = (n: number) => n.toFixed(2).replace(".", ",");
    return sendCsv(res, `apuracao-revenda-${mes}.csv`,
      ["Cliente", "Plano", "Polos", "Taxas cobradas", "Taxas pagas", "Valor das taxas pagas", "Plataforma por split", "Plataforma a faturar", "Estornos (crédito)", "Mensalidade", "Total da fatura", "Situação"],
      rows.map(r => [r.cliente, r.plano || "", r.polos ?? "", r.taxasCobradas, r.taxasPagas, brl(r.valorTaxasPagas), brl(r.viaSplit), brl(r.aFaturar), brl(r.estornos), brl(r.mensalidade), brl(r.total), r.situacao]));
  }
  const { billingOn } = await B();
  return res.json({ mes, cobrancaLigada: billingOn(), clientes: rows.map(r => ({ ...r, fatura: r.fatura ? { id: r.fatura.id, status: r.fatura.status, dueDate: r.fatura.dueDate, billetLink: r.fatura.billetLink, paidAt: r.fatura.paidAt, warnedAt: r.fatura.warnedAt, suspendSuggestedAt: r.fatura.suspendSuggestedAt, suspendedAt: r.fatura.suspendedAt, lastError: r.fatura.lastError } : null })) });
};
export const invoicesGenerate = async (req: Request, res: Response): Promise<Response> => res.json(await (await B()).generateInvoices(monthOf(req.body?.mes)));
export const invoicesCheck = async (_req: Request, res: Response): Promise<Response> => res.json(await (await B()).checkInvoices());
export const invoiceSuspend = async (req: Request, res: Response): Promise<Response> => {
  const inv = await (await B()).confirmSuspension(Number(req.params.id), Number((req.user as any).id));
  return res.status(202).json({ fatura: inv.id, aviso: "Suspensão pedida: o servidor executa em até um minuto." });
};

// GET | PUT /revenda/aviso-atraso (only the owner): the template of the e-mail to a client 15 days late, whether it is on, and a preview with
// example values (no real client)
export const lateMailShow = async (_req: Request, res: Response): Promise<Response> => {
  const L = await import("../services/ResellerServices/LateMail");
  const t = await L.readLateTemplate();
  const example = L.lateVars({ slug: "escola-exemplo", mes: "2026-11", total: 1250, dueDate: "2026-12-10", billetLink: "https://boleto.exemplo/123" },
    { pagadorNome: "Escola Exemplo Ltda", responsavelNome: "Maria Souza" }, t.suporte || "(contato de suporte)");
  const preview = L.clientLateMail(t, example);
  return res.json({ ...t, ligado: L.clientLateMailOn(), campos: L.LATE_MAIL_FIELDS, padrao: L.LATE_MAIL_DEFAULT, exemplo: { assunto: preview.subject, corpo: preview.text } });
};
export const lateMailSave = async (req: Request, res: Response): Promise<Response> => {
  const L = await import("../services/ResellerServices/LateMail");
  await L.saveLateTemplate(req.body);
  return lateMailShow(req, res);
};

