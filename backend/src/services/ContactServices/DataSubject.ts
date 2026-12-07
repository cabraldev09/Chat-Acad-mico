import { Op } from "sequelize";

import Contact from "../../models/Contact";
import Lead from "../../models/Lead";
import Ticket from "../../models/Ticket";
import Message from "../../models/Message";
import Proposal from "../../models/Proposal";
import Payment from "../../models/Payment";
import LeadActivity from "../../models/LeadActivity";
import EnrollmentForm from "../../models/EnrollmentForm";
import Student from "../../models/Student";
import Billet from "../../models/Billet";
import BilletAccessLog from "../../models/BilletAccessLog";
import BilletEvent from "../../models/BilletEvent";
import BilletPayment from "../../models/BilletPayment";
import BilletRefreshRequest from "../../models/BilletRefreshRequest";
import AppError from "../../errors/AppError";
import { logger } from "../../utils/logger";

// THE RIGHTS OF THE PERSON (LGPD, art. 18), at the request of the person, by the administrator only:
//  - export: everything the system keeps about this contact (its leads, proposals, charges, the conversations and the history), as JSON;
//  - erase: the same data is anonymised. The rows stay (the charges are financial records the institution must keep) but nothing in them
//    tells who the person is any more; the files of the conversations are deleted and the contact stops receiving messages.

export const ERASED_NAME = "Titular removido";
const ERASED_TEXT = "[apagado a pedido do titular]";

// What stays of the meta of an activity after the erasure (allow-list): numbers and booleans (ids, counts, "additional"), and the few short words
// that say what happened (who did it, the kind of record, the origin). Every other text (a free remark such as the "Obs." of an enrollment, an
// e-mail, a name, an RGM, a city, a link) is erased. In the record of changes the ids and the origin stay; the values of the fields become "apagado".
const KEEP_TEXT = new Set(["via", "kind", "author", "analysisKind", "source"]);
const NOT_PERSONAL = new Set(["ownerId", "courseId", "source", "stageId", "pipelineId", "poloId"]);
// the meta of an activity with its personal values erased (the same text when there is nothing to erase; an old free text is erased)
export const scrubActivityMeta = (raw: string | null): string | null => {
  if (!raw) return raw;
  let meta: any;
  try { meta = JSON.parse(raw); } catch (e) { return null; }
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return raw;
  let changed = false;
  Object.keys(meta).forEach(k => {
    const v = meta[k];
    if (v === null || typeof v === "number" || typeof v === "boolean") return;
    if (k === "changes" && typeof v === "object" && !Array.isArray(v)) {
      Object.keys(v).forEach(field => {
        if (NOT_PERSONAL.has(field)) return;
        v[field] = { from: v[field]?.from == null ? null : "apagado", to: v[field]?.to == null ? null : "apagado" };
        changed = true;
      });
      return;
    }
    if (typeof v === "string" && KEEP_TEXT.has(k)) return;
    meta[k] = null;
    changed = true;
  });
  return changed ? JSON.stringify(meta) : raw;
};

const subjectOf = async (contactId: number) => {
  const contact = await Contact.findByPk(contactId);
  if (!contact) throw new AppError("ERR_NO_CONTACT_FOUND", 404);
  const leads = await Lead.findAll({ where: { contactId } });
  const leadIds = leads.map(l => l.id);
  const tickets = await Ticket.findAll({ where: { contactId }, attributes: ["id"] });
  return { contact, leads, leadIds, ticketIds: tickets.map(t => t.id) };
};

