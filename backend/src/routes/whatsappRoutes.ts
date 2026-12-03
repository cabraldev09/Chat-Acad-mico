import express from "express";
import isAuth from "../middleware/isAuth";
import isSystemAdmin from "../middleware/isSystemAdmin";
import canManageWhatsapp from "../middleware/canManageWhatsapp";
import isManager from "../middleware/isManager";
import canConnectOwnQr from "../middleware/canConnectOwnQr";

import * as WhatsAppController from "../controllers/WhatsAppController";
import * as ImportController from "../controllers/ImportPhoneContactsController";

const whatsappRoutes = express.Router();

whatsappRoutes.get("/whatsapp/", isAuth, WhatsAppController.index);
whatsappRoutes.get("/whatsapp-health", isAuth, WhatsAppController.health);

// only the management (admin, coordination) adds connections; a QR Code number may be given to a consultant or tutor, who reads
// the QR Code on their own phone (see whatsappSessionRoutes)
whatsappRoutes.post("/whatsapp/", isAuth, isManager, WhatsAppController.store);

// a consultant, tutor or relationship person connects their own WhatsApp by QR Code (one per person, within the server's capacity)
whatsappRoutes.post("/whatsapp/mine", isAuth, canConnectOwnQr, WhatsAppController.storeMine);

whatsappRoutes.get("/whatsapp/:whatsappId", isAuth, WhatsAppController.show);

// the owner of a QR Code number only chooses which of its groups become conversations; everything else is the management's
whatsappRoutes.put("/whatsapp/:whatsappId", isAuth, canManageWhatsapp, WhatsAppController.update);

whatsappRoutes.delete(
  "/whatsapp/:whatsappId",
  isAuth,
  isManager,
  WhatsAppController.remove
);

// copies the conversations that already exist on the phone, as history
whatsappRoutes.post("/whatsapp/:whatsappId/import-history", isAuth, canManageWhatsapp, ImportController.history);
// ESP-016: the choice of what this number brings from the phone (only new messages, or 7/30/90 days; the AI reads it or not), its preview
// and its audit trail. The owner of the number makes the first choice; changing it is for the administration or the coordination of the polo
whatsappRoutes.put("/whatsapp/:whatsappId/history-choice", isAuth, canManageWhatsapp, ImportController.saveHistoryChoice);
whatsappRoutes.get("/whatsapp/:whatsappId/history-preview", isAuth, canManageWhatsapp, ImportController.historyPreview);
whatsappRoutes.get("/whatsapp/:whatsappId/history-choices", isAuth, canManageWhatsapp, ImportController.historyChoices);
// erasing what was copied from a phone: only the administrator (never the coordination)
whatsappRoutes.delete("/whatsapp/:whatsappId/copied-history", isAuth, isSystemAdmin, ImportController.eraseCopied);

export default whatsappRoutes;
