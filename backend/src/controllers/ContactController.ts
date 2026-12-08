import { getAppTz } from "../helpers/AppTime";
import { contactDigits } from "../helpers/Phone";
import * as Yup from "yup";
import { Request, Response } from "express";
import { getIO } from "../libs/socket";

import ListContactsService, { contactsSearchWhere } from "../services/ContactServices/ListContactsService";
import ContactTag from "../models/ContactTag";
import Tag from "../models/Tag";
import { Op, literal } from "sequelize";
import { csvAsText, csvDay, csvBody } from "../helpers/Csv";
import { roleOf } from "../helpers/Roles";
import { connectionScopeOf, contactScopeWhere } from "../helpers/ConnectionScope";
import { isQueueMode, minimalQueueContact, queueContactIds } from "../helpers/LeadQueue";
import { contactPoloSql, ticketPolosOf } from "../helpers/TicketPoloScope";
import { portable } from "../helpers/sqlDialect";
import { hasContactAccessOrFree } from "../middleware/canAccessContact";
import { RELATIONS, Relation, applyRelation } from "../services/CrmServices/Relation";
import CreateContactService from "../services/ContactServices/CreateContactService";
import ShowContactService from "../services/ContactServices/ShowContactService";
import UpdateContactService from "../services/ContactServices/UpdateContactService";
import DeleteContactService from "../services/ContactServices/DeleteContactService";

import CheckContactNumber from "../services/WbotServices/CheckNumber";
import CheckIsValidContact from "../services/WbotServices/CheckIsValidContact";
import GetProfilePicUrl from "../services/WbotServices/GetProfilePicUrl";
import AppError from "../errors/AppError";
import GetContactService from "../services/ContactServices/GetContactService";
import Contact from "../models/Contact";
import Lead from "../models/Lead";
import Ticket from "../models/Ticket";

type IndexQuery = {
  searchParam: string;
  pageNumber: string;
};

type IndexGetContactQuery = {
  name: string;
  number: string;
};

interface ExtraInfo {
  name: string;
  value: string;
}
interface ContactData {
  name: string;
  number: string;
  email?: string;
  extraInfo?: ExtraInfo[];
}

// The list the person may see: the connection rule (helpers/ConnectionScope) and, for the coordination, only the contacts of its polos
// (a lead there, or a conversation in a queue there) plus the ones in conversations given to it (helpers/TicketPoloScope)
const contactsScopeOf = async (req: Request): Promise<any | null> => {
  const role = roleOf(req.user);
  const me = Number(req.user.id) || 0;
  const byConnection = contactScopeWhere(await connectionScopeOf(me, role), me, await isQueueMode());
  const polos = role === "coordenacao" ? await ticketPolosOf(role, me) : null;
  const byPolo = polos
    ? literal(portable(`(EXISTS (SELECT 1 FROM Tickets mt WHERE mt.contactId = Contact.id AND mt.userId = ${me}) OR ${contactPoloSql(polos, false, "Contact", true)})`))
    : null;
  const parts = [byConnection, byPolo].filter(Boolean);
  return parts.length ? (parts.length === 1 ? parts[0] : { [Op.and]: parts }) : null;
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { searchParam, pageNumber } = req.query as IndexQuery;
  // kind=people: only persons and companies (a group is not somebody to start a conversation with); kind=groups: only groups and communities
  const kind = String((req.query as any).kind || "");

  const { contacts, count, hasMore } = await ListContactsService({
    searchParam,
    pageNumber,
    scope: await contactsScopeOf(req),
    kind: kind === "people" || kind === "groups" ? kind : undefined
  });

  // the people of the common queue (nobody assumed them yet) come as name and number only: no e-mail, no extra information
  if (roleOf(req.user) === "consultor") {
    const queued = await queueContactIds(contacts.map(c => c.id));
    if (queued.size) return res.json({ contacts: contacts.map(c => (queued.has(c.id) ? minimalQueueContact(c) : c)), count, hasMore });
  }
  return res.json({ contacts, count, hasMore });
};

const KIND_LABEL: Record<string, string> = { person: "Pessoa", group: "Grupo", channel: "Canal", business: "Empresa" };
const EXPORT_LIMIT = 100000;

