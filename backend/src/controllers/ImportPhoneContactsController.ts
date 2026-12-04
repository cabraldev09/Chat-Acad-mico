import { Request, Response } from "express";
import startContactsImport from "../services/WbotServices/ImportContactsService";
import { getIO } from "../libs/socket";
import { logger } from "../utils/logger";
import AppError from "../errors/AppError";
import Whatsapp from "../models/Whatsapp";
import { copyEnabled, startHistoryImport, isHistoryRunning } from "../services/WbotServices/ImportHistoryService";
import { HISTORY_DAY_OPTIONS, choiceOf, choiceText, copyWindowOf, mayChooseHistory, parseChoice, saveChoice } from "../services/WbotServices/HistoryChoice";
import { whatsappProvider } from "../providers/WhatsApp";
import WhatsappHistoryChoice from "../models/WhatsappHistoryChoice";
import User from "../models/User";

// Reading the address book can take a while, so it runs in the background and the result arrives by socket.
export const store = async (req: Request, res: Response): Promise<Response> => {
  const userId: number = parseInt(req.user.id);
  const whatsappId = req.body && req.body.whatsappId ? Number(req.body.whatsappId) : undefined;
  const { connection, run } = await startContactsImport(userId, whatsappId);

  run()
    .then(report => getIO().emit("contactsImport", { userId, ok: true, ...report }))
    .catch(err => {
      logger.error({ info: "Contacts import failed", err: String(err) });
      getIO().emit("contactsImport", { userId, ok: false, message: err?.message || "ERR_IMPORT" });
    });

  return res.status(202).json({ started: true, connection: connection.name });
};

// "Trazer histórico": copies the conversations that already exist on the phone, as history (see ImportHistoryService), with the choice of the
// number (ESP-016). The body may bring a new choice ({ mode, days, aiReading }), which is saved (and audited) before the copy; with no choice at
// all the copy is refused (ERR_HISTORY_NOT_CHOSEN). Groups stay out unless asked for.
export const history = async (req: Request, res: Response): Promise<Response> => {
  const userId: number = parseInt(req.user.id);
  const whatsapp = await Whatsapp.findByPk(req.params.whatsappId);
  if (!whatsapp || (whatsapp.channel || "whatsapp") !== "whatsapp") throw new AppError("ERR_NO_WAPP_FOUND", 404);
  if (whatsapp.status !== "CONNECTED") throw new AppError("ERR_WAPP_NOT_INITIALIZED", 400);
  if (isHistoryRunning(whatsapp.id)) throw new AppError("ERR_HISTORY_RUNNING", 409);
  if (!(await copyEnabled())) throw new AppError("ERR_HISTORY_COPY_OFF", 409);
  if (req.body && req.body.mode !== undefined) {
    const choice = parseChoice(req.body);
    if (!(await mayChooseHistory(req.user as any, whatsapp))) throw new AppError("ERR_HISTORY_CHOICE_NOT_ALLOWED", 403);
    await saveChoice(whatsapp, choice, userId, whatsapp.historyMode ? "trazer" : "conectar");
  }
  if (copyWindowOf(whatsapp) === null) throw new AppError(whatsapp.historyMode === "none" ? "ERR_HISTORY_ONLY_NEW" : "ERR_HISTORY_NOT_CHOSEN", 409);

  startHistoryImport(whatsapp, userId, {
    perChat: Number(req.body?.perChat) || 60,
    includeGroups: req.body?.includeGroups === true
  });

  return res.status(202).json({ started: true, connection: whatsapp.name, choice: choiceOf(whatsapp) });
};

// ESP-016: the choice of the history of a number, before or after connecting it. Saved and audited; with `startCopy` and the number connected,
// the copy of the chosen days starts at once (the copy on connecting does the same by itself when the number connects later).
export const saveHistoryChoice = async (req: Request, res: Response): Promise<Response> => {
  const userId: number = parseInt(req.user.id);
  const whatsapp = await Whatsapp.findByPk(req.params.whatsappId);
  if (!whatsapp || (whatsapp.channel || "whatsapp") !== "whatsapp") throw new AppError("ERR_NO_WAPP_FOUND", 404);
  const choice = parseChoice(req.body);
  if (!(await mayChooseHistory(req.user as any, whatsapp))) throw new AppError("ERR_HISTORY_CHOICE_NOT_ALLOWED", 403);
  await saveChoice(whatsapp, choice, userId, whatsapp.historyMode ? "alterar" : "conectar");
  let started = false;
  if (req.body?.startCopy === true && choice.mode === "days" && whatsapp.status === "CONNECTED" && !isHistoryRunning(whatsapp.id) && (await copyEnabled())) {
    startHistoryImport(whatsapp, userId, { perChat: 60, includeGroups: false, waitForSync: true });
    started = true;
  }
  getIO().emit("whatsapp", { action: "update", whatsapp });
  return res.json({ choice: choiceOf(whatsapp), text: choiceText(whatsapp), started });
};

