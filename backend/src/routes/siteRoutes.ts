import { Router } from "express";

import isAuth from "../middleware/isAuth";
import isSystemAdmin from "../middleware/isSystemAdmin";
import rateLimit from "../middleware/rateLimit";
import * as Site from "../controllers/SiteController";

// The public sales page (/site). The two public routes take no login (the page has none): the form is limited per address and has a
// hidden field against robots; the counting keeps numbers only. What they gather is seen only by the administration (Estatísticas → Site).
const r = Router();
r.post("/site/demo", rateLimit({ windowMs: 15 * 60000, max: 5, key: req => `site-demo:${req.ip}` }), Site.demo);
r.post("/site/hit", rateLimit({ windowMs: 60000, max: 30, key: req => `site-hit:${req.ip}` }), Site.hit);
r.get("/site/stats", isAuth, isSystemAdmin, Site.stats);
r.get("/site/demo-requests", isAuth, isSystemAdmin, Site.listDemo);
r.put("/site/demo-requests/:id", isAuth, isSystemAdmin, Site.updateDemo);
export default r;
