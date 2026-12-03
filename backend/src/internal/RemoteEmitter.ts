import { logger } from "../utils/logger";
import { postJson } from "./Http";

// In the "whatsapp" container there is no socket.io: what the QR sessions and the background tasks tell the screens (new QR Code, session state, message
// received, ticks, alerts...) goes by an internal POST to the "api" container, which sends it through its socket.io (libs/socket.ts, emitFromInternal).
// One at a time and in order (a ticket update must not overtake the one before it). A delivery that fails is tried again twice; the screens
// that miss an event refresh on their own. The line is limited: when the api is down for long, the oldest events are dropped (and counted).
export interface EventSenderOptions {
  baseUrl: string;
  secret: () => string;
  maxQueue?: number;
  retries?: number;
  retryDelayMs?: number;
  timeoutMs?: number;
  post?: typeof postJson;
}

export type EventSender = ((event: string, data: unknown, rooms: string[]) => void) & { idle: () => Promise<void>; stats: () => { sent: number; dropped: number; queued: number } };

export const createEventSender = (options: EventSenderOptions): EventSender => {
  const post = options.post || postJson;
  const max = options.maxQueue ?? 5000;
  const retries = options.retries ?? 2;
  const delay = options.retryDelayMs ?? 500;
  const queue: { event: string; data: unknown; rooms: string[] }[] = [];
  let running = false;
  let sent = 0;
  let dropped = 0;
  let waiting: (() => void)[] = [];

  const deliver = async (item: { event: string; data: unknown; rooms: string[] }): Promise<void> => {
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        // eslint-disable-next-line no-await-in-loop
        const res = await post(`${options.baseUrl.replace(/\/+$/, "")}/internal/events`, item, { secret: options.secret(), timeoutMs: options.timeoutMs ?? 5000 });
        if (res.status === 200 || res.status === 204) { sent += 1; return; }
        // refused for good (the secret differs, the event is malformed): trying again changes nothing
        if (res.status === 401 || res.status === 400) { logger.error(`Events to the api container refused (${res.status}): INTERNAL_API_SECRET must be the same in both containers`); return; }
      } catch (err) {
        // the api is down or restarting: wait and try again
      }
      // eslint-disable-next-line no-await-in-loop
      if (attempt < retries) await new Promise(r => setTimeout(r, delay * (attempt + 1)));
    }
    dropped += 1;
    if (dropped === 1 || dropped % 100 === 0) logger.warn(`Events to the api container not delivered: ${dropped} lost so far (the api container is not answering)`);
  };

  const pump = async (): Promise<void> => {
    if (running) return;
    running = true;
    try {
      while (queue.length) {
        const item = queue.shift()!;
        // eslint-disable-next-line no-await-in-loop
        await deliver(item);
      }
    } finally {
      running = false;
      const done = waiting;
      waiting = [];
      done.forEach(f => f());
    }
  };

  const send = ((event: string, data: unknown, rooms: string[]) => {
    // serialized now (toJSON of the models masks CPF and credentials), as the socket does
    let plain: unknown;
    try { plain = JSON.parse(JSON.stringify(data ?? null)); } catch (err) { logger.warn(`Event ${event} not sent: it does not serialize`); return; }
    if (queue.length >= max) { queue.shift(); dropped += 1; }
    queue.push({ event, data: plain, rooms });
    pump().catch(err => logger.error({ err }, "Events to the api container: the line stopped"));
  }) as EventSender;
  send.idle = () => (running || queue.length ? new Promise<void>(r => waiting.push(r)) : Promise.resolve());
  send.stats = () => ({ sent, dropped, queued: queue.length });
  return send;
};
