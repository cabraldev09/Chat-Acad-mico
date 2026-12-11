import { searchSql } from "../helpers/Search";
import { Request, Response } from "express";
import fs from "fs";
import path from "path";
import { Op, literal } from "sequelize";

import { PUBLIC_DIR } from "../config/paths";
import AppError from "../errors/AppError";
import { isManagerRole, roleOf } from "../helpers/Roles";
import Course from "../models/Course";
import CourseRegulation from "../models/CourseRegulation";
import Contact from "../models/Contact";
import CommercialGrade from "../models/CommercialGrade";
import { assertTicketAccess } from "../middleware/canAccessTicket";
import ShowTicketService from "../services/TicketServices/ShowTicketService";
import { assertWindowOpen, connectionWindows, ticketFromTarget } from "../helpers/ChatTarget";
import SendWhatsAppMedia from "../services/WbotServices/SendWhatsAppMedia";
import SendWhatsAppMessage from "../services/WbotServices/SendWhatsAppMessage";
import { gradePath, gradeView, importDefaultGrades, publishGrade, removeGrade } from "../analysis/Grades";
import { gradeSummaryOf } from "../analysis/services/commercial-grades/reader";
import { safeStoredName } from "../helpers/SafeFile";
import { withoutGradeTitle } from "../services/CommercialServices/GradeChoice";

const manager = (req: Request): boolean => isManagerRole(roleOf(req.user));
const mustManage = (req: Request): void => {
  if (!manager(req)) throw new AppError("ERR_NO_PERMISSION", 403);
};

const load = async (id: string): Promise<CommercialGrade> => {
  const g = await CommercialGrade.findByPk(id);
  if (!g) throw new AppError("Grade não encontrada.", 404);
  return g;
};

// the rule the team registered for each course (by name, as the grade names it), so the grade shows the same percentage the agent says
const plainName = (s: string): string => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s*\(.*\)\s*$/, "").replace(/\s+/g, " ").trim();
const rulesByCourse = async (): Promise<Map<string, CourseRegulation>> => {
  const [courses, rules] = await Promise.all([Course.findAll({ where: { active: true } as any, attributes: ["id", "name"] }), CourseRegulation.findAll({ where: { intakeTerm: null } as any })]);
  const byId = new Map(rules.map(r => [r.courseId, r]));
  const out = new Map<string, CourseRegulation>();
  courses.forEach(c => { const r = byId.get(c.id); if (r && !out.has(plainName(c.name))) out.set(plainName(c.name), r); });
  return out;
};

// Everyone who works with candidates reads the catalog (the team consults it while chatting)
export const index = async (req: Request, res: Response): Promise<Response> => {
  const and: any[] = [];
  const q = String(req.query.search || "").trim();
  if (q) {
    // the search of the whole system (helpers/Search): "administracao" finds "Administração", the words in any order
    const cond = searchSql(q, ['"CommercialGrade"."courseName"', '"CommercialGrade"."knowledgeArea"', '"CommercialGrade"."degree"']);
    if (cond) and.push(literal(cond));
  }
  if (req.query.degree) and.push({ degree: String(req.query.degree) });
  if (req.query.area) and.push({ knowledgeArea: String(req.query.area) });
  if (req.query.modality) and.push({ modality: String(req.query.modality) });
  const rows = await CommercialGrade.findAll({ where: and.length ? { [Op.and]: and } : {}, order: [["courseName", "ASC"]] });
  const facets = await CommercialGrade.findAll({ attributes: ["degree", "knowledgeArea", "modality"], raw: true });
  const uniq = (key: "degree" | "knowledgeArea" | "modality") => [...new Set(facets.map((f: any) => f[key]).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), "pt-BR"));
  const rules = await rulesByCourse();
  // the ready WhatsApp text goes with each grade: the card shows it, with copy and send
  return res.json({ grades: rows.map(g => gradeView(g, true, rules.get(plainName(g.courseName)) || null)), degrees: uniq("degree"), areas: uniq("knowledgeArea"), modalities: uniq("modality") });
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const g = await load(req.params.id);
  return res.json(gradeView(g, true, (await rulesByCourse()).get(plainName(g.courseName)) || null));
};

