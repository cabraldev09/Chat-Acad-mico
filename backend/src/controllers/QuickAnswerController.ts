import * as Yup from "yup";
import { Request, Response } from "express";
import { getIO } from "../libs/socket";

import ListQuickAnswerService from "../services/QuickAnswerService/ListQuickAnswerService";
import CreateQuickAnswerService from "../services/QuickAnswerService/CreateQuickAnswerService";
import ShowQuickAnswerService from "../services/QuickAnswerService/ShowQuickAnswerService";
import UpdateQuickAnswerService from "../services/QuickAnswerService/UpdateQuickAnswerService";
import DeleteQuickAnswerService from "../services/QuickAnswerService/DeleteQuickAnswerService";

import AppError from "../errors/AppError";
import { isManagerRole, roleOf } from "../helpers/Roles";
import QuickAnswer from "../models/QuickAnswer";
import { readQuickAnswerMedia, removeQuickAnswerMedia, saveQuickAnswerMedia } from "../services/QuickAnswerService/QuickAnswerMedia";

// the optional file sent with the form (multipart, field "media"): checked by its content and written; "removeMedia" drops the old one
const mediaOf = (req: Request): { mediaPath: string; mediaType: string; mediaName: string } | null => {
  const file = (req as any).file as Express.Multer.File | undefined;
  return file ? saveQuickAnswerMedia(file.buffer, file.originalname) : null;
};
const wantsNoMedia = (req: Request): boolean => ["1", "true"].includes(String(req.body?.removeMedia || ""));

// the replies are shared by everybody: a person changes or deletes the ones they made; the management changes all
const mayChange = async (req: Request, quickAnswerId: string): Promise<void> => {
  if (isManagerRole(roleOf(req.user))) return;
  const row = await QuickAnswer.findByPk(quickAnswerId, { attributes: ["id", "userId"] });
  if (!row) throw new AppError("ERR_NO_QUICK_ANSWER_FOUND", 404);
  if (!row.userId || row.userId !== Number(req.user.id)) throw new AppError("ERR_NO_PERMISSION", 403);
};

type IndexQuery = {
  searchParam: string;
  pageNumber: string;
};

interface QuickAnswerData {
  shortcut: string;
  message: string;
}

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { searchParam, pageNumber } = req.query as IndexQuery;

  const { quickAnswers, count, hasMore } = await ListQuickAnswerService({
    searchParam,
    pageNumber
  });

  return res.json({ quickAnswers, count, hasMore });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const newQuickAnswer: QuickAnswerData = req.body;

  const QuickAnswerSchema = Yup.object().shape({
    shortcut: Yup.string().required(),
    message: Yup.string().required()
  });

  try {
    await QuickAnswerSchema.validate(newQuickAnswer);
  } catch (err) {
    throw new AppError(err.message);
  }

  const media = mediaOf(req);
  const quickAnswer = await CreateQuickAnswerService({
    shortcut: newQuickAnswer.shortcut,
    message: newQuickAnswer.message
  });
  await quickAnswer.update({ userId: Number(req.user.id), ...(media || {}) });

  const io = getIO();
  io.emit("quickAnswer", {
    action: "create",
    quickAnswer
  });

  return res.status(200).json(quickAnswer);
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { quickAnswerId } = req.params;

  const quickAnswer = await ShowQuickAnswerService(quickAnswerId);

  return res.status(200).json(quickAnswer);
};

export const update = async (
  req: Request,
  res: Response
): Promise<Response> => {
  // only the two fields of the form (the body never chooses the owner nor the id)
  const quickAnswerData: QuickAnswerData = { shortcut: req.body?.shortcut, message: req.body?.message };

  const schema = Yup.object().shape({
    shortcut: Yup.string(),
    message: Yup.string()
  });

  try {
    await schema.validate(quickAnswerData);
  } catch (err) {
    throw new AppError(err.message);
  }

  const { quickAnswerId } = req.params;
  await mayChange(req, quickAnswerId);

  let quickAnswer = await UpdateQuickAnswerService({
    quickAnswerData,
    quickAnswerId
  });
  // a new file replaces the old one; "removeMedia" takes it out
  const media = mediaOf(req);
  if (media || wantsNoMedia(req)) {
    const row = await QuickAnswer.findByPk(quickAnswerId);
    if (row) {
      const old = row.mediaPath;
      await row.update(media || { mediaPath: null, mediaType: null, mediaName: null } as any);
      if (old && old !== row.mediaPath) removeQuickAnswerMedia(old);
      quickAnswer = row;
    }
  }

  const io = getIO();
  io.emit("quickAnswer", {
    action: "update",
    quickAnswer
  });

  return res.status(200).json(quickAnswer);
};

export const remove = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { quickAnswerId } = req.params;
  await mayChange(req, quickAnswerId);

  const row = await QuickAnswer.findByPk(quickAnswerId, { attributes: ["id", "mediaPath"] });
  await DeleteQuickAnswerService(quickAnswerId);
  if (row) removeQuickAnswerMedia(row.mediaPath);

  const io = getIO();
  io.emit("quickAnswer", {
    action: "delete",
    quickAnswerId
  });

  return res.status(200).json({ message: "Quick Answer deleted" });
};

// the file of a quick answer, for the person who inserts it in a conversation (the replies are shared by everybody, like the list)
export const media = async (req: Request, res: Response): Promise<void> => {
  const row = await QuickAnswer.findByPk(req.params.quickAnswerId);
  if (!row) throw new AppError("ERR_NO_QUICK_ANSWER_FOUND", 404);
  const file = readQuickAnswerMedia(row);
  res.setHeader("Content-Type", file.mime);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`);
  res.sendFile(file.full);
};
