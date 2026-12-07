import fs from "fs";
import { Request, Response } from "express";
import { Op } from "sequelize";

import AppError from "../errors/AppError";
import Billet from "../models/Billet";
import BilletBatch from "../models/BilletBatch";
import BilletCycle from "../models/BilletCycle";
import Polo from "../models/Polo";
import Student from "../models/Student";
import User from "../models/User";
import { assertPolo, callerIsApprover, readablePolos } from "../services/BilletServices/Access";
import * as Batch from "../services/BilletServices/Batch";
import * as Cycle from "../services/BilletServices/Cycle";
import * as OptIn from "../services/BilletServices/OptIn";
import * as Relation from "../services/BilletServices/Relation";
import * as Selection from "../services/BilletServices/Selection";
import * as Summary from "../services/BilletServices/Summary";
import { MAX_FILES_PER_IMPORT, MAX_PDF_BYTES } from "../services/BilletServices/Parse";
import * as Settings from "../services/BilletServices/Settings";
import { logAccess, stateContext, stateView } from "../services/BilletServices/Status";
import * as Pay from "../services/BilletServices/Pay";
import * as Validity from "../services/BilletServices/Validity";
import { officialNumbersOf } from "../services/BilletServices/Desk";
import * as SecondCopy from "../services/BilletServices/SecondCopy";
import BilletEvent from "../models/BilletEvent";
import BilletAccessLog from "../models/BilletAccessLog";
import * as Templates from "../services/BilletServices/Templates";
import * as QrPanel from "../services/BilletServices/QrPanel";
import * as QrQueue from "../services/BilletServices/QrQueue";
import * as QrSettings from "../services/BilletServices/QrSettings";
import Message from "../models/Message";
import { roleOf } from "../helpers/Roles";
import { currentPlan } from "../helpers/InstallPlan";
import { getIO } from "../libs/socket";

// Área "Boletos" (ESP-021): the routes are in routes/billetRoutes.ts with their guards; here every id is checked against the polos the caller
// reads (another polo = 404). Nothing here sends a message: a batch is only made, sent for approval and decided.
const uid = (req: Request): number => Number(req.user.id);
const isAdmin = (req: Request): boolean => roleOf(req.user as any) === "admin";
const num = (v: unknown): number => Number(v);

// one entry of a .zip read with a cut: past `max` bytes it stops inflating and returns max + 1 bytes (the PDF is then refused as too big)
export const cappedEntry = (entry: any, max: number): Promise<Buffer> => new Promise((resolve, reject) => {
  const chunks: Buffer[] = [];
  let total = 0;
  let done = false;
  const stream = entry.nodeStream("nodebuffer");
  stream.on("data", (c: Buffer) => {
    if (done) return;
    total += c.length;
    if (total > max) {
      done = true;
      if (typeof stream.pause === "function") stream.pause();
      resolve(Buffer.alloc(max + 1));
      return;
    }
    chunks.push(c);
  });
  stream.on("error", (err: Error) => { if (!done) { done = true; reject(err); } });
  stream.on("end", () => { if (!done) { done = true; resolve(Buffer.concat(chunks)); } });
});

// the temporary files of multer are written BEFORE the controller: whatever happens in the route (a cycle, a student or a slip of another
// polo, a polo not selected, any error), they are erased at the end (SEGURANCA, auditoria #316 D)
const dropUploads = (req: Request): void => {
  const all = (req as any).files;
  const list: any[] = Array.isArray(all) ? all : all && typeof all === "object" ? Object.values(all).flat() : [];
  if ((req as any).file) list.push((req as any).file);
  list.forEach(f => { if (f?.path) { try { fs.unlinkSync(f.path); } catch (e) { /* already gone */ } } });
};
const withUploads = (fn: (req: Request, res: Response) => Promise<Response>) => async (req: Request, res: Response): Promise<Response> => {
  try {
    return await fn(req, res);
  } finally {
    dropUploads(req);
  }
};


