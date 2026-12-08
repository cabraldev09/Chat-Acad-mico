import { Router } from "express";

import isAuth from "../middleware/isAuth";
import isManager from "../middleware/isManager";
import * as StarterPack from "../controllers/StarterPackController";

// The ready pack and "Ativar" in one step (the number, the publication and the switch): management only, like the agents and the flows.
const r = Router();

r.get("/starter-pack", isAuth, isManager, StarterPack.ready);
r.post("/ai-agents/:id/activate", isAuth, isManager, StarterPack.activateAgent);
r.post("/flows/:id/activate", isAuth, isManager, StarterPack.activateFlow);

export default r;
