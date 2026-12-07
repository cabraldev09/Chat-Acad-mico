import { Op } from "sequelize";

import InstagramCommentAction from "../../models/InstagramCommentAction";

// The comments of the Instagram and of the Pages that a trigger answered keep the id, the name and the text of whoever commented
// (InstagramCommentActions). The retention removes the old rows (workers/DataRetention.ts); when a person asks to be erased (LGPD),
// what is left about them in these rows loses the id, the name and the text too. The row stays: it says that a comment was answered, and when.
export const COMMENT_ERASED = "apagado";

// `fromIds`: the ids the person has on the networks (the number of their contact is the id of the conversation)
export const eraseCommentsOf = async (fromIds: Array<string | null | undefined>): Promise<number> => {
  const ids = [...new Set(fromIds.map(v => String(v || "").trim()).filter(Boolean))];
  if (!ids.length) return 0;
  const [changed] = await InstagramCommentAction.update({ fromId: COMMENT_ERASED, username: null, text: null } as any, { where: { fromId: { [Op.in]: ids } } as any });
  return changed;
};