// the PDF itself, behind the login
export const file = async (req: Request, res: Response): Promise<void> => {
  const g = await load(req.params.id);
  const p = gradePath(g);
  if (!fs.existsSync(p)) throw new AppError("O PDF desta grade não está mais disponível. Envie o arquivo de novo.", 410);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(`${g.courseName}.pdf`)}`);
  fs.createReadStream(p).pipe(res);
};

// one or several PDFs (batch): "upsert" updates the matrix of the same course instead of refusing it
export const store = async (req: Request, res: Response): Promise<Response> => {
  mustManage(req);
  const files = ((req as any).files as Express.Multer.File[] | undefined) || [];
  if (!files.length) throw new AppError("Selecione ao menos 1 arquivo PDF.", 400);
  const upsert = String(req.body?.mode || "") === "upsert" || files.length > 1;
  const results: Array<{ name: string; ok: boolean; message: string; id?: number; action?: string; warning?: boolean }> = [];
  try {
    for (const f of files) {
      try {
        // one file in memory at a time (they wait on disk, see analysisRoutes)
        // eslint-disable-next-line no-await-in-loop
        const bytes = f.buffer || (await fs.promises.readFile(f.path));
        // eslint-disable-next-line no-await-in-loop
        const r = await publishGrade({ bytes, filename: f.originalname.replace(/[\\/:*?"<>|]/g, "_"), userId: Number(req.user.id), upsert });
        results.push({ name: f.originalname, ok: true, message: r.message, id: r.id, action: r.action, warning: r.warning });
      } catch (err) {
        results.push({ name: f.originalname, ok: false, message: err instanceof AppError ? err.message : "Não foi possível ler este PDF." });
      }
    }
  } finally {
    files.forEach(f => { if (f.path) fs.unlink(f.path, () => undefined); });
  }
  const failed = results.filter(r => !r.ok).length;
  return res.status(failed === results.length ? 400 : 201).json({ results, created: results.filter(r => r.action === "created").length, updated: results.filter(r => r.action === "updated").length, unchanged: results.filter(r => r.action === "unchanged").length, failed });
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  mustManage(req);
  await removeGrade(await load(req.params.id));
  return res.status(204).end();
};

// reads every stored matrix again with the current reader (the text for the students and the internships are rebuilt)
export const refresh = async (req: Request, res: Response): Promise<Response> => {
  mustManage(req);
  const { refreshGrades } = await import("../analysis/Grades");
  return res.json(await refreshGrades());
};

export const importDefaults = async (req: Request, res: Response): Promise<Response> => {
  mustManage(req);
  return res.json(await importDefaultGrades());
};

// before sending: through which connections can this contact be written to now (the official API only inside the 24 h window)
export const windows = async (req: Request, res: Response): Promise<Response> => {
  const contact = await Contact.findByPk(Number(req.query.contactId), { attributes: ["id", "name", "isGroup", "channel"] });
  if (!contact) throw new AppError("Contato não encontrado.", 404);
  if (contact.isGroup) return res.json({ connections: [] });
  return res.json({ connections: await connectionWindows(contact, Number(req.user.id)) });
};

const CAPTION_LIMIT = 1000;

// Sends the matrix into a conversation: the summary text and/or the PDF, through the same safe path as any message
export const send = async (req: Request, res: Response): Promise<Response> => {
  const g = await load(req.params.id);
  // a contact was chosen (not a conversation): its open conversation is used, or one is opened for the person
  // a grade has nothing personal in it: it may go to a group too (through the QR connection where the group lives)
  const ticketId = await ticketFromTarget(req, req.body || {}, { allowGroups: true });
  const wantSummary = req.body?.summary !== false;
  const wantPdf = req.body?.pdf !== false;
  if (!wantSummary && !wantPdf) throw new AppError("Escolha enviar o resumo, o PDF ou os dois.", 400);
  await assertTicketAccess(req, ticketId, "send");
  const ticket = await ShowTicketService(ticketId);
  if (ticket.status === "closed") throw new AppError("Só é possível enviar para conversas abertas.", 400);
  await assertWindowOpen(ticket, await Contact.findByPk(ticket.contactId, { attributes: ["id", "name", "isGroup", "channel"] }) as Contact, Number(req.user.id));
  // with the PDF, the summary goes as its description (one message, like attaching a document with a caption);
  // a caption has a size limit, so a longer text goes first as its own message
  const summary = wantSummary ? gradeSummaryOf(g).trim() : "";
  const asCaption = wantPdf && summary.length > 0 && summary.length <= CAPTION_LIMIT && !summary.includes("{{");
  // with the PDF, the course is the name of the file: the caption starts with the duration, not with the course's name again
  const captionText = asCaption ? withoutGradeTitle(summary) : summary;
  if (summary && !asCaption) await SendWhatsAppMessage({ body: summary, ticket });
  if (wantPdf) {
    const source = gradePath(g);
    if (!fs.existsSync(source)) throw new AppError("O PDF desta grade não está mais disponível.", 410);
    // SendWhatsAppMedia consumes the file it sends: hand it a copy
    // the copy carries the course's name ("Administração (Bacharelado)~k3F9a.pdf"): the lead and the conversation see the course, not a code
    const copyName = safeStoredName(`${g.courseName || "Grade do curso"}.pdf`, "application/pdf");
    fs.copyFileSync(source, path.join(PUBLIC_DIR, copyName));
    await SendWhatsAppMedia({
      media: { filename: copyName, originalname: `${g.courseName}.pdf`.replace(/[\\/:*?"<>|]/g, "_"), mimetype: "application/pdf", path: path.join(PUBLIC_DIR, copyName) } as Express.Multer.File,
      ticket,
      body: asCaption ? captionText : "",
      displayName: `${g.courseName}.pdf`.replace(/[\\/:*?"<>|]/g, "_")
    });
  }
  // counted for the management: who sent which grade to which lead
  try {
    const Lead = (await import("../models/Lead")).default;
    const { addActivity } = await import("../services/CrmServices/LeadCore");
    const lead = await Lead.findOne({ where: { contactId: ticket.contactId }, attributes: ["id"], order: [["updatedAt", "DESC"]] });
    if (lead) await addActivity(lead.id, Number(req.user.id), "grade_sent", `Grade enviada: ${g.courseName}`);
  } catch (err) {
    // the grade went out; only the count is lost
  }
  return res.json({ ok: true });
};
