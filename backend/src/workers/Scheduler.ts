import { withActor } from "../helpers/Actor";
import { Op } from "sequelize";

import OutboundDelivery from "../models/OutboundDelivery";
import Schedule from "../models/Schedule";
import Contact from "../models/Contact";
import Whatsapp from "../models/Whatsapp";
import GetDefaultWhatsApp from "../helpers/GetDefaultWhatsApp";
import SendToContact from "../services/ChannelServices/SendToContact";
import { getIO } from "../libs/socket";
import { logger } from "../utils/logger";
import { stepsOf } from "../helpers/CampaignText";
import { withButtons } from "../helpers/QuickButtons";
import * as Sentry from "@sentry/node";
import { beat } from "../helpers/WorkerBeat";

let busy = false;

export const tick = async (): Promise<void> => {
  if (busy) return;
  busy = true;
  try {
    await OutboundDelivery.update({ status: "uncertain", error: "Envio sem confirmação após interrupção. Conferir a conversa antes de reenviar." }, {
      where: { status: "sending", updatedAt: { [Op.lt]: new Date(Date.now() - 10 * 60000) } }
    });
    const due = await Schedule.findAll({
      where: { status: "pending", sendAt: { [Op.lte]: new Date() } },
      order: [["sendAt", "ASC"]],
      limit: 20
    });

    for (const schedule of due) {
      // claim first so a slow send is not picked up twice
      // eslint-disable-next-line no-await-in-loop
      const [claimed] = await Schedule.update({ status: "sending" }, { where: { id: schedule.id, status: "pending" } });
      if (!claimed) continue;
      // the row in memory must know it is "sending" too: otherwise putting it back to "pending" (the next message of a sequence) looks like
      // no change to Sequelize, is not saved, and the schedule stays stuck in "sending"
      schedule.set("status", "sending");
      try {
        // eslint-disable-next-line no-await-in-loop
        const contact = await Contact.findByPk(schedule.contactId);
        if (!contact) throw new Error("contact not found");
        const whatsapp = schedule.whatsappId
          ? // eslint-disable-next-line no-await-in-loop
            await Whatsapp.findByPk(schedule.whatsappId)
          : // eslint-disable-next-line no-await-in-loop
            await GetDefaultWhatsApp(schedule.userId || undefined);
        if (!whatsapp) throw new Error("connection not found");

        // one message of the sequence per turn: the next one waits its delay without holding the worker (it comes back as pending)
        const steps = stepsOf({ steps: schedule.steps, message: schedule.body, mediaUrl: schedule.mediaUrl });
        const index = Math.min(Number(schedule.stepsDone) || 0, steps.length - 1);
        const step = steps[index];
        // eslint-disable-next-line no-await-in-loop
        const tapped = step.mediaUrl ? { body: step.body, choices: null } : withButtons(whatsapp.channel, step.body, step.buttons);
        // eslint-disable-next-line no-await-in-loop
        // what the scheduled message sends is recorded as the person who scheduled it
        await withActor(schedule.userId, () => SendToContact({
          contact,
          whatsapp,
          body: tapped.body,
          choices: tapped.choices,
          mediaUrl: step.mediaUrl,
          idempotencyKey: index === 0 ? `schedule:${schedule.id}` : `schedule:${schedule.id}:${index}`
        }));
        const next = steps[index + 1];
        // eslint-disable-next-line no-await-in-loop
        await schedule.update(next
          ? { status: "pending", stepsDone: index + 1, sendAt: new Date(Date.now() + Math.max(3, Number(next.delaySec) || 0) * 1000), error: null }
          : { status: "sent", stepsDone: steps.length, sentAt: new Date(), error: null });
      } catch (err) {
        logger.error(`Schedule ${schedule.id} failed: ${err}`);
        // eslint-disable-next-line no-await-in-loop
        await schedule.update({
          status: ["ERR_CONTACT_OPTED_OUT", "ERR_MESSAGING_WINDOW_CLOSED", "ERR_OUTBOUND_BUDGET", "ERR_OUTSIDE_BUSINESS_HOURS"].includes(err.message) ? "failed" : "uncertain",
          error: String(err.message || err).slice(0, 500)
        });
      }
      getIO().emit("schedule", { action: "update", row: schedule });
    }
    beat("agendamentos", 15000);
  } catch (err) {
    logger.error(`Scheduler tick error: ${err}`);
    Sentry.captureException(err);
  } finally {
    busy = false;
  }
};

export const startScheduler = (): void => {
  // Delivery may have happened before the process stopped. Never blindly resend.
  Schedule.update({ status: "uncertain", error: "Envio interrompido: confira a conversa antes de reenviar." }, { where: { status: "sending" } }).catch(() => undefined);
  setInterval(tick, 15000);
};
