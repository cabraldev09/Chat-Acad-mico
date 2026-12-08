import express from "express";
import multer from "multer";
import isAuth from "../middleware/isAuth";
import { QUICK_ANSWER_MEDIA_MAX_BYTES } from "../services/QuickAnswerService/QuickAnswerMedia";

import * as QuickAnswerController from "../controllers/QuickAnswerController";

const quickAnswerRoutes = express.Router();

// the optional file of a reply (image, audio, video or PDF up to 16 MB): kept in memory, checked by its content before it is written
const uploadQuickMedia = multer({ storage: multer.memoryStorage(), limits: { fileSize: QUICK_ANSWER_MEDIA_MAX_BYTES, files: 1 } });

quickAnswerRoutes.get("/quickAnswers", isAuth, QuickAnswerController.index);

quickAnswerRoutes.get(
  "/quickAnswers/:quickAnswerId",
  isAuth,
  QuickAnswerController.show
);

// the file of a reply, to attach it in a conversation (whoever sees the list of replies)
quickAnswerRoutes.get("/quickAnswers/:quickAnswerId/media", isAuth, QuickAnswerController.media);

quickAnswerRoutes.post("/quickAnswers", isAuth, uploadQuickMedia.single("media"), QuickAnswerController.store);

quickAnswerRoutes.put(
  "/quickAnswers/:quickAnswerId",
  isAuth,
  uploadQuickMedia.single("media"),
  QuickAnswerController.update
);

quickAnswerRoutes.delete(
  "/quickAnswers/:quickAnswerId",
  isAuth,
  QuickAnswerController.remove
);

export default quickAnswerRoutes;
