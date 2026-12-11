import { Router } from "express";
import fs from "fs";
import os from "os";
import path from "path";
import multer from "multer";

import { batchLimit } from "../helpers/UploadLimit";

import * as Analysis from "../controllers/AnalysisController";
import * as Portal from "../controllers/StudentPortalController";
import * as Grades from "../controllers/GradeController";
import isSystemAdmin from "../middleware/isSystemAdmin";
import isAuth from "../middleware/isAuth";
import rateLimit from "../middleware/rateLimit";

// PDFs are read in memory and never written to disk
const pdf = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024, files: 1 } });

// the grades of a whole catalog (up to 150 PDFs) go to a temporary folder, not to memory: the controller reads one file at a time and
// erases them at the end. The whole batch is limited too (a single request can no longer fill the server's memory or disk)
const GRADE_TMP = path.join(os.tmpdir(), "grade-uploads");
fs.mkdirSync(GRADE_TMP, { recursive: true });
const gradeUpload = multer({ storage: multer.diskStorage({ destination: GRADE_TMP }), limits: { fileSize: 8 * 1024 * 1024, files: 150 } });
const gradeBatchLimit = batchLimit(300 * 1024 * 1024);

const r = Router();

// ---- staff: rules, curricular analysis (entry forecast), academic analysis (graduation forecast), students
r.get("/analysis/rules", isAuth, Analysis.rulesShow);
r.put("/analysis/rules", isAuth, isSystemAdmin, Analysis.rulesSave);

r.get("/analysis/curricular", isAuth, Analysis.curricularIndex);
r.post("/analysis/curricular", isAuth, rateLimit({ windowMs: 60000, max: 20, key: req => `an:${(req as any).user?.id}` }), pdf.single("file"), Analysis.curricularStore);
r.get("/analysis/follow-ups", isAuth, Analysis.followUps);
r.get("/analysis/curricular/:id", isAuth, Analysis.curricularShow);
r.get("/analysis/curricular/:id/file", isAuth, Analysis.curricularFile);
r.put("/analysis/curricular/:id/enrollment", isAuth, Analysis.curricularEnrollment);
r.get("/analysis/curricular/:id/proposal", isAuth, Analysis.curricularProposal);
r.post("/analysis/curricular/:id/send-proposal", isAuth, Analysis.curricularSendProposal);
r.put("/analysis/curricular/:id", isAuth, Analysis.curricularUpdate);
r.put("/analysis/curricular/:id/subject/:subjectId", isAuth, Analysis.curricularSubject);
r.post("/analysis/curricular/:id/subject", isAuth, Analysis.curricularSubjectAdd);
r.delete("/analysis/curricular/:id/subject/:subjectId", isAuth, Analysis.curricularSubjectRemove);
r.get("/analysis/curricular/:id/events", isAuth, Analysis.curricularEvents);
r.delete("/analysis/curricular/:id", isAuth, Analysis.curricularRemove);

r.get("/analysis/academic", isAuth, Analysis.academicIndex);
r.post("/analysis/academic", isAuth, rateLimit({ windowMs: 60000, max: 20, key: req => `an:${(req as any).user?.id}` }), pdf.single("file"), Analysis.academicStore);
r.get("/analysis/academic/:id", isAuth, Analysis.academicShow);
r.get("/analysis/academic/:id/file", isAuth, Analysis.academicFile);
r.put("/analysis/academic/:id", isAuth, Analysis.academicUpdate);
r.delete("/analysis/academic/:id", isAuth, Analysis.academicRemove);

r.get("/students", isAuth, Analysis.studentIndex);
r.post("/students", isAuth, Analysis.studentStore);
r.get("/students/portal-url", isAuth, Analysis.portalUrl);
r.get("/students/:id", isAuth, Analysis.studentShow);
r.put("/students/:id", isAuth, Analysis.studentUpdate);
r.post("/students/:id/invite", isAuth, Analysis.studentInvite);
r.post("/students/:id/upload", isAuth, rateLimit({ windowMs: 60000, max: 20, key: req => `an:${(req as any).user?.id}` }), pdf.single("file"), Analysis.studentUpload);

// ---- commercial grades (matrices): everybody consults and sends, the management publishes
r.get("/grades", isAuth, Grades.index);
r.post("/grades", isAuth, rateLimit({ windowMs: 60000, max: 10, key: req => `gr:${(req as any).user?.id}` }), gradeUpload.array("files", 150), gradeBatchLimit, Grades.store);
r.post("/grades/import-defaults", isAuth, Grades.importDefaults);
r.post("/grades/refresh", isAuth, Grades.refresh);
r.get("/grades/windows", isAuth, Grades.windows);
r.get("/grades/:id", isAuth, Grades.show);
r.get("/grades/:id/file", isAuth, Grades.file);
r.post("/grades/:id/send", isAuth, Grades.send);
r.delete("/grades/:id", isAuth, Grades.remove);

// ---- the student's own portal (its own login and token)
// same strength as the staff /login (this route also checks a staff password when a team e-mail is typed here):
// only wrong answers count, per network and per login (IP + login), so it is not a softer brute-force path
r.post(
  "/portal/login",
  rateLimit({ windowMs: 15 * 60000, max: (Number(process.env.LOGIN_RATE_MAX) || 10) * 6, failuresOnly: true }),
  rateLimit({ windowMs: 15 * 60000, max: Number(process.env.LOGIN_RATE_MAX) || 10, failuresOnly: true, key: req => `portal:${req.ip}|${String(req.body?.login || "").trim().toLowerCase()}` }),
  Portal.login
);
r.get("/portal/token/:token", rateLimit({ windowMs: 15 * 60000, max: 60 }), Portal.checkToken);
r.post("/portal/activate", rateLimit({ windowMs: 15 * 60000, max: 20 }), Portal.activate);
r.post("/portal/forgot", rateLimit({ windowMs: 15 * 60000, max: 6 }), Portal.forgot);
r.get("/portal/me", Portal.isStudentAuth, Portal.me);
r.get("/portal/versions/:id", Portal.isStudentAuth, Portal.version);
r.post("/portal/upload", Portal.isStudentAuth, rateLimit({ windowMs: 3600000, max: 12, key: req => `pu:${(req as any).student?.id || req.ip}` }), pdf.single("file"), Portal.upload);
r.put("/portal/password", Portal.isStudentAuth, rateLimit({ windowMs: 15 * 60000, max: 10, key: req => `pw:${(req as any).student?.id || req.ip}` }), Portal.changePassword);

export default r;
