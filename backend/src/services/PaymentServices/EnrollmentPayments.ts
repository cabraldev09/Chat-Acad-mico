import sequelize from "../../database";
import { feeAmount, platformFeeOf } from "../../helpers/PlatformFee";
import { fire } from "../../helpers/Fire";
import fs from "fs";
import { PUBLIC_DIR } from "../../config/paths";
import { fmtDateTime } from "../../helpers/AppTime";
import path from "path";
import { randomBytes } from "crypto";
import { Op } from "sequelize";

import Lead from "../../models/Lead";
import LeadStage from "../../models/LeadStage";
import Payment from "../../models/Payment";
import Proposal from "../../models/Proposal";
import ProposalTemplate from "../../models/ProposalTemplate";
import AppError from "../../errors/AppError";
import { getIO } from "../../libs/socket";
import { getSetting } from "../../helpers/AppSettings";
import { chargeDaysBeforeOf, efiWebhookSecret } from "./EfiSettings";

export { chargeDaysBeforeOf, efiWebhookSecret };
import { isValidCpf, normalizeCpf } from "../../helpers/Cpf";
import { logger } from "../../utils/logger";
import { markFeePaid, syncPendingFeeTags } from "./FeeTags";
import dispatchWebhook from "../WebhookServices/DispatchWebhook";
import SendToContact from "../ChannelServices/SendToContact";
import { addActivity, changeStage, loadLead, resolveLeadTarget } from "../CrmServices/LeadCore";
import * as Efi from "./EfiClient";
import * as Billet from "./EfiBilletClient";
import LeadTask from "../../models/LeadTask";
import User from "../../models/User";
import Polo from "../../models/Polo";
import { SplitPlan, fallbackPlans, planRepasses } from "../../helpers/FeeSplit";
import { getPublicUrl } from "../../helpers/PublicUrl";
import { dayBounds, shiftDays } from "../../helpers/AppTime";


const brl = (n: number) => Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const present = (p: Payment, withQr = false) => {
  const json: any = p.toJSON();
  if (!withQr) delete json.qrImage;
  return json;
};

const requireConfig = async (): Promise<Efi.EfiConfig> => {
  const cfg = await Efi.loadConfig();
  if (!Efi.isConfigured(cfg)) throw new AppError("ERR_EFI_NOT_CONFIGURED");
  return cfg;
};

const requireBilletConfig = async (): Promise<Efi.EfiConfig> => {
  const cfg = await Efi.loadConfig();
  if (!cfg.clientId || !cfg.clientSecret) throw new AppError("ERR_EFI_NOT_CONFIGURED");
  return cfg;
};

const ymd = (d: Date): string => d.toISOString().slice(0, 10);

// ESP-018: the platform fee of a charge that cannot carry it in a split ("a faturar")
const platformFields = (amount: number): Record<string, any> => {
  const fee = platformFeeOf();
  return fee ? { platformFeePct: fee.pct, platformFeeAmount: feeAmount(amount, fee.pct), platformFeeMode: "fatura" } : {};
};

// Who receives the money (helpers/FeeSplit): the lead's consultant, when they registered their Efí account, gets the share of Configurações;
// the lead's polo, when the administration registered its account and share, gets its share; the institution (the account that owns the
// credentials) keeps the rest
const resolveRecipient = async (lead: Lead, fallbackUserId: number): Promise<{ userId: number | null; poloId: number | null; plan: SplitPlan }> => {
  const userId = lead.ownerId || fallbackUserId;
  const user = userId ? await User.findByPk(userId, { attributes: ["id", "name", "efiPayeeCode"] }) : null;
  const pct = Math.min(100, Math.max(1, Number(await getSetting("efi_consultant_pct", "100")) || 100));
  const polo = lead.poloId ? await Polo.findByPk(lead.poloId, { attributes: ["id", "efiPayeeCode", "efiSplitPct"] }) : null;
  const plan = planRepasses({ code: user?.efiPayeeCode, pct }, polo ? { code: polo.efiPayeeCode, pct: polo.efiSplitPct } : null);
  return { userId: user?.id || null, poloId: plan.poloCode ? polo?.id || null : null, plan };
};