// What the choice would bring: the private conversations of the phone with activity in the period and the AI reading estimate (tokens of the
// readings already made by the system's AI, when there are any). Nothing is copied or read here.
export const historyPreview = async (req: Request, res: Response): Promise<Response> => {
  const whatsapp = await Whatsapp.findByPk(req.params.whatsappId);
  if (!whatsapp || (whatsapp.channel || "whatsapp") !== "whatsapp") throw new AppError("ERR_NO_WAPP_FOUND", 404);
  const days = Number(req.query.days);
  if (!HISTORY_DAY_OPTIONS.includes(days)) throw new AppError("ERR_HISTORY_CHOICE_INVALID", 400);
  const out: any = { connected: whatsapp.status === "CONNECTED", days, conversations: null, estimatedTokens: null, choice: choiceOf(whatsapp), text: choiceText(whatsapp) };
  if (out.connected && whatsappProvider.countChatsSince) {
    // 0 days = the whole history: every chat of the phone counts
    out.conversations = await whatsappProvider.countChatsSince(whatsapp.id, days ? Math.floor(Date.now() / 1000) - days * 86400 : 0).catch(() => null);
    if (out.conversations !== null) {
      const { readingsSummary } = await import("../services/ReadingServices/Queue");
      const avg = (await readingsSummary().catch(() => ({ avgTokens: 0 }))).avgTokens;
      out.estimatedTokens = avg > 0 ? avg * out.conversations : null;
    }
  }
  return res.json(out);
};

// the audit trail of the choices of a number (who, when, what), newest first
export const historyChoices = async (req: Request, res: Response): Promise<Response> => {
  const rows = await WhatsappHistoryChoice.findAll({ where: { whatsappId: Number(req.params.whatsappId) }, order: [["createdAt", "DESC"]], limit: 20 });
  const ids = [...new Set(rows.map(r => r.userId).filter(Boolean))];
  const names = new Map((ids.length ? await User.findAll({ where: { id: ids }, attributes: ["id", "name"] }) : []).map(u => [u.id, u.name]));
  return res.json(rows.map(r => ({ id: r.id, mode: r.mode, days: r.days, aiReading: r.aiReading, origin: r.origin, by: r.userId ? names.get(r.userId) || null : "Sistema", at: r.createdAt })));
};

// "Apagar o que foi copiado deste número" (administration): the conversations copied from the phone that nobody used (still history)
// and their messages leave the system; the number is marked as copied, so the copy does not run again by itself
export const eraseCopied = async (req: Request, res: Response): Promise<Response> => {
  const whatsapp = await Whatsapp.findByPk(req.params.whatsappId);
  if (!whatsapp || (whatsapp.channel || "whatsapp") !== "whatsapp") throw new AppError("ERR_NO_WAPP_FOUND", 404);
  if (isHistoryRunning(whatsapp.id)) throw new AppError("ERR_HISTORY_RUNNING", 409);
  const sequelize = (await import("../database")).default;
  const { QueryTypes } = await import("sequelize");
  const { portable } = await import("../helpers/sqlDialect");
  const ids = ((await sequelize.query(portable(`SELECT id FROM Tickets WHERE whatsappId = :id AND isHistorical = true`), { replacements: { id: whatsapp.id }, type: QueryTypes.SELECT })) as any[]).map(r => Number(r.id));
  let messages = 0;
  if (ids.length) {
    await sequelize.transaction(async transaction => {
      const run = (sql: string) => sequelize.query(portable(sql), { replacements: { ids }, transaction });
      const [, meta]: any = await run(`DELETE FROM Messages WHERE ticketId IN (:ids)`);
      messages = Number(meta?.rowCount ?? meta ?? 0) || 0;
      for (const table of ["TicketPins", "TicketTags", "TicketEvents"]) {
        // eslint-disable-next-line no-await-in-loop
        await run(`DELETE FROM ${table} WHERE ticketId IN (:ids)`);
      }
      await run(`DELETE FROM Tickets WHERE id IN (:ids)`);
    });
  }
  await whatsapp.update({ historyImportedAt: new Date() } as any);
  logger.warn(`Cópia do WhatsApp apagada: número ${whatsapp.id}, ${ids.length} conversas`);
  getIO().emit("ticket", { action: "refresh" });
  return res.json({ conversations: ids.length, messages });
};