// the cycle of a polo SELECTED for the month (2B): the selection is what makes the cycle (Selection.saveSelection). A polo not selected is
// refused before anything is written: no empty cycle is ever made by a refused call (auditoria final #316, item 2)
const cycleFrom = async (req: Request): Promise<BilletCycle> => {
  const month = String(req.params.month || "");
  const poloId = num(req.params.poloId);
  if (!Cycle.isMonth(month) || !Number.isInteger(poloId)) throw new AppError("ERR_BILLET_MONTH", 400);
  await assertPolo(req, poloId);
  const found = await BilletCycle.findOne({ where: { month, poloId } });
  if (!found || !found.selected) throw new AppError("ERR_BILLET_POLO_NOT_SELECTED", 400);
  return found;
};
// an id that is not a number is "not found" (never a query with NaN)
const idOf = (v: unknown): number => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new AppError("ERR_NOT_FOUND", 404);
  return n;
};
const billetFrom = async (req: Request): Promise<Billet> => {
  const b = await Billet.findByPk(idOf(req.params.id));
  if (!b) throw new AppError("ERR_NOT_FOUND", 404);
  await assertPolo(req, b.poloId);
  return b;
};
const batchFrom = async (req: Request): Promise<BilletBatch> => {
  const b = await BilletBatch.findByPk(idOf(req.params.id));
  if (!b) throw new AppError("ERR_NOT_FOUND", 404);
  await assertPolo(req, b.poloId);
  return b;
};
const studentFrom = async (req: Request, id: unknown): Promise<Student> => {
  const s = await Student.findByPk(idOf(id));
  if (!s) throw new AppError("ERR_NOT_FOUND", 404);
  await assertPolo(req, s.poloId);
  return s;
};

// ---- the area: the polos the caller reads, and who the caller is in it
export const overview = async (req: Request, res: Response): Promise<Response> => {
  const polos = await readablePolos(req);
  const list = await Polo.findAll({ where: { active: true, ...(polos === null ? {} : { id: { [Op.in]: polos.length ? polos : [0] } }) } as any, attributes: ["id", "name", "code", "siaaCode"], order: [["name", "ASC"]] });
  const batches = await BilletBatch.findAll({
    where: { status: { [Op.in]: ["rascunho", "aguardando", "aprovado", "recusado", "pausado"] }, ...(polos === null ? {} : { poloId: { [Op.in]: polos.length ? polos : [0] } }) } as any,
    order: [["updatedAt", "DESC"]], limit: 50
  });
  const cycles = new Map((await BilletCycle.findAll({ where: { id: batches.map(b => b.cycleId) } as any, attributes: ["id", "month"] })).map(c => [c.id, c.month]));
  return res.json({
    polos: list.map(p => ({ id: p.id, name: p.name, code: p.code, siaaCode: p.siaaCode || "" })),
    me: { admin: isAdmin(req), approver: await callerIsApprover(req), coordination: polos !== null && !isAdmin(req) },
    batches: batches.map(b => ({ id: b.id, poloId: b.poloId, month: cycles.get(b.cycleId) || null, kind: b.kind, status: b.status, students: b.summary?.students || 0, totalCents: b.summary?.totalCents || 0, submittedAt: b.submittedAt }))
  });
};

// ---- Parte 1: the cycle of a polo in a month
export const showCycle = async (req: Request, res: Response): Promise<Response> => {
  const month = String(req.params.month || "");
  const poloId = num(req.params.poloId);
  if (!Cycle.isMonth(month) || !Number.isInteger(poloId)) throw new AppError("ERR_BILLET_MONTH", 400);
  await assertPolo(req, poloId);
  const found = await BilletCycle.findOne({ where: { month, poloId } });
  // reading never creates a cycle: a month with nothing yet answers empty (the administrator starts it by importing)
  // ESP-024 1b: whether the actions on the payment are on (the key), so the screen offers them only when they work (not a 409)
  const paymentActionsEnabled = await Settings.switchOn("billets_payment_check_enabled");
  if (!found) return res.json({ cycle: null, month, poloId, paymentActionsEnabled });
  const view = await Cycle.cycleView(found);
  const batches = await BilletBatch.findAll({ where: { cycleId: found.id } as any, order: [["id", "DESC"]] });
  return res.json({ ...view, paymentActionsEnabled, batches: batches.map(b => ({ id: b.id, kind: b.kind, status: b.status, students: b.summary?.students || 0, totalCents: b.summary?.totalCents || 0 })) });
};

