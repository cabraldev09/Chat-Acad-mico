import { Request, Response } from "express";

import { activateAgent as activateAgentService, activateFlow as activateFlowService } from "../services/FlowServices/Activate";
import { readyToActivate } from "../services/SystemServices/StarterPack";

// The ready pack (services/SystemServices/StarterPack) and "Ativar" in one step (services/FlowServices/Activate): management only.

// GET /starter-pack: the items of the pack still waiting to be activated
export const ready = async (_req: Request, res: Response): Promise<Response> => res.json(await readyToActivate());

// a script that does not pass the publication answers like "Publicar" (422 with the points to fix)
const answer = (res: Response, out: Awaited<ReturnType<typeof activateFlowService>>, body: Record<string, any>): Response =>
  out.ok ? res.json({ ok: true, ...body }) : res.status(422).json({ error: "ERR_FLOW_HAS_ERRORS", issues: out.issues });

// POST /ai-agents/:id/activate { whatsappIds }
export const activateAgent = async (req: Request, res: Response): Promise<Response> =>
  answer(res, await activateAgentService(Number(req.params.id), req.body?.whatsappIds, req.user), { id: Number(req.params.id) });

// POST /flows/:id/activate { whatsappId }
export const activateFlow = async (req: Request, res: Response): Promise<Response> =>
  answer(res, await activateFlowService(Number(req.params.id), req.body?.whatsappId, req.user), { id: Number(req.params.id) });
