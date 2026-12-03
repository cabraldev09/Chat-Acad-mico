import express from "express";
import multer from "multer";

import * as Company from "../controllers/CompanyController";
import isAuth from "../middleware/isAuth";
import isSystemAdmin from "../middleware/isSystemAdmin";
import { MAX_LOGO_BYTES } from "../helpers/Company";

// The company of this installation (helpers/Company): the public part (brand, contacts, time zone) for any page; editing, the administrator.
const logoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_LOGO_BYTES + 1, files: 1 } });
const r = express.Router();

r.get("/company/public", Company.showPublic);
r.get("/company/logo", Company.logo);
r.get("/company", isAuth, isSystemAdmin, Company.show);
r.put("/company", isAuth, isSystemAdmin, Company.update);
r.post("/company/logo", isAuth, isSystemAdmin, logoUpload.single("file"), Company.uploadLogo);
r.delete("/company/logo", isAuth, isSystemAdmin, Company.deleteLogo);

export default r;
