import express from "express";
import multer from "multer";

import * as Company from "../controllers/CompanyController";
import * as Setup from "../controllers/SetupController";
import isAdmin from "../middleware/isAdmin";
import rateLimit from "../middleware/rateLimit";
import isAuth from "../middleware/isAuth";
import isSystemAdmin from "../middleware/isSystemAdmin";
import { MAX_LOGO_BYTES } from "../helpers/Company";

// The company of this installation (helpers/Company): the public part (brand, contacts, time zone) for any page; editing, the administrator.
const logoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_LOGO_BYTES + 1, files: 1 } });
const r = express.Router();

r.get("/company/public", Company.showPublic);
r.get("/company/logo", Company.logo);
r.get("/company", isAuth, isSystemAdmin, Company.show);
r.get("/company/plan", isAuth, isSystemAdmin, Company.plan);
r.get("/company/plan-usage", isAuth, isSystemAdmin, Company.planBarsOf);
r.put("/company", isAuth, isSystemAdmin, Company.update);
r.post("/company/logo", isAuth, isSystemAdmin, logoUpload.single("file"), Company.uploadLogo);
r.delete("/company/logo", isAuth, isSystemAdmin, Company.deleteLogo);

// the setup assistant (the administrator) and the invites of the team (the administration, and the coordination into its own polos)
const invites = rateLimit({ windowMs: 60 * 60 * 1000, max: 200, key: req => `invite:${(req as any).user?.id || req.ip}` });
r.get("/setup/status", isAuth, isSystemAdmin, Setup.status);
r.get("/invites", isAuth, isAdmin, Setup.options);
r.post("/invites", isAuth, isAdmin, invites, Setup.invite);
r.post("/invites/:userId/resend", isAuth, isAdmin, invites, Setup.resend);

export default r;