// ---- 2B: the polos of the month and which of them enter the sending (only the administrator selects; nothing selected at first)
export const monthPolos = async (req: Request, res: Response): Promise<Response> => {
  return res.json(await Selection.monthPolos(String(req.params.month || ""), await readablePolos(req)));
};
export const monthSummary = async (req: Request, res: Response): Promise<Response> => {
  return res.json(await Summary.monthSummary(String(req.params.month || ""), await readablePolos(req)));
};
export const saveSelection = async (req: Request, res: Response): Promise<Response> => {
  const month = String(req.params.month || "");
  await Selection.saveSelection(month, req.body?.poloIds, uid(req));
  return res.json(await Selection.monthPolos(month, await readablePolos(req)));
};

// the semester of a cycle comes from its month (01–06 → /1, 07–12 → /2), a default: the administrator adjusts it while no relation came
export const saveCycleTerm = async (req: Request, res: Response): Promise<Response> => {
  const cycle = await cycleFrom(req);
  await Selection.saveTerm(cycle, req.body?.term, uid(req));
  return res.json(await Selection.monthPolos(cycle.month, await readablePolos(req)));
};

// the relation of the SIAA (WACDREL19) as the browser read it: only JSON (no file, no multer, SEGURANCA U-01/U-04); everything checked again
export const importStatuses = async (req: Request, res: Response): Promise<Response> => {
  if (!req.is("application/json")) throw new AppError("ERR_BILLET_IMPORT_JSON", 415);
  const cycle = await cycleFrom(req);
  return res.json(await Relation.importRelation(cycle, req.body || {}, uid(req)));
};

// "sem boleto" (with the reason) and "anexar PDF" on the row of one student of the cycle
export const noBillet = async (req: Request, res: Response): Promise<Response> => {
  const cycle = await cycleFrom(req);
  const student = await studentFrom(req, req.params.studentId);
  Cycle.assertSelected(cycle);
  const row = await Cycle.markNoBillet(cycle, student, req.body || {}, uid(req));
  return res.json({ id: row.id });
};
export const studentPdf = withUploads(async (req: Request, res: Response): Promise<Response> => {
  const cycle = await cycleFrom(req);
  const student = await studentFrom(req, req.params.studentId);
  Cycle.assertSelected(cycle);
  const files = await filesOfRequest(req);
  if (files.length !== 1) throw new AppError("ERR_BILLET_NO_FILES", 400);
  const row = await Cycle.attachStudentPdf(cycle, student, files[0], uid(req));
  return res.json({ id: row.id, check: row.checkStatus, reason: row.checkReason });
});

export const adjustStudent = async (req: Request, res: Response): Promise<Response> => {
  const student = await studentFrom(req, req.params.studentId);
  const v = req.body?.active;
  const value = v === true || v === false ? v : null;
  await Cycle.adjustActive(student, value, String(req.body?.note || ""), uid(req));
  return res.json({ ok: true });
};

