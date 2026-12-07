import { Router } from "express";

import * as Plans from "../controllers/ResellerPlansController";

// GET /public/planos: the prices and limits of the plans (no login, read only; mounted in app.ts BEFORE /public, which is the private files)
const r = Router();
r.get("/", Plans.publicList);
export default r;