// what the charge carries to Efí: the shares saved on it when it was made, and the fee of the platform (the reseller) of this environment,
// which is not saved on the charge: it is read here, when the charge is issued
const planOf = (payment: Payment): SplitPlan => {
  const fee = platformFeeOf();
  return planRepasses(
    { code: payment.recipientCode, pct: Number(payment.splitPct || 0) },
    { code: payment.poloCode, pct: Number(payment.poloPct || 0) },
    fee && fee.payeeCode ? { code: fee.payeeCode, pct: fee.pct } : null
  );
};

const splitLabel = (payment: Payment): string => {
  const to = [payment.recipientCode ? "consultor" : "", payment.poloCode ? "polo" : ""].filter(Boolean);
  return to.length ? ` · repasse ao ${to.join(" e ao ")}` : " · recebe na conta da empresa";
};

// Enrollment fee that the proposal promised (the last one sent to the candidate, else the last draft), else the default template's fee
const defaultAmount = async (leadId: number): Promise<{ amount: number; proposalId: number | null }> => {
  const proposal =
    (await Proposal.findOne({ where: { leadId, status: "sent" }, order: [["sentAt", "DESC"], ["id", "DESC"]] })) ||
    (await Proposal.findOne({ where: { leadId }, order: [["id", "DESC"]] }));
  if (proposal) {
    try {
      const fee = Number(JSON.parse(proposal.params).params.enrollmentFee);
      if (fee > 0) return { amount: fee, proposalId: proposal.id };
    } catch (e) { /* fall through */ }
  }
  const tpl = (await ProposalTemplate.findOne({ where: { isDefault: true } })) || (await ProposalTemplate.findOne());
  return { amount: tpl ? Number(tpl.enrollmentFee) : 0, proposalId: null };
};

export const createEnrollmentCharge = async (
  lead: Lead,
  userId: number,
  opts: { amount?: number; force?: boolean; method?: "pix" | "bolix"; dueDate?: string | null; limited?: boolean } = {}
): Promise<Payment> => {
  if (!lead.cpf || !isValidCpf(lead.cpf)) throw new AppError("ERR_LEAD_NEEDS_CPF");
  // The fee is always charged as a Bolix: a boleto with a Pix QR Code. The student pays by Pix or by boleto, the charge has a due
  // date, and it is the only form that Efí can split by the Wallet ID of the seller. Plain Pix is only made when a caller asks for
  // it by name (nothing on the screens does).
  const method: "pix" | "bolix" = opts.method === "pix" ? "pix" : "bolix";
  const cfg = method === "bolix" ? await requireBilletConfig() : await requireConfig();

  if (!opts.force) {
    const open = await Payment.findOne({
      where: {
        leadId: lead.id,
        kind: "matricula",
        method,
        [Op.or]: [
          { status: "pending", expiresAt: { [Op.gt]: new Date() } },
          { status: "scheduled" }
        ]
      },
      order: [["id", "DESC"]]
    });
    if (open) return open;
  }

  const def = await defaultAmount(lead.id);
  const amount = opts.amount && opts.amount > 0 ? Math.round(opts.amount * 100) / 100 : def.amount;
  if (!(amount > 0)) throw new AppError("ERR_PAYMENT_AMOUNT");
  // a value typed by a person who is not of the management: up to the ceiling the administrator set in Pagamentos (without one, up to
  // the fee of the proposal). The fee goes, by the split, to the seller's own account: it is never a value made up on the request.
  const typed = !!(opts.amount && opts.amount > 0);
  if (typed && opts.limited) {
    const cap = Number(await getSetting("efi_max_charge", "0")) || 0;
    const ceiling = cap > 0 ? cap : def.amount;
    if (!(ceiling > 0) || amount > ceiling + 0.009) throw new AppError("ERR_PAYMENT_AMOUNT_ABOVE_CAP", 400);
  }
  if (typed && Math.abs(amount - (def.amount || 0)) > 0.009) {
    const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    await addActivity(lead.id, userId, "system", `Taxa de matrícula cobrada com valor digitado: ${brl(amount)}${def.amount ? ` (a da proposta é ${brl(def.amount)})` : ""}.`).catch(() => undefined);
  }

  if (method === "bolix") return createBolixPayment(lead, userId, amount, def.proposalId, opts.dueDate || null);

  const minutes = Math.max(5, Number(await getSetting("efi_expiry_min", "1440")) || 1440);
  const txid = `MAT${randomBytes(14).toString("hex")}`;
  const description = `Taxa de matrícula - ${lead.name}`;

  const charge = await Efi.createCharge(cfg, {
    txid,
    amount,
    cpf: normalizeCpf(lead.cpf) as string,
    name: lead.name,
    expirationSeconds: minutes * 60,
    description
  });

  let code = charge.pixCopiaECola || "";
  let image = "";
  if (charge.loc?.id) {
    const qr = await Efi.getQrCode(cfg, charge.loc.id);
    code = code || qr.qrcode;
    image = qr.imagemQrcode;
  }

  const payment = await Payment.create({
    leadId: lead.id,
    proposalId: def.proposalId,
    provider: "efi",
    kind: "matricula",
    txid,
    amount,
    status: "pending",
    description,
    pixCopiaECola: code,
    qrImage: image,
    locationUrl: charge.loc?.location,
    expiresAt: new Date(Date.now() + minutes * 60000),
    createdBy: userId,
    // ESP-018: a plain Pix has no split: the platform fee goes with the monthly invoice
    ...platformFields(amount)
  } as any);

  await addActivity(lead.id, userId, "system", `Cobrança PIX da taxa de matrícula gerada (${brl(amount)})`);
  getIO().emit("lead", { action: "update", lead: await loadLead(lead.id) });
  return payment;
};