// many PDFs or one .zip (only by the screen, with the login of the administrator; never by the token of the API, SEGURANCA B-14)
const filesOfRequest = async (req: Request): Promise<Cycle.ImportFile[]> => {
  const uploads: any[] = ((req as any).files || []) as any[];
  const out: Cycle.ImportFile[] = [];
  try {
    for (const f of uploads) {
      const name = String(f.originalname || "");
      if (/\.zip$/i.test(name)) {
        const JSZip = (await import("jszip")).default;
        // eslint-disable-next-line no-await-in-loop
        const zip = await JSZip.loadAsync(fs.readFileSync(f.path));
        const entries = Object.values(zip.files).filter(e => !e.dir && /\.pdf$/i.test(e.name) && !/(^|\/)__MACOSX\//.test(e.name));
        if (out.length + entries.length > MAX_FILES_PER_IMPORT) throw new AppError("ERR_BILLET_TOO_MANY_FILES", 400);
        for (const e of entries) {
          // the real size, not the one the zip declares (a zip bomb may declare less): the entry is read as a stream and cut past the limit
          // eslint-disable-next-line no-await-in-loop
          out.push({ name: e.name, bytes: await cappedEntry(e, MAX_PDF_BYTES) });
        }
      } else {
        out.push({ name, bytes: fs.readFileSync(f.path) });
      }
    }
  } finally {
    uploads.forEach(f => { try { fs.unlinkSync(f.path); } catch (e) { /* already gone */ } });
  }
  return out;
};

export const importPdfs = withUploads(async (req: Request, res: Response): Promise<Response> => {
  const cycle = await cycleFrom(req);
  Cycle.assertSelected(cycle);
  const files = await filesOfRequest(req);
  return res.json(await Cycle.importPdfs(cycle, files, uid(req)));
});

export const confirm = async (req: Request, res: Response): Promise<Response> => {
  const b = await billetFrom(req);
  await Cycle.confirmBillet(b, req.body || {}, uid(req));
  return res.json({ ok: true });
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const b = await billetFrom(req);
  await Cycle.removeBillet(b, uid(req));
  return res.json({ ok: true });
};

export const charge = async (req: Request, res: Response): Promise<Response> => {
  const cycle = await cycleFrom(req);
  Cycle.assertSelected(cycle);
  const row = await Cycle.markCharge(cycle, idOf(req.body?.studentId), req.body || {}, uid(req));
  return res.json({ id: row.id });
};

export const chargePdf = withUploads(async (req: Request, res: Response): Promise<Response> => {
  const b = await billetFrom(req);
  const cycle = await BilletCycle.findByPk(b.cycleId, { attributes: ["id", "selected"] });
  Cycle.assertSelected(cycle || { selected: false });
  const files = await filesOfRequest(req);
  if (files.length !== 1) throw new AppError("ERR_BILLET_NO_FILES", 400);
  await Cycle.attachChargePdf(b, files[0], uid(req));
  return res.json({ ok: true });
});

// the PDF, only after the check of the polo (administrator, coordination of the polo, approver); never cached
export const pdf = async (req: Request, res: Response): Promise<void> => {
  const b = await billetFrom(req);
  const full = Cycle.pdfOf(b);
  if (!full || !fs.existsSync(full)) throw new AppError("ERR_BILLET_PDF_GONE", 404);
  // S-3: every opening of a PDF is logged (who, role, route, when); a PDF that cannot be logged is not served
  await logAccess(req, b.id, "items/pdf", "viewed");
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", "inline; filename=\"boleto.pdf\"");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  fs.createReadStream(full).pipe(res);
};

// ESP-024 B.4 (PR 4a): whether the slip may go to the student now, with every reason that stops it. A state only: no PDF, no link, no amount.
// "válido" always comes with "pagamento não verificado" (paymentVerified = false). The same readers of the area (another polo = 404).
export const validity = async (req: Request, res: Response): Promise<Response> => {
  const b = await billetFrom(req);
  const v = await Validity.billetValidity(b);
  return res.json({ billetId: v.billetId, valid: v.valid, reasons: v.reasons, labels: v.labels, paymentVerified: v.paymentVerified, effectiveDueDate: v.effectiveDueDate });
};

// ---- Parte 2: the batches
export const createBatch = async (req: Request, res: Response): Promise<Response> => {
  const cycle = await cycleFrom(req);
  const batch = await Batch.createBatch(cycle, String(req.body?.kind || "mensal"), uid(req));
  return res.status(201).json({ id: batch.id });
};

