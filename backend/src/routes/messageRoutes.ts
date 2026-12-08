import { Router } from "express";
import multer from "multer";
import isAuth from "../middleware/isAuth";
import { canReadTicket, canWriteTicket, canSendTicket, canWriteMessage, canReadMessage } from "../middleware/canAccessTicket";
import uploadConfig from "../config/upload";
import { uploadCapacity } from "../middleware/uploadCapacity";

import * as MessageController from "../controllers/MessageController";
import { messagePdf } from "../controllers/BilletController";
import { accessLogger } from "../services/BilletServices/Status";

const messageRoutes = Router();

// a document sent by the team: up to 64 MB, at most 10 files at once
const MESSAGE_MAX_REQUEST_BYTES = 10 * 64 * 1024 * 1024 + 2 * 1024 * 1024;
const upload = multer({ ...uploadConfig, limits: { fileSize: 64 * 1024 * 1024, files: 10 } });

// before the routes with a :ticketId, which would take "forward-batch" for an id
messageRoutes.post("/messages/forward-batch", isAuth, MessageController.forwardMany);
// where to forward: conversations the person may write in and contacts without one (search on the server, no limit of 40)
messageRoutes.get("/forward/targets", isAuth, MessageController.forwardTargetsIndex);
messageRoutes.get("/messages/:ticketId", isAuth, canReadTicket, MessageController.index);

messageRoutes.post("/messages/:ticketId/contact", isAuth, canSendTicket, MessageController.sendContact);
messageRoutes.post("/messages/:ticketId/poll", isAuth, canSendTicket, MessageController.sendPoll);
// a text with up to 3 buttons that open a page (Instagram and Messenger: a card; the other channels: the links in the text)
messageRoutes.post("/messages/:ticketId/links", isAuth, canSendTicket, MessageController.sendLinks);
messageRoutes.get("/messages/:ticketId/list", isAuth, canReadTicket, MessageController.listByKind);
// the stickers of the number of the conversation (already received or sent), and sending one of them as a sticker
messageRoutes.get("/messages/:ticketId/stickers", isAuth, canReadTicket, MessageController.stickers);
messageRoutes.post("/messages/:ticketId/sticker", isAuth, canSendTicket, MessageController.sendSticker);

messageRoutes.post(
  "/messages/:ticketId",
  isAuth,
  canSendTicket,
  uploadCapacity(MESSAGE_MAX_REQUEST_BYTES),
  upload.array("medias"),
  MessageController.store
);

messageRoutes.delete("/messages/:messageId", isAuth, canWriteMessage, MessageController.remove);

messageRoutes.put("/messages/:messageId", isAuth, canWriteMessage, MessageController.edit);
messageRoutes.put("/messages/:messageId/star", isAuth, canWriteMessage, MessageController.star);
messageRoutes.post("/messages/:messageId/media", isAuth, canWriteMessage, MessageController.loadMedia);
messageRoutes.post("/messages/:messageId/react", isAuth, canWriteMessage, MessageController.react);
messageRoutes.post("/messages/:messageId/forward", isAuth, canWriteMessage, MessageController.forward);
// "Tentar de novo" on a failed bubble: only who may send in the conversation (the check is in RetryMessage, before anything)
messageRoutes.post("/messages/:messageId/retry", isAuth, MessageController.retry);
// who received, read and listened to a message sent from a number by QR Code (the phone keeps this only for what was sent)
messageRoutes.get("/messages/:messageId/info", isAuth, canReadMessage, MessageController.info);
// ESP-021 2C: the PDF of a slip sent by the system, only by this authenticated route (never a signed link); the role tutor gets 403
messageRoutes.get("/messages/:messageId/billet-pdf", isAuth, accessLogger("messages/billet-pdf"), canReadMessage, messagePdf);
messageRoutes.get("/messages/:messageId/reactions", isAuth, canReadMessage, MessageController.reactions);
// the card of the first link of a message the person may read (never any address: only what is in the message)
messageRoutes.get("/messages/:messageId/link-preview", isAuth, canReadMessage, MessageController.linkCard);

export default messageRoutes;