// Boleto + Pix with a due date the consultant negotiated. When the due date is far away the
// charge is only created N days before it ("scheduled"): the consultant gets a task then.
const createBolixPayment = async (
  lead: Lead,
  userId: number,
  amount: number,
  proposalId: number | null,
  dueDateRaw: string | null
): Promise<Payment> => {
  const today = dayBounds().start;
  // without a date chosen, the due date is the company's default (days from today)
  const dueDays = Math.min(30, Math.max(1, Math.round(Number(await getSetting("efi_due_days", "3")) || 3)));
  const due = dueDateRaw ? new Date(`${dueDateRaw}T12:00:00Z`) : shiftDays(today, dueDays);
  if (Number.isNaN(due.getTime())) throw new AppError("ERR_INVALID_DATE");
  const dueDate = ymd(due);
  if (dueDate < ymd(shiftDays(today, 0))) throw new AppError("ERR_PAYMENT_DUE_IN_PAST");

  const before = chargeDaysBeforeOf(await getSetting("efi_charge_days_before", "3"));
  const generateAt = shiftDays(new Date(`${dueDate}T11:00:00Z`), -before); // ~07:00 local (RO)
  const recipient = await resolveRecipient(lead, userId);
  const now = Date.now();
  const payment = await Payment.create({
    leadId: lead.id,
    proposalId,
    provider: "efi",
    method: "bolix",
    kind: "matricula",
    txid: `MAT${randomBytes(14).toString("hex")}`,
    amount,
    status: generateAt.getTime() > now ? "scheduled" : "pending",
    description: `Taxa de matrícula - ${lead.name}`,
    dueDate,
    generateAt,
    expiresAt: new Date(`${dueDate}T23:59:59Z`),
    recipientUserId: recipient.userId,
    recipientCode: recipient.plan.consultantCode,
    splitPct: recipient.plan.consultantCode ? recipient.plan.consultantPct : 0,
    poloId: recipient.poloId,
    poloCode: recipient.plan.poloCode,
    poloPct: recipient.plan.poloPct,
    createdBy: userId
  } as any);
  if (recipient.plan.capped) {
    await addActivity(lead.id, userId, "system", `A parte do polo na taxa de matrícula foi reduzida para ${recipient.plan.poloPct}%: somada à do consultor, passaria de 100%. Confira os percentuais em Configurações → Pagamentos.`).catch(() => undefined);
  }

  if (payment.status === "scheduled") {
    await addActivity(
      lead.id,
      userId,
      "system",
      `Cobrança da taxa de matrícula (${brl(amount)}) agendada: será gerada em ${generateAt.toLocaleDateString("pt-BR")} para vencer em ${due.toLocaleDateString("pt-BR", { timeZone: "UTC" })}`
    );
    getIO().emit("lead", { action: "update", lead: await loadLead(lead.id) });
    return payment;
  }
  try {
    return await issueBolix(payment, lead);
  } catch (err) {
    await payment.update({ status: "cancelled", lastError: String((err as Error).message).slice(0, 400) });
    throw err;
  }
};

