import { Router } from "express";

import { receiveHook } from "../services/FlowServices/FlowHook";

// POST /public/flow-hooks/:token: the webhook that starts an automation ("Webhook recebido"). No login: the secret of the address is the
// key (only its hash is kept, compared in constant time). Mounted in app.ts with the public limit and a JSON body of up to 64 KB.
const r = Router();
r.post("/:token", async (req, res) => {
  res.status(202).json(await receiveHook(String(req.params.token || ""), req.body));
});
export default r;
