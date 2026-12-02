import pino from "pino";

type LogLevel =
  | "fatal"
  | "error"
  | "warn"
  | "info"
  | "debug"
  | "trace"
  | "silent";

const level = (process.env.LOG_LEVEL as LogLevel) || "info";

const isProduction = process.env.NODE_ENV === "production";

// phone numbers never go whole to the logs (LGPD): a Brazilian number (55 + DDD + number) and the address of a WhatsApp chat keep only
// the first 4 and the last 2 digits ("5569*******03"), enough to tell two numbers apart while following a problem
export const maskPhones = (text: string): string =>
  text
    .replace(/\b(\d{4})\d{4,9}(\d{2})(@(?:c\.us|s\.whatsapp\.net|lid|g\.us))/g, (_m, a, b, at) => `${a}*****${b}${at}`)
    .replace(/(?<![\d.])(55\d{2})\d{6,7}(\d{2})(?![\d.])/g, (_m, a, b) => `${a}*****${b}`);

const logger = pino({
  level,
  hooks: {
    logMethod(args: any[], method: any) {
      return method.apply(this, args.map(a => (typeof a === "string" ? maskPhones(a) : a)));
    }
  },
  prettyPrint: isProduction
    ? false
    : {
        colorize: true,
        ignore: "pid,hostname",
        translateTime: "SYS:standard"
      }
});

export { logger };