export const showBatch = async (req: Request, res: Response): Promise<Response> => {
  const b = await batchFrom(req);
  // the sample is built with the real data: only the administrator and the approver see it (the coordination reads the counts)
  return res.json(await Batch.batchView(b, isAdmin(req) || (await callerIsApprover(req))));
};

export const removeFromBatch = async (req: Request, res: Response): Promise<Response> => {
  const b = await batchFrom(req);
  await Batch.removeFromBatch(b, idOf(req.params.billetId), uid(req));
  return res.json({ ok: true });
};

export const submitBatch = async (req: Request, res: Response): Promise<Response> => {
  const b = await batchFrom(req);
  await Batch.submitBatch(b, uid(req));
  return res.json({ ok: true, status: b.status });
};

export const cancelBatch = async (req: Request, res: Response): Promise<Response> => {
  const b = await batchFrom(req);
  await Batch.cancelBatch(b, uid(req), String(req.body?.note || ""));
  return res.json({ ok: true });
};

export const decideBatch = async (req: Request, res: Response): Promise<Response> => {
  const b = await batchFrom(req);
  const me = await User.findByPk(uid(req), { attributes: ["id", "email"] });
  const approve = req.body?.approve === true;
  await Batch.decideBatch(b, { id: uid(req), email: me?.email || null }, approve, String(req.body?.note || ""));
  return res.json({ ok: true, status: b.status });
};

// ---- the opt-in of one student (O-01)
export const optIn = async (req: Request, res: Response): Promise<Response> => {
  const s = await studentFrom(req, req.params.studentId);
  if (req.body?.revoke === true) await OptIn.revokeOptIn(s);
  else await OptIn.registerOptIn(s, { source: req.body?.source, note: req.body?.note, docRef: req.body?.docRef }, uid(req));
  return res.json({ ok: true });
};

// ---- the settings (only the administrator; NOT behind the switch of the area, so it can be turned on)
export const settings = async (req: Request, res: Response): Promise<Response> => {
  const term = await OptIn.ensureDraftTerm();
  const switches = Object.fromEntries(await Promise.all(Settings.BILLET_SWITCHES.map(async k => [k, await Settings.switchOn(k)])));
  const switchSources = Object.fromEntries(await Promise.all(Settings.BILLET_SWITCHES.map(async k => [k, await Settings.switchSource(k)])));
  const plan = currentPlan();
  return res.json({
    switches,
    switchSources,
    plan: { id: plan.id, label: plan.label, known: plan.known },
    activeStatuses: await Settings.activeStatuses(),
    parseRules: await Settings.parseRules(),
    defaultParseRules: Settings.DEFAULT_PARSE_RULES,
    templates: await Templates.savedBilletTemplates(),
    templateKinds: Templates.BILLET_TEMPLATE_KINDS,
    templateDrafts: Templates.BILLET_TEMPLATE_DRAFTS,
    approvers: Settings.approverEmails().length,
    iAmApprover: await callerIsApprover(req),
    financeTerm: { version: term.version, text: term.text, draft: OptIn.isDraftVersion(term.version) },
    currentStudentsWithoutOptIn: await OptIn.currentStudentsCount(),
    currentStudentsDoc: OptIn.CURRENT_STUDENTS_DOC,
    defaultActiveStatuses: Settings.DEFAULT_ACTIVE_STATUSES,
    pdfRetentionDays: await Settings.pdfRetentionDays(),
    polos: await Promise.all((await Polo.findAll({ where: { active: true } as any, attributes: ["id", "name", "siaaCode", "billetDeskWhatsappId"], order: [["name", "ASC"]] })).map(async p => ({ id: p.id, name: p.name, siaaCode: p.siaaCode || "", billetDeskWhatsappId: p.billetDeskWhatsappId || null, officialNumbers: await officialNumbersOf(p.id) })))
  });
};

