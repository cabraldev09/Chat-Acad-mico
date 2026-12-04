import User from "../../models/User";
import AppError from "../../errors/AppError";
import Ticket from "../../models/Ticket";
import { disconnectUser } from "../../libs/socket";
import UpdateDeletedUserOpenTicketsStatus from "../../helpers/UpdateDeletedUserOpenTicketsStatus";
import { assertApproverAccount } from "../BilletServices/Settings";

// actorEmail: the e-mail of who deletes (undefined = a path of the system itself)
const DeleteUserService = async (id: string | number, actorEmail?: string | null): Promise<void> => {
  const user = await User.findOne({
    where: { id }
  });

  if (!user) {
    throw new AppError("ERR_NO_USER_FOUND", 404);
  }
  // ESP-021 (G-01): the account of an approver of the slips is deleted only by an approver (deleting it and inviting the same e-mail again
  // would hand the account to the administrator)
  assertApproverAccount(user.email, actorEmail);

  const userOpenTickets: Ticket[] = await user.$get("tickets", {
    where: { status: "open" }
  });

  if (userOpenTickets.length > 0) {
    UpdateDeletedUserOpenTicketsStatus(userOpenTickets);
  }

  // ESP-021 2C (P-04): a tutor who leaves: the copies of the slips still on the phones of the tutor's QR numbers are removed ("apagar para
  // mim", one try each) and the slips of those numbers pause, while the numbers are still connected
  await import("../BilletServices/QrQueue")
    .then(async m => {
      const { default: Whatsapp } = await import("../../models/Whatsapp");
      const own = await Whatsapp.findAll({ where: { ownerId: user.id, channel: "whatsapp" } as any, attributes: ["id"] });
      for (const w of own) await m.beforeDisconnect(w.id); // eslint-disable-line no-await-in-loop
    })
    .catch(() => undefined);

  await user.destroy();
  disconnectUser(user.id);
};

export default DeleteUserService;
