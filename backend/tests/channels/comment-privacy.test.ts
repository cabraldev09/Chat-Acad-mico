import { describe, expect, it, vi } from "vitest";

// A-5: what the comments of the Instagram and of the Pages kept about a person goes when the person asks to be erased (LGPD).
const { update } = vi.hoisted(() => ({ update: vi.fn(async () => [3]) }));
vi.mock("../../src/models/InstagramCommentAction", () => ({ default: { update } }));

import { Op } from "sequelize";
import { COMMENT_ERASED, eraseCommentsOf } from "../../src/services/ChannelServices/CommentPrivacy";

describe("apagar os comentários de um titular", () => {
  it("troca o id, o nome e o texto de quem comentou, e só dessa pessoa", async () => {
    const n = await eraseCommentsOf(["123456", "", null, undefined, "123456"]);
    expect(n).toBe(3);
    expect(update).toHaveBeenCalledTimes(1);
    const [values, options] = update.mock.calls[0] as any;
    expect(values).toEqual({ fromId: COMMENT_ERASED, username: null, text: null });
    expect(options.where.fromId[Op.in]).toEqual(["123456"]);
  });

  it("sem nenhum id, não toca na tabela", async () => {
    update.mockClear();
    expect(await eraseCommentsOf([null, ""])).toBe(0);
    expect(update).not.toHaveBeenCalled();
  });
});
