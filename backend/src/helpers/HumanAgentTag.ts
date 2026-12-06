import { AsyncLocalStorage } from "async_hooks";

// THE HUMAN_AGENT TAG of the Meta (Instagram and Messenger): a person of the team may answer up to 7 days after the last message of the
// client, beyond the 24 hours, when the message goes with messaging_type MESSAGE_TAG and tag HUMAN_AGENT. Only a message a person typed,
// never the AI, a flow, a campaign or a reminder. The app needs the "Human Agent" permission approved by the Meta, so the setting
// outbound_meta_human_agent starts off (Configurações → Modelos). The send gate (OutboundServices/Deliver) decides and opens this context;
// the Instagram and Messenger adapter (channels/meta.ts) reads it.
const context = new AsyncLocalStorage<boolean>();

export const HUMAN_AGENT_WINDOW_MS = 7 * 86400000;
export const withHumanAgentTag = <T>(fn: () => Promise<T>): Promise<T> => context.run(true, fn);
export const humanAgentTagOn = (): boolean => context.getStore() === true;

// the fields of a Send API message: a common answer inside the 24 hours, or the tagged one
export const messagingFields = (): Record<string, string> =>
  humanAgentTagOn() ? { messaging_type: "MESSAGE_TAG", tag: "HUMAN_AGENT" } : { messaging_type: "RESPONSE" };

// after the 24 hours and up to 7 days of the last message of the person
export const inHumanAgentWindow = (channel: string, lastInbound: Date | null, now = Date.now()): boolean => {
  if (!["instagram", "messenger"].includes(channel) || !lastInbound) return false;
  const age = now - lastInbound.getTime();
  return age >= 24 * 3600000 && age <= HUMAN_AGENT_WINDOW_MS;
};