export const saveSettings = async (req: Request, res: Response): Promise<Response> => {
  const body = req.body || {};
  const { setSetting } = await import("../helpers/AppSettings");
  const areaBefore = await Settings.billetsOn();
  if (body.switches && typeof body.switches === "object") {
    for (const k of Settings.BILLET_SWITCHES) {
      if (typeof body.switches[k] !== "boolean") continue;
      // never in this version: the slips do not go by a QR Code number (3B)
      if (k === "billets_qr_fallback" && body.switches[k]) throw new AppError("ERR_BILLET_QR_FALLBACK", 400);
      // the financial consent shows on the form only with a term the owner approved (the draft of the PR never goes live)
      if (k === "finance_consent_in_form" && body.switches[k]) {
        const term = await OptIn.currentFinanceTerm();
        if (!term || OptIn.isDraftVersion(term.version)) throw new AppError("ERR_CONSENT_TERM_DRAFT", 409);
      }
      // eslint-disable-next-line no-await-in-loop
      await setSetting(k, body.switches[k] ? "true" : "false");
    }
  }
  if (body.activeStatuses !== undefined) await Settings.saveActiveStatuses(body.activeStatuses);
  if (body.parseRules !== undefined) await Settings.saveParseRules(body.parseRules);
  if (body.pdfRetentionDays !== undefined) await Settings.savePdfRetentionDays(body.pdfRetentionDays);
  // the side menu of everyone logged in checks the area again (no data in the event: each one asks /billets/area with its own access)
  if ((await Settings.billetsOn()) !== areaBefore) {
    try { getIO().emit("billets", { action: "area" }); } catch (e) { /* no socket (a test): the menu checks again on the next load */ }
  }
  return settings(req, res);
};

// the code of each polo in the SIAA (only digits, one per polo): the import of the relation checks the title against it
export const savePoloCodes = async (req: Request, res: Response): Promise<Response> => {
  const codes = req.body?.codes;
  if (!codes || typeof codes !== "object" || Array.isArray(codes)) throw new AppError("ERR_BILLET_POLO_CODE", 400);
  const wanted = Object.entries(codes).map(([id, v]) => [Number(id), String(v ?? "").trim()] as [number, string]);
  if (wanted.some(([id, v]) => !Number.isInteger(id) || (v && !/^[0-9]{1,10}$/.test(v)))) throw new AppError("ERR_BILLET_POLO_CODE", 400);
  // the codes as they will be (the ones not sent stay): never two polos with the same code
  const all = await Polo.findAll({ attributes: ["id", "siaaCode"] });
  const final = new Map(all.map(p => [p.id, p.siaaCode || ""]));
  wanted.forEach(([id, v]) => { if (final.has(id)) final.set(id, v); });
  const filled = [...final.values()].filter(Boolean);
  if (new Set(filled).size !== filled.length) throw new AppError("ERR_BILLET_POLO_CODE_TAKEN", 409);
  // two steps, so a swap of codes between two polos does not trip the unique index
  const ids = wanted.map(([id]) => id).filter(id => final.has(id));
  await Polo.update({ siaaCode: null } as any, { where: { id: ids } as any });
  for (const id of ids) {
    const v = final.get(id);
    // eslint-disable-next-line no-await-in-loop
    if (v) await Polo.update({ siaaCode: v } as any, { where: { id } });
  }
  return settings(req, res);
};

export const saveTemplates = async (req: Request, res: Response): Promise<Response> => {
  const saved = await Templates.saveBilletTemplates(req.body?.templates || {}, num(req.body?.whatsappId) || null);
  return res.json({ templates: saved });
};

export const saveTerm = async (req: Request, res: Response): Promise<Response> => {
  const t = await OptIn.saveFinanceTerm(req.body?.version, req.body?.text);
  return res.json({ version: t.version });
};

// (c) the students already enrolled: the count first (confirm: false), then the action (confirm: true, with the number seen)
export const currentStudentsOptIn = async (req: Request, res: Response): Promise<Response> => {
  const count = await OptIn.currentStudentsCount();
  if (req.body?.confirm !== true) return res.json({ count });
  if (Number(req.body?.expected) !== count) throw new AppError("ERR_OPTIN_COUNT_CHANGED", 409);
  return res.json(await OptIn.registerCurrentStudents(uid(req), req.body?.docRef));
};

