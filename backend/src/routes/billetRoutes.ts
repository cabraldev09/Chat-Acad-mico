import os from "os";
import { Router } from "express";
import multer from "multer";

import isAuth from "../middleware/isAuth";
import isSystemAdmin from "../middleware/isSystemAdmin";
import { uploadCapacity } from "../middleware/uploadCapacity";
import { billetApprover, billetReader, billetTutor, billetsArea } from "../services/BilletServices/Access";
import { MAX_FILES_PER_IMPORT } from "../services/BilletServices/Parse";
import * as Billets from "../controllers/BilletController";
import { accessLogger } from "../services/BilletServices/Status";
import * as Windows from "../controllers/BilletWindowController";
import * as WithoutPdf from "../controllers/BilletWithoutPdfController";
import * as DeskController from "../controllers/BilletDeskController";
import { billetDesk } from "../services/BilletServices/Desk";
import { canReadTicket } from "../middleware/canAccessTicket";

// Área "Boletos" (ESP-021). Every route of /billets answers 404 while the area is off (billets_enabled). Reading: the administrator, the
// coordination (its polos) and the approver; consultant and tutor 403. Importing, checking, "cobrar" and the batches: only the administrator
// (isSystemAdmin, never isAdmin or isManager, which let the coordination in). Approving: only BILLET_APPROVER_EMAILS. The settings stay
// outside the switch (the administrator turns the area on there). The PDFs only by the screen, never by the token of the API (B-14).
const r = Router();
// PDFs of up to 2 MB (checked again one by one) or a .zip; on disk, never in memory, and erased right after the import
const pdfUpload = multer({ dest: os.tmpdir(), limits: { fileSize: 200 * 1024 * 1024, files: MAX_FILES_PER_IMPORT } });

r.get("/billet-settings", isAuth, isSystemAdmin, Billets.settings);
r.put("/billet-settings", isAuth, isSystemAdmin, Billets.saveSettings);
r.put("/billet-settings/templates", isAuth, isSystemAdmin, Billets.saveTemplates);
r.post("/billet-settings/consent-term", isAuth, isSystemAdmin, Billets.saveTerm);
r.post("/billet-settings/current-students-opt-in", isAuth, isSystemAdmin, Billets.currentStudentsOptIn);
r.put("/billet-settings/polo-codes", isAuth, isSystemAdmin, Billets.savePoloCodes);
// 2C: the pace and the 3 to 5 variants of the text on the tutors' QR numbers
r.get("/billet-settings/qr", isAuth, isSystemAdmin, Billets.qrSettings);
r.put("/billet-settings/qr", isAuth, isSystemAdmin, Billets.saveQrSettings);

