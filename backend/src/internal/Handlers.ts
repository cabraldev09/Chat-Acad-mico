import { Request, Response } from "express";

import { appRole } from "../config/appRole";
import { emitFromInternal } from "../libs/socket";
import { logger } from "../utils/logger";
import { isLeader } from "./state";

// What the internal servers answer besides the provider calls (internal/ProviderServer.ts). The secret was already checked (internal/secret.ts).

const version = (): string | undefined => String(process.env.GIT_SHA || process.env.RAILWAY_GIT_COMMIT_SHA || "").slice(0, 7) || undefined;

// api container: an event of the whatsapp container, to be delivered to the screens
const EVENT_NAME = /^[A-Za-z][A-Za-z0-9:._-]{0,99}$/;
export const receiveEvent = async (req: Request, res: Response): Promise<void> => {
  const { event, data, rooms } = req.body || {};
  const roomsOk = rooms === undefined || (Array.isArray(rooms) && rooms.length <= 10 && rooms.every((r: unknown) => typeof r === "string" && r.length <= 100));
  if (typeof event !== "string" || !EVENT_NAME.test(event) || !roomsOk) {
    res.status(400).json({ error: "ERR_INVALID_PARAMETER" });
    return;
  }
  // delivered to the sockets in the background: the answer does not wait for the authorization checks of every connection
  emitFromInternal(event, data, rooms || []).catch(err => logger.error({ err }, "Internal event delivery failed"));
  res.json({ ok: true });
};

export const apiHealth = (_req: Request, res: Response): void => {
  res.json({ ok: true, role: appRole(), version: version() });
};

// whatsapp container: who it is, whether it owns the sessions and how much memory it uses (the Prontidão of the api container shows it)
export const sessionHealth = async (_req: Request, res: Response): Promise<void> => {
  let memory: unknown = null;
  try {
    const { serverMemory } = await import("../services/SystemServices/ServerMemory");
    memory = await serverMemory();
  } catch { memory = null; }
  res.json({ ok: true, role: appRole(), leader: isLeader(), version: version(), uptimeSeconds: Math.round(process.uptime()), memory });
};

// whatsapp container: small calls from the api (internal/Bridge.ts)
export const runHook = async (req: Request, res: Response): Promise<void> => {
  const name = String(req.params.name || "");
  const body = req.body || {};
  if (name === "author") {
    const { rememberAuthor } = await import("../helpers/MessageAuthor");
    if (typeof body.messageId !== "string") { res.status(400).json({ error: "ERR_INVALID_PARAMETER" }); return; }
    rememberAuthor(body.messageId, Number(body.author));
  } else if (name === "silence") {
    const ticketId = Number(body.ticketId);
    if (!Number.isInteger(ticketId)) { res.status(400).json({ error: "ERR_INVALID_PARAMETER" }); return; }
    const { cancelAiTimer } = await import("../services/AutomationServices/RunInboundAutomation");
    const { cancelDebounce } = await import("../services/FlowServices/Debounce");
    cancelAiTimer(ticketId);
    cancelDebounce(String(ticketId));
  } else {
    res.status(404).json({ error: "ERR_NOT_FOUND" });
    return;
  }
  res.json({ ok: true });
};

// whatsapp container: start or stop a channel that polls (Telegram)
export const runChannel = async (req: Request, res: Response): Promise<void> => {
  const action = String(req.params.action || "");
  const id = Number(req.body?.whatsappId);
  if (!Number.isInteger(id) || !["start", "stop"].includes(action)) { res.status(400).json({ error: "ERR_INVALID_PARAMETER" }); return; }
  if (!isLeader()) { res.status(503).json({ error: "ERR_WHATSAPP_NOT_LEADER" }); return; }
  const { getAdapter } = await import("../channels");
  if (action === "stop") {
    // the row may be gone already (a deleted connection): only the id matters
    await getAdapter("telegram").stop({ id } as any);
    res.json({ ok: true });
    return;
  }
  const { default: Whatsapp } = await import("../models/Whatsapp");
  const row = await Whatsapp.findByPk(id);
  if (!row || row.channel !== "telegram") { res.status(404).json({ error: "ERR_NO_WAPP_FOUND" }); return; }
  await getAdapter("telegram").start(row);
  res.json({ ok: true });
};
