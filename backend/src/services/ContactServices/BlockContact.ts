import { Request } from "express";
import { Op } from "sequelize";

import AppError from "../../errors/AppError";
import Contact from "../../models/Contact";
import Ticket from "../../models/Ticket";
import { getIO } from "../../libs/socket";
import { isManagerRole, roleOf } from "../../helpers/Roles";

// Blocking a contact (spam). Who may: the administration and the coordination (in the contacts they see: canAccessContact runs first on
// the route), and the attendant who has a conversation of this contact (the person who is receiving the spam). Nobody else.
export const assertMayBlock = async (req: Request, contactId: number): Promise<void> => {
  if (isManagerRole(roleOf(req.user as any))) return;
  const mine = await Ticket.count({ where: { contactId, userId: Number(req.user.id) } });
  if (!mine) throw new AppError("ERR_NO_PERMISSION", 403);
};

// Blocked: the conversations of the contact leave the inbox (archived) and the AI stops; what the person sends later is kept without any
// notice (InboundServices/BlockedInbound) and campaigns skip them (SafetyServices/SendGuard). Unblocked: from the next message on, all as
// before (the archived conversation comes back when the person writes).
export const setContactBlocked = async (contactId: number, blocked: boolean, userId: number): Promise<Contact> => {
  const contact = await Contact.findByPk(contactId);
  if (!contact) throw new AppError("ERR_NO_CONTACT_FOUND", 404);
  if (contact.isGroup) throw new AppError("ERR_CONTACT_BLOCK_GROUP", 400);
  contact.set({ blockedAt: blocked ? new Date() : null, blockedBy: blocked ? userId : null } as any);
  await contact.save();
  if (blocked) {
    await Ticket.update(
      { archivedAt: new Date(), aiActive: false } as any,
      { where: { contactId, isGroup: false, status: { [Op.in]: ["open", "pending"] } } as any }
    );
  }
  getIO().emit("contact", { action: "update", contact });
  return contact;
};
