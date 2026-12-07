import { literal } from "sequelize";

import { dayBounds } from "./AppTime";

// The extra filters of the list of conversations (ESP-025, T04, behind the key ui_v2_caixa on the screen): channel, the 24 h window, the date of
// the last message and the order. They are ALWAYS added on top of everything the person may already see (an extra AND): a filter can only make
// the list smaller, never reach a conversation outside the scope. A value that is not one of the lists below is ignored (no filter).
export const FILTER_CHANNELS = ["whatsapp", "whatsapp_cloud", "instagram", "messenger", "telegram", "webchat"] as const;
export const WINDOWS = ["open", "closed"] as const;
export const ORDERS = ["recent", "oldest", "waiting"] as const;
// the channels where the 24 h window exists (services/OutboundServices/Policy.inMessagingWindow): on the others a free message can always go
export const WINDOW_CHANNELS = ["whatsapp_cloud", "instagram", "messenger"] as const;

export interface ListFilters {
  channel?: string;
  window?: "open" | "closed";
  lastFrom?: string;
  lastTo?: string;
  order?: "oldest" | "waiting";
}

// the only values that go into the SQL: constants of the closed lists above (never text typed by somebody) and dates made by us
const lit = (v: string): string => `'${v}'`;
const at = (d: Date): string => `'${d.toISOString()}'::timestamptz`;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const validDay = (v: unknown): string | undefined => (typeof v === "string" && DAY.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) ? v : undefined);
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | undefined => (typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : undefined);

export const parseListFilters = (q: any): ListFilters => {
  const input = q || {};
  const out: ListFilters = {};
  const channel = oneOf(FILTER_CHANNELS, input.channel);
  if (channel) out.channel = channel;
  const window = oneOf(WINDOWS, input.window24);
  if (window) out.window = window;
  const lastFrom = validDay(input.lastFrom);
  if (lastFrom) out.lastFrom = lastFrom;
  const lastTo = validDay(input.lastTo);
  if (lastTo) out.lastTo = lastTo;
  const order = oneOf(ORDERS, input.order);
  if (order && order !== "recent") out.order = order;
  return out;
};

// when the conversation was last spoken in (a conversation with no message yet counts by its last change)
const LAST = 'COALESCE("Ticket"."lastMessageAt", "Ticket"."updatedAt")';

// the extra conditions, each one an SQL fragment over "Ticket"
export const filterConditions = (f: ListFilters, now: Date = new Date()): any[] => {
  const out: any[] = [];
  const channelOf = (list: string) => `EXISTS (SELECT 1 FROM "Whatsapps" fw WHERE fw."id" = "Ticket"."whatsappId" AND COALESCE(fw."channel", 'whatsapp') ${list})`;
  if (f.channel && (FILTER_CHANNELS as readonly string[]).includes(f.channel)) out.push(literal(channelOf(`= ${lit(f.channel)}`)));
  if (f.window) {
    // the same rule as the send (LastInbound): any conversation of the contact on this number, a message of the person not deleted, less than 24 h ago
    const since = at(new Date(now.getTime() - 24 * 3600000));
    const inbound = `EXISTS (SELECT 1 FROM "Messages" wm JOIN "Tickets" wt ON wt."id" = wm."ticketId" WHERE wt."contactId" = "Ticket"."contactId" AND wt."whatsappId" = "Ticket"."whatsappId" AND wm."fromMe" = false AND wm."isDeleted" = false AND wm."createdAt" > ${since})`;
    out.push(literal(`(${channelOf(`IN (${WINDOW_CHANNELS.map(lit).join(", ")})`)} AND ${f.window === "open" ? inbound : `NOT ${inbound}`})`));
  }
  if (f.lastFrom) out.push(literal(`${LAST} >= ${at(dayBounds(f.lastFrom).start)}`));
  if (f.lastTo) out.push(literal(`${LAST} <= ${at(dayBounds(f.lastTo).end)}`));
  return out;
};

// the order asked for (null: the order of always). "waiting": first the conversations whose last message is of the person, the oldest first
export const orderOf = (f: ListFilters): any[] | null => {
  if (f.order === "oldest") return [[literal(LAST), "ASC"]];
  if (f.order === "waiting") return [[literal('COALESCE("Ticket"."lastMessageFromMe", false)'), "ASC"], [literal(LAST), "ASC"]];
  return null;
};
