import { Request, Response } from "express";
import { Op } from "sequelize";
import ChatbotNode from "../models/ChatbotNode";
import makeCrud from "./crudFactory";
import AppError from "../errors/AppError";
import { roleOf } from "../helpers/Roles";

const crud = makeCrud(ChatbotNode, {
  event: "chatbotNode",
  fields: [
    "whatsappId",
    "parentId",
    "position",
    "title",
    "keywords",
    "message",
    "action",
    "targetId",
    "field"
  ],
  required: ["title"],
  order: [
    ["position", "ASC"],
    ["id", "ASC"]
  ],
  beforeSave: data => {
    ["whatsappId", "parentId", "targetId"].forEach(k => {
      if (data[k] === "" || data[k] === 0) data[k] = null;
    });
    return data;
  },
  afterDelete: async row => {
    // remove the whole subtree
    const stack = [row.id];
    while (stack.length) {
      const id = stack.pop();
      // eslint-disable-next-line no-await-in-loop
      const children = await ChatbotNode.findAll({ where: { parentId: id } });
      children.forEach(c => stack.push(c.id));
      // eslint-disable-next-line no-await-in-loop
      await ChatbotNode.destroy({ where: { parentId: id } });
    }
  }
});

export const { show, remove } = crud;

// C-02: a "webhook" option sends what the bot collected (name, answers) to the address in "field". Only the administrator creates one or
// changes its address; the coordination edits the rest of the menu.
const touchesWebhook = async (req: Request): Promise<boolean> => {
  const b = req.body || {};
  const before = req.params.id ? await ChatbotNode.findByPk(Number(req.params.id), { attributes: ["id", "action", "field"] }) : null;
  const action = b.action !== undefined ? b.action : before?.action;
  if (action !== "webhook") return false;
  const field = b.field !== undefined ? String(b.field || "").trim() : String(before?.field || "").trim();
  return !before || before.action !== "webhook" || String(before.field || "").trim() !== field;
};
const adminForWebhook = (handler: (req: Request, res: Response) => Promise<Response>) => async (req: Request, res: Response): Promise<Response> => {
  if (roleOf(req.user || {}) !== "admin" && (await touchesWebhook(req))) throw new AppError("ERR_FLOW_OUTBOUND_ADMIN_ONLY", 403);
  return handler(req, res);
};
export const store = adminForWebhook(crud.store);
export const update = adminForWebhook(crud.update);

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { whatsappId } = req.query;
  const where: any = {};
  // "shared": nodes of every connection. ("global"/"globalThis": older screens; the production build of the front rewrote the word)
  if (whatsappId === "shared" || whatsappId === "global" || whatsappId === "globalThis") where.whatsappId = { [Op.is]: null };
  else if (whatsappId) where.whatsappId = whatsappId;
  const nodes = await ChatbotNode.findAll({
    where,
    order: [
      ["position", "ASC"],
      ["id", "ASC"]
    ]
  });
  return res.json(nodes);
};
