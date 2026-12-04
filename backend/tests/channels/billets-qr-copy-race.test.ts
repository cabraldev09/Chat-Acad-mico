import { describe, expect, it, vi } from "vitest";

// R-03 "apagar para mim": the two processes of the queue (APP_ROLE=api and whatsapp) may reach the same moment of the same slip at once.
// Each moment is tried once: the claim is one atomic UPDATE in the database, not a read and then a write.
const claimed = new Set<string>();
const query = vi.fn(async (sql: string, opts: any) => {
  if (/RETURNING id/.test(sql) && /\? :moment\)/.test(sql)) {
    const key = `${opts.replacements.id}:${opts.replacements.moment}`;
    // a little wait, like a round trip to the database: the other caller runs in between
    await new Promise(r => setTimeout(r, 5));
    if (claimed.has(key)) return [];
    claimed.add(key);
    return [{ id: opts.replacements.id }];
  }
  return [];
});
vi.mock("../../src/database", () => ({ default: { query, getDialect: () => "postgres", transaction: vi.fn() } }));
vi.mock("../../src/services/CommercialServices/Detect", () => ({}));
const deleteForMe = vi.fn(async () => undefined);
vi.mock("../../src/providers/WhatsApp", () => ({ whatsappProvider: { deleteForMe: (...a: any[]) => deleteForMe(...a) } }));

import BilletSend from "../../src/models/BilletSend";
import Contact from "../../src/models/Contact";
import { removeTutorCopy } from "../../src/services/BilletServices/QrQueue";

describe("cópia do boleto no celular do tutor", () => {
  it("dois processos no mesmo momento: o celular recebe um só 'apagar para mim'", async () => {
    const row: any = { id: 7, providerMsgId: "m1", whatsappId: 3, contactId: 9, tutorCopyRemovedAt: null, tutorCopyTries: null, update: vi.fn(async () => undefined) };
    vi.spyOn(BilletSend, "findByPk").mockImplementation(async () => ({ ...row, tutorCopyTries: null }) as any);
    (BilletSend as any).sequelize = { query };
    vi.spyOn(Contact, "findByPk").mockResolvedValue({ id: 9, number: "5569999990000", lid: null } as any);
    await Promise.all([removeTutorCopy(row, "24h"), removeTutorCopy(row, "24h")]);
    expect(deleteForMe).toHaveBeenCalledTimes(1);
  });
});