// Creates the charge at Efí for a bolix payment row (immediately or when its schedule is due)
const issueBolix = async (payment: Payment, lead: Lead): Promise<Payment> => {
  const cfg = await requireBilletConfig();
  const secret = await efiWebhookSecret();
  // who pays the Efí fee when the charge is split: 2 = each account in proportion (the default of Efí), 1 = only the company
  const feeMode: 1 | 2 = (await getSetting("efi_fee_mode", "2")) === "1" ? 1 : 2;
  const params = (plan: SplitPlan) => ({
    customId: payment.txid,
    name: lead.name,
    cpf: normalizeCpf(lead.cpf) as string,
    phone: lead.phone ? String(lead.phone).replace(/\D/g, "") : null,
    amountCents: Math.round(Number(payment.amount) * 100),
    dueDate: payment.dueDate as string,
    description: payment.description || "Taxa de matrícula",
    notificationUrl: secret && getPublicUrl().startsWith("https://") ? `${getPublicUrl()}/webhooks/efi/${secret}/billet` : undefined,
    repass: plan.repasses.length ? { repasses: plan.repasses, feeMode } : null
  });
  const first = planOf(payment);
  let charge: Awaited<ReturnType<typeof Billet.createBolix>> | null = null;
  let used = first;
  let refusal: Error | null = null;
  // Efí refused the data (4xx): when a Wallet ID is the problem (not an Efí account, or the company's own), the student must still receive
  // the charge. It is tried without the platform (its fee becomes "a faturar"), then without the polo, then without the consultant, at last in
  // the company account (helpers/FeeSplit.fallbackPlans); what did not go by the split is paid back by hand. A failure of the network (no
  // status) is not retried: the charge may exist at Efí.
  for (const plan of [first, ...fallbackPlans(first)]) {
    try {
      // eslint-disable-next-line no-await-in-loop
      charge = await Billet.createBolix(cfg, params(plan));
      used = plan;
      break;
    } catch (err) {
      const status = Number((err as any)?.data?.efiStatus || 0);
      if (!plan.repasses.length || !(status >= 400 && status < 500)) throw err;
      refusal = refusal || (err as Error);
      logger.warn(`Efí refused the split of payment ${payment.id} (${plan.repasses.length} repasses), trying with fewer: ${(err as Error).message}`);
    }
  }
  // the last try has no repasse: when it fails the loop throws, so here there is always a charge
  if (!charge) throw refusal as Error;
  if (refusal) {
    const lostConsultant = !!first.consultantCode && !used.consultantCode;
    const lostPolo = !!first.poloCode && !used.poloCode;
    if (lostConsultant || lostPolo) {
      await payment.update({
        recipientCode: used.consultantCode,
        splitPct: used.consultantCode ? used.consultantPct : 0,
        poloCode: used.poloCode,
        poloPct: used.poloCode ? used.poloPct : 0
      } as any);
      const who = [lostConsultant ? "do consultor" : "", lostPolo ? "do polo" : ""].filter(Boolean).join(" e o ");
      const where = [lostConsultant ? "o do consultor em Comissões" : "", lostPolo ? "o do polo em Configurações → Pagamentos" : ""].filter(Boolean).join(" e ");
      await addActivity(lead.id, payment.createdBy || null, "system", `A Efí não aceitou o Wallet ID ${who} (${String(refusal.message).slice(0, 160)}). A cobrança foi gerada sem esse repasse, e essa parte fica na conta da empresa para repasse manual; confira ${where}.`);
    }
  }
  // ESP-018: the platform fee of this charge: in the split when it went in it, otherwise "a faturar" in the monthly invoice of the reseller
  const fee = platformFeeOf();
  if (fee) {
    const share = used.platformCode ? used.repasses.find(r => r.payeeCode === used.platformCode) : null;
    await payment.update({
      platformFeePct: fee.pct,
      platformFeeAmount: feeAmount(Number(payment.amount), share ? share.percentage / 100 : fee.pct),
      platformFeeMode: share ? "split" : "fatura"
    } as any);
  }
  await payment.update({
    status: "pending",
    chargeId: String(charge.charge_id),
    barcode: charge.barcode || null,
    billetLink: charge.billet_link || charge.link || null,
    pdfLink: charge.pdf?.charge || null,
    pixCopiaECola: charge.pix?.qrcode || null,
    qrImage: charge.pix?.qrcode_image || null,
    lastError: null
  });
  await addActivity(
    lead.id,
    payment.createdBy || null,
    "system",
    `Boleto com Pix da taxa de matrícula gerado (${brl(Number(payment.amount))}, vence em ${new Date(`${payment.dueDate}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC" })})${splitLabel(payment)}`
  );
  getIO().emit("lead", { action: "update", lead: await loadLead(lead.id) });
  return payment;
};

