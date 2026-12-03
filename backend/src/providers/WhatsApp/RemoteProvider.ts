import fs from "fs";
import path from "path";

import AppError from "../../errors/AppError";
import { logger } from "../../utils/logger";
import { InternalCallError, postJson, postLines } from "../../internal/Http";
import { decode, encode } from "../../internal/wire";
import type { WhatsappProvider } from "./whatsappProvider";

// The QR Code provider seen from the "api" container: a thin client that asks the "whatsapp" container (internal network) to do each operation.
// The method list is the one of the real provider (whatsappProvider.ts), so `if (whatsappProvider.sendPoll)` answers the same as before.
//
// Errors the caller can rely on (translated in pt.js):
//  - ERR_WHATSAPP_UNAVAILABLE (503): the request did NOT reach the whatsapp container, or it refused it (down, still starting, not the leader, wrong
//    secret). Nothing was sent, so a send may be tried again: SendGuard/Deliver treat it as a refusal.
//  - ERR_WHATSAPP_TIMEOUT (504): the request went out and no answer came in time. A send may have been delivered: it stays "uncertain".
export const UNAVAILABLE = "ERR_WHATSAPP_UNAVAILABLE";
export const TIMEOUT = "ERR_WHATSAPP_TIMEOUT";

export interface RemoteOptions {
  baseUrl: string;
  secret: () => string;
  methods: string[];
  // the folder that both containers see (the volume): a file inside it goes by path, any other file goes inline
  sharedDir?: string;
  // the tests shorten the waits
  timeoutMs?: number;
  importIdleMs?: number;
}

const MINUTE = 60000;
// how long each operation may take (the default is one minute): opening a session, files and whole-phone readings take longer
const TIMEOUTS: Record<string, number> = {
  init: 5 * MINUTE,
  logout: 2 * MINUTE,
  sendMedia: 5 * MINUTE,
  downloadMessageMedia: 3 * MINUTE,
  getContacts: 5 * MINUTE,
  getPhoneNames: 5 * MINUTE,
  listGroups: 3 * MINUTE,
  fetchChatMessages: 3 * MINUTE,
  getGroupInfo: 2 * MINUTE,
  getMessageInfo: 2 * MINUTE,
  forwardMessage: 3 * MINUTE,
  sendPoll: 2 * MINUTE
};
// the copy of the history runs for a long time; what counts is the silence between two chats
const IMPORT_IDLE_MS = 10 * MINUTE;

export const timeoutOf = (method: string): number => TIMEOUTS[method] || MINUTE;

const transportError = (method: string, err: unknown): unknown => {
  if (err instanceof InternalCallError) {
    logger.warn(`WhatsApp container: ${method} failed (${err.kind}: ${err.detail})`);
    return err.kind === "timeout" || err.kind === "reset" ? new AppError(TIMEOUT, 504) : new AppError(UNAVAILABLE, 503);
  }
  return err;
};

export const remoteFailure = (method: string, status: number, body: any): unknown => {
  if (status === 401 || status === 403) {
    // the secret differs between the two containers: nothing was done there
    logger.error(`WhatsApp container refused the internal secret (${method}): INTERNAL_API_SECRET differs between api and whatsapp`);
    return new AppError(UNAVAILABLE, 503);
  }
  const e = body && typeof body === "object" ? body.error : null;
  if (e && typeof e === "object" && typeof e.message === "string") {
    if (e.message === "ERR_WHATSAPP_NOT_LEADER") return new AppError(UNAVAILABLE, 503);
    if (e.kind === "app") return new AppError(e.message, Number(e.statusCode) || 400, e.data || undefined);
    return new Error(e.message);
  }
  // an answer that is not ours (a proxy page, a crash): the container is not working
  logger.warn(`WhatsApp container: ${method} answered ${status} with no error body`);
  return new AppError(UNAVAILABLE, 503);
};

export const createRemoteProvider = (options: RemoteOptions): WhatsappProvider => {
  const url = (method: string) => `${options.baseUrl.replace(/\/+$/, "")}/internal/provider/${method}`;
  const shared = options.sharedDir ? path.resolve(options.sharedDir) : "";

  const rpc = async (method: string, args: any[]): Promise<any> => {
    let res: { status: number; body: any };
    try {
      res = await postJson(url(method), { args: encode(args) }, { secret: options.secret(), timeoutMs: options.timeoutMs ?? timeoutOf(method), connectMs: options.timeoutMs ? Math.min(options.timeoutMs, 5000) : undefined });
    } catch (err) {
      throw transportError(method, err);
    }
    if (res.status === 200) return decode(res.body?.result);
    throw remoteFailure(method, res.status, res.body);
  };

  // a file that the other container cannot see by path (outside the shared volume) is read here and sent inside the request
  const mediaArgs = (args: any[]): any[] => {
    const media = args[2];
    if (!media || !media.path || media.data) return args;
    const full = path.resolve(media.path);
    if (shared && (full === shared || full.startsWith(shared + path.sep))) return args;
    return [args[0], args[1], { ...media, path: undefined, data: fs.readFileSync(full) }, ...args.slice(3)];
  };

  const importChats = async (sessionId: number, opts: any, onChat: (chat: any) => Promise<void>, onProgress?: (done: number, total: number) => void) => {
    let summary: any;
    let streamError: any = null;
    let res: { status: number; body: any };
    try {
      res = await postLines(url("importChats"), { args: encode([sessionId, opts]) }, { secret: options.secret(), timeoutMs: options.importIdleMs ?? IMPORT_IDLE_MS }, async line => {
        if (line.chat) await onChat(decode(line.chat));
        else if (line.progress) onProgress?.(line.progress[0], line.progress[1]);
        else if (Object.prototype.hasOwnProperty.call(line, "done")) summary = line.done || undefined;
        else if (line.error) streamError = line.error;
      });
    } catch (err) {
      throw transportError("importChats", err);
    }
    if (res.status !== 200) throw remoteFailure("importChats", res.status, res.body);
    if (streamError) throw streamError.kind === "app" ? new AppError(streamError.message, Number(streamError.statusCode) || 400, streamError.data) : new Error(streamError.message);
    return summary;
  };

  const out: Record<string, any> = {};
  options.methods.forEach(method => {
    if (method === "init") out.init = async (whatsapp: { id: number }) => { await rpc("init", [whatsapp.id]); };
    else if (method === "removeSession") {
      // synchronous in the provider (nobody waits for it): sent in the background
      out.removeSession = (id: number) => { rpc("removeSession", [id]).catch(err => logger.warn(`WhatsApp container: removeSession ${id} not done (${err?.message || err})`)); };
    } else if (method === "importChats") out.importChats = importChats;
    else if (method === "sendMedia") out.sendMedia = (...args: any[]) => rpc("sendMedia", mediaArgs(args));
    else out[method] = (...args: any[]) => rpc(method, args);
  });
  return out as WhatsappProvider;
};

// what the "api" container asks of the other one besides the provider: health and the small hooks (author of a message, cancel a timer)
export const callWhatsapp = async (baseUrl: string, secret: string, route: string, body: unknown, timeoutMs = 5000): Promise<{ status: number; body: any }> =>
  postJson(`${baseUrl.replace(/\/+$/, "")}/internal/${route}`, body, { secret, timeoutMs });
