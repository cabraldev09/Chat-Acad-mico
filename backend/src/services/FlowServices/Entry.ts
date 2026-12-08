import { normalize } from "./Engine";

// How a flow starts by itself from a message of the person (the events of the system start it through the triggers).
//  first_message  the first message of the conversation (no flow ran on it yet)
//  any            the old name of "first message" (flows drawn by the AI may still have it): the same rule
//  keyword        a message that contains one of the words
//  any_message    any message while no flow is running on the conversation, at most once every 10 minutes per conversation
//  manual         only a trigger (or another flow) starts it
//  agent          an AI agent in blocks (started by the AI step of the automation)
export interface FlowEntry {
  type: "first_message" | "keyword" | "any" | "any_message" | "manual" | "agent";
  keywords?: string[];
}
export const ENTRY_TYPES = ["first_message", "keyword", "any", "any_message", "manual", "agent"];

export const parseEntry = (raw: any): FlowEntry => {
  try {
    const e = typeof raw === "string" ? JSON.parse(raw) : raw;
    return ENTRY_TYPES.includes(e?.type) ? { type: e.type, keywords: Array.isArray(e.keywords) ? e.keywords.map(String) : [] } : { type: "first_message" };
  } catch (err) {
    return { type: "first_message" };
  }
};

// "any message" does not start the same flow on the same conversation again before this (a flow that ends at once would answer every
// message of the person)
export const ANY_MESSAGE_COOLDOWN_MS = 10 * 60 * 1000;

const keywordMatches = (entry: FlowEntry, body: string): boolean => {
  const text = normalize(body);
  return (entry.keywords || []).some(k => normalize(k) && text.includes(normalize(k)));
};

export interface EntryContext {
  // a flow already ran on this conversation (the first message is gone)
  ticketHadRuns: boolean;
  // the agent of the connection answers: only a keyword takes the message
  keywordOnly?: boolean;
  // when each "any message" flow last started on this conversation
  lastRunAt?: Record<number, Date | null | undefined>;
  now?: number;
}

// The published flow (no run in progress on the conversation) that takes this message: a keyword first, then the first message, then
// "any message".
export const pickEntryFlow = <F extends { id: number; entry: any }>(flows: F[], body: string, ctx: EntryContext): F | undefined => {
  const typeOf = (f: F) => parseEntry(f.entry);
  const keyword = flows.find(f => typeOf(f).type === "keyword" && keywordMatches(typeOf(f), body));
  if (keyword || ctx.keywordOnly) return keyword;
  if (!ctx.ticketHadRuns) {
    const first = flows.find(f => ["first_message", "any"].includes(typeOf(f).type));
    if (first) return first;
  }
  const now = ctx.now ?? Date.now();
  return flows.find(f => {
    if (typeOf(f).type !== "any_message") return false;
    const last = ctx.lastRunAt?.[f.id];
    return !last || now - new Date(last).getTime() > ANY_MESSAGE_COOLDOWN_MS;
  });
};
