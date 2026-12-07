import { sealConfig } from "../../helpers/Secrets";
import * as Yup from "yup";

import AppError from "../../errors/AppError";
import { assertRoom } from "../../helpers/Plan";
import Whatsapp from "../../models/Whatsapp";
import AssociateWhatsappQueue from "./AssociateWhatsappQueue";

interface Request {
  name: string;
  queueIds?: number[];
  greetingMessage?: string;
  farewellMessage?: string;
  status?: string;
  isDefault?: boolean;
  channel?: string;
  config?: string;
  businessHours?: string;
  outOfHoursMessage?: string;
  ownerId?: number | null;
}

interface Response {
  whatsapp: Whatsapp;
  oldDefaultWhatsapp: Whatsapp | null;
}

const CreateWhatsAppService = async ({
  name,
  status = "OPENING",
  queueIds = [],
  greetingMessage,
  farewellMessage,
  isDefault = false,
  channel = "whatsapp",
  config,
  businessHours,
  outOfHoursMessage,
  ownerId = null
}: Request): Promise<Response> => {
  const schema = Yup.object().shape({
    name: Yup.string()
      .required()
      .min(2)
      .test(
        "Check-name",
        "This whatsapp name is already used.",
        async value => {
          if (!value) return false;
          const nameExists = await Whatsapp.findOne({
            where: { name: value }
          });
          return !nameExists;
        }
      ),
    isDefault: Yup.boolean().required()
  });

  try {
    await schema.validate({ name, status, isDefault });
  } catch (err) {
    throw new AppError(err.message);
  }

  // the official numbers of the plan (resale, MAX_OFICIAIS); the QR Code numbers keep their own limit (WHATSAPP_MAX_QR)
  if (channel === "whatsapp_cloud") await assertRoom("official", () => Whatsapp.count({ where: { channel: "whatsapp_cloud" } }));
  // the QR Code numbers of the plan (INSTALL_PLAN, docs/PLANOS.md); the capacity of the server (WHATSAPP_MAX_QR) is checked by the controller
  if (channel === "whatsapp") await assertRoom("qr", () => Whatsapp.count({ where: { channel: "whatsapp" } }));

  const whatsappFound = await Whatsapp.findOne();

  // a personal number never becomes the system default
  isDefault = !whatsappFound && !ownerId;

  let oldDefaultWhatsapp: Whatsapp | null = null;

  if (isDefault) {
    oldDefaultWhatsapp = await Whatsapp.findOne({
      where: { isDefault: true }
    });
    if (oldDefaultWhatsapp) {
      await oldDefaultWhatsapp.update({ isDefault: false });
    }
  }

  if (queueIds.length > 1 && !greetingMessage) {
    throw new AppError("ERR_WAPP_GREETING_REQUIRED");
  }

  const whatsapp = await Whatsapp.create(
    {
      name,
      status,
      greetingMessage,
      farewellMessage,
      isDefault,
      channel,
      config: sealConfig(config),
      businessHours,
      outOfHoursMessage,
      ownerId
    },
    { include: ["queues"] }
  );

  await AssociateWhatsappQueue(whatsapp, queueIds);

  return { whatsapp, oldDefaultWhatsapp };
};

export default CreateWhatsAppService;
