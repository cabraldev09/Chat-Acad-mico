import { Op } from "sequelize";

import SocialPost from "../../models/SocialPost";
import Whatsapp from "../../models/Whatsapp";
import { getIO } from "../../libs/socket";
import { logger } from "../../utils/logger";
import { getAppTz } from "../../helpers/AppTime";
import { managerIdsOfPolos, notify } from "../NotificationServices/Notify";
import { publisherOf } from "./Networks";
import { attachAutomation } from "./PostAutomation";
import { PostMedia, channelOf, parseJson } from "./Posts";
import { Progress, PublishError } from "./PublishTypes";

export { POSTS_IG_ENABLED } from "./Instagram";

// The queue of the posts (docs/PUBLICACOES.md), run by the leader (workers/PostPublisher.ts). A scheduled post that is due is claimed
// (only one turn handles it), handed to the publisher of its network and saved as published, waiting (the network still prepares the
// file) or failed. A failure is tried again with a growing wait; the last one warns the person who created it and the management of the
// polo in the bell. A post is never published twice: the claim, the "busy" lock and the progress the publisher keeps (it asks the network
// about the container before publishing again) stop it.

export const MAX_ATTEMPTS = 4;
// a claim this old belongs to a turn that stopped in the middle: the post goes back to the queue (the progress keeps it safe)
const STALE_CLAIM_MS = 10 * 60000;
// while the network prepares a video, the post comes back every 30 seconds
const WAIT_MS = 30000;
const LIMIT_WAIT_MS = 3600000;
// a post whose time passed long ago (the publishing was off, the server was down) does not go out by surprise
const TOO_LATE_MS = 24 * 3600000;
const KIND_LABEL: Record<string, string> = { image: "Imagem", carousel: "Carrossel", reel: "Reels", story: "Story", text: "Texto", video: "Vídeo" };

// 2 min, 8 min, 32 min... at most 2 hours
export const publishBackoffMs = (attempts: number): number => Math.min(2 * 3600000, 2 * 60000 * 4 ** Math.max(0, attempts - 1));

// the screen of the posts reads the week again; the polo and the author go along so only who may see the post hears it (libs/socket.ts)
const emit = (post: { id: number; poloId?: number | null; createdBy?: number | null }, status: string): void => {
  try {
    getIO().emit("socialPost", { id: post.id, status, poloId: post.poloId || null, createdBy: post.createdBy || null });
  } catch (e) {
    // no socket in this process (tests, the whatsapp container sends it by its own channel)
  }
};

// the day and time in the time zone of the company (Configurações > Empresa), not the one of the server
const whenOf = (row: SocialPost): string =>
  row.scheduledAt ? new Date(row.scheduledAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: getAppTz() }) : "";

const NETWORK_NAME: Record<string, string> = { instagram: "o Instagram", facebook: "o Facebook", tiktok: "o TikTok" };

const warnFailed = async (row: SocialPost, error: string, attempts: number): Promise<void> => {
  const when = whenOf(row);
  await notify([row.createdBy, ...(await managerIdsOfPolos([row.poloId]))], {
    kind: "post_failed",
    level: "warning",
    title: "Uma publicação não saiu",
    body: `${KIND_LABEL[row.kind] || "Post"}${when ? ` agendado para ${when}` : ""}: ${error}`.slice(0, 1000),
    link: "/publicacoes",
    dedupeKey: `post-failed-${row.id}-${attempts}`
  });
};

// published, but the network gave no id back: no link, no first comment, no automation; the person checks the post on the network
const warnNoId = async (row: SocialPost): Promise<void> => {
  const when = whenOf(row);
  await notify([row.createdBy, ...(await managerIdsOfPolos([row.poloId]))], {
    kind: "post_no_id",
    level: "warning",
    title: "Publicação sem o link da rede",
    body: `${KIND_LABEL[row.kind] || "Post"}${when ? ` agendado para ${when}` : ""}: ${NETWORK_NAME[row.network] || "a rede"} não devolveu o id do post. Confira se ele saiu.`.slice(0, 1000),
    link: "/publicacoes",
    dedupeKey: `post-no-id-${row.id}`
  });
};

const save = async (id: number, patch: Record<string, unknown>): Promise<void> => {
  await SocialPost.update(patch as any, { where: { id } });
};

