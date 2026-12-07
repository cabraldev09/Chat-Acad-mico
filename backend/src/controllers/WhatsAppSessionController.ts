import { Request, Response } from "express";
import { whatsappProvider } from "../providers/WhatsApp";
import { stopChannel } from "../internal/Bridge";
import { getIO } from "../libs/socket";
import ShowWhatsAppService from "../services/WhatsappService/ShowWhatsAppService";
import { StartWhatsAppSession } from "../services/WbotServices/StartWhatsAppSession";
import AppError from "../errors/AppError";
import { normalizePairingPhone } from "../helpers/PairingPhone";
import UpdateWhatsAppService from "../services/WhatsappService/UpdateWhatsAppService";
import User from "../models/User";

const store = async (req: Request, res: Response): Promise<Response> => {
  const { whatsappId } = req.params;
  const whatsapp = await ShowWhatsAppService(whatsappId);

  StartWhatsAppSession(whatsapp);

  return res.status(200).json({ message: "Starting session." });
};

const update = async (req: Request, res: Response): Promise<Response> => {
  const { whatsappId } = req.params;

  // `pairingPhone` switches the connection to the pairing code (a number) or back to the QR Code (empty); without it the same way is kept
  const asked = req.body && Object.prototype.hasOwnProperty.call(req.body, "pairingPhone");
  const phone = asked ? normalizePairingPhone(req.body.pairingPhone) : undefined;
  if (asked && req.body.pairingPhone && !phone) throw new AppError("ERR_INVALID_PHONE", 400);

  const { whatsapp } = await UpdateWhatsAppService({
    whatsappId,
    whatsappData: { session: "" }
  });
  if (asked) await whatsapp.update({ pairingPhone: phone || null, qrcode: "" });

  StartWhatsAppSession(whatsapp);

  return res.status(200).json({ message: "Starting session." });
};

const remove = async (req: Request, res: Response): Promise<Response> => {
  const { whatsappId } = req.params;
  const whatsapp = await ShowWhatsAppService(whatsappId);

  if (whatsapp.channel !== "whatsapp") {
    await stopChannel(whatsapp);
  } else {
    // ESP-021 2C (R-03): before the number of a tutor leaves, the copies of the slips on the phone are removed and its slips pause
    await import("../services/BilletServices/QrQueue").then(m => m.beforeDisconnect(whatsapp.id)).catch(() => undefined);
    await whatsappProvider.logout(whatsapp.id);
  }
  // read again (the logout of a QR Code writes the row) and keep who turned it off and when: the screen says so, and nothing turns it on
  const person = await User.findByPk(Number(req.user.id), { attributes: ["name"] });
  const fresh = await ShowWhatsAppService(whatsappId);
  await fresh.update({ status: "DISCONNECTED", statusNote: null, disconnectedAt: new Date(), disconnectedByName: String(person?.name || "").slice(0, 120) || null } as any);
  getIO().emit("whatsappSession", { action: "update", session: fresh });

  return res.status(200).json({ message: "Session disconnected." });
};

export default { store, remove, update };