// ---- 2C: the channel of the cycle, the pace and the variants of the QR, the numbers of the tutors, the panel and the tutor's screen
export const saveCycleChannel = async (req: Request, res: Response): Promise<Response> => {
  const cycle = await cycleFrom(req);
  const saved = await QrPanel.saveCycleChannel(cycle, req.body?.channel, uid(req));
  return res.json({ channel: saved.channel, channelAt: saved.channelAt });
};

export const qrSettings = async (_req: Request, res: Response): Promise<Response> =>
  res.json({ pace: await QrSettings.qrPace(), defaults: QrSettings.DEFAULT_PACE, variants: await QrSettings.qrVariants(), drafts: QrSettings.DRAFT_VARIANTS, variables: QrSettings.VARIABLES });

export const saveQrSettings = async (req: Request, res: Response): Promise<Response> => {
  if (req.body?.pace !== undefined) await QrSettings.saveQrPace(req.body.pace);
  if (req.body?.variants !== undefined) await QrSettings.saveQrVariants(req.body.variants);
  return res.json({ pace: await QrSettings.qrPace(), variants: await QrSettings.qrVariants() });
};

export const senders = async (_req: Request, res: Response): Promise<Response> => res.json({ senders: await QrPanel.senderList() });

export const resumeSender = async (req: Request, res: Response): Promise<Response> => {
  await QrQueue.resumeSender(idOf(req.params.whatsappId), uid(req), String(req.body?.note || ""));
  return res.json({ senders: await QrPanel.senderList() });
};

export const batchPanel = async (req: Request, res: Response): Promise<Response> => res.json(await QrPanel.batchPanel(await batchFrom(req)));

// the tutor's screen: only their own students (filtered on the server), with no amount, due date, PDF or phone
export const mine = async (req: Request, res: Response): Promise<Response> => res.json(await QrPanel.myStudents(uid(req)));

// the PDF of a slip in a conversation (D2): whoever reads the conversation, except the role tutor (C-04), and only while the PDF exists
// (V+7: "PDF removido"); never a signed link, never cached
export const messagePdf = async (req: Request, res: Response): Promise<void> => {
  if (!(await Settings.billetsOn())) throw new AppError("ERR_NOT_FOUND", 404);
  // ESP-024 D.2 (S-4): only the administrator and the coordination of the polo of the slip open the PDF in a conversation. The consultant, the
  // academic ("academico" is read as "tutor"), the relationship role and the tutor (C-04; the tutor will open only by its own route) get 403,
  // also in a conversation they own or can read. The role is checked before the message is looked up.
  if (!["admin", "coordenacao"].includes(roleOf(req.user as any))) throw new AppError("ERR_NO_PERMISSION", 403);
  const message = await Message.findByPk(String(req.params.messageId), { attributes: ["id", "financeBilletId"] });
  if (!message || !message.financeBilletId) throw new AppError("ERR_NOT_FOUND", 404);
  const b = await Billet.findByPk(message.financeBilletId);
  // Segurança B-4: the coordination reads only the slips of its polos, also through a conversation it can read
  if (b && roleOf(req.user as any) === "coordenacao") await assertPolo(req, b.poloId);
  const full = b ? Cycle.pdfOf(b) : null;
  if (!b || !full || !fs.existsSync(full)) throw new AppError("ERR_BILLET_PDF_GONE", 404);
  await logAccess(req, b.id, "messages/billet-pdf", "viewed");
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", "inline; filename=\"boleto.pdf\"");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  fs.createReadStream(full).pipe(res);
};