// Where the lead goes once the fee is in (configurable, default: first stage called "matrícula")
// (in the lead's funnel: the column chosen in the setting when it is of that funnel, else the first called "matrícula" in it)
const targetStage = async (pipelineId?: number | null): Promise<LeadStage | null> => {
  const { stagesOf, pipelineOfStage, defaultPipelineId } = await import("../CrmServices/Pipelines");
  const configured = Number(await getSetting("efi_move_stage", "0"));
  const chosen = configured ? await LeadStage.findByPk(configured) : null;
  const funnel = Number(pipelineId) || (await defaultPipelineId());
  if (chosen && Number(await pipelineOfStage(chosen)) === Number(funnel)) return chosen;
  const stages = await LeadStage.findAll({ where: await stagesOf(funnel), order: [["position", "ASC"]] });
  return stages.find(s => s.type === "open" && /matr[ií]cula/i.test(s.name)) || null;
};

const markPaidCore = async (
  payment: Payment,
  info: { valor?: string | number; horario?: string; endToEndId?: string }
): Promise<boolean> => {
  if (payment.status === "paid") return false; // idempotent: webhook + poller can both arrive
  const paidValue = info.valor !== undefined ? Number(info.valor) : Number(payment.amount);
  const lead = await Lead.findByPk(payment.leadId);

  if (!Number.isFinite(paidValue) || paidValue <= 0) throw new AppError("ERR_PAYMENT_AMOUNT", 400);
  if (paidValue + 0.001 < Number(payment.amount)) {
    await payment.update({ lastError: `Pagamento parcial recebido: ${brl(paidValue)} de ${brl(Number(payment.amount))}` });
    if (lead) await addActivity(lead.id, null, "system", `Pagamento parcial da taxa de matrícula: ${brl(paidValue)} de ${brl(Number(payment.amount))}`);
    return false;
  }

  // atomic: the webhook and the poller can arrive at the same moment, and only one of them may log the payment
  const [changed] = await Payment.update(
    {
      status: "paid",
      paidAt: info.horario ? new Date(info.horario) : new Date(),
      paidAmount: paidValue,
      endToEndId: info.endToEndId || null,
      lastError: null
    },
    { where: { id: payment.id, status: { [Op.ne]: "paid" } } }
  );
  if (!changed) return false;
  await payment.reload();
  if (!lead) return true;

  await addActivity(
    lead.id,
    null,
    "system",
    `Taxa de matrícula paga: ${brl(paidValue)} via ${payment.method === "bolix" ? "boleto/Pix" : "PIX"} (Efí)`,
    { paymentId: payment.id }
  );

  const target = await targetStage(lead.pipelineId);
  const current = await LeadStage.findByPk(lead.stageId);
  // a payment never makes an enrollment: "Matriculado" needs the RGM and the tutor (the enrollment dialog). When the setting points there,
  // the lead stays where it is and the consultant gets the task of confirming the enrollment.
  const closing = !!target && target.type !== "open" && !lead.enrolledAt;
  if (target && current && current.type === "open" && !closing && (target.type !== "open" || target.position > current.position)) {
    await changeStage(lead.id, target.id, null);
  }
  if (!lead.enrolledAt && lead.ownerId) {
    const { ensureTask } = await import("../CrmServices/Tasks");
    await ensureTask({ key: `enroll-after-fee:${lead.id}`, leadId: lead.id, userId: lead.ownerId, title: "Taxa paga: confirmar a matrícula (RGM e tutor)", dueAt: new Date(Date.now() + 4 * 3600e3) }).catch(() => null);
  }
  await lead.update({ lastContactAt: new Date() });

  // when the maintainer only pays affiliates after the fee is paid
  if (lead.affiliateId) {
    const { recordBonus } = await import("../AffiliateServices/Bonus");
    await recordBonus(lead.id, "fee_paid").catch(() => null);
  }

  // "Taxa pendente" becomes "Taxa paga" right now, on the lead, the contact and the conversations
  await markFeePaid(lead);
  // the task of sending the billet is done, and the consultant hears that the fee was paid (kept in the bell)
  const { closeTasksFor } = await import("../CrmServices/TaskLifecycle");
  await closeTasksFor(lead.id, ["billet"], "paid");
  const { notify } = await import("../NotificationServices/Notify");
  void notify([lead.ownerId, payment.recipientUserId], { kind: "payment_paid", level: "info", title: `Taxa de matrícula paga: ${lead.name}`, body: `${brl(paidValue)} confirmados.`, link: `/crm?lead=${lead.id}`, dedupeKey: `payment-paid:${payment.id}` });

  const fresh = await loadLead(lead.id);
  getIO().emit("lead", { action: "update", lead: fresh });
  getIO().emit("payment", { paymentId: payment.id, leadId: lead.id, leadName: lead.name, amount: paidValue });
  fire("fee.paid", { leadId: lead.id, contactId: lead.contactId });
  await dispatchWebhook("payment.paid", { paymentId: payment.id, leadId: lead.id, lead: lead.name, amount: paidValue, txid: payment.txid });
  return true;
};