const handle = async (listed: SocialPost, now: Date, sleep: (ms: number) => Promise<void>): Promise<void> => {
  const publisher = publisherOf(listed.network);
  if (!publisher || !(await publisher.enabled())) return;
  const [claimed] = await SocialPost.update({ claimedAt: now, status: "publishing" } as any, {
    where: { id: listed.id, claimedAt: null, status: { [Op.in]: ["scheduled", "publishing"] } } as any
  });
  if (!claimed) return;
  // read again after the claim: an edit saved between the list and the claim is what goes out
  const row = await SocialPost.findByPk(listed.id);
  if (!row) return;

  let progress: Progress = parseJson<Progress>(row.progress, {});
  // uncertain: the network did not answer the publish call, so the post may have gone out (editing or sending it again asks to confirm)
  const fail = async (error: string, attempts: number, uncertain = false) => {
    if (uncertain) progress = { ...progress, uncertain: true };
    await save(row.id, { status: "failed", attempts, error: error.slice(0, 500), claimedAt: null, progress: JSON.stringify(progress) });
    emit(row, "failed");
    await warnFailed(row, error, attempts);
  };

  // nothing was tried yet and the time passed more than 24 h ago: the person decides again
  const fresh = !Object.keys(progress).length;
  if (fresh && row.nextAttemptAt && now.getTime() - new Date(row.nextAttemptAt).getTime() > TOO_LATE_MS) {
    await fail("Passou mais de 24 h do horário e a publicação não saiu (estava desligada ou o servidor estava parado). Reagende.", row.attempts || 0);
    return;
  }
  const connection: any = publisher.loadAccount
    ? await publisher.loadAccount(row)
    : row.whatsappId ? await Whatsapp.findByPk(row.whatsappId).then(w => (w && w.channel === channelOf(row.network) ? w : null)) : null;
  if (!connection) {
    await fail("A conta escolhida não existe mais. Escolha outra conta e agende de novo.", (row.attempts || 0) + 1);
    return;
  }

  try {
    const result = await publisher.run({
      connection,
      kind: row.kind,
      caption: row.caption || null,
      media: parseJson<PostMedia[]>(row.media, []),
      options: parseJson<Record<string, any>>(row.options, {}),
      progress,
      save: async next => { progress = next; await save(row.id, { progress: JSON.stringify(next) }); },
      now,
      sleep
    });
    if (result.state === "wait") {
      await save(row.id, { status: "publishing", claimedAt: null, nextAttemptAt: new Date(now.getTime() + WAIT_MS), progress: JSON.stringify(progress) });
      return;
    }
    if (!result.externalId) progress = { ...progress, missingId: true };
    const patch: Record<string, unknown> = {
      status: "published", publishedAt: now, externalId: result.externalId, permalink: result.permalink, error: null, claimedAt: null, progress: JSON.stringify(progress)
    };
    // the first comment goes right after the post; if it fails, the post is still published and the screen says so
    if (row.firstComment && result.externalId && publisher.comment && !progress.commentDone) {
      try {
        await publisher.comment(connection, result.externalId, row.firstComment);
        progress.commentDone = true;
        Object.assign(patch, { firstCommentStatus: "sent", progress: JSON.stringify(progress) });
      } catch (err) {
        Object.assign(patch, { firstCommentStatus: "failed", error: `Publicado, mas o primeiro comentário não saiu: ${(err as Error).message}`.slice(0, 500) });
      }
    }
    await save(row.id, patch);
    // the comment automation chosen with the post starts now, for the id the network gave
    let note: string | null = null;
    try {
      note = await attachAutomation(row, result.externalId, now);
    } catch (err) {
      note = `Publicado, mas a automação de comentários não foi criada: ${(err as Error).message}`;
    }
    if (!result.externalId) {
      const what = [row.firstComment && publisher.comment ? "o primeiro comentário" : null, "o link"].filter(Boolean).join(" e ");
      const auto = note ? " A automação de comentários também não foi ligada: crie o gatilho em Chatbot e fluxos." : "";
      note = `Publicado, mas ${NETWORK_NAME[row.network] || "a rede"} não devolveu o id do post: ${what} não ${what.includes(" e ") ? "puderam" : "pôde"} ser ligado${what.includes(" e ") ? "s" : ""}. Confira o post na rede.${auto}`;
    }
    if (note) await save(row.id, { error: [patch.error, note].filter(Boolean).join(" ").slice(0, 500) });
    if (!result.externalId) await warnNoId(row).catch(err => logger.warn(`Post ${row.id}: aviso sem id: ${(err as Error).message}`));
    emit(row, "published");
  } catch (raw) {
    const err = raw instanceof PublishError ? raw : new PublishError(String((raw as Error)?.message || raw));
    if (err.limit) {
      await save(row.id, { status: "scheduled", claimedAt: null, nextAttemptAt: new Date(now.getTime() + LIMIT_WAIT_MS), error: err.message.slice(0, 500), progress: JSON.stringify(progress) });
      emit(row, "scheduled");
      return;
    }
    const attempts = (row.attempts || 0) + 1;
    logger.warn(`Post ${row.id} (${row.network}) attempt ${attempts} failed: ${err.message}`);
    if (err.retry && attempts < MAX_ATTEMPTS) {
      await save(row.id, { status: "scheduled", attempts, claimedAt: null, nextAttemptAt: new Date(now.getTime() + publishBackoffMs(attempts)), error: err.message.slice(0, 500), progress: JSON.stringify(progress) });
      emit(row, "scheduled");
      return;
    }
    await fail(err.message, attempts, err.uncertain);
  }
};

let busy = false;

// one turn of the queue: what is due, oldest first
export const processDuePosts = async ({ now = new Date(), sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms)) }: { now?: Date; sleep?: (ms: number) => Promise<void> } = {}): Promise<void> => {
  if (busy) return;
  busy = true;
  try {
    await SocialPost.update({ claimedAt: null } as any, { where: { claimedAt: { [Op.lt]: new Date(now.getTime() - STALE_CLAIM_MS) } } as any });
    const due = await SocialPost.findAll({
      where: { status: { [Op.in]: ["scheduled", "publishing"] }, claimedAt: null, nextAttemptAt: { [Op.lte]: now } } as any,
      order: [["nextAttemptAt", "ASC"]],
      limit: 10
    });
    for (const row of due) {
      // eslint-disable-next-line no-await-in-loop
      await handle(row, now, sleep).catch(err => logger.error(`Post ${row.id}: ${(err as Error).message}`));
    }
  } finally {
    busy = false;
  }
};
