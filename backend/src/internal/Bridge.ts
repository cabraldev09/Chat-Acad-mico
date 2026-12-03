import { appRole, usesRemoteProvider } from "../config/appRole";
import { logger } from "../utils/logger";
import { callWhatsapp } from "../providers/WhatsApp/RemoteProvider";
import { internalSecret } from "./secret";
import type Whatsapp from "../models/Whatsapp";

// Small things the "api" container asks of the "whatsapp" one besides the provider calls (providers/WhatsApp/RemoteProvider.ts). In every other role
// each function here does exactly what it did before (locally, or nothing).

export const whatsappUrl = (): string => process.env.WHATSAPP_INTERNAL_URL || "http://whatsapp:8081";
export const apiUrl = (): string => process.env.API_INTERNAL_URL || "http://api:8081";

// State that lives in the memory of the process that opens the QR sessions and runs the timers (who wrote a message sent from the system, the
// timers of the robot of a conversation a person took): the api container passes it on, in the background; a failure is only logged.
export type HookName = "author" | "silence";
// one warning a minute at most: with the whatsapp container down every send would repeat it
let lastWarn = 0;
const warnOften = (text: string): void => { if (Date.now() - lastWarn > 60000) { lastWarn = Date.now(); logger.warn(text); } };
export const tellWhatsapp = (name: HookName, payload: Record<string, unknown>): void => {
  if (!usesRemoteProvider()) return;
  callWhatsapp(whatsappUrl(), internalSecret(), `hook/${name}`, payload, 4000)
    .then(res => { if (res.status !== 200) warnOften(`WhatsApp container: hook ${name} answered ${res.status}`); })
    .catch(err => warnOften(`WhatsApp container: hook ${name} not delivered (${err?.message || err})`));
};

// Telegram answers by polling, and only one process may poll a bot: starting and stopping it is the whatsapp container's job (the one that runs the
// polling since boot). The other channels (official API, Instagram, web chat) have nothing to run: they are checked here, as before.
const remoteChannel = (channel: string | undefined): boolean => usesRemoteProvider() && channel === "telegram";

export const startChannel = async (whatsapp: Whatsapp): Promise<void> => {
  const { getAdapter } = await import("../channels");
  if (!remoteChannel(whatsapp.channel)) return getAdapter(whatsapp.channel).start(whatsapp);
  const res = await callWhatsapp(whatsappUrl(), internalSecret(), "channel/start", { whatsappId: whatsapp.id }, 60000);
  if (res.status !== 200) throw new Error(`ERR_WHATSAPP_UNAVAILABLE (${res.status})`);
  return undefined;
};

export const stopChannel = async (whatsapp: Pick<Whatsapp, "id" | "channel">): Promise<void> => {
  const { getAdapter } = await import("../channels");
  if (!remoteChannel(whatsapp.channel)) return getAdapter(whatsapp.channel).stop(whatsapp as Whatsapp);
  await callWhatsapp(whatsappUrl(), internalSecret(), "channel/stop", { whatsappId: whatsapp.id }, 15000).catch(err => logger.warn(`WhatsApp container: stopping channel ${whatsapp.id} not delivered (${err?.message || err})`));
  return undefined;
};

export const roleName = (): string => appRole();