export const markPaid = async (payment: Payment, info: { valor?: string | number; horario?: string; endToEndId?: string }): Promise<boolean> =>
  sequelize.transaction(async transaction => {
    const locked = await Payment.findByPk(payment.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!locked || locked.status === "paid") return false;
    const changed = await markPaidCore(locked, info);
    await payment.reload();
    return changed;
  });

// Asks Efí for the truth about a charge and applies it
export const refreshPayment = async (payment: Payment): Promise<Payment> => {
  // ESP-018: a paid bolix refunded at Efí (the notification of the charge): the fee is not due, and neither is the platform's share of it
  if (payment.status === "paid" && payment.method === "bolix" && payment.chargeId) {
    const paid = await Billet.getBilletCharge(await requireBilletConfig(), payment.chargeId);
    if (paid.status === "refunded") await markRefunded(payment, null, "efi");
    return payment.reload();
  }
  if (payment.status !== "pending") return payment;

  if (payment.method === "bolix") {
    if (!payment.chargeId) return payment;
    const bcfg = await requireBilletConfig();
    const bc = await Billet.getBilletCharge(bcfg, payment.chargeId);
    if (["paid", "settled"].includes(bc.status)) {
      await markPaid(payment, { valor: bc.total ? Number(bc.total) / 100 : Number(payment.amount), horario: new Date().toISOString() });
    } else if (["canceled", "expired", "unpaid"].includes(bc.status)) {
      await payment.update({ status: bc.status === "canceled" ? "cancelled" : "expired" });
      getIO().emit("lead", { action: "update", lead: await loadLead(payment.leadId) });
    }
    return payment.reload();
  }

  const cfg = await requireConfig();
  const charge = await Efi.getCharge(cfg, payment.txid);
  if (charge.status === "CONCLUIDA") {
    const pix = (charge.pix || [])[0];
    await markPaid(payment, { valor: pix?.valor, horario: pix?.horario, endToEndId: pix?.endToEndId });
  } else if (charge.status.startsWith("REMOVIDA")) {
    const expired = payment.expiresAt && payment.expiresAt.getTime() < Date.now();
    await payment.update({ status: expired ? "expired" : "cancelled" });
    getIO().emit("lead", { action: "update", lead: await loadLead(payment.leadId) });
  }
  return payment.reload();
};

