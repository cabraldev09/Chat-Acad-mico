import Whatsapp from "../../models/Whatsapp";
import { PostMedia } from "./Posts";

// What every publisher of a network offers (Networks.ts lists them, one per value of SocialPost.network). The queue (PublishQueue.ts) is
// the same for all of them: it picks the post, calls `run` until it says "published", retries what failed and warns the team.

// what a publisher remembers between turns (saved in SocialPost.progress): the containers it created, whether the publish call was
// made, and the id the network gave. Each network keeps its own keys.
export type Progress = Record<string, any>;

export interface PublishContext {
  connection: Whatsapp;
  kind: string;
  caption: string | null;
  media: PostMedia[];
  options: Record<string, any>;
  progress: Progress;
  // saves the progress right away (before a call that must never be repeated)
  save: (progress: Progress) => Promise<void>;
  now: Date;
  sleep: (ms: number) => Promise<void>;
}

export type PublishResult = { state: "published"; externalId: string | null; permalink: string | null } | { state: "wait" };

// a failure the queue understands: `retry` false = trying again will not help (a permission, a file the network refuses); `limit` =
// the daily limit of the account (wait, it does not count as an attempt); `uncertain` = the network did not answer the publish call,
// so nobody knows whether it went out (no automatic retry: the person checks first)
export class PublishError extends Error {
  retry: boolean;
  limit: boolean;
  uncertain: boolean;
  constructor(message: string, opts: { retry?: boolean; limit?: boolean; uncertain?: boolean } = {}) {
    super(message);
    this.retry = opts.retry !== false;
    this.limit = !!opts.limit;
    this.uncertain = !!opts.uncertain;
  }
}

export interface Publisher {
  // the switch of the network (off: the posts wait, scheduled)
  enabled: () => Promise<boolean>;
  run: (ctx: PublishContext) => Promise<PublishResult>;
  // the comment the account writes right after the post (optional)
  comment?: (connection: Whatsapp, externalId: string, text: string) => Promise<void>;
  // how much of the daily limit the account used (null = unknown)
  quota?: (connection: Whatsapp) => Promise<{ used: number; total: number } | null>;
}