export const exportSubject = async (contactId: number) => {
  const { contact, leads, leadIds, ticketIds } = await subjectOf(contactId);
  const [proposals, payments, activities, messages] = await Promise.all([
    leadIds.length ? Proposal.findAll({ where: { leadId: { [Op.in]: leadIds } }, order: [["id", "ASC"]] }) : [],
    leadIds.length ? Payment.findAll({ where: { leadId: { [Op.in]: leadIds } }, order: [["id", "ASC"]] }) : [],
    leadIds.length ? LeadActivity.findAll({ where: { leadId: { [Op.in]: leadIds } }, order: [["id", "ASC"]] }) : [],
    ticketIds.length ? Message.findAll({ where: { ticketId: { [Op.in]: ticketIds } } as any, attributes: ["id", "body", "fromMe", "mediaType", "createdAt"], order: [["createdAt", "ASC"]], limit: 50000 }) : []
  ]);
  // ESP-024 S-3: who opened the PDF of the slips of this person (date, role, route: ids only, no name of who opened)
  const students = leadIds.length ? await Student.findAll({ where: { leadId: { [Op.in]: leadIds } } as any, attributes: ["id"] }) : [];
  const billets = students.length ? await Billet.findAll({ where: { studentId: { [Op.in]: students.map(s => s.id) } } as any, attributes: ["id"] }) : [];
  const accesses = billets.length ? await BilletAccessLog.findAll({ where: { billetId: { [Op.in]: billets.map(b => b.id) } } as any, order: [["id", "ASC"]] }) : [];
  return {
    geradoEm: new Date().toISOString(),
    contato: { nome: contact.name, numero: contact.number, email: contact.email || null, criadoEm: contact.createdAt },
    leads: leads.map(l => ({
      id: l.id, nome: l.name, telefone: l.phone, email: l.email, cpf: l.cpf || null, rgm: l.rgm || null, cidade: l.city, estado: l.state,
      origem: l.source, observacoes: l.notes || null, criadoEm: l.createdAt, matriculadoEm: l.enrolledAt || null
    })),
    propostas: proposals.map(p => ({ id: p.id, criadaEm: p.createdAt, nome: (p as any).recipientName || null, cpf: (p as any).recipientCpf || null, telefone: (p as any).recipientPhone || null })),
    cobrancas: payments.map(p => ({ id: p.id, valor: Number(p.amount), situacao: p.status, criadaEm: p.createdAt, pagaEm: p.paidAt || null, descricao: p.description })),
    historico: activities.map(a => ({ em: a.createdAt, texto: a.body })),
    acessosAosBoletos: accesses.map(a => ({ em: a.at, acao: a.action, papel: a.role, rota: a.route, canal: a.channel })),
    mensagens: messages.map(m => ({ em: m.createdAt, deQuem: m.fromMe ? "instituição" : "pessoa", tipo: m.mediaType, texto: m.body }))
  };
};

