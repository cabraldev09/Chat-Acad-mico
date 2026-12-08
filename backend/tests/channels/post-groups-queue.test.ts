import { Op } from "sequelize";
import { describe, expect, it, vi } from "vitest";
import { PublishError } from "../../src/services/PostServices/PublishTypes";

// Publicação para várias redes na fila: cada rede é um post próprio, reservado, publicado e acompanhado sozinho. O Instagram recusar não
// segura nem muda a Página da mesma publicação.
const rows: any[] = [];
const matches = (row: any, where: any): boolean => Object.entries(where || {}).every(([k, cond]) => {
  const v = row[k];
  if (cond === null) return v === null || v === undefined;
  if (cond && typeof cond === "object" && !(cond instanceof Date)) {
    const c: any = cond;
    if (c[Op.in]) return c[Op.in].includes(v);
    if (c[Op.lte]) return v !== null && v !== undefined && new Date(v).getTime() <= new Date(c[Op.lte]).getTime();
    if (c[Op.lt]) return v !== null && v !== undefined && new Date(v).getTime() < new Date(c[Op.lt]).getTime();
    return false;
  }
  return v === cond;
});
vi.mock("../../src/models/SocialPost", () => ({
  default: {
    findAll: vi.fn(async ({ where, limit }: any) => rows.filter(r => matches(r, where)).slice(0, limit || 100)),
    findByPk: vi.fn(async (id: number) => rows.find(r => r.id === id) || null),
    update: vi.fn(async (patch: any, { where }: any) => { const hit = rows.filter(r => matches(r, where)); hit.forEach(r => Object.assign(r, patch)); return [hit.length]; })
  }
}));
vi.mock("../../src/models/Whatsapp", () => ({ default: { findByPk: vi.fn(async (id: number) => ({ 7: { id: 7, channel: "instagram" }, 8: { id: 8, channel: "messenger" } } as any)[id] || null) } }));
vi.mock("../../src/libs/socket", () => ({ getIO: () => ({ emit: vi.fn() }) }));
vi.mock("../../src/services/NotificationServices/Notify", () => ({ notify: vi.fn(async () => 1), managerIdsOfPolos: async () => [] }));
vi.mock("../../src/services/PostServices/PostAutomation", () => ({ attachAutomation: vi.fn(async () => null) }));
const publish = { instagram: vi.fn(), facebook: vi.fn() };
vi.mock("../../src/services/PostServices/Networks", () => ({
  publisherOf: (network: string) => ({ enabled: async () => true, run: (ctx: any) => (publish as any)[network](ctx) })
}));

import { processDuePosts } from "../../src/services/PostServices/PublishQueue";

const NOW = new Date("2027-03-10T12:00:00Z");
const post = (over: any) => rows.push({
  groupId: "g-1", kind: "image", caption: "Vestibular", firstComment: null, media: JSON.stringify([{ file: "1.jpg", type: "image" }]), options: "{}",
  status: "scheduled", scheduledAt: NOW, nextAttemptAt: NOW, attempts: 0, claimedAt: null, progress: "{}", poloId: null, createdBy: 1, ...over
});

describe("publicação para várias redes: a fila", () => {
  it("o Instagram recusa e falha; a Página da mesma publicação sai normalmente", async () => {
    post({ id: 1, network: "instagram", whatsappId: 7 });
    post({ id: 2, network: "facebook", whatsappId: 8 });
    publish.instagram.mockRejectedValue(new PublishError("O Instagram recusou a imagem.", { retry: false }));
    publish.facebook.mockResolvedValue({ state: "done", externalId: "fb-1", permalink: "https://facebook.test/fb-1" });
    await processDuePosts({ now: NOW, sleep: async () => undefined });
    expect(rows[0]).toMatchObject({ status: "failed", error: "O Instagram recusou a imagem.", claimedAt: null });
    expect(rows[1]).toMatchObject({ status: "published", externalId: "fb-1", error: null, claimedAt: null });
    expect(publish.facebook).toHaveBeenCalledTimes(1);
  });
});
