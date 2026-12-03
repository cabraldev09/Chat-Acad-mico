import http from "http";

import { INTERNAL_HEADER } from "./secret";

// A small JSON client for the calls between the containers. node:http on purpose (not axios): the proxy variables of the machine
// (HTTP_PROXY) must never carry traffic that stays inside the internal network, and the secret travels only in one header.

// "connect": nothing reached the other side (refused, unknown name, no route, connection timeout): the request was NOT processed.
// "timeout" and "reset": the request may have been processed (a send may have gone out): the caller must treat it as uncertain.
export class InternalCallError extends Error {
  constructor(public kind: "connect" | "timeout" | "reset", public detail: string) {
    super(`internal call failed (${kind}): ${detail}`);
  }
}

const agent = new http.Agent({ keepAlive: true, maxSockets: 64 });
const CONNECT_CODES = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "EHOSTUNREACH", "ENETUNREACH", "ECONNABORTED"]);
const MAX_BODY = 256 * 1024 * 1024;

interface CallOptions { secret: string; timeoutMs: number; connectMs?: number }

const open = (target: string, body: unknown, options: CallOptions, onResponse: (res: http.IncomingMessage, done: (err?: any) => void) => void): Promise<void> =>
  new Promise<void>((resolve, reject) => {
    const url = new URL(target);
    const payload = Buffer.from(JSON.stringify(body ?? {}));
    let connected = false;
    let settled = false;
    const finish = (err?: any) => {
      if (settled) return;
      settled = true;
      clearTimeout(connectTimer);
      if (err) reject(err); else resolve();
    };
    const req = http.request({
      agent,
      protocol: url.protocol,
      hostname: url.hostname,
      port: url.port || 80,
      path: `${url.pathname}${url.search}`,
      method: "POST",
      headers: { "content-type": "application/json", "content-length": payload.length, [INTERNAL_HEADER]: options.secret }
    }, res => onResponse(res, finish));
    const connectTimer = setTimeout(() => { if (!connected) { req.destroy(); finish(new InternalCallError("connect", "connect timeout")); } }, options.connectMs ?? 5000);
    req.on("socket", socket => {
      if (!socket.connecting) { connected = true; return; }
      socket.once("connect", () => { connected = true; });
    });
    req.setTimeout(options.timeoutMs, () => { req.destroy(); finish(new InternalCallError(connected ? "timeout" : "connect", "timeout")); });
    req.on("error", (err: any) => {
      if (err instanceof InternalCallError) return finish(err);
      finish(new InternalCallError(!connected || CONNECT_CODES.has(err.code) ? "connect" : "reset", String(err.code || err.message)));
    });
    req.end(payload);
  });

export const postJson = async (target: string, body: unknown, options: CallOptions): Promise<{ status: number; body: any }> => {
  let result: { status: number; body: any } | null = null;
  await open(target, body, options, (res, done) => {
    const chunks: Buffer[] = [];
    let size = 0;
    res.on("data", (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) { res.destroy(); done(new InternalCallError("reset", "response too large")); return; }
      chunks.push(c);
    });
    res.on("error", (err: any) => done(new InternalCallError("reset", String(err.code || err.message))));
    res.on("aborted", () => done(new InternalCallError("reset", "aborted")));
    res.on("end", () => {
      let parsed: any = null;
      const text = Buffer.concat(chunks).toString("utf8");
      try { parsed = text ? JSON.parse(text) : null; } catch { parsed = null; }
      result = { status: res.statusCode || 0, body: parsed };
      done();
    });
  });
  return result as unknown as { status: number; body: any };
};

// a response made of JSON lines (one chat at a time): each line goes to onLine, one after the other; while onLine works the stream is paused (the
// other side slows down through the network buffers). Returns the status when the stream ended; a non-200 answer is read whole as JSON.
export const postLines = async (
  target: string,
  body: unknown,
  options: CallOptions,
  onLine: (line: any) => Promise<void>
): Promise<{ status: number; body: any }> => {
  let result: { status: number; body: any } = { status: 0, body: null };
  await open(target, body, options, (res, done) => {
    result.status = res.statusCode || 0;
    if (res.statusCode !== 200) {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => { try { result.body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { result.body = null; } done(); });
      res.on("error", (err: any) => done(new InternalCallError("reset", String(err.code || err.message))));
      return;
    }
    let buffer = "";
    let chain: Promise<void> = Promise.resolve();
    let failed = false;
    res.setEncoding("utf8");
    res.on("data", (text: string) => {
      buffer += text;
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      if (!lines.length) return;
      res.pause();
      chain = chain.then(async () => {
        for (const line of lines) {
          if (failed || !line.trim()) continue;
          // eslint-disable-next-line no-await-in-loop
          await onLine(JSON.parse(line));
        }
      }).catch(err => { failed = true; res.destroy(); done(err); }).finally(() => { if (!failed) res.resume(); });
    });
    res.on("aborted", () => { chain.finally(() => done(new InternalCallError("reset", "aborted"))); });
    res.on("error", (err: any) => { chain.finally(() => done(new InternalCallError("reset", String(err.code || err.message)))); });
    res.on("end", () => { chain.then(() => { if (!failed) done(); }); });
  });
  return result;
};