// A paid enrollment fee that was given back to the student (at Efí, or by hand by the administration). Only the record changes here: the money
// itself is returned at Efí. The platform fee of it becomes a credit of the client in the next invoice of the reseller (ESP-018) only when Efí
// confirms the refund (source "efi"): the administrator of the client is the one who pays the reseller, so a refund they only mark (source
// "manual") reaches the reseller as "a conferir", never as a credit (Segurança S-C1).
export const markRefunded = async (payment: Payment, userId: number | null, source: "efi" | "manual"): Promise<Payment> => {
  if (payment.status !== "paid") throw new AppError("ERR_PAYMENT_NOT_PAID", 409);
  await payment.update({ status: "refunded", refundedAt: new Date(), refundSource: source } as any);
  await addActivity(payment.leadId, userId, "system", `Taxa de matrícula estornada (${brl(Number(payment.amount))})`);
  getIO().emit("lead", { action: "update", lead: await loadLead(payment.leadId) });
  return payment;
};

// the administration marks a refund: Efí is asked first (a bolix refunded there is "efi"); anything else stays "manual"
export const markRefundedByHand = async (payment: Payment, userId: number): Promise<Payment> => {
  if (payment.status !== "paid") throw new AppError("ERR_PAYMENT_NOT_PAID", 409);
  let source: "efi" | "manual" = "manual";
  if (payment.method === "bolix" && payment.chargeId) {
    try {
      const c = await Billet.getBilletCharge(await requireBilletConfig(), payment.chargeId);
      if (c.status === "refunded") source = "efi";
    } catch { source = "manual"; }
  }
  return markRefunded(payment, userId, source);
};

export const cancelPayment = async (payment: Payment, userId: number): Promise<Payment> => {
  if (!["pending", "scheduled"].includes(payment.status)) throw new AppError("ERR_PAYMENT_NOT_PENDING");
  try {
    if (payment.method === "bolix") {
      if (payment.chargeId) await Billet.cancelBilletCharge(await requireBilletConfig(), payment.chargeId);
    } else {
      await Efi.cancelCharge(await requireConfig(), payment.txid);
    }
  } catch (err) {
    // A timeout does not prove cancellation. Keep polling the authoritative provider.
    await payment.update({ lastError: `Não foi possível confirmar o cancelamento: ${String(err.message).slice(0, 300)}` });
    throw new AppError("ERR_PAYMENT_CANCEL_FAILED", 502);
  }
  await payment.update({ status: "cancelled" });
  await addActivity(payment.leadId, userId, "system", `Cobrança PIX cancelada (${brl(Number(payment.amount))})`);
  getIO().emit("lead", { action: "update", lead: await loadLead(payment.leadId) });
  return payment;
};

