import express from "express";
import isAuth from "../middleware/isAuth";
import isSystemAdmin from "../middleware/isSystemAdmin";
import { canAccessContact } from "../middleware/canAccessContact";

import * as ContactController from "../controllers/ContactController";
import * as ImportPhoneContactsController from "../controllers/ImportPhoneContactsController";

const contactRoutes = express.Router();

contactRoutes.post(
  "/contacts/import",
  isAuth,
  ImportPhoneContactsController.store
);

contactRoutes.get("/contacts", isAuth, ContactController.index);

// before "/contacts/:contactId", or "export.csv" would be taken for an id
contactRoutes.get("/contacts/export.csv", isAuth, ContactController.exportCsv);

contactRoutes.get("/contacts/:contactId", isAuth, canAccessContact, ContactController.show);
contactRoutes.get("/contacts/:contactId/profile", isAuth, canAccessContact, ContactController.profile);

contactRoutes.post("/contacts", isAuth, ContactController.store);

contactRoutes.post("/contact", isAuth, ContactController.getContact);

contactRoutes.put("/contacts/:contactId", isAuth, canAccessContact, ContactController.update);

contactRoutes.put("/contacts/:contactId/no-reply", isAuth, canAccessContact, ContactController.setNoReply);
contactRoutes.put("/contacts/:contactId/staff", isAuth, canAccessContact, ContactController.setStaff);
contactRoutes.put("/contacts/:contactId/relation", isAuth, canAccessContact, ContactController.setRelation);
contactRoutes.put("/contacts/:contactId/community", isAuth, canAccessContact, ContactController.setCommunity);
// spam: the management (in the contacts it sees) or the attendant of a conversation of the contact (ContactServices/BlockContact.assertMayBlock)
contactRoutes.put("/contacts/:contactId/block", isAuth, canAccessContact, ContactController.block);
contactRoutes.put("/contacts/:contactId/unblock", isAuth, canAccessContact, ContactController.unblock);

contactRoutes.delete("/contacts/:contactId", isAuth, isSystemAdmin, canAccessContact, ContactController.remove);
// LGPD (art. 18): export and erase everything about a person, at their request; the administrator only
contactRoutes.get("/contacts/:contactId/data-export", isAuth, isSystemAdmin, ContactController.exportData);
contactRoutes.post("/contacts/:contactId/erase", isAuth, isSystemAdmin, ContactController.eraseData);

export default contactRoutes;