// the side menu only asks whether the area is open to this person (the same checks, no data): 204, or the 404/403 of the checks
r.get("/billets/area", isAuth, billetsArea, billetReader, (_req, res) => res.status(204).end());
r.get("/billets", isAuth, billetsArea, billetReader, Billets.overview);
r.get("/billets/months/:month/polos", isAuth, billetsArea, billetReader, Billets.monthPolos);
r.get("/billets/months/:month/summary", isAuth, billetsArea, billetReader, Billets.monthSummary);
r.put("/billets/months/:month/selection", isAuth, billetsArea, isSystemAdmin, Billets.saveSelection);
r.put("/billets/cycles/:month/:poloId/term", isAuth, billetsArea, isSystemAdmin, Billets.saveCycleTerm);
r.get("/billets/cycles/:month/:poloId", isAuth, billetsArea, billetReader, Billets.showCycle);
// ESP-024 PR 10: the active students without a valid PDF (reading), and the spreadsheet of their RGMs (the administrator only, recorded: S-10)
r.get("/billets/cycles/:month/:poloId/without-pdf", isAuth, billetsArea, billetReader, WithoutPdf.index);
r.get("/billets/cycles/:month/:poloId/without-pdf.csv", isAuth, billetsArea, isSystemAdmin, WithoutPdf.exportCsv);
// 2C: the channel of the cycle (qr_tutor | oficial, only with the official number of the polo connected)
r.put("/billets/cycles/:month/:poloId/channel", isAuth, billetsArea, isSystemAdmin, Billets.saveCycleChannel);
r.post("/billets/cycles/:month/:poloId/statuses", isAuth, billetsArea, isSystemAdmin, Billets.importStatuses);
r.post("/billets/cycles/:month/:poloId/pdfs", isAuth, billetsArea, isSystemAdmin, uploadCapacity(1024 * 1024 * 1024), pdfUpload.array("files", MAX_FILES_PER_IMPORT), Billets.importPdfs);
r.post("/billets/cycles/:month/:poloId/charges", isAuth, billetsArea, isSystemAdmin, Billets.charge);
r.post("/billets/cycles/:month/:poloId/batches", isAuth, billetsArea, isSystemAdmin, Billets.createBatch);
r.put("/billets/cycles/:month/:poloId/students/:studentId/no-billet", isAuth, billetsArea, isSystemAdmin, Billets.noBillet);
r.post("/billets/cycles/:month/:poloId/students/:studentId/pdf", isAuth, billetsArea, isSystemAdmin, uploadCapacity(10 * 1024 * 1024), pdfUpload.array("files", 1), Billets.studentPdf);
r.put("/billets/students/:studentId/active", isAuth, billetsArea, isSystemAdmin, Billets.adjustStudent);
r.put("/billets/students/:studentId/opt-in", isAuth, billetsArea, isSystemAdmin, Billets.optIn);
r.get("/billets/items/:id/pdf", isAuth, accessLogger("items/pdf"), billetsArea, billetReader, Billets.pdf);
// ESP-024 B.4 (4a): the validity of a slip (state only, no PDF): the readers of the area; consultant and tutor 403
r.get("/billets/items/:id/validity", isAuth, billetsArea, billetReader, Billets.validity);
// ESP-024 C (1b): the manual actions on the payment: only the administrator, with a reason; "claim" (the student says they paid) is also the
// coordination of the polo, only a warning. The key billets_payment_check_enabled turns them off.
r.post("/billets/items/:id/payment", isAuth, billetsArea, isSystemAdmin, Billets.payment);
r.post("/billets/items/:id/payment/undo", isAuth, billetsArea, isSystemAdmin, Billets.paymentUndo);
r.post("/billets/items/:id/paid-informed", isAuth, billetsArea, isSystemAdmin, Billets.paidInformed);
r.post("/billets/items/:id/hold", isAuth, billetsArea, isSystemAdmin, Billets.hold);
r.post("/billets/items/:id/hold/release", isAuth, billetsArea, isSystemAdmin, Billets.holdRelease);
r.post("/billets/items/:id/cancel", isAuth, billetsArea, isSystemAdmin, Billets.cancelBillet);
r.post("/billets/items/:id/claim", isAuth, billetsArea, billetReader, Billets.claim);
// ESP-024 B.9 (4b): "Pedir nova 2ª via" (the administrator and the coordination of the polo; nothing goes to the student)
r.post("/billets/items/:id/refresh-request", isAuth, billetsArea, billetReader, Billets.refreshRequest);
r.get("/billets/items/:id/events", isAuth, billetsArea, isSystemAdmin, Billets.events);
// S-3: who opened (or was refused) the PDF of the slips: only the administrator reads; no route edits or erases a line
r.get("/billets/access-log", isAuth, billetsArea, isSystemAdmin, Billets.accessLog);
r.put("/billets/items/:id/confirm", isAuth, billetsArea, isSystemAdmin, Billets.confirm);
r.post("/billets/items/:id/pdf", isAuth, billetsArea, isSystemAdmin, uploadCapacity(10 * 1024 * 1024), pdfUpload.array("files", 1), Billets.chargePdf);
r.delete("/billets/items/:id", isAuth, billetsArea, isSystemAdmin, Billets.remove);
r.get("/billets/batches/:id", isAuth, billetsArea, billetReader, Billets.showBatch);
r.delete("/billets/batches/:id/items/:billetId", isAuth, billetsArea, isSystemAdmin, Billets.removeFromBatch);
r.post("/billets/batches/:id/submit", isAuth, billetsArea, isSystemAdmin, Billets.submitBatch);
r.post("/billets/batches/:id/cancel", isAuth, billetsArea, isSystemAdmin, Billets.cancelBatch);
r.post("/billets/batches/:id/decision", isAuth, billetsArea, billetApprover, Billets.decideBatch);
// 2C: the panel of a batch by tutor; the numbers of the tutors (only the administrator resumes a paused one, with a reason)
r.get("/billets/batches/:id/panel", isAuth, billetsArea, billetReader, Billets.batchPanel);
r.get("/billets/senders", isAuth, billetsArea, isSystemAdmin, Billets.senders);
r.post("/billets/senders/:whatsappId/resume", isAuth, billetsArea, isSystemAdmin, Billets.resumeSender);
// ESP-024 part E: the windows of collection in the SIAA and the alert of the second factor (the administrator changes; the approver, the
// administrator and the coordination of the polo read; the agent reports through /api/v1/billets/collect with its own token)
r.get("/billets/windows", isAuth, billetsArea, billetReader, Windows.index);
r.put("/billets/windows/settings", isAuth, billetsArea, isSystemAdmin, Windows.saveSettings);
r.post("/billets/windows", isAuth, billetsArea, isSystemAdmin, Windows.store);
r.get("/billets/windows/:id", isAuth, billetsArea, billetReader, Windows.show);
r.post("/billets/windows/:id/cancel", isAuth, billetsArea, isSystemAdmin, Windows.cancel);
r.post("/billets/windows/:id/started", isAuth, billetsArea, isSystemAdmin, Windows.started);
// 2C (C-07): the tutor's own students and their state (filtered by responsibleUserId on the server; no amount, due date, PDF or phone)
// ESP-024 6a: the desk ("secretaria"): the panel of the conversation (read only, no PDF, no amount) and "pedir ao tutor". The permission is read from the
// database on every request and the person must already read the conversation (canReadTicket): the permission does not widen the access to it.
r.get("/billets/desk/tickets/:ticketId", isAuth, billetsArea, billetDesk, canReadTicket, DeskController.panel);
r.post("/billets/desk/tickets/:ticketId/ask-tutor", isAuth, billetsArea, billetDesk, canReadTicket, DeskController.askTutor);
// the official number of the polo for the desk: only the administrator
r.put("/billet-settings/polo-desk", isAuth, isSystemAdmin, DeskController.savePoloDesk);
r.get("/billets/mine", isAuth, billetsArea, billetTutor, Billets.mine);
export default r;