export const sendPaymentToLead = async (payment: Payment, userId: number, whatsappId?: number | null): Promise<void> => {
  if (payment.status !== "pending") throw new AppError("ERR_PAYMENT_NOT_PENDING");
  const lead = (await Lead.findByPk(payment.leadId)) as Lead;
  const { contact, whatsapp } = await resolveLeadTarget(lead, userId, whatsappId);

  let file: string | undefined;
  const m = String(payment.qrImage || "").match(/^data:image\/(png|jpeg);base64,(.+)$/);
  if (m) {
    file = `pix-${payment.id}-${Date.now()}.${m[1] === "jpeg" ? "jpg" : "png"}`;
    fs.writeFileSync(path.join(PUBLIC_DIR, file), Buffer.from(m[2], "base64"));
  }
  const until = payment.expiresAt
    ? ` Válido até ${fmtDateTime(payment.expiresAt)}.`
    : "";
  const body =
    payment.method === "bolix"
      ? `Olá, ${lead.name.split(" ")[0]}! Segue o boleto da taxa de matrícula (${brl(Number(payment.amount))}), com vencimento em ${new Date(`${payment.dueDate}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC" })}.\n\n` +
        `${payment.pixCopiaECola ? `Pix copia e cola:\n${payment.pixCopiaECola}\n\n` : ""}` +
        `${payment.barcode ? `Linha digitável:\n${payment.barcode}\n\n` : ""}` +
        `${payment.billetLink ? `Boleto: ${payment.billetLink}\n\n` : ""}Assim que o pagamento for confirmado avisamos você por aqui.`
      : `Olá, ${lead.name.split(" ")[0]}! Segue o PIX da taxa de matrícula (${brl(Number(payment.amount))}).${until}\n\n` +
        `PIX copia e cola:\n${payment.pixCopiaECola}\n\nAssim que o pagamento for confirmado avisamos você por aqui.`;

  await SendToContact({ contact, whatsapp, body, mediaUrl: file || null, keepOpen: { userId } });
  await addActivity(lead.id, userId, "whatsapp", `PIX da taxa de matrícula enviado ao candidato (${brl(Number(payment.amount))})`);
};

// Safety net for localhost / missed webhooks: poll open charges
export const pollPendingPayments = async (): Promise<void> => {
  await syncPendingFeeTags();
  const cfg = await Efi.loadConfig();
  if (!cfg.clientId || !cfg.clientSecret) return;
  await generateScheduledCharges();
  const open = await Payment.findAll({
    where: { status: "pending" },
    order: [["updatedAt", "ASC"]],
    limit: 50
  });
  for (const p of open) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await refreshPayment(p);
      await p.changed("updatedAt", true);
      await p.save();
    } catch (err) {
      logger.warn(`Payment ${p.id} refresh failed: ${err.message}`);
      await p.update({ lastError: String(err.message).slice(0, 400) });
    }
  }
};

// Scheduled boletos are created at Efí N days before they are due; the consultant gets a task to send it
export const generateScheduledCharges = async (): Promise<void> => {
  const due = await Payment.findAll({
    where: { status: "scheduled", generateAt: { [Op.lte]: new Date() } },
    limit: 20
  });
  for (const payment of due) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const lead = await Lead.findByPk(payment.leadId);
      if (!lead) continue;
      // eslint-disable-next-line no-await-in-loop
      await issueBolix(payment, lead);
      const owner = payment.recipientUserId || lead.ownerId || payment.createdBy;
      // eslint-disable-next-line no-await-in-loop
      const task = await LeadTask.create({
        leadId: lead.id,
        userId: owner,
        type: "whatsapp",
        kind: "billet",
        title: `Enviar o boleto da taxa de matrícula (${brl(Number(payment.amount))}, vence em ${new Date(`${payment.dueDate}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC" })})`,
        dueAt: new Date()
      } as any);
      // eslint-disable-next-line no-await-in-loop
      await payment.update({ reminderTaskId: task.id });
    } catch (err) {
      logger.warn(`Scheduled charge ${payment.id} failed: ${err.message}`);
      // eslint-disable-next-line no-await-in-loop
      await payment.update({ lastError: String(err.message).slice(0, 400), generateAt: new Date(Date.now() + 30 * 60000) });
    }
  }
};