// S-3: who opened (or was refused) the PDF of the slips. Only the administrator reads it; there is no route that edits or erases a line.
export const accessLog = async (req: Request, res: Response): Promise<Response> => {
  const where: any = {};
  const billetId = Number(req.query.billetId);
  if (Number.isInteger(billetId) && billetId > 0) where.billetId = billetId;
  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
  const rows = await BilletAccessLog.findAll({ where, order: [["id", "DESC"]], limit });
  const users = new Map((rows.length ? await User.findAll({ where: { id: [...new Set(rows.map(r => r.userId).filter(Boolean))] } as any, attributes: ["id", "name"] }) : []).map(u => [u.id, u.name]));
  return res.json({ lines: rows.map(r => ({ id: r.id, billetId: r.billetId, user: r.userId ? { id: r.userId, name: users.get(r.userId) || null } : null, role: r.role, route: r.route, action: r.action, channel: r.channel, at: r.at })) });
};

// ---- ESP-024 Parte C (PR 1b): the manual actions on the payment of a slip. The answer is the new state of the slip (the same object as the
// relation) and "changed": false when the action had already been done (nothing is written twice).
const payAnswer = async (r: Pay.PayResult, res: Response): Promise<Response> => {
  const ctx = await stateContext([r.billet]);
  return res.json({ billet: stateView(r.billet, ctx), changed: r.changed });
};
export const payment = async (req: Request, res: Response): Promise<Response> => payAnswer(await Pay.markPaid(idOf(req.params.id), uid(req), req.body || {}), res);
export const paymentUndo = async (req: Request, res: Response): Promise<Response> => payAnswer(await Pay.undoPaid(idOf(req.params.id), uid(req), req.body || {}), res);
export const paidInformed = async (req: Request, res: Response): Promise<Response> => payAnswer(await Pay.markPaidInformed(idOf(req.params.id), uid(req), req.body || {}), res);
export const hold = async (req: Request, res: Response): Promise<Response> => payAnswer(await Pay.setHold(idOf(req.params.id), uid(req), true, req.body || {}), res);
export const holdRelease = async (req: Request, res: Response): Promise<Response> => payAnswer(await Pay.setHold(idOf(req.params.id), uid(req), false, req.body || {}), res);
export const cancelBillet = async (req: Request, res: Response): Promise<Response> => payAnswer(await Pay.cancelBillet(idOf(req.params.id), uid(req), req.body || {}), res);
// "the student says they paid": the coordination of the polo and the administrator; only a warning to the administration, it changes nothing
export const claim = async (req: Request, res: Response): Promise<Response> => {
  if (!["admin", "coordenacao"].includes(roleOf(req.user as any))) throw new AppError("ERR_NO_PERMISSION", 403);
  const b = await billetFrom(req);
  return payAnswer(await Pay.claimPaid(b, uid(req), req.body?.note), res);
};
// ESP-024 B.9 (4b): "Pedir nova 2ª via": the administrator and the coordination of the polo; one open request per slip, nothing goes to the student
export const refreshRequest = async (req: Request, res: Response): Promise<Response> => {
  if (!["admin", "coordenacao"].includes(roleOf(req.user as any))) throw new AppError("ERR_NO_PERMISSION", 403);
  const b = await billetFrom(req);
  const r = await SecondCopy.requestRefresh(b, uid(req), req.body?.reason);
  if (r.changed) await logAccess(req, b.id, "items/refresh-request", "refresh_requested");
  return res.json({ request: { id: r.request.id, status: r.request.status, createdAt: r.request.createdAt }, changed: r.changed });
};
// the trail of a slip (only the administrator): who changed what, when and why; ids and names of staff, never a student
export const events = async (req: Request, res: Response): Promise<Response> => {
  const b = await billetFrom(req);
  const rows = await BilletEvent.findAll({ where: { billetId: b.id } as any, order: [["id", "ASC"]] });
  const users = new Map((rows.length ? await User.findAll({ where: { id: [...new Set(rows.map(r => r.actorId).filter(Boolean))] } as any, attributes: ["id", "name"] }) : []).map(u => [u.id, u.name]));
  return res.json({ events: rows.map(r => ({ field: r.field, from: r.fromValue, to: r.toValue, actor: r.actorId ? { id: r.actorId, name: users.get(r.actorId) || null } : null, origin: r.origin, reason: r.reason, at: r.at })) });
};
