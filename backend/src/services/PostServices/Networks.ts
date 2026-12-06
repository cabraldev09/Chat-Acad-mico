import { Publisher } from "./PublishTypes";
import { instagramPublisher } from "./Instagram";
import { facebookPublisher } from "./Facebook";
import { tiktokPublisher } from "./Tiktok";

// The networks a post can go to, each with its publisher. A new network (Facebook Page, TikTok) is a new entry here, a value in
// Posts.NETWORKS and its own switch; the table, the queue and the screen stay the same.
export const PUBLISHERS: Record<string, Publisher<any>> = {
  instagram: instagramPublisher,
  facebook: facebookPublisher,
  tiktok: tiktokPublisher
};

export const publisherOf = (network: string): Publisher<any> | null => PUBLISHERS[network] || null;