// The list of contacts as a spreadsheet (opens in Excel): the same search as the screen. Groups and channels stay out unless
// asked for (`groups=1`). Management and consultants only: the tutor works with the students, not with the whole list.
export const exportCsv = async (req: Request, res: Response): Promise<Response> => {
  // the spreadsheet of the contacts is the management's (the coordination: the contacts of its polos, by contactsScopeOf), and who took it is logged
  if (!["admin", "coordenacao"].includes(roleOf(req.user))) throw new AppError("ERR_CONTACTS_EXPORT_MANAGERS", 403);
  const searchParam = String(req.query.searchParam || "");
  const withGroups = req.query.groups === "1";
  const { logger } = await import("../utils/logger");
  logger.info(`Planilha de contatos exportada pelo usuário ${req.user.id} (${roleOf(req.user)})`);
  const groupScope = await contactsScopeOf(req);
  const where: any = {
    [Op.and]: [contactsSearchWhere(searchParam), ...(groupScope ? [groupScope] : []), ...(withGroups ? [] : [{ isGroup: false }, { kind: { [Op.in]: ["person", "business"] } }])]
  };

  const rows: Contact[] = [];
  for (let offset = 0; offset < EXPORT_LIMIT; offset += 1000) {
    // eslint-disable-next-line no-await-in-loop
    const page = await Contact.findAll({ where, order: [["id", "ASC"]], limit: 1000, offset });
    rows.push(...page);
    if (page.length < 1000) break;
  }

  // labels of all of them, in one query
  const tagsOf = new Map<number, string[]>();
  for (let i = 0; i < rows.length; i += 2000) {
    const ids = rows.slice(i, i + 2000).map(c => c.id);
    // eslint-disable-next-line no-await-in-loop
    const links = await ContactTag.findAll({ where: { contactId: { [Op.in]: ids } }, attributes: ["contactId", "tagId"], raw: true });
    // eslint-disable-next-line no-await-in-loop
    const tags = await Tag.findAll({ where: { id: { [Op.in]: [...new Set(links.map((l: any) => l.tagId))] } }, attributes: ["id", "name"], raw: true });
    const nameOf = new Map<number, string>(tags.map((t: any) => [t.id, t.name]));
    links.forEach((l: any) => tagsOf.set(l.contactId, [...(tagsOf.get(l.contactId) || []), nameOf.get(l.tagId) || ""].filter(Boolean)));
  }

  const body = csvBody(
    ["Nome", "WhatsApp", "E-mail", "Tipo", "Relação", "Canal", "Etiquetas", "Criado em"],
    rows.map(c => [
      c.name || "",
      csvAsText(c.number),
      c.email || "",
      c.isGroup ? "Grupo" : KIND_LABEL[c.kind] || "Pessoa",
      c.isStaff ? "Equipe" : c.isPersonal ? "Amigo ou pessoal" : "Cliente",
      c.channel || "whatsapp",
      (tagsOf.get(c.id) || []).sort((a, b) => a.localeCompare(b, "pt-BR")).join(", "),
      csvDay(c.createdAt)
    ])
  );
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="contatos-${new Date().toLocaleDateString("en-CA", { timeZone: getAppTz() })}.csv"`);
  return res.send(body);
};

export const getContact = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { name, number } = req.body as IndexGetContactQuery;

  const contact = await GetContactService({
    name,
    number
  });
  // looking a number up never hands over a contact of somebody else's work (another polo, another consultant)
  if (!(await hasContactAccessOrFree(req, contact.id))) throw new AppError("ERR_NO_PERMISSION", 403);

  return res.status(200).json(contact);
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const newContact: ContactData = req.body;
  // typed with spaces, hyphens, brackets or "+": only the digits are kept (the old code removed just the first space and hyphen,
  // so "55 69 99297-9581" was refused)
  newContact.number = contactDigits(newContact.number);
  if (!String(newContact.name || "").trim()) throw new AppError("ERR_FIELD_REQUIRED_name");
  if (newContact.number.length < 8) throw new AppError("ERR_CONTACT_NUMBER_INVALID");

  await CheckIsValidContact(newContact.number);
  const validNumber: any = await CheckContactNumber(newContact.number);

  const profilePicUrl = await GetProfilePicUrl(validNumber);

  let name = newContact.name;
  let number = validNumber;
  let email = newContact.email;
  let extraInfo = newContact.extraInfo;

  const contact = await CreateContactService({
    name,
    number,
    email,
    extraInfo,
    profilePicUrl
  });

  const io = getIO();
  io.emit("contact", {
    action: "create",
    contact
  });

  return res.status(200).json(contact);
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { contactId } = req.params;

  const contact = await ShowContactService(contactId);
  // the person of the common queue, before it is assumed: only name and number
  if ((req as any).contactInQueue) return res.status(200).json(minimalQueueContact(contact));

  return res.status(200).json(contact);
};

export const update = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const contactData: ContactData = req.body;
  if (contactData.number !== undefined && contactData.number !== null) {
    contactData.number = contactDigits(contactData.number);
    if (contactData.number.length < 8) throw new AppError("ERR_CONTACT_NUMBER_INVALID");
  }

  const { contactId } = req.params;

  // the number is only checked at WhatsApp when it changed: renaming a contact must work with the number disconnected
  const current = await Contact.findByPk(contactId, { attributes: ["id", "number"] });
  if (!current) throw new AppError("ERR_NO_CONTACT_FOUND", 404);
  if (contactData.number && String(contactData.number) !== String(current.number)) {
    await CheckIsValidContact(contactData.number);
  }

  const contact = await UpdateContactService({ contactData, contactId });

  const io = getIO();
  io.emit("contact", {
    action: "update",
    contact
  });

  return res.status(200).json(contact);
};

export const remove = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { contactId } = req.params;

  await DeleteContactService(contactId);

  const io = getIO();
  io.emit("contact", {
    action: "delete",
    contactId
  });

  return res.status(200).json({ message: "Contact deleted" });
};

// Marks a person as part of the team (employee), with or without a login. A team member's conversations and
// leads never count in statistics or the CRM funnel; the conversation itself stays as it is.
export const setStaff = async (req: Request, res: Response): Promise<Response> => {
  const contact = await Contact.findByPk(req.params.contactId);
  if (!contact) throw new AppError("ERR_NO_CONTACT_FOUND", 404);
  if (contact.isGroup) throw new AppError("ERR_STAFF_GROUP", 400);
  const isStaff = Boolean(req.body.isStaff);
  // taking the mark off a team member makes them a customer again; a friend is not touched by this
  if (isStaff) await applyRelation(contact, "staff");
  else if (contact.isStaff) await applyRelation(contact, "customer");
  return res.status(200).json(contact);
};

// Who the person is for us: customer, friend/family or team. A friend or a team member leaves the CRM funnel and the numbers.
export const setRelation = async (req: Request, res: Response): Promise<Response> => {
  const contact = await Contact.findByPk(req.params.contactId);
  if (!contact) throw new AppError("ERR_NO_CONTACT_FOUND", 404);
  if (contact.isGroup) throw new AppError("ERR_STAFF_GROUP", 400);
  const relation = String(req.body.relation) as Relation;
  if (!RELATIONS.includes(relation)) throw new AppError("ERR_INVALID_PARAMETER", 400);
  await applyRelation(contact, relation);
  return res.status(200).json(contact);
};

// A group of a WhatsApp Community: it goes to the Comunidades view and stays out of the customer numbers. Marked by hand
// when the automatic detection did not tell (or to take it back).
export const setCommunity = async (req: Request, res: Response): Promise<Response> => {
  const contact = await Contact.findByPk(req.params.contactId);
  if (!contact) throw new AppError("ERR_NO_CONTACT_FOUND", 404);
  if (!contact.isGroup) throw new AppError("ERR_COMMUNITY_NOT_GROUP", 400);
  const community = Boolean(req.body.community);
  await contact.update({ kind: community ? "community" : "group", ...(community ? {} : { communityRole: null, communityId: null, parentGroupId: null }), ...(req.body.readOnly !== undefined ? { readOnly: Boolean(req.body.readOnly) } : {}) });
  getIO().emit("contact", { action: "update", contact });
  return res.status(200).json(contact);
};

// "Does not need an answer": the person (a notice, a broadcast) stops showing in the dashboard's "no answer" list
export const setNoReply = async (req: Request, res: Response): Promise<Response> => {
  const contact = await Contact.findByPk(req.params.contactId);
  if (!contact) throw new AppError("ERR_NO_CONTACT_FOUND", 404);
  await contact.update({ noReply: Boolean(req.body.noReply) });
  getIO().emit("contact", { action: "update", contact });
  return res.status(200).json(contact);
};

// "Bloquear contato" (spam) and "Desbloquear": the management or the attendant of a conversation of the contact (ContactServices/BlockContact)
const setBlocked = (blocked: boolean) => async (req: Request, res: Response): Promise<Response> => {
  const { assertMayBlock, setContactBlocked } = await import("../services/ContactServices/BlockContact");
  const contactId = Number(req.params.contactId);
  await assertMayBlock(req, contactId);
  const contact = await setContactBlocked(contactId, blocked, Number(req.user.id));
  return res.status(200).json({ id: contact.id, blockedAt: contact.blockedAt || null, blockedBy: contact.blockedBy || null });
};
export const block = setBlocked(true);
export const unblock = setBlocked(false);

// the contact panel (like the WhatsApp profile): the picture read now and the "recado" of the person
export const profile = async (req: Request, res: Response): Promise<Response> => {
  const contact = await Contact.findByPk(req.params.contactId);
  if (!contact) throw new AppError("ERR_NO_CONTACT_FOUND", 404);
  const { readProfileNow } = await import("../workers/ProfilePicSync");
  const result = await readProfileNow(contact);
  return res.json({ ...result, profilePicUrl: contact.profilePicUrl });
};

// LGPD (art. 18), the administrator only: everything the system keeps about this person, as a JSON file
export const exportData = async (req: Request, res: Response): Promise<Response> => {
  const { exportSubject } = await import("../services/ContactServices/DataSubject");
  const data = await exportSubject(Number(req.params.contactId));
  const { logger } = await import("../utils/logger");
  logger.info(`LGPD: dados do contato ${req.params.contactId} exportados pelo usuário ${req.user.id}`);
  res.setHeader("Content-Disposition", `attachment; filename="dados-contato-${Number(req.params.contactId)}.json"`);
  return res.json(data);
};

// LGPD (art. 18), the administrator only: the person's data anonymised for good (typed confirmation "APAGAR")
export const eraseData = async (req: Request, res: Response): Promise<Response> => {
  if (String(req.body?.confirm || "") !== "APAGAR") throw new AppError("ERR_ERASE_CONFIRM", 400);
  const { eraseSubject } = await import("../services/ContactServices/DataSubject");
  const result = await eraseSubject(Number(req.params.contactId), Number(req.user.id));
  getIO().emit("contact", { action: "update", contact: await Contact.findByPk(Number(req.params.contactId)) });
  return res.json(result);
};
