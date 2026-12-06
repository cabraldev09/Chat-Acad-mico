import { Publisher } from "./PublishTypes";
import { instagramPublisher } from "./Instagram";

// The networks a post can go to, each with its publisher. A new network (Facebook Page, TikTok) is a new entry here, a value in
// Posts.NETWORKS and its own switch; the table, the queue and the screen stay the same.
export const PUBLISHERS: Record<string, Publisher> = {
  instagram: instagramPublisher
};

export const publisherOf = (network: string): Publisher | null => PUBLISHERS[network] || null;