// the log of who opened the PDF of a slip (BilletAccessLog) has IDS only (no name, RGM, CPF or amount), so erasing the person leaves nothing about
// them in it; its lines stay as the audit of the system for the 12 months (ESP-024 S-3)
export const eraseSubject = async (contactId: number, userId: number): Promise<{ leads: number; messages: number; files: number }> => {
  const { contact, leads, leadIds, ticketIds } = await subjectOf(contactId);
  // the files of the conversations (pictures, audios, documents) are deleted from the disk
  const media = ticketIds.length
    ? (await Message.findAll({ where: { ticketId: { [Op.in]: ticketIds }, mediaUrl: { [Op.ne]: null } } as any, attributes: ["id", "mediaUrl"] })).map(m => String(m.getDataValue("mediaUrl") || "")).filter(Boolean)
    : [];
  const [messages] = ticketIds.length
    ? await Message.update({ body: ERASED_TEXT, mediaUrl: null, bodyPurgedAt: new Date() } as any, { where: { ticketId: { [Op.in]: ticketIds } } as any })
    : [0];
  for (const lead of leads) {
    // O-4: also the city and the state, the custom fields (the API v1 returns them), the hash of the CPF (it still identifies the person) and the
    // free texts of the funnel (motivation, the service tip and the recovery notes)
    lead.set({ name: ERASED_NAME, phone: null, email: null, cpf: null, cpfHash: null, rgm: null, notes: null, lostNote: null, rgmSuggested: null, city: null, state: null, customFields: {}, motivation: null, serviceTip: null, recoveryObjection: null, recoveryReason: null, recoveryPending: null } as any);
    // eslint-disable-next-line no-await-in-loop
    await lead.save();
  }
  if (leadIds.length) {
    await LeadActivity.update({ body: ERASED_TEXT } as any, { where: { leadId: { [Op.in]: leadIds } } as any });
    // X-2: the record of changes (meta.changes: name, e-mail, city, custom fields, before and after) and the personal values kept in the
    // meta of the history (the e-mail of the student's access) lose their values too; which field changed, and when, stays
    const withMeta = await LeadActivity.findAll({ where: { leadId: { [Op.in]: leadIds }, meta: { [Op.ne]: null } } as any, attributes: ["id", "meta"] });
    for (const a of withMeta) {
      const scrubbed = scrubActivityMeta(a.meta);
      // eslint-disable-next-line no-await-in-loop
      if (scrubbed !== a.meta) await LeadActivity.update({ meta: scrubbed } as any, { where: { id: a.id } });
    }
    const proposals = await Proposal.findAll({ where: { leadId: { [Op.in]: leadIds } } });
    for (const p of proposals) {
      p.set({ recipientName: null, recipientCpf: null, recipientPhone: null } as any);
      // eslint-disable-next-line no-await-in-loop
      await p.save();
    }
    await Payment.update({ description: "Taxa de matrícula" } as any, { where: { leadId: { [Op.in]: leadIds } } as any });
    const forms = await EnrollmentForm.findAll({ where: { leadId: { [Op.in]: leadIds } } });
    const { eraseForm } = await import("../CrmServices/EnrollmentForm");
    // eslint-disable-next-line no-await-in-loop
    for (const form of forms) await eraseForm(form, userId).catch(err => logger.warn(`LGPD: ficha ${form.id} não apagada: ${err}`));
    const { addActivity } = await import("../CrmServices/LeadCore");
    // eslint-disable-next-line no-await-in-loop
    for (const id of leadIds) await addActivity(id, userId, "system", "Dados pessoais apagados a pedido do titular (LGPD).").catch(() => undefined);
  }
  // ESP-024 (1b): the free texts written about the slips of this person (the reason of a payment, of "em análise", of a cancel, of an undone
  // payment, and the trail of each change) may carry something about them: they become "[apagado a pedido do titular]". Which change happened,
  // by whom and when stays (financial record and audit).
  const students = leadIds.length ? await Student.findAll({ where: { leadId: { [Op.in]: leadIds } } as any, attributes: ["id"] }) : [];
  const billetIds = students.length ? (await Billet.findAll({ where: { studentId: { [Op.in]: students.map(s => s.id) } } as any, attributes: ["id"] })).map(b => b.id) : [];
  if (billetIds.length) {
    for (const column of ["paidNote", "holdReason", "canceledReason"]) {
      // eslint-disable-next-line no-await-in-loop
      await Billet.update({ [column]: ERASED_TEXT } as any, { where: { id: { [Op.in]: billetIds }, [column]: { [Op.ne]: null } } as any });
    }
    // the mark "sem boleto" with the reason "outro" keeps the text typed by the administrator in checkReason ("sem boleto: <texto>")
    await Billet.update({ checkReason: `sem boleto: ${ERASED_TEXT}` } as any, { where: { id: { [Op.in]: billetIds }, noBilletReason: "outro" } as any });
    await BilletEvent.update({ reason: ERASED_TEXT } as any, { where: { billetId: { [Op.in]: billetIds }, reason: { [Op.ne]: null } } as any });
    await BilletPayment.update({ undoneReason: ERASED_TEXT } as any, { where: { billetId: { [Op.in]: billetIds }, undoneReason: { [Op.ne]: null } } as any });
  }
  // ESP-024 4b: the reason typed in a request of a new 2nd copy of a slip of this person
  const studentsOfSubject = leadIds.length ? await Student.findAll({ where: { leadId: { [Op.in]: leadIds } } as any, attributes: ["id"] }) : [];
  const slipsOfSubject = studentsOfSubject.length ? (await Billet.findAll({ where: { studentId: { [Op.in]: studentsOfSubject.map(x => x.id) } } as any, attributes: ["id"] })).map(b => b.id) : [];
  if (slipsOfSubject.length) await BilletRefreshRequest.update({ reason: ERASED_TEXT } as any, { where: { billetId: { [Op.in]: slipsOfSubject }, reason: { [Op.ne]: null } } as any });
  // what the comments of the Instagram and of the Pages kept about the person (the number of the contact is their id on the network)
  const { eraseCommentsOf } = await import("../ChannelServices/CommentPrivacy");
  await eraseCommentsOf([contact.number, contact.lid]).catch(err => logger.warn(`LGPD: comentários do contato ${contact.id} não apagados: ${err}`));
  // the contact stays (the conversations point to it) without anything that tells who the person is, and never receives a message again
  contact.set({ name: ERASED_NAME, email: "", number: `apagado-${contact.id}`, lid: null, profilePicUrl: null, optOut: true, noReply: true } as any);
  await contact.save();
  const { removeFiles } = await import("../SystemServices/ContentRetention");
  const files = await removeFiles(media).catch(() => 0);
  logger.info(`LGPD: dados do contato ${contact.id} apagados pelo usuário ${userId} (${leadIds.length} lead(s), ${messages} mensagem(ns), ${files} arquivo(s))`);
  return { leads: leadIds.length, messages, files };
};
